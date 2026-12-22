import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateVideoLesson } from '../videoSchema';
import { computeInteractivityScore } from '../interactivityScore';

const lesson = validateVideoLesson(
  JSON.parse(readFileSync(resolve(process.cwd(), 'public/lessons/heat-capacity-8kl.json'), 'utf-8')),
);

describe('Автооценка интерактива видеоурока', () => {
  it('пустой интерактив даёт 0% и нулевую детализацию', () => {
    const s = computeInteractivityScore(lesson, {}, {}, {});
    expect(s.scorePct).toBe(0);
    expect(s.quizCorrect).toBe(0);
    expect(s.boardsDone).toBe(0);
    expect(s.notesDone).toBe(0);
    expect(s.quizTotal).toBe(lesson.cues.filter((c) => c.quiz).length);
    expect(s.boardsTotal).toBe(lesson.cues.filter((c) => c.boardProblem).length);
    expect(s.notesTotal).toBe(lesson.cues.filter((c) => c.notebook && c.pauseForNote).length);
    expect(s.interactiveTotal).toBeGreaterThanOrEqual(20);
  });

  it('все верные тесты + все доски/конспекты дают 100%', () => {
    const answered: Record<string, boolean> = {};
    const boards: Record<string, boolean> = {};
    const notes: Record<string, boolean> = {};
    for (const c of lesson.cues) {
      if (c.quiz) answered[c.quiz.id] = true;
      if (c.boardProblem) boards[c.id] = true;
      if (c.notebook && c.pauseForNote) notes[c.id] = true;
    }
    const s = computeInteractivityScore(lesson, answered, boards, notes);
    expect(s.scorePct).toBe(100);
    expect(s.quizCorrect).toBe(s.quizTotal);
    expect(s.boardsDone).toBe(s.boardsTotal);
    expect(s.notesDone).toBe(s.notesTotal);
    expect(s.interactiveDone).toBe(s.interactiveTotal);
  });

  it('неверный ответ снижает процент, а тесты весят больше досок', () => {
    const quizCues = lesson.cues.filter((c) => c.quiz);
    const answered: Record<string, boolean> = {};
    quizCues.forEach((c, i) => { answered[c.quiz!.id] = i !== 0; });
    const boards: Record<string, boolean> = {};
    for (const c of lesson.cues) if (c.boardProblem) boards[c.id] = true;
    const notes: Record<string, boolean> = {};
    for (const c of lesson.cues) if (c.notebook && c.pauseForNote) notes[c.id] = true;

    const s = computeInteractivityScore(lesson, answered, boards, notes);
    expect(s.quizCorrect).toBe(s.quizTotal - 1);
    expect(s.scorePct).toBeGreaterThan(70);
    expect(s.scorePct).toBeLessThan(100);
  });
});
