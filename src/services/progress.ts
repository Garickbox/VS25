export interface Attempt {
  profileId: string;
  lessonId: string;
  slidesCompleted: number;
  totalSlides: number;
  completedAt: number;
  grade?: 2 | 3 | 4 | 5;
  teacherComment?: string;
  synced?: boolean;
  /** Автооценка за интерактив (0..100) и её детализация. */
  scorePct?: number;
  quizTotal?: number;
  quizCorrect?: number;
  tfTotal?: number;
  tfCorrect?: number;
  numericTotal?: number;
  numericCorrect?: number;
  boardsDone?: number;
  boardsTotal?: number;
  notesDone?: number;
  notesTotal?: number;
  interactiveDone?: number;
  interactiveTotal?: number;
}

const KEY = 'vs25_progress';

export function autoGrade(slidesCompleted: number, totalSlides: number): 2 | 3 | 4 | 5 {
  const pct = totalSlides > 0 ? slidesCompleted / totalSlides : 0;
  if (pct >= 0.9) return 5;
  if (pct >= 0.72) return 4;
  if (pct >= 0.5) return 3;
  return 2;
}

export function listAttempts(): Attempt[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; }
}

function saveAll(all: Attempt[]): void {
  localStorage.setItem(KEY, JSON.stringify(all));
}

export function recordAttempt(a: Attempt): void {
  const entry: Attempt = {
    ...a,
    grade: a.grade ?? autoGrade(a.slidesCompleted, a.totalSlides),
    synced: false,
  };
  const all = listAttempts().filter((x) => !(x.profileId === entry.profileId && x.lessonId === entry.lessonId));
  all.push(entry);
  saveAll(all);
}

export function updateAttemptGrade(profileId: string, lessonId: string, grade: 2 | 3 | 4 | 5, teacherComment: string): void {
  const all = listAttempts().map((a) =>
    a.profileId === profileId && a.lessonId === lessonId
      ? { ...a, grade, teacherComment: teacherComment.trim(), synced: false }
      : a,
  );
  saveAll(all);
}

export function markAttemptsSynced(keys: Set<string>): void {
  saveAll(listAttempts().map((a) => (keys.has(`${a.profileId}:${a.lessonId}`) ? { ...a, synced: true } : a)));
}

export function getAttempt(profileId: string, lessonId: string): Attempt | undefined {
  return listAttempts().find((a) => a.profileId === profileId && a.lessonId === lessonId);
}

export function attemptsForProfile(profileId: string): Attempt[] {
  return listAttempts().filter((a) => a.profileId === profileId);
}
