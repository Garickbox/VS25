import { describe, it, expect } from 'vitest';
import { resolveTimeline } from '../core/clock';
import { validateLesson, ACTION_TYPES, type Slide } from '../core/schema';

describe('VS25 OpenMAIC engine', () => {
  it('resolveTimeline сдвигает курсор только на blocking', () => {
    const slide: Slide = {
      id: 's',
      title: 't',
      background: 'none',
      content: { width: 400, height: 300, elements: [] },
      actions: [
        { type: 'speech', text: 'Привет', blocking: true },
        { type: 'laser', x: 100, y: 100, blocking: false },
        { type: 'camera', zoom: 1.8, panX: -20, panY: 10, panZ: 0, rotate: 0, pitch: 0, durationMs: 900, ease: 'easeInOutCubic', blocking: false },
        { type: 'speech', text: 'Мир', blocking: true },
      ],
    };
    const segs = resolveTimeline(slide);
    expect(segs).toHaveLength(4);
    expect(segs[1].startMs).toBe(segs[0].endMs);
    expect(segs[2].startMs).toBe(segs[1].startMs);
    expect(segs[3].startMs).toBe(segs[1].startMs);
    expect(segs[3].endMs).toBeGreaterThan(segs[0].endMs);
  });

  it('валидирует новый showcase.json со всеми видео- и 3D-экшенами', async () => {
    const mod = await import('../../lessons/showcase.json');
    const lesson = validateLesson(mod.default);
    expect(lesson.slides.length).toBeGreaterThanOrEqual(10);
    expect(lesson.slides.some((s) => s.background === 'webgl')).toBe(true);
    expect(lesson.slides.some((s) => s.actions.some((a) => a.type === 'camera'))).toBe(true);
    expect(lesson.slides.some((s) => s.actions.some((a) => a.type === 'filter'))).toBe(true);
    expect(lesson.slides.some((s) => s.actions.some((a) => a.type === 'transition'))).toBe(true);
    expect(lesson.slides.some((s) => s.actions.some((a) => a.type === 'scene3d_camera'))).toBe(true);
  });

  it('экспортирует полный реестр типов действий включая видеорежим и 3D', () => {
    expect(ACTION_TYPES).toContain('camera');
    expect(ACTION_TYPES).toContain('filter');
    expect(ACTION_TYPES).toContain('transition');
    expect(ACTION_TYPES).toContain('scene3d_camera');
    expect(ACTION_TYPES).toContain('scene3d_prop');
    expect(ACTION_TYPES.length).toBeGreaterThanOrEqual(28);
  });

  it('отклоняет неизвестное действие', () => {
    expect(() =>
      validateLesson({
        schemaVersion: 1,
        id: 'x',
        title: 'x',
        subject: 'physics',
        grade: 10,
        slides: [{ id: 's', title: 't', actions: [{ type: 'unknown' }] }],
      }),
    ).toThrow();
  });
});
