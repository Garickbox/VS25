import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateVideoLesson } from '../videoSchema';
import { computeInteractivityScore } from '../interactivityScore';

const lesson = validateVideoLesson(
  JSON.parse(readFileSync(resolve(process.cwd(), 'public/lessons/heat-capacity-8kl.json'), 'utf-8')),
);

function allCorrect() {
  const q: Record<string, boolean> = {};
  const tf: Record<string, boolean> = {};
  const num: Record<string, boolean> = {};
  const boards: Record<string, boolean> = {};
  const notes: Record<string, boolean> = {};
  for (const c of lesson.cues) {
    if (c.quiz) q[c.quiz.id] = true;
    if (c.trueFalse) tf[c.trueFalse.id] = true;
    if (c.numeric) num[c.numeric.id] = true;
    if (c.boardProblem) boards[c.id] = true;
    if (c.notebook && c.pauseForNote) notes[c.id] = true;
  }
  return { q, tf, num, boards, notes };
}

describe('Автооценка интерактива видеоурока', () => {
  it('пустой интерактив даёт 0% и нулевую детализацию', () => {
    const s = computeInteractivityScore(lesson, {}, {}, {});
    expect(s.scorePct).toBe(0);
    expect(s.quizCorrect).toBe(0);
    expect(s.tfCorrect).toBe(0);
    expect(s.numericCorrect).toBe(0);
    expect(s.boardsDone).toBe(0);
    expect(s.notesDone).toBe(0);
    expect(s.quizTotal).toBe(lesson.cues.filter((c) => c.quiz).length);
    expect(s.tfTotal).toBe(lesson.cues.filter((c) => c.trueFalse).length);
    expect(s.numericTotal).toBe(lesson.cues.filter((c) => c.numeric).length);
    expect(s.boardsTotal).toBe(lesson.cues.filter((c) => c.boardProblem).length);
    expect(s.notesTotal).toBe(lesson.cues.filter((c) => c.notebook && c.pauseForNote).length);
    expect(s.tfTotal).toBeGreaterThanOrEqual(4);
    expect(s.numericTotal).toBeGreaterThanOrEqual(4);
    expect(s.interactiveTotal).toBeGreaterThanOrEqual(25);
  });

  it('все верные ответы (тесты, верно/неверно, числовые, доски, конспекты) дают 100%', () => {
    const all = allCorrect();
    const s = computeInteractivityScore(lesson, all.q, all.boards, all.notes, all.tf, all.num);
    expect(s.scorePct).toBe(100);
    expect(s.quizCorrect).toBe(s.quizTotal);
    expect(s.tfCorrect).toBe(s.tfTotal);
    expect(s.numericCorrect).toBe(s.numericTotal);
    expect(s.boardsDone).toBe(s.boardsTotal);
    expect(s.notesDone).toBe(s.notesTotal);
    expect(s.interactiveDone).toBe(s.interactiveTotal);
  });

  it('неверный ответ снижает процент: тесты и числовые задачи весят больше досок', () => {
    const all = allCorrect();
    const quizCues = lesson.cues.filter((c) => c.quiz);
    all.q[quizCues[0].quiz!.id] = false;
    const s = computeInteractivityScore(lesson, all.q, all.boards, all.notes, all.tf, all.num);
    expect(s.quizCorrect).toBe(s.quizTotal - 1);
    expect(s.scorePct).toBeGreaterThan(70);
    expect(s.scorePct).toBeLessThan(100);

    const numericCues = lesson.cues.filter((c) => c.numeric);
    all.num[numericCues[0].numeric!.id] = false;
    const s2 = computeInteractivityScore(lesson, all.q, all.boards, all.notes, all.tf, all.num);
    expect(s2.numericCorrect).toBe(s.numericTotal - 1);
    expect(s2.scorePct).toBeLessThan(s.scorePct);
  });
});
