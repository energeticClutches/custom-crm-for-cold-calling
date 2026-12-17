import type { Db } from '../../../database/db';
import { listImportBatchRows } from '../../../database/repositories/import-batches.repository';
import type { ImportBatch } from '../../../shared/types/leads';

/** Every upload, newest first, with the number of its leads that still exist. */
export function listImportBatches(db: Db): ImportBatch[] {
  return listImportBatchRows(db).map((row) => ({
    id: row.id,
    fileName: row.file_name,
    importedAt: row.imported_at,
    rowsRead: row.rows_read,
    leadsCreated: row.leads_created,
    rowsMerged: row.rows_merged,
    rowsSkipped: row.rows_skipped,
    leadCount: row.lead_count,
  }));
}
