import { useEffect, useState } from 'react';
import { OpenMAICPlayer } from './engine';
import { getAllLessons, type LessonEntry } from './lessons';
import { getCurrentProfile, logout, type Profile } from './services/profiles';
import { recordAttempt } from './services/progress';
import { ttsService } from './services/ttsService';
import { ProfilesScreen } from './screens/ProfilesScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { GenerateScreen } from './screens/GenerateScreen';
import { ProgressScreen } from './screens/ProgressScreen';
import { logger } from './services/logger';

type Screen = 'profiles' | 'catalog' | 'player' | 'settings' | 'generate' | 'progress';

export default function App() {
  const [profile, setProfile] = useState<Profile | null>(() => getCurrentProfile());
  const [screen, setScreen] = useState<Screen>(() => (getCurrentProfile() ? 'catalog' : 'profiles'));
  const [running, setRunning] = useState<LessonEntry | null>(null);
  const [lessons, setLessons] = useState<LessonEntry[]>(() => getAllLessons());

  useEffect(() => { logger.info('App', 'mounted'); }, []);
  useEffect(() => { logger.info('App', 'screen changed', screen); }, [screen]);

  useEffect(() => { void ttsService.warmup('irina'); }, []);
  useEffect(() => { if (screen === 'catalog') setLessons(getAllLessons()); }, [screen]);

  if (screen === 'profiles' || !profile) return <ProfilesScreen onEnter={(p) => { setProfile(p); setScreen('catalog'); }} />;
  if (screen === 'settings') return <SettingsScreen onBack={() => setScreen('catalog')} />;
  if (screen === 'generate') return <GenerateScreen onBack={() => setScreen('catalog')} onGenerated={() => setScreen('catalog')} />;
  if (screen === 'progress') return <ProgressScreen profile={profile} onBack={() => setScreen('catalog')} />;
  if (screen === 'player' && running) return (
    <OpenMAICPlayer
      lessonJson={running.json}
      onExit={() => { setRunning(null); setScreen('catalog'); }}
      onFinish={(c, t) => recordAttempt({ profileId: profile.id, lessonId: running.id, slidesCompleted: c, totalSlides: t, completedAt: Date.now() })}
    />
  );

  return (
    <div style={{ minHeight: '100vh', background: '#050818', color: '#e2e8f0', padding: 24 }}>
      <div style={{ maxWidth: 640, margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <h1 style={{ fontSize: 24, fontWeight: 800, background: 'linear-gradient(90deg,#22d3ee,#a78bfa)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>VS25 · Каталог</h1>
          <div style={{ fontSize: 12, color: '#94a3b8', textAlign: 'right' }}>{profile.name} · {profile.role === 'teacher' ? 'Учитель' : 'Ученик'}<br /><button onClick={() => { logout(); setProfile(null); setScreen('profiles'); }} style={{ background: 'none', border: 'none', color: '#22d3ee', cursor: 'pointer', fontSize: 11 }}>выйти</button></div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '12px 0' }}>
          <button onClick={() => setScreen('generate')} style={chip}>+ Сгенерировать</button>
          <button onClick={() => setScreen('progress')} style={chip}>Прогресс</button>
          <button onClick={() => setScreen('settings')} style={chip}>Настройки LLM</button>
        </div>
        {lessons.map((l) => (
          <div key={l.id} onClick={() => { setRunning(l); setScreen('player'); }} style={{ padding: 14, background: 'rgba(30,39,73,.6)', border: '1px solid rgba(99,116,168,.3)', borderRadius: 12, marginBottom: 8, cursor: 'pointer' }}>
            <div style={{ fontWeight: 700 }}>{l.title}</div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 3 }}>{l.subject} · {l.grade} кл. · {l.slidesCount} слайдов · {l.source}</div>
          </div>
        ))}
        {lessons.length === 0 && <div style={{ color: '#94a3b8', fontSize: 13 }}>Нет уроков.</div>}
      </div>
    </div>
  );
}
const chip: React.CSSProperties = { padding: '8px 12px', borderRadius: 999, background: 'rgba(34,211,238,.1)', border: '1px solid rgba(34,211,238,.4)', color: '#22d3ee', fontSize: 12, fontWeight: 700, cursor: 'pointer' };
