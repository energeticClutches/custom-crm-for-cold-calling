// Headless smoke test of the real app inside Electron (not system Node).
//   npm run test:electron   -> runs the built app in out/ (run `npm run build` first)
//   npm run pack:smoke      -> runs the packaged exe in release/win-unpacked (run `npm run pack` first)
// The app opens its database in a throw-away temp folder, runs migrations, writes
// smoke-result.json and quits. The real user database is never touched.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const packaged = process.argv.includes('--packaged');

const EXPECTED_TABLES = [
  'activities', 'call_logs', 'companies', 'daily_reports', 'email_templates', 'followups',
  'leads', 'meetings', 'reminders', 'schema_migrations', 'settings', 'whatsapp_templates',
];

let command;
let args;
if (packaged) {
  command = path.join(root, 'release', 'win-unpacked', 'AI Lead Desk.exe');
  args = [];
  if (!fs.existsSync(command)) {
    console.error(`Packaged app not found at ${command}. Run "npm run pack" first.`);
    process.exit(1);
  }
} else {
  if (!fs.existsSync(path.join(root, 'out', 'main', 'index.js'))) {
    console.error('Built app not found in out/. Run "npm run build" first.');
    process.exit(1);
  }
  command = require('electron');
  args = [root];
}

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ald-smoke-'));
const env = { ...process.env, AI_LEAD_DESK_DATA_DIR: dataDir, AI_LEAD_DESK_SMOKE_TEST: '1' };
delete env.ELECTRON_RUN_AS_NODE;

let failed = false;
try {
  const run = spawnSync(command, args, { env, timeout: 90_000, encoding: 'utf8' });
  if (run.error) throw run.error;
  const resultFile = path.join(dataDir, 'smoke-result.json');
  if (!fs.existsSync(resultFile)) {
    throw new Error(`No result file written (exit code ${run.status}). stderr:\n${run.stderr}`);
  }
  const result = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
  if (!result.ok) throw new Error(`App reported failure: ${result.error}`);
  const missing = EXPECTED_TABLES.filter((t) => !result.tables.includes(t));
  if (missing.length) throw new Error(`Missing tables: ${missing.join(', ')}`);
  if (path.resolve(result.info.dataFolder) !== path.resolve(dataDir)) {
    throw new Error(`App used ${result.info.dataFolder} instead of the temp folder`);
  }
  console.log(
    `SMOKE OK (${packaged ? 'packaged' : 'built'}): Electron ${result.info.electronVersion}, ABI ${result.modules}, ` +
      `SQLite ${result.info.sqliteVersion}, schema v${result.info.schemaVersion}, ${result.tables.length} tables, ` +
      `packaged=${result.info.isPackaged}`,
  );
} catch (err) {
  failed = true;
  console.error('SMOKE FAILED:', err instanceof Error ? err.message : err);
} finally {
  fs.rmSync(dataDir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
