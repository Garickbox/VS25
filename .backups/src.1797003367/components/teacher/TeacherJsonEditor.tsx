import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { BUILTIN_LESSONS } from '../../data/lessons';
import { validateLessonJson, type Lesson } from '../../engine/schema';
import { publishLessonToGithub } from '../../services/githubSync';
import { logger } from '../../services/logger';
import { loadGithubPat } from '../../services/security';
import { useAppStore } from '../../store/useAppStore';

interface Props {
  onStatus: (msg: string) => void;
}

export function TeacherJsonEditor({ onStatus }: Props) {
  const settings = useAppStore((s) => s.settings);
  const saveLocalLesson = useAppStore((s) => s.saveLocalLesson);
  const openLesson = useAppStore((s) => s.openLesson);

  const [jsonDraft, setJsonDraft] = useState(() => JSON.stringify(BUILTIN_LESSONS[0], null, 2));
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [validatedLesson, setValidatedLesson] = useState<Lesson | null>(BUILTIN_LESSONS[0]);

  const handleValidateDraft = (text: string) => {
    setJsonDraft(text);
    onStatus('');
    try {
      const parsed = JSON.parse(text);
      const check = validateLessonJson(parsed);
      if (check.ok) {
        setValidatedLesson(check.lesson);
        setValidationErrors([]);
      } else {
        setValidatedLesson(null);
        setValidationErrors(check.errors);
        logger.warn('JsonEditor', 'Zod validation failed', check.errors);
      }
    } catch (err) {
      setValidatedLesson(null);
      const msg = err instanceof Error ? err.message : 'ошибка';
      setValidationErrors([`JSON синтаксис: ${msg}`]);
    }
  };

  const handleSave = async () => {
    if (!validatedLesson) return;
    await saveLocalLesson(validatedLesson);
    logger.info('JsonEditor', 'Saved lesson locally', validatedLesson.id);
    onStatus(`Урок «${validatedLesson.title}» сохранён в локальную базу.`);
  };

  const handlePublish = async () => {
    if (!validatedLesson) return;
    onStatus('Публикация в GitHub...');
    try {
      const pat = await loadGithubPat();
      const res = await publishLessonToGithub({
        owner: settings.githubOwner,
        repo: settings.githubRepo,
        branch: settings.githubBranch,
        token: pat,
        lesson: validatedLesson,
      });
      logger.info('GitHubPublish', 'Published lesson', { id: validatedLesson.id, sha: res.commitSha });
      onStatus(`Опубликовано в GitHub (commit ${res.commitSha.slice(0, 7)}).`);
    } catch (err) {
      logger.error('GitHubPublish', 'Publish failed', err);
      onStatus(err instanceof Error ? err.message : 'Ошибка публикации.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-8 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Декларативный JSON урока (схема Zod v1)
          </span>
          <label className="cursor-pointer text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline">
            Загрузить .json файл
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) handleValidateDraft(await f.text());
              }}
            />
          </label>
        </div>
        <textarea
          value={jsonDraft}
          onChange={(e) => handleValidateDraft(e.target.value)}
          spellCheck={false}
          rows={18}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 font-mono text-xs leading-relaxed focus:border-sky-600 focus:outline-none"
        />
      </div>

      <div className="lg:col-span-4 space-y-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold">
            {validatedLesson ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span className="text-emerald-700 dark:text-emerald-400">
                  Схема проверена ({validatedLesson.steps.length} шагов)
                </span>
              </>
            ) : (
              <span className="text-red-600 dark:text-red-400">
                Найдены ошибки схемы ({validationErrors.length})
              </span>
            )}
          </div>

          {validationErrors.length > 0 && (
            <ul className="space-y-1 text-xs font-mono text-red-600 dark:text-red-400 max-h-40 overflow-y-auto">
              {validationErrors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          )}

          <div className="space-y-2 pt-2">
            <button
              type="button"
              disabled={!validatedLesson}
              onClick={handleSave}
              className="w-full min-h-[42px] rounded-lg bg-sky-600 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
            >
              Сохранить в базу приложения
            </button>
            <button
              type="button"
              disabled={!validatedLesson}
              onClick={async () => {
                if (!validatedLesson) return;
                await saveLocalLesson(validatedLesson);
                openLesson(validatedLesson.id);
              }}
              className="w-full min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              Сохранить и открыть в плеере
            </button>
            <button
              type="button"
              disabled={!validatedLesson}
              onClick={handlePublish}
              className="w-full min-h-[42px] rounded-lg border border-emerald-600 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-40"
            >
              Опубликовать в GitHub
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
