import { useCallback, useEffect, useState } from 'react';
import { OpenMAICPlayer } from './engine';
import { MoviePlayer } from './engine/video/MoviePlayer';
import type { VideoInteractivityStats } from './engine/video/interactivityScore';
import { isVideoLesson } from './engine/video/videoSchema';
import type { LessonEntry } from './lessons';
import { getCurrentProfile, type Profile } from './services/profiles';
import { recordAttempt } from './services/progress';
import { ttsService } from './services/ttsService';
import { hydrateSecureSettings, loadTtsSettings } from './services/settings';
import { logger } from './services/logger';
import { ProfilesScreen } from './screens/ProfilesScreen';
import { SettingsScreen, type SettingsTab } from './screens/SettingsScreen';
import { GenerateScreen } from './screens/GenerateScreen';
import { ProgressScreen } from './screens/ProgressScreen';
import { CatalogScreen } from './screens/CatalogScreen';

type Screen = 'profiles' | 'catalog' | 'player' | 'settings' | 'generate' | 'progress';

export default function App() {
  const [profile, setProfile] = useState<Profile | null>(() => getCurrentProfile());
  const [screen, setScreen] = useState<Screen>(() => (getCurrentProfile() ? 'catalog' : 'profiles'));
  const [running, setRunning] = useState<LessonEntry | null>(null);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('sound');

  const handleFinish = useCallback((c: number, t: number) => {
    if (!profile || !running) return;
    recordAttempt({ profileId: profile.id, lessonId: running.id, slidesCompleted: c, totalSlides: t, completedAt: Date.now() });
  }, [profile, running]);

  const handleVideoFinish = useCallback((scorePct: number, completed: number, total: number, stats?: VideoInteractivityStats) => {
    if (!profile || !running) return;
    const grade = scorePct >= 90 ? 5 : scorePct >= 72 ? 4 : scorePct >= 50 ? 3 : 2;
    recordAttempt({
      profileId: profile.id,
      lessonId: running.id,
      slidesCompleted: completed,
      totalSlides: total,
      grade,
      completedAt: Date.now(),
      scorePct,
      quizTotal: stats?.quizTotal,
      quizCorrect: stats?.quizCorrect,
      tfTotal: stats?.tfTotal,
      tfCorrect: stats?.tfCorrect,
      numericTotal: stats?.numericTotal,
      numericCorrect: stats?.numericCorrect,
      boardsDone: stats?.boardsDone,
      boardsTotal: stats?.boardsTotal,
      notesDone: stats?.notesDone,
      notesTotal: stats?.notesTotal,
      interactiveDone: completed,
      interactiveTotal: total,
    });
  }, [profile, running]);

  useEffect(() => {
    const initialTts = loadTtsSettings();
    void ttsService.warmup(initialTts.voiceId, false);
    void hydrateSecureSettings().catch(() => undefined);
    logger.info('App', 'mounted (video-v1 engine)');
  }, []);

  if (screen === 'profiles' || !profile) return <ProfilesScreen onEnter={(p) => { setProfile(p); setScreen('catalog'); }} />;
  if (screen === 'settings') return <SettingsScreen initialTab={settingsTab} onBack={() => setScreen('catalog')} />;
  if (screen === 'generate') return <GenerateScreen onBack={() => setScreen('catalog')} onGenerated={() => setScreen('catalog')} />;
  if (screen === 'progress') return <ProgressScreen profile={profile} onBack={() => setScreen('catalog')} />;

  if (screen === 'player' && running) {
    if (isVideoLesson(running.json)) {
      return (
        <MoviePlayer
          lesson={running.json}
          onExit={() => { setRunning(null); setScreen('catalog'); }}
          onFinish={handleVideoFinish}
        />
      );
    }
    return (
      <OpenMAICPlayer
        lessonJson={running.json}
        mode={profile.role === 'teacher' ? 'teacher' : 'student'}
        onExit={() => { setRunning(null); setScreen('catalog'); }}
        onFinish={handleFinish}
      />
    );
  }

  return (
    <CatalogScreen
      profile={profile}
      onRun={(l) => { setRunning(l); setScreen('player'); }}
      onGenerate={() => setGenerateOrCatalog(setScreen)}
      onProgress={() => setScreen('progress')}
      onSettings={(tab) => { setSettingsTab(tab ?? 'sound'); setScreen('settings'); }}
      onLogout={() => { setProfile(null); setScreen('profiles'); }}
    />
  );
}

function setGenerateOrCatalog(setScreen: (s: Screen) => void) {
  setScreen('generate');
}
