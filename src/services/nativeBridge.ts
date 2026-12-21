import { registerPlugin, Capacitor } from '@capacitor/core';

export interface SystemTtsEngine {
  packageName: string;
  label: string;
  isDefault: boolean;
}

export interface SystemTtsVoice {
  name: string;
  locale: string;
  quality: number;
  isNetwork: boolean;
  enginePackage: string;
}

export interface Vs25FolderEntry {
  name: string;
  relativePath: string;
  uri: string;
  size: number;
  lastModified: number;
}

export interface Vs25FolderScan {
  uri: string;
  displayName: string;
  files: Vs25FolderEntry[];
}

export interface TtsEvent {
  type: 'started' | 'completed' | 'cancelled' | 'error' | 'progress';
  generationId: number;
  voiceId: string;
  durationMs?: number;
  progress?: number;
  message?: string;
}

export interface VS25NativePlugin {
  listTtsEngines(): Promise<{ engines: SystemTtsEngine[] }>;
  listTtsVoices(options?: { enginePackage?: string }): Promise<{ voices: SystemTtsVoice[] }>;
  initTts(options: { voiceId: string; enginePackage?: string; deHiss?: boolean }): Promise<{ ready: boolean; voiceId: string }>;
  speak(options: {
    text: string;
    voiceId: string;
    enginePackage?: string;
    speed: number;
    pitchSemitones?: number;
    timbre?: number;
    deHiss?: boolean;
    generationId: number;
  }): Promise<{ queued: boolean; generationId: number }>;
  preloadPhrase?(options: {
    text: string;
    voiceId: string;
    speed?: number;
    pitchSemitones?: number;
    timbre?: number;
    deHiss?: boolean;
  }): Promise<void>;
  stopTts(): Promise<void>;
  pauseTts(): Promise<void>;
  resumeTts(): Promise<void>;
  pickVs25Folder(): Promise<Vs25FolderScan>;
  scanVs25Folder(): Promise<Vs25FolderScan>;
  readVs25Asset(options: { uri: string; base64?: boolean }): Promise<{ content: string }>;
  saveVs25Package(options: { fileName: string; content: string; mimeType?: string }): Promise<{ uri: string; path: string }>;
  log(options: { level: string; scope: string; message: string; detail?: string }): Promise<void>;
  getLogs(options: { n: number }): Promise<{ lines: string[] }>;
  startDebugServer(): Promise<{ ok: boolean }>;
  stopDebugServer(): Promise<void>;
  setSecret(options: { key: string; value: string }): Promise<void>;
  getSecret(options: { key: string }): Promise<{ value: string }>;
  saveBackupToDownloads(options: { fileName: string; content: string; mimeType?: string }): Promise<{ uri: string; path: string }>;
  addListener(eventName: 'ttsEvent', listener: (data: TtsEvent) => void): Promise<{ remove: () => void }>;
}

export const VS25Native = registerPlugin<VS25NativePlugin>('VS25Native');
export const isNativePlatform = (): boolean => Capacitor.isNativePlatform();
