import example from '../engine/lessons/example.json';
import chain from '../engine/lessons/chain.json';
import type { Lesson } from '../engine/core/schema';
import { listGenerated } from '../services/lessonGenerator';

export interface LessonEntry { id: string; title: string; subject: string; grade: number; slidesCount: number; source: 'builtin' | 'generated' | 'github'; json: unknown; }

export const LESSON_REGISTRY: LessonEntry[] = [{
  id: (example as Lesson).id,
  title: (example as Lesson).title,
  subject: (example as Lesson).subject,
  grade: (example as Lesson).grade,
  slidesCount: (example as Lesson).slides.length,
  source: 'builtin',
  json: example,
},
{
  id: (chain as Lesson).id,
  title: (chain as Lesson).title,
  subject: (chain as Lesson).subject,
  grade: (chain as Lesson).grade,
  slidesCount: (chain as Lesson).slides.length,
  source: 'builtin',
  json: chain,
},
];

export function getAllLessons(): LessonEntry[] {
  const gen: LessonEntry[] = listGenerated().map((g) => ({ id: g.id, title: g.title, subject: g.subject, grade: g.grade, slidesCount: g.slidesCount, source: 'generated', json: g.json }));
  return [...LESSON_REGISTRY, ...gen];
}
export function getLessonById(id: string): LessonEntry | undefined { return getAllLessons().find((l) => l.id === id); }
