import { describe, expect, it } from 'vitest';
import { extractJsonObject, sanitizeVideoDraft } from '../videoLessonRepair';
import { estimateSpeechMs } from '../../engine/video/videoSchema';

const params = { topic: 'Закон Ома', subject: 'physics', grade: 8 };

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

describe('sanitizeVideoDraft — превращает сырой ответ ИИ в рабочий интерактивный фильм', () => {
  it('чинит сцены "cartoon" из astro-max и подбирает модели по тексту реплики', () => {
    const raw = draft(
      [
        { id: 'm1', text: 'Сегодня говорим про батарейку и электрическую цепь.', scene: 'cartoon' },
        { id: 'm2', text: 'А теперь посмотрим на осциллограф и звуковые волны.', scene: 'cartoon' },
      ],
      {
        assets: [
          { id: 'mint-aa-battery', title: 'Батарейка AA', url: 'https://cdn.mint.gg/battery.glb' },
          { id: 'pf-oscilloscope', title: 'Осциллограф', url: 'https://polyfork.dev/cdn/oscilloscope.glb' },
          { id: 'bad-url', title: 'Плохая ссылка', url: 'javascript:alert(1)' },
        ],
      },
    );

    const { lesson, repairs } = sanitizeVideoDraft(raw, params);

    expect(lesson.cues).toHaveLength(2);
    expect(lesson.cues[0].scene).toBe('glb');
    expect(lesson.cues[0].assetId).toBe('mint-aa-battery');
    expect(lesson.cues[1].scene).toBe('glb');
    expect(lesson.cues[1].assetId).toBe('pf-oscilloscope');
    // Плохой url отброшен, неиспользуемые модели вычищены.
    expect(lesson.assets?.map((a) => a.id)).toEqual(['mint-aa-battery', 'pf-oscilloscope']);
    expect(lesson.assets?.every((a) => /^https:\/\//.test(a.url ?? ''))).toBe(true);
    expect(repairs.join('\n')).toMatch(/cartoon/);
  });

  it('без assets и с недопустимой сценой выбирает офлайн-сцену по теме', () => {
    const { lesson } = sanitizeVideoDraft(
      draft([
        { text: 'Сила тока в цепи зависит от напряжения и сопротивления.', scene: 'cartoon' },
        { text: 'Послушаем, как звучит гитара и меняется частота колебаний.', scene: 'unknown' },
      ]),
      params,
    );

    expect(lesson.cues[0].scene).toBe('ohm');
    expect(lesson.cues[1].scene).toBe('sound');
    expect(lesson.assets).toBeUndefined();
  });

  it('glb без assetId получает модель, а неизвестный assetId снимается', () => {
    const { lesson, repairs } = sanitizeVideoDraft(
      draft(
        [
          { text: 'Покажем ракету на старте.', scene: 'glb' },
          { text: 'А теперь посмотрим на ракету ещё раз.', scene: 'glb', assetId: 'rocket-999' },
        ],
        {
          assets: [
            { id: 'rocket-1', title: 'Ракета', url: 'https://example.com/rocket.glb' },
            { id: 'rocket-2', title: 'Ракета тяжёлая', url: 'https://example.com/rocket2.glb' },
          ],
        },
      ),
      params,
    );

    expect(lesson.cues[0].scene).toBe('glb');
    expect(lesson.cues[0].assetId).toBeTruthy();
    expect(lesson.assets?.some((a) => a.id === lesson.cues[0].assetId)).toBe(true);
    // Вторая реплика: неизвестный assetId снят, затем подставлена подходящая модель из assets.
    expect(lesson.cues[1].scene).toBe('glb');
    expect(lesson.cues[1].assetId).toBeTruthy();
    expect(repairs.join('\n')).toMatch(/rocket-999/);
  });

  it('glb без assets откатывается в офлайн-сцену, а не ломает плеер', () => {
    const { lesson, repairs } = sanitizeVideoDraft(
      draft([{ text: 'Сила тока и напряжение в цепи.', scene: 'glb', assetId: 'нет-такой' }]),
      params,
    );
    expect(lesson.cues[0].scene).toBe('ohm');
    expect(lesson.cues[0].assetId).toBeUndefined();
    expect(repairs.length).toBeGreaterThan(0);
  });

  it('пересчитывает тайминги по estimateSpeechMs и выравнивает главы по репликам', () => {
    const text0 = 'Первая реплика учителя о законе Ома и электрической цепи.';
    const text1 = 'Вторая реплика ученика с вопросом про силу тока и напряжение.';
    const text2 = 'Третья реплика учителя с разбором задачи и ответом.';
    const { lesson } = sanitizeVideoDraft(
      draft(
        [
          { id: 'c1', text: text0, scene: 'ohm' },
          { id: 'c2', text: text1, scene: 'glb' },
          { id: 'c3', text: text2, scene: 'ohm' },
        ],
        {
          assets: [{ id: 'm1', title: 'Батарейка', url: 'https://example.com/b.glb' }],
          chapters: [
            { id: 'ch1', title: 'Начало', startMs: 500, scene: 'cartoon' },
            { id: 'ch2', title: 'Модель', startMs: 4200, scene: 'badscene' },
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
    expect(lesson.cues[1].scene).toBe('glb');
    expect(lesson.durationMs).toBe(expected0 + expected1 + estimateSpeechMs(text2));

    expect(lesson.chapters[0].startMs).toBe(0);
    expect(lesson.chapters[0].scene).toBe('ohm');
    expect(lesson.chapters[1].startMs).toBe(expected0);
    expect(lesson.chapters[1].scene).toBe('glb');
    expect(lesson.chapters.every((c, i, arr) => i === 0 || c.startMs > arr[i - 1].startMs)).toBe(true);
  });

  it('восстанавливает главы по сменам сцен, если ИИ их не прислал', () => {
    const { lesson } = sanitizeVideoDraft(
      draft([
        { text: 'Сила тока в цепи и закон Ома.', scene: 'ohm' },
        { text: 'Звук гитары и частота колебаний.', scene: 'sound' },
        { text: 'Снова разберём электрическую цепь и сопротивление.', scene: 'ohm' },
      ]),
      params,
    );
    expect(lesson.chapters.map((c) => c.scene)).toEqual(['ohm', 'sound', 'ohm']);
    expect(lesson.chapters[0].startMs).toBe(0);
    expect(lesson.chapters.every((c, i, arr) => i === 0 || c.startMs > arr[i - 1].startMs)).toBe(true);
  });

  it('чинит интерактив: quiz, boardProblem, notebook, telemetry, ohmTriangle, pauseForLab', () => {
    const { lesson, repairs } = sanitizeVideoDraft(
      draft([
        {
          id: 'c1',
          text: 'Проверим понимание закона Ома.',
          scene: 'ohm',
          quiz: { id: 'q1', question: 'Чему равен ток?', options: ['2 А', '5 А'], correctIndex: 7, explanation: 'I = U / R' },
          boardProblem: { id: 'bp1', title: 'Задача', condition: 'U=12 В, R=6 Ом', steps: [{ label: 'Дано', text: 'U=12, R=6' }] },
          notebook: { heading: 'Закон Ома', body: 'I = U / R' },
          telemetry: [
            { label: 'I', value: '2', unit: 'А' },
            { label: 'U', value: '12', unit: 'В' },
            { label: '', value: '1' },
            { label: 'R', value: '6', unit: 'Ом' },
            { label: 'P', value: '24', unit: 'Вт' },
            { label: 'Q', value: '10', unit: 'Дж' },
          ],
          ohmTriangle: { mode: 'findX' },
          pauseForLab: true,
          fxVariant: 'nonsense',
        },
      ]),
      params,
    );

    const cue = lesson.cues[0];
    expect(cue.quiz?.correctIndex).toBe(1);
    expect(cue.boardProblem).toBeUndefined();
    expect(cue.notebook?.heading).toBe('Закон Ома');
    expect(cue.pauseForNote).toBe(true);
    expect(cue.telemetry?.length).toBe(4);
    expect(cue.ohmTriangle?.mode).toBe('overview');
    expect(cue.pauseForLab).toBe(true);
    expect(cue.labId).toBe('ohm-wire');
    expect(cue.fxVariant).toBeUndefined();
    expect(repairs.length).toBeGreaterThan(0);
  });

  it('падает с понятной ошибкой, если ИИ не прислал ни одной реплики', () => {
    expect(() => sanitizeVideoDraft(draft([], {}), params)).toThrow(/ни одной реплики/);
  });
});
