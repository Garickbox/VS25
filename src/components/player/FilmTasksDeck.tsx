import { CheckCircle2 } from 'lucide-react';
import type { FilmScene } from '../../engine/lessonFilmTypes';

interface FilmTasksDeckProps {
  scene: FilmScene;
  quizChoice: number | null;
  quizResult: 'idle' | 'hint' | 'correct' | 'revealed';
  onQuizChoice: (idx: number) => void;
  onCheckQuiz: () => void;
  calcInput: string;
  calcResult: 'idle' | 'hint' | 'correct' | 'revealed';
  onCalcInput: (val: string) => void;
  onCheckCalc: () => void;
  openAnswer: string;
  onOpenAnswer: (val: string) => void;
  submitting: boolean;
  submittedGrade: 2 | 3 | 4 | 5 | null;
  aiFeedback: string;
  onSaveToJournal: () => void;
}

export function FilmTasksDeck({
  scene,
  quizChoice,
  quizResult,
  onQuizChoice,
  onCheckQuiz,
  calcInput,
  calcResult,
  onCalcInput,
  onCheckCalc,
  openAnswer,
  onOpenAnswer,
  submitting,
  submittedGrade,
  aiFeedback,
  onSaveToJournal,
}: FilmTasksDeckProps) {
  return (
    <>
      {scene.quiz && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">Вопрос на понимание</div>
          <p className="text-sm">{scene.quiz.question}</p>
          <div className="space-y-1.5">
            {scene.quiz.options.map((opt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onQuizChoice(idx)}
                disabled={quizResult === 'correct' || quizResult === 'revealed'}
                className={`w-full text-left rounded-lg border px-3 py-2 text-xs transition-colors ${
                  quizChoice === idx
                    ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-100'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onCheckQuiz}
            disabled={quizChoice === null || quizResult === 'correct' || quizResult === 'revealed'}
            className="w-full min-h-[40px] rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold disabled:opacity-40"
          >
            Проверить ответ
          </button>
          {quizResult === 'hint' && <p className="text-xs text-amber-600 dark:text-amber-400">Подсказка: {scene.quiz.hint}</p>}
          {quizResult === 'correct' && <p className="text-xs text-emerald-600 dark:text-emerald-400">Верно. {scene.quiz.explanation}</p>}
          {quizResult === 'revealed' && (
            <p className="text-xs text-red-600 dark:text-red-400">
              Ответ: «{scene.quiz.options[scene.quiz.correctIndex]}». {scene.quiz.explanation}
            </p>
          )}
        </div>
      )}

      {scene.calc && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">Расчётная задача</div>
          <p className="text-sm">{scene.calc.question}</p>
          <div className="flex gap-2">
            <input
              type="text"
              value={calcInput}
              onChange={(e) => onCalcInput(e.target.value)}
              placeholder={`Ответ (${scene.calc.unit})`}
              className="flex-1 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 text-sm font-mono tabular-nums"
            />
            <button
              type="button"
              onClick={onCheckCalc}
              className="min-h-[40px] rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 whitespace-nowrap shrink-0"
            >
              Ок
            </button>
          </div>
          {calcResult === 'hint' && <p className="text-xs text-amber-600 dark:text-amber-400">Подсказка: {scene.calc.hint}</p>}
          {calcResult === 'correct' && <p className="text-xs text-emerald-600 dark:text-emerald-400">Точный расчёт. {scene.calc.explanation}</p>}
          {calcResult === 'revealed' && (
            <p className="text-xs text-red-600 dark:text-red-400">
              Верный ответ: {scene.calc.expectedValue} {scene.calc.unit}. {scene.calc.explanation}
            </p>
          )}
        </div>
      )}

      {scene.openQuestion && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">Развёрнутый ответ (в журнал)</div>
          <p className="text-sm">{scene.openQuestion.prompt}</p>
          <textarea
            rows={4}
            value={openAnswer}
            onChange={(e) => onOpenAnswer(e.target.value)}
            placeholder="Напишите объяснение своими словами..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent p-3 text-sm"
          />
          <button
            type="button"
            disabled={submitting}
            onClick={onSaveToJournal}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{submitting ? 'Сохранение и проверка...' : 'Сохранить оценку в журнал'}</span>
          </button>
          {submittedGrade !== null && (
            <div className="text-xs text-emerald-600 dark:text-emerald-400 space-y-1">
              <div className="font-semibold">Итоговая оценка: {submittedGrade}</div>
              {aiFeedback && <p className="text-slate-600 dark:text-slate-300">{aiFeedback}</p>}
            </div>
          )}
        </div>
      )}
    </>
  );
}
