import type { Lesson } from '../engine/core/schema';
import { ACTION_TYPES, validateLesson } from '../engine/core/schema';
import type { LlmSettings } from './settings';
import { callLlm } from './llmClient';
import { compileLesson, compileSlide, DslLessonSchema, DslSlideSchema, type DslSlide } from './lessonCompiler';
import { z } from 'zod';

export interface GenerateParams {
  subject: 'physics' | 'informatics' | 'probability' | 'finance' | 'extra';
  grade: number;
  topic: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

// ---------------------------------------------------------------------------
// Stage 1 — Plan (8–15 slides, templates + theses). The user can review/edit
// this plan before any slide content is generated, which keeps generation
// cheap and lets the teacher steer the lesson.
// ---------------------------------------------------------------------------

export interface LessonPlanSlide {
  template: DslSlide['template'];
  title: string;
  thesis: string;
  durationMin: number;
}

export interface LessonPlan {
  title: string;
  slides: LessonPlanSlide[];
  totalMin: number;
}

export function buildPlanPrompt(p: GenerateParams): string {
  return `Ты — методист. Составь ПЛАН интерактивного урока по теме "${p.topic}" для ${p.grade} класса, предмет ${p.subject}, сложность ${p.difficulty}.
Верни ТОЛЬКО валидный JSON:
{
  "title": "Название урока",
  "slides": [
    {"template": "explain|formula|orbit3d|quiz|graph", "title": "Заголовок слайда", "thesis": "1-2 предложения о содержании", "durationMin": 2}
  ]
}
Правила:
- 10–15 слайдов, суммарно 30–40 минут.
- Первые 2 слайда — введение и наблюдение, затем законы/формулы, 2–3 quiz, 1–2 graph, 1 orbit3d (если уместно), финальный слайд — конспект.
- template: explain (текст+пули), formula (формула+пояснение), orbit3d (3D-сцена+выноски), quiz (вопрос+варианты), graph (график).
- durationMin от 1 до 4.
- Не выдумывай поля.`;
}

export async function generatePlan(p: GenerateParams, s: LlmSettings): Promise<LessonPlan> {
  const raw = await callLlm(
    [
      { role: 'system', content: s.systemPrompt },
      { role: 'user', content: buildPlanPrompt(p) },
    ],
    s,
  );
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
  const parsed = JSON.parse(cleaned) as LessonPlan;
  if (!parsed?.title || !Array.isArray(parsed.slides) || parsed.slides.length < 4) {
    throw new Error('LLM вернул неполный план урока');
  }
  const slides = parsed.slides.map((sl) => ({
    template: (['explain', 'formula', 'orbit3d', 'quiz', 'graph'] as const).includes(sl.template as never)
      ? sl.template
      : 'explain',
    title: String(sl.title ?? 'Слайд').slice(0, 80),
    thesis: String(sl.thesis ?? '').slice(0, 240),
    durationMin: Math.max(1, Math.min(5, Number(sl.durationMin) || 2)),
  }));
  return { title: parsed.title, slides, totalMin: slides.reduce((a, b) => a + b.durationMin, 0) };
}

// ---------------------------------------------------------------------------
// Stage 2 — Batch generation of slides in compact DSL (2–3 per request), so
// we never hit maxTokens on a single 14–16 slide monolith.
// ---------------------------------------------------------------------------

export interface BatchProgress {
  done: number;
  total: number;
  repaired: number;
}

export function buildSlideBatchPrompt(
  p: GenerateParams,
  plan: LessonPlan,
  batch: LessonPlanSlide[],
  batchIndex: number,
): string {
  const planJson = JSON.stringify(plan.slides.map((s, i) => ({ i, template: s.template, title: s.title, thesis: s.thesis })));
  const batchJson = JSON.stringify(batch.map((b) => ({ template: b.template, title: b.title, thesis: b.thesis, durationMin: b.durationMin })));
  return `Ты — методист и режиссёр. Сгенерируй слайды урока "${plan.title}" по теме "${p.topic}" (${p.grade} кл., ${p.subject}, ${p.difficulty}) в компактном DSL.
Полный план (для контекста): ${planJson}
Сейчас сгенерируй ТОЛЬКО эти слайды (батч ${batchIndex + 1}): ${batchJson}

Верни ТОЛЬКО валидный JSON объекта { "slides": [ ... ] }, где каждый элемент — DSL-слайд:
{
  "template": "explain|formula|orbit3d|quiz|graph",
  "title": "...",
  "subtitle": "опционально",
  "speech": "текст реплики учителя (1-2 предложения, ~20-30 слов)" | ["реплика 1", "реплика 2"],
  "bullets": ["пункт 1", ...],            // для explain
  "tex": "E=mc^2",                       // для formula (KaTeX)
  "formulaNote": "пояснение",             // для formula
  "objectKind": "planetSystem",           // для orbit3d
  "callouts": [{"text":"подпись"}],      // для orbit3d
  "points": [[x,y], ...],                // для graph
  "question": "...", "options": [...], "correctIndex": 0, "hint": "...", "explanation": "...", // для quiz
  "lab": {"id":"...", "params":{"angle":45}}  // опционально
}
Правила:
- 2–3 реплики на слайд, каждая короткая и живая.
- Для formula используй tex в KaTeX-нотации.
- Для quiz: 4 варианта, ровно один верный, hint и explanation обязательны.
- Для orbit3d: objectKind один из blackhole|atom|planetSystem|pendulum|dna|gravityWell|prism.
- Координаты graph в пределах 24..376 / 36..264.
- Не выдумывай несуществующие поля. Верни ТОЛЬКО JSON.`;
}

export async function generateSlideBatch(
  p: GenerateParams,
  plan: LessonPlan,
  batch: LessonPlanSlide[],
  batchIndex: number,
  s: LlmSettings,
): Promise<DslSlide[]> {
  const raw = await callLlm(
    [
      { role: 'system', content: s.systemPrompt },
      { role: 'user', content: buildSlideBatchPrompt(p, plan, batch, batchIndex) },
    ],
    s,
  );
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
  const parsed = JSON.parse(cleaned) as { slides?: unknown[] };
  if (!Array.isArray(parsed?.slides) || parsed.slides.length === 0) {
    throw new Error('LLM вернул пустой батч слайдов');
  }
  return parsed.slides.map((sl, i) => {
    try {
      return DslSlideSchema.parse(sl);
    } catch {
      // Soft repair: keep template/title, drop broken fields.
      const fallback = (sl && typeof sl === 'object' ? sl : {}) as Record<string, unknown>;
      return DslSlideSchema.parse({
        template: fallback.template ?? batch[i]?.template ?? 'explain',
        title: fallback.title ?? batch[i]?.title ?? `Слайд ${i + 1}`,
        speech: fallback.speech ?? batch[i]?.thesis ?? '',
        bullets: Array.isArray(fallback.bullets) ? fallback.bullets : undefined,
      });
    }
  });
}

// ---------------------------------------------------------------------------
// Stage 3 — compile + validate + repair broken slides
// ---------------------------------------------------------------------------

export interface GenerateProgress {
  stage: 'plan' | 'slides' | 'repair' | 'done';
  message: string;
  done: number;
  total: number;
}

export async function generateLessonMulti(
  p: GenerateParams,
  s: LlmSettings,
  onProgress?: (pg: GenerateProgress) => void,
  planOverride?: LessonPlan,
): Promise<Lesson> {
  onProgress?.({ stage: 'plan', message: 'Составляем план урока…', done: 0, total: 1 });
  const plan = planOverride ?? (await generatePlan(p, s));

  const BATCH_SIZE = 2;
  const batches: LessonPlanSlide[][] = [];
  for (let i = 0; i < plan.slides.length; i += BATCH_SIZE) {
    batches.push(plan.slides.slice(i, i + BATCH_SIZE));
  }

  const allDsl: DslSlide[] = [];
  let repaired = 0;
  for (let bi = 0; bi < batches.length; bi++) {
    onProgress?.({
      stage: 'slides',
      message: `Генерируем слайды ${bi * BATCH_SIZE + 1}–${Math.min((bi + 1) * BATCH_SIZE, plan.slides.length)} из ${plan.slides.length}…`,
      done: bi,
      total: batches.length,
    });
    let batchDsl: DslSlide[];
    try {
      batchDsl = await generateSlideBatch(p, plan, batches[bi], bi, s);
    } catch {
      // Retry once with a smaller batch (single slide) before failing.
      batchDsl = [];
      for (const sl of batches[bi]) {
        try {
          const single = await generateSlideBatch(p, plan, [sl], bi, s);
          batchDsl.push(...single);
        } catch {
          repaired++;
          batchDsl.push({ template: sl.template, title: sl.title, speech: sl.thesis });
        }
      }
    }
    allDsl.push(...batchDsl);
  }

  // Repair slides that failed Zod validation during compile.
  const slides: ReturnType<typeof compileSlide>[] = [];
  for (let i = 0; i < allDsl.length; i++) {
    try {
      slides.push(compileSlide(allDsl[i], i));
    } catch {
      repaired++;
      onProgress?.({ stage: 'repair', message: `Ремонтируем слайд ${i + 1}…`, done: i, total: allDsl.length });
      const repairedDsl: DslSlide = { template: 'explain', title: allDsl[i]?.title ?? `Слайд ${i + 1}`, speech: allDsl[i]?.speech ?? 'Разбор темы.' };
      slides.push(compileSlide(repairedDsl, i));
    }
  }

  const slug = plan.title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'vs25-lesson';
  const finalLesson: Lesson = {
    schemaVersion: 1,
    id: slug,
    title: plan.title,
    subject: p.subject,
    grade: p.grade,
    slides: slides.map((sl, i) => ({ ...sl, id: `slide-${i + 1}` })),
  };
  validateLesson(finalLesson);

  onProgress?.({ stage: 'done', message: `Готово: ${finalLesson.slides.length} слайдов${repaired ? `, отремонтировано ${repaired}` : ''}.`, done: batches.length, total: batches.length });
  return finalLesson;
}

// Backwards-compatible single-shot entry point (used by tests/legacy).
export function buildLessonPrompt(p: GenerateParams): string {
  return `Сгенерируй урок "${p.topic}" (${p.grade} кл., ${p.subject}).`;
}

export function parseLessonJson(raw: string): Lesson {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
  return validateLesson(JSON.parse(cleaned));
}

export async function generateLesson(p: GenerateParams, s: LlmSettings): Promise<Lesson> {
  return generateLessonMulti(p, s);
}

const GEN_KEY = 'vs25.generated.v1';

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
