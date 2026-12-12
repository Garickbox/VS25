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

  it('валидирует 30-минутный showcase.json со всеми видео-, 2D- и 3D-экшенами', async () => {
    const mod = await import('../../lessons/showcase.json');
    const lesson = validateLesson(mod.default);
    expect(lesson.slides.length).toBeGreaterThanOrEqual(14);

    const speeches = lesson.slides.flatMap((s) => s.actions.filter((a) => a.type === 'speech'));
    const words = speeches.reduce((acc, a) => acc + (a.type === 'speech' ? a.text.split(/\s+/).filter(Boolean).length : 0), 0);
    expect(speeches.length).toBeGreaterThanOrEqual(95);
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
});
