import heatCapacityLesson from '../../public/lessons/heat-capacity-8kl.json';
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
 * Флагманский встроенный видеоурок «Удельная теплоёмкость» (8 класс, Перышкин).
 * JSON вшит в приложение, а 3D-модели остаются внешними: облачные URL из assets[] или локальный кэш
 * Download/vs25/models/<id>.glb (скачивается scripts/download-lesson-models.mjs).
 */
const BUILTIN_LESSON = heatCapacityLesson as { id: string; title: string; subject: string; grade: number; cues?: unknown[] };

export const LESSON_REGISTRY: LessonEntry[] = [
  {
    id: BUILTIN_LESSON.id || 'heat-capacity-8kl',
    title: BUILTIN_LESSON.title || 'Удельная теплоёмкость',
    subject: BUILTIN_LESSON.subject || 'physics',
    grade: BUILTIN_LESSON.grade || 8,
    slidesCount: Array.isArray(BUILTIN_LESSON.cues) ? BUILTIN_LESSON.cues.length : 47,
    source: 'builtin',
    json: heatCapacityLesson,
  },
];

export function getAllLessons(): LessonEntry[] {
  const ext: LessonEntry[] = listExternalLessons().map((e) => ({
    id: e.id, title: e.title, subject: e.subject, grade: e.grade, slidesCount: e.slidesCount, source: 'github', json: e.json,
  }));
  const gen: LessonEntry[] = listGenerated().map((g) => ({
    id: g.id, title: g.title, subject: g.subject, grade: g.grade, slidesCount: g.slidesCount, source: 'generated', json: g.json,
  }));
  // Внешние/сгенерированные с тем же id перекрывают встроенный урок (не дублируем).
  const seen = new Set([...ext, ...gen].map((l) => l.id));
  return [...LESSON_REGISTRY.filter((l) => !seen.has(l.id)), ...ext, ...gen];
}

export function getLessonById(id: string): LessonEntry | undefined {
  return getAllLessons().find((l) => l.id === id);
}
