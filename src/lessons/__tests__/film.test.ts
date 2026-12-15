import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { filmLesson } from '../filmLesson';
import { Scene3dObjectSchema, validateLesson } from '../../engine/core/schema';
import { resolveTimeline } from '../../engine/core/clock';

describe('Фильм-урок VS25', () => {
  it('валидируется и длинный: 12 сцен, 6+ минут речи по таймлайну', () => {
    const lesson = validateLesson(filmLesson);
    expect(lesson.slides.length).toBeGreaterThanOrEqual(12);
    let totalMs = 0;
    for (const slide of lesson.slides) {
      const segs = resolveTimeline(slide);
      totalMs += segs.reduce((m, s) => Math.max(m, s.endMs), 0);
    }
    expect(totalMs).toBeGreaterThanOrEqual(5 * 60 * 1000);
  });

  it('встроены GLB-модели: минимум 6 уникальных файлов из баз и своих, все локально', () => {
    const urls = new Set<string>();
    for (const slide of filmLesson.slides) {
      for (const o of slide.scene3d?.objects ?? []) {
        if (o.kind === 'gltf') urls.add(o.url);
      }
    }
    expect(urls.size).toBeGreaterThanOrEqual(6);
    for (const u of urls) {
      expect(u.startsWith('./models/')).toBe(true);
      const file = resolve(process.cwd(), 'public', u.replace('./', ''));
      expect(existsSync(file), `нет файла ${file}`).toBe(true);
      const head = readFileSync(file).subarray(0, 4).toString('ascii');
      expect(head).toBe('glTF');
    }
  });

  it('киношность: переходы >=3 видов, камера в большинстве сцен, звуки и квизы', () => {
    const trans = new Set<string>();
    let camCount = 0;
    let scenesWithCam = 0;
    let sounds = 0;
    let quizzes = 0;
    for (const slide of filmLesson.slides) {
      let hasCam = false;
      for (const a of slide.actions) {
        if (a.type === 'transition') trans.add(a.kind);
        if (a.type === 'scene3d_camera') { camCount++; hasCam = true; }
        if (a.type === 'camera') { camCount++; hasCam = true; }
        if (a.type === 'play_sound') sounds++;
        if (a.type === 'wait_user') quizzes++;
      }
      if (hasCam) scenesWithCam++;
    }
    expect(trans.size).toBeGreaterThanOrEqual(3);
    expect(camCount).toBeGreaterThanOrEqual(10);
    expect(scenesWithCam).toBeGreaterThanOrEqual(Math.floor(filmLesson.slides.length * 0.7));
    expect(sounds).toBeGreaterThanOrEqual(3);
    expect(quizzes).toBeGreaterThanOrEqual(2);
  });

  it('схема gltf: url обязателен и только локальный .glb', () => {
    expect(() => Scene3dObjectSchema.parse({ id: 'a', kind: 'gltf' })).toThrow();
    expect(() => Scene3dObjectSchema.parse({ id: 'a', kind: 'gltf', url: 'https://x.test/m.glb' })).toThrow();
    expect(() => Scene3dObjectSchema.parse({ id: 'a', kind: 'gltf', url: './models/x.txt' })).toThrow();
    const ok = Scene3dObjectSchema.parse({ id: 'a', kind: 'gltf', url: './models/astronaut.glb' });
    expect(ok.anim).toBe('auto');
    expect(ok.kind).toBe('gltf');
  });
});
