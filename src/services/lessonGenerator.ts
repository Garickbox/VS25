import type { Lesson } from '../engine/core/schema';
import { validateLesson } from '../engine/core/schema';
import type { LlmSettings } from './settings';
import { callLlm } from './llmClient';

export interface GenerateParams { subject: 'physics' | 'informatics' | 'probability' | 'finance' | 'extra'; grade: number; topic: string; difficulty: 'easy' | 'medium' | 'hard'; }

const ALLOWED = ['speech', 'spotlight', 'laser', 'highlight', 'wb_draw', 'wb_text', 'wb_shape', 'wb_clear', 'motion_projectile', 'motion_trail', 'motion_vector', 'ambient_twinkle', 'ambient_pulse', 'ambient_orbit', 'widget_setState', 'widget_highlight', 'play_sound', 'play_video', 'wait_user'];

export function buildLessonPrompt(p: GenerateParams): string {
  return `Ты — методист. Сгенерируй школьный урок по теме "${p.topic}" для ${p.grade} класса, сложность ${p.difficulty}, предмет ${p.subject}.
Верни ТОЛЬКО валидный JSON объекта Lesson:
{"schemaVersion":1,"id":"slug","title":"...","subject":"${p.subject}","grade":${p.grade},"slides":[{"id":"slide-1","title":"...","subtitle":"...","background":"sky|stars|grid|none","content":{"width":400,"height":300,"elements":[{"id":"...","kind":"circle|rect|text|path","attrs":{"cx":100,"cy":100,"r":20,"fill":"#22d3ee"}}]},"actions":[{"type":"speech","text":"..."},{"type":"wb_draw","path":"M 50 250 Q 200 30 350 250"}]}]}
Правила:
- 8–12 слайдов. Первый — титул. Последний — итоги.
- Только эти типы действий: ${ALLOWED.join(', ')}.
- Речь короткая (1–2 предложения на speech). Используй wb_draw/wb_text/spotlight для визуализации.
- Не выдумывай новые поля и типы.`;
}

export function parseLessonJson(raw: string): Lesson {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
  return validateLesson(JSON.parse(cleaned));
}

export async function generateLesson(p: GenerateParams, s: LlmSettings): Promise<Lesson> {
  const raw = await callLlm([
    { role: 'system', content: s.systemPrompt },
    { role: 'user', content: buildLessonPrompt(p) },
  ], s);
  return parseLessonJson(raw);
}

const GEN_KEY = 'vs25_generated_lessons';
export interface GeneratedEntry { id: string; title: string; subject: string; grade: number; slidesCount: number; source: 'generated'; json: Lesson; }

export function listGenerated(): GeneratedEntry[] {
  try { return JSON.parse(localStorage.getItem(GEN_KEY) ?? '[]'); } catch { return []; }
}

export function saveGenerated(lesson: Lesson): GeneratedEntry {
  const entry: GeneratedEntry = { id: lesson.id, title: lesson.title, subject: lesson.subject, grade: lesson.grade, slidesCount: lesson.slides.length, source: 'generated', json: lesson };
  const all = listGenerated().filter((x) => x.id !== entry.id);
  all.push(entry);
  localStorage.setItem(GEN_KEY, JSON.stringify(all));
  return entry;
}
