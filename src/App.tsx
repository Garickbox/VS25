import { useEffect, useState } from 'react';
import { FilmCatalogView } from './components/catalog/FilmCatalogView';
import { ElectronicJournalView } from './components/journal/ElectronicJournalView';
import { LessonFilmPlayer } from './components/LessonFilmPlayer';
import { LessonPlayer } from './components/LessonPlayer';
import { SystemVoiceModal } from './components/modals/SystemVoiceModal';
import { PlatformSettingsView } from './components/settings/PlatformSettingsView';
import { LessonStudioView } from './components/studio/LessonStudioView';
import { MOMENTUM_LESSON_FILM } from './data/momentumLessonFilm';
import { db, type StoredCachedSim } from './services/db';
import { useAppStore } from './store/useAppStore';

type MainTab = 'catalog' | 'studio' | 'journal' | 'settings' | 'film' | 'classic';

const LESSON_FILMS = [MOMENTUM_LESSON_FILM];

export default function App() {
  const init = useAppStore((s) => s.init);
  const lessons = useAppStore((s) => s.lessons);
  const settings = useAppStore((s) => s.settings);
  const notice = useAppStore((s) => s.notice);
  const clearNotice = useAppStore((s) => s.clearNotice);
  const updateAppSettings = useAppStore((s) => s.updateAppSettings);

  const [tab, setTab] = useState<MainTab>('catalog');
  const [activeFilmId, setActiveFilmId] = useState<string | null>(null);
  const [activeClassicId, setActiveClassicId] = useState<string | null>(null);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [cachedSims, setCachedSims] = useState<StoredCachedSim[]>([]);

  const reloadSims = async () => {
    const sims = await db.sims.toArray();
    setCachedSims(sims);
  };

  useEffect(() => {
    void init();
    void reloadSims();
  }, [init]);

  const activeFilm = LESSON_FILMS.find((f) => f.id === activeFilmId) ?? null;
  const activeClassic = lessons.find((l) => l.id === activeClassicId) ?? null;

  if (tab === 'classic' && activeClassic) {
    return (
      <LessonPlayer
        lesson={activeClassic}
        onExit={() => {
          setActiveClassicId(null);
          setTab('catalog');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setTab('catalog')}
            className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            VS25
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {(
              [
                ['catalog', 'Каталог'],
                ['studio', 'Студия'],
                ['journal', 'Журнал'],
                ['settings', 'Настройки'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`transition-colors whitespace-nowrap shrink-0 ${
                  tab === id || (tab === 'film' && id === 'catalog')
                    ? 'text-slate-900 dark:text-white underline underline-offset-8 decoration-sky-600 decoration-2'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setTab('studio')}
              className="min-h-[40px] rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0"
            >
              Создать урок
            </button>
          </div>
        </div>
      </header>

      {/* Mobile bottom nav for small screens */}
      <div className="md:hidden sticky top-16 z-20 flex border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2 overflow-x-auto">
        {(
          [
            ['catalog', 'Каталог'],
            ['studio', 'Студия'],
            ['journal', 'Журнал'],
            ['settings', 'Настройки'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              tab === id ? 'text-sky-600 dark:text-sky-400' : 'text-slate-500'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {notice && (
          <div
            className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-medium ${
              notice.kind === 'error'
                ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-900 dark:text-red-200'
                : 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200'
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={clearNotice} className="underline whitespace-nowrap shrink-0">
              Скрыть
            </button>
          </div>
        )}

        {tab === 'catalog' && (
          <FilmCatalogView
            films={LESSON_FILMS}
            classicLessons={lessons}
            onOpenFilm={(id) => {
              setActiveFilmId(id);
              setTab('film');
            }}
            onOpenClassicLesson={(id) => {
              setActiveClassicId(id);
              setTab('classic');
            }}
            onOpenStudio={() => setTab('studio')}
            onOpenSettings={() => setTab('settings')}
          />
        )}

        {tab === 'film' && activeFilm && (
          <LessonFilmPlayer
            film={activeFilm}
            cachedSims={cachedSims}
            onExit={() => setTab('catalog')}
            onOpenVoiceSettings={() => setVoiceModalOpen(true)}
            onJournalSaved={() => void reloadSims()}
          />
        )}

        {tab === 'studio' && <LessonStudioView />}
        {tab === 'journal' && <ElectronicJournalView />}
        {tab === 'settings' && (
          <PlatformSettingsView
            cachedSims={cachedSims}
            onReloadSims={reloadSims}
            onOpenVoiceModal={() => setVoiceModalOpen(true)}
          />
        )}
      </main>

      {voiceModalOpen && (
        <SystemVoiceModal
          enginePackage={settings.ttsEnginePackage}
          voiceId={settings.voiceId}
          speechRate={settings.speechRate}
          pitchSemitones={settings.pitchSemitones}
          onChange={(patch) => void updateAppSettings(patch)}
          onClose={() => setVoiceModalOpen(false)}
        />
      )}
    </div>
  );
}
