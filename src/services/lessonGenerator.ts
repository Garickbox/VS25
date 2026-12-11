import type { Lesson } from '../engine/core/schema';
import { validateLesson } from '../engine/core/schema';

export interface GenerateParams {
  subject: 'physics' | 'informatics' | 'probability' | 'finance' | 'extra';
  grade: number;
  topic: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

// Промт для будущего LLM (GigaChat/DeepSeek). Возвращает JSON-сценарий.
export function buildLessonPrompt(p: GenerateParams): string {
  return `Ты — методист-физик. Сгенерируй урок "${p.topic}" для ${p.grade} класса, сложность ${p.difficulty}.
Верни ТОЛЬКО валидный JSON по схеме LessonSchema:
- schemaVersion: 1, id, title, subject: "${p.subject}", grade: ${p.grade}
- slides: 8–12 слайдов
- Каждый slide: { id, title, subtitle?, background: 'sky'|'stars'|'grid'|'none', content: { width: 400, height: 300, elements: [...] }, actions: [...] }
- В actions ИСПОЛЬЗУЙ только типы: speech, spotlight, laser, highlight, wb_draw, wb_text, wb_shape, wb_clear, motion_projectile, motion_trail, motion_vector, ambient_twinkle, ambient_pulse, ambient_orbit, widget_setState, widget_highlight, play_sound, play_video, wait_user
- Не выдумывай новые типы. Первый слайд — титул. Последний — итоги.
- Речь короткая (1–2 предложения на speech). Обязательно используй wb_draw/wb_text для визуализации.
Тема: ${p.topic}.`;
}

// Заглушка: потом заменим на реальный API-вызов (GigaChat/DeepSeek)
export async function generateLesson(params: GenerateParams, apiKey?: string): Promise<Lesson> {
  if (!apiKey) {
    throw new Error('API-ключ не задан. Открой настройки и введи ключ GigaChat или DeepSeek.');
  }
  const prompt = buildLessonPrompt(params);
  // TODO: реальный вызов API. Пока — заглушка, чтобы App мог обработать.
  void prompt;
  void apiKey;
  throw new Error('Генератор ещё не подключён. Нужен API-ключ и вызов в lessonGenerator.ts.');
}

export function tryParseLesson(raw: string): Lesson {
  const cleaned = raw.trim().replace(/^```json\s*/i, '').replace(/```\s*$/i, '');
  const parsed = JSON.parse(cleaned);
  return validateLesson(parsed);
}
