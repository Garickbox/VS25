import { useState } from 'react';
import { Download, Terminal, Trash2 } from 'lucide-react';
import { clearLogHistory, formatLogsAsText, getLogHistory } from '../../services/logger';

export function TeacherDebugPanel() {
  const [logs, setLogs] = useState(() => getLogHistory());

  const handleExportLogs = () => {
    const content = formatLogsAsText() || 'Логов пока нет.';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vs25-debug-${Date.now()}.log`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Terminal className="h-4 w-4 text-sky-600" />
          <span>Подписанный APK на GitHub и ADB-тестирование</span>
        </div>

        <pre className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 p-4 font-mono text-xs text-emerald-300 leading-relaxed">
          <code>{`# 1. Создать репозиторий VS25 и запустить сборку подписанного APK в GitHub Actions
bash scripts/init-repo.sh

# 2. Скачать подписанный APK с GitHub, поставить по ADB и открыть живой logcat
bash scripts/adb-test.sh --from-github

# 3. Локальная пересборка в Termux (при необходимости без CI)
bash scripts/build-and-install.sh`}</code>
        </pre>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold">Журнал событий и ошибок ({logs.length})</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLogs(getLogHistory())}
              className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 px-3 text-xs font-medium"
            >
              Обновить
            </button>
            <button
              type="button"
              onClick={handleExportLogs}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-xs font-semibold text-white"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Скачать .log</span>
            </button>
            <button
              type="button"
              onClick={() => {
                clearLogHistory();
                setLogs([]);
              }}
              aria-label="Очистить журнал"
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <pre className="max-h-64 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-200 leading-relaxed">
          {logs.length === 0 ? 'Записей пока нет.' : formatLogsAsText()}
        </pre>
      </div>
    </div>
  );
}
