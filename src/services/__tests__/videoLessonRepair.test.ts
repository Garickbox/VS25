import { describe, expect, it } from 'vitest';
import { extractJsonObject, sanitizeVideoDraft } from '../videoLessonRepair';
import { estimateSpeechMs } from '../../engine/video/videoSchema';

const params = { topic: 'Удельная теплоёмкость', subject: 'physics', grade: 8 };

function draft(cues: unknown[], extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: 'vs25-video-v1',
    id: 'test-film',
    title: 'Тестовый фильм',
    subject: 'physics',
    grade: 8,
    cues,
    ...extra,
  };
}

describe('extractJsonObject', () => {
  it('снимает markdown-обёртку, вырезает объект и чинит висячие запятые', () => {
    const raw = 'Вот сценарий:\n```json\n{"format":"vs25-video-v1","cues":[{"text":"Привет",},],}\n```\nГотово';
    const obj = extractJsonObject(raw) as { format: string; cues: unknown[] };
    expect(obj.format).toBe('vs25-video-v1');
    expect(obj.cues).toHaveLength(1);
  });

  it('бросает понятную ошибку на мусоре', () => {
    expect(() => extractJsonObject('извините, не могу')).toThrow(/не-JSON/);
  });
});

describe('sanitizeVideoDraft — glb-only: сырой ответ ИИ превращается в рабочий фильм', () => {
  it('чинит сцены "cartoon" → glb и подбирает модели по тексту реплики', () => {
    const raw = draft(
      [
        { id: 'm1', text: 'Сегодня говорим про термометр и температуру воды.', scene: 'cartoon' },
        { id: 'm2', text: 'А теперь посмотрим на чайник и нагревание воды.', scene: 'cartoon' },
      ],
      {
        assets: [
          { id: 'mint-glass-lab-thermometer', title: 'Лабораторный термометр', url: 'https://cdn.mint.gg/a.glb' },
          { id: 'mint-enamel-camping-kettle', title: 'Походный чайник', url: 'https://cdn.mint.gg/b.glb' },
          { id: 'bad-url', title: 'Плохая ссылка', url: 'javascript:alert(1)' },
        ],
      },
    );

    const { lesson, repairs } = sanitizeVideoDraft(raw, params);

    expect(lesson.cues).toHaveLength(2);
    expect(lesson.cues.every((c) => c.scene === 'glb')).toBe(true);
    expect(lesson.cues[0].assetId).toBe('mint-glass-lab-thermometer');
    expect(lesson.cues[1].assetId).toBe('mint-enamel-camping-kettle');
    // Плохой url отброшен, неиспользуемые модели вычищены.
    expect(lesson.assets?.map((a) => a.id)).toEqual(['mint-glass-lab-thermometer', 'mint-enamel-camping-kettle']);
    expect(lesson.assets?.every((a) => /^https:\/\//.test(a.url ?? ''))).toBe(true);
    expect(repairs.join('\n')).toMatch(/cartoon/);
  });

  it('без assets остаётся glb без модели (встроенных сцен больше нет)', () => {
    const { lesson, repairs } = sanitizeVideoDraft(
      draft([
        { text: 'Сила тока в цепи зависит от напряжения и сопротивления.', scene: 'ohm' },
        { text: 'Звук гитары и частота колебаний.', scene: 'sound' },
        { text: 'Ракета стартует с космодрома.', scene: 'rocket' },
      ]),
      params,
    );

    expect(lesson.cues.every((c) => c.scene === 'glb')).toBe(true);
    expect(lesson.cues.every((c) => c.assetId === undefined)).toBe(true);
    expect(lesson.assets).toBeUndefined();
    expect(repairs.join('\n')).toMatch(/ohm/);
    expect(repairs.join('\n')).toMatch(/sound/);
    expect(repairs.join('\n')).toMatch(/rocket/);
  });

  it('glb без assetId получает модель, а неизвестный assetId заменяется моделью из assets', () => {
    const { lesson, repairs } = sanitizeVideoDraft(
      draft(
        [
          { text: 'Покажем термометр на столе.', scene: 'glb' },
          { text: 'А теперь посмотрим на термометр ещё раз.', scene: 'glb', assetId: 'thermo-999' },
        ],
        {
          assets: [
            { id: 'thermo-1', title: 'Термометр лабораторный', url: 'https://example.com/thermo1.glb' },
            { id: 'thermo-2', title: 'Термометр уличный', url: 'https://example.com/thermo2.glb' },
          ],
        },
      ),
      params,
    );

    expect(lesson.cues.every((c) => c.scene === 'glb')).toBe(true);
    expect(lesson.cues[0].assetId).toBeTruthy();
    expect(lesson.cues[1].assetId).toBeTruthy();
    expect(lesson.assets?.some((a) => a.id === lesson.cues[0].assetId)).toBe(true);
    expect(lesson.assets?.some((a) => a.id === lesson.cues[1].assetId)).toBe(true);
    expect(repairs.join('\n')).toMatch(/thermo-999/);
  });

  it('glb без assets не ломает плеер: остаётся glb без assetId', () => {
    const { lesson, repairs } = sanitizeVideoDraft(
      draft([{ text: 'Нагревание воды и удельная теплоёмкость.', scene: 'glb', assetId: 'нет-такой' }]),
      params,
    );
    expect(lesson.cues[0].scene).toBe('glb');
    expect(lesson.cues[0].assetId).toBeUndefined();
    expect(repairs.length).toBeGreaterThan(0);
  });

  it('пересчитывает тайминги по estimateSpeechMs и выравнивает главы по репликам', () => {
    const text0 = 'Первая реплика учителя про удельную теплоёмкость и количество теплоты.';
    const text1 = 'Вторая реплика ученика с вопросом про нагревание воды и масла.';
    const text2 = 'Третья реплика учителя с разбором задачи и ответом.';
    const { lesson } = sanitizeVideoDraft(
      draft(
        [
          { id: 'c1', text: text0, scene: 'glb', assetId: 'm1' },
          { id: 'c2', text: text1, scene: 'glb', assetId: 'm1' },
          { id: 'c3', text: text2, scene: 'glb', assetId: 'm1' },
        ],
        {
          assets: [{ id: 'm1', title: 'Термометр', url: 'https://example.com/t.glb' }],
          chapters: [
            { id: 'ch1', title: 'Начало', startMs: 500, scene: 'cartoon' },
            { id: 'ch2', title: 'Модель', startMs: 4200, scene: 'ohm' },
          ],
        },
      ),
      params,
    );

    const expected0 = estimateSpeechMs(text0);
    const expected1 = estimateSpeechMs(text1);
    expect(lesson.cues[0].startMs).toBe(0);
    expect(lesson.cues[0].endMs).toBe(expected0);
    expect(lesson.cues[1].startMs).toBe(expected0);
    expect(lesson.cues[1].endMs).toBe(expected0 + expected1);
    expect(lesson.durationMs).toBe(expected0 + expected1 + estimateSpeechMs(text2));

    expect(lesson.chapters[0].startMs).toBe(0);
    expect(lesson.chapters[0].scene).toBe('glb');
    expect(lesson.chapters[1].startMs).toBe(expected0);
    expect(lesson.chapters[1].scene).toBe('glb');
    expect(lesson.chapters.every((c, i, arr) => i === 0 || c.startMs > arr[i - 1].startMs)).toBe(true);
  });

  it('если ИИ не прислал главы — создаёт одну главу glb', () => {
    const { lesson } = sanitizeVideoDraft(
      draft([
        { text: 'Теплопроводность и конвекция в быту.', scene: 'glb', assetId: 'm1' },
        { text: 'Излучение и примеры теплообмена.', scene: 'glb', assetId: 'm1' },
      ], { assets: [{ id: 'm1', title: 'Термометр', url: 'https://example.com/t.glb' }] }),
      params,
    );
    expect(lesson.chapters).toHaveLength(1);
    expect(lesson.chapters[0].startMs).toBe(0);
    expect(lesson.chapters[0].scene).toBe('glb');
  });

  it('чинит интерактив: quiz, boardProblem, notebook, telemetry; лишние поля сцен убирает', () => {
    const { lesson, repairs } = sanitizeVideoDraft(
      draft([
        {
          id: 'c1',
          text: 'Проверим понимание удельной теплоёмкости.',
          scene: 'glb',
          assetId: 'm1',
          quiz: { id: 'q1', question: 'В чём измеряется c?', options: ['Дж/(кг·°С)', 'Дж/кг'], correctIndex: 7, explanation: 'Единица c — Дж/(кг·°С).' },
          boardProblem: { id: 'bp1', title: 'Задача', condition: 'm=2 кг, Δt=10 °C', steps: [{ label: 'Дано', text: 'm=2, Δt=10' }] },
          notebook: { heading: 'Удельная теплоёмкость', body: 'Q = c m Δt' },
          telemetry: [
            { label: 'c', value: '4200', unit: 'Дж/(кг·°С)' },
            { label: 'm', value: '2', unit: 'кг' },
            { label: '', value: '1' },
            { label: 'Δt', value: '10', unit: '°C' },
            { label: 'Q', value: '84', unit: 'кДж' },
            { label: 'Q2', value: '100', unit: 'Дж' },
          ],
          ohmTriangle: { mode: 'findX' },
          pauseForLab: true,
          fxVariant: 'nonsense',
          fxFrom: 0,
          fxTo: 2,
        },
      ], { assets: [{ id: 'm1', title: 'Термометр', url: 'https://example.com/t.glb' }] }),
      params,
    );

    const cue = lesson.cues[0];
    expect(cue.scene).toBe('glb');
    expect(cue.quiz?.correctIndex).toBe(1);
    expect(cue.boardProblem).toBeUndefined();
    expect(cue.notebook?.heading).toBe('Удельная теплоёмкость');
    expect(cue.pauseForNote).toBe(true);
    expect(cue.telemetry?.length).toBe(4);
    expect(cue.fxTo).toBe(1);
    expect(Object.keys(cue)).not.toContain('ohmTriangle');
    expect(Object.keys(cue)).not.toContain('pauseForLab');
    expect(Object.keys(cue)).not.toContain('fxVariant');
    expect(repairs.length).toBeGreaterThan(0);
  });

  it('чинит постановку сцены: props, effect, cameraPreset', () => {
    const { lesson, repairs } = sanitizeVideoDraft(
      draft([
        {
          id: 'c1',
          text: 'Костёр и котёл: покажем нагрев воды.',
          scene: 'glb',
          assetId: 'm-fire',
          props: [
            { assetId: 'm-pot', position: [1.8, 0, 0.3], scale: 0.9, spin: 0.3 },
            { assetId: 'нет-такой', position: [0, 0, 0] },
          ],
          effect: 'steam',
          cameraPreset: 'wide',
        },
        {
          id: 'c2',
          text: 'Неверные эффект и план камеры должны быть отброшены.',
          scene: 'glb',
          assetId: 'm-pot',
          effect: 'lava',
          cameraPreset: 'fisheye',
        },
      ], {
        assets: [
          { id: 'm-fire', title: 'Костёр', url: 'https://example.com/fire.glb' },
          { id: 'm-pot', title: 'Котёл', url: 'https://example.com/pot.glb' },
        ],
      }),
      params,
    );
    expect(lesson.cues[0].props).toHaveLength(1);
    expect(lesson.cues[0].props?.[0].assetId).toBe('m-pot');
    expect(lesson.cues[0].props?.[0].position).toEqual([1.8, 0, 0.3]);
    expect(lesson.cues[0].effect).toBe('steam');
    expect(lesson.cues[0].cameraPreset).toBe('wide');
    expect(lesson.cues[1].effect).toBeUndefined();
    expect(lesson.cues[1].cameraPreset).toBeUndefined();
    expect(repairs.join('\n')).toMatch(/нет-такой/);
    expect(repairs.join('\n')).toMatch(/lava/);
    expect(repairs.join('\n')).toMatch(/fisheye/);
  });

  it('чинит среду и события: timeOfDay, weather, actions', () => {
    const { lesson, repairs } = sanitizeVideoDraft(
      draft([
        {
          id: 'c1',
          text: 'Костёр и котёл: события сцены.',
          scene: 'glb',
          assetId: 'm-fire',
          props: [{ assetId: 'm-pot', position: [1.8, 0, 0.3] }],
          timeOfDay: 'sunset',
          weather: 'snow',
          actions: [
            { at: 0.3, target: 'prop-0', kind: 'pulse', amplitude: 0.08, duration: 0.4 },
            { at: 2, target: 'hero', kind: 'glow', amplitude: 0.5 },
            { at: 0.5, target: 'hero', kind: 'teleport', to: [0, 1, 0] },
          ],
        },
        {
          id: 'c2',
          text: 'Недопустимая среда должна быть отброшена.',
          scene: 'glb',
          assetId: 'm-fire',
          timeOfDay: 'mars',
          weather: 'lava',
          actions: [{ at: 0.2, kind: 'move', to: [0, 0.5, 0], duration: 0.4 }],
        },
      ], {
        assets: [
          { id: 'm-fire', title: 'Костёр', url: 'https://example.com/fire.glb' },
          { id: 'm-pot', title: 'Котёл', url: 'https://example.com/pot.glb' },
        ],
      }),
      params,
    );
    expect(lesson.cues[0].timeOfDay).toBe('sunset');
    expect(lesson.cues[0].weather).toBe('snow');
    expect(lesson.cues[0].actions).toHaveLength(1);
    expect(lesson.cues[0].actions?.[0]).toMatchObject({ kind: 'pulse', target: 'prop-0', at: 0.3 });
    expect(lesson.cues[1].timeOfDay).toBeUndefined();
    expect(lesson.cues[1].weather).toBeUndefined();
    expect(lesson.cues[1].actions?.[0]).toMatchObject({ kind: 'move', at: 0.2, to: [0, 0.5, 0] });
    expect(repairs.join('\n')).toMatch(/teleport/);
    expect(repairs.join('\n')).toMatch(/mars/);
    expect(repairs.join('\n')).toMatch(/lava/);
  });

  it('падает с понятной ошибкой, если ИИ не прислал ни одной реплики', () => {
    expect(() => sanitizeVideoDraft(draft([], {}), params)).toThrow(/ни одной реплики/);
  });
});
