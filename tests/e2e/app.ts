import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron, expect, type ElectronApplication, type Page } from '@playwright/test';

/** A throw-away folder holding the app's data and the synthetic files a test gives it. */
export interface Workspace {
  dir: string;
  dataDir: string;
  filesDir: string;
  remove(): void;
}

export function createWorkspace(): Workspace {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ald-e2e-'));
  const dataDir = path.join(dir, 'data');
  const filesDir = path.join(dir, 'files');
  fs.mkdirSync(dataDir);
  fs.mkdirSync(filesDir);
  return { dir, dataDir, filesDir, remove: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

export interface RunningApp {
  app: ElectronApplication;
  page: Page;
  /** Errors thrown in the page. Should stay empty. */
  errors: string[];
}

export async function launchApp(workspace: Workspace): Promise<RunningApp> {
  if (!path.resolve(workspace.dataDir).startsWith(path.resolve(os.tmpdir()))) {
    throw new Error('The app may only be tested with a data folder in the temp directory.');
  }
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    // ELECTRON_RUN_AS_NODE would start Electron as plain Node instead of the app.
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  }
  env['AI_LEAD_DESK_DATA_DIR'] = workspace.dataDir;

  const app = await _electron.launch({ args: [path.join(__dirname, 'bootstrap.cjs')], env });
  const used = await app.evaluate(({ app: electron }) => electron.getPath('userData'));
  expect(path.resolve(used)).toBe(path.resolve(workspace.dataDir));

  const page = await app.firstWindow();
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await expect(page.getByRole('link', { name: 'Dashboard' })).toBeVisible();
  return { app, page, errors };
}

/** What the next file or folder dialog will "choose". */
export async function chooseNext(running: RunningApp, filePath: string): Promise<void> {
  await running.app.evaluate((_electron, value) => {
    (globalThis as unknown as { e2e: { path: string } }).e2e.path = value;
  }, filePath);
}

export async function goTo(page: Page, section: string): Promise<void> {
  await page.getByRole('navigation').getByRole('link', { name: section, exact: true }).first().click();
}
