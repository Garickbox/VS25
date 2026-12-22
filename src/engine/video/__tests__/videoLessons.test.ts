import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isVideoLesson, validateVideoLesson, estimateSpeechMs } from '../videoSchema';
import { FX_VARIANTS_BY_SCENE } from '../videoScenes';

const lessonPath = resolve(process.cwd(), 'public/lessons/energy-that-sounds-9kl.json');
const raw = JSON.parse(readFileSync(lessonPath, 'utf-8'));

describe('Флагманский интерактивный фильм-урок «Энергия, которая звучит»', () => {
  it('проходит валидацию vs25-video-v1', () => {
    expect(isVideoLesson(raw)).toBe(true);
    const lesson = validateVideoLesson(raw);
    expect(lesson.format).toBe('vs25-video-v1');
    expect(lesson.title).toContain('Энергия');
  });

  it('держит хронометраж ~30 минут и 8 глав', () => {
    const lesson = validateVideoLesson(raw);
    expect(lesson.durationMs).toBeGreaterThanOrEqual(1_700_000);
    expect(lesson.durationMs).toBeLessThanOrEqual(1_900_000);
    expect(lesson.cues.length).toBeGreaterThanOrEqual(50);
    expect(lesson.chapters.length).toBe(8);
  });

  it('использует все 6 сцен и допустимые fxVariant', () => {
    const lesson = validateVideoLesson(raw);
    const scenes = new Set(lesson.cues.map((c) => c.scene));
    expect([...scenes].sort()).toEqual(['collision', 'field', 'glb', 'ohm', 'rocket', 'sound']);
    for (const cue of lesson.cues) {
      if (!cue.fxVariant) continue;
      const allowed = FX_VARIANTS_BY_SCENE[cue.scene];
      expect(allowed.length, `сцена ${cue.scene} не имеет вариантов, а у реплики ${cue.id} задан ${cue.fxVariant}`).toBeGreaterThan(0);
      expect(allowed, `реплика ${cue.id}: недопустимый fxVariant ${cue.fxVariant} для сцены ${cue.scene}`).toContain(cue.fxVariant);
    }
    // Реально задействованы все 11 планов акустической студии.
    expect(new Set(lesson.cues.filter((c) => c.scene === 'sound').map((c) => c.fxVariant))).toEqual(
      new Set(['wide', 'pluck', 'standing', 'harmonic', 'airwave', 'speaker', 'sax', 'oscilloscope', 'wavelength', 'chord', 'finale']),
    );
  });

  it('все glb-реплики ссылаются на существующие внешние модели с https-URL', () => {
    const lesson = validateVideoLesson(raw);
    const assets = new Map((lesson.assets ?? []).map((a) => [a.id, a]));
    for (const cue of lesson.cues.filter((c) => c.scene === 'glb')) {
      expect(cue.assetId, `реплика ${cue.id} без assetId`).toBeTruthy();
      const asset = assets.get(cue.assetId!);
      expect(asset, `реплика ${cue.id}: модель ${cue.assetId} не описана в assets[]`).toBeDefined();
      expect(asset?.url).toMatch(/^https:\/\//);
    }
    // Каждая модель из assets[] реально используется в фильме.
    const used = new Set(lesson.cues.map((c) => c.assetId).filter(Boolean));
    expect(used.size).toBe(assets.size);
  });

  it('тайминги реплик последовательны и совпадают с estimateSpeechMs', () => {
    const lesson = validateVideoLesson(raw);
    let cursor = 0;
    for (const cue of lesson.cues) {
      expect(cue.startMs).toBe(cursor);
      expect(cue.endMs).toBe(cursor + estimateSpeechMs(cue.text));
      cursor = cue.endMs;
    }
    expect(lesson.durationMs).toBe(cursor);
  });

  it('главы выровнены по реальным startMs реплик', () => {
    const lesson = validateVideoLesson(raw);
    const cueStarts = new Set(lesson.cues.map((c) => c.startMs));
    expect(lesson.chapters[0].startMs).toBe(0);
    for (const ch of lesson.chapters) {
      expect(cueStarts.has(ch.startMs), `глава ${ch.id}: startMs ${ch.startMs} не совпадает с началом реплики`).toBe(true);
      const cue = lesson.cues.find((c) => c.startMs === ch.startMs);
      expect(cue?.scene).toBe(ch.scene);
    }
    expect(lesson.chapters.every((c, i, arr) => i === 0 || c.startMs > arr[i - 1].startMs)).toBe(true);
  });

  it('богат разными интерактивами, а не только доской', () => {
    const lesson = validateVideoLesson(raw);
    const quizzes = lesson.cues.filter((c) => c.quiz);
    const boards = lesson.cues.filter((c) => c.boardProblem);
    const notes = lesson.cues.filter((c) => c.notebook && c.pauseForNote);
    const labs = lesson.cues.filter((c) => c.pauseForLab);
    const triangles = lesson.cues.filter((c) => c.ohmTriangle);
    const formulas = lesson.cues.filter((c) => c.formula);
    const telemetry = lesson.cues.filter((c) => (c.telemetry?.length ?? 0) > 0);

    expect(quizzes.length).toBeGreaterThanOrEqual(8);
    expect(boards.length).toBeGreaterThanOrEqual(4);
    expect(notes.length).toBeGreaterThanOrEqual(5);
    expect(labs.length).toBeGreaterThanOrEqual(2);
    expect(new Set(labs.map((c) => c.labId))).toEqual(new Set(['ohm-wire', 'ohm-circuit']));
    expect(triangles.length).toBeGreaterThanOrEqual(4);
    expect(new Set(triangles.map((c) => c.ohmTriangle?.mode))).toEqual(new Set(['overview', 'findI', 'findU', 'findR']));
    expect(formulas.length).toBeGreaterThanOrEqual(20);
    expect(telemetry.length).toBeGreaterThanOrEqual(40);

    // У каждого квиза корректный correctIndex и есть разбор.
    for (const q of quizzes) {
      expect(q.quiz!.correctIndex).toBeGreaterThanOrEqual(0);
      expect(q.quiz!.correctIndex).toBeLessThan(q.quiz!.options.length);
      expect(q.quiz!.explanation.length).toBeGreaterThan(10);
    }
    // У каждой задачи у доски не меньше двух шагов с разметкой.
    for (const b of boards) {
      expect(b.boardProblem!.steps.length).toBeGreaterThanOrEqual(2);
      expect(b.boardProblem!.steps.some((s) => s.tex)).toBe(true);
    }
  });

  it('чередует роли учителя и ученика', () => {
    const lesson = validateVideoLesson(raw);
    const teachers = lesson.cues.filter((c) => c.speaker === 'teacher').length;
    const students = lesson.cues.filter((c) => c.speaker === 'student').length;
    expect(teachers).toBeGreaterThan(15);
    expect(students).toBeGreaterThan(15);
    expect(students + teachers).toBe(lesson.cues.length);
  });
});
