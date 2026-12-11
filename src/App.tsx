import { useEffect } from 'react';
import { BarChart3, BookOpen, Moon, RefreshCw, ShieldCheck, Sun, Terminal } from 'lucide-react';
import { computeLessonSummary } from './engine/grader';
import { SUBJECT_LABELS } from './engine/schema';
import { CatalogView } from './components/CatalogView';
import { LessonPlayer } from './components/LessonPlayer';
import { TeacherWorkspace } from './components/TeacherWorkspace';
import { TermuxInstallView } from './components/TermuxInstallView';
import { useAppStore } from './store/useAppStore';

export default function App() {
  const init = useAppStore((s) => s.init);
  const view = useAppStore((s) => s.view);
  const setView = useAppStore((s) => s.setView);
  const lessons = useAppStore((s) => s.lessons);
  const progressMap = useAppStore((s) => s.progressMap);
  const activeLessonId = useAppStore((s) => s.activeLessonId);
  const settings = useAppStore((s) => s.settings);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const updateAppSettings = useAppStore((s) => s.updateAppSettings);
  const syncGithub = useAppStore((s) => s.syncGithub);
  const syncing = useAppStore((s) => s.syncing);
  const notice = useAppStore((s) => s.notice);
  const clearNotice = useAppStore((s) => s.clearNotice);

  useEffect(() => {
    void init();
  }, [init]);

  const activeLesson = lessons.find((l) => l.id === activeLessonId);
  if (view === 'player' && activeLesson) {
    return <LessonPlayer lesson={activeLesson} onExit={() => setView('catalog')} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20 md:pb-8">
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setView('catalog')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            VS25
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
            <button
              type="button"
              onClick={() => setView('catalog')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                view === 'catalog'
                  ? 'text-slate-900 dark:text-slate-100 underline underline-offset-4'
                  : 'hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Курсы
            </button>
            <button
              type="button"
              onClick={() => setView('progress')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                view === 'progress'
                  ? 'text-slate-900 dark:text-slate-100 underline underline-offset-4'
                  : 'hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Прогресс
            </button>
            <button
              type="button"
              onClick={() => setView('termux')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                view === 'termux'
                  ? 'text-slate-900 dark:text-slate-100 underline underline-offset-4'
                  : 'hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Termux / APK
            </button>
            <button
              type="button"
              onClick={() => setView('teacher')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                view === 'teacher'
                  ? 'text-slate-900 dark:text-slate-100 underline underline-offset-4'
                  : 'hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Учителю
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void toggleTheme()}
              aria-label="Переключить тему"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900"
            >
              {settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void syncGithub()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-sky-600 px-3.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Синхронизация...' : 'Обновить уроки'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {notice && (
          <div
            className={`flex items-center justify-between gap-4 rounded-lg border px-4 py-3 text-xs font-medium ${
              notice.kind === 'error'
                ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200'
                : 'border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200'
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={clearNotice} className="underline shrink-0">
              Скрыть
            </button>
          </div>
        )}

        {view === 'catalog' && <CatalogView />}
        {view === 'termux' && <TermuxInstallView />}
        {view === 'teacher' && <TeacherWorkspace />}

        {view === 'progress' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">Дневник успеваемости</h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Локальные результаты сохраняются на устройстве и не зависят от интернета.
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">Имя ученика:</span>
                <input
                  type="text"
                  value={settings.studentName}
                  onChange={(e) => void updateAppSettings({ studentName: e.target.value })}
                  className="min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium"
                />
              </label>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <table className="w-full text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Урок</th>
                    <th className="px-4 py-3 text-left font-medium hidden sm:table-cell">Предмет</th>
                    <th className="px-4 py-3 text-right font-medium">Шаги</th>
                    <th className="px-4 py-3 text-right font-medium">Баллы</th>
                    <th className="px-4 py-3 text-right font-medium">Отметка</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {lessons.map((lesson) => {
                    const prog = progressMap[lesson.id];
                    const summary = computeLessonSummary(lesson, prog?.steps ?? {});
                    return (
                      <tr key={lesson.id}>
                        <td className="px-4 py-3 font-medium">{lesson.title}</td>
                        <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 hidden sm:table-cell">
                          {SUBJECT_LABELS[lesson.subject]} · {lesson.grade} кл.
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          {summary.completedSteps}/{summary.totalSteps}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          {summary.totalScore}/{summary.maxScore}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">
                          {summary.completedSteps > 0 ? summary.schoolGrade : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md pb-safe">
        <div className="grid grid-cols-4 h-14">
          <button
            type="button"
            onClick={() => setView('catalog')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              view === 'catalog' ? 'text-sky-600 dark:text-sky-400' : 'text-slate-500'
            }`}
          >
            <BookOpen className="h-5 w-5" />
            <span>Курсы</span>
          </button>
          <button
            type="button"
            onClick={() => setView('progress')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              view === 'progress' ? 'text-sky-600 dark:text-sky-400' : 'text-slate-500'
            }`}
          >
            <BarChart3 className="h-5 w-5" />
            <span>Прогресс</span>
          </button>
          <button
            type="button"
            onClick={() => setView('termux')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              view === 'termux' ? 'text-sky-600 dark:text-sky-400' : 'text-slate-500'
            }`}
          >
            <Terminal className="h-5 w-5" />
            <span>Termux</span>
          </button>
          <button
            type="button"
            onClick={() => setView('teacher')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
              view === 'teacher' ? 'text-sky-600 dark:text-sky-400' : 'text-slate-500'
            }`}
          >
            <ShieldCheck className="h-5 w-5" />
            <span>Учителю</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
