import { useCallback, useEffect, useState } from 'react';
import { OpenMAICPlayer } from './engine';
import type { LessonEntry } from './lessons';
import { getCurrentProfile, type Profile } from './services/profiles';
import { recordAttempt } from './services/progress';
import { ttsService } from './services/ttsService';
import { logger } from './services/logger';
import { ProfilesScreen } from './screens/ProfilesScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { GenerateScreen } from './screens/GenerateScreen';
import { ProgressScreen } from './screens/ProgressScreen';
import { CatalogScreen } from './screens/CatalogScreen';

type Screen = 'profiles' | 'catalog' | 'player' | 'settings' | 'generate' | 'progress';

export default function App() {
  const [profile, setProfile] = useState<Profile | null>(() => getCurrentProfile());
  const [screen, setScreen] = useState<Screen>(() => (getCurrentProfile() ? 'catalog' : 'profiles'));
  const [running, setRunning] = useState<LessonEntry | null>(null);

  const handleFinish = useCallback((c: number, t: number) => {
    if (!profile || !running) return;
    recordAttempt({ profileId: profile.id, lessonId: running.id, slidesCompleted: c, totalSlides: t, completedAt: Date.now() });
  }, [profile, running]);

  useEffect(() => { void ttsService.warmup('irina'); logger.info('App', 'mounted'); }, []);

  if (screen === 'profiles' || !profile) return <ProfilesScreen onEnter={(p) => { setProfile(p); setScreen('catalog'); }} />;
  if (screen === 'settings') return <SettingsScreen onBack={() => setScreen('catalog')} />;
  if (screen === 'generate') return <GenerateScreen onBack={() => setScreen('catalog')} onGenerated={() => setScreen('catalog')} />;
  if (screen === 'progress') return <ProgressScreen profile={profile} onBack={() => setScreen('catalog')} />;
  if (screen === 'player' && running) return (
    <OpenMAICPlayer
      lessonJson={running.json}
      mode={profile.role === 'teacher' ? 'teacher' : 'student'}
      onExit={() => { setRunning(null); setScreen('catalog'); }}
      onFinish={handleFinish}
    />
  );

  return (
    <CatalogScreen
      profile={profile}
      onRun={(l) => { setRunning(l); setScreen('player'); }}
      onGenerate={() => setScreen('generate')}
      onProgress={() => setScreen('progress')}
      onSettings={() => setScreen('settings')}
      onLogout={() => { setProfile(null); setScreen('profiles'); }}
    />
  );
}
