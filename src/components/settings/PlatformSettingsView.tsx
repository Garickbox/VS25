import { useRef, useState } from 'react';
import { FolderOpen, RefreshCw, SlidersHorizontal, Trash2, Upload } from 'lucide-react';
import { db, type StoredCachedSim } from '../../services/db';
import { importFilesList, pickOrScanAndroidVs25Folder } from '../../services/folderPackService';
import { isAndroidNative } from '../../services/nativeBridge';
import { useAppStore } from '../../store/useAppStore';

interface PlatformSettingsViewProps {
  cachedSims: StoredCachedSim[];
  onReloadSims: () => Promise<void>;
  onOpenVoiceModal: () => void;
}

export function PlatformSettingsView({
  cachedSims,
  onReloadSims,
  onOpenVoiceModal,
}: PlatformSettingsViewProps) {
  const settings = useAppStore((s) => s.settings);
  const updateAppSettings = useAppStore((s) => s.updateAppSettings);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const reloadFromDb = useAppStore((s) => s.reloadFromDb);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [folderMsg, setFolderMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const handleAndroidFolder = async (pickNew: boolean) => {
    setBusy(true);
    setFolderMsg('');
    try {
      const rep = await pickOrScanAndroidVs25Folder(pickNew);
      await updateAppSettings({ folderDisplayName: rep.folderName });
      await reloadFromDb();
      await onReloadSims();
      setFolderMsg(
        `Папка ${rep.folderName}: импортировано уроков — ${rep.lessonsImported}, симуляций — ${rep.simsImported}` +
          (rep.errors.length ? ` · ошибок: ${rep.errors.length}` : '')
      );
    } catch (err) {
      setFolderMsg(err instanceof Error ? err.message : 'Ошибка доступа к папке');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    const rep = await importFilesList(files);
    await reloadFromDb();
    await onReloadSims();
    setBusy(false);
    setFolderMsg(
      `Загружено: уроков — ${rep.lessonsImported}, HTML5-симуляций — ${rep.simsImported}` +
        (rep.errors.length ? ` · ошибок: ${rep.errors.length}` : '')
    );
  };

  const handleRemoveSim = async (id: string) => {
    await db.sims.delete(id);
    await onReloadSims();
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Настройки платформы</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Папка уроков Download/vs25, системная офлайн-озвучка, профиль и сервер журнала PocketBase.
        </p>
      </div>

      {/* Folder Download/vs25 */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-semibold">Внешняя папка уроков /storage/emulated/0/Download/vs25</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Обкатывайте новые уроки (.json, .vs25.zip) и офлайн-симуляции PhET (.html) без пересборки APK.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAndroidNative() && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAndroidFolder(true)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500"
              >
                <FolderOpen className="h-4 w-4" />
                <span>Выбрать Download/vs25</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAndroidFolder(false)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 text-xs font-medium"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Обновить список</span>
              </button>
            </>
          )}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".json,.zip,.html"
            className="hidden"
            onChange={(e) => void handleUploadFiles(e.target.files)}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Upload className="h-4 w-4" />
            <span>Импорт .json / .vs25.zip / .html</span>
          </button>
        </div>

        {folderMsg && <p className="text-xs text-slate-600 dark:text-slate-300">{folderMsg}</p>}

        <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Локальный кэш HTML5-симуляций ({cachedSims.length})
          </div>
          {cachedSims.length === 0 ? (
            <p className="text-xs text-slate-500">
              Кэш пуст. Загрузите однофайловые симуляции PhET (.html) на русском языке для 100% офлайн-работы.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {cachedSims.map((sim) => (
                <li key={sim.id} className="flex items-center justify-between py-2">
                  <span>
                    {sim.title} · <span className="font-mono tabular-nums text-slate-500">{Math.round(sim.sizeBytes / 1024)} КБ</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleRemoveSim(sim.id)}
                    className="p-1.5 text-slate-400 hover:text-red-500"
                    aria-label="Удалить симуляцию"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Profile, Role & Theme */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
        <h2 className="text-sm font-semibold">Профиль, тема и голос</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1">
            <span className="font-medium">Имя и фамилия</span>
            <input
              type="text"
              value={settings.studentName}
              onChange={(e) => void updateAppSettings({ studentName: e.target.value })}
              className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium">Класс</span>
            <input
              type="text"
              value={settings.studentClass}
              onChange={(e) => void updateAppSettings({ studentClass: e.target.value })}
              className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium">Режим работы</span>
            <select
              value={settings.role}
              onChange={(e) => void updateAppSettings({ role: e.target.value as 'student' | 'teacher' })}
              className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3"
            >
              <option value="teacher">Учитель / Админ</option>
              <option value="student">Ученик</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            onClick={onOpenVoiceModal}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Выбрать системный голос (@Voice)</span>
          </button>
          <button
            type="button"
            onClick={() => void toggleTheme()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <span>Тема: {settings.theme === 'dark' ? 'Тёмная' : 'Светлая'}</span>
          </button>
        </div>
      </section>

      {/* PocketBase sync */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
        <div>
          <h2 className="text-sm font-semibold">Сервер электронного журнала (PocketBase на РФ VPS)</h2>
          <p className="text-slate-500 dark:text-slate-400">
            Один бинарный файл со встроенным SQLite и Realtime — работает напрямую без VPN и блокировок.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="font-medium">Адрес сервера</span>
            <input
              type="url"
              value={settings.pocketBaseUrl}
              onChange={(e) => void updateAppSettings({ pocketBaseUrl: e.target.value })}
              placeholder="https://vs25.example.ru"
              className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium">Токен доступа</span>
            <input
              type="password"
              value={settings.pocketBaseToken}
              onChange={(e) => void updateAppSettings({ pocketBaseToken: e.target.value })}
              placeholder="Необязательно для открытой регистрации"
              className="w-full min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 font-mono"
            />
          </label>
        </div>
      </section>
    </div>
  );
}
