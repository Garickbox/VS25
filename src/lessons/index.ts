import { uberLesson } from './uberLesson';
import { filmLesson } from './filmLesson';
import type { Lesson } from '../engine/core/schema';
import { listGenerated } from '../services/lessonGenerator';
import { listExternalLessons } from '../services/folderPackService';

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
const mainLesson = asLesson(uberLesson);
const film = asLesson(filmLesson);

/** Встроенные уроки VS25 (GLB-модели, 3D-сцены, интерактив). */
export const LESSON_REGISTRY: LessonEntry[] = [
  { id: mainLesson.id, title: mainLesson.title, subject: mainLesson.subject, grade: mainLesson.grade, slidesCount: mainLesson.slides.length, source: 'builtin', json: uberLesson },
  { id: film.id, title: film.title, subject: film.subject, grade: film.grade, slidesCount: film.slides.length, source: 'builtin', json: filmLesson },
];

export function getAllLessons(): LessonEntry[] {
  const gen: LessonEntry[] = listGenerated().map((g) => ({
    id: g.id, title: g.title, subject: g.subject, grade: g.grade, slidesCount: g.slidesCount, source: 'generated', json: g.json,
  }));
  const ext: LessonEntry[] = listExternalLessons().map((e) => ({
    id: e.id, title: e.title, subject: e.subject, grade: e.grade, slidesCount: e.slidesCount, source: 'github', json: e.json,
  }));
  return [...LESSON_REGISTRY, ...gen, ...ext];
}

export function getLessonById(id: string): LessonEntry | undefined {
  return getAllLessons().find((l) => l.id === id);
}
