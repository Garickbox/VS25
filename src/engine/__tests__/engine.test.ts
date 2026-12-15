import { describe, it, expect, vi, afterEach } from 'vitest';
import { resolveTimeline, TimelineClock, type SpeechGateOutcome } from '../core/clock';
import { validateLesson, ACTION_TYPES, type Slide } from '../core/schema';

describe('VS25 OpenMAIC engine', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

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

  it('TimelineClock не обрывает речь и ждёт завершения waitForSpeech перед следующим действием', async () => {
    let now = 0;
    const rafQueue: Array<() => void> = [];
    vi.stubGlobal('performance', { now: () => now });
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});

    let resolveFirst!: (v: SpeechGateOutcome) => void;
    let resolveSecond!: (v: SpeechGateOutcome) => void;
    const firedTypes: string[] = [];
    const statuses: string[] = [];

    const slide: Slide = {
      id: 'sync',
      title: 'sync',
      background: 'none',
      content: { width: 400, height: 300, elements: [] },
      actions: [
        { type: 'speech', text: 'Первая длинная фраза', blocking: true },
        { type: 'speech', text: 'Вторая фраза', blocking: true },
      ],
    };

    const clock = new TimelineClock(
      (snap) => statuses.push(snap.status),
      (seg) => {
        firedTypes.push(seg.action.type + ':' + (seg.action.type === 'speech' ? seg.action.text : ''));
        if (firedTypes.length === 1) {
          return {
            waitForSpeech: new Promise<SpeechGateOutcome>((r) => {
              resolveFirst = r;
            }),
          };
        }
        return {
          waitForSpeech: new Promise<SpeechGateOutcome>((r) => {
            resolveSecond = r;
          }),
        };
      },
    );

    clock.load(slide);
    clock.play();

    // Frame 1 at t=0: fires first speech
    rafQueue.shift()?.();
    expect(firedTypes).toHaveLength(1);

    // Jump way past estimated duration (10s) while first TTS has NOT finished yet
    now = 10000;
    rafQueue.shift()?.();
    expect(firedTypes).toHaveLength(1); // MUST NOT interrupt first speech!
    expect(statuses[statuses.length - 1]).toBe('playing');

    // First TTS resolves; wait 220ms breath timer
    resolveFirst({ status: 'ok' });
    await new Promise((r) => setTimeout(r, 260));

    // Next frame fires second speech
    now = 10260;
    rafQueue.shift()?.();
    expect(firedTypes).toHaveLength(2);

    // Second TTS still running even past totalMs
    now = 25000;
    rafQueue.shift()?.();
    expect(statuses[statuses.length - 1]).toBe('playing');

    // Complete second TTS + breath pause
    resolveSecond({ status: 'ok' });
    await new Promise((r) => setTimeout(r, 260));
    now = 25300;
    rafQueue.shift()?.();
    expect(statuses[statuses.length - 1]).toBe('ended');
    clock.destroy();
  });

  it('валидирует 30-минутный убер-урок со всеми видео-, 2D- и 3D-экшенами', async () => {
    const mod = await import('../../lessons/uberLesson');
    const lesson = validateLesson(mod.uberLesson);
    expect(lesson.slides.length).toBeGreaterThanOrEqual(26);

    const speeches = lesson.slides.flatMap((s) => s.actions.filter((a) => a.type === 'speech'));
    const words = speeches.reduce((acc, a) => acc + (a.type === 'speech' ? a.text.split(/\s+/).filter(Boolean).length : 0), 0);
    expect(speeches.length).toBeGreaterThanOrEqual(100);
    expect(words).toBeGreaterThanOrEqual(2400);

    expect(lesson.slides.some((s) => s.background === 'webgl')).toBe(true);
    expect(lesson.slides.some((s) => s.background === 'sky')).toBe(true);
    expect(lesson.slides.some((s) => s.actions.some((a) => a.type === 'camera'))).toBe(true);
    expect(lesson.slides.some((s) => s.actions.some((a) => a.type === 'filter'))).toBe(true);
    expect(lesson.slides.some((s) => s.actions.some((a) => a.type === 'transition'))).toBe(true);
    expect(lesson.slides.some((s) => s.actions.some((a) => a.type === 'scene3d_camera'))).toBe(true);
    expect(lesson.slides.some((s) => s.actions.some((a) => a.type === 'wait_user'))).toBe(true);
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

  it('pause во время breath-паузы после завершения речи не повторяет уже сказанную реплику на resume', async () => {
    let now = 0;
    const rafQueue: Array<() => void> = [];
    vi.stubGlobal('performance', { now: () => now });
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});

    let resolveFirst!: (v: SpeechGateOutcome) => void;
    let replayCalls = 0;
    const firedTypes: string[] = [];

    const slide: Slide = {
      id: 'breath-pause',
      title: 'breath',
      background: 'none',
      content: { width: 400, height: 300, elements: [] },
      actions: [
        { type: 'speech', text: 'Первая реплика', blocking: true },
        { type: 'speech', text: 'Вторая реплика', blocking: true },
      ],
    };

    const clock = new TimelineClock(
      () => {},
      (seg) => {
        firedTypes.push(seg.action.type + ':' + (seg.action.type === 'speech' ? seg.action.text : ''));
        if (firedTypes.length === 1) {
          return {
            waitForSpeech: new Promise<SpeechGateOutcome>((r) => {
              resolveFirst = r;
            }),
            replaySpeech: () => {
              replayCalls++;
              return Promise.resolve({ status: 'ok' });
            },
          };
        }
        return { waitForSpeech: Promise.resolve({ status: 'ok' }) };
      },
    );

    clock.load(slide);
    clock.play();
    rafQueue.shift()?.();

    resolveFirst({ status: 'ok' });
    await Promise.resolve();
    await Promise.resolve();

    clock.pause();
    clock.resume();
    expect(replayCalls).toBe(0);

    now = 3000;
    rafQueue.shift()?.();
    expect(firedTypes).toHaveLength(2);
    clock.destroy();
  });

  it('onSpeechStart синхронизирует реальную длительность озвучки и не замораживает таймер во время речи', async () => {
    let now = 0;
    const rafQueue: Array<() => void> = [];
    vi.stubGlobal('performance', { now: () => now });
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});

    let triggerStart!: (durMs: number) => void;
    let resolveSpeech!: (v: SpeechGateOutcome) => void;
    const snaps: Array<{ elapsedMs: number; totalMs: number }> = [];
    const fired: string[] = [];

    const slide: Slide = {
      id: 'live-dur',
      title: 'live',
      background: 'none',
      content: { width: 400, height: 300, elements: [] },
      actions: [
        { type: 'speech', text: 'Короткая оценка, долгий звук', blocking: true },
        { type: 'wb_text', x: 100, y: 100, text: 'После речи', size: 14, color: '#fff', blocking: true },
      ],
    };

    const clock = new TimelineClock(
      (snap) => snaps.push({ elapsedMs: snap.elapsedMs, totalMs: snap.totalMs }),
      (seg) => {
        fired.push(seg.action.type);
        if (seg.action.type === 'speech') {
          return {
            waitForSpeech: new Promise<SpeechGateOutcome>((r) => { resolveSpeech = r; }),
            onSpeechStart: (cb) => { triggerStart = cb; },
          };
        }
        return undefined;
      },
    );

    clock.load(slide);
    clock.play();
    rafQueue.shift()?.();
    expect(fired).toEqual(['speech']);

    now = 200;
    triggerStart(9000);

    now = 6000;
    rafQueue.shift()?.();
    expect(snaps[snaps.length - 1].elapsedMs).toBe(6000);
    expect(fired).toEqual(['speech']);

    resolveSpeech({ status: 'ok' });
    await new Promise((r) => setTimeout(r, 180));
    now = 9400;
    rafQueue.shift()?.();
    expect(fired).toEqual(['speech', 'wb_text']);
    clock.destroy();
  });

  it('пауза во время активной речи не перезапускает реплику на resume', async () => {
    let now = 0;
    const rafQueue: Array<() => void> = [];
    vi.stubGlobal('performance', { now: () => now });
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});

    let resolveFirst!: (v: SpeechGateOutcome) => void;
    let replayCalls = 0;
    const firedTypes: string[] = [];

    const slide: Slide = {
      id: 'mid-speech-pause',
      title: 'pause',
      background: 'none',
      content: { width: 400, height: 300, elements: [] },
      actions: [
        { type: 'speech', text: 'Первая реплика', blocking: true },
        { type: 'speech', text: 'Вторая реплика', blocking: true },
      ],
    };

    const clock = new TimelineClock(
      () => {},
      (seg) => {
        firedTypes.push(seg.action.type + ':' + (seg.action.type === 'speech' ? seg.action.text : ''));
        if (firedTypes.length === 1) {
          return {
            waitForSpeech: new Promise<SpeechGateOutcome>((r) => {
              resolveFirst = r;
            }),
            replaySpeech: () => {
              replayCalls++;
              return Promise.resolve({ status: 'ok' });
            },
          };
        }
        return { waitForSpeech: Promise.resolve({ status: 'ok' }) };
      },
    );

    clock.load(slide);
    clock.play();
    rafQueue.shift()?.();
    expect(firedTypes).toHaveLength(1);

    // Pausing mid-phrase must suspend the gate, not cancel it:
    // resume continues the SAME playback instead of replaying from zero.
    now = 500;
    clock.pause();
    clock.resume();
    expect(replayCalls).toBe(0);

    now = 3000;
    rafQueue.shift()?.();
    expect(firedTypes).toHaveLength(1);

    resolveFirst({ status: 'ok' });
    await new Promise((r) => setTimeout(r, 200));
    now = 3400;
    rafQueue.shift()?.();
    expect(firedTypes).toHaveLength(2);
    expect(replayCalls).toBe(0);
    clock.destroy();
  });

  it('seekTo помечает сегменты до точки перемотки как пройденные и возвращает их для replay', () => {
    let now = 0;
    const rafQueue: Array<() => void> = [];
    vi.stubGlobal('performance', { now: () => now });
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});

    const fired: string[] = [];
    const slide: Slide = {
      id: 'seek',
      title: 'seek',
      background: 'none',
      content: { width: 400, height: 300, elements: [] },
      actions: [
        { type: 'wb_text', x: 100, y: 100, text: 'Начало', size: 14, color: '#fff', blocking: true },
        { type: 'speech', text: 'Фраза после перемотки', blocking: true },
        { type: 'laser', x: 50, y: 50, blocking: false },
      ],
    };

    const clock = new TimelineClock(
      () => {},
      (seg) => {
        fired.push(seg.action.type);
        if (seg.action.type === 'speech') {
          return { waitForSpeech: new Promise<SpeechGateOutcome>(() => {}) };
        }
        return undefined;
      },
    );

    clock.load(slide);
    // Seek lands inside the speech segment (starts at 480ms): both it and the
    // preceding wb_text count as passed — the caller replays them silently.
    const passed = clock.seekTo(1000);
    expect(passed.map((s) => s.action.type)).toEqual(['wb_text', 'speech']);
    expect(clock.getElapsed()).toBe(1000);

    clock.play();
    now = 1000;
    rafQueue.shift()?.();
    expect(fired).toEqual([]);

    // Past the speech segment end (480 + ~2394ms estimate): laser fires.
    now = 1900;
    rafQueue.shift()?.();
    expect(fired).toEqual(['laser']);
    clock.destroy();
  });

  it('cue-маркеры речи срабатывают по прогрессу фразы, а не по концу реплики', () => {
    let now = 0;
    const rafQueue: Array<() => void> = [];
    vi.stubGlobal('performance', { now: () => now });
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      rafQueue.push(cb);
      return rafQueue.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});

    let progressCb: ((f: number) => void) | undefined;
    const fired: string[] = [];
    const slide: Slide = {
      id: 'cue-slide',
      title: 'cue',
      background: 'none',
      content: { width: 400, height: 300, elements: [] },
      actions: [
        {
          type: 'speech',
          text: 'Сначала посмотрим на вектор.',
          blocking: true,
          cues: [{ at: 0.5, actionId: 'laser1' }],
        },
        { type: 'laser', id: 'laser1', x: 120, y: 90, blocking: false },
      ],
    };

    const clock = new TimelineClock(
      () => {},
      (seg) => {
        fired.push(seg.action.type);
        if (seg.action.type === 'speech') {
          return {
            waitForSpeech: new Promise<SpeechGateOutcome>(() => {}),
            onSpeechProgress: (cb) => {
              progressCb = cb;
            },
          };
        }
        return undefined;
      },
    );

    clock.load(slide);
    clock.play();
    rafQueue.shift()?.();
    expect(fired).toEqual(['speech']);
    expect(progressCb).toBeDefined();

    progressCb!(0.4);
    expect(fired).toEqual(['speech']);

    progressCb!(0.62);
    expect(fired).toEqual(['speech', 'laser']);

    // A late progress tick must not fire the cue twice.
    progressCb!(0.9);
    expect(fired).toEqual(['speech', 'laser']);
    clock.destroy();
  });

  it('схема принимает wb_formula с KaTeX и cue-маркеры речи', () => {
    const lesson = validateLesson({
      schemaVersion: 1,
      id: 'formula-lesson',
      title: 'Формулы',
      subject: 'physics',
      grade: 9,
      slides: [
        {
          id: 's1',
          title: 'Формула',
          background: 'none',
          content: { width: 400, height: 300, elements: [] },
          actions: [
            { type: 'wb_formula', tex: 'E=\\frac{1}{2}mv^2', x: 200, y: 80, size: 24, blocking: true },
            { type: 'speech', text: 'Энергия равна половине произведения массы на квадрат скорости.', cues: [{ at: 0.6, actionId: 'hl1' }] },
            { type: 'highlight', id: 'hl1', targetId: 'formula', color: '#22d3ee' },
          ],
        },
      ],
    });
    expect(lesson.slides[0].actions[0].type).toBe('wb_formula');
    const speech = lesson.slides[0].actions[1];
    expect(speech.type).toBe('speech');
    if (speech.type === 'speech') expect(speech.cues?.[0].actionId).toBe('hl1');
    expect(ACTION_TYPES).toContain('wb_formula');
  });
});
