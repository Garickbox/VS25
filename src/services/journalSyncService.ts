import { db, type JournalAttemptRecord } from './db';

/**
 * Клиент единого сервера электронного журнала PocketBase (один бинарник ~25 МБ на РФ VPS).
 * Офлайн-первичная очередь (Outbox): каждая оценка сохраняется локально с уникальным attemptId
 * и улетает на сервер при появлении сети без дублей.
 */

export async function recordJournalAttemptLocal(
  record: Omit<JournalAttemptRecord, 'syncStatus' | 'createdAt' | 'updatedAt'>
): Promise<JournalAttemptRecord> {
  const now = new Date().toISOString();
  const full: JournalAttemptRecord = {
    ...record,
    syncStatus: 'pending',
    createdAt: now,
    updatedAt: now,
  };
  await db.journal.put(full);
  return full;
}

export async function overrideJournalGrade(
  attemptId: string,
  newGrade: 2 | 3 | 4 | 5,
  teacherComment: string
): Promise<JournalAttemptRecord | null> {
  const existing = await db.journal.get(attemptId);
  if (!existing) return null;
  const updated: JournalAttemptRecord = {
    ...existing,
    finalGrade: newGrade,
    manualOverride: true,
    teacherComment: teacherComment.trim(),
    syncStatus: 'pending',
    updatedAt: new Date().toISOString(),
  };
  await db.journal.put(updated);
  return updated;
}

export async function syncJournalOutbox(
  pocketBaseUrl: string,
  pocketBaseToken = ''
): Promise<{ pushed: number; pulled: number; error?: string }> {
  const base = pocketBaseUrl.trim().replace(/\/+$/, '');
  if (!base) {
    return { pushed: 0, pulled: 0, error: 'Укажите адрес сервера PocketBase (на РФ VPS) в настройках.' };
  }

  const pending = await db.journal.where('syncStatus').anyOf('pending', 'failed').toArray();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (pocketBaseToken.trim()) {
    headers.Authorization = `Bearer ${pocketBaseToken.trim()}`;
  }

  let pushed = 0;
  for (const item of pending) {
    try {
      const resp = await fetch(`${base}/api/collections/journal_attempts/records`, {
        method: 'POST',
        headers,
        body: JSON.stringify(item),
      });
      if (resp.ok || resp.status === 409) {
        await db.journal.update(item.attemptId, {
          syncStatus: 'synced',
          updatedAt: new Date().toISOString(),
        });
        pushed += 1;
      } else {
        await db.journal.update(item.attemptId, { syncStatus: 'failed' });
      }
    } catch {
      await db.journal.update(item.attemptId, { syncStatus: 'failed' });
    }
  }

  let pulled = 0;
  try {
    const resp = await fetch(`${base}/api/collections/journal_attempts/records?perPage=200&sort=-createdAt`, {
      headers,
    });
    if (resp.ok) {
      const data = (await resp.json()) as { items?: JournalAttemptRecord[] };
      for (const remote of data.items ?? []) {
        if (!remote.attemptId) continue;
        const local = await db.journal.get(remote.attemptId);
        if (!local || new Date(remote.updatedAt) > new Date(local.updatedAt)) {
          await db.journal.put({ ...remote, syncStatus: 'synced' });
          pulled += 1;
        }
      }
    }
  } catch {
    // offline pull ignored gracefully
  }

  return { pushed, pulled };
}

export function exportJournalToCsv(rows: JournalAttemptRecord[]): string {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = [
    'Ученик',
    'Класс',
    'Урок',
    'Процент %',
    'Автооценка',
    'Итоговая оценка',
    'Ручная правка',
    'Задания',
    'Лаборатория',
    'Время (мин)',
    'Статус отправки',
    'Комментарий учителя',
    'Дата',
  ].join(';');

  const lines = rows.map((r) =>
    [
      esc(r.studentName),
      esc(r.studentClass),
      esc(r.lessonTitle),
      r.percent,
      r.autoGrade,
      r.finalGrade,
      r.manualOverride ? 'Да' : 'Нет',
      esc(`${r.solvedCount}/${r.totalTasks}`),
      r.labCompleted ? 'Выполнена' : 'Нет',
      Math.max(1, Math.round(r.timeSpentSec / 60)),
      r.syncStatus === 'synced' ? 'В базе' : r.syncStatus === 'failed' ? 'Ошибка сети' : 'В очереди',
      esc(r.teacherComment ?? ''),
      esc(new Date(r.createdAt).toLocaleString('ru-RU')),
    ].join(';')
  );

  // UTF-8 BOM для корректного открытия русских букв в Excel
  return `\uFEFF${header}\n${lines.join('\n')}`;
}

export async function seedDemoJournalIfEmpty(): Promise<void> {
  const count = await db.journal.count();
  if (count > 0) return;
  const now = Date.now();
  const demo: JournalAttemptRecord[] = [
    {
      attemptId: 'seed_1',
      studentName: 'Алексей Морозов',
      studentClass: '9А',
      lessonId: 'physics-momentum-film',
      lessonTitle: 'Закон сохранения импульса и реактивное движение',
      percent: 94,
      autoGrade: 5,
      finalGrade: 5,
      manualOverride: false,
      aiComment: 'Отличное объяснение отдачи при запуске ракеты и верная проверка размерности.',
      openAnswer: 'Потому что система «ракета + газы» замкнута: газы летят назад с большим импульсом, значит ракета получает равный импульс вперёд.',
      notebookSnippet: 'p = m·v; p₁ + p₂ = const; закон сохранения импульса работает в замкнутой системе.',
      solvedCount: 3,
      totalTasks: 3,
      labCompleted: true,
      timeSpentSec: 2340,
      syncStatus: 'pending',
      createdAt: new Date(now - 3600 * 1000 * 4).toISOString(),
      updatedAt: new Date(now - 3600 * 1000 * 4).toISOString(),
    },
    {
      attemptId: 'seed_2',
      studentName: 'Дарья Соколова',
      studentClass: '9А',
      lessonId: 'physics-momentum-film',
      lessonTitle: 'Закон сохранения импульса и реактивное движение',
      percent: 82,
      autoGrade: 4,
      finalGrade: 4,
      manualOverride: false,
      aiComment: 'Все задачи решены верно, в расчётной задаче понадобилась одна подсказка с переводом единиц.',
      openAnswer: 'Импульсы уравновешивают друг друга, поэтому при выходе газа корпус получает скорость в обратную сторону.',
      notebookSnippet: 'Суммарный импульс до взаимодействия равен суммарному импульсу после.',
      solvedCount: 3,
      totalTasks: 3,
      labCompleted: true,
      timeSpentSec: 2580,
      syncStatus: 'pending',
      createdAt: new Date(now - 3600 * 1000 * 9).toISOString(),
      updatedAt: new Date(now - 3600 * 1000 * 9).toISOString(),
    },
    {
      attemptId: 'seed_3',
      studentName: 'Максим Орлов',
      studentClass: '9А',
      lessonId: 'physics-ballistics-9',
      lessonTitle: 'Баллистика: движение под углом к горизонту',
      percent: 64,
      autoGrade: 3,
      finalGrade: 3,
      manualOverride: false,
      aiComment: 'Понял разложение скорости на оси, но перепутал время подъёма и полное время полёта.',
      openAnswer: 'По горизонтали скорость не меняется без трения воздуха.',
      notebookSnippet: 'H = v₀²·sin²α / (2g); L = v₀²·sin(2α) / g',
      solvedCount: 2,
      totalTasks: 3,
      labCompleted: false,
      timeSpentSec: 1860,
      syncStatus: 'pending',
      createdAt: new Date(now - 3600 * 1000 * 24).toISOString(),
      updatedAt: new Date(now - 3600 * 1000 * 24).toISOString(),
    },
  ];
  await db.journal.bulkPut(demo);
}
