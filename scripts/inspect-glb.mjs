#!/usr/bin/env node
/**
 * Инспектор GLB перед выбором модели для урока: читает JSON-чанк (без скачивания всей модели по сети)
 * и показывает, что внутри: меши, материалы, анимации, текстуры, габариты по bounding box.
 *
 * Использование:
 *   node scripts/inspect-glb.mjs <url-или-путь.glb>
 */
import fs from 'node:fs';

function parseGlbJson(buf) {
  if (buf.length < 20 || buf.toString('ascii', 0, 4) !== 'glTF') throw new Error('не GLB (нет сигнатуры glTF)');
  const version = buf.readUInt32LE(4);
  const chunkLen = buf.readUInt32LE(12);
  const chunkType = buf.toString('ascii', 16, 20);
  if (chunkType !== 'JSON') throw new Error('первый чанк не JSON');
  const json = JSON.parse(buf.toString('utf8', 20, 20 + chunkLen));
  return { version, json };
}

async function fetchJsonChunk(url) {
  const first = await fetch(url, { headers: { Range: 'bytes=0-19' } });
  if (!first.ok) throw new Error(`HTTP ${first.status}`);
  const head = Buffer.from(await first.arrayBuffer());
  if (head.length < 20) throw new Error('файл короче заголовка GLB');
  const chunkLen = head.readUInt32LE(12);
  if (head.toString('ascii', 16, 20) !== 'JSON') throw new Error('первый чанк не JSON');
  const end = 20 + chunkLen - 1;
  const res = await fetch(url, { headers: { Range: `bytes=20-${end}` } });
  if (!res.ok) throw new Error(`HTTP ${res.status} на JSON-чанке`);
  const body = Buffer.from(await res.arrayBuffer());
  // Если сервер проигнорировал Range и вернул весь файл — берём нужный срез.
  const jsonChunk = res.status === 206 ? body : head.subarray(0, 20).length && body.length > chunkLen ? body.subarray(0, chunkLen) : body;
  return parseGlbJson(Buffer.concat([head.subarray(0, 20), jsonChunk.subarray(0, Math.max(0, chunkLen))]));
}

function summarize(json) {
  const meshes = json.meshes || [];
  const nodes = json.nodes || [];
  const materials = json.materials || [];
  const animations = (json.animations || []).map((a) => a.name || '(без имени)');
  const accessors = json.accessors || [];
  let vertices = 0;
  let triangles = 0;
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  let hasBounds = false;
  for (const mesh of meshes) {
    for (const prim of mesh.primitives || []) {
      if (typeof prim.attributes?.POSITION === 'number') {
        const acc = accessors[prim.attributes.POSITION];
        if (acc) {
          vertices += acc.count || 0;
          if (Array.isArray(acc.min) && Array.isArray(acc.max)) {
            hasBounds = true;
            for (let k = 0; k < 3; k++) {
              min[k] = Math.min(min[k], acc.min[k]);
              max[k] = Math.max(max[k], acc.max[k]);
            }
            if (accumulateTriangles(prim, accessors)) triangles += accumulateTriangles(prim, accessors);
          } else if (typeof prim.indices === 'number') {
            triangles += Math.floor((accessors[prim.indices]?.count || 0) / 3);
          }
        }
      }
    }
  }
  const size = hasBounds ? [max[0] - min[0], max[1] - min[1], max[2] - min[2]].map((v) => Math.round(v * 1000) / 1000) : null;
  return {
    generator: json.asset?.generator || '',
    nodes: nodes.length,
    meshes: meshes.length,
    materials: materials.length,
    textures: (json.textures || []).length,
    images: (json.images || []).length,
    skins: (json.skins || []).length,
    animations,
    vertices,
    triangles,
    sizeMetersApprox: size,
    nodeNames: nodes.slice(0, 12).map((n) => n.name).filter(Boolean),
    materialNames: materials.slice(0, 8).map((m) => m.name).filter(Boolean),
  };
}

function accumulateTriangles(prim, accessors) {
  if (typeof prim.indices === 'number') return Math.floor((accessors[prim.indices]?.count || 0) / 3);
  const pos = prim.attributes?.POSITION;
  return pos !== undefined ? Math.floor((accessors[pos]?.count || 0) / 3) : 0;
}

const src = process.argv[2];
if (!src) {
  console.error('Использование: node scripts/inspect-glb.mjs <url-или-путь.glb>');
  process.exit(1);
}
try {
  let parsed;
  if (/^https?:\/\//i.test(src)) {
    parsed = await fetchJsonChunk(src);
  } else {
    parsed = parseGlbJson(fs.readFileSync(src));
  }
  const info = summarize(parsed.json);
  console.log(JSON.stringify({ source: src, glbVersion: parsed.version, ...info }, null, 2));
} catch (e) {
  console.error(`[inspect-glb] ${e instanceof Error ? e.message : e}`);
  process.exit(1);
}
