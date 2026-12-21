import JSZip from 'jszip';
import { validateLesson, type Lesson } from '../engine/core/schema';
import { VS25Native, isNativePlatform, type Vs25FolderScan } from './nativeBridge';

const EXT_KEY = 'vs25.external.v1';

export interface ExternalLessonEntry {
  id: string;
  title: string;
  subject: string;
  grade: number;
  slidesCount: number;
  source: 'github';
  fileName: string;
  importedAt: number;
  json: Lesson;
}

export function listExternalLessons(): ExternalLessonEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(EXT_KEY) ?? '[]');
    return Array.isArray(raw) ? raw : [];
  } catch { return []; }
}

export function saveExternalLesson(lesson: Lesson, fileName: string): ExternalLessonEntry {
  const valid = validateLesson(lesson);
  const entry: ExternalLessonEntry = {
    id: valid.id,
    title: valid.title,
    subject: valid.subject,
    grade: valid.grade,
    slidesCount: valid.slides.length,
    source: 'github',
    fileName,
    importedAt: Date.now(),
    json: valid,
  };
  const next = listExternalLessons().filter((x) => x.id !== entry.id);
  next.push(entry);
  localStorage.setItem(EXT_KEY, JSON.stringify(next));
  return entry;
}

export function removeExternalLesson(id: string): void {
  localStorage.setItem(EXT_KEY, JSON.stringify(listExternalLessons().filter((x) => x.id !== id)));
}

async function parseLessonFromZip(zipData: ArrayBuffer | Uint8Array | string, isBase64 = false): Promise<Lesson> {
  const zip = await JSZip.loadAsync(zipData, { base64: isBase64 });
  const jsonFile = Object.values(zip.files).find((f) => !f.dir && f.name.toLowerCase().endsWith('.json'));
  if (!jsonFile) throw new Error('В архиве .vs25.zip не найден JSON-файл урока');
  const text = await jsonFile.async('string');
  return validateLesson(JSON.parse(text));
}

/** Импорт файла .json или .vs25.zip с телефона или компьютера. */
export async function importLessonFile(file: File): Promise<ExternalLessonEntry> {
  const lower = file.name.toLowerCase();
  const lesson = lower.endsWith('.zip')
    ? await parseLessonFromZip(await file.arrayBuffer())
    : validateLesson(JSON.parse(await file.text()));
  return saveExternalLesson(lesson, file.name);
}

/** Подключение и сканирование /storage/emulated/0/Download/vs25 через Android SAF. */
export async function pickAndImportVs25Folder(): Promise<{ scan: Vs25FolderScan; imported: number; errors: string[] }> {
  if (!isNativePlatform()) {
    throw new Error('Выбор папки Download/vs25 через SAF доступен в Android APK (в браузере используйте кнопку «Импорт файла»).');
  }
  const scan = await VS25Native.pickVs25Folder();
  return importFromScan(scan);
}

export async function rescanVs25Folder(): Promise<{ scan: Vs25FolderScan; imported: number; errors: string[] }> {
  if (!isNativePlatform()) return { scan: { uri: '', displayName: '', files: [] }, imported: 0, errors: [] };
  const scan = await VS25Native.scanVs25Folder();
  return importFromScan(scan);
}

async function importFromScan(scan: Vs25FolderScan): Promise<{ scan: Vs25FolderScan; imported: number; errors: string[] }> {
  let imported = 0;
  const errors: string[] = [];
  for (const entry of scan.files) {
    const lower = entry.name.toLowerCase();
    if (!lower.endsWith('.json') && !lower.endsWith('.zip')) continue;
    try {
      const lesson = lower.endsWith('.zip')
        ? await parseLessonFromZip((await VS25Native.readVs25Asset({ uri: entry.uri, base64: true })).content, true)
        : validateLesson(JSON.parse((await VS25Native.readVs25Asset({ uri: entry.uri })).content));
      saveExternalLesson(lesson, entry.relativePath || entry.name);
      imported++;
    } catch (e) {
      errors.push(`${entry.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { scan, imported, errors };
}

/** Экспорт урока прямо в /storage/emulated/0/Download/vs25 (Android) или скачивание файла (веб). */
export async function exportLessonToVs25(lesson: Lesson): Promise<string> {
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
