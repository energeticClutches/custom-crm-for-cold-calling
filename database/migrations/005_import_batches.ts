import type { Migration } from './types';

/**
 * One row per import, so uploads can be listed and (later) removed as a group.
 * `leads.import_batch_id` is null for leads added by hand and for leads that existed
 * before this version. Leads are inserted in the order of the sheet's rows, so their
 * ids follow the file.
 */
export const migration005: Migration = {
  version: 5,
  name: 'import_batches',
  up: `
CREATE TABLE import_batches (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  file_name     TEXT NOT NULL,
  imported_at   TEXT NOT NULL,
  rows_read     INTEGER NOT NULL DEFAULT 0,
  leads_created INTEGER NOT NULL DEFAULT 0,
  rows_merged   INTEGER NOT NULL DEFAULT 0,
  rows_skipped  INTEGER NOT NULL DEFAULT 0
);

ALTER TABLE leads ADD COLUMN import_batch_id INTEGER REFERENCES import_batches (id) ON DELETE SET NULL;
CREATE INDEX idx_leads_import_batch ON leads (import_batch_id);
`,
};
