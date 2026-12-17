import { nowIso, type Db } from '../db';

export interface ImportBatchRow {
  id: number;
  file_name: string;
  imported_at: string;
  rows_read: number;
  leads_created: number;
  rows_merged: number;
  rows_skipped: number;
}

export interface ImportBatchCounts {
  rowsRead: number;
  leadsCreated: number;
  rowsMerged: number;
  rowsSkipped: number;
}

export function insertImportBatch(db: Db, fileName: string): number {
  const result = db.prepare('INSERT INTO import_batches (file_name, imported_at) VALUES (?, ?)').run(fileName, nowIso());
  return Number(result.lastInsertRowid);
}

export function setImportBatchCounts(db: Db, id: number, counts: ImportBatchCounts): void {
  db.prepare(
    `UPDATE import_batches
     SET rows_read = @rowsRead, leads_created = @leadsCreated, rows_merged = @rowsMerged, rows_skipped = @rowsSkipped
     WHERE id = @id`,
  ).run({ ...counts, id });
}

export type ImportBatchWithCount = ImportBatchRow & { lead_count: number };

/** Every upload, newest first, with the number of leads that still carry its id. */
export function listImportBatchRows(db: Db): ImportBatchWithCount[] {
  return db
    .prepare(
      `SELECT b.*, (SELECT COUNT(*) FROM leads l WHERE l.import_batch_id = b.id) AS lead_count
       FROM import_batches b ORDER BY b.id DESC`,
    )
    .all() as ImportBatchWithCount[];
}
