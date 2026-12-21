import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isVideoLesson, validateVideoLesson } from '../videoSchema';
import { collectTimelineMarkers, computeFxPhase, findActiveCue, formatTimeMs, sliceCueAtTime } from '../videoClock';

describe('VS25 Continuous Video-Lesson Engine (single JSON)', () => {
  const jsonPath = resolve(process.cwd(), 'public/lessons/impulse-rocket-10kl.json');
  const raw = JSON.parse(readFileSync(jsonPath, 'utf-8'));

  it('валидирует единый JSON показательного урока и распознаёт формат vs25-video-v1', () => {
    expect(isVideoLesson(raw)).toBe(true);
    const lesson = validateVideoLesson(raw);
    expect(lesson.chapters.length).toBeGreaterThanOrEqual(7);
    expect(lesson.cues.length).toBeGreaterThanOrEqual(20);
    expect(lesson.cues.some((c) => c.boardProblem)).toBe(true);
    expect(lesson.cues.some((c) => c.quiz)).toBe(true);
    expect(lesson.cues.some((c) => c.pauseForLab)).toBe(true);
    expect(lesson.cues.some((c) => c.notebook)).toBe(true);
  });

  it('точная перемотка со звуком: sliceCueAtTime режет речь по границе слова', () => {
    const lesson = validateVideoLesson(raw);
    const cue = lesson.cues[2];
    const midMs = cue.startMs + (cue.endMs - cue.startMs) * 0.5;
    const slice = sliceCueAtTime(cue, midMs);
    expect(slice.wordOffset).toBeGreaterThan(0);
    expect(slice.wordOffset).toBeLessThan(slice.totalWords);
    expect(cue.text.endsWith(slice.text.split(' ').pop()!)).toBe(true);
  });

  it('3D-фаза детерминированно перематывается вперёд и назад', () => {
    const lesson = validateVideoLesson(raw);
    const cue = lesson.cues[0];
    const pStart = computeFxPhase(cue, cue.startMs);
    const pMid = computeFxPhase(cue, (cue.startMs + cue.endMs) / 2);
    const pEnd = computeFxPhase(cue, cue.endMs);
    expect(pMid).toBeGreaterThan(pStart);
    expect(pEnd).toBeGreaterThan(pMid);
    expect(computeFxPhase(cue, (cue.startMs + cue.endMs) / 2)).toBe(pMid);
  });

  it('findActiveCue, markers и formatTimeMs работают корректно', () => {
    const lesson = validateVideoLesson(raw);
    expect(formatTimeMs(125000)).toBe('02:05');
    expect(findActiveCue(lesson, 0).index).toBe(0);
    expect(findActiveCue(lesson, lesson.durationMs - 10).index).toBe(lesson.cues.length - 1);
    expect(collectTimelineMarkers(lesson).length).toBeGreaterThanOrEqual(8);
  });
});
