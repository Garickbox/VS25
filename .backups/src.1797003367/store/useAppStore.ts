import { create } from 'zustand';
import { BUILTIN_LESSONS } from '../data/lessons';
import type { StepProgressRecord } from '../engine/grader';
import type { Lesson } from '../engine/schema';
import {
  DEFAULT_SETTINGS,
  db,
  getOrCreateSettings,
  updateSettings,
  type AppSettingsRecord,
  type StoredLessonProgress,
} from '../services/db';
import { syncLessonsFromGithub } from '../services/githubSync';
import type { TtsVoiceId } from '../services/nativeBridge';

export type AppView = 'catalog' | 'progress' | 'teacher' | 'player';

interface VS25Store {
  initialized: boolean;
  view: AppView;
  lessons: Lesson[];
  progressMap: Record<string, StoredLessonProgress>;
  settings: AppSettingsRecord;
  activeLessonId: string | null;
  teacherUnlocked: boolean;
  syncing: boolean;
  notice: { kind: 'info' | 'error'; text: string } | null;

  init: () => Promise<void>;
  setView: (view: AppView) => void;
  openLesson: (lessonId: string) => void;
  setTeacherUnlocked: (unlocked: boolean) => void;
  clearNotice: () => void;
  showNotice: (kind: 'info' | 'error', text: string) => void;

  saveStepProgress: (
    lessonId: string,
    stepIndex: number,
    record: StepProgressRecord
  ) => Promise<void>;
  setLastStepIndex: (lessonId: string, stepIndex: number) => Promise<void>;
  resetLessonProgress: (lessonId: string) => Promise<void>;

  updateAppSettings: (patch: Partial<Omit<AppSettingsRecord, 'id'>>) => Promise<void>;
  setVoice: (voiceId: TtsVoiceId) => Promise<void>;
  setSpeechRate: (rate: number) => Promise<void>;
  updateVoiceTuning: (patch: {
    voiceId?: TtsVoiceId;
    speechRate?: number;
    pitchSemitones?: number;
    timbre?: number;
    deHiss?: boolean;
  }) => Promise<void>;
  toggleTheme: () => Promise<void>;

  saveLocalLesson: (lesson: Lesson) => Promise<void>;
  syncGithub: () => Promise<void>;
  reloadFromDb: () => Promise<void>;
}

function mergeLessons(custom: Lesson[]): Lesson[] {
  const byId = new Map<string, Lesson>();
  for (const l of BUILTIN_LESSONS) {
    byId.set(l.id, l);
  }
  for (const l of custom) {
    byId.set(l.id, l);
  }
  return Array.from(byId.values());
}

export const useAppStore = create<VS25Store>((set, get) => ({
  initialized: false,
  view: 'catalog',
  lessons: BUILTIN_LESSONS,
  progressMap: {},
  settings: DEFAULT_SETTINGS,
  activeLessonId: null,
  teacherUnlocked: false,
  syncing: false,
  notice: null,

  init: async () => {
    try {
      const settings = await getOrCreateSettings();
      applyThemeClass(settings.theme);
      const customRows = await db.lessons.toArray();
      const progressRows = await db.progress.toArray();

      const progressMap: Record<string, StoredLessonProgress> = {};
      for (const row of progressRows) {
        progressMap[row.lessonId] = row;
      }

      set({
        initialized: true,
        settings,
        lessons: mergeLessons(customRows.map((r) => r.lesson)),
        progressMap,
      });
    } catch {
      set({ initialized: true });
    }
  },

  setView: (view) => set({ view }),

  openLesson: (lessonId) =>
    set({
      activeLessonId: lessonId,
      view: 'player',
    }),

  setTeacherUnlocked: (unlocked) => set({ teacherUnlocked: unlocked }),

  clearNotice: () => set({ notice: null }),
  showNotice: (kind, text) => set({ notice: { kind, text } }),

  saveStepProgress: async (lessonId, stepIndex, record) => {
    const existing = get().progressMap[lessonId] ?? {
      lessonId,
      lastStepIndex: stepIndex,
      steps: {},
      updatedAt: new Date().toISOString(),
    };
    const next: StoredLessonProgress = {
      lessonId,
      lastStepIndex: stepIndex,
      steps: {
        ...existing.steps,
        [record.stepId]: record,
      },
      updatedAt: new Date().toISOString(),
    };
    await db.progress.put(next);
    set((state) => ({
      progressMap: {
        ...state.progressMap,
        [lessonId]: next,
      },
    }));
  },

  setLastStepIndex: async (lessonId, stepIndex) => {
    const existing = get().progressMap[lessonId] ?? {
      lessonId,
      lastStepIndex: stepIndex,
      steps: {},
      updatedAt: new Date().toISOString(),
    };
    const next: StoredLessonProgress = {
      ...existing,
      lastStepIndex: stepIndex,
      updatedAt: new Date().toISOString(),
    };
    await db.progress.put(next);
    set((state) => ({
      progressMap: {
        ...state.progressMap,
        [lessonId]: next,
      },
    }));
  },

  resetLessonProgress: async (lessonId) => {
    await db.progress.delete(lessonId);
    set((state) => {
      const copy = { ...state.progressMap };
      delete copy[lessonId];
      return { progressMap: copy };
    });
  },

  updateAppSettings: async (patch) => {
    const updated = await updateSettings(patch);
    if (patch.theme) applyThemeClass(updated.theme);
    set({ settings: updated });
  },

  setVoice: async (voiceId) => {
    const updated = await updateSettings({ voiceId });
    set({ settings: updated });
  },

  setSpeechRate: async (rate) => {
    const clamped = Math.max(0.7, Math.min(1.5, Math.round(rate * 100) / 100));
    const updated = await updateSettings({ speechRate: clamped });
    set({ settings: updated });
  },

  updateVoiceTuning: async (patch) => {
    const safePatch: Partial<Omit<AppSettingsRecord, 'id'>> = {};
    if (patch.voiceId !== undefined) safePatch.voiceId = patch.voiceId;
    if (patch.speechRate !== undefined) {
      safePatch.speechRate = Math.max(0.7, Math.min(1.5, Math.round(patch.speechRate * 100) / 100));
    }
    if (patch.pitchSemitones !== undefined) {
      safePatch.pitchSemitones = Math.max(
        -4,
        Math.min(4, Math.round(patch.pitchSemitones * 2) / 2)
      );
    }
    if (patch.timbre !== undefined) {
      safePatch.timbre = Math.max(-5, Math.min(5, Math.round(patch.timbre * 2) / 2));
    }
    if (patch.deHiss !== undefined) safePatch.deHiss = patch.deHiss;
    const updated = await updateSettings(safePatch);
    set({ settings: updated });
  },

  toggleTheme: async () => {
    const current = get().settings.theme;
    const nextTheme = current === 'light' ? 'dark' : 'light';
    const updated = await updateSettings({ theme: nextTheme });
    applyThemeClass(nextTheme);
    set({ settings: updated });
  },

  saveLocalLesson: async (lesson) => {
    await db.lessons.put({
      id: lesson.id,
      source: 'local',
      updatedAt: lesson.updatedAt,
      lesson,
    });
    await get().reloadFromDb();
  },

  syncGithub: async () => {
    const { settings } = get();
    set({ syncing: true, notice: null });
    try {
      const result = await syncLessonsFromGithub(
        settings.githubOwner,
        settings.githubRepo,
        settings.githubBranch
      );
      await get().reloadFromDb();
      set({
        syncing: false,
        notice: {
          kind: 'info',
          text: `Синхронизация завершена: загружено ${result.syncedCount}, пропущено ${result.skippedCount}.`,
        },
      });
    } catch (err) {
      set({
        syncing: false,
        notice: {
          kind: 'error',
          text: err instanceof Error ? err.message : 'Не удалось синхронизироваться с GitHub.',
        },
      });
    }
  },

  reloadFromDb: async () => {
    const customRows = await db.lessons.toArray();
    const progressRows = await db.progress.toArray();
    const progressMap: Record<string, StoredLessonProgress> = {};
    for (const row of progressRows) {
      progressMap[row.lessonId] = row;
    }
    set({
      lessons: mergeLessons(customRows.map((r) => r.lesson)),
      progressMap,
    });
  },
}));

function applyThemeClass(theme: 'light' | 'dark') {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', theme === 'dark');
}
