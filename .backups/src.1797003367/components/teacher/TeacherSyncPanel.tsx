import { useEffect, useState } from 'react';
import { Download, KeyRound, Upload } from 'lucide-react';
import { exportBackupToDevice, importBackupFromJson } from '../../services/backupService';
import { logger } from '../../services/logger';
import { loadGithubPat, resetTeacherAccess, saveGithubPat } from '../../services/security';
import { useAppStore } from '../../store/useAppStore';

interface Props {
  onStatus: (msg: string) => void;
  onResetAccess: () => void;
}

export function TeacherSyncPanel({ onStatus, onResetAccess }: Props) {
  const settings = useAppStore((s) => s.settings);
  const updateAppSettings = useAppStore((s) => s.updateAppSettings);
  const syncGithub = useAppStore((s) => s.syncGithub);
  const syncing = useAppStore((s) => s.syncing);
  const reloadFromDb = useAppStore((s) => s.reloadFromDb);
  const setTeacherUnlocked = useAppStore((s) => s.setTeacherUnlocked);

  const [owner, setOwner] = useState(settings.githubOwner);
  const [repo, setRepo] = useState(settings.githubRepo);
  const [branch, setBranch] = useState(settings.githubBranch);
  const [patInput, setPatInput] = useState('');

  useEffect(() => {
    void loadGithubPat().then(setPatInput);
  }, []);

  const handleSaveRepoAndPat = async () => {
    await updateAppSettings({
      githubOwner: owner.trim(),
      githubRepo: repo.trim(),
      githubBranch: branch.trim() || 'main',
    });
    await saveGithubPat(patInput);
    logger.info('Security', 'Updated GitHub repo settings and PAT');
    onStatus('Настройки репозитория и PAT сохранены в защищённое хранилище.');
  };

  const handleBackupExport = async () => {
    try {
      const res = await exportBackupToDevice();
      logger.info('Backup', 'Exported backup', res.locationLabel);
      onStatus(`Бэкап сохранён: ${res.locationLabel}`);
    } catch (err) {
      logger.error('Backup', 'Export failed', err);
      onStatus(err instanceof Error ? err.message : 'Ошибка экспорта.');
    }
  };

  const handleBackupRestore = async (file: File | undefined) => {
    if (!file) return;
    try {
      const res = await importBackupFromJson(await file.text());
      await reloadFromDb();
      logger.info('Backup', 'Restored backup', res);
      onStatus(`Восстановлено: уроков — ${res.restoredLessons}, прогресса — ${res.restoredProgress}.`);
    } catch (err) {
      logger.error('Backup', 'Restore failed', err);
      onStatus(err instanceof Error ? err.message : 'Ошибка чтения файла бэкапа.');
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold">
          <KeyRound className="h-4 w-4 text-sky-600" />
          <span>Репозиторий уроков и токен (Keystore)</span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1 text-xs">
            <span className="text-slate-500">Владелец GitHub</span>
            <input
              type="text"
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="text-slate-500">Репозиторий</span>
            <input
              type="text"
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
              className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-500">Ветка</span>
          <input
            type="text"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
          />
        </label>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-500">Fine-grained PAT</span>
          <input
            type="password"
            value={patInput}
            onChange={(e) => setPatInput(e.target.value)}
            placeholder="github_pat_..."
            className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 font-mono text-xs"
          />
        </label>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSaveRepoAndPat}
            className="min-h-[42px] rounded-lg bg-slate-900 dark:bg-slate-100 px-4 text-xs font-semibold text-white dark:text-slate-900"
          >
            Сохранить параметры
          </button>
          <button
            type="button"
            disabled={syncing}
            onClick={() => void syncGithub()}
            className="min-h-[42px] rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            {syncing ? 'Загрузка...' : 'Скачать уроки из GitHub'}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h3 className="text-sm font-bold">Бэкапы и безопасность</h3>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          На Android 10–15 бэкапы пишутся в <code className="font-mono">Download/VS25_Backups</code> через <code className="font-mono">MediaStore.Downloads</code>.
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleBackupExport}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <Download className="h-4 w-4" />
            <span>Экспортировать бэкап</span>
          </button>

          <label className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800">
            <Upload className="h-4 w-4" />
            <span>Восстановить из JSON</span>
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleBackupRestore(e.target.files?.[0])}
            />
          </label>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setTeacherUnlocked(false)}
            className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:underline"
          >
            Выйти из режима учителя
          </button>
          <button
            type="button"
            onClick={async () => {
              await resetTeacherAccess();
              setPatInput('');
              onResetAccess();
            }}
            className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
          >
            Сбросить PIN и токен
          </button>
        </div>
      </div>
    </div>
  );
}
