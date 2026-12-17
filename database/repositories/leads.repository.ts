import type { LeadSortKey } from '../../shared/constants/lead';
import { DNP_OUTCOME } from '../../shared/constants/reports';
import type { LeadFilter, LeadSort } from '../../shared/schemas/lead';
import { normalizePhone } from '../../shared/utils/normalize';
import { escapeLike, foldCase, nowIso, type Db } from '../db';

/**
 * Leads are never hard-deleted (a database trigger blocks it). Archiving hides a lead
 * from active lists while keeping its calls, follow-ups, meetings and activity history.
 * Returns false if the lead does not exist.
 */
export function archiveLead(db: Db, leadId: number): boolean {
  const now = nowIso();
  const result = db
    .prepare('UPDATE leads SET archived_at = COALESCE(archived_at, ?), updated_at = ? WHERE id = ?')
    .run(now, now, leadId);
  return result.changes > 0;
}

export function unarchiveLead(db: Db, leadId: number): boolean {
  const result = db.prepare('UPDATE leads SET archived_at = NULL, updated_at = ? WHERE id = ?').run(nowIso(), leadId);
  return result.changes > 0;
}

/** Column values of a lead. Empty text is stored as NULL. */
export interface LeadValues {
  contact_name: string;
  designation: string | null;
  mobile_number: string | null;
  mobile_normalized: string | null;
  alternative_mobile: string | null;
  email: string | null;
  email_normalized: string | null;
  linkedin_url: string | null;
  company_id: number | null;
  lead_status: string;
  lead_source: string | null;
  assigned_date: string | null;
  notes: string | null;
}

export interface LeadRow extends LeadValues {
  id: number;
  last_contacted_at: string | null;
  next_followup_at: string | null;
  archived_at: string | null;
  import_batch_id: number | null;
  created_at: string;
  updated_at: string;
}

/** A lead joined with the company columns used in lists, exports and duplicate checks. */
export interface LeadWithCompanyRow extends LeadRow {
  company_name: string | null;
  company_website: string | null;
  company_industry: string | null;
  company_location: string | null;
  company_address: string | null;
  company_description: string | null;
}

const COLUMNS: readonly (keyof LeadValues)[] = [
  'contact_name',
  'designation',
  'mobile_number',
  'mobile_normalized',
  'alternative_mobile',
  'email',
  'email_normalized',
  'linkedin_url',
  'company_id',
  'lead_status',
  'lead_source',
  'assigned_date',
  'notes',
];

const SELECT_WITH_COMPANY = `
  SELECT l.*, c.company_name, c.website AS company_website, c.industry AS company_industry,
         c.location AS company_location, c.address AS company_address, c.description AS company_description
  FROM leads l LEFT JOIN companies c ON c.id = l.company_id`;

/** `importBatchId` records which upload created the lead; null for leads added by hand. */
export function insertLeadRow(db: Db, values: LeadValues, importBatchId: number | null = null): number {
  const now = nowIso();
  const sql = `INSERT INTO leads (${COLUMNS.join(', ')}, import_batch_id, created_at, updated_at)
               VALUES (${COLUMNS.map((c) => `@${c}`).join(', ')}, @importBatchId, @now, @now)`;
  return Number(db.prepare(sql).run({ ...values, importBatchId, now }).lastInsertRowid);
}

export function updateLeadRow(db: Db, id: number, values: LeadValues): void {
  const sql = `UPDATE leads SET ${COLUMNS.map((c) => `${c} = @${c}`).join(', ')}, updated_at = @now WHERE id = @id`;
  db.prepare(sql).run({ ...values, now: nowIso(), id });
}

export function setLeadStatusValue(db: Db, id: number, status: string): void {
  db.prepare('UPDATE leads SET lead_status = ?, updated_at = ? WHERE id = ?').run(status, nowIso(), id);
}

/** Moves "last contacted" forward. Recording an older contact later never moves it back. */
export function markLeadContacted(db: Db, id: number, at: string): void {
  db.prepare(
    `UPDATE leads SET last_contacted_at = MAX(COALESCE(last_contacted_at, ''), @at), updated_at = @now WHERE id = @id`,
  ).run({ id, at, now: nowIso() });
}

export function findLeadRow(db: Db, id: number): LeadWithCompanyRow | undefined {
  return db.prepare(`${SELECT_WITH_COMPANY} WHERE l.id = ?`).get(id) as LeadWithCompanyRow | undefined;
}

export function allLeadRows(db: Db): LeadWithCompanyRow[] {
  return db.prepare(`${SELECT_WITH_COMPANY} ORDER BY l.id`).all() as LeadWithCompanyRow[];
}

/** Sort keys offered to the UI, mapped to SQL. Only these strings ever reach ORDER BY. */
const SORT_COLUMNS: Record<LeadSortKey, string> = {
  // The order of the sheet: an import inserts its rows in order, so ids follow the file.
  sheetOrder: 'l.id',
  contactName: 'l.contact_name',
  companyName: 'c.company_name',
  designation: 'l.designation',
  mobileNumber: 'l.mobile_number',
  industry: 'c.industry',
  leadStatus: 'l.lead_status',
  lastContactedAt: 'l.last_contacted_at',
  nextFollowupAt: 'l.next_followup_at',
  createdAt: 'l.created_at',
};

function buildWhere(filter: LeadFilter): { sql: string; params: Record<string, unknown> } {
  const where: string[] = [];
  const params: Record<string, unknown> = {};

  if (filter.show === 'active') where.push('l.archived_at IS NULL');
  if (filter.show === 'archived') where.push('l.archived_at IS NOT NULL');

  const search = filter.search.trim();
  if (search) {
    const fields = [
      'l.contact_name',
      'l.designation',
      'l.mobile_number',
      'l.alternative_mobile',
      'l.email',
      'c.company_name',
      'c.industry',
    ];
    const matches = fields.map((f) => `fold_case(${f}) LIKE @search ESCAPE '\\'`);
    params['search'] = `%${escapeLike(foldCase(search))}%`;
    // A phone number typed differently from how it was saved should still be found.
    if (/^[\d\s()+.-]+$/.test(search)) {
      const digits = search.replace(/\D/g, '');
      if (digits.length >= 4) {
        matches.push('l.mobile_normalized LIKE @digits');
        params['digits'] = `%${normalizePhone(digits) ?? digits}%`;
      }
    }
    where.push(`(${matches.join(' OR ')})`);
  }
  if (filter.contacted) where.push('l.last_contacted_at IS NOT NULL');
  if (filter.dnp) {
    where.push('EXISTS (SELECT 1 FROM call_logs k WHERE k.lead_id = l.id AND k.call_outcome = @dnpOutcome)');
    params['dnpOutcome'] = DNP_OUTCOME;
  }
  if (filter.followupPending) {
    where.push("EXISTS (SELECT 1 FROM followups f WHERE f.lead_id = l.id AND f.status = 'Pending')");
  }
  if (filter.overdue) {
    where.push("EXISTS (SELECT 1 FROM followups f WHERE f.lead_id = l.id AND f.status = 'Pending' AND f.scheduled_at < @now)");
    params['now'] = nowIso();
  }
  if (filter.meetingOpen) {
    where.push("EXISTS (SELECT 1 FROM meetings m WHERE m.lead_id = l.id AND m.meeting_status IN ('Scheduled', 'Rescheduled'))");
  }
  if (filter.status) {
    where.push('l.lead_status = @status');
    params['status'] = filter.status;
  }
  if (filter.source) {
    where.push('l.lead_source = @source');
    params['source'] = filter.source;
  }
  if (filter.industry) {
    where.push('c.industry = @industry COLLATE NOCASE');
    params['industry'] = filter.industry;
  }
  if (filter.assignedFrom) {
    where.push('l.assigned_date >= @assignedFrom');
    params['assignedFrom'] = filter.assignedFrom;
  }
  if (filter.assignedTo) {
    where.push('l.assigned_date <= @assignedTo');
    params['assignedTo'] = filter.assignedTo;
  }
  return { sql: where.length ? ` WHERE ${where.join(' AND ')}` : '', params };
}

function orderBy(sort: LeadSort): string {
  const column = SORT_COLUMNS[sort.key];
  const direction = sort.direction === 'asc' ? 'ASC' : 'DESC';
  // The id is unique and never blank, so it alone gives a stable order.
  if (sort.key === 'sheetOrder') return ` ORDER BY ${column} ${direction}`;
  // Blank values go last in both directions; id keeps pages stable.
  return ` ORDER BY (${column} IS NULL), ${column} COLLATE NOCASE ${direction}, l.id ${direction}`;
}

export function countLeadRows(db: Db, filter: LeadFilter): number {
  const { sql, params } = buildWhere(filter);
  const row = db
    .prepare(`SELECT COUNT(*) AS n FROM leads l LEFT JOIN companies c ON c.id = l.company_id${sql}`)
    .get(params) as { n: number };
  return row.n;
}

export function queryLeadRows(
  db: Db,
  filter: LeadFilter,
  sort: LeadSort,
  range?: { limit: number; offset: number },
): LeadWithCompanyRow[] {
  const { sql, params } = buildWhere(filter);
  const limit = range ? ' LIMIT @limit OFFSET @offset' : '';
  return db.prepare(`${SELECT_WITH_COMPANY}${sql}${orderBy(sort)}${limit}`).all({ ...params, ...range }) as LeadWithCompanyRow[];
}

export function leadRowsForCompany(db: Db, companyId: number): LeadWithCompanyRow[] {
  return db
    .prepare(`${SELECT_WITH_COMPANY} WHERE l.company_id = ? ORDER BY (l.archived_at IS NOT NULL), l.contact_name COLLATE NOCASE`)
    .all(companyId) as LeadWithCompanyRow[];
}

export function distinctLeadValues(db: Db): { statuses: string[]; sources: string[]; industries: string[] } {
  const column = (sql: string) => (db.prepare(sql).all() as { v: string }[]).map((r) => r.v);
  return {
    statuses: column('SELECT DISTINCT lead_status AS v FROM leads ORDER BY v'),
    sources: column("SELECT DISTINCT lead_source AS v FROM leads WHERE lead_source IS NOT NULL AND lead_source <> '' ORDER BY v"),
    industries: column(
      `SELECT MIN(c.industry) AS v FROM companies c JOIN leads l ON l.company_id = c.id
       WHERE c.industry IS NOT NULL AND c.industry <> '' GROUP BY c.industry COLLATE NOCASE ORDER BY v COLLATE NOCASE`,
    ),
  };
}
