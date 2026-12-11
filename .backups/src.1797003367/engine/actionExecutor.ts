import type { SceneAction } from './elements';

export interface StageAnnotation {
  id: string;
  text: string;
  x: number;
  y: number;
}

export interface StagePlaybackState {
  simParams: Record<string, string | number | boolean>;
  revealedFormulas: string[];
  drawnElements: string[];
  erasedElements: string[];
  elementAnimations: Record<string, 'fade' | 'pop' | 'draw'>;
  highlightTarget: string | null;
  spotlightTarget: string | null;
  laserPos: { x: number; y: number; label?: string } | null;
  annotations: StageAnnotation[];
}

export function createInitialStageState(
  initialParams: Record<string, string | number | boolean>
): StagePlaybackState {
  return {
    simParams: { ...initialParams },
    revealedFormulas: [],
    drawnElements: [],
    erasedElements: [],
    elementAnimations: {},
    highlightTarget: null,
    spotlightTarget: null,
    laserPos: null,
    annotations: [],
  };
}

/**
 * Pure OpenMAIC-compatible action reducer for deterministic scene state transitions.
 */
export function applySceneActions(
  prev: StagePlaybackState,
  actions: SceneAction[]
): StagePlaybackState {
  let next = prev;
  for (const action of actions) {
    if (action.type === 'setState') {
      next = { ...next, simParams: { ...next.simParams, ...action.patch } };
    } else if (action.type === 'revealFormula') {
      if (!next.revealedFormulas.includes(action.formulaId)) {
        next = { ...next, revealedFormulas: [...next.revealedFormulas, action.formulaId] };
      }
    } else if (action.type === 'drawElement') {
      next = {
        ...next,
        drawnElements: next.drawnElements.includes(action.elementId)
          ? next.drawnElements
          : [...next.drawnElements, action.elementId],
        erasedElements: next.erasedElements.filter((id) => id !== action.elementId),
        elementAnimations: { ...next.elementAnimations, [action.elementId]: action.animation },
      };
    } else if (action.type === 'eraseElement') {
      next = {
        ...next,
        erasedElements: next.erasedElements.includes(action.elementId)
          ? next.erasedElements
          : [...next.erasedElements, action.elementId],
      };
    } else if (action.type === 'clearStage') {
      next = {
        ...next,
        drawnElements: [],
        erasedElements: [],
        highlightTarget: null,
        spotlightTarget: null,
        laserPos: null,
        annotations: [],
      };
    } else if (action.type === 'highlight') {
      next = { ...next, highlightTarget: action.targetId };
    } else if (action.type === 'spotlight') {
      next = { ...next, spotlightTarget: action.targetId };
    } else if (action.type === 'laserPoint') {
      next = { ...next, laserPos: { x: action.x, y: action.y, label: action.label } };
    } else if (action.type === 'annotate') {
      const id = action.targetId ?? `ann-${next.annotations.length}`;
      next = {
        ...next,
        annotations: [
          ...next.annotations.filter((a) => a.id !== id),
          { id, text: action.text, x: action.x, y: action.y },
        ],
      };
    }
  }
  return next;
}
