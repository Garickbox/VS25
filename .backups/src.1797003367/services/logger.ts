import { getNativePlugin } from './nativeBridge';

export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';

export interface LogEntry {
  ts: string;
  level: LogLevel;
  scope: string;
  message: string;
  detail?: string;
}

const MAX_BUFFER = 250;
const buffer: LogEntry[] = [];
let globalHooksInstalled = false;

export function logEvent(
  level: LogLevel,
  scope: string,
  message: string,
  detail?: unknown
): void {
  const detailText =
    detail === undefined
      ? undefined
      : detail instanceof Error
        ? `${detail.name}: ${detail.message}`
        : typeof detail === 'string'
          ? detail
          : safeJson(detail);

  const entry: LogEntry = {
    ts: new Date().toISOString(),
    level,
    scope,
    message,
    ...(detailText ? { detail: detailText } : {}),
  };

  buffer.push(entry);
  if (buffer.length > MAX_BUFFER) {
    buffer.shift();
  }

  const line = `[VS25][${entry.level}][${entry.scope}] ${entry.message}${entry.detail ? ` | ${entry.detail}` : ''}`;
  if (level === 'ERROR') console.error(line);
  else if (level === 'WARN') console.warn(line);
  else console.log(line);

  const native = getNativePlugin();
  if (native && 'writeLog' in native && typeof native.writeLog === 'function') {
    void native.writeLog({ level, scope, message, detail: detailText ?? '' }).catch(() => {});
  }
}

export const logger = {
  debug: (scope: string, msg: string, detail?: unknown) => logEvent('DEBUG', scope, msg, detail),
  info: (scope: string, msg: string, detail?: unknown) => logEvent('INFO', scope, msg, detail),
  warn: (scope: string, msg: string, detail?: unknown) => logEvent('WARN', scope, msg, detail),
  error: (scope: string, msg: string, detail?: unknown) => logEvent('ERROR', scope, msg, detail),
};

export function getLogHistory(): LogEntry[] {
  return [...buffer];
}

export function clearLogHistory(): void {
  buffer.length = 0;
}

export function formatLogsAsText(): string {
  return buffer
    .map(
      (e) =>
        `${e.ts} [${e.level}] [${e.scope}] ${e.message}${e.detail ? `\n  -> ${e.detail}` : ''}`
    )
    .join('\n');
}

export function installGlobalErrorLogging(): void {
  if (globalHooksInstalled || typeof window === 'undefined') return;
  globalHooksInstalled = true;

  window.addEventListener('error', (event) => {
    logger.error('WindowError', event.message || 'Unhandled script error', {
      file: event.filename,
      line: event.lineno,
      col: event.colno,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    logger.error('UnhandledRejection', 'Unhandled Promise rejection', event.reason);
  });

  logger.info('Boot', 'VS25 global error logging initialized');
}

function safeJson(val: unknown): string {
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}
