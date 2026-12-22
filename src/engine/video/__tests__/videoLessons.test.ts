import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isVideoLesson, validateVideoLesson, estimateSpeechMs } from '../videoSchema';

const lessonPath = resolve(process.cwd(), 'public/lessons/heat-capacity-8kl.json');
const raw = JSON.parse(readFileSync(lessonPath, 'utf-8'));

describe('Флагманский интерактивный фильм-урок «Удельная теплоёмкость» (8 класс, Перышкин)', () => {
  it('проходит валидацию vs25-video-v1', () => {
    expect(isVideoLesson(raw)).toBe(true);
    const lesson = validateVideoLesson(raw);
    expect(lesson.format).toBe('vs25-video-v1');
    expect(lesson.title).toContain('теплоёмкость');
    expect(lesson.grade).toBe(8);
    expect(lesson.subject).toBe('physics');
  });

  it('держит хронометраж ~30 минут и 8 глав', () => {
    const lesson = validateVideoLesson(raw);
    expect(lesson.durationMs).toBeGreaterThanOrEqual(1_700_000);
    expect(lesson.durationMs).toBeLessThanOrEqual(1_900_000);
    expect(lesson.cues.length).toBeGreaterThanOrEqual(40);
    expect(lesson.chapters.length).toBe(8);
  });

  it('использует только сцену glb — без встроенных сцен и вшитых моделей', () => {
    const lesson = validateVideoLesson(raw);
    expect(new Set(lesson.cues.map((c) => c.scene))).toEqual(new Set(['glb']));
    expect(new Set(lesson.chapters.map((c) => c.scene))).toEqual(new Set(['glb']));
    // Никаких полей удалённых встроенных сцен не осталось.
    for (const cue of lesson.cues) {
      expect(cue.assetId, `реплика ${cue.id} без assetId`).toBeTruthy();
      expect(Object.keys(cue)).not.toContain('fxVariant');
      expect(Object.keys(cue)).not.toContain('ohmTriangle');
      expect(Object.keys(cue)).not.toContain('pauseForLab');
    }
  });

  it('все модели — внешние облачные .glb с https-URL и все реально используются', () => {
    const lesson = validateVideoLesson(raw);
    const assets = new Map((lesson.assets ?? []).map((a) => [a.id, a]));
    expect(assets.size).toBeGreaterThanOrEqual(15);
    for (const cue of lesson.cues) {
      const asset = assets.get(cue.assetId!);
      expect(asset, `реплика ${cue.id}: модель ${cue.assetId} не описана в assets[]`).toBeDefined();
      expect(asset?.url).toMatch(/^https:\/\//);
    }
    const used = new Set(lesson.cues.map((c) => c.assetId).filter(Boolean));
    expect(used.size).toBe(assets.size);
    // Никаких встроенных сцен/моделей: в assets[] нет локальных файлов и data-URL.
    for (const asset of lesson.assets ?? []) {
      expect(asset.url).toMatch(/^https:\/\/cdn\.mint\.gg\/owned-artifacts\//);
    }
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
    const formulas = lesson.cues.filter((c) => c.formula);
    const telemetry = lesson.cues.filter((c) => (c.telemetry?.length ?? 0) > 0);
    const trueFalse = lesson.cues.filter((c) => c.trueFalse);
    const numeric = lesson.cues.filter((c) => c.numeric);
    const tables = lesson.cues.filter((c) => c.table);

    expect(quizzes.length).toBeGreaterThanOrEqual(8);
    expect(boards.length).toBeGreaterThanOrEqual(5);
    expect(notes.length).toBeGreaterThanOrEqual(5);
    expect(trueFalse.length).toBeGreaterThanOrEqual(4);
    expect(numeric.length).toBeGreaterThanOrEqual(4);
    expect(tables.length).toBeGreaterThanOrEqual(2);
    expect(formulas.length).toBeGreaterThanOrEqual(10);
    expect(telemetry.length).toBeGreaterThanOrEqual(35);

    for (const c of trueFalse) {
      expect(c.trueFalse!.statement.length).toBeGreaterThan(8);
      expect(c.trueFalse!.explanation.length).toBeGreaterThan(8);
      expect(typeof c.trueFalse!.isTrue).toBe('boolean');
    }
    for (const c of numeric) {
      expect(Number.isFinite(c.numeric!.answer)).toBe(true);
      expect(c.numeric!.question.length).toBeGreaterThan(8);
    }
    for (const c of tables) {
      expect(c.table!.columns.length).toBeGreaterThanOrEqual(2);
      expect(c.table!.rows.length).toBeGreaterThanOrEqual(3);
      expect(c.table!.rows.every((r) => r.length >= 2)).toBe(true);
    }

    for (const q of quizzes) {
      expect(q.quiz!.correctIndex).toBeGreaterThanOrEqual(0);
      expect(q.quiz!.correctIndex).toBeLessThan(q.quiz!.options.length);
      expect(q.quiz!.explanation.length).toBeGreaterThan(10);
    }
    for (const b of boards) {
      expect(b.boardProblem!.steps.length).toBeGreaterThanOrEqual(2);
      expect(b.boardProblem!.steps.some((s) => s.tex)).toBe(true);
    }
    // Интерактив распределён по разным репликам, а не свален в одну.
    const interactiveCueIds = new Set(
      lesson.cues
        .filter((c) => c.quiz || c.boardProblem || c.notebook || c.trueFalse || c.numeric)
        .map((c) => c.id),
    );
    expect(interactiveCueIds.size).toBeGreaterThanOrEqual(25);
  });

  it('ставит постановочные сцены: реквизит, эффекты и планы камеры (не выставка моделей)', () => {
    const lesson = validateVideoLesson(raw);
    const assets = new Set((lesson.assets ?? []).map((a) => a.id));
    const withProps = lesson.cues.filter((c) => (c.props?.length ?? 0) > 0);
    expect(withProps.length).toBeGreaterThanOrEqual(25);
    for (const cue of lesson.cues) {
      for (const p of cue.props ?? []) {
        expect(assets.has(p.assetId), `реплика ${cue.id}: реквизит ${p.assetId} не из assets[]`).toBe(true);
      }
      if (cue.effect) expect(['none', 'steam', 'embers', 'sparks', 'cold', 'heat']).toContain(cue.effect);
      if (cue.cameraPreset) expect(['orbit', 'wide', 'closeup', 'low', 'top']).toContain(cue.cameraPreset);
    }
    const effects = new Set(lesson.cues.map((c) => c.effect).filter(Boolean));
    expect(effects.has('steam')).toBe(true);
    expect(effects.has('embers')).toBe(true);
    const presets = new Set(lesson.cues.map((c) => c.cameraPreset).filter(Boolean));
    expect(presets.size).toBeGreaterThanOrEqual(4);
    expect(presets.has('wide')).toBe(true);
    expect(presets.has('closeup')).toBe(true);
  });

  it('живой фон и события-взаимодействия: среда меняется по ходу фильма, модели реагируют', () => {
    const lesson = validateVideoLesson(raw);
    const times = new Set(lesson.cues.map((c) => c.timeOfDay).filter(Boolean));
    expect(times.has('dawn')).toBe(true);
    expect(times.has('day')).toBe(true);
    expect(times.has('night')).toBe(true);
    const weathers = new Set(lesson.cues.map((c) => c.weather).filter(Boolean));
    expect(weathers.has('clear')).toBe(true);
    expect(weathers.size).toBeGreaterThanOrEqual(3);
    for (const cue of lesson.cues) {
      expect(cue.timeOfDay, `реплика ${cue.id} без времени суток`).toBeTruthy();
      expect(cue.weather, `реплика ${cue.id} без погоды`).toBeTruthy();
      expect((cue.actions?.length ?? 0), `реплика ${cue.id} без событий (модели статичны)`).toBeGreaterThanOrEqual(1);
      for (const a of cue.actions ?? []) {
        expect(a.at).toBeGreaterThanOrEqual(0);
        expect(a.at).toBeLessThanOrEqual(1);
        if (a.target && a.target !== 'all' && a.target !== 'hero') {
          const m = /^prop-(\d+)$/.exec(a.target);
          expect(m, `реплика ${cue.id}: неизвестная цель ${a.target}`).not.toBeNull();
          expect(Number(m![1])).toBeLessThan(cue.props?.length ?? 0);
        }
      }
    }
    const kinds = new Set(lesson.cues.flatMap((c) => (c.actions ?? []).map((a) => a.kind)));
    expect(kinds.size).toBeGreaterThanOrEqual(4);
    expect((lesson.cues.find((c) => c.id === 'c1')?.actions ?? []).length).toBeGreaterThan(0);
  });

  it('чередует роли учителя и ученика', () => {
    const lesson = validateVideoLesson(raw);
    const teachers = lesson.cues.filter((c) => c.speaker === 'teacher').length;
    const students = lesson.cues.filter((c) => c.speaker === 'student').length;
    expect(teachers).toBeGreaterThan(12);
    expect(students).toBeGreaterThan(12);
    expect(students + teachers).toBe(lesson.cues.length);
  });
});
