import { format } from 'date-fns';
import type { Db } from '../../database/db';
import { queryLeadRows, type LeadWithCompanyRow } from '../../database/repositories/leads.repository';
import { IMPORT_FIELDS, type ImportFieldKey } from '../../shared/constants/lead';
import type { ExportLeadsInput } from '../../shared/schemas/lead';
import { writeTable } from './spreadsheet';

const FIELD_VALUES: Record<ImportFieldKey, (row: LeadWithCompanyRow) => string | null> = {
  contactName: (r) => r.contact_name,
  designation: (r) => r.designation,
  mobileNumber: (r) => r.mobile_number,
  alternativeMobile: (r) => r.alternative_mobile,
  email: (r) => r.email,
  linkedinUrl: (r) => r.linkedin_url,
  companyName: (r) => r.company_name,
  companyWebsite: (r) => r.company_website,
  industry: (r) => r.company_industry,
  location: (r) => r.company_location,
  address: (r) => r.company_address,
  companyDescription: (r) => r.company_description,
  leadStatus: (r) => r.lead_status,
  leadSource: (r) => r.lead_source,
  assignedDate: (r) => r.assigned_date,
  notes: (r) => r.notes,
};

const localDateTime = (iso: string | null) => (iso ? format(new Date(iso), 'yyyy-MM-dd HH:mm') : '');

/** The selected leads, or every lead matching the filter, in the order shown on screen. */
export function leadsToExport(db: Db, input: ExportLeadsInput): LeadWithCompanyRow[] {
  if (!input.ids) return queryLeadRows(db, input.filter, input.sort);
  const wanted = new Set(input.ids);
  const everything = { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'all' as const };
  return queryLeadRows(db, everything, input.sort).filter((r) => wanted.has(r.id));
}

export function exportTable(rows: LeadWithCompanyRow[]): { headers: string[]; rows: string[][] } {
  return {
    headers: [...IMPORT_FIELDS.map((f) => f.label), 'Last contacted', 'Next follow-up', 'Archived'],
    rows: rows.map((row) => [
      ...IMPORT_FIELDS.map((f) => FIELD_VALUES[f.key](row) ?? ''),
      localDateTime(row.last_contacted_at),
      localDateTime(row.next_followup_at),
      row.archived_at ? 'Yes' : 'No',
    ]),
  };
}

export async function exportLeads(db: Db, input: ExportLeadsInput, filePath: string): Promise<number> {
  const table = exportTable(leadsToExport(db, input));
  await writeTable(filePath, input.format, 'Leads', table.headers, table.rows);
  return table.rows.length;
}
