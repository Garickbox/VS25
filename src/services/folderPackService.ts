import JSZip from 'jszip';
import { validateLessonJson, type Lesson } from '../engine/schema';
import { db, type StoredCachedSim } from './db';
import { getNativePlugin, type Vs25FolderScan } from './nativeBridge';

export interface FolderImportReport {
  folderName: string;
  lessonsImported: number;
  simsImported: number;
  errors: string[];
}

/**
 * Экспортирует урок в переносимый архив .vs25.zip (совместимый с папкой Download/vs25).
 * Можно закинуть с ПК или Telegram прямо на телефон ученика без пересборки APK.
 */
export async function exportLessonPackageZip(lesson: Lesson): Promise<{ fileName: string; blob: Blob }> {
  const zip = new JSZip();
  const safeId = lesson.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const manifest = {
    format: 'vs25-pack',
    version: 2,
    id: lesson.id,
    title: lesson.title,
    subject: lesson.subject,
    grade: lesson.grade,
    updatedAt: lesson.updatedAt,
    exportedAt: new Date().toISOString(),
    entryFile: 'lesson.json',
  };
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('lesson.json', JSON.stringify(lesson, null, 2));
  const blob = await zip.generateAsync({ type: 'blob' });
  return { fileName: `${safeId}.vs25.zip`, blob };
}

export async function downloadBlob(blob: Blob, fileName: string): Promise<void> {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function saveLessonToVs25Folder(lesson: Lesson): Promise<string> {
  const safeId = lesson.id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const jsonText = JSON.stringify(lesson, null, 2);
  const native = getNativePlugin();
  if (native) {
    const res = await native.saveVs25Package({
      fileName: `${safeId}.lesson.json`,
      content: jsonText,
      mimeType: 'application/json',
    });
    return res.path;
  }
  const { fileName, blob } = await exportLessonPackageZip(lesson);
  await downloadBlob(blob, fileName);
  return `Загрузки/${fileName}`;
}

export async function importFilesList(files: FileList | File[]): Promise<FolderImportReport> {
  const report: FolderImportReport = {
    folderName: 'Download/vs25',
    lessonsImported: 0,
    simsImported: 0,
    errors: [],
  };
  const arr = Array.from(files);

  for (const file of arr) {
    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const res = validateLessonJson(parsed);
        if (res.ok) {
          await db.lessons.put({
            id: res.lesson.id,
            source: 'folder',
            updatedAt: res.lesson.updatedAt,
            lesson: res.lesson,
          });
          report.lessonsImported += 1;
        } else if (!file.name.toLowerCase().includes('manifest')) {
          report.errors.push(`${file.name}: ${res.errors[0]}`);
        }
      } else if (lower.endsWith('.zip')) {
        const zip = await JSZip.loadAsync(file);
        const jsonEntries = Object.values(zip.files).filter(
          (f) => !f.dir && f.name.toLowerCase().endsWith('.json') && !f.name.toLowerCase().includes('manifest')
        );
        for (const entry of jsonEntries) {
          const text = await entry.async('string');
          const parsed = JSON.parse(text);
          const res = validateLessonJson(parsed);
          if (res.ok) {
            await db.lessons.put({
              id: res.lesson.id,
              source: 'folder',
              updatedAt: res.lesson.updatedAt,
              lesson: res.lesson,
            });
            report.lessonsImported += 1;
          } else {
            report.errors.push(`${entry.name}: ${res.errors[0]}`);
          }
        }
        const htmlEntries = Object.values(zip.files).filter(
          (f) => !f.dir && f.name.toLowerCase().endsWith('.html')
        );
        for (const entry of htmlEntries) {
          const html = await entry.async('string');
          const baseName = entry.name.split('/').pop() ?? entry.name;
          const sim: StoredCachedSim = {
            id: `sim_${baseName.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
            title: baseName.replace(/\.html$/i, ''),
            subject: 'physics',
            source: 'uploaded',
            htmlContent: html,
            sizeBytes: html.length,
            updatedAt: new Date().toISOString(),
          };
          await db.sims.put(sim);
          report.simsImported += 1;
        }
      } else if (lower.endsWith('.html')) {
        const html = await file.text();
        const sim: StoredCachedSim = {
          id: `sim_${file.name.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
          title: file.name.replace(/\.html$/i, ''),
          subject: 'physics',
          source: 'uploaded',
          htmlContent: html,
          sizeBytes: html.length,
          updatedAt: new Date().toISOString(),
        };
        await db.sims.put(sim);
        report.simsImported += 1;
      }
    } catch (err) {
      report.errors.push(`${file.name}: ${err instanceof Error ? err.message : 'Ошибка чтения'}`);
    }
  }

  return report;
}

export async function pickOrScanAndroidVs25Folder(pickNew: boolean): Promise<FolderImportReport> {
  const native = getNativePlugin();
  if (!native) {
    throw new Error('Выбор системной папки Download/vs25 работает в Android-сборке. В браузере используйте загрузку файлов или .vs25.zip.');
  }

  const scan: Vs25FolderScan = pickNew ? await native.pickVs25Folder() : await native.scanVs25Folder();
  const report: FolderImportReport = {
    folderName: scan.displayName || 'Download/vs25',
    lessonsImported: 0,
    simsImported: 0,
    errors: [],
  };

  for (const item of scan.files ?? []) {
    const lower = item.name.toLowerCase();
    try {
      if (lower.endsWith('.json') && !lower.includes('manifest')) {
        const { content } = await native.readVs25Asset({ uri: item.uri, base64: false });
        const res = validateLessonJson(JSON.parse(content));
        if (res.ok) {
          await db.lessons.put({
            id: res.lesson.id,
            source: 'folder',
            updatedAt: res.lesson.updatedAt,
            lesson: res.lesson,
          });
          report.lessonsImported += 1;
        } else {
          report.errors.push(`${item.relativePath}: ${res.errors[0]}`);
        }
      } else if (lower.endsWith('.html')) {
        const { content } = await native.readVs25Asset({ uri: item.uri, base64: false });
        await db.sims.put({
          id: `sim_${item.name.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
          title: item.name.replace(/\.html$/i, ''),
          subject: 'physics',
          source: 'phet',
          htmlContent: content,
          sizeBytes: content.length,
          updatedAt: new Date().toISOString(),
        });
        report.simsImported += 1;
      }
    } catch (err) {
      report.errors.push(`${item.relativePath}: ${err instanceof Error ? err.message : 'Ошибка чтения'}`);
    }
  }

  return report;
}
