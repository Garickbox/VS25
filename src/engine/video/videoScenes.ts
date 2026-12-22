import type { Fx3dSceneId } from './videoSchema';

/**
 * Реестр 3D-сцен VS25 для промпта генератора и авторемонта сценария.
 * Встроенных сцен и вшитых моделей нет: единственная сцена — `glb`,
 * которая загружает внешнюю облачную (или локально закэшированную) .glb-модель
 * из lesson.assets[] по assetId.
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
      'Одна внешняя .glb-модель урока из lesson.assets[]. Для реплики обязательны scene:"glb" и assetId из assets[]. Модели только облачные (CDN/каталог) или из локального кэша ученика — в APK и в коде они не вшиты.',
    fxVariants: [],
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

/** Короткий гид по сценам для промпта ИИ-режиссёра. */
export function buildSceneGuidePrompt(): string {
  return VIDEO_SCENES.map((scene) => `- "${scene.id}" — ${scene.title}. ${scene.description}`).join('\n');
}
