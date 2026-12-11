import { useEffect, useState } from 'react';
import { attemptsForProfile } from '../services/progress';
import { getAllLessons } from '../lessons';
import type { Profile } from '../services/profiles';

export function ProgressScreen({ profile, onBack }: { profile: Profile; onBack: () => void }) {
  const [rows, setRows] = useState<Array<{ lesson: string; done: number; total: number; date: string }>>([]);

  useEffect(() => {
    const attempts = attemptsForProfile(profile.id);
    const lessons = getAllLessons();
    setRows(attempts.map((a) => ({
      lesson: lessons.find((l) => l.id === a.lessonId)?.title ?? a.lessonId,
      done: a.slidesCompleted, total: a.totalSlides,
      date: new Date(a.completedAt).toLocaleString('ru-RU'),
    })));
  }, [profile.id]);

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', padding: 24 }}>
      <div style={{ maxWidth: 520, margin: '0 auto' }}>
        <button onClick={onBack} style={btnGhost}>← Назад</button>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: '14px 0' }}>Прогресс · {profile.name}</h1>
        {rows.length === 0 && <div style={{ color: '#94a3b8', fontSize: 13 }}>Пока пусто. Пройди урок — появится запись.</div>}
        {rows.map((r, i) => (
          <div key={i} style={{ padding: 12, background: 'rgba(30,39,73,.6)', border: '1px solid rgba(99,116,168,.3)', borderRadius: 10, marginBottom: 8 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{r.lesson}</div>
            <div style={{ fontSize: 12, color: '#94a3b8' }}>{r.done}/{r.total} слайдов · {r.date}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

const btnGhost: React.CSSProperties = { padding: '8px 14px', borderRadius: 10, background: 'transparent', border: '1px solid rgba(99,116,168,.3)', color: '#e2e8f0', cursor: 'pointer' };
