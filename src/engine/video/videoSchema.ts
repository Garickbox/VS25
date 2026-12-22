import { z } from 'zod';

export type Fx3dSceneId = 'glb';
export type SpeakerRole = 'teacher' | 'student';

export const VideoAssetSchema = z.object({
  id: z.string().min(1),
  title: z.string().optional(),
  url: z.string().optional(),
  section: z.string().optional(),
  scale: z.number().positive().optional(),
  yGroundOffset: z.number().optional(),
  position: z.tuple([z.number(), z.number(), z.number()]).optional(),
});

export const VideoFormulaSchema = z.object({
  tex: z.string().min(1),
  caption: z.string().optional(),
});

export const BoardStepSchema = z.object({
  label: z.string(),
  text: z.string(),
  tex: z.string().optional(),
  highlight: z.enum(['normal', 'given', 'si', 'hint', 'key', 'warn']).optional(),
});

export const BoardProblemSchema = z.object({
  id: z.string(),
  title: z.string(),
  condition: z.string(),
  steps: z.array(BoardStepSchema).min(2),
});

export const TrueFalseSchema = z.object({
  id: z.string(),
  statement: z.string().min(1),
  isTrue: z.boolean(),
  explanation: z.string(),
  hint: z.string().optional(),
});

export const VideoNumericTaskSchema = z.object({
  id: z.string(),
  question: z.string().min(1),
  unit: z.string().optional(),
  answer: z.number(),
  tolerance: z.number().positive().optional(),
  hint: z.string().optional(),
  solution: z.string().optional(),
});

export const VideoQuizSchema = z.object({
  id: z.string(),
  question: z.string(),
  options: z.array(z.string()).min(2),
  correctIndex: z.number().int().min(0),
  explanation: z.string(),
  wrongHints: z.array(z.string()).optional(),
});

export const NotebookCueSchema = z.object({
  id: z.string(),
  heading: z.string(),
  body: z.string(),
  tex: z.string().optional(),
});

export const VideoTableSchema = z.object({
  title: z.string().optional(),
  columns: z.array(z.string()).min(2).max(4),
  rows: z.array(z.array(z.string()).min(1)).min(1).max(14),
  highlightRow: z.number().int().min(0).optional(),
  note: z.string().optional(),
});

export const VideoTelemetrySchema = z.object({
  label: z.string(),
  value: z.string(),
  unit: z.string().optional(),
});

const SceneIdSchema = z.enum(['glb']);

export const CUE_EFFECTS = ['none', 'steam', 'embers', 'sparks', 'cold', 'heat'] as const;
export const CAMERA_PRESETS = ['orbit', 'wide', 'closeup', 'low', 'top'] as const;
export const TIME_OF_DAY = ['dawn', 'day', 'sunset', 'dusk', 'night'] as const;
export const WEATHERS = ['clear', 'clouds', 'fog', 'snow', 'rain'] as const;
export const CUE_ACTION_KINDS = ['move', 'rotate', 'scale', 'pulse', 'glow', 'shake'] as const;

/** Событие сцены: на фазе at (0..1) модель-цель (hero / prop-0 / prop-1 …) совершает действие. */
export const CueActionSchema = z.object({
  at: z.number().min(0).max(1),
  target: z.string().optional(),
  kind: z.enum(CUE_ACTION_KINDS),
  to: z.union([z.number(), z.tuple([z.number(), z.number(), z.number()])]).optional(),
  amplitude: z.number().optional(),
  duration: z.number().min(0).max(1).optional(),
});

/** Дополнительный реквизит сцены — внешняя модель из lesson.assets[] с позицией на сцене. */
export const VideoPropSchema = z.object({
  assetId: z.string().min(1),
  position: z.tuple([z.number(), z.number(), z.number()]).optional(),
  rotation: z.tuple([z.number(), z.number(), z.number()]).optional(),
  scale: z.number().positive().optional(),
  /** Вращение вокруг оси Y, рад/с. */
  spin: z.number().optional(),
  /** Покачивание по высоте, амплитуда в метрах. */
  bob: z.number().optional(),
});

export const VideoCueSchema = z.object({
  id: z.string(),
  startMs: z.number().min(0),
  endMs: z.number().positive(),
  speaker: z.enum(['teacher', 'student']),
  text: z.string().min(1),
  scene: SceneIdSchema,
  /** ID главной 3D-модели из массива lesson.assets[]. */
  assetId: z.string().optional(),
  /** Реквизит сцены: ещё 1–4 внешние модели, расставленные рядом (постановка кадра). */
  props: z.array(VideoPropSchema).max(5).optional(),
  /** Процедурный эффект сцены: пар, искры, холод и т.п. (без вшитых моделей). */
  effect: z.enum(CUE_EFFECTS).optional(),
  /** План камеры: orbit, wide, closeup, low, top. */
  cameraPreset: z.enum(CAMERA_PRESETS).optional(),
  /** Время суток (процедурный фон): dawn, day, sunset, dusk, night. */
  timeOfDay: z.enum(TIME_OF_DAY).optional(),
  /** Погода/атмосфера фона: clear, clouds, fog, snow, rain. */
  weather: z.enum(WEATHERS).optional(),
  /** События-взаимодействия моделей в пределах реплики (фаза 0..1). */
  actions: z.array(CueActionSchema).max(8).optional(),
  /** Фаза движения камеры вокруг модели (0..1) — плавная кинематографичная перемотка. */
  fxFrom: z.number().min(0).max(1).optional(),
  fxTo: z.number().min(0).max(1).optional(),
  formula: VideoFormulaSchema.optional(),
  boardProblem: BoardProblemSchema.optional(),
  notebook: NotebookCueSchema.optional(),
  /** Стоп-кадр «Запиши в тетрадь» после озвучки реплики (ждём нажатия ученика). */
  pauseForNote: z.boolean().optional(),
  telemetry: z.array(VideoTelemetrySchema).optional(),
  /** Таблица в кадре (для работы с табличными данными). */
  table: VideoTableSchema.optional(),
  quiz: VideoQuizSchema.optional(),
  /** Контрольное утверждение «верно / неверно». */
  trueFalse: TrueFalseSchema.optional(),
  /** Задача с вводом числового ответа (с допуском и разбором). */
  numeric: VideoNumericTaskSchema.optional(),
});

export const VideoChapterSchema = z.object({
  id: z.string(),
  title: z.string(),
  startMs: z.number().min(0),
  scene: SceneIdSchema,
});

export const VideoLessonSchema = z.object({
  format: z.literal('vs25-video-v1'),
  id: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().optional(),
  subject: z.string().min(1),
  grade: z.number().int().min(1).max(11),
  durationMs: z.number().positive(),
  fgosNote: z.string().optional(),
  /** Манифест внешних .glb моделей урока (скачиваются отдельно, НЕ вшиты в APK). */
  assets: z.array(VideoAssetSchema).optional(),
  chapters: z.array(VideoChapterSchema).min(1),
  cues: z.array(VideoCueSchema).min(1),
});

export type VideoAsset = z.infer<typeof VideoAssetSchema>;
export type VideoCueAction = z.infer<typeof CueActionSchema>;
export type TimeOfDay = (typeof TIME_OF_DAY)[number];
export type Weather = (typeof WEATHERS)[number];
export type VideoFormula = z.infer<typeof VideoFormulaSchema>;
export type BoardProblem = z.infer<typeof BoardProblemSchema>;
export type VideoQuiz = z.infer<typeof VideoQuizSchema>;
export type VideoTrueFalse = z.infer<typeof TrueFalseSchema>;
export type VideoNumericTask = z.infer<typeof VideoNumericTaskSchema>;
export type VideoTable = z.infer<typeof VideoTableSchema>;
export type NotebookCue = z.infer<typeof NotebookCueSchema>;
export type VideoTelemetry = z.infer<typeof VideoTelemetrySchema>;
export type VideoCue = z.infer<typeof VideoCueSchema>;
export type VideoProp = z.infer<typeof VideoPropSchema>;
export type CueEffect = (typeof CUE_EFFECTS)[number];
export type CameraPreset = (typeof CAMERA_PRESETS)[number];
export type VideoChapter = z.infer<typeof VideoChapterSchema>;
export type VideoLesson = z.infer<typeof VideoLessonSchema>;

export function validateVideoLesson(raw: unknown): VideoLesson {
  return VideoLessonSchema.parse(raw);
}

export function isVideoLesson(raw: unknown): raw is VideoLesson {
  return Boolean(raw && typeof raw === 'object' && (raw as { format?: string }).format === 'vs25-video-v1');
}

/** Оценивает реальную длительность озвучки русской фразы (мс) при скорости 1.0×. */
export function estimateSpeechMs(text: string): number {
  const clean = text.replace(/\s+/g, ' ').trim();
  const words = clean ? clean.split(' ').length : 1;
  return Math.max(3200, Math.round(words * 465));
}
