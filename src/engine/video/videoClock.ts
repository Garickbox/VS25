import type { NotebookCue, VideoChapter, VideoCue, VideoLesson } from './videoSchema';

export function formatTimeMs(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function findActiveCue(lesson: VideoLesson, timeMs: number): { cue: VideoCue; index: number } {
  const cues = lesson.cues;
  if (timeMs <= cues[0].startMs) return { cue: cues[0], index: 0 };
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (timeMs >= c.startMs && timeMs < c.endMs) return { cue: c, index: i };
  }
  return { cue: cues[cues.length - 1], index: cues.length - 1 };
}

export function findActiveChapter(lesson: VideoLesson, timeMs: number): VideoChapter {
  let active = lesson.chapters[0];
  for (const ch of lesson.chapters) {
    if (timeMs >= ch.startMs) active = ch;
    else break;
  }
  return active;
}

export function findPassedNotebookCues(lesson: VideoLesson, timeMs: number): Array<{ cue: NotebookCue; timeMs: number }> {
  const out: Array<{ cue: NotebookCue; timeMs: number }> = [];
  for (const c of lesson.cues) {
    if (c.notebook && timeMs >= c.startMs) out.push({ cue: c.notebook, timeMs: c.startMs });
  }
  return out;
}

export interface CueSlice {
  text: string;
  wordOffset: number;
  totalWords: number;
  localFraction: number;
}

/**
 * Вычисляет точный фрагмент текста для живой перемотки со звуком:
 * при seek на середину реплики речь подхватывается с ближайшей границы слова.
 */
export function sliceCueAtTime(cue: VideoCue, timeMs: number): CueSlice {
  const dur = Math.max(1, cue.endMs - cue.startMs);
  const frac = Math.min(0.98, Math.max(0, (timeMs - cue.startMs) / dur));
  const words = cue.text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const totalWords = Math.max(1, words.length);
  const wordOffset = Math.min(totalWords - 1, Math.floor(frac * totalWords));
  return {
    text: words.slice(wordOffset).join(' '),
    wordOffset,
    totalWords,
    localFraction: frac,
  };
}

/** Вычисляет плавный прогресс 3D-эффекта (0..1) для текущего времени t. */
export function computeFxPhase(cue: VideoCue, timeMs: number): number {
  const dur = Math.max(1, cue.endMs - cue.startMs);
  const local = Math.min(1, Math.max(0, (timeMs - cue.startMs) / dur));
  const from = cue.fxFrom ?? 0;
  const to = cue.fxTo ?? 1;
  return from + (to - from) * local;
}

/** Собирает маркеры квизов, конспектов и лабораторий для таймлайн-полосы. */
export interface TimelineMarker {
  id: string;
  timeMs: number;
  kind: 'quiz' | 'lab' | 'notebook' | 'problem';
  label: string;
}

export function collectTimelineMarkers(lesson: VideoLesson): TimelineMarker[] {
  const list: TimelineMarker[] = [];
  for (const c of lesson.cues) {
    if (c.quiz) list.push({ id: `q-${c.id}`, timeMs: c.startMs, kind: 'quiz', label: 'Проверка знаний' });
    else if (c.pauseForLab) list.push({ id: `l-${c.id}`, timeMs: c.startMs, kind: 'lab', label: 'Лаборатория' });
    else if (c.boardProblem) list.push({ id: `p-${c.id}`, timeMs: c.startMs, kind: 'problem', label: c.boardProblem.title });
    else if (c.notebook) list.push({ id: `n-${c.id}`, timeMs: c.startMs, kind: 'notebook', label: c.notebook.heading });
  }
  return list;
}
