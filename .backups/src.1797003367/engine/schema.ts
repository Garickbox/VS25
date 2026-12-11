import { z } from 'zod';
import { ActionSchema, StageElementSchema } from './elements';

export { ActionSchema, StageElementSchema, type SceneAction, type StageElement } from './elements';

export const SubjectIdSchema = z.enum([
  'physics',
  'informatics',
  'probability',
  'finance',
  'extra',
]);
export type SubjectId = z.infer<typeof SubjectIdSchema>;

export const SUBJECT_LABELS: Record<SubjectId, string> = {
  physics: 'Физика',
  informatics: 'Информатика',
  probability: 'Вероятность и статистика',
  finance: 'Финансовая грамотность',
  extra: 'Доп. курсы',
};

export const GradeLevelSchema = z.union([
  z.literal(7),
  z.literal(8),
  z.literal(9),
  z.literal(10),
  z.literal(11),
]);
export type GradeLevel = z.infer<typeof GradeLevelSchema>;

export const NarrationBeatSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  startOffsetMs: z.number().int().nonnegative(),
  durationMs: z.number().int().positive().max(120000),
  triggers: z.array(ActionSchema).default([]),
});
export type NarrationBeat = z.infer<typeof NarrationBeatSchema>;

export const SimulationControlSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('range'),
    id: z.string().min(1),
    label: z.string().min(1),
    unit: z.string().default(''),
    min: z.number(),
    max: z.number(),
    step: z.number().positive(),
  }),
  z.object({
    type: z.literal('select'),
    id: z.string().min(1),
    label: z.string().min(1),
    options: z
      .array(
        z.object({
          value: z.string().min(1),
          label: z.string().min(1),
        })
      )
      .min(2),
  }),
  z.object({
    type: z.literal('toggle'),
    id: z.string().min(1),
    label: z.string().min(1),
  }),
]);
export type SimulationControl = z.infer<typeof SimulationControlSchema>;

export const SceneKindSchema = z.enum([
  'stage_video',
  'nuclear_fission',
  'logic_gates',
  'probability_tree',
  'compound_interest',
  'formula_board',
]);
export type SceneKind = z.infer<typeof SceneKindSchema>;

export const BoardFormulaSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  expression: z.string().min(1),
  note: z.string().optional(),
});
export type BoardFormula = z.infer<typeof BoardFormulaSchema>;

export const SceneCanvasSchema = z.object({
  kind: SceneKindSchema,
  initialParams: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  controls: z.array(SimulationControlSchema).default([]),
  formulas: z.array(BoardFormulaSchema).default([]),
  elements: z.array(StageElementSchema).optional(),
  keyTakeaway: z.string().optional(),
});
export type SceneCanvas = z.infer<typeof SceneCanvasSchema>;

export const TaskSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('choice'),
    prompt: z.string().min(1),
    options: z.array(z.string().min(1)).min(2).max(6),
    correctIndex: z.number().int().nonnegative(),
    points: z.number().int().positive().default(10),
    explanation: z.string().min(1),
  }),
  z.object({
    type: z.literal('numeric'),
    prompt: z.string().min(1),
    unit: z.string().default(''),
    expectedValue: z.number(),
    tolerance: z.number().nonnegative().default(0.01),
    points: z.number().int().positive().default(15),
    hint: z.string().optional(),
    explanation: z.string().min(1),
  }),
  z.object({
    type: z.literal('text'),
    prompt: z.string().min(1),
    acceptedAnswers: z.array(z.string().min(1)).min(1),
    caseSensitive: z.boolean().default(false),
    points: z.number().int().positive().default(10),
    placeholder: z.string().optional(),
    explanation: z.string().min(1),
  }),
  z.object({
    type: z.literal('simulation_goal'),
    prompt: z.string().min(1),
    targetParams: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
    toleranceMap: z.record(z.string(), z.number().nonnegative()).optional(),
    points: z.number().int().positive().default(15),
    explanation: z.string().min(1),
  }),
  z.object({
    type: z.literal('reflection'),
    prompt: z.string().min(1),
    options: z.array(z.string().min(1)).min(2).max(5),
    points: z.number().int().nonnegative().default(5),
  }),
]);
export type StepTask = z.infer<typeof TaskSchema>;

export const LessonStepSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().min(1),
  kind: z.enum(['theory', 'simulation', 'practice', 'summary']),
  autoAdvance: z.boolean().default(true),
  scene: SceneCanvasSchema,
  beats: z.array(NarrationBeatSchema).min(1),
  task: TaskSchema.optional(),
  calculatorEnabled: z.boolean().default(false),
});
export type LessonStep = z.infer<typeof LessonStepSchema>;

export const LessonSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  subject: SubjectIdSchema,
  grade: GradeLevelSchema,
  title: z.string().min(1),
  description: z.string().min(1),
  author: z.string().min(1),
  updatedAt: z.string().min(1),
  estimatedMinutes: z.number().int().positive().max(180),
  tags: z.array(z.string()).default([]),
  steps: z.array(LessonStepSchema).min(1),
});
export type Lesson = z.infer<typeof LessonSchema>;

export const LessonManifestItemSchema = z.object({
  id: z.string().min(1),
  subject: SubjectIdSchema,
  grade: GradeLevelSchema,
  title: z.string().min(1),
  description: z.string().min(1),
  updatedAt: z.string().min(1),
  estimatedMinutes: z.number().int().positive(),
  path: z.string().min(1),
});

export const LessonManifestSchema = z.object({
  version: z.number().int().positive(),
  updatedAt: z.string(),
  lessons: z.array(LessonManifestItemSchema),
});
export type LessonManifest = z.infer<typeof LessonManifestSchema>;

export type LessonValidationResult =
  | { ok: true; lesson: Lesson; errors: string[] }
  | { ok: false; lesson?: undefined; errors: string[] };

export function validateLessonJson(raw: unknown): LessonValidationResult {
  const parsed = LessonSchema.safeParse(raw);
  if (parsed.success) {
    return { ok: true, lesson: parsed.data, errors: [] };
  }
  const errors = parsed.error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join('.') : 'root';
    return `${path}: ${issue.message}`;
  });
  return { ok: false, errors };
}
