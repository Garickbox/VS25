import example from '../engine/lessons/example.json';
import type { Lesson } from '../engine/core/schema';

export interface LessonEntry {
  id: string;
  title: string;
  subject: string;
  grade: number;
  slidesCount: number;
  source: 'builtin' | 'generated' | 'github';
  json: unknown;
}

// Реестр: сюда попадают все уроки (вшитые + сгенерированные + синхронизированные)
export const LESSON_REGISTRY: LessonEntry[] = [
  {
    id: (example as Lesson).id,
    title: (example as Lesson).title,
    subject: (example as Lesson).subject,
    grade: (example as Lesson).grade,
    slidesCount: (example as Lesson).slides.length,
    source: 'builtin',
    json: example,
  },
];

export function getLessonById(id: string): LessonEntry | undefined {
  return LESSON_REGISTRY.find((l) => l.id === id);
}
