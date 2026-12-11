import { VS25Native, isNativePlatform } from './nativeBridge';

type Level = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG';

class Logger {
  private queue: Array<{ level: Level; scope: string; message: string; detail?: string }> = [];
  private flushing = false;

  info(scope: string, message: string, detail?: string) { this.log('INFO', scope, message, detail); }
  warn(scope: string, message: string, detail?: string) { this.log('WARN', scope, message, detail); }
  error(scope: string, message: string, detail?: string) { this.log('ERROR', scope, message, detail); }
  debug(scope: string, message: string, detail?: string) { this.log('DEBUG', scope, message, detail); }

  private log(level: Level, scope: string, message: string, detail?: string) {
    const detailStr = detail !== undefined ? String(detail) : '';
    const line = `[${level}] [${scope}] ${message}${detailStr ? ' | ' + detailStr.slice(0, 500) : ''}`;
    if (level === 'ERROR') console.error(line); else if (level === 'WARN') console.warn(line); else console.log(line);
    this.queue.push({ level, scope, message, detail: detailStr });
    void this.flush();
  }

  private async flush() {
    if (this.flushing || this.queue.length === 0) return;
    this.flushing = true;
    try {
      while (this.queue.length > 0) {
        const item = this.queue.shift();
        if (!item) break;
        if (isNativePlatform()) {
          try { await VS25Native.log(item); } catch { /* ignore */ }
        }
      }
    } finally { this.flushing = false; }
  }

  async readNativeLogs(n = 200): Promise<string[]> {
    if (!isNativePlatform()) return [];
    try {
      const r = await (VS25Native as unknown as { getLogs: (o: { n: number }) => Promise<{ lines: string[] }> }).getLogs({ n });
      return r.lines;
    } catch { return []; }
  }
}

export const logger = new Logger();
