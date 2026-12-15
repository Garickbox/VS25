import { describe, it, expect } from 'vitest';
import { uberLesson } from '../uberLesson';
import { ACTION_TYPES } from '../../engine/core/schema';
import { resolveTimeline } from '../../engine/core/clock';

describe('Убер-урок VS25', () => {
  it('покрывает ВЕСЬ реестр экшенов движка', () => {
    const used = new Set<string>();
    for (const slide of uberLesson.slides) {
      for (const a of slide.actions) used.add(a.type);
    }
    for (const t of ACTION_TYPES) {
      expect(used.has(t), `нет экшена ${t}`).toBe(true);
    }
  });

  it('показывает все 7 3D-архетипов', () => {
    const kinds = new Set<string>();
    for (const slide of uberLesson.slides) {
      for (const o of slide.scene3d?.objects ?? []) kinds.add(o.kind);
    }
    for (const k of ['blackhole', 'atom', 'planetSystem', 'pendulum', 'dna', 'gravityWell', 'prism']) {
      expect(kinds.has(k), `нет 3D-архетипа ${k}`).toBe(true);
    }
  });

  it('длинный: 25+ слайдов и ~15+ минут расчётной речи', () => {
    expect(uberLesson.slides.length).toBeGreaterThanOrEqual(25);
    let totalMs = 0;
    for (const slide of uberLesson.slides) {
      const segs = resolveTimeline(slide);
      totalMs += segs.reduce((m, s) => Math.max(m, s.endMs), 0);
    }
    expect(totalMs).toBeGreaterThanOrEqual(15 * 60 * 1000);
  });

  it('содержит квизы, лабораторию и формулу KaTeX', () => {
    const types = uberLesson.slides.flatMap((s) => s.actions.map((a) => a.type));
    expect(types.filter((t) => t === 'wait_user').length).toBeGreaterThanOrEqual(3);
    expect(types).toContain('widget_setState');
    expect(types).toContain('wb_formula');
    expect(types).toContain('play_video');
  });
});
