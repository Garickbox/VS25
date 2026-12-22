import { z } from 'zod';

export type Fx3dSceneId = 'collision' | 'field' | 'rocket' | 'glb' | 'sound' | 'ohm';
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

export const OhmTriangleSpecSchema = z.object({
  mode: z.enum(['overview', 'findI', 'findU', 'findR']),
  caption: z.string().optional(),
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

export const VideoTelemetrySchema = z.object({
  label: z.string(),
  value: z.string(),
  unit: z.string().optional(),
});

const SceneIdSchema = z.enum(['collision', 'field', 'rocket', 'glb', 'sound', 'ohm']);

export const VideoCueSchema = z.object({
  id: z.string(),
  startMs: z.number().min(0),
  endMs: z.number().positive(),
  speaker: z.enum(['teacher', 'student']),
  text: z.string().min(1),
  scene: SceneIdSchema,
  /** ID 3D-модели из массива lesson.assets[] (когда scene === 'glb'). */
  assetId: z.string().optional(),
  /** Фаза 3D-эффекта (0..1 внутри сцены) — плавная кинематографичная перемотка. */
  fxFrom: z.number().min(0).max(1).optional(),
  fxTo: z.number().min(0).max(1).optional(),
  /** Локальный режим внутри 3D-сцены (например: wide, pluck, standing, speaker, sax). */
  fxVariant: z.string().optional(),
  cameraPreset: z.string().optional(),
  formula: VideoFormulaSchema.optional(),
  ohmTriangle: OhmTriangleSpecSchema.optional(),
  boardProblem: BoardProblemSchema.optional(),
  notebook: NotebookCueSchema.optional(),
  /** Стоп-кадр «Запиши в тетрадь» после озвучки реплики (ждём нажатия ученика). */
  pauseForNote: z.boolean().optional(),
  telemetry: z.array(VideoTelemetrySchema).optional(),
  pauseForLab: z.boolean().optional(),
  labId: z.string().optional(),
  quiz: VideoQuizSchema.optional(),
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
export type VideoFormula = z.infer<typeof VideoFormulaSchema>;
export type BoardProblem = z.infer<typeof BoardProblemSchema>;
export type VideoQuiz = z.infer<typeof VideoQuizSchema>;
export type NotebookCue = z.infer<typeof NotebookCueSchema>;
export type VideoTelemetry = z.infer<typeof VideoTelemetrySchema>;
export type VideoCue = z.infer<typeof VideoCueSchema>;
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
