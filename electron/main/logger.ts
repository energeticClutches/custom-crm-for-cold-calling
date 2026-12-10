import fs from 'node:fs';
import path from 'node:path';

const MAX_LOG_BYTES = 5 * 1024 * 1024;
let logFile: string | null = null;

/** Local technical log (never shown to the user, never sent anywhere). */
export function initLogger(dataDir: string): string {
  const dir = path.join(dataDir, 'logs');
  fs.mkdirSync(dir, { recursive: true });
  logFile = path.join(dir, 'main.log');
  try {
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > MAX_LOG_BYTES) {
      fs.renameSync(logFile, path.join(dir, 'main.previous.log'));
    }
  } catch {
    // Rotation is best effort.
  }
  return logFile;
}

function write(level: 'INFO' | 'WARN' | 'ERROR', message: string, err?: unknown): void {
  const detail = err instanceof Error ? ` | ${err.name}: ${err.message}\n${err.stack ?? ''}` : err ? ` | ${String(err)}` : '';
  const line = `${new Date().toISOString()} [${level}] ${message}${detail}\n`;
  if (level === 'ERROR') console.error(line.trimEnd());
  if (!logFile) return;
  try {
    fs.appendFileSync(logFile, line, 'utf8');
  } catch {
    // Logging must never crash the app.
  }
}

export const log = {
  info: (message: string) => write('INFO', message),
  warn: (message: string, err?: unknown) => write('WARN', message, err),
  error: (message: string, err?: unknown) => write('ERROR', message, err),
};
