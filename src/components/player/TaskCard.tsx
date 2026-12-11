import { useEffect, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { gradeStepTask, type GradeResult } from '../../engine/grader';
import type { StepTask } from '../../engine/schema';

interface TaskCardProps {
  stepId: string;
  task: StepTask;
  simParams: Record<string, string | number | boolean>;
  externalNumericValue?: string;
  onGraded: (result: GradeResult) => void;
}

export function TaskCard({
  stepId,
  task,
  simParams,
  externalNumericValue,
  onGraded,
}: TaskCardProps) {
  const [choiceIdx, setChoiceIdx] = useState<number | null>(null);
  const [numericInput, setNumericInput] = useState('');
  const [textInput, setTextInput] = useState('');
  const [gradeResult, setGradeResult] = useState<GradeResult | null>(null);

  useEffect(() => {
    setChoiceIdx(null);
    setNumericInput('');
    setTextInput('');
    setGradeResult(null);
  }, [stepId]);

  useEffect(() => {
    if (externalNumericValue !== undefined && externalNumericValue !== '') {
      setNumericInput(externalNumericValue);
    }
  }, [externalNumericValue]);

  const handleCheck = () => {
    let result: GradeResult;
    if (task.type === 'choice' || task.type === 'reflection') {
      if (choiceIdx === null) return;
      result = gradeStepTask(task, { type: task.type, selectedIndex: choiceIdx });
    } else if (task.type === 'numeric') {
      result = gradeStepTask(task, { type: 'numeric', rawValue: numericInput });
    } else if (task.type === 'text') {
      result = gradeStepTask(task, { type: 'text', rawValue: textInput });
    } else {
      result = gradeStepTask(task, { type: 'simulation_goal' }, simParams);
    }

    setGradeResult(result);
    onGraded(result);
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-sky-700 dark:text-sky-400">Задание шага</span>
        <span className="text-xs font-mono tabular-nums text-slate-500">+{task.points} б.</span>
      </div>

      <p className="text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100">
        {task.prompt}
      </p>

      {(task.type === 'choice' || task.type === 'reflection') && (
        <div className="space-y-2">
          {task.options.map((opt, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setChoiceIdx(idx)}
              className={`w-full min-h-[44px] text-left rounded-lg border px-3.5 py-2.5 text-sm transition-colors ${
                choiceIdx === idx
                  ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-100 font-medium'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      )}

      {task.type === 'numeric' && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              inputMode="decimal"
              value={numericInput}
              onChange={(e) => setNumericInput(e.target.value)}
              placeholder="Введите число..."
              className="flex-1 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm font-mono tabular-nums focus:border-sky-600 focus:outline-none"
            />
            {task.unit && <span className="text-sm font-medium">{task.unit}</span>}
          </div>
          {task.hint && <p className="text-xs text-slate-500">Подсказка: {task.hint}</p>}
        </div>
      )}

      {task.type === 'text' && (
        <input
          type="text"
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          placeholder={task.placeholder ?? 'Введите ответ...'}
          className="w-full min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-sm focus:border-sky-600 focus:outline-none"
        />
      )}

      <button
        type="button"
        onClick={handleCheck}
        className="w-full min-h-[44px] rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-sm font-semibold text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors"
      >
        {task.type === 'simulation_goal' ? 'Проверить параметры модели' : 'Проверить ответ'}
      </button>

      {gradeResult && (
        <div
          className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs leading-relaxed ${
            gradeResult.correct
              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
              : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
          }`}
        >
          {gradeResult.correct ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          )}
          <div>{gradeResult.feedback}</div>
        </div>
      )}
    </div>
  );
}
