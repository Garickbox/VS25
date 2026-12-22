#!/usr/bin/env node
/**
 * Скачивает .glb-модели из assets[] видеоурока vs25-video-v1 в локальную папку,
 * чтобы урок работал офлайн: Download/vs25/models/<id>.glb.
 *
 * Использование:
 *   node scripts/download-lesson-models.mjs [путь-к-уроку.json] [папка-моделей] [--force] [--dry-run]
 *
 * По умолчанию берёт public/lessons/heat-capacity-8kl.json и папку
 * /storage/emulated/0/Download/vs25/models (если она существует), иначе ./Download/vs25/models.
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const positional = args.filter((a) => !a.startsWith('--'));
const force = flags.has('--force');
const dryRun = flags.has('--dry-run');

const root = process.cwd();
const lessonPath = path.resolve(root, positional[0] || 'public/lessons/heat-capacity-8kl.json');
const androidDir = '/storage/emulated/0/Download/vs25';
const fallbackDir = path.join(root, 'Download', 'vs25', 'models');
const outDir = positional[1]
  ? path.resolve(root, positional[1])
  : process.env.VS25_MODELS_DIR
    || (fs.existsSync(androidDir) ? path.join(androidDir, 'models') : fallbackDir);

function fail(msg) {
  console.error(`[models] ${msg}`);
  process.exit(1);
}

if (!fs.existsSync(lessonPath)) fail(`урок не найден: ${lessonPath}`);

let lesson;
try {
  lesson = JSON.parse(fs.readFileSync(lessonPath, 'utf-8'));
} catch (e) {
  fail(`не удалось прочитать JSON урока: ${e.message}`);
}
if (lesson.format !== 'vs25-video-v1') fail('ожидается урок формата vs25-video-v1');
const assets = Array.isArray(lesson.assets) ? lesson.assets : [];
if (assets.length === 0) fail('в уроке нет assets[] — скачивать нечего');

const usedIds = new Set((lesson.cues || []).map((c) => c.assetId).filter(Boolean));
const targets = assets.filter((a) => a && a.id && a.url && (!usedIds.size || usedIds.has(a.id)));

console.log(`[models] урок: ${lesson.title || lesson.id}`);
console.log(`[models] моделей к загрузке: ${targets.length} → ${outDir}${dryRun ? ' (dry-run)' : ''}`);

if (!dryRun) fs.mkdirSync(outDir, { recursive: true });

let downloaded = 0;
let skipped = 0;
let failed = 0;

for (const asset of targets) {
  const fileName = `${String(asset.id).replace(/[^a-z0-9._-]/gi, '_')}.glb`;
  const target = path.join(outDir, fileName);
  if (!force && fs.existsSync(target) && fs.statSync(target).size > 12) {
    skipped++;
    console.log(`  = ${fileName} (уже есть)`);
    continue;
  }
  if (!/^https?:\/\//i.test(asset.url)) {
    failed++;
    console.log(`  ! ${fileName}: некорректный URL`);
    continue;
  }
  if (dryRun) {
    console.log(`  ↓ ${fileName} ← ${asset.url}`);
    downloaded++;
    continue;
  }
  try {
    const res = await fetch(asset.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'glTF') {
      throw new Error('файл не является бинарным glTF (нет сигнатуры glTF)');
    }
    const tmp = `${target}.part`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, target);
    downloaded++;
    console.log(`  + ${fileName} (${(buf.length / 1024).toFixed(0)} КБ)`);
  } catch (e) {
    failed++;
    console.log(`  x ${fileName}: ${e.message}`);
  }
}

console.log(`[models] готово: скачано ${downloaded}, пропущено ${skipped}, ошибок ${failed}`);
if (failed > 0) process.exitCode = 1;
