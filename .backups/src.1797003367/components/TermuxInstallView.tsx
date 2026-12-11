import { useState } from 'react';
import { Check, Copy, Download, Smartphone, Terminal } from 'lucide-react';

const SCRIPT_NAME = 'create_vs25.sh';

export function TermuxInstallView() {
  const [copiedKey, setCopiedKey] = useState<'local' | 'curl' | 'adb' | null>(null);
  const [downloadState, setDownloadState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [downloadError, setDownloadError] = useState('');

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://ais-pre-sfdqc3eexbhsxtrlwpdyo7-440327110711.europe-west2.run.app';
  const scriptUrl = `${origin}/${SCRIPT_NAME}`;

  const localCmd = `bash ~/storage/downloads/${SCRIPT_NAME} ~/VS25`;
  const curlCmd = `curl -fsSL "${scriptUrl}" -o ${SCRIPT_NAME} && head -n1 ${SCRIPT_NAME} | grep -q '^#!' && bash ${SCRIPT_NAME} ~/VS25`;
  const adbCmd = `cd ~/VS25 && bash scripts/adb-test.sh --from-github`;

  async function copyText(text: string, key: 'local' | 'curl' | 'adb') {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  }

  async function handleDownload() {
    setDownloadState('loading');
    setDownloadError('');
    try {
      const res = await fetch(`/${SCRIPT_NAME}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!text.startsWith('#!/usr/bin/env bash')) {
        throw new Error('Сервер вернул HTML вместо скрипта');
      }
      const blob = new Blob([text], { type: 'text/x-shellscript;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = SCRIPT_NAME;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setDownloadState('done');
      window.setTimeout(() => setDownloadState('idle'), 2500);
    } catch (err) {
      setDownloadState('error');
      setDownloadError(err instanceof Error ? err.message : 'Ошибка скачивания');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">Скрипт VS25 для Termux и GitHub APK</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Скачайте <code className="font-mono">create_vs25.sh</code> в Загрузки или запустите в Termux по <code className="font-mono">curl</code> — скрипт развернёт модульный проект, прогонит тесты и запушит в GitHub для сборки подписанного APK.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownload}
          disabled={downloadState === 'loading'}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          {downloadState === 'done' ? <Check className="h-4 w-4" /> : <Download className="h-4 w-4" />}
          <span>
            {downloadState === 'loading'
              ? 'Загрузка...'
              : downloadState === 'done'
                ? 'Скачано в Загрузки'
                : 'Скачать create_vs25.sh'}
          </span>
        </button>
      </div>

      {downloadError && (
        <div className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-900 dark:text-red-200">
          {downloadError}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Terminal className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>1. После скачивания кнопкой — запуск в Termux</span>
            </div>
            <button
              type="button"
              onClick={() => void copyText(localCmd, 'local')}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium"
            >
              {copiedKey === 'local' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'local' ? 'Скопировано' : 'Копировать'}</span>
            </button>
          </div>
          <pre className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 p-3.5 font-mono text-xs text-emerald-300">
            <code>{localCmd}</code>
          </pre>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Если папка Загрузки не подключена, сначала выполните <code className="font-mono">termux-setup-storage</code> (или укажите <code className="font-mono">bash /sdcard/Download/{SCRIPT_NAME} ~/VS25</code>).
          </p>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              2. Прямой запуск через curl (если открыта ссылка ais-pre)
            </span>
            <button
              type="button"
              onClick={() => void copyText(curlCmd, 'curl')}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium"
            >
              {copiedKey === 'curl' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'curl' ? 'Скопировано' : 'Копировать'}</span>
            </button>
          </div>
          <pre className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 p-3.5 font-mono text-xs text-slate-200">
            <code>{curlCmd}</code>
          </pre>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Smartphone className="h-4 w-4 text-sky-600 shrink-0" />
              <span>3. После сборки на GitHub — установка подписанного APK и живой лог ADB</span>
            </div>
            <button
              type="button"
              onClick={() => void copyText(adbCmd, 'adb')}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 text-xs font-medium"
            >
              {copiedKey === 'adb' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'adb' ? 'Скопировано' : 'Копировать'}</span>
            </button>
          </div>
          <pre className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 p-3.5 font-mono text-xs text-sky-300">
            <code>{adbCmd}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
