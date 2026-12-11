export interface Attempt { profileId: string; lessonId: string; slidesCompleted: number; totalSlides: number; completedAt: number; }
const KEY = 'vs25_progress';
export function listAttempts(): Attempt[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; }
}
export function recordAttempt(a: Attempt): void {
  const all = listAttempts().filter((x) => !(x.profileId === a.profileId && x.lessonId === a.lessonId));
  all.push(a); localStorage.setItem(KEY, JSON.stringify(all));
}
export function getAttempt(profileId: string, lessonId: string): Attempt | undefined {
  return listAttempts().find((a) => a.profileId === profileId && a.lessonId === lessonId);
}
export function attemptsForProfile(profileId: string): Attempt[] {
  return listAttempts().filter((a) => a.profileId === profileId);
}
