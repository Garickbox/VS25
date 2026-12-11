import { z } from 'zod';

// PPTist-inspired flat visual elements on a 960x540 16:9 stage canvas
export const StageElementSchema = z.discriminatedUnion('kind', [
  z.object({
    id: z.string().min(1),
    kind: z.literal('card'),
    x: z.number(),
    y: z.number(),
    w: z.number().positive(),
    h: z.number().positive(),
    title: z.string(),
    body: z.string().optional(),
    accent: z.enum(['sky', 'emerald', 'amber', 'rose', 'slate']).default('sky'),
    initiallyVisible: z.boolean().default(false),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('formula'),
    x: z.number(),
    y: z.number(),
    w: z.number().positive(),
    h: z.number().positive(),
    label: z.string(),
    expression: z.string(),
    note: z.string().optional(),
    initiallyVisible: z.boolean().default(false),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('circleNode'),
    x: z.number(),
    y: z.number(),
    r: z.number().positive(),
    label: z.string(),
    sublabel: z.string().optional(),
    accent: z.enum(['sky', 'emerald', 'amber', 'rose', 'slate']).default('amber'),
    initiallyVisible: z.boolean().default(false),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('arrow'),
    x1: z.number(),
    y1: z.number(),
    x2: z.number(),
    y2: z.number(),
    label: z.string().optional(),
    accent: z.enum(['sky', 'emerald', 'amber', 'rose', 'slate']).default('sky'),
    dashed: z.boolean().default(false),
    initiallyVisible: z.boolean().default(false),
  }),
  z.object({
    id: z.string().min(1),
    kind: z.literal('barChart'),
    x: z.number(),
    y: z.number(),
    w: z.number().positive(),
    h: z.number().positive(),
    title: z.string(),
    bars: z
      .array(
        z.object({
          label: z.string(),
          value: z.number().nonnegative(),
          accent: z.enum(['sky', 'emerald', 'amber', 'rose', 'slate']).default('sky'),
        })
      )
      .min(1),
    initiallyVisible: z.boolean().default(false),
  }),
]);
export type StageElement = z.infer<typeof StageElementSchema>;

// OpenMAIC-inspired closed action registry (no eval, deterministic)
export const ActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('drawElement'),
    elementId: z.string().min(1),
    animation: z.enum(['fade', 'pop', 'draw']).default('draw'),
  }),
  z.object({
    type: z.literal('eraseElement'),
    elementId: z.string().min(1),
  }),
  z.object({
    type: z.literal('clearStage'),
  }),
  z.object({
    type: z.literal('laserPoint'),
    x: z.number().min(0).max(960),
    y: z.number().min(0).max(540),
    label: z.string().optional(),
  }),
  z.object({
    type: z.literal('highlight'),
    targetId: z.string().min(1),
    label: z.string().optional(),
    durationMs: z.number().int().positive().max(30000).default(2400),
  }),
  z.object({
    type: z.literal('spotlight'),
    targetId: z.string().min(1),
    durationMs: z.number().int().positive().max(30000).default(2600),
  }),
  z.object({
    type: z.literal('annotate'),
    targetId: z.string().min(1).optional(),
    text: z.string().min(1),
    x: z.number().min(0).max(960).default(480),
    y: z.number().min(0).max(540).default(60),
  }),
  z.object({
    type: z.literal('setState'),
    patch: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  }),
  z.object({
    type: z.literal('pulseFlow'),
    pathId: z.string().min(1),
    intensity: z.number().min(0.2).max(3).default(1),
  }),
  z.object({
    type: z.literal('revealFormula'),
    formulaId: z.string().min(1),
  }),
]);
export type SceneAction = z.infer<typeof ActionSchema>;
