import { useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import { db, type JournalAttemptRecord } from '../../services/db';
import { downloadBlob } from '../../services/folderPackService';
import {
  exportJournalToCsv,
  overrideJournalGrade,
  syncJournalOutbox,
} from '../../services/journalSyncService';
import { useAppStore } from '../../store/useAppStore';

export function ElectronicJournalView() {
  const settings = useAppStore((s) => s.settings);
  const [rows, setRows] = useState<JournalAttemptRecord[]>([]);
  const [classFilter, setClassFilter] = useState('all');
  const [selected, setSelected] = useState<JournalAttemptRecord | null>(null);
  const [editGrade, setEditGrade] = useState<2 | 3 | 4 | 5>(5);
  const [editComment, setEditComment] = useState('');
  const [syncMsg, setSyncMsg] = useState('');
  const [syncing, setSyncing] = useState(false);

  const loadRows = async () => {
    const all = await db.journal.orderBy('createdAt').reverse().toArray();
    setRows(all);
  };

  useEffect(() => {
    void loadRows();
  }, []);

  const classes = useMemo(
    () => Array.from(new Set(rows.map((r) => r.studentClass))).sort(),
    [rows]
  );

  const filtered = useMemo(
    () => (classFilter === 'all' ? rows : rows.filter((r) => r.studentClass === classFilter)),
    [rows, classFilter]
  );

  const avgGrade = useMemo(() => {
    if (filtered.length === 0) return '—';
    return (filtered.reduce((a, r) => a + r.finalGrade, 0) / filtered.length).toFixed(2);
  }, [filtered]);

  const pendingCount = useMemo(
    () => rows.filter((r) => r.syncStatus !== 'synced').length,
    [rows]
  );

  const handleExportCsv = async () => {
    const csv = exportJournalToCsv(filtered);
    await downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `vs25_journal_${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const handleSync = async () => {
    setSyncing(true);
    const res = await syncJournalOutbox(settings.pocketBaseUrl, settings.pocketBaseToken);
    await loadRows();
    setSyncing(false);
    setSyncMsg(res.error ?? `Синхронизация: отправлено ${res.pushed}, получено ${res.pulled}.`);
  };

  const handleSaveOverride = async () => {
    if (!selected) return;
    const updated = await overrideJournalGrade(selected.attemptId, editGrade, editComment);
    if (updated) {
      setSelected(updated);
      await loadRows();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Электронный журнал</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            Записей: {filtered.length} · Средний балл: {avgGrade} · В очереди отправки: {pendingCount}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs"
          >
            <option value="all">Все классы</option>
            {classes.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSync()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>Синхронизировать (PocketBase)</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Экспорт CSV</span>
          </button>
        </div>
      </div>

      {syncMsg && <div className="text-xs text-slate-600 dark:text-slate-300">{syncMsg}</div>}

      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
            <tr>
              <th className="px-4 py-3 font-medium">Ученик</th>
              <th className="px-4 py-3 font-medium">Класс</th>
              <th className="px-4 py-3 font-medium">Урок</th>
              <th className="px-4 py-3 font-medium">Задания</th>
              <th className="px-4 py-3 font-medium">Балл</th>
              <th className="px-4 py-3 font-medium">Оценка</th>
              <th className="px-4 py-3 font-medium">Синхронизация</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                  Оценок пока нет. Пройдите урок-фильм и сохраните развёрнутый ответ — запись появится здесь автоматически.
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr
                  key={r.attemptId}
                  onClick={() => {
                    setSelected(r);
                    setEditGrade(r.finalGrade);
                    setEditComment(r.teacherComment ?? '');
                  }}
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                >
                  <td className="px-4 py-3 font-medium">{r.studentName}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">{r.studentClass}</td>
                  <td className="px-4 py-3 max-w-xs truncate">{r.lessonTitle}</td>
                  <td className="px-4 py-3 font-mono tabular-nums">
                    {r.solvedCount}/{r.totalTasks} · {r.labCompleted ? 'лаба ✓' : 'без лабы'}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums">{r.percent}%</td>
                  <td className="px-4 py-3 font-mono font-semibold tabular-nums">
                    {r.finalGrade} {r.manualOverride ? '(испр.)' : ''}
                  </td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                    {r.syncStatus === 'synced' ? 'В базе сервера' : r.syncStatus === 'failed' ? 'Ошибка сети' : 'В очереди Outbox'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Attempt detail drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
          <div className="h-full w-full max-w-md overflow-y-auto border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5 text-xs">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-base font-semibold">{selected.studentName}</h2>
                <div className="text-slate-500">
                  {selected.studentClass} · {selected.lessonTitle}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Закрыть карточку"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selected.openAnswer && (
              <div className="space-y-1">
                <div className="font-semibold">Развёрнутый ответ ученика</div>
                <p className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3 leading-relaxed">{selected.openAnswer}</p>
              </div>
            )}

            {selected.aiComment && (
              <div className="space-y-1">
                <div className="font-semibold">Комментарий по рубрике</div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{selected.aiComment}</p>
              </div>
            )}

            {selected.notebookSnippet && (
              <div className="space-y-1">
                <div className="font-semibold">Выписка из конспекта</div>
                <p className="rounded-lg bg-slate-50 dark:bg-slate-950 p-3 leading-relaxed text-slate-600 dark:text-slate-300">
                  {selected.notebookSnippet}
                </p>
              </div>
            )}

            <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
              <div className="font-semibold">Ручная корректировка оценки учителем</div>
              <div className="flex gap-2">
                {([2, 3, 4, 5] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setEditGrade(g)}
                    className={`flex-1 min-h-[40px] rounded-lg border font-mono font-semibold ${
                      editGrade === g
                        ? 'border-sky-600 bg-sky-600 text-white'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={editComment}
                onChange={(e) => setEditComment(e.target.value)}
                placeholder="Комментарий учителя..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent p-2.5"
              />
              <button
                type="button"
                onClick={() => void handleSaveOverride()}
                className="w-full min-h-[42px] rounded-lg bg-emerald-600 font-semibold text-white hover:bg-emerald-500"
              >
                Сохранить оценку
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
