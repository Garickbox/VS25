import { VS25Native, isNativePlatform, type Vs25FolderEntry, type Vs25FolderScan } from './nativeBridge';
import { buildSceneGuidePrompt } from '../engine/video/videoScenes';

export interface AssetIndexEntry {
  id: string;
  title: string;
  source: 'mint' | 'polyfork' | 'toxsam' | 'local' | string;
  license?: string;
  cat?: string;
  catLabel?: string;
  kb?: number;
  tris?: number;
  dims?: number[] | null;
  desc?: string;
  glb?: string;
  localFile?: string;
}

export interface AssetSectionSummary {
  source: string;
  category: string;
  label: string;
  count: number;
  totalMB?: number;
  file: string;
}

export interface AssetCatalogConfig {
  baseUrl: string;
  updatedAt: number;
  totalGlb: number;
  sections: Record<string, AssetSectionSummary>;
}

const CFG_KEY = 'vs25.assetCatalog.cfg.v1';
const LOCAL_MODELS_KEY = 'vs25.assetCatalog.localModels.v1';
const SECTION_CACHE_PREFIX = 'vs25.assetSection.v1.';

export const DEFAULT_ASSETS_BASE_URL = 'https://raw.githubusercontent.com/Garickbox/VS25-assets/main/';
const LIVE_MINT_URL = 'https://raw.githubusercontent.com/mintdotgg/free-3d-models/main/catalog.json';

let localEntryMap = new Map<string, Vs25FolderEntry>();
let blobUrlCache = new Map<string, string>();
let indexModelsCache: AssetIndexEntry[] | null = null;
/** In-flight кэш промисов resolveModelSource: параллельные вызовы для одного assetId
 *  не инициируют повторную загрузку модели. */
let inFlightCache = new Map<string, Promise<{ url: string; origin: 'local' | 'remote' } | null>>();

function normBase(url: string): string {
  const clean = (url || DEFAULT_ASSETS_BASE_URL).trim();
  return clean.endsWith('/') ? clean : `${clean}/`;
}

export function loadAssetConfig(): AssetCatalogConfig {
  try {
    const raw = JSON.parse(localStorage.getItem(CFG_KEY) || '{}') as Partial<AssetCatalogConfig>;
    return {
      baseUrl: normBase(raw.baseUrl || DEFAULT_ASSETS_BASE_URL),
      updatedAt: Number(raw.updatedAt) || 0,
      totalGlb: Number(raw.totalGlb) || 0,
      sections: raw.sections && typeof raw.sections === 'object' ? raw.sections : {},
    };
  } catch {
    return { baseUrl: DEFAULT_ASSETS_BASE_URL, updatedAt: 0, totalGlb: 0, sections: {} };
  }
}

export function saveAssetConfig(cfg: AssetCatalogConfig): void {
  try {
    localStorage.setItem(CFG_KEY, JSON.stringify({ ...cfg, baseUrl: normBase(cfg.baseUrl) }));
  } catch { /* ignore quota */ }
}

export function saveAssetBaseUrl(baseUrl: string): AssetCatalogConfig {
  const next = { ...loadAssetConfig(), baseUrl: normBase(baseUrl) };
  saveAssetConfig(next);
  return next;
}

export function getLocalModelIds(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_MODELS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

/** Вызывается при сканировании папки Download/vs25 — регистрирует .glb и читает локальный индекс. */
export async function registerLocalScan(scan: Vs25FolderScan): Promise<{ modelsCount: number; indexLoaded: boolean }> {
  const nextMap = new Map<string, Vs25FolderEntry>();
  const ids: string[] = [];
  let indexLoaded = false;

  for (const entry of scan.files) {
    const lower = (entry.relativePath || entry.name).toLowerCase();
    if (lower.endsWith('.glb')) {
      const id = entry.name.replace(/\.glb$/i, '');
      nextMap.set(id, entry);
      nextMap.set(id.toLowerCase(), entry);
      ids.push(id);
    }
  }

  localEntryMap = nextMap;
  try { localStorage.setItem(LOCAL_MODELS_KEY, JSON.stringify(ids)); } catch { /* ignore */ }

  // Ищем локальный catalog_index.json / assets_catalog.json / catalog.json внутри Download/vs25
  const catEntry = scan.files.find((f) => {
    const n = f.name.toLowerCase();
    return n === 'catalog_index.json' || n === 'assets_catalog.json' || n === 'catalog.json';
  });
  if (catEntry && isNativePlatform()) {
    try {
      const { content } = await VS25Native.readVs25Asset({ uri: catEntry.uri });
      const parsed = JSON.parse(content) as {
        totalGlb?: number;
        sections?: Record<string, AssetSectionSummary>;
        models?: AssetIndexEntry[];
      };
      if (parsed && (Array.isArray(parsed.models) || parsed.sections)) {
        if (Array.isArray(parsed.models)) indexModelsCache = parsed.models;
        saveAssetConfig({
          ...loadAssetConfig(),
          updatedAt: Date.now(),
          totalGlb: parsed.totalGlb ?? parsed.models?.length ?? 0,
          sections: parsed.sections ?? {},
        });
        indexLoaded = true;
      }
    } catch { /* ignore bad local catalog */ }
  }

  return { modelsCount: ids.length, indexLoaded };
}

/** Синхронизирует индекс с удалённого репо (VS25-assets) или запасного Mint-каталога. */
export async function syncRemoteAssetIndex(baseUrlOverride?: string): Promise<{ total: number; sections: number; source: string }> {
  const baseUrl = normBase(baseUrlOverride || loadAssetConfig().baseUrl);
  const candidates = [
    { url: `${baseUrl}catalog_index.json`, label: baseUrl },
    { url: `${baseUrl}catalog.json`, label: baseUrl },
  ];
  for (const c of candidates) {
    try {
      const r = await fetch(c.url, { cache: 'no-store' });
      if (!r.ok) continue;
      const data = await r.json() as {
        totalGlb?: number;
        count?: number;
        sections?: Record<string, AssetSectionSummary>;
        models?: AssetIndexEntry[];
      };
      if (Array.isArray(data.models) && data.models.length > 0) {
        indexModelsCache = data.models;
        const sections = data.sections ?? {};
        saveAssetConfig({
          baseUrl,
          updatedAt: Date.now(),
          totalGlb: data.totalGlb ?? data.count ?? data.models.length,
          sections,
        });
        return { total: data.models.length, sections: Object.keys(sections).length, source: c.label };
      }
    } catch { /* try next */ }
  }

  // Fallback: живой каталог Mint (CC0, 8 529 GLB с размерами в метрах)
  const r = await fetch(LIVE_MINT_URL, { cache: 'default' });
  if (!r.ok) throw new Error(`Не удалось загрузить индекс (${r.status})`);
  const mintRaw = await r.json() as Array<Record<string, unknown>>;
  const models: AssetIndexEntry[] = [];
  const sections: Record<string, AssetSectionSummary> = {};
  for (const x of mintRaw) {
    const slug = String(x.slug ?? '');
    const glb = String(x.glbUrl ?? '');
    if (!slug || !glb) continue;
    const cat = String(x.category ?? 'other');
    const catLabel = String(x.categoryName ?? cat);
    models.push({
      id: `mint-${slug}`,
      title: String(x.name ?? slug),
      source: 'mint',
      license: 'CC0 1.0',
      cat,
      catLabel,
      kb: x.glbBytes ? Math.round(Number(x.glbBytes) / 1024) : 0,
      tris: Number(x.triangles) || 0,
      dims: Array.isArray(x.dimensionsMeters) ? x.dimensionsMeters.map(Number) : null,
      desc: String(x.description ?? '').slice(0, 140),
      glb,
    });
    const sk = `mint_${cat}`;
    if (!sections[sk]) {
      sections[sk] = { source: 'mint', category: cat, label: catLabel, count: 0, file: `sections/${sk}.json` };
    }
    sections[sk].count += 1;
  }
  indexModelsCache = models;
  saveAssetConfig({ baseUrl, updatedAt: Date.now(), totalGlb: models.length, sections });
  try {
    // Кэшируем компактный словарь по ключевым учебным разделам
    const schoolCats = ['space', 'medical-science', 'office-school', 'electronics', 'tools', 'aircraft', 'trains-transit', 'cars', 'sports', 'music', 'plants'];
    for (const c of schoolCats) {
      const subset = models.filter((m) => m.cat === c).slice(0, 60);
      if (subset.length > 0) {
        localStorage.setItem(`${SECTION_CACHE_PREFIX}mint_${c}`, JSON.stringify(subset));
      }
    }
  } catch { /* ignore quota */ }
  return { total: models.length, sections: Object.keys(sections).length, source: 'Mint CC0 (онлайн)' };
}

function base64ToBlobUrl(b64: string, mime = 'model/gltf-binary'): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}

/**
 * Единая точка разрешения 3D-модели:
 * 1) сначала ищет локальный файл в Download/vs25/models/<id>.glb (100% офлайн!)
 * 2) иначе берёт URL из урока (fallbackUrl) или из индекса каталога.
 */
export async function resolveModelSource(assetId: string, fallbackUrl?: string): Promise<{ url: string; origin: 'local' | 'remote' } | null> {
  const inFlight = inFlightCache.get(assetId);
  if (inFlight) return inFlight;

  const promise = (async (): Promise<{ url: string; origin: 'local' | 'remote' } | null> => {
    if (blobUrlCache.has(assetId)) {
      return { url: blobUrlCache.get(assetId)!, origin: 'local' };
    }
    const cleanId = assetId.replace(/\.glb$/i, '');
    const localEntry = localEntryMap.get(cleanId) || localEntryMap.get(cleanId.toLowerCase());
    if (localEntry && isNativePlatform()) {
      try {
        const { content } = await VS25Native.readVs25Asset({ uri: localEntry.uri, base64: true });
        const blobUrl = base64ToBlobUrl(content);
        blobUrlCache.set(assetId, blobUrl);
        return { url: blobUrl, origin: 'local' };
      } catch { /* fall through to remote */ }
    }
    if (fallbackUrl && /^https?:\/\//i.test(fallbackUrl)) {
      return { url: fallbackUrl, origin: 'remote' };
    }
    if (indexModelsCache) {
      const found = indexModelsCache.find((m) => m.id === cleanId);
      if (found?.glb) return { url: found.glb, origin: 'remote' };
    }
    return null;
  })();

  inFlightCache.set(assetId, promise);
  try {
    return await promise;
  } finally {
    inFlightCache.delete(assetId);
  }
}

const KEYWORD_TO_SECTIONS: Array<{ re: RegExp; cats: string[] }> = [
  { re: /ракет|косм|планет|орбит|импульс|спутник|астро|лун|марс|звезд|гравит|ньютон/i, cats: ['mint_space', 'mint_aircraft'] },
  { re: /электр|ток|цеп|резистор|конденсатор|напряж|ом|магнит|компьют|микросхем|робот|информат/i, cats: ['mint_electronics', 'mint_tools'] },
  { re: /оптик|свет|линз|призм|зеркал|лазер|волн|звук|акуст|музык|колебан/i, cats: ['mint_medical-science', 'mint_music', 'mint_electronics'] },
  { re: /клетк|сердц|орган|мозг|днк|атом|молекул|хим|лабор|микроскоп|медиц|биол/i, cats: ['mint_medical-science'] },
  { re: /скорост|ускорен|машин|авто|движ|тормоз|поезд|сил|трен|механ|рычаг|блок|спорт/i, cats: ['mint_cars', 'mint_trains-transit', 'mint_sports', 'mint_tools'] },
  { re: /самол|авиац|крыл|аэро|давлен|бернул|подъём|воздух|лодк|архимед|плаван|жидкост/i, cats: ['mint_aircraft', 'mint_boats'] },
  { re: /растен|экол|природ|лес|животн|фотосинтез/i, cats: ['mint_plants', 'mint_wild-animals'] },
  { re: /класс|школ|доск|офис|финанс|бюджет|вероятн|кубик|монет/i, cats: ['mint_office-school'] },
];

export function pickSectionsForTopic(topic: string, subject: string): string[] {
  const text = `${topic} ${subject}`;
  const out = new Set<string>();
  for (const rule of KEYWORD_TO_SECTIONS) {
    if (rule.re.test(text)) rule.cats.forEach((c) => out.add(c));
  }
  if (out.size === 0) {
    out.add(subject === 'physics' ? 'mint_space' : 'mint_office-school');
    out.add('mint_medical-science');
  }
  return Array.from(out).slice(0, 3);
}

export function pickCandidateModels(topic: string, subject: string, limit = 24): AssetIndexEntry[] {
  const secs = pickSectionsForTopic(topic, subject);
  const pool: AssetIndexEntry[] = [];
  const localIds = new Set(getLocalModelIds());

  if (indexModelsCache && indexModelsCache.length > 0) {
    for (const m of indexModelsCache) {
      if (secs.includes(`${m.source}_${m.cat}`)) pool.push(m);
    }
  } else {
    for (const sk of secs) {
      try {
        const cached = JSON.parse(localStorage.getItem(`${SECTION_CACHE_PREFIX}${sk}`) || '[]') as AssetIndexEntry[];
        if (Array.isArray(cached)) pool.push(...cached);
      } catch { /* ignore */ }
    }
  }

  const tokens = topic.toLowerCase().split(/[^a-zа-яё0-9]+/i).filter((t) => t.length >= 3);
  const scored = pool.map((m) => {
    const hay = `${m.title} ${m.id} ${m.desc || ''}`.toLowerCase();
    let score = localIds.has(m.id) ? 5 : 0;
    for (const tok of tokens) if (hay.includes(tok)) score += 3;
    return { m, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.m);
}

/**
 * Компактная памятка для ИИ: объясняет структуру хранения VS25
 * и передаёт только 20–24 подходящих паспорта моделей вместо всех 13 876.
 */
export function buildAssetManifestPrompt(topic: string, subject: string): string {
  const cfg = loadAssetConfig();
  const secs = pickSectionsForTopic(topic, subject);
  const localIds = new Set(getLocalModelIds());
  const candidates = pickCandidateModels(topic, subject, 24);

  const lines = [
    'АРХИТЕКТУРА 3D-МОДЕЛЕЙ ПРИЛОЖЕНИЯ VS25 (ВАЖНО):',
    '- В APK 3D-модели НЕ вшиты. Вся база живёт внешне (VS25-assets / Download/vs25/).',
    '- Локальная папка ученика (офлайн): Download/vs25/models/<id>.glb, индекс: Download/vs25/assets/catalog_index.json, разделы: Download/vs25/assets/sections/*.json.',
    `- Резервный онлайн-репозиторий (админ/сборка): ${cfg.baseUrl}`,
    `- Для темы "${topic}" выбраны разделы: ${secs.join(', ')}.`,
    `- Локально уже скачано .glb: ${localIds.size} шт.`,
    '- ДОПУСТИМЫЕ 3D-СЦЕНЫ (значение scene в каждой реплике и главе):',
    buildSceneGuidePrompt(),
    '- Для внешних GLB-моделей ставь scene: "glb" и указывай assetId из массива assets[].',
  ];

  if (candidates.length > 0) {
    lines.push('- ДОСТУПНЫЕ ПАСПОРТА МОДЕЛЕЙ (используй ТОЛЬКО реальные id и url отсюда, ничего не выдумывай):');
    for (const m of candidates) {
      const dims = Array.isArray(m.dims) && m.dims.length === 3
        ? `${m.dims[0].toFixed(2)}x${m.dims[1].toFixed(2)}x${m.dims[2].toFixed(2)}m`
        : 'auto';
      const loc = localIds.has(m.id) ? ' [LOCAL]' : '';
      lines.push(`  • id="${m.id}"${loc} | "${m.title}" | dims=${dims} | url="${m.glb || ''}"`);
    }
  } else {
    lines.push('- Индекс моделей ещё не синхронизирован: используй встроенные офлайн-сцены "sound", "ohm", "rocket", "collision", "field" (либо не выдумывай несуществующие GLB URL).');
  }

  return lines.join('\n');
}
