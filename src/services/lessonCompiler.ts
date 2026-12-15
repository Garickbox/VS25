import { z } from 'zod';
import { SlideSchema, validateLesson, type Lesson, type Slide } from '../engine/core/schema';

/**
 * DSL → Runtime Lesson compiler.
 *
 * Authors (humans or the LLM) describe slides with compact templates and
 * slots — no raw 400×300 pixel choreography. The compiler owns the layout:
 * it stacks titles/bullets inside safe bounds, inserts cameras/micro-pauses
 * implicitly via action blocking flags, renders formulas through
 * wb_formula, anchors 3D callouts to scene objects, and validates the
 * result against LessonSchema so a compiled lesson is always playable.
 */

export const LESSON_TEMPLATES = ['explain', 'formula', 'orbit3d', 'quiz', 'graph'] as const;
export type LessonTemplate = (typeof LESSON_TEMPLATES)[number];

export const DslCalloutSchema = z.object({
  text: z.string().min(1),
  x: z.number().optional(),
  y: z.number().optional(),
});

export const DslSlideSchema = z.object({
  template: z.enum(LESSON_TEMPLATES),
  title: z.string().min(1),
  subtitle: z.string().optional(),
  speech: z.union([z.string(), z.array(z.string())]).optional(),
  bullets: z.array(z.string()).max(8).optional(),
  tex: z.string().optional(),
  formulaNote: z.string().optional(),
  objectKind: z.string().optional(),
  callouts: z.array(DslCalloutSchema).max(6).optional(),
  points: z.array(z.tuple([z.number(), z.number()])).max(40).optional(),
  question: z.string().optional(),
  options: z.array(z.string()).min(2).max(5).optional(),
  correctIndex: z.number().int().min(0).optional(),
  hint: z.string().optional(),
  explanation: z.string().optional(),
  lab: z
    .object({
      id: z.string().min(1),
      params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
    })
    .optional(),
});

export type DslSlide = z.infer<typeof DslSlideSchema>;

export const DslLessonSchema = z.object({
  title: z.string().min(1),
  subject: z.enum(['physics', 'informatics', 'probability', 'finance', 'extra']),
  grade: z.number(),
  slides: z.array(DslSlideSchema).min(1),
});

export type DslLesson = z.infer<typeof DslLessonSchema>;

const OBJECT_KINDS = new Set([
  'sphere', 'box', 'cylinder', 'cone', 'torus', 'torusKnot', 'ring', 'plane',
  'icosahedron', 'octahedron', 'tube', 'particles', 'blackhole', 'atom',
  'planetSystem', 'gravityWell', 'pendulum', 'dna', 'prism', 'group',
]);

const CALLOUT_SPOTS: Array<[number, number]> = [
  [64, 92],
  [336, 92],
  [64, 232],
  [336, 232],
  [200, 262],
  [200, 64],
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function summarizeIssues(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues.map((i) => `${i.path.join('.') || 'root'}: ${i.message}`).join('; ');
  }
  return error instanceof Error ? error.message : String(error);
}

function parseDslSlide(input: unknown, index: number): DslSlide {
  try {
    return DslSlideSchema.parse(input);
  } catch (e) {
    throw new Error(`slide ${index + 1}: invalid DSL — ${summarizeIssues(e)}`);
  }
}

function speechLines(dsl: DslSlide): string[] {
  if (!dsl.speech) return [];
  const lines = Array.isArray(dsl.speech) ? dsl.speech : [dsl.speech];
  return lines.map((l) => l.trim()).filter(Boolean);
}

type RawAction = Record<string, unknown>;

function bulletActions(bullets: string[] | undefined, top: number, bottom = 272): RawAction[] {
  if (!bullets?.length) return [];
  const n = bullets.length;
  const step = n === 1 ? 30 : Math.max(20, Math.min(32, (bottom - top) / (n - 1)));
  const baseSize = step >= 28 ? 15 : step >= 22 ? 13 : 12;
  return bullets.map((text, i) => {
    const len = text.length;
    const size = len > 46 ? Math.max(10, baseSize - 3) : len > 36 ? Math.max(11, baseSize - 2) : baseSize;
    return {
      type: 'wb_text',
      x: 200,
      y: Math.round(top + i * step),
      text,
      size,
      color: '#e2e8f0',
      blocking: true,
    };
  });
}

export function compileSlide(input: unknown, index: number): Slide {
  const dsl = parseDslSlide(input, index);
  const actions: RawAction[] = [];
  const elements: Array<Record<string, unknown>> = [];
  let background: string = 'none';
  let scene3d: Record<string, unknown> | undefined;

  actions.push({ type: 'wb_text', x: 200, y: 44, text: dsl.title, size: 20, color: '#f1f5f9', blocking: false });
  if (dsl.subtitle) {
    actions.push({ type: 'wb_text', x: 200, y: 68, text: dsl.subtitle, size: 12, color: '#94a3b8', blocking: false });
  }

  const pushSpeech = (lines: string[]) => {
    lines.forEach((text) => actions.push({ type: 'speech', text, blocking: true }));
  };

  switch (dsl.template) {
    case 'explain': {
      pushSpeech(speechLines(dsl));
      actions.push(...bulletActions(dsl.bullets, 108));
      break;
    }
    case 'formula': {
      if (!dsl.tex?.trim()) {
        throw new Error(`slide ${index + 1}: formula template requires non-empty "tex"`);
      }
      pushSpeech(speechLines(dsl));
      actions.push({ type: 'wb_formula', tex: dsl.tex, x: 200, y: 122, size: 26, color: '#ffffff', align: 'center', blocking: true });
      if (dsl.formulaNote) {
        actions.push({ type: 'wb_text', x: 200, y: 188, text: dsl.formulaNote, size: 14, color: '#a5f3fc', blocking: true });
        actions.push(...bulletActions(dsl.bullets, 216));
      } else {
        actions.push(...bulletActions(dsl.bullets, 184));
      }
      break;
    }
    case 'orbit3d': {
      background = 'webgl';
      const kind = dsl.objectKind && OBJECT_KINDS.has(dsl.objectKind) ? dsl.objectKind : 'planetSystem';
      scene3d = {
        clearColor: '#040716',
        cameraPos: [0, 2.6, 8.5],
        cameraLookAt: [0, 0, 0],
        fov: 48,
        orbitControls: true,
        objects: [{ id: 'main', kind, position: [0, 0, 0] }],
      };
      pushSpeech(speechLines(dsl));
      (dsl.callouts ?? []).forEach((c, i) => {
        const [dx, dy] = CALLOUT_SPOTS[i % CALLOUT_SPOTS.length];
        const x = Math.round(clamp(c.x ?? dx, 36, 364));
        const y = Math.round(clamp(c.y ?? dy, 48, 268));
        actions.push({ type: 'wb_text', x, y, text: c.text, size: 13, color: '#a5f3fc', blocking: false });
        actions.push({ type: 'laser', x, y, anchorId: 'main', blocking: false });
      });
      actions.push(...bulletActions(dsl.bullets, 108));
      break;
    }
    case 'graph': {
      elements.push(
        { id: 'axis-x', kind: 'line', attrs: { x1: 36, y1: 244, x2: 368, y2: 244, stroke: '#64748b', 'stroke-width': 1.5 } },
        { id: 'axis-y', kind: 'line', attrs: { x1: 36, y1: 40, x2: 36, y2: 244, stroke: '#64748b', 'stroke-width': 1.5 } },
      );
      pushSpeech(speechLines(dsl));
      const rawPoints = dsl.points?.length
        ? dsl.points
        : [
            [48, 244],
            [120, 150],
            [200, 84],
            [280, 150],
            [352, 244],
          ];
      const path = rawPoints
        .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${Math.round(clamp(x, 24, 376))} ${Math.round(clamp(y, 36, 264))}`)
        .join(' ');
      actions.push({ type: 'wb_draw', path, stroke: '#22d3ee', width: 3, blocking: true });
      actions.push(...bulletActions(dsl.bullets, 108));
      break;
    }
    case 'quiz': {
      const question = dsl.question?.trim();
      const lines = speechLines(dsl);
      pushSpeech(lines.length ? lines : question ? [question] : []);
      if (!dsl.options?.length) {
        throw new Error(`slide ${index + 1}: quiz template requires "options" (2-5)`);
      }
      const correctIndex = clamp(dsl.correctIndex ?? 0, 0, dsl.options.length - 1);
      actions.push({
        type: 'wait_user',
        prompt: question,
        blocking: true,
        quiz: {
          question: question ?? dsl.title,
          options: dsl.options.map((text, i) => ({ text, correct: i === correctIndex })),
          ...(dsl.hint ? { hint: dsl.hint } : {}),
          ...(dsl.explanation ? { explanation: dsl.explanation } : {}),
        },
      });
      break;
    }
  }

  if (dsl.lab) {
    const labAction: RawAction = { type: 'widget_setState', targetId: dsl.lab.id, params: dsl.lab.params, blocking: false };
    const waitIdx = actions.findIndex((a) => a.type === 'wait_user');
    if (waitIdx >= 0) actions.splice(waitIdx, 0, labAction);
    else actions.push(labAction);
  }

  try {
    return SlideSchema.parse({
      id: `slide-${index + 1}`,
      title: dsl.title,
      subtitle: dsl.subtitle,
      background,
      scene3d,
      content: { width: 400, height: 300, elements },
      actions,
    });
  } catch (e) {
    throw new Error(`slide ${index + 1}: compiled slide failed validation — ${summarizeIssues(e)}`);
  }
}

export function slugifyTitle(title: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return slug || 'vs25-lesson';
}

export function compileLesson(input: unknown): Lesson {
  let dsl: DslLesson;
  try {
    dsl = DslLessonSchema.parse(input);
  } catch (e) {
    throw new Error(`invalid DSL lesson — ${summarizeIssues(e)}`);
  }
  const slides = dsl.slides.map((slide, i) => compileSlide(slide, i));
  try {
    return validateLesson({
      schemaVersion: 1,
      id: slugifyTitle(dsl.title),
      title: dsl.title,
      subject: dsl.subject,
      grade: dsl.grade,
      slides,
    });
  } catch (e) {
    throw new Error(`compiled lesson failed validation — ${summarizeIssues(e)}`);
  }
}
