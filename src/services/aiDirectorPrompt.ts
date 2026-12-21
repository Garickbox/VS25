import type { Lesson, SubjectId } from '../engine/schema';
import { SUBJECT_LABELS } from '../engine/schema';

export const TARGET_VOICE_MINUTES = 30;
export const WORDS_PER_MINUTE_RU = 128;

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function estimateLessonVoiceMinutes(lesson: Lesson) {
  let words = 0;
  let tasks = 0;
  for (const slide of lesson.slides) {
    for (const step of slide.steps) {
      words += countWords(step.narration);
      if (step.quiz || step.calc) tasks += 1;
    }
  }
  const voiceMinutes = Math.max(1, Math.round(words / WORDS_PER_MINUTE_RU));
  const interactiveMinutes = Math.max(3, tasks * 2 + 5);
  return { words, voiceMinutes, interactiveMinutes, totalMinutes: voiceMinutes + interactiveMinutes };
}

export interface DirectorPlanInput {
  topic: string;
  subject: SubjectId;
  grade: number;
  goal?: string;
  sourceMaterial?: string;
  includeWorkedProblems: boolean;
  dialogueMode: boolean;
  targetVoiceMinutes?: number;
}

export function buildDirectorSystemPrompt(): string {
  return [
    'Ты — опытный школьный учитель-методист и сценарист интерактивных уроков-фильмов платформы VS25.',
    'Стандарт: ФГОС РФ с сохранением уважительной школьной субординации (обращение к классу и ученику на «вы» либо тактично и доброжелательно, без фамильярности и сленга).',
    'Если в сцене используется диалог (учитель и ученик / эксперт), строй его как живую естественную речь: реальные вопросы, типичное заблуждение ученика, мягкое уточнение учителя, паузы для размышления [пауза].',
    'Целевой объём стандартного урока: около 30 минут голосовой озвучки (~3600–4000 слов естественной русской речи) ПЛЮС интерактивные лаборатории, конспект и самостоятельная работа (полноценный урок 40–45 минут).',
    'Обязательная структура урока по ФГОС:',
    '1. Мотивация и целеполагание (2 мин) — жизненный пример и чёткая учебная задача.',
    '2. Актуализация опорных знаний (3 мин) — краткая связь с прошлыми темами.',
    '3. Открытие нового знания на живом визуале (8 мин) — схемы, графики, 3D или симуляции вместо сухого пересказа.',
    '4. Интерактивный практикум / лаборатория (5 мин) — наблюдение и формулировка вывода.',
    '5. Запись в конспект (2 мин) — точная формулировка закона, формула, единицы измерения.',
    '6. Первичное закрепление: разбор 2–3 типовых задач у доски (8 мин, если тема позволяет) — Дано → Найти → Идея → Пошаговое решение → Проверка здравым смыслом → Частая ошибка на контрольной/ОГЭ/ЕГЭ.',
    '7. Самостоятельная работа с проверкой (5 мин) и рефлексия с итоговой оценкой.',
  ].join('\n');
}

export function buildLessonPlanPrompt(input: DirectorPlanInput): string {
  const mins = input.targetVoiceMinutes ?? TARGET_VOICE_MINUTES;
  const approxWords = Math.round(mins * WORDS_PER_MINUTE_RU);
  const srcBlock = input.sourceMaterial?.trim()
    ? `\n\nОПОРНЫЙ МАТЕРИАЛ (переработай в живой урок по ФГОС, не копируй сухо):\n${input.sourceMaterial.slice(0, 6000)}`
    : '';
  return [
    'Составь режиссёрский план урока-фильма по ФГОС:',
    `- Предмет: ${SUBJECT_LABELS[input.subject]}`,
    `- Класс: ${input.grade}`,
    `- Тема: ${input.topic}`,
    input.goal ? `- Педагогическая цель: ${input.goal}` : '',
    `- Хронометраж голоса: ~${mins} минут (≈${approxWords} слов) + интерактивные задания`,
    `- Типовые задачи у доски: ${input.includeWorkedProblems ? 'Обязательно (2–3 задачи от базовой к повышенной)' : 'По уместности темы'}`,
    `- Формат подачи: ${input.dialogueMode ? 'Живой диалог (Учитель ↔ Ученик) с уважительной субординацией' : 'Монолог учителя у доски с вопросами к классу'}`,
    srcBlock,
    '',
    'Выдай план из 7 этапов ФГОС. Для каждого укажи: цель, минуты голосом, визуальный слой (3D, Matter.js, график, Rough.js, Mermaid, PhET или доска с задачей), записи в конспект и формируемые результаты.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildActGenerationPrompt(
  input: DirectorPlanInput,
  planMarkdown: string,
  actIndex: number
): string {
  const acts = [
    'Этапы 1–3 ФГОС: Мотивация, целеполагание, актуализация и объяснение теории на визуале',
    'Этапы 4–5 ФГОС: Интерактивная лаборатория и аккуратная запись в конспект',
    'Этап 6 ФГОС: Подробный разбор 2–3 типовых задач у доски (Дано → Найти → Решение → Проверка → Ловушка)',
    'Этап 7 ФГОС: Самостоятельная работа (тест, расчёт, развёрнутый ответ) и рефлексия',
  ];
  const label = acts[actIndex] ?? acts[0];
  return [
    `Напиши полноценный сценарий с живой речью для блока: ${label}.`,
    `Тема: ${input.topic} (${SUBJECT_LABELS[input.subject]}, ${input.grade} класс).`,
    input.dialogueMode
      ? 'Используй естественный диалог [УЧИТЕЛЬ]: / [УЧЕНИК]: с уважительной субординацией, живыми вопросами и разбором реального заблуждения.'
      : 'Сохраняй тактичное обращение учителя к классу на «вы», живые интонации и короткие предложения.',
    'Объём блока: ~900–1050 слов речи, чтобы полный урок честно составлял ~30 минут по голосу. Ставь [пауза] перед формулами и ключевыми выводами.',
    '',
    'ПЛАН УРОКА:',
    planMarkdown.slice(0, 5000),
  ].join('\n');
}

export function buildRubricGradingPrompt(question: string, rubric: string, studentAnswer: string): string {
  return [
    'Оцени развёрнутый ответ ученика доброжелательно и объективно, соблюдая уважительный тон учителя (обращение на «вы»).',
    `Вопрос: ${question}`,
    `Критерии ФГОС: ${rubric}`,
    `Ответ ученика: ${studentAnswer}`,
    'Ответь строго JSON: {"scorePercent": 0..100, "grade": 2|3|4|5, "feedback": "1-2 тактичных предложения с разбором"}',
  ].join('\n');
}
