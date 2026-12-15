import { describe, it, expect, vi, beforeEach } from 'vitest';
import { loadTtsSettings, saveTtsSettings, DEFAULT_TTS_SETTINGS } from '../settings';

describe('TTS settings', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
    });
  });

  it('без сохранённых настроек возвращает дефолты', () => {
    expect(loadTtsSettings()).toEqual(DEFAULT_TTS_SETTINGS);
  });

  it('сохраняет и загружает голос/скорость/питч/тембр/deHiss', () => {
    saveTtsSettings({
      voiceId: 'ruslan',
      speed: 1.3,
      pitchSemitones: 2,
      timbre: -2,
      deHiss: false,
    });
    expect(loadTtsSettings()).toEqual({
      voiceId: 'ruslan',
      speed: 1.3,
      pitchSemitones: 2,
      timbre: -2,
      deHiss: false,
    });
  });

  it('зажимает значения в поддерживаемые нативом диапазоны', () => {
    saveTtsSettings({
      voiceId: 'irina',
      speed: 9,
      pitchSemitones: 99,
      timbre: -99,
      deHiss: true,
    });
    const loaded = loadTtsSettings();
    expect(loaded.speed).toBe(1.5);
    expect(loaded.pitchSemitones).toBe(4);
    expect(loaded.timbre).toBe(-5);

    saveTtsSettings({
      voiceId: 'irina',
      speed: 0.1,
      pitchSemitones: -99,
      timbre: 99,
      deHiss: true,
    });
    const loaded2 = loadTtsSettings();
    expect(loaded2.speed).toBe(0.8);
    expect(loaded2.pitchSemitones).toBe(-4);
    expect(loaded2.timbre).toBe(5);
  });
});
