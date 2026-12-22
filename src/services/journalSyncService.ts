import { listAttempts, markAttemptsSynced, autoGrade, type Attempt } from './progress';
import { listProfiles } from './profiles';
import { getAllLessons } from '../lessons';
import { loadSettings } from './settings';

function resolveJournalEndpoint(): string {
  const base = (loadSettings().pocketBaseUrl ?? '').trim().replace(/\/+$/, '');
  if (!base) throw new Error('Укажите URL сервера PocketBase в Настройках.');
  return `${base}/api/collections/journal_entries/records`;
}

export async function syncJournalToPocketBase(): Promise<{ pushed: number; failed: number }> {
  const url = resolveJournalEndpoint();
  const profiles = new Map(listProfiles().map((p) => [p.id, p]));
  const lessons = new Map(getAllLessons().map((l) => [l.id, l]));
  const pending = listAttempts().filter((a) => !a.synced);
  if (pending.length === 0) return { pushed: 0, failed: 0 };

  const ok = new Set<string>();
  let failed = 0;
  for (const a of pending) {
    const p = profiles.get(a.profileId);
    const l = lessons.get(a.lessonId);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student_id: a.profileId,
          student_name: p?.name ?? a.profileId,
          grade_class: p?.grade ?? null,
          lesson_id: a.lessonId,
          lesson_title: l?.title ?? a.lessonId,
          slides_completed: a.slidesCompleted,
          total_slides: a.totalSlides,
          score: a.grade ?? autoGrade(a.slidesCompleted, a.totalSlides),
          score_pct: a.scorePct ?? null,
          quiz_correct: a.quizCorrect ?? null,
          quiz_total: a.quizTotal ?? null,
          teacher_comment: a.teacherComment ?? '',
          completed_at: new Date(a.completedAt).toISOString(),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      ok.add(`${a.profileId}:${a.lessonId}`);
    } catch { failed++; }
  }
  if (ok.size > 0) markAttemptsSynced(ok);
  return { pushed: ok.size, failed };
}

function csvCell(v: string | number | undefined): string {
  const s = String(v ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

export function exportJournalCsv(rows: Attempt[]): void {
  const profiles = new Map(listProfiles().map((p) => [p.id, p]));
  const lessons = new Map(getAllLessons().map((l) => [l.id, l]));
  const header = ['Ученик', 'Класс', 'Урок', 'Пройдено', 'Всего', 'Оценка', 'Комментарий', 'Дата'];
  const lines = [
    header.map(csvCell).join(';'),
    ...rows.map((a) => {
      const p = profiles.get(a.profileId);
      const l = lessons.get(a.lessonId);
      return [
        p?.name ?? a.profileId,
        p?.grade ?? '',
        l?.title ?? a.lessonId,
        a.slidesCompleted,
        a.totalSlides,
        a.grade ?? autoGrade(a.slidesCompleted, a.totalSlides),
        a.teacherComment ?? '',
        new Date(a.completedAt).toLocaleString('ru-RU'),
      ].map(csvCell).join(';');
    }),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `vs25-journal-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
