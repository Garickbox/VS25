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

/**
 * Уроки по умолчанию и 3D-шаблоны удалены.
 * Каждый урок хранится одним self-contained .json файлом в Download/vs25/lessons/
 * (или добавляется отдельным скриптом add_momentum_lesson.sh без пересборки APK).
 */
export const LESSON_REGISTRY: LessonEntry[] = [];

export function getAllLessons(): LessonEntry[] {
  const ext: LessonEntry[] = listExternalLessons().map((e) => ({
    id: e.id, title: e.title, subject: e.subject, grade: e.grade, slidesCount: e.slidesCount, source: 'github', json: e.json,
  }));
  const gen: LessonEntry[] = listGenerated().map((g) => ({
    id: g.id, title: g.title, subject: g.subject, grade: g.grade, slidesCount: g.slidesCount, source: 'generated', json: g.json,
  }));
  return [...LESSON_REGISTRY, ...ext, ...gen];
}

export function getLessonById(id: string): LessonEntry | undefined {
  return getAllLessons().find((l) => l.id === id);
}
