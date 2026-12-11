import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

/** End-to-end tests of the built app (`npm run test:e2e` builds it first). */
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '*.spec.ts',
  // One app at a time. The workflow waits for a real reminder to fall due.
  workers: 1,
  timeout: 6 * 60_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  outputDir: path.join(os.tmpdir(), 'ald-e2e-results'),
});
