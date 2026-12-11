import { useEffect, useState } from 'react';
import { FileJson, FolderSync, Terminal } from 'lucide-react';
import { hasTeacherPinConfigured } from '../services/security';
import { useAppStore } from '../store/useAppStore';
import { TeacherDebugPanel } from './teacher/TeacherDebugPanel';
import { TeacherJsonEditor } from './teacher/TeacherJsonEditor';
import { TeacherPinGate } from './teacher/TeacherPinGate';
import { TeacherSyncPanel } from './teacher/TeacherSyncPanel';

type TeacherTab = 'editor' | 'sync' | 'debug';

export function TeacherWorkspace() {
  const teacherUnlocked = useAppStore((s) => s.teacherUnlocked);
  const setTeacherUnlocked = useAppStore((s) => s.setTeacherUnlocked);

  const [pinConfigured, setPinConfigured] = useState<boolean | null>(null);
  const [tab, setTab] = useState<TeacherTab>('editor');
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    void hasTeacherPinConfigured().then(setPinConfigured);
  }, []);

  if (pinConfigured === null) {
    return <div className="p-8 text-sm text-slate-500">Инициализация модуля безопасности...</div>;
  }

  if (!teacherUnlocked) {
    return (
      <TeacherPinGate
        pinConfigured={pinConfigured}
        onPinConfigured={() => setPinConfigured(true)}
        onUnlocked={() => setTeacherUnlocked(true)}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Рабочее место учителя</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            JSON-конструктор · GitHub и бэкапы · Логи и ADB-отладка
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800">
          {(
            [
              ['editor', 'JSON-уроки', FileJson],
              ['sync', 'GitHub и бэкапы', FolderSync],
              ['debug', 'APK, ADB и логи', Terminal],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 px-4 py-3 text-xs font-medium text-sky-900 dark:text-sky-200">
          {statusMsg}
        </div>
      )}

      {tab === 'editor' && <TeacherJsonEditor onStatus={setStatusMsg} />}
      {tab === 'sync' && (
        <TeacherSyncPanel
          onStatus={setStatusMsg}
          onResetAccess={() => {
            setPinConfigured(false);
            setTeacherUnlocked(false);
          }}
        />
      )}
      {tab === 'debug' && <TeacherDebugPanel />}
    </div>
  );
}
