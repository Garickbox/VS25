import chainV2 from '../engine/lessons/chain-v2.json';
import type { Lesson } from '../engine/core/schema';
import { listGenerated } from '../services/lessonGenerator';

export interface LessonEntry {
  id: string;
  title: string;
  subject: string;
  grade: number;
  slidesCount: number;
  source: 'builtin' | 'generated' | 'github';
  json: unknown;
}

const asLesson = (x: unknown): Lesson => x as unknown as Lesson;
const ch2 = asLesson(chainV2);

export const LESSON_REGISTRY: LessonEntry[] = [
  {
    id: ch2.id,
    title: ch2.title,
    subject: ch2.subject,
    grade: ch2.grade,
    slidesCount: ch2.slides.length,
    source: 'builtin',
    json: chainV2,
  },
];

export function getAllLessons(): LessonEntry[] {
  const gen: LessonEntry[] = listGenerated().map((g) => ({
    id: g.id, title: g.title, subject: g.subject, grade: g.grade,
    slidesCount: g.slidesCount, source: 'generated', json: g.json,
  }));
  return [...LESSON_REGISTRY, ...gen];
}

export function getLessonById(id: string): LessonEntry | undefined {
  return getAllLessons().find((l) => l.id === id);
}
