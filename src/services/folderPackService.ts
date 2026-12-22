import JSZip from 'jszip';
import { validateLesson, type Lesson } from '../engine/core/schema';
import { isVideoLesson, validateVideoLesson, type VideoLesson } from '../engine/video/videoSchema';
import { VS25Native, isNativePlatform, type Vs25FolderScan } from './nativeBridge';
import { registerLocalScan } from './assetCatalogService';

const EXT_KEY = 'vs25.external.v1';

export type AnyLessonJson = VideoLesson | Lesson;

export interface ExternalLessonEntry {
  id: string;
  title: string;
  subject: string;
  grade: number;
  slidesCount: number;
  source: 'github';
  fileName: string;
  importedAt: number;
  json: AnyLessonJson;
}

function parseAnyLesson(raw: unknown): { id: string; title: string; subject: string; grade: number; count: number; json: AnyLessonJson } {
  if (isVideoLesson(raw)) {
    const v = validateVideoLesson(raw);
    return { id: v.id, title: v.title, subject: v.subject, grade: v.grade, count: v.cues.length, json: v };
  }
  const l = validateLesson(raw);
  return { id: l.id, title: l.title, subject: l.subject, grade: l.grade, count: l.slides.length, json: l };
}

export function listExternalLessons(): ExternalLessonEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(EXT_KEY) ?? '[]');
    return Array.isArray(raw) ? raw : [];
  } catch { return []; }
}

export function saveExternalLesson(raw: unknown, fileName: string): ExternalLessonEntry {
  const parsed = parseAnyLesson(raw);
  const entry: ExternalLessonEntry = {
    id: parsed.id,
    title: parsed.title,
    subject: parsed.subject,
    grade: parsed.grade,
    slidesCount: parsed.count,
    source: 'github',
    fileName,
    importedAt: Date.now(),
    json: parsed.json,
  };
  const next = listExternalLessons().filter((x) => x.id !== entry.id);
  next.push(entry);
  localStorage.setItem(EXT_KEY, JSON.stringify(next));
  return entry;
}

export function removeExternalLesson(id: string): void {
  localStorage.setItem(EXT_KEY, JSON.stringify(listExternalLessons().filter((x) => x.id !== id)));
}

async function parseLessonFromZip(zipData: ArrayBuffer | Uint8Array | string, isBase64 = false): Promise<unknown> {
  const zip = await JSZip.loadAsync(zipData, { base64: isBase64 });
  const jsonFile = Object.values(zip.files).find((f) => !f.dir && f.name.toLowerCase().endsWith('.json'));
  if (!jsonFile) throw new Error('В архиве не найден JSON-файл урока');
  return JSON.parse(await jsonFile.async('string'));
}

export async function importLessonFile(file: File): Promise<ExternalLessonEntry> {
  const lower = file.name.toLowerCase();
  const raw = lower.endsWith('.zip')
    ? await parseLessonFromZip(await file.arrayBuffer())
    : JSON.parse(await file.text());
  return saveExternalLesson(raw, file.name);
}

export async function pickAndImportVs25Folder(): Promise<{ scan: Vs25FolderScan; imported: number; modelsCount: number; indexLoaded: boolean; errors: string[] }> {
  if (!isNativePlatform()) {
    throw new Error('Выбор папки Download/vs25 доступен в Android APK (в браузере нажмите «Импорт .json/.zip»).');
  }
  return importFromScan(await VS25Native.pickVs25Folder());
}

export async function rescanVs25Folder(): Promise<{ scan: Vs25FolderScan; imported: number; modelsCount: number; indexLoaded: boolean; errors: string[] }> {
  if (!isNativePlatform()) return { scan: { uri: '', displayName: '', files: [] }, imported: 0, modelsCount: 0, indexLoaded: false, errors: [] };
  return importFromScan(await VS25Native.scanVs25Folder());
}

function isAssetMetaJson(entryPath: string, name: string): boolean {
  const p = entryPath.toLowerCase();
  const n = name.toLowerCase();
  return (
    n === 'catalog.json' ||
    n === 'catalog_index.json' ||
    n === 'assets_catalog.json' ||
    n.endsWith('.passport.json') ||
    p.includes('/assets/') ||
    p.includes('/sections/') ||
    p.includes('/passports/')
  );
}

async function importFromScan(scan: Vs25FolderScan): Promise<{ scan: Vs25FolderScan; imported: number; modelsCount: number; indexLoaded: boolean; errors: string[] }> {
  const { modelsCount, indexLoaded } = await registerLocalScan(scan);
  let imported = 0;
  const errors: string[] = [];
  for (const entry of scan.files) {
    const lower = entry.name.toLowerCase();
    const rel = entry.relativePath || entry.name;
    if (!lower.endsWith('.json') && !lower.endsWith('.zip')) continue;
    if (lower.endsWith('.json') && isAssetMetaJson(rel, entry.name)) continue;
    try {
      const raw = lower.endsWith('.zip')
        ? await parseLessonFromZip((await VS25Native.readVs25Asset({ uri: entry.uri, base64: true })).content, true)
        : JSON.parse((await VS25Native.readVs25Asset({ uri: entry.uri })).content);
      saveExternalLesson(raw, rel);
      imported++;
    } catch (e) {
      errors.push(`${entry.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { scan, imported, modelsCount, indexLoaded, errors };
}

export async function exportLessonToVs25(lesson: AnyLessonJson): Promise<string> {
  const fileName = `${lesson.id.replace(/[^a-z0-9_-]/gi, '-') || 'vs25-lesson'}.json`;
  const content = JSON.stringify(lesson, null, 2);
  if (isNativePlatform()) {
    const { path } = await VS25Native.saveVs25Package({ fileName, content, mimeType: 'application/json' });
    return `Сохранено: ${path}`;
  }
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return `Скачано: ${fileName}`;
}
