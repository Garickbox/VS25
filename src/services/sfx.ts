/**
 * Минимальный процедурный звук (Web Audio, без файлов и библиотек):
 * мел по доске и карандаш по бумаге. Все вызовы безопасны: при недоступном AudioContext просто молчат.
 */
let audio: AudioContext | null = null;

function ctx(): AudioContext | null {
  try {
    if (!audio) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      audio = new Ctor();
    }
    if (audio.state === 'suspended') void audio.resume().catch(() => undefined);
    return audio;
  } catch {
    return null;
  }
}

function playScratch(freq: number, q: number, duration: number, volume: number): void {
  const c = ctx();
  if (!c) return;
  try {
    const sr = c.sampleRate;
    const len = Math.max(1, Math.floor(sr * duration));
    const buf = c.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      // «сухой» шум с лёгким сглаживанием — похоже на трение
      const white = Math.random() * 2 - 1;
      last = last * 0.35 + white * 0.65;
      data[i] = last * (1 - i / len) * (0.75 + 0.25 * Math.sin(i * 0.05));
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(volume, c.currentTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start();
    src.stop(c.currentTime + duration + 0.02);
  } catch { /* звук не критичен */ }
}

/** Мел скрипит по доске — для задачи у доски. */
export function playChalk(): void {
  playScratch(2300, 1.4, 0.24, 0.05);
  window.setTimeout(() => playScratch(2900, 1.7, 0.16, 0.035), 90);
}

/** Карандаш шуршит по бумаге — для паузы «запиши в тетрадь». */
export function playPencil(): void {
  playScratch(1150, 0.9, 0.2, 0.032);
  window.setTimeout(() => playScratch(1500, 1.1, 0.14, 0.025), 100);
}
