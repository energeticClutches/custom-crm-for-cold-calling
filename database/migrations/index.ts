import { migration001 } from './001_initial_schema';
import { migration002 } from './002_company_archive';
import { migration003 } from './003_call_logs_permanent';
import { migration004 } from './004_reminder_delivery';
import { migration005 } from './005_import_batches';
import { migration006 } from './006_maintenance_deletes';
import type { Migration } from './types';

/** All migrations in order. Append new ones; never edit or reorder applied ones. */
export const MIGRATIONS: readonly Migration[] = [migration001, migration002, migration003, migration004, migration005, migration006];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;
export type { Migration };
