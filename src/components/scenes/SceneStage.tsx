import type { SceneCanvas } from '../../engine/schema';
import { CompoundInterestScene } from './CompoundInterestScene';
import { LogicGatesScene } from './LogicGatesScene';
import { NuclearFissionScene } from './NuclearFissionScene';
import { ProbabilityTreeScene } from './ProbabilityTreeScene';
import { UniversalStage } from './UniversalStage';

interface SceneStageProps {
  scene: SceneCanvas;
  params: Record<string, string | number | boolean>;
  onParamChange: (key: string, value: string | number | boolean) => void;
  revealedFormulaIds: string[];
  drawnElementIds: string[];
  erasedElementIds: string[];
  elementAnimations: Record<string, 'fade' | 'pop' | 'draw'>;
  highlightTarget: string | null;
  spotlightTarget: string | null;
  laserPos: { x: number; y: number; label?: string } | null;
  annotations?: Array<{ id: string; text: string; x: number; y: number }>;
}

export function SceneStage({
  scene,
  params,
  onParamChange,
  revealedFormulaIds,
  drawnElementIds,
  erasedElementIds,
  elementAnimations,
  highlightTarget,
  spotlightTarget,
  laserPos,
  annotations,
}: SceneStageProps) {
  return (
    <div className="space-y-5">
      {scene.kind === 'stage_video' && (
        <UniversalStage
          elements={scene.elements ?? []}
          drawnElementIds={drawnElementIds}
          erasedElementIds={erasedElementIds}
          elementAnimations={elementAnimations}
          highlightTarget={highlightTarget}
          spotlightTarget={spotlightTarget}
          laserPos={laserPos}
          annotations={annotations}
        />
      )}
      {scene.kind === 'nuclear_fission' && (
        <NuclearFissionScene params={params} highlightTarget={highlightTarget} />
      )}
      {scene.kind === 'logic_gates' && (
        <LogicGatesScene params={params} highlightTarget={highlightTarget} />
      )}
      {scene.kind === 'probability_tree' && (
        <ProbabilityTreeScene params={params} highlightTarget={highlightTarget} />
      )}
      {scene.kind === 'compound_interest' && <CompoundInterestScene params={params} />}

      {scene.formulas.length > 0 && (
        <div className="grid grid-cols-1 gap-3">
          {scene.formulas.map((formula) => {
            const isRevealed =
              revealedFormulaIds.length === 0 || revealedFormulaIds.includes(formula.id);
            return (
              <div
                key={formula.id}
                className={`rounded-lg border px-4 py-3 transition-all duration-200 ${
                  isRevealed
                    ? 'border-sky-200 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30 opacity-100'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 opacity-75'
                }`}
              >
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {formula.title}
                </div>
                <div className="mt-1 font-mono text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {formula.expression}
                </div>
                {formula.note && (
                  <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                    {formula.note}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {scene.controls.length > 0 && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Параметры интерактивной модели
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {scene.controls.map((ctrl) => {
              if (ctrl.type === 'range') {
                const val = Number(params[ctrl.id] ?? ctrl.min);
                return (
                  <label key={ctrl.id} className="block space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {ctrl.label}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-sky-700 dark:text-sky-400">
                        {val}
                        {ctrl.unit ? ` ${ctrl.unit}` : ''}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      value={val}
                      onChange={(e) => onParamChange(ctrl.id, Number(e.target.value))}
                      className="w-full accent-sky-600 cursor-pointer h-2"
                    />
                  </label>
                );
              }

              if (ctrl.type === 'select') {
                const val = String(params[ctrl.id] ?? ctrl.options[0].value);
                return (
                  <div key={ctrl.id} className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {ctrl.label}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ctrl.options.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onParamChange(ctrl.id, opt.value)}
                          className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            val === opt.value
                              ? 'bg-sky-600 text-white'
                              : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }

              const checked = Boolean(params[ctrl.id]);
              return (
                <button
                  key={ctrl.id}
                  type="button"
                  onClick={() => onParamChange(ctrl.id, !checked)}
                  className={`min-h-[44px] flex items-center justify-between rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                    checked
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span>{ctrl.label}</span>
                  <span className="font-mono font-semibold">{checked ? '1 (ВКЛ)' : '0 (ВЫКЛ)'}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {scene.keyTakeaway && (
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800 pt-3">
          {scene.keyTakeaway}
        </p>
      )}
    </div>
  );
}
