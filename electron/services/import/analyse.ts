import type { Db } from '../../../database/db';
import { companiesByName, companyKey } from '../../../database/repositories/companies.repository';
import type { LeadWithCompanyRow } from '../../../database/repositories/leads.repository';
import { getSetting } from '../../../database/repositories/settings.repository';
import { IMPORT_FIELDS, type ImportFieldKey } from '../../../shared/constants/lead';
import type { ColumnMapping } from '../../../shared/schemas/import';
import { isCalendarDate, leadInputSchema, type LeadInput } from '../../../shared/schemas/lead';
import type { ImportAnalysis, ImportRow, ImportRowCheck } from '../../../shared/types/leads';
import { normalizeName } from '../../../shared/utils/normalize';
import { AppError } from '../../ipc/errors';
import { DuplicateIndex, type DuplicateHit } from '../duplicates';
import { keysOfInput, toDuplicateMatch } from '../lead-mapping';
import { buildLeadIndex } from '../leads.service';
import { unguardCsvCell } from '../spreadsheet';
import type { SheetData } from './read-file';
import { FIELD_LABELS, planLeadUpdate } from './update';

export { FIELD_LABELS };

/** One data row after validation and duplicate detection. */
export interface PreparedRow {
  check: ImportRowCheck;
  cells: string[];
  /** Null for blank and invalid rows. */
  input: LeadInput | null;
  /** Fields the file actually has a value for; only these may update an existing lead. */
  provided: ReadonlySet<ImportFieldKey>;
  /** Existing leads this row appears to duplicate. */
  hits: DuplicateHit<LeadWithCompanyRow>[];
}

/** Guesses the mapping from the headings. The user can change it. */
export function suggestMapping(headers: string[]): ColumnMapping {
  const normalized = headers.map((h) => normalizeName(h));
  const mapping: ColumnMapping = {};
  const used = new Set<number>();
  const claim = (key: ImportFieldKey, names: readonly string[]) => {
    if (mapping[key] !== undefined) return;
    for (const name of names) {
      const wanted = normalizeName(name);
      const index = normalized.findIndex((h, i) => h === wanted && !used.has(i));
      if (index >= 0) {
        mapping[key] = index;
        used.add(index);
        return;
      }
    }
  };
  // Exact field names first, so an alias never takes a column another field names exactly.
  for (const field of IMPORT_FIELDS) claim(field.key, [field.label]);
  for (const field of IMPORT_FIELDS) claim(field.key, field.aliases);
  return mapping;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Returns yyyy-MM-dd, or null if the text is not a real date. */
export function parseImportDate(value: string, monthFirst: boolean): string | null {
  const build = (y: string, m: number, d: string) => {
    const result = `${y}-${String(m).padStart(2, '0')}-${d.padStart(2, '0')}`;
    return isCalendarDate(result) ? result : null;
  };
  let match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T].*)?$/.exec(value);
  if (match) return build(match[1]!, Number(match[2]), match[3]!);
  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(value);
  if (match) {
    const [first, second] = [match[1]!, match[2]!];
    return monthFirst ? build(match[3]!, Number(first), second) : build(match[3]!, Number(second), first);
  }
  match = /^(\d{1,2})[ -]([A-Za-z]{3,9})[ ,-]+(\d{4})$/.exec(value);
  if (match) {
    const month = MONTHS.indexOf(match[2]!.slice(0, 3).toLowerCase()) + 1;
    return month > 0 ? build(match[3]!, month, match[1]!) : null;
  }
  return null;
}

/** Text people type to mean "nothing" in a phone or email cell. */
const PLACEHOLDER = /^(n\.?\/?a\.?|nil|none|null|-+|\.+)$/i;
const PHONE_AND_EMAIL: readonly ImportFieldKey[] = ['mobileNumber', 'alternativeMobile', 'email'];
const COMPANY_DETAILS = ['companyWebsite', 'industry', 'location', 'address', 'companyDescription'] as const;

const SCHEMA_FIELDS: Record<string, ImportFieldKey> = {
  'company.name': 'companyName',
  'company.website': 'companyWebsite',
  'company.industry': 'industry',
  'company.location': 'location',
  'company.address': 'address',
  'company.description': 'companyDescription',
};

interface Context {
  mapping: ColumnMapping;
  statuses: string[];
  sources: string[];
  monthFirst: boolean;
}

function readRow(row: ImportRow, context: Context) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const failed = new Set<ImportFieldKey>();
  const fail = (key: ImportFieldKey, message: string) => {
    failed.add(key);
    errors.push(message);
  };

  const values = {} as Record<ImportFieldKey, string>;
  for (const { key, label } of IMPORT_FIELDS) {
    const column = context.mapping[key];
    let value = column === undefined ? '' : unguardCsvCell(row.cells[column] ?? '').trim();
    if (PHONE_AND_EMAIL.includes(key) && PLACEHOLDER.test(value)) {
      warnings.push(`${label} "${value}" was treated as empty.`);
      value = '';
    }
    values[key] = value;
  }
  const provided = new Set(IMPORT_FIELDS.map((f) => f.key).filter((key) => values[key] !== ''));

  for (const key of ['mobileNumber', 'alternativeMobile'] as const) {
    if (/^\d+(\.\d+)?e\+?\d+$/i.test(values[key])) {
      fail(
        key,
        `${FIELD_LABELS[key]} is in scientific notation (${values[key]}), so digits are lost. Format the column as Text in Excel.`,
      );
    }
  }

  const match = (list: string[], value: string) => list.find((v) => v.toLowerCase() === value.toLowerCase());

  if (values.leadStatus) {
    const known = match(context.statuses, values.leadStatus);
    if (known) values.leadStatus = known;
    else fail('leadStatus', `Status "${values.leadStatus}" is not one of: ${context.statuses.join(', ')}.`);
  }
  const defaultStatus = match(context.statuses, 'New') ?? context.statuses[0]!;

  if (values.leadSource) {
    const known = match(context.sources, values.leadSource);
    if (known) values.leadSource = known;
    else warnings.push(`Source "${values.leadSource}" is not in your list of sources; it is kept as written.`);
  }

  if (values.assignedDate) {
    const date = parseImportDate(values.assignedDate, context.monthFirst);
    if (date) values.assignedDate = date;
    else {
      const example = context.monthFirst ? '12/31/2026' : '31/12/2026';
      fail('assignedDate', `Assigned date "${values.assignedDate}" is not a date. Use ${example} or 2026-12-31.`);
    }
  }

  // Company details cannot be saved without a company, so keep them in the notes.
  let notes = values.notes;
  const orphaned = values.companyName ? [] : COMPANY_DETAILS.filter((key) => values[key]);
  if (orphaned.length > 0) {
    notes = [notes, ...orphaned.map((key) => `${FIELD_LABELS[key]}: ${values[key]}`)].filter(Boolean).join('\n');
    warnings.push(`No company name, so ${orphaned.map((k) => FIELD_LABELS[k]).join(', ')} was added to the notes.`);
    provided.add('notes');
    for (const key of orphaned) {
      provided.delete(key);
      values[key] = '';
    }
  }

  const candidate = {
    contactName: values.contactName,
    designation: values.designation,
    mobileNumber: values.mobileNumber,
    alternativeMobile: values.alternativeMobile,
    email: values.email,
    linkedinUrl: values.linkedinUrl,
    leadStatus: values.leadStatus && !failed.has('leadStatus') ? values.leadStatus : defaultStatus,
    leadSource: values.leadSource,
    assignedDate: failed.has('assignedDate') ? '' : values.assignedDate,
    notes,
    company: {
      id: null,
      name: values.companyName,
      website: values.companyWebsite,
      industry: values.industry,
      location: values.location,
      address: values.address,
      description: values.companyDescription,
    },
  };

  const parsed = leadInputSchema.safeParse(candidate);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.join('.');
      const key = SCHEMA_FIELDS[path] ?? (path as ImportFieldKey);
      if (failed.has(key)) continue;
      const label = FIELD_LABELS[key] ?? path;
      const value = values[key];
      const shown = value && value.length <= 60 ? ` "${value}"` : '';
      fail(key, value ? `${label}${shown}: ${issue.message}.` : `${label} is missing.`);
    }
  }

  return { values, provided, errors, warnings, input: errors.length === 0 && parsed.success ? parsed.data : null };
}

export function assertMapping(sheet: SheetData, mapping: ColumnMapping): void {
  if (sheet.problem) throw new AppError('VALIDATION', sheet.problem);
  if (mapping.contactName === undefined) {
    throw new AppError('VALIDATION', 'Choose the column that holds the contact name.');
  }
  if (Object.values(mapping).some((column) => column !== undefined && column >= sheet.headers.length)) {
    throw new AppError('VALIDATION', 'The column mapping does not match this sheet. Map the columns again.');
  }
}

/** Validates every row and finds duplicates, both of saved leads and within the file. Read-only. */
export function analyseSheet(db: Db, sheet: SheetData, mapping: ColumnMapping): PreparedRow[] {
  assertMapping(sheet, mapping);
  const context: Context = {
    mapping,
    statuses: getSetting(db, 'lead_statuses'),
    sources: getSetting(db, 'lead_sources'),
    monthFirst: getSetting(db, 'date_format') === 'MM/dd/yyyy',
  };
  const saved = buildLeadIndex(db);
  const inFile = new DuplicateIndex<number>();
  const companies = companiesByName(db);

  return sheet.rows.map((row): PreparedRow => {
    const base = { rowNumber: row.rowNumber, errors: [], warnings: [], matches: [], sameAsRows: [], unchangedLeadIds: [] };
    if (row.cells.every((c) => c === '')) {
      return {
        check: { ...base, state: 'blank', contactName: '', companyName: '', mobileNumber: '', email: '' },
        cells: row.cells,
        input: null,
        provided: new Set(),
        hits: [],
      };
    }

    const { values, provided, errors, warnings, input } = readRow(row, context);
    const shown = {
      contactName: values.contactName,
      companyName: values.companyName,
      mobileNumber: values.mobileNumber,
      email: values.email,
    };
    if (!input) {
      return { check: { ...base, ...shown, state: 'invalid', errors, warnings }, cells: row.cells, input, provided, hits: [] };
    }

    const keys = keysOfInput(input);
    const hits = saved.find(keys);
    const sameAsRows = inFile.find(keys).map((h) => h.ref).sort((a, b) => a - b);
    inFile.add(keys, row.rowNumber);

    const company = input.company.name ? companies.get(companyKey(input.company.name)) : undefined;
    if (company?.archived_at) {
      warnings.push(`Company "${company.company_name}" is archived. Adding a lead to it restores it.`);
    }

    return {
      check: {
        ...base,
        ...shown,
        state: hits.length > 0 || sameAsRows.length > 0 ? 'duplicate' : 'new',
        warnings,
        matches: hits.map(toDuplicateMatch),
        sameAsRows,
        unchangedLeadIds: hits
          .filter((h) => planLeadUpdate(db, h.ref, input, provided).changes.length === 0)
          .map((h) => h.ref.id),
      },
      cells: row.cells,
      input,
      provided,
      hits,
    };
  });
}

export function toAnalysis(prepared: PreparedRow[]): ImportAnalysis {
  const counts = { total: prepared.length, new: 0, duplicate: 0, invalid: 0, blank: 0 };
  for (const row of prepared) counts[row.check.state]++;
  return { rows: prepared.map((r) => r.check), counts };
}
