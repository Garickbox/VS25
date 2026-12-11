import type { LessonSummary } from '../engine/grader';
import { SUBJECT_LABELS, validateLessonJson, type Lesson } from '../engine/schema';
import { db, getOrCreateSettings, type StoredLessonProgress } from './db';
import { getNativePlugin } from './nativeBridge';

export interface VS25BackupPayload {
  format: 'vs25-backup-v1';
  exportedAt: string;
  studentName: string;
  customLessons: Lesson[];
  progress: StoredLessonProgress[];
}

export async function exportBackupToDevice(): Promise<{ locationLabel: string }> {
  const settings = await getOrCreateSettings();
  const customLessons = (await db.lessons.toArray()).map((r) => r.lesson);
  const progress = await db.progress.toArray();

  const payload: VS25BackupPayload = {
    format: 'vs25-backup-v1',
    exportedAt: new Date().toISOString(),
    studentName: settings.studentName,
    customLessons,
    progress,
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const fileName = `vs25-backup-${stamp}.json`;
  const content = JSON.stringify(payload, null, 2);

  const native = getNativePlugin();
  if (native) {
    const res = await native.saveBackupToDownloads({
      fileName,
      content,
      mimeType: 'application/json',
    });
    return { locationLabel: res.path };
  }

  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return { locationLabel: `Загрузки браузера/${fileName}` };
}

export async function importBackupFromJson(rawText: string): Promise<{
  restoredLessons: number;
  restoredProgress: number;
}> {
  const parsed = JSON.parse(rawText) as Partial<VS25BackupPayload>;
  if (parsed.format !== 'vs25-backup-v1') {
    throw new Error('Неподдерживаемый формат файла бэкапа.');
  }

  let restoredLessons = 0;
  if (Array.isArray(parsed.customLessons)) {
    for (const candidate of parsed.customLessons) {
      const check = validateLessonJson(candidate);
      if (check.ok) {
        await db.lessons.put({
          id: check.lesson.id,
          source: 'local',
          updatedAt: check.lesson.updatedAt,
          lesson: check.lesson,
        });
        restoredLessons += 1;
      }
    }
  }

  let restoredProgress = 0;
  if (Array.isArray(parsed.progress)) {
    for (const rec of parsed.progress) {
      if (rec && typeof rec.lessonId === 'string' && rec.steps) {
        await db.progress.put(rec);
        restoredProgress += 1;
      }
    }
  }

  return { restoredLessons, restoredProgress };
}

export function exportLessonSummaryPng(
  lesson: Lesson,
  summary: LessonSummary,
  studentName: string
): void {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 680;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Clean light editorial academic certificate background
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.strokeRect(32, 32, canvas.width - 64, canvas.height - 64);

  // Header accent strip
  ctx.fillStyle = '#0284C7';
  ctx.fillRect(32, 32, canvas.width - 64, 10);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 28px "Outfit", system-ui, sans-serif';
  ctx.fillText('VS25 · Итоговый лист урока', 72, 108);

  ctx.fillStyle = '#475569';
  ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `${SUBJECT_LABELS[lesson.subject]} · ${lesson.grade} класс · ${new Date().toLocaleDateString('ru-RU')}`,
    72,
    146
  );

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 38px "Outfit", system-ui, sans-serif';
  wrapCanvasText(ctx, lesson.title, 72, 224, 1040, 48);

  ctx.fillStyle = '#334155';
  ctx.font = '500 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(`Ученик: ${studentName || 'Ученик'}`, 72, 344);

  // Score cards
  drawMetricBox(ctx, 72, 396, 320, 180, 'Итоговые баллы', `${summary.totalScore} / ${summary.maxScore}`);
  drawMetricBox(ctx, 424, 396, 320, 180, 'Выполнение', `${summary.percent}%`);
  drawMetricBox(
    ctx,
    776,
    396,
    352,
    180,
    'Школьная отметка',
    `${summary.schoolGrade}`,
    summary.schoolGrade >= 4 ? '#059669' : summary.schoolGrade === 3 ? '#D97706' : '#DC2626'
  );

  ctx.fillStyle = '#64748B';
  ctx.font = '400 18px "JetBrains Mono", monospace';
  ctx.fillText(
    `Пройдено шагов: ${summary.completedSteps} из ${summary.totalSteps} · ID урока: ${lesson.id}`,
    72,
    622
  );

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vs25-${lesson.id}-result.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 'image/png');
}

function drawMetricBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  value: string,
  valueColor = '#0F172A'
) {
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);

  ctx.fillStyle = '#64748B';
  ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(label, x + 28, y + 52);

  ctx.fillStyle = valueColor;
  ctx.font = '700 54px "Outfit", system-ui, sans-serif';
  ctx.fillText(value, x + 28, y + 132);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.split(' ');
  let line = '';
  let currentY = y;

  for (let i = 0; i < words.length; i += 1) {
    const testLine = line + words[i] + ' ';
    if (ctx.measureText(testLine).width > maxWidth && i > 0) {
      ctx.fillText(line.trim(), x, currentY);
      line = words[i] + ' ';
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  ctx.fillText(line.trim(), x, currentY);
}
