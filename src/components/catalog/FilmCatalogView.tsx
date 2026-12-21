import { Download, Play } from 'lucide-react';
import type { LessonFilm } from '../../engine/lessonFilmTypes';
import { SUBJECT_LABELS, type Lesson } from '../../engine/schema';
import { downloadBlob, exportLessonPackageZip } from '../../services/folderPackService';

interface FilmCatalogViewProps {
  films: LessonFilm[];
  classicLessons: Lesson[];
  onOpenFilm: (filmId: string) => void;
  onOpenClassicLesson: (lessonId: string) => void;
  onOpenStudio: () => void;
  onOpenSettings: () => void;
}

export function FilmCatalogView({
  films,
  classicLessons,
  onOpenFilm,
  onOpenClassicLesson,
  onOpenStudio,
  onOpenSettings,
}: FilmCatalogViewProps) {
  const handleExportClassic = async (lesson: Lesson) => {
    const { fileName, blob } = await exportLessonPackageZip(lesson);
    await downloadBlob(blob, fileName);
  };

  return (
    <div className="space-y-10">
      {/* Focused Hero */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-slate-200 dark:border-slate-800 pb-8">
        <div className="space-y-3 max-w-2xl">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Автономная школьная платформа · 7–11 классы · ФГОС
          </div>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight [text-wrap:balance]">
            Интерактивные уроки-фильмы с живым голосом и лабораториями
          </h1>
          <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300">
            Стандартный урок рассчитан на 30 минут речи плюс практику: физические симуляции, пошаговые задачи у доски, запись в конспект и отправка оценок в журнал.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenStudio}
            className="min-h-[44px] rounded-lg bg-sky-600 px-5 text-sm font-semibold text-white hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0"
          >
            Создать урок-фильм
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 px-4 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Папка Download/vs25
          </button>
        </div>
      </section>

      {/* Flagship Lesson-Films */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold tracking-tight">Уроки-фильмы (новый движок)</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {films.length} шт. · офлайн
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {films.map((film) => {
            const problemCount = film.scenes.filter((s) => s.layer === 'worked_problem').length;
            return (
              <article
                key={film.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5"
              >
                <div className="space-y-2">
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {SUBJECT_LABELS[film.subject]} · {film.grade} класс · {film.targetVoiceMinutes} мин голосом + {film.interactiveMinutes} мин интерактив
                  </div>
                  <h3 className="text-xl font-semibold tracking-tight [text-wrap:balance]">
                    {film.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {film.description}
                  </p>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums pt-1">
                    {film.scenes.length} сцен · {problemCount} типовые задачи у доски · Matter.js · 3D · Rough.js · Mermaid
                  </div>
                </div>

                <div className="flex items-center gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => onOpenFilm(film.id)}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>Открыть урок-фильм</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Classic Lessons Library (keeps existing lessons & zip export) */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold tracking-tight">Библиотека и пакеты из Download/vs25</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {classicLessons.length} уроков
          </span>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          {classicLessons.map((lesson) => (
            <div
              key={lesson.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5"
            >
              <div className="space-y-1 min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {SUBJECT_LABELS[lesson.subject]} · {lesson.grade} класс · {lesson.slides.length} слайдов · ~{lesson.estimatedMinutes} мин
                </div>
                <h3 className="text-base font-semibold truncate">{lesson.title}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                  {lesson.description}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleExportClassic(lesson)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>.vs25.zip</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenClassicLesson(lesson.id)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 text-xs font-semibold text-white dark:text-slate-950 whitespace-nowrap shrink-0"
                >
                  <span>Открыть</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
