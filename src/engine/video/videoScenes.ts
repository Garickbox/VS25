import type { Fx3dSceneId } from './videoSchema';

/**
 * Единый реестр 3D-сцен VS25 для промпта генератора и авторемонта сценария.
 * Не меняет формат vs25-video-v1 и Fx3dSceneId — только описывает уже существующие сцены
 * и реальные значения fxVariant, которые понимают соответствующие scene-файлы fx3d/.
 */
export interface VideoSceneMeta {
  id: Fx3dSceneId;
  title: string;
  offline: boolean;
  description: string;
  fxVariants: string[];
}

export const VIDEO_SCENES: VideoSceneMeta[] = [
  {
    id: 'glb',
    title: 'Внешняя GLB-модель',
    offline: false,
    description:
      'Одна внешняя .glb-модель урока из lesson.assets[]. Для реплики обязательны scene:"glb" и assetId из assets[]. Подходит, чтобы показать конкретный прибор, объект или героя.',
    fxVariants: [],
  },
  {
    id: 'sound',
    title: 'Акустическая студия (4 модели в одном кадре)',
    offline: true,
    description:
      'Готовая многомодельная сцена без assets: акустическая гитара с анимированными струнами, студийная колонка, альт-саксофон и осциллограф с живым CRT-экраном. Для тем о звуке, волнах, акустике, музыке, колебаниях, частоте.',
    fxVariants: [
      'wide',
      'pluck',
      'standing',
      'harmonic',
      'airwave',
      'speaker',
      'sax',
      'oscilloscope',
      'wavelength',
      'chord',
      'finale',
    ],
  },
  {
    id: 'ohm',
    title: 'Лаборатория Закона Ома',
    offline: true,
    description:
      'Процедурная 3D-лаборатория постоянного тока без assets: источник питания с табло, ключ, лампа накаливания, реостат, амперметр, вольтметр, провода с носителями заряда. Для тем об электричестве, токе, напряжении, сопротивлении, Законе Ома.',
    fxVariants: [
      'wide',
      'wire_section',
      'wire_thin',
      'wire_thick',
      'wire_long',
      'wire_material',
      'wire_compare',
      'switch_open',
      'switch_close',
      'power',
      'ohm_sweep',
      'rheostat',
      'high_r',
      'bulb_dim',
      'low_r',
      'bulb_bright',
      'bulb',
      'short_circuit',
      'ammeter',
      'voltmeter',
      'current_flow',
      'triangle',
      'board',
    ],
  },
  {
    id: 'rocket',
    title: 'Ракета и реактивный импульс',
    offline: true,
    description:
      'Процедурная сцена старта многоступенчатой ракеты с шейдерным пламенем и орбитальным выходом. Для тем об импульсе, реактивном движении, космосе.',
    fxVariants: ['separation'],
  },
  {
    id: 'collision',
    title: 'Столкновение тележек',
    offline: true,
    description:
      'Процедурная сцена упругого и неупругого удара тележек, закон сохранения импульса.',
    fxVariants: ['elastic', 'inelastic'],
  },
  {
    id: 'field',
    title: '3D-поле импульса F(t)',
    offline: true,
    description:
      'Процедурное 3D-поле импульса силы F(t) со сканером и вектором. Для тем о силе, давлении, графиках зависимости.',
    fxVariants: ['soft', 'sharp'],
  },
];

export const FX_VARIANTS_BY_SCENE: Record<Fx3dSceneId, string[]> = VIDEO_SCENES.reduce(
  (acc, scene) => {
    acc[scene.id] = scene.fxVariants;
    return acc;
  },
  {} as Record<Fx3dSceneId, string[]>,
);

export function isFx3dSceneId(value: unknown): value is Fx3dSceneId {
  return typeof value === 'string' && VIDEO_SCENES.some((s) => s.id === value);
}

/** Короткий гид по сценам и fxVariant для промпта ИИ-режиссёра. */
export function buildSceneGuidePrompt(): string {
  return VIDEO_SCENES.map((scene) => {
    const variants = scene.fxVariants.length
      ? ` fxVariant: ${scene.fxVariants.join(', ')}.`
      : '';
    return `- "${scene.id}" — ${scene.title}. ${scene.description}${variants}`;
  }).join('\n');
}
