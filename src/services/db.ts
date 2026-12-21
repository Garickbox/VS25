import Dexie, { type Table } from 'dexie';
import type { StepAttemptRecord } from '../engine/grader';
import type { Lesson } from '../engine/schema';
import type { TtsVoiceId } from './nativeBridge';

export type UserRole = 'student' | 'teacher';

export interface StoredLessonRecord {
  id: string;
  source: 'builtin' | 'github' | 'local' | 'folder' | 'ai';
  updatedAt: string;
  lesson: Lesson;
}

export interface StoredLessonProgress {
  lessonId: string;
  lastSlideIndex: number;
  completedSlideIds: string[];
  attempts: Record<string, StepAttemptRecord>;
  notebookNotes?: string;
  updatedAt: string;
}

export interface StoredCachedSim {
  id: string;
  title: string;
  subject: string;
  source: 'builtin' | 'uploaded' | 'phet';
  htmlContent: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface JournalAttemptRecord {
  attemptId: string;
  studentName: string;
  studentClass: string;
  lessonId: string;
  lessonTitle: string;
  percent: number;
  autoGrade: 2 | 3 | 4 | 5;
  finalGrade: 2 | 3 | 4 | 5;
  manualOverride: boolean;
  teacherComment?: string;
  aiComment?: string;
  openAnswer?: string;
  notebookSnippet?: string;
  solvedCount: number;
  totalTasks: number;
  labCompleted: boolean;
  timeSpentSec: number;
  syncStatus: 'pending' | 'synced' | 'failed';
  createdAt: string;
  updatedAt: string;
}

export interface AppSettingsRecord {
  id: 'default';
  studentName: string;
  studentClass: string;
  role: UserRole;
  ttsEnginePackage: string;
  voiceId: TtsVoiceId;
  speechRate: number;
  pitchSemitones: number;
  timbre: number;
  deHiss: boolean;
  subtitlesEnabled: boolean;
  theme: 'light' | 'dark';
  folderDisplayName: string;
  pocketBaseUrl: string;
  pocketBaseToken: string;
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
  studentName: 'Алексей Морозов',
  studentClass: '9А',
  role: 'teacher',
  ttsEnginePackage: '',
  voiceId: 'irina',
  speechRate: 1.0,
  pitchSemitones: 0,
  timbre: 0,
  deHiss: false,
  subtitlesEnabled: true,
  theme: 'dark',
  folderDisplayName: '',
  pocketBaseUrl: '',
  pocketBaseToken: '',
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
  public sims!: Table<StoredCachedSim, string>;
  public journal!: Table<JournalAttemptRecord, string>;

  constructor() {
    super('vs25_offline_db');
    this.version(1).stores({
      lessons: 'id, source, updatedAt',
      progress: 'lessonId, updatedAt',
      settings: 'id',
    });
    this.version(2).stores({
      lessons: 'id, source, updatedAt',
      progress: 'lessonId, updatedAt',
      settings: 'id',
      sims: 'id, subject, source, updatedAt',
      journal: 'attemptId, studentClass, lessonId, syncStatus, createdAt',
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
