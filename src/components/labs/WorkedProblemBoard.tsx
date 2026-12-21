import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { WorkedProblemSpec } from '../../engine/lessonFilmTypes';
import { MathFormula } from './MathFormula';

interface WorkedProblemBoardProps {
  problem: WorkedProblemSpec;
}

export function WorkedProblemBoard({ problem }: WorkedProblemBoardProps) {
  const [revealedCount, setRevealedCount] = useState(1);
  const allRevealed = revealedCount >= problem.steps.length;

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 p-5 text-slate-100">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <div className="text-xs text-sky-400">
            Разбор у доски · Сложность: {problem.difficulty}
          </div>
          <h3 className="text-base font-semibold tracking-tight text-white">
            {problem.title}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => setRevealedCount(allRevealed ? 1 : problem.steps.length)}
          className="text-xs font-medium text-sky-400 hover:text-sky-300 whitespace-nowrap shrink-0"
        >
          {allRevealed ? 'Свернуть решение' : 'Показать все шаги'}
        </button>
      </div>

      <p className="text-sm leading-relaxed text-slate-200">{problem.condition}</p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-lg bg-slate-900/80 p-3.5 text-xs">
        <div className="space-y-1">
          <div className="font-semibold text-slate-300">Дано:</div>
          <ul className="space-y-0.5 font-mono tabular-nums text-slate-200">
            {problem.given.map((g, i) => (
              <li key={i}>{g}</li>
            ))}
          </ul>
        </div>
        <div className="space-y-1">
          <div className="font-semibold text-slate-300">Найти:</div>
          <div className="font-mono text-sky-300">{problem.find}</div>
          <div className="pt-1 text-slate-400">{problem.idea}</div>
        </div>
      </div>

      <div className="space-y-3">
        {problem.steps.slice(0, revealedCount).map((step, idx) => (
          <div
            key={idx}
            className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5 space-y-2"
          >
            <div className="text-xs font-semibold text-emerald-400">
              Шаг {idx + 1}. {step.title}
            </div>
            {step.formulaLatex && (
              <div className="overflow-x-auto py-1 text-sm text-white">
                <MathFormula latex={step.formulaLatex} display />
              </div>
            )}
            <p className="text-xs leading-relaxed text-slate-300">{step.explanation}</p>
          </div>
        ))}
      </div>

      {!allRevealed ? (
        <button
          type="button"
          onClick={() => setRevealedCount((c) => Math.min(problem.steps.length, c + 1))}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 transition-colors"
        >
          <ChevronRight className="h-3.5 w-3.5" />
          <span>Следующий шаг решения ({revealedCount}/{problem.steps.length})</span>
        </button>
      ) : (
        <div className="space-y-2.5 border-t border-slate-800 pt-3.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-emerald-400">Ответ:</span>
            <MathFormula latex={problem.answerLatex} className="text-white" />
          </div>
          <p className="text-slate-300">
            <strong className="text-slate-100">Проверка здравым смыслом:</strong> {problem.sanityCheck}
          </p>
          <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-3 text-amber-200 flex items-start gap-2">
            <ChevronDown className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
            <div>
              <strong className="text-amber-300">Ловушка на контрольной:</strong> {problem.examTrap}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
