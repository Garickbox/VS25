import { describe, it, expect } from 'vitest';
import { resolveTimeline } from '../core/clock';
import { validateLesson, ACTION_TYPES, type Slide } from '../core/schema';

describe('VS25 OpenMAIC engine', () => {
  it('resolveTimeline сдвигает курсор только на blocking', () => {
    const slide: Slide = {
      id: 's', title: 't', background: 'none',
      content: { width: 400, height: 300, elements: [] },
      actions: [
        { type: 'speech', text: 'Привет', blocking: true },
        { type: 'laser', x: 100, y: 100, blocking: false },
        { type: 'speech', text: 'Мир', blocking: true },
      ],
    };
    const segs = resolveTimeline(slide);
    expect(segs).toHaveLength(3);
    expect(segs[1].startMs).toBe(segs[0].endMs);
    expect(segs[2].startMs).toBe(segs[1].startMs);
    expect(segs[2].endMs).toBeGreaterThan(segs[0].endMs);
  });

  it('валидирует встроенный chain-v2.json', async () => {
    const mod = await import('../lessons/chain-v2.json');
    const lesson = validateLesson(mod.default);
    expect(lesson.slides.length).toBeGreaterThan(0);
    expect(lesson.slides[0].actions.length).toBeGreaterThan(0);
  });

  it('экспортирует реестр типов действий', () => {
    expect(ACTION_TYPES.length).toBeGreaterThanOrEqual(19);
  });

  it('отклоняет неизвестное действие', () => {
    expect(() => validateLesson({
      schemaVersion: 1, id: 'x', title: 'x', subject: 'physics', grade: 10,
      slides: [{ id: 's', title: 't', actions: [{ type: 'unknown' }] }],
    })).toThrow();
  });
});
