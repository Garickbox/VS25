import Dexie, { type Table } from 'dexie';
import type { StepProgressRecord } from '../engine/grader';
import type { Lesson } from '../engine/schema';
import type { TtsVoiceId } from './nativeBridge';

export interface StoredLessonRecord {
  id: string;
  source: 'builtin' | 'github' | 'local';
  updatedAt: string;
  lesson: Lesson;
}

export interface StoredLessonProgress {
  lessonId: string;
  lastStepIndex: number;
  steps: Record<string, StepProgressRecord>;
  updatedAt: string;
}

export interface AppSettingsRecord {
  id: 'default';
  studentName: string;
  voiceId: TtsVoiceId;
  speechRate: number;
  pitchSemitones: number;
  timbre: number;
  deHiss: boolean;
  subtitlesEnabled: boolean;
  theme: 'light' | 'dark';
  githubOwner: string;
  githubRepo: string;
  githubBranch: string;
  pinHash?: string;
  pinSalt?: string;
  pinFailedAttempts: number;
  pinLockedUntil: number;
}

export const DEFAULT_SETTINGS: AppSettingsRecord = {
  id: 'default',
  studentName: 'Ученик',
  voiceId: 'irina',
  speechRate: 1.0,
  pitchSemitones: 0,
  timbre: 0,
  deHiss: true,
  subtitlesEnabled: true,
  theme: 'light',
  githubOwner: 'Garickbox',
  githubRepo: 'vs25-lessons',
  githubBranch: 'main',
  pinFailedAttempts: 0,
  pinLockedUntil: 0,
};

class VS25Database extends Dexie {
  public lessons!: Table<StoredLessonRecord, string>;
  public progress!: Table<StoredLessonProgress, string>;
  public settings!: Table<AppSettingsRecord, string>;

  constructor() {
    super('vs25_offline_db');
    this.version(1).stores({
      lessons: 'id, source, updatedAt',
      progress: 'lessonId, updatedAt',
      settings: 'id',
    });
  }
}

export const db = new VS25Database();

export async function getOrCreateSettings(): Promise<AppSettingsRecord> {
  const existing = await db.settings.get('default');
  if (existing) {
    return { ...DEFAULT_SETTINGS, ...existing, id: 'default' };
  }
  await db.settings.put(DEFAULT_SETTINGS);
  return DEFAULT_SETTINGS;
}

export async function updateSettings(
  patch: Partial<Omit<AppSettingsRecord, 'id'>>
): Promise<AppSettingsRecord> {
  const current = await getOrCreateSettings();
  const next: AppSettingsRecord = { ...current, ...patch, id: 'default' };
  await db.settings.put(next);
  return next;
}
