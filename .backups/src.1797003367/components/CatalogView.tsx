import { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Play, RotateCcw, Search } from 'lucide-react';
import { computeLessonSummary } from '../engine/grader';
import { SUBJECT_LABELS, type GradeLevel, type SubjectId } from '../engine/schema';
import { useAppStore } from '../store/useAppStore';

export function CatalogView() {
  const lessons = useAppStore((s) => s.lessons);
  const progressMap = useAppStore((s) => s.progressMap);
  const openLesson = useAppStore((s) => s.openLesson);
  const resetLessonProgress = useAppStore((s) => s.resetLessonProgress);

  const [subjectFilter, setSubjectFilter] = useState<'all' | SubjectId>('all');
  const [gradeFilter, setGradeFilter] = useState<'all' | GradeLevel>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lessons.filter((l) => {
      if (subjectFilter !== 'all' && l.subject !== subjectFilter) return false;
      if (gradeFilter !== 'all' && l.grade !== gradeFilter) return false;
      if (!q) return true;
      return (
        l.title.toLowerCase().includes(q) ||
        l.description.toLowerCase().includes(q) ||
        l.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [lessons, subjectFilter, gradeFilter, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight [text-wrap:balance]">
            Библиотека школьных уроков
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Автономные интерактивные уроки для 7–11 классов с озвучкой и проверкой знаний.
          </p>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск по теме или предмету..."
            aria-label="Поиск уроков"
            className="w-full min-h-[42px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 text-sm focus:border-sky-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Interactive Filter Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSubjectFilter('all')}
            className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              subjectFilter === 'all'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Все предметы
          </button>
          {(Object.keys(SUBJECT_LABELS) as SubjectId[]).map((subj) => (
            <button
              key={subj}
              type="button"
              onClick={() => setSubjectFilter(subj)}
              className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                subjectFilter === subj
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {SUBJECT_LABELS[subj]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setGradeFilter('all')}
            className={`min-h-[36px] rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              gradeFilter === 'all'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            7–11 кл.
          </button>
          {([7, 8, 9, 10, 11] as GradeLevel[]).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGradeFilter(g)}
              className={`min-h-[36px] rounded-md px-2.5 py-1.5 text-xs font-mono tabular-nums font-medium ${
                gradeFilter === g
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {/* Lessons Grid (Zero-Pill Clean Metadata) */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
          <BookOpen className="mx-auto h-8 w-8 text-slate-400" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            По выбранным фильтрам уроки не найдены.
          </p>
          <button
            type="button"
            onClick={() => {
              setSubjectFilter('all');
              setGradeFilter('all');
              setQuery('');
            }}
            className="min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 px-4 text-xs font-semibold"
          >
            Сбросить фильтры
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((lesson) => {
            const prog = progressMap[lesson.id];
            const summary = computeLessonSummary(lesson, prog?.steps ?? {});
            const isFinished = summary.completedSteps === summary.totalSteps && summary.totalSteps > 0;

            return (
              <article
                key={lesson.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <div>
                      <span>{SUBJECT_LABELS[lesson.subject]}</span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span>{lesson.grade} класс</span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span>{lesson.estimatedMinutes} мин</span>
                    </div>
                    {isFinished && (
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Отметка {summary.schoolGrade}</span>
                      </span>
                    )}
                  </div>

                  <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    {lesson.title}
                  </h2>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {lesson.description}
                  </p>
                </div>

                <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>
                      Пройдено шагов: {summary.completedSteps} / {summary.totalSteps}
                    </span>
                    {summary.maxScore > 0 && (
                      <span className="font-mono">
                        Баллы: {summary.totalScore} / {summary.maxScore}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openLesson(lesson.id)}
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 transition-colors"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>{summary.completedSteps > 0 && !isFinished ? 'Продолжить урок' : 'Открыть урок'}</span>
                    </button>

                    {summary.completedSteps > 0 && (
                      <button
                        type="button"
                        onClick={() => void resetLessonProgress(lesson.id)}
                        aria-label="Сбросить прогресс урока"
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
