import type { Db } from '../../database/db';
import {
  companiesByName,
  companyKey,
  countActiveLeads,
  findCompanyRow,
  insertCompanyRow,
  queryCompanyRows,
  allCompanyRows,
  setCompanyArchivedAt,
  updateCompanyRow,
  type CompanyRow,
  type CompanyValues,
} from '../../database/repositories/companies.repository';
import { leadRowsForCompany } from '../../database/repositories/leads.repository';
import type { CompanyInput, CompanyListQuery, LeadInput } from '../../shared/schemas/lead';
import type { Company, CompanyDetail, CompanyListItem, Paged } from '../../shared/types/leads';
import { AppError } from '../ipc/errors';
import { toListItem } from './lead-mapping';

export function toCompany(row: CompanyRow): Company {
  return {
    id: row.id,
    name: row.company_name,
    website: row.website ?? '',
    industry: row.industry ?? '',
    location: row.location ?? '',
    address: row.address ?? '',
    description: row.description ?? '',
    archived: row.archived_at !== null,
  };
}

export function toCompanyValues(input: CompanyInput): CompanyValues {
  return {
    company_name: input.name,
    website: input.website || null,
    industry: input.industry || null,
    location: input.location || null,
    address: input.address || null,
    description: input.description || null,
  };
}

/** Existing values win; only blank fields are taken from `extra`. Returns null if nothing is added. */
export function fillBlankCompanyFields(row: CompanyRow, extra: CompanyValues): CompanyValues | null {
  const merged: CompanyValues = {
    company_name: row.company_name,
    website: row.website || extra.website,
    industry: row.industry || extra.industry,
    location: row.location || extra.location,
    address: row.address || extra.address,
    description: row.description || extra.description,
  };
  const changed = (Object.keys(merged) as (keyof CompanyValues)[]).some((k) => (merged[k] ?? '') !== (row[k] ?? ''));
  return changed ? merged : null;
}

/** True if `values` holds a company detail that differs from the saved one. */
export function hasOtherDetails(row: CompanyRow, values: CompanyValues): boolean {
  return (['website', 'industry', 'location', 'address', 'description'] as const).some(
    (field) => values[field] && values[field] !== row[field],
  );
}

/**
 * Returns the company id for the lead form, creating the company if it is new.
 * Picking an existing company (id set) saves edits to its details; typing the name
 * of an existing one links to it and only fills blank details. The saved name is
 * only rewritten from a lead that already belongs to the company (`currentId`), so
 * typing it in lower case while adding someone does not rename it. Call inside a transaction.
 */
export function resolveFormCompany(db: Db, input: LeadInput['company'], currentId: number | null = null): number | null {
  if (!input.name) return null;
  const { id, ...details } = input;
  const values = toCompanyValues(details);

  const picked = id === null ? undefined : findCompanyRow(db, id);
  if (picked && companyKey(picked.company_name) === companyKey(input.name)) {
    if (picked.id !== currentId) values.company_name = picked.company_name;
    const changed = (Object.keys(values) as (keyof CompanyValues)[]).some((k) => (values[k] ?? '') !== (picked[k] ?? ''));
    if (changed) updateCompanyRow(db, picked.id, values);
    if (picked.archived_at) setCompanyArchivedAt(db, picked.id, false);
    return picked.id;
  }

  const existing = companiesByName(db).get(companyKey(input.name));
  if (existing) {
    const filled = fillBlankCompanyFields(existing, values);
    if (filled) updateCompanyRow(db, existing.id, filled);
    if (existing.archived_at) setCompanyArchivedAt(db, existing.id, false);
    return existing.id;
  }
  return insertCompanyRow(db, values);
}

function requireCompany(db: Db, id: number): CompanyRow {
  const row = findCompanyRow(db, id);
  if (!row) throw new AppError('NOT_FOUND', 'That company could not be found.');
  return row;
}

function assertNameFree(db: Db, name: string, ownId: number | null): void {
  const clash = allCompanyRows(db).find((c) => c.id !== ownId && companyKey(c.company_name) === companyKey(name));
  if (!clash) return;
  const hint = clash.archived_at ? ' It is archived; restore it instead.' : '';
  throw new AppError('CONFLICT', `A company called "${clash.company_name}" already exists.${hint}`);
}

export function listCompanies(db: Db, query: CompanyListQuery): Paged<CompanyListItem> {
  const { rows, total, page } = queryCompanyRows(db, query);
  return {
    items: rows.map((r) => ({ ...toCompany(r), activeLeads: r.active_leads })),
    total,
    page,
    pageSize: query.pageSize,
  };
}

/** Active companies, for the suggestions in the lead form. */
export function companyOptions(db: Db): Company[] {
  return allCompanyRows(db)
    .filter((c) => c.archived_at === null)
    .map(toCompany);
}

export function getCompanyDetail(db: Db, id: number): CompanyDetail {
  const company = toCompany(requireCompany(db, id));
  return { company, leads: leadRowsForCompany(db, id).map(toListItem) };
}

export function createCompany(db: Db, input: CompanyInput): { id: number } {
  return db.transaction(() => {
    assertNameFree(db, input.name, null);
    return { id: insertCompanyRow(db, toCompanyValues(input)) };
  })();
}

export function updateCompany(db: Db, id: number, input: CompanyInput): { id: number } {
  return db.transaction(() => {
    const row = requireCompany(db, id);
    if (companyKey(row.company_name) !== companyKey(input.name)) assertNameFree(db, input.name, id);
    updateCompanyRow(db, id, toCompanyValues(input));
    return { id };
  })();
}

export function setCompanyArchived(db: Db, id: number, archived: boolean): void {
  db.transaction(() => {
    const row = requireCompany(db, id);
    if ((row.archived_at !== null) === archived) return;
    if (archived) {
      const active = countActiveLeads(db, id);
      if (active > 0) {
        throw new AppError(
          'CONFLICT',
          `This company still has ${active} active ${active === 1 ? 'lead' : 'leads'}. Archive them or move them to another company first.`,
        );
      }
    }
    setCompanyArchivedAt(db, id, archived);
  })();
}
