import { migration001 } from './001_initial_schema';
import { migration002 } from './002_company_archive';
import type { Migration } from './types';

/** All migrations in order. Append new ones; never edit or reorder applied ones. */
export const MIGRATIONS: readonly Migration[] = [migration001, migration002];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;
export type { Migration };
