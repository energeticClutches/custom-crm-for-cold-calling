import type { Db } from '../../database/db';
import { findCompanyRow, setCompanyArchivedAt } from '../../database/repositories/companies.repository';
import {
  activitiesForLead,
  callsForLead,
  followupsForLead,
  insertActivity,
  meetingsForLead,
  remindersForLead,
} from '../../database/repositories/history.repository';
import {
  allLeadRows,
  archiveLead,
  countLeadRows,
  distinctLeadValues,
  findLeadRow,
  insertLeadRow,
  queryLeadRows,
  setLeadStatusValue,
  unarchiveLead,
  updateLeadRow,
  type LeadWithCompanyRow,
} from '../../database/repositories/leads.repository';
import { getSetting } from '../../database/repositories/settings.repository';
import type { LeadInput, LeadListQuery } from '../../shared/schemas/lead';
import type {
  DuplicateMatch,
  LeadDetail,
  LeadFilterOptions,
  LeadListItem,
  Paged,
  SaveLeadResult,
  StatusUpdateResult,
} from '../../shared/types/leads';
import { AppError } from '../ipc/errors';
import { resolveFormCompany, toCompany } from './companies.service';
import { DuplicateIndex, normalizeKeys, type DuplicateKeys } from './duplicates';
import { keysOfInput, keysOfRow, toDuplicateMatch, toLead, toLeadValues, toListItem } from './lead-mapping';

/** Index of every lead (archived ones too, so they are not entered twice). */
export function buildLeadIndex(db: Db, excludeId?: number): DuplicateIndex<LeadWithCompanyRow> {
  const index = new DuplicateIndex<LeadWithCompanyRow>();
  for (const row of allLeadRows(db)) {
    if (row.id !== excludeId) index.add(keysOfRow(row), row);
  }
  return index;
}

export function findDuplicateLeads(db: Db, keys: DuplicateKeys, excludeId?: number): DuplicateMatch[] {
  return buildLeadIndex(db, excludeId).find(keys).map(toDuplicateMatch);
}

function assertKnownStatus(db: Db, status: string, current?: string): void {
  // A lead may keep a status that has since been removed from settings.
  if (status === current || getSetting(db, 'lead_statuses').includes(status)) return;
  throw new AppError('VALIDATION', `"${status}" is not one of the lead statuses.`);
}

function requireLead(db: Db, id: number): LeadWithCompanyRow {
  const row = findLeadRow(db, id);
  if (!row) throw new AppError('NOT_FOUND', 'That lead could not be found.');
  return row;
}

export function createLead(db: Db, input: LeadInput, options: { allowDuplicate: boolean }): SaveLeadResult {
  return db.transaction((): SaveLeadResult => {
    assertKnownStatus(db, input.leadStatus);
    if (!options.allowDuplicate) {
      const matches = findDuplicateLeads(db, keysOfInput(input));
      if (matches.length > 0) return { status: 'duplicates', matches };
    }
    const id = insertLeadRow(db, toLeadValues(input, resolveFormCompany(db, input.company)));
    insertActivity(db, { leadId: id, type: 'Status Change', title: 'Lead added', description: `Status: ${input.leadStatus}` });
    return { status: 'saved', id };
  })();
}

export function updateLead(db: Db, id: number, input: LeadInput, options: { allowDuplicate: boolean }): SaveLeadResult {
  return db.transaction((): SaveLeadResult => {
    const existing = requireLead(db, id);
    assertKnownStatus(db, input.leadStatus, existing.lead_status);

    // Only warn about duplicates when something that identifies the person changed.
    const identity = (keys: DuplicateKeys) => JSON.stringify(normalizeKeys(keys));
    if (!options.allowDuplicate && identity(keysOfRow(existing)) !== identity(keysOfInput(input))) {
      const matches = findDuplicateLeads(db, keysOfInput(input), id);
      if (matches.length > 0) return { status: 'duplicates', matches };
    }

    updateLeadRow(db, id, toLeadValues(input, resolveFormCompany(db, input.company, existing.company_id)));
    if (existing.lead_status !== input.leadStatus) {
      recordStatusChange(db, id, existing.lead_status, input.leadStatus);
    }
    return { status: 'saved', id };
  })();
}

function recordStatusChange(db: Db, leadId: number, from: string, to: string): void {
  insertActivity(db, { leadId, type: 'Status Change', title: `Status changed to ${to}`, description: `Was: ${from}` });
}

/** Changes the status of one or many leads. All or nothing. */
export function setLeadStatus(db: Db, ids: number[], status: string): StatusUpdateResult {
  return db.transaction(() => {
    assertKnownStatus(db, status);
    let updated = 0;
    let unchanged = 0;
    for (const id of new Set(ids)) {
      const lead = requireLead(db, id);
      if (lead.lead_status === status) {
        unchanged++;
        continue;
      }
      setLeadStatusValue(db, id, status);
      recordStatusChange(db, id, lead.lead_status, status);
      updated++;
    }
    return { updated, unchanged };
  })();
}

export function setLeadArchived(db: Db, id: number, archived: boolean): void {
  db.transaction(() => {
    const lead = requireLead(db, id);
    if ((lead.archived_at !== null) === archived) return;
    if (archived) archiveLead(db, id);
    else unarchiveLead(db, id);
    // An active lead must not belong to an archived company, so restoring brings the company back.
    const company = archived || lead.company_id === null ? undefined : findCompanyRow(db, lead.company_id);
    if (company?.archived_at) setCompanyArchivedAt(db, company.id, false);
    insertActivity(db, {
      leadId: id,
      type: 'Status Change',
      title: archived ? 'Lead archived' : 'Lead restored',
      description: company?.archived_at ? `Company "${company.company_name}" was restored too.` : undefined,
    });
  })();
}

export function listLeads(db: Db, query: LeadListQuery): Paged<LeadListItem> {
  const total = countLeadRows(db, query.filter);
  // If the last row of the last page went away, show the new last page.
  const page = Math.min(query.page, Math.max(1, Math.ceil(total / query.pageSize)));
  const rows = queryLeadRows(db, query.filter, query.sort, {
    limit: query.pageSize,
    offset: (page - 1) * query.pageSize,
  });
  return { items: rows.map(toListItem), total, page, pageSize: query.pageSize };
}

export function getLeadDetail(db: Db, id: number): LeadDetail {
  const row = requireLead(db, id);
  const company = row.company_id === null ? undefined : findCompanyRow(db, row.company_id);
  return {
    lead: toLead(row),
    company: company ? toCompany(company) : null,
    activities: activitiesForLead(db, id),
    calls: callsForLead(db, id),
    followups: followupsForLead(db, id),
    reminders: remindersForLead(db, id),
    meetings: meetingsForLead(db, id),
  };
}

/** Choices for the filters: configured values plus any others already in the data. */
export function getFilterOptions(db: Db): LeadFilterOptions {
  const used = distinctLeadValues(db);
  const merge = (a: readonly string[], b: readonly string[]) => [...new Set([...a, ...b])];
  return {
    statuses: merge(getSetting(db, 'lead_statuses'), used.statuses),
    sources: merge(getSetting(db, 'lead_sources'), used.sources),
    industries: used.industries,
  };
}
