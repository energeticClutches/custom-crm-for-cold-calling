import type { Migration } from './types';

/**
 * Every call attempt is its own record and is never overwritten. Deleting was already
 * blocked (migration 001); this blocks changing a saved call, upserts included.
 */
export const migration003: Migration = {
  version: 3,
  name: 'call_logs_permanent',
  up: `
CREATE TRIGGER trg_call_logs_no_update
BEFORE UPDATE ON call_logs
BEGIN
  SELECT RAISE(ABORT, 'Call records are permanent history and cannot be changed.');
END;
`,
};
