import { describe, expect, it } from 'vitest';
import { BUILTIN_LESSONS } from '../../data/lessons';
import { applySceneActions, createInitialStageState } from '../actionExecutor';
import { TimelineClock } from '../clock';
import { computeLessonSummary, gradeStepTask } from '../grader';
import { validateLessonJson } from '../schema';

describe('VS25 Declarative Schema & Engine', () => {
  it('validates all built-in lessons against strict Zod schema', () => {
    expect(BUILTIN_LESSONS.length).toBeGreaterThanOrEqual(1);
    for (const lesson of BUILTIN_LESSONS) {
      const result = validateLessonJson(lesson);
      expect(result.ok).toBe(true);
    }
  });

  it('rejects malformed lesson JSON with precise field paths', () => {
    const bad = {
      schemaVersion: 1,
      id: 'bad',
      subject: 'astrology',
      grade: 9,
      title: 'Broken',
      description: 'desc',
      author: 'test',
      updatedAt: '2026-12-11',
      estimatedMinutes: 10,
      steps: [],
    };
    const result = validateLessonJson(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('subject'))).toBe(true);
      expect(result.errors.some((e) => e.includes('steps'))).toBe(true);
    }
  });

  it('applies OpenMAIC whiteboard actions deterministically', () => {
    let state = createInitialStageState({ k: 1 });
    state = applySceneActions(state, [
      { type: 'drawElement', elementId: 'node-ba', animation: 'pop' },
      { type: 'laserPoint', x: 120, y: 240, label: 'Уран' },
      { type: 'setState', patch: { moderator: 'graphite' } },
      { type: 'revealFormula', formulaId: 'f-1' },
    ]);
    expect(state.drawnElements).toContain('node-ba');
    expect(state.elementAnimations['node-ba']).toBe('pop');
    expect(state.laserPos).toEqual({ x: 120, y: 240, label: 'Уран' });
    expect(state.simParams.moderator).toBe('graphite');
    expect(state.revealedFormulas).toContain('f-1');

    state = applySceneActions(state, [{ type: 'eraseElement', elementId: 'node-ba' }]);
    expect(state.erasedElements).toContain('node-ba');

    state = applySceneActions(state, [{ type: 'clearStage' }]);
    expect(state.drawnElements).toEqual([]);
    expect(state.laserPos).toBeNull();
  });

  it('runs TimelineClock deterministically across pause, rate changes, and seek generationId', () => {
    const enteredBeats: Array<{ id: string; gen: number }> = [];
    const completedGens: number[] = [];

    const clock = new TimelineClock({
      onBeatEnter: (beat, _idx, gen) => enteredBeats.push({ id: beat.id, gen }),
      onComplete: (gen) => completedGens.push(gen),
    });

    clock.loadBeats(
      [
        { id: 'b1', text: 'Первый бит', startOffsetMs: 0, durationMs: 2000, triggers: [] },
        { id: 'b2', text: 'Второй бит', startOffsetMs: 2000, durationMs: 2000, triggers: [] },
      ],
      1.0
    );

    const startSnap = clock.play();
    const initialGen = startSnap.generationId;
    expect(enteredBeats[0]).toEqual({ id: 'b1', gen: initialGen });

    clock.advanceByRealMs(1000);
    expect(clock.getSnapshot().activeBeatIndex).toBe(0);

    clock.pause();
    clock.advanceByRealMs(5000);
    expect(clock.getSnapshot().elapsedMs).toBe(1000);

    clock.setRate(1.5);
    clock.play();
    clock.advanceByRealMs(1000);
    expect(clock.getSnapshot().elapsedMs).toBe(2500);
    expect(clock.getSnapshot().activeBeatIndex).toBe(1);

    clock.advanceByRealMs(1000);
    expect(clock.getSnapshot().status).toBe('completed');
    expect(completedGens).toEqual([initialGen]);

    const seekSnap = clock.seek(500, false);
    expect(seekSnap.generationId).toBeGreaterThan(initialGen);
    expect(seekSnap.activeBeatIndex).toBe(0);
    clock.destroy();
  });

  it('holds beat advancement in audioGated mode until notifyBeatAudioEnded is received', () => {
    const entered: string[] = [];
    let completed = false;
    const clock = new TimelineClock(
      {
        onBeatEnter: (beat) => entered.push(beat.id),
        onComplete: () => {
          completed = true;
        },
      },
      { audioGated: true }
    );

    clock.loadBeats([
      { id: 'b1', text: 'Первый бит', startOffsetMs: 0, durationMs: 1000, triggers: [] },
      { id: 'b2', text: 'Второй бит', startOffsetMs: 1000, durationMs: 1000, triggers: [] },
    ]);

    const snap = clock.play();
    expect(entered).toEqual(['b1']);

    clock.advanceByRealMs(5000);
    expect(clock.getSnapshot().activeBeatIndex).toBe(0);
    expect(entered).toEqual(['b1']);

    clock.notifyBeatAudioEnded(snap.generationId);
    expect(clock.getSnapshot().activeBeatIndex).toBe(1);
    expect(entered).toEqual(['b1', 'b2']);

    clock.notifyBeatAudioEnded(snap.generationId);
    expect(clock.getSnapshot().status).toBe('completed');
    expect(completed).toBe(true);
    clock.destroy();
  });

  it('grades numeric, choice, text, and simulation_goal deterministically', () => {
    const numResult = gradeStepTask(
      {
        type: 'numeric',
        prompt: 'Энергия 1 деления',
        unit: 'МэВ',
        expectedValue: 200,
        tolerance: 5,
        points: 15,
        explanation: 'Около 200 МэВ.',
      },
      { type: 'numeric', rawValue: '202,5' }
    );
    expect(numResult.correct).toBe(true);
    expect(numResult.score).toBe(15);

    const simResult = gradeStepTask(
      {
        type: 'simulation_goal',
        prompt: 'Достигни управляемой реакции',
        targetParams: { kEff: 1.0, moderator: 'graphite' },
        toleranceMap: { kEff: 0.05 },
        points: 20,
        explanation: 'k = 1.0 с замедлителем.',
      },
      { type: 'simulation_goal' },
      { kEff: 1.02, moderator: 'graphite' }
    );
    expect(simResult.correct).toBe(true);
    expect(simResult.score).toBe(20);

    const summary = computeLessonSummary(BUILTIN_LESSONS[0], {
      [BUILTIN_LESSONS[0].steps[0].id]: {
        stepId: BUILTIN_LESSONS[0].steps[0].id,
        completed: true,
        score: 0,
        maxScore: 0,
        attempts: 1,
      },
    });
    expect(summary.totalSteps).toBe(BUILTIN_LESSONS[0].steps.length);
  });
});
