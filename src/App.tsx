import { useCallback, useEffect, useState } from 'react';
import { OpenMAICPlayer } from './engine';
import type { LessonEntry } from './lessons';
import { getCurrentProfile, type Profile } from './services/profiles';
import { recordAttempt } from './services/progress';
import { ttsService } from './services/ttsService';
import { hydrateSecureSettings, loadTtsSettings } from './services/settings';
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

  useEffect(() => {
    // Pull LLM keys out of the native encrypted store first (Android), then
    // warm the configured voice so the first phrase has no synth cold start.
    // Warm the TTS voice immediately in parallel with secure-settings hydration:
    // model load + test phrase synthesis must not wait behind the settings store.
    const initialTts = loadTtsSettings();
    void ttsService.warmup(initialTts.voiceId, initialTts.deHiss);
    void hydrateSecureSettings()
      .catch(() => undefined)
      .finally(() => {
        const tts = loadTtsSettings();
        if (tts.voiceId !== initialTts.voiceId || tts.deHiss !== initialTts.deHiss) {
          void ttsService.warmup(tts.voiceId, tts.deHiss);
        }
      });
    logger.info('App', 'mounted');
  }, []);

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
