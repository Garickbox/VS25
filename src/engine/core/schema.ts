import { z } from 'zod';

const BaseAction = {
  id: z.string().optional(),
  blocking: z.boolean().default(false),
};

const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);

/** Sub-phrase sync marker: fire the action with `actionId` when speech
 *  playback progress (0..1 of the phrase) reaches `at`. The target action
 *  must be listed AFTER this speech action in the slide. */
export const SpeechCueSchema = z.object({
  at: z.number().min(0).max(1),
  actionId: z.string(),
});
export type SpeechCue = z.infer<typeof SpeechCueSchema>;

export const EaseSchema = z
  .enum(['linear', 'easeInOutCubic', 'easeOutCubic', 'easeInCubic'])
  .default('easeInOutCubic');

export const TransitionKindSchema = z
  .enum(['fade-black', 'whip-pan', 'dolly-zoom', 'iris'])
  .default('fade-black');

export const Scene3dObjectSchema = z.object({
  id: z.string(),
  kind: z.enum([
    'sphere',
    'box',
    'cylinder',
    'cone',
    'torus',
    'torusKnot',
    'ring',
    'plane',
    'icosahedron',
    'octahedron',
    'tube',
    'particles',
    'blackhole',
    'atom',
    'planetSystem',
    'gravityWell',
    'pendulum',
    'dna',
    'prism',
    'group',
    'gltf',
  ]),
  position: Vec3Schema.default([0, 0, 0]),
  rotation: Vec3Schema.default([0, 0, 0]),
  scale: z.union([z.number(), Vec3Schema]).default(1),
  color: z.string().default('#22d3ee'),
  emissive: z.string().optional(),
  emissiveIntensity: z.number().default(0.45),
  roughness: z.number().min(0).max(1).default(0.35),
  metalness: z.number().min(0).max(1).default(0.4),
  clearcoat: z.number().min(0).max(1).default(0),
  transmission: z.number().min(0).max(1).default(0),
  wireframe: z.boolean().default(false),
  opacity: z.number().min(0).max(1).default(1),
  radius: z.number().default(1),
  tubeRadius: z.number().default(0.22),
  width: z.number().default(1),
  height: z.number().default(1),
  depth: z.number().default(1),
  count: z.number().default(240),
  points: z.array(Vec3Schema).optional(),
  spin: Vec3Schema.optional(),
  orbit: z
    .object({
      center: Vec3Schema.default([0, 0, 0]),
      rx: z.number().default(3),
      ry: z.number().default(0),
      rz: z.number().default(3),
      periodMs: z.number().default(6000),
      phase: z.number().default(0),
    })
    .optional(),
  pulse: z
    .object({
      minScale: z.number().default(0.92),
      maxScale: z.number().default(1.08),
      periodMs: z.number().default(2000),
    })
    .optional(),
  label: z.string().optional(),
  parentId: z.string().optional(),
  url: z.string().optional(),
  anim: z.enum(['auto', 'none']).default('auto'),
}).superRefine((o, ctx) => {
  if (o.kind === 'gltf') {
    if (!o.url) {
      ctx.addIssue({ code: 'custom', message: "kind 'gltf' requires url (local .glb bundled in public/models/, e.g. './models/astronaut.glb')", path: ['url'] });
    } else if (/^(https?:)?\/\//.test(o.url) || !o.url.toLowerCase().endsWith('.glb')) {
      ctx.addIssue({ code: 'custom', message: "gltf url must be a local bundled .glb path (no remote http(s) URLs)", path: ['url'] });
    }
  }
});

export type Scene3dObject = z.infer<typeof Scene3dObjectSchema>;

export const Scene3dSchema = z.object({
  clearColor: z.string().default('#040716'),
  fogColor: z.string().optional(),
  fogDensity: z.number().min(0).max(0.2).default(0.022),
  starfieldCount: z.number().min(0).max(2000).default(420),
  cameraPos: Vec3Schema.default([0, 2.6, 8.5]),
  cameraLookAt: Vec3Schema.default([0, 0, 0]),
  fov: z.number().min(20).max(110).default(48),
  orbitControls: z.boolean().default(true),
  objects: z.array(Scene3dObjectSchema).default([]),
});

export type Scene3dConfig = z.infer<typeof Scene3dSchema>;

export const ActionSchema = z.discriminatedUnion('type', [
  z.object({ ...BaseAction, type: z.literal('speech'), text: z.string(), cues: z.array(SpeechCueSchema).optional(), blocking: z.boolean().default(true) }),
  z.object({ ...BaseAction, type: z.literal('spotlight'), targetId: z.string(), radius: z.number().default(60) }),
  z.object({ ...BaseAction, type: z.literal('laser'), x: z.number(), y: z.number(), anchorId: z.string().optional() }),
  z.object({ ...BaseAction, type: z.literal('highlight'), targetId: z.string(), color: z.string().default('#22d3ee') }),
  z.object({ ...BaseAction, type: z.literal('wb_draw'), path: z.string(), stroke: z.string().default('#22d3ee'), width: z.number().default(3), blocking: z.boolean().default(true) }),
  z.object({ ...BaseAction, type: z.literal('wb_text'), x: z.number(), y: z.number(), text: z.string(), size: z.number().default(16), color: z.string().default('#ffffff'), blocking: z.boolean().default(true) }),
  z.object({ ...BaseAction, type: z.literal('wb_formula'), tex: z.string(), x: z.number().default(200), y: z.number().default(70), size: z.number().default(22), color: z.string().default('#ffffff'), align: z.enum(['center', 'left']).default('center'), blocking: z.boolean().default(true) }),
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
  z.object({ ...BaseAction, type: z.literal('canvas_particles'), path: z.array(z.tuple([z.number(), z.number()])), count: z.number().default(15), color: z.string(), size: z.number().default(2.5), cycleMs: z.number().default(3000), durationMs: z.number().optional() }),
  z.object({ ...BaseAction, type: z.literal('canvas_wave'), x: z.number(), y: z.number(), w: z.number(), amplitude: z.number().default(8), frequency: z.number().default(3), color: z.string(), periodMs: z.number().default(2000) }),
  z.object({ ...BaseAction, type: z.literal('play_video'), src: z.string(), blocking: z.boolean().default(true) }),
  z.object({
    ...BaseAction,
    type: z.literal('wait_user'),
    prompt: z.string().optional(),
    blocking: z.boolean().default(true),
    quiz: z
      .object({
        question: z.string(),
        options: z.array(z.object({ text: z.string(), correct: z.boolean() })),
        hint: z.string().optional(),
        explanation: z.string().optional(),
      })
      .optional(),
  }),
  z.object({
    ...BaseAction,
    type: z.literal('camera'),
    zoom: z.number().min(0.25).max(10).default(1),
    panX: z.number().default(0),
    panY: z.number().default(0),
    panZ: z.number().default(0),
    rotate: z.number().default(0),
    pitch: z.number().default(0),
    fov: z.number().min(20).max(110).optional(),
    durationMs: z.number().min(0).default(800),
    ease: EaseSchema,
  }),
  z.object({
    ...BaseAction,
    type: z.literal('filter'),
    invert: z.number().min(0).max(1).default(0),
    hue: z.number().default(0),
    saturate: z.number().min(0).max(3).default(1),
    brightness: z.number().min(0).max(2).default(1),
    contrast: z.number().min(0).max(3).default(1),
    blur: z.number().min(0).max(12).default(0),
    durationMs: z.number().min(0).default(800),
  }),
  z.object({
    ...BaseAction,
    type: z.literal('transition'),
    kind: TransitionKindSchema,
    durationMs: z.number().min(0).default(600),
    color: z.string().default('#000000'),
  }),
  z.object({
    ...BaseAction,
    type: z.literal('scene3d_camera'),
    position: Vec3Schema.optional(),
    lookAt: Vec3Schema.optional(),
    fov: z.number().min(20).max(110).optional(),
    durationMs: z.number().min(0).default(1200),
    ease: EaseSchema,
  }),
  z.object({
    ...BaseAction,
    type: z.literal('scene3d_prop'),
    targetId: z.string(),
    position: Vec3Schema.optional(),
    rotation: Vec3Schema.optional(),
    scale: z.union([z.number(), Vec3Schema]).optional(),
    color: z.string().optional(),
    emissive: z.string().optional(),
    emissiveIntensity: z.number().optional(),
    visible: z.boolean().optional(),
    spin: Vec3Schema.optional(),
    durationMs: z.number().min(0).default(700),
  }),
]);

export type Action = z.infer<typeof ActionSchema>;

export const SlideElementSchema = z.object({
  id: z.string(),
  kind: z.enum(['circle', 'rect', 'text', 'path', 'ellipse', 'line', 'polygon', 'group']),
  attrs: z.record(z.string(), z.union([z.string(), z.number()])),
  parentId: z.string().optional(),
});

export const SlideSchema = z.object({
  id: z.string(),
  title: z.string(),
  subtitle: z.string().optional(),
  background: z.enum(['sky', 'stars', 'grid', 'webgl', 'none']).default('none'),
  content: z
    .object({
      width: z.number().default(400),
      height: z.number().default(300),
      elements: z.array(SlideElementSchema).default([]),
    })
    .default({ width: 400, height: 300, elements: [] }),
  scene3d: Scene3dSchema.optional(),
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
  'speech',
  'spotlight',
  'laser',
  'highlight',
  'wb_draw',
  'wb_text',
  'wb_formula',
  'wb_shape',
  'wb_clear',
  'motion_projectile',
  'motion_trail',
  'motion_vector',
  'motion_linear',
  'ambient_twinkle',
  'ambient_pulse',
  'ambient_orbit',
  'widget_setState',
  'widget_highlight',
  'play_sound',
  'play_video',
  'canvas_glow',
  'canvas_particles',
  'canvas_wave',
  'wait_user',
  'camera',
  'filter',
  'transition',
  'scene3d_camera',
  'scene3d_prop',
] as const;
