import { useState } from 'react';
import { attemptsForProfile, autoGrade, listAttempts, updateAttemptGrade, type Attempt } from '../services/progress';
import { listProfiles, type Profile } from '../services/profiles';
import { getAllLessons } from '../lessons';
import { exportJournalCsv, syncJournalToPocketBase } from '../services/journalSyncService';

export function ProgressScreen({ profile, onBack }: { profile: Profile; onBack: () => void }) {
  const isTeacher = profile.role === 'teacher';
  const [attempts, setAttempts] = useState<Attempt[]>(() => (isTeacher ? listAttempts() : attemptsForProfile(profile.id)));
  const [status, setStatus] = useState('');
  const lessons = new Map(getAllLessons().map((l) => [l.id, l.title]));
  const profiles = new Map(listProfiles().map((p) => [p.id, p]));

  const reload = () => setAttempts(isTeacher ? listAttempts() : attemptsForProfile(profile.id));

  async function sync() {
    setStatus('Синхронизация с PocketBase…');
    try {
      const r = await syncJournalToPocketBase();
      reload();
      setStatus(`Отправлено: ${r.pushed}${r.failed ? `, ошибок: ${r.failed}` : ''}`);
    } catch (e) { setStatus(e instanceof Error ? e.message : String(e)); }
  }

  function changeGrade(a: Attempt, grade: 2 | 3 | 4 | 5) {
    updateAttemptGrade(a.profileId, a.lessonId, grade, a.teacherComment ?? '');
    reload();
  }

  function changeComment(a: Attempt, comment: string) {
    updateAttemptGrade(a.profileId, a.lessonId, a.grade ?? autoGrade(a.slidesCompleted, a.totalSlides), comment);
    reload();
  }

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', padding: 20, overflowY: 'auto' }}>
      <div style={{ maxWidth: 680, margin: '0 auto', paddingBottom: 40 }}>
        <button onClick={onBack} style={ghost}>← Назад</button>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, margin: '14px 0' }}>
          <h1 style={{ fontSize: 22, fontWeight: 800 }}>{isTeacher ? 'Электронный журнал' : `Мои оценки · ${profile.name}`}</h1>
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => void sync()} style={chip}>Синхронизировать</button>
            {isTeacher && <button onClick={() => exportJournalCsv(attempts)} style={ghost}>CSV для Excel</button>}
          </div>
        </div>

        {status && <div style={{ marginBottom: 12, fontSize: 12, color: '#a5f3fc' }}>{status}</div>}
        {attempts.length === 0 && <div style={{ color: '#94a3b8', fontSize: 13 }}>Записей пока нет.</div>}

        {attempts.map((a) => {
          const st = profiles.get(a.profileId);
          const grade = a.grade ?? autoGrade(a.slidesCompleted, a.totalSlides);
          return (
            <div key={`${a.profileId}:${a.lessonId}`} style={{ padding: 14, background: 'rgba(30,39,73,.6)', border: '1px solid rgba(99,116,168,.3)', borderRadius: 12, marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{lessons.get(a.lessonId) ?? a.lessonId}</div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                    {isTeacher ? `${st?.name ?? a.profileId} · ` : ''}{a.slidesCompleted}/{a.totalSlides} {a.scorePct !== undefined ? 'интерактивов' : 'сл.'} · {new Date(a.completedAt).toLocaleString('ru-RU')} · {a.synced ? 'в базе' : 'локально'}
                  </div>
                  {a.scorePct !== undefined && (
                    <div style={{ fontSize: 12, color: '#7dd3fc', marginTop: 3 }}>
                      Результат: {a.scorePct}%{a.quizTotal ? ` · тесты ${a.quizCorrect ?? 0}/${a.quizTotal}` : ''}{a.tfTotal ? ` · верно/неверно ${a.tfCorrect ?? 0}/${a.tfTotal}` : ''}{a.numericTotal ? ` · задачи-ввод ${a.numericCorrect ?? 0}/${a.numericTotal}` : ''}{a.boardsTotal ? ` · доска ${a.boardsDone ?? 0}/${a.boardsTotal}` : ''}{a.notesTotal ? ` · конспекты ${a.notesDone ?? 0}/${a.notesTotal}` : ''}
                    </div>
                  )}
                </div>
                <div style={{ fontWeight: 800, fontSize: 18, color: grade >= 4 ? '#34d399' : grade === 3 ? '#fbbf24' : '#f87171' }}>
                  {grade}
                </div>
              </div>
              {isTeacher && (
                <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  {([2, 3, 4, 5] as const).map((g) => (
                    <button key={g} onClick={() => changeGrade(a, g)} style={{
                      padding: '4px 10px', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer',
                      background: grade === g ? 'rgba(34,211,238,.2)' : 'transparent',
                      border: `1px solid ${grade === g ? '#22d3ee' : 'rgba(99,116,168,.35)'}`,
                      color: grade === g ? '#22d3ee' : '#cbd5e1',
                    }}>{g}</button>
                  ))}
                  <input
                    defaultValue={a.teacherComment ?? ''}
                    onBlur={(e) => changeComment(a, e.target.value)}
                    placeholder="Комментарий учителя…"
                    style={{ flex: 1, minWidth: 160, padding: '6px 10px', borderRadius: 8, background: '#0f172a', border: '1px solid rgba(99,116,168,.3)', color: '#fff', fontSize: 12 }}
                  />
                </div>
              )}
              {!isTeacher && a.teacherComment && (
                <div style={{ marginTop: 8, fontSize: 12, color: '#cbd5e1' }}>Учитель: {a.teacherComment}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const ghost: React.CSSProperties = { padding: '8px 14px', borderRadius: 10, background: 'transparent', border: '1px solid rgba(99,116,168,.35)', color: '#e2e8f0', cursor: 'pointer', fontSize: 12 };
const chip: React.CSSProperties = { padding: '8px 12px', borderRadius: 10, background: 'rgba(34,211,238,.12)', border: '1px solid rgba(34,211,238,.4)', color: '#22d3ee', fontSize: 12, fontWeight: 700, cursor: 'pointer' };
