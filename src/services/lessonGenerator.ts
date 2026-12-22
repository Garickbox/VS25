import type { Lesson } from '../engine/core/schema';
import { validateLesson } from '../engine/core/schema';
import type { LlmSettings } from './settings';
import { callLlm } from './llmClient';
import { buildAssetManifestPrompt } from './assetCatalogService';
import { estimateSpeechMs, validateVideoLesson, type VideoLesson } from '../engine/video/videoSchema';
import { compileSlide, DslSlideSchema, type DslSlide } from './lessonCompiler';

export interface GenerateParams {
  subject: 'physics' | 'informatics' | 'probability' | 'finance' | 'extra';
  grade: number;
  topic: string;
  difficulty: 'easy' | 'medium' | 'hard';
  dialogueMode?: boolean;
  sourceMaterial?: string;
}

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

const FGOS_RULES = `Требования ФГОС и живого урока:
- Обращение к ученику уважительное, на «вы» (школьная субординация).
- Суммарная длительность озвучки — около 30 минут (14–16 слайдов, 3500–4000 слов речи на весь урок).
- Никаких заезженных шаблонов: конкретные жизненные примеры из быта, спорта, техники и природы РФ.
- Если тема расчётная — включи пошаговый разбор 2–3 типовых задач («Дано → Найти → Идея → KaTeX → Проверка здравым смыслом → Ловушка на контрольной»).
- Финальный слайд — чёткий конспект в тетрадь + домашнее задание.`;

export function buildPlanPrompt(p: GenerateParams): string {
  const mat = p.sourceMaterial?.trim()
    ? `\n\nОпорный материал (Инфоурок / конспект учителя — переработай, не копируй сухо):\n${p.sourceMaterial.trim().slice(0, 3500)}`
    : '';
  const dlg = p.dialogueMode
    ? '\n- Включай естественные диалоги: пометки [УЧИТЕЛЬ]: и [УЧЕНИК]: (живой вопрос из класса и развёрнутый ответ учителя).'
    : '';
  return `Ты — опытный школьный методист РФ. Составь ПЛАН полноценного 30-минутного урока по теме "${p.topic}" для ${p.grade} класса (предмет: ${p.subject}, сложность: ${p.difficulty}).
${FGOS_RULES}${dlg}${mat}

Верни ТОЛЬКО валидный JSON:
{
  "title": "Название урока",
  "slides": [
    {"template": "explain|formula|orbit3d|quiz|graph", "title": "Заголовок слайда", "thesis": "1-2 предложения с примером/целью", "durationMin": 2}
  ]
}
Правила шаблонов:
- 14–16 слайдов, суммарно 28–32 минуты.
- Этапы ФГОС: мотивация/проблема -> наблюдение -> новое знание (formula/graph/orbit3d) -> разбор типовых задач -> первичное закрепление (2–3 quiz) -> конспект и итоги.
- template строго из: explain, formula, orbit3d, quiz, graph.
- durationMin от 1 до 4.`;
}

export async function generatePlan(p: GenerateParams, s: LlmSettings): Promise<LessonPlan> {
  const raw = await callLlm(
    [{ role: 'system', content: s.systemPrompt }, { role: 'user', content: buildPlanPrompt(p) }],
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
    thesis: String(sl.thesis ?? '').slice(0, 280),
    durationMin: Math.max(1, Math.min(5, Number(sl.durationMin) || 2)),
  }));
  return { title: parsed.title, slides, totalMin: slides.reduce((a, b) => a + b.durationMin, 0) };
}

export interface BatchProgress { done: number; total: number; repaired: number; }

export function buildSlideBatchPrompt(
  p: GenerateParams,
  plan: LessonPlan,
  batch: LessonPlanSlide[],
  batchIndex: number,
): string {
  const dlg = p.dialogueMode
    ? '\n- Обязательно чередуй реплики [УЧИТЕЛЬ]: и [УЧЕНИК]: (вопрос из класса с типичной ошибкой, затем мягкое объяснение учителя на «вы»).'
    : '';
  return `Урок: «${plan.title}» (${p.grade} кл., ${p.subject}, сложность: ${p.difficulty}). Батч #${batchIndex + 1}.
Сгенерируй подробные слайды строго по списку:
${batch.map((sl, i) => `${i + 1}. [${sl.template}] ${sl.title} (${sl.durationMin} мин) — ${sl.thesis}`).join('\n')}

Верни ТОЛЬКО валидный JSON вида {"slides": [...]}:
{
  "template": "explain|formula|orbit3d|quiz|graph",
  "title": "Заголовок",
  "speech": ["Подробная живая реплика 1 (60–110 слов)", "Реплика 2 (60–110 слов)", "Реплика 3 (50–90 слов)"],
  "bullets": ["Тезис 1", "Тезис 2", "Тезис 3"],
  "tex": "KaTeX формула",
  "formulaNote": "Пояснение и единицы СИ",
  "objectKind": "blackhole|atom|planetSystem|pendulum|dna|gravityWell|prism",
  "callouts": [{"text": "подпись"}],
  "points": [[40, 240], [180, 90], [340, 220]],
  "question": "...", "options": ["...", "...", "...", "..."], "correctIndex": 0, "hint": "...", "explanation": "...",
  "lab": {"id": "projectile", "params": {"angle": 45, "speed": 20, "g": 9.81}}
}
Правила:
- На каждый слайд 3–5 насыщенных реплик в speech (в среднем 220–280 слов на слайд, чтобы весь урок звучал ~30 минут!).${dlg}
- Используй жизненные примеры, уважительную субординацию («вы»), без штампов.
- Для quiz: 4 варианта, ровно 1 верный, hint и explanation обязательны.
- Для graph: координаты x в 24..376, y в 36..264.
- Верни ТОЛЬКО JSON без пояснений.`;
}

export async function generateSlideBatch(
  p: GenerateParams,
  plan: LessonPlan,
  batch: LessonPlanSlide[],
  batchIndex: number,
  s: LlmSettings,
): Promise<DslSlide[]> {
  const raw = await callLlm(
    [{ role: 'system', content: s.systemPrompt }, { role: 'user', content: buildSlideBatchPrompt(p, plan, batch, batchIndex) }],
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
      const fb = (sl && typeof sl === 'object' ? sl : {}) as Record<string, unknown>;
      return DslSlideSchema.parse({
        template: fb.template ?? batch[i]?.template ?? 'explain',
        title: fb.title ?? batch[i]?.title ?? `Слайд ${i + 1}`,
        speech: fb.speech ?? batch[i]?.thesis ?? '',
        bullets: Array.isArray(fb.bullets) ? fb.bullets : undefined,
      });
    }
  });
}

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
  onProgress?.({ stage: 'plan', message: 'Составляем план урока по ФГОС…', done: 0, total: 1 });
  const plan = planOverride ?? (await generatePlan(p, s));
  const BATCH_SIZE = 2;
  const batches: LessonPlanSlide[][] = [];
  for (let i = 0; i < plan.slides.length; i += BATCH_SIZE) batches.push(plan.slides.slice(i, i + BATCH_SIZE));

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
      batchDsl = [];
      for (const sl of batches[bi]) {
        try { batchDsl.push(...(await generateSlideBatch(p, plan, [sl], bi, s))); }
        catch { repaired++; batchDsl.push({ template: sl.template, title: sl.title, speech: sl.thesis }); }
      }
    }
    allDsl.push(...batchDsl);
  }

  const slides: ReturnType<typeof compileSlide>[] = [];
  for (let i = 0; i < allDsl.length; i++) {
    try { slides.push(compileSlide(allDsl[i], i)); }
    catch {
      repaired++;
      onProgress?.({ stage: 'repair', message: `Ремонтируем слайд ${i + 1}…`, done: i, total: allDsl.length });
      slides.push(compileSlide({ template: 'explain', title: allDsl[i]?.title ?? `Слайд ${i + 1}`, speech: allDsl[i]?.speech ?? 'Разбор темы.' }, i));
    }
  }

  const slug = plan.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'vs25-lesson';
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
  id: string; title: string; subject: string; grade: number; slidesCount: number; source: 'generated'; json: Lesson;
}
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


/** Генерирует интерактивный 3D-видеоурок (vs25-video-v1) с учётом паспортов и путей базы моделей VS25. */
export async function generateVideoLesson(
  p: GenerateParams,
  s: LlmSettings,
  onProgress?: (msg: string) => void,
): Promise<VideoLesson> {
  onProgress?.('Подбираю подходящие 3D-модели из базы VS25-assets…');
  const manifest = buildAssetManifestPrompt(p.topic, p.subject);
  const prompt = `Ты — сценарист 3D-видеоуроков VS25 по ФГОС (обращение на «вы»).
Создай интерактивный видеоурок в формате JSON "vs25-video-v1" по теме: "${p.topic}" (${p.grade} класс, предмет: ${p.subject}, сложность: ${p.difficulty}).
${p.sourceMaterial?.trim() ? `\nОпорный материал:\n${p.sourceMaterial.trim().slice(0, 3000)}\n` : ''}
${manifest}

Верни ТОЛЬКО валидный JSON без markdown строго такой структуры:
{
  "format": "vs25-video-v1",
  "id": "video-${Date.now()}",
  "title": "Название урока",
  "subtitle": "Краткий подзаголовок",
  "subject": "${p.subject}",
  "grade": ${p.grade},
  "durationMs": 60000,
  "assets": [
    { "id": "id-из-списка-выше", "title": "Название", "url": "https://..." }
  ],
  "chapters": [
    { "id": "ch1", "title": "Глава 1", "startMs": 0, "scene": "glb" }
  ],
  "cues": [
    {
      "id": "c1",
      "startMs": 0,
      "endMs": 8000,
      "speaker": "teacher",
      "text": "Живая реплика учителя (25–50 слов)",
      "scene": "glb",
      "assetId": "id-из-assets",
      "formula": { "tex": "p = m v", "caption": "Импульс" }
    }
  ]
}

Правила:
- 8–12 реплик, чередуй speaker: "teacher" и "student" (живой диалог).
- У каждой реплики scene строго из: "ohm", "sound", "glb", "rocket", "collision", "field".
- Если используешь scene: "glb" — ОБЯЗАТЕЛЬНО возьми реальные id/url из списка паспортов выше и перечисли их в assets[]. Если подходящей модели нет — используй "rocket", "collision" или "field".
- Добавь 1–2 boardProblem (разбор типовой задачи) и 1–2 quiz с correctIndex и explanation.`;

  onProgress?.('Генерирую сценарий и привязываю 3D-сцены…');
  const raw = await callLlm(
    [{ role: 'system', content: s.systemPrompt }, { role: 'user', content: prompt }],
    s,
  );
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
  const obj = JSON.parse(cleaned) as Record<string, unknown>;
  const rawCues = Array.isArray(obj.cues) ? obj.cues as Array<Record<string, unknown>> : [];
  let cursor = 0;
  const fixedCues = rawCues.map((c, i) => {
    const text = String(c.text ?? '').trim() || 'Разберём этот шаг подробнее.';
    const dur = estimateSpeechMs(text);
    const startMs = cursor;
    const endMs = cursor + dur;
    cursor = endMs;
    const sc = c.scene === 'rocket' || c.scene === 'collision' || c.scene === 'field' || c.scene === 'glb' || c.scene === 'sound' || c.scene === 'ohm' ? c.scene : 'rocket';
    return { ...c, id: String(c.id ?? `c${i + 1}`), startMs, endMs, speaker: c.speaker === 'student' ? 'student' : 'teacher', text, scene: sc };
  });
  const totalMs = Math.max(1000, cursor);
  const rawCh = Array.isArray(obj.chapters) && obj.chapters.length > 0 ? obj.chapters as Array<Record<string, unknown>> : [{ id: 'ch1', title: String(obj.title ?? p.topic), startMs: 0, scene: fixedCues[0]?.scene ?? 'rocket' }];
  const fixedChapters = rawCh.map((ch, i) => ({
    id: String(ch.id ?? `ch${i + 1}`),
    title: String(ch.title ?? `Глава ${i + 1}`),
    startMs: i === 0 ? 0 : Math.max(0, Math.min(totalMs - 1, Number(ch.startMs) || 0)),
    scene: ch.scene === 'rocket' || ch.scene === 'collision' || ch.scene === 'field' || ch.scene === 'glb' || ch.scene === 'sound' || ch.scene === 'ohm' ? ch.scene : 'rocket',
  }));
  return validateVideoLesson({
    format: 'vs25-video-v1',
    id: String(obj.id || `video-${Date.now()}`),
    title: String(obj.title || p.topic),
    subtitle: obj.subtitle ? String(obj.subtitle) : undefined,
    subject: p.subject,
    grade: p.grade,
    durationMs: totalMs,
    assets: Array.isArray(obj.assets) ? obj.assets : undefined,
    chapters: fixedChapters,
    cues: fixedCues,
  });
}
