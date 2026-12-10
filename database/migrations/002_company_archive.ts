import type { Migration } from './types';

/** Companies can be archived, like leads. */
export const migration002: Migration = {
  version: 2,
  name: 'company_archive',
  up: `ALTER TABLE companies ADD COLUMN archived_at TEXT;`,
};
