import { describe, it, expect } from 'vitest';
import { LESSON_REGISTRY, getLessonById } from '../index';
import { validateLesson } from '../../engine/core/schema';

describe('Lesson registry', () => {
  it('содержит хотя бы один урок', () => {
    expect(LESSON_REGISTRY.length).toBeGreaterThan(0);
  });
  it('все уроки проходят валидацию', () => {
    for (const l of LESSON_REGISTRY) {
      expect(() => validateLesson(l.json)).not.toThrow();
    }
  });
  it('getLessonById находит по id', () => {
    const first = LESSON_REGISTRY[0];
    expect(getLessonById(first.id)?.id).toBe(first.id);
  });
});
