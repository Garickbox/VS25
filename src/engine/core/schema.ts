import { z } from 'zod';

const BaseAction = {
  id: z.string().optional(),
  blocking: z.boolean().default(false),
};

export const ActionSchema = z.discriminatedUnion('type', [
  z.object({ ...BaseAction, type: z.literal('speech'), text: z.string(), blocking: z.boolean().default(true) }),
  z.object({ ...BaseAction, type: z.literal('spotlight'), targetId: z.string(), radius: z.number().default(60) }),
  z.object({ ...BaseAction, type: z.literal('laser'), x: z.number(), y: z.number() }),
  z.object({ ...BaseAction, type: z.literal('highlight'), targetId: z.string(), color: z.string().default('#22d3ee') }),
  z.object({ ...BaseAction, type: z.literal('wb_draw'), path: z.string(), stroke: z.string().default('#22d3ee'), width: z.number().default(3), blocking: z.boolean().default(true) }),
  z.object({ ...BaseAction, type: z.literal('wb_text'), x: z.number(), y: z.number(), text: z.string(), size: z.number().default(16), color: z.string().default('#ffffff'), blocking: z.boolean().default(true) }),
  z.object({ ...BaseAction, type: z.literal('wb_shape'), shape: z.enum(['circle', 'rect', 'line']), params: z.record(z.string(), z.number()), stroke: z.string().default('#22d3ee'), fill: z.string().default('none'), blocking: z.boolean().default(true) }),
  z.object({ ...BaseAction, type: z.literal('wb_clear') }),
  z.object({ ...BaseAction, type: z.literal('motion_projectile'), targetId: z.string(), angle: z.number(), speed: z.number(), g: z.number().default(9.81), startX: z.number(), startY: z.number(), scaleX: z.number().default(5), scaleY: z.number().default(5), durationMs: z.number(), blocking: z.boolean().default(true) }),
  z.object({ ...BaseAction, type: z.literal('motion_trail'), targetId: z.string(), followId: z.string(), maxLength: z.number().default(100), color: z.string().default('#22d3ee') }),
  z.object({ ...BaseAction, type: z.literal('motion_linear'), targetId: z.string(), fromX: z.number(), fromY: z.number(), toX: z.number(), toY: z.number(), durationMs: z.number(), loop: z.boolean().default(false) }),
  z.object({ ...BaseAction, type: z.literal('motion_vector'), targetId: z.string(), followId: z.string(), kind: z.enum(['vx', 'vy', 'both']), scale: z.number().default(0.3) }),
  z.object({ ...BaseAction, type: z.literal('ambient_twinkle'), targetId: z.string(), baseOpacity: z.number().default(0.3), amplitude: z.number().default(0.3), periodMs: z.number().default(3000) }),
  z.object({ ...BaseAction, type: z.literal('ambient_pulse'), targetId: z.string(), property: z.enum(['r', 'opacity', 'scale']), from: z.number(), to: z.number(), periodMs: z.number().default(2000) }),
  z.object({ ...BaseAction, type: z.literal('ambient_orbit'), targetId: z.string(), cx: z.number(), cy: z.number(), rx: z.number(), ry: z.number(), periodMs: z.number().default(8000) }),
  z.object({ ...BaseAction, type: z.literal('widget_setState'), targetId: z.string(), params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])) }),
  z.object({ ...BaseAction, type: z.literal('widget_highlight'), targetId: z.string(), part: z.string() }),
  z.object({ ...BaseAction, type: z.literal('play_sound'), sound: z.enum(['launch', 'thud', 'ding', 'buzz', 'whoosh']) }),
  z.object({ ...BaseAction, type: z.literal('canvas_glow'), x: z.number(), y: z.number(), r: z.number(), color: z.string(), intensity: z.number().default(0.8), periodMs: z.number().default(2000) }),
  z.object({ ...BaseAction, type: z.literal('canvas_particles'), path: z.array(z.tuple([z.number(), z.number()])), count: z.number().default(15), color: z.string(), size: z.number().default(2.5), cycleMs: z.number().default(3000) }),
  z.object({ ...BaseAction, type: z.literal('canvas_wave'), x: z.number(), y: z.number(), w: z.number(), amplitude: z.number().default(8), frequency: z.number().default(3), color: z.string(), periodMs: z.number().default(2000) }),
  z.object({ ...BaseAction, type: z.literal('play_video'), src: z.string(), blocking: z.boolean().default(true) }),
  z.object({
    ...BaseAction, type: z.literal('wait_user'), prompt: z.string().optional(), blocking: z.boolean().default(true),
    quiz: z.object({
      question: z.string(),
      options: z.array(z.object({ text: z.string(), correct: z.boolean() })),
      hint: z.string().optional(),
      explanation: z.string().optional(),
    }).optional(),
  }),
]);

export type Action = z.infer<typeof ActionSchema>;

export const SlideSchema = z.object({
  id: z.string(),
  title: z.string(),
  subtitle: z.string().optional(),
  background: z.enum(['sky', 'stars', 'grid', 'none']).default('none'),
  content: z.object({
    width: z.number().default(400),
    height: z.number().default(300),
    elements: z.array(z.object({
      id: z.string(),
      kind: z.enum(['circle', 'rect', 'text', 'path', 'group']),
      attrs: z.record(z.string(), z.union([z.string(), z.number()])),
      parentId: z.string().optional(),
    })).default([]),
  }).default({ width: 400, height: 300, elements: [] }),
  actions: z.array(ActionSchema),
});

export type Slide = z.infer<typeof SlideSchema>;

export const LessonSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string(),
  title: z.string(),
  subject: z.enum(['physics', 'informatics', 'probability', 'finance', 'extra']),
  grade: z.number(),
  slides: z.array(SlideSchema),
});

export type Lesson = z.infer<typeof LessonSchema>;

export const validateLesson = (json: unknown): Lesson => LessonSchema.parse(json);
export const safeValidateLesson = (json: unknown) => LessonSchema.safeParse(json);

export const ACTION_TYPES = [
  'speech', 'spotlight', 'laser', 'highlight',
  'wb_draw', 'wb_text', 'wb_shape', 'wb_clear',
  'motion_projectile', 'motion_trail', 'motion_vector', 'motion_linear',
  'ambient_twinkle', 'ambient_pulse', 'ambient_orbit',
  'widget_setState', 'widget_highlight',
  'play_sound', 'play_video', 'canvas_glow', 'canvas_particles', 'canvas_wave', 'wait_user',
] as const;
