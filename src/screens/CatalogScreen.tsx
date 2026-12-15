import { useEffect, useState } from 'react';
import { getAllLessons, type LessonEntry } from '../lessons';
import { logout, type Profile } from '../services/profiles';
import { unlockAudio } from '../engine/core/executor';

interface Props {
  profile: Profile;
  onRun: (l: LessonEntry) => void;
  onGenerate: () => void;
  onProgress: () => void;
  onSettings: () => void;
  onLogout: () => void;
}

export function CatalogScreen({ profile, onRun, onGenerate, onProgress, onSettings, onLogout }: Props) {
  const [lessons, setLessons] = useState<LessonEntry[]>(() => getAllLessons());
  useEffect(() => { setLessons(getAllLessons()); }, []);
  const isTeacher = profile.role === 'teacher';

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', padding: 20 }}>
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 12, color: '#94a3b8' }}>Привет, {profile.name}</div>
            <h1 style={{ fontSize: 26, fontWeight: 800, background: 'linear-gradient(90deg,#22d3ee,#a78bfa)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
              {isTeacher ? 'Каталог · учитель' : 'Мои уроки'}
            </h1>
          </div>
          <button onClick={() => { logout(); onLogout(); }} style={ghost}>выйти</button>
        </div>

        {isTeacher && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
            <button onClick={onGenerate} style={chip}>+ Сгенерировать</button>
            <button onClick={onProgress} style={chip}>Прогресс</button>
            <button onClick={onSettings} style={chip}>Настройки LLM</button>
          </div>
        )}

        {lessons.map((l) => (
          <div key={l.id} onClick={() => { unlockAudio(); onRun(l); }} style={{ padding: 16, background: 'rgba(30,39,73,.6)', border: '1px solid rgba(99,116,168,.3)', borderRadius: 14, marginBottom: 10, cursor: 'pointer' }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{l.title}</div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>{l.subject} · {l.grade} кл. · {l.slidesCount} слайдов · {l.source}</div>
          </div>
        ))}
        {lessons.length === 0 && <div style={{ color: '#94a3b8', fontSize: 13 }}>Нет уроков.</div>}
      </div>
    </div>
  );
}

const ghost: React.CSSProperties = { padding: '8px 14px', borderRadius: 10, background: 'transparent', border: '1px solid rgba(99,116,168,.3)', color: '#e2e8f0', cursor: 'pointer', fontSize: 12 };
const chip: React.CSSProperties = { padding: '8px 12px', borderRadius: 999, background: 'rgba(34,211,238,.1)', border: '1px solid rgba(34,211,238,.4)', color: '#22d3ee', fontSize: 12, fontWeight: 700, cursor: 'pointer' };
