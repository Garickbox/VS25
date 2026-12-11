import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';

const SCRIPT_NAME = 'create_vs25.sh';
const TERMUX_CMD = 'bash "$(ls -t ~/storage/downloads/create_vs25*.sh | head -n 1)" ~/VS25';

export function PreviewLauncher() {
  const [downloadState, setDownloadState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [downloadError, setDownloadError] = useState('');
  const [copied, setCopied] = useState(false);

  async function handleDownload() {
    setDownloadState('loading');
    setDownloadError('');
    try {
      const res = await fetch(`/${SCRIPT_NAME}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (!text.startsWith('#!/usr/bin/env bash')) {
        throw new Error('Неверный формат файла');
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
      window.setTimeout(() => setDownloadState('idle'), 2000);
    } catch (err) {
      setDownloadState('error');
      setDownloadError(err instanceof Error ? err.message : 'Ошибка скачивания');
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(TERMUX_CMD);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = TERMUX_CMD;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4">
        <div className="space-y-1">
          <h1 className="text-lg font-bold tracking-tight">VS25 · Сборка для Termux</h1>
          <p className="text-xs text-slate-400">
            В браузере показаны только кнопки выгрузки. На Android откроется само приложение VS25.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleDownload()}
          disabled={downloadState === 'loading'}
          className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
        >
          {downloadState === 'done' ? <Check className="h-4 w-4" /> : <Download className="h-4 w-4" />}
          <span>
            {downloadState === 'loading'
              ? 'Загрузка...'
              : downloadState === 'done'
                ? 'create_vs25.sh скачан'
                : 'Скачать create_vs25.sh'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void handleCopy()}
          className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 text-sm font-semibold text-slate-100 hover:bg-slate-700"
        >
          {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
          <span>{copied ? 'Код для Termux скопирован' : 'Копировать код для Termux'}</span>
        </button>

        {downloadError && (
          <div className="rounded-lg border border-red-800 bg-red-950/50 px-3 py-2 text-xs text-red-200">
            {downloadError}
          </div>
        )}

        <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
          <code>{TERMUX_CMD}</code>
        </pre>
      </div>
    </div>
  );
}
