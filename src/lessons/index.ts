import showcase from './showcase.json';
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
const mainShowcase = asLesson(showcase);

export const LESSON_REGISTRY: LessonEntry[] = [
  {
    id: mainShowcase.id,
    title: mainShowcase.title,
    subject: mainShowcase.subject,
    grade: mainShowcase.grade,
    slidesCount: mainShowcase.slides.length,
    source: 'builtin',
    json: showcase,
  },
];

export function getAllLessons(): LessonEntry[] {
  const gen: LessonEntry[] = listGenerated().map((g) => ({
    id: g.id,
    title: g.title,
    subject: g.subject,
    grade: g.grade,
    slidesCount: g.slidesCount,
    source: 'generated',
    json: g.json,
  }));
  return [...LESSON_REGISTRY, ...gen];
}

export function getLessonById(id: string): LessonEntry | undefined {
  return getAllLessons().find((l) => l.id === id);
}
