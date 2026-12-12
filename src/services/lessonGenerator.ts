import type { Lesson } from '../engine/core/schema';
import { ACTION_TYPES, validateLesson } from '../engine/core/schema';
import type { LlmSettings } from './settings';
import { callLlm } from './llmClient';

export interface GenerateParams {
  subject: 'physics' | 'informatics' | 'probability' | 'finance' | 'extra';
  grade: number;
  topic: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

export function buildLessonPrompt(p: GenerateParams): string {
  return `Ты — методист и режиссёр кинематографических школьных уроков. Сгенерируй полный 25–30 минутный урок по теме "${p.topic}" для ${p.grade} класса, сложность ${p.difficulty}, предмет ${p.subject}.
Верни ТОЛЬКО валидный JSON объекта Lesson:
{
  "schemaVersion": 1,
  "id": "slug",
  "title": "...",
  "subject": "${p.subject}",
  "grade": ${p.grade},
  "slides": [
    {
      "id": "slide-1",
      "title": "...",
      "subtitle": "...",
      "background": "sky|stars|grid|webgl|none",
      "content": {
        "width": 400,
        "height": 300,
        "elements": [
          {"id": "...", "kind": "circle|rect|text|path|ellipse|line|polygon|group", "attrs": {"cx": 100, "cy": 100, "r": 20, "fill": "#22d3ee", "layer": "mid"}}
        ]
      },
      "scene3d": {
        "clearColor": "#040716",
        "cameraPos": [0, 2.5, 8],
        "cameraLookAt": [0, 0, 0],
        "fov": 48,
        "orbitControls": true,
        "objects": [
          {"id": "obj1", "kind": "blackhole|atom|planetSystem|gravityWell|dna|prism|pendulum|sphere|box|torus|tube", "position": [0, 0, 0]}
        ]
      },
      "actions": [
        {"type": "speech", "text": "..."},
        {"type": "camera", "zoom": 1.6, "panX": 0, "panY": -30, "durationMs": 1200}
      ]
    }
  ]
}
Правила:
- 14–16 слайдов (~95–110 реплик speech, от простого наблюдения к законам, квизам, разбору расчётной задачи по шагам, конспекту и домашнему заданию).
- На каждом шаге — короткая реплика учителя (1–2 живых предложения, ~20–30 слов) + синхронное визуальное действие (рисование на доске, камера, указка, частицы или 3D-движение).
- Используй 2D SVG (layer: bg/mid/fg для параллакса), canvas-эффекты и 3D-сцены (background:"webgl" + scene3d).
- Доступные типы actions: ${ACTION_TYPES.join(', ')}.
- Используй camera, filter (invert, hue, saturate, brightness), transition (fade-black, whip-pan, dolly-zoom, iris), scene3d_camera, scene3d_prop и 3–4 wait_user с quiz (подсказка + объяснение).
- Не выдумывай несуществующие поля. Координаты 2D держи в пределах 0..400 и 0..300.`;
}

export function parseLessonJson(raw: string): Lesson {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
  return validateLesson(JSON.parse(cleaned));
}

export async function generateLesson(p: GenerateParams, s: LlmSettings): Promise<Lesson> {
  const raw = await callLlm(
    [
      { role: 'system', content: s.systemPrompt },
      { role: 'user', content: buildLessonPrompt(p) },
    ],
    s,
  );
  return parseLessonJson(raw);
}

const GEN_KEY = 'vs25_generated_lessons';

export interface GeneratedEntry {
  id: string;
  title: string;
  subject: string;
  grade: number;
  slidesCount: number;
  source: 'generated';
  json: Lesson;
}

export function listGenerated(): GeneratedEntry[] {
  try {
    return JSON.parse(localStorage.getItem(GEN_KEY) ?? '[]');
  } catch {
    return [];
  }
}

export function saveGenerated(lesson: Lesson): GeneratedEntry {
  const entry: GeneratedEntry = {
    id: lesson.id,
    title: lesson.title,
    subject: lesson.subject,
    grade: lesson.grade,
    slidesCount: lesson.slides.length,
    source: 'generated',
    json: lesson,
  };
  const all = listGenerated().filter((x) => x.id !== entry.id);
  all.push(entry);
  localStorage.setItem(GEN_KEY, JSON.stringify(all));
  return entry;
}
