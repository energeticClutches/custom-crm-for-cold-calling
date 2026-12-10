import type { ArchiveFilter } from '../../shared/constants/lead';
import { normalizeName } from '../../shared/utils/normalize';
import { escapeLike, foldCase, nowIso, type Db } from '../db';

export interface CompanyValues {
  company_name: string;
  website: string | null;
  industry: string | null;
  location: string | null;
  address: string | null;
  description: string | null;
}

export interface CompanyRow extends CompanyValues {
  id: number;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CompanyListRow extends CompanyRow {
  active_leads: number;
}

const COLUMNS: readonly (keyof CompanyValues)[] = [
  'company_name',
  'website',
  'industry',
  'location',
  'address',
  'description',
];

export function insertCompanyRow(db: Db, values: CompanyValues): number {
  const now = nowIso();
  const sql = `INSERT INTO companies (${COLUMNS.join(', ')}, created_at, updated_at)
               VALUES (${COLUMNS.map((c) => `@${c}`).join(', ')}, @now, @now)`;
  return Number(db.prepare(sql).run({ ...values, now }).lastInsertRowid);
}

export function updateCompanyRow(db: Db, id: number, values: CompanyValues): void {
  const sql = `UPDATE companies SET ${COLUMNS.map((c) => `${c} = @${c}`).join(', ')}, updated_at = @now WHERE id = @id`;
  db.prepare(sql).run({ ...values, now: nowIso(), id });
}

export function findCompanyRow(db: Db, id: number): CompanyRow | undefined {
  return db.prepare('SELECT * FROM companies WHERE id = ?').get(id) as CompanyRow | undefined;
}

export function allCompanyRows(db: Db): CompanyRow[] {
  // Active companies first, so a name lookup prefers them over archived ones.
  return db
    .prepare('SELECT * FROM companies ORDER BY (archived_at IS NOT NULL), company_name COLLATE NOCASE, id')
    .all() as CompanyRow[];
}

/** Companies keyed by normalised name, for matching what the user or a file calls them. */
export function companiesByName(db: Db): Map<string, CompanyRow> {
  const map = new Map<string, CompanyRow>();
  for (const row of allCompanyRows(db)) {
    const key = companyKey(row.company_name);
    if (!map.has(key)) map.set(key, row);
  }
  return map;
}

/** Names made only of punctuation have no normalised form, so compare them as written. */
export function companyKey(name: string): string {
  return normalizeName(name) ?? name.trim().toLowerCase();
}

export function countActiveLeads(db: Db, companyId: number): number {
  const row = db
    .prepare('SELECT COUNT(*) AS n FROM leads WHERE company_id = ? AND archived_at IS NULL')
    .get(companyId) as { n: number };
  return row.n;
}

export function setCompanyArchivedAt(db: Db, id: number, archived: boolean): void {
  const now = nowIso();
  db.prepare('UPDATE companies SET archived_at = ?, updated_at = ? WHERE id = ?').run(archived ? now : null, now, id);
}

export function queryCompanyRows(
  db: Db,
  query: { search: string; show: ArchiveFilter; page: number; pageSize: number },
): { rows: CompanyListRow[]; total: number; page: number } {
  const where: string[] = [];
  const params: Record<string, unknown> = {};
  if (query.show === 'active') where.push('c.archived_at IS NULL');
  if (query.show === 'archived') where.push('c.archived_at IS NOT NULL');
  if (query.search.trim()) {
    const fields = ['c.company_name', 'c.industry', 'c.location'];
    where.push(`(${fields.map((f) => `fold_case(${f}) LIKE @search ESCAPE '\\'`).join(' OR ')})`);
    params['search'] = `%${escapeLike(foldCase(query.search.trim()))}%`;
  }
  const whereSql = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  const { n: total } = db.prepare(`SELECT COUNT(*) AS n FROM companies c${whereSql}`).get(params) as { n: number };
  const page = Math.min(query.page, Math.max(1, Math.ceil(total / query.pageSize)));
  const rows = db
    .prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM leads l WHERE l.company_id = c.id AND l.archived_at IS NULL) AS active_leads
       FROM companies c${whereSql}
       ORDER BY c.company_name COLLATE NOCASE, c.id LIMIT @limit OFFSET @offset`,
    )
    .all({ ...params, limit: query.pageSize, offset: (page - 1) * query.pageSize }) as CompanyListRow[];
  return { rows, total, page };
}
