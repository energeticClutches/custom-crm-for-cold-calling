import type { Migration } from './types';

/**
 * Lets the delete and reset services remove leads together with their history.
 *
 * Migrations 001 and 003 made leads, call records and activities permanent: deleting
 * them was refused by triggers. Those triggers are replaced by ones that refuse the
 * delete unless the one-row table `maintenance_flag` says a deletion is running. Only the
 * delete and reset services set that flag, inside the same transaction as the deletes,
 * and a rolled-back transaction takes the flag back with it. Updating a saved call stays
 * blocked (migration 003) and activities stay append-only (trg_activities_no_update).
 *
 * Foreign keys are unchanged (ON DELETE RESTRICT): the services delete children first.
 */
export const migration006: Migration = {
  version: 6,
  name: 'maintenance_deletes',
  up: `
CREATE TABLE maintenance_flag (
  id        INTEGER PRIMARY KEY CHECK (id = 1),
  deleting  INTEGER NOT NULL DEFAULT 0 CHECK (deleting IN (0, 1))
);
INSERT INTO maintenance_flag (id, deleting) VALUES (1, 0);

DROP TRIGGER trg_leads_no_delete;
CREATE TRIGGER trg_leads_no_delete
BEFORE DELETE ON leads
WHEN (SELECT deleting FROM maintenance_flag WHERE id = 1) IS NOT 1
BEGIN
  SELECT RAISE(ABORT, 'Leads cannot be deleted. Archive the lead instead.');
END;

DROP TRIGGER trg_call_logs_no_delete;
CREATE TRIGGER trg_call_logs_no_delete
BEFORE DELETE ON call_logs
WHEN (SELECT deleting FROM maintenance_flag WHERE id = 1) IS NOT 1
BEGIN
  SELECT RAISE(ABORT, 'Call records are permanent history and cannot be deleted.');
END;

DROP TRIGGER trg_activities_no_delete;
CREATE TRIGGER trg_activities_no_delete
BEFORE DELETE ON activities
WHEN (SELECT deleting FROM maintenance_flag WHERE id = 1) IS NOT 1
BEGIN
  SELECT RAISE(ABORT, 'Activity history is append-only and cannot be deleted.');
END;
`,
};
