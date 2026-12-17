import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportLeads } from '../../electron/services/export.service';
import { createImportSessions } from '../../electron/services/import/session';
import { createLead, getLeadDetail, setLeadArchived } from '../../electron/services/leads.service';
import { guardCsvCell, unguardCsvCell } from '../../electron/services/spreadsheet';
import type { ExportLeadsInput } from '../../shared/schemas/lead';
import { leadInput } from '../helpers/lead-input';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

let t: TestDatabase;
let ids: number[];
beforeEach(() => {
  t = createTestDatabase();
  ids = [
    leadInput({
      contactName: 'Asha Verma',
      designation: 'Head, "Buying"',
      mobileNumber: '+91 90000 00001',
      email: 'asha@example.com',
      leadStatus: 'Interested',
      leadSource: 'Referral',
      assignedDate: '2026-12-01',
      notes: '=1+1\nsecond line',
      company: { name: 'Café Industries', industry: 'Food', location: 'Pune' },
    }),
    leadInput({ contactName: 'Rohan Mehta', mobileNumber: '09000000002' }),
    leadInput({ contactName: 'Archived Person' }),
  ].map((input) => {
    const result = createLead(t.db, input, { allowDuplicate: false });
    if (result.status !== 'saved') throw new Error('not saved');
    return result.id;
  });
  setLeadArchived(t.db, ids[2]!, true);
});
afterEach(() => t.cleanup());

const input = (overrides: Partial<ExportLeadsInput> = {}): ExportLeadsInput => ({
  format: 'csv',
  ids: null,
  filter: { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'active' },
  sort: { key: 'contactName', direction: 'asc' },
  ...overrides,
});

describe('exporting leads', () => {
  it.each(['csv', 'xlsx'] as const)('writes a %s file that imports back with the same details', async (format) => {
    const file = path.join(t.dir, `out.${format}`);
    expect(await exportLeads(t.db, input({ format }), file)).toBe(2);

    const other = createTestDatabase();
    try {
      const sessions = createImportSessions();
      const opened = await sessions.open(file);
      const result = sessions.run(other.db, {
        token: opened.token,
        sheet: 0,
        mapping: opened.preview.suggestedMapping,
        duplicateAction: 'skip',
        decisions: [],
      });
      expect(result).toMatchObject({ total: 2, created: 2 });
      const copy = getLeadDetail(other.db, result.rows[0]!.leadId!);
      const original = getLeadDetail(t.db, ids[0]!);
      // An import keeps only name, company, designation, numbers, LinkedIn, email and
      // remarks. Status, source, assigned date and company details are exported but not imported.
      const kept = (lead: typeof copy.lead) => ({
        contactName: lead.contactName,
        designation: lead.designation,
        mobileNumber: lead.mobileNumber,
        alternativeMobile: lead.alternativeMobile,
        email: lead.email,
        linkedinUrl: lead.linkedinUrl,
        notes: lead.notes,
      });
      expect(kept(copy.lead)).toEqual(kept(original.lead));
      expect(copy.company?.name).toBe(original.company?.name);
      expect(copy.lead).toMatchObject({ leadStatus: 'New', leadSource: '', assignedDate: '' });
      expect(copy.company).toMatchObject({ industry: '', location: '' });
    } finally {
      other.cleanup();
    }
  });

  it('exports only the selected leads, archived ones included', async () => {
    const file = path.join(t.dir, 'selected.csv');
    expect(await exportLeads(t.db, input({ ids: [ids[2]!, ids[1]!] }), file)).toBe(2);
    const text = fs.readFileSync(file, 'utf8');
    expect(text).toContain('Archived Person');
    expect(text).toContain('Rohan Mehta');
    expect(text).not.toContain('Asha');
  });

  it('exports what the filter shows', async () => {
    const file = path.join(t.dir, 'filtered.csv');
    expect(await exportLeads(t.db, input({ filter: { ...input().filter, status: 'Interested' } }), file)).toBe(1);
  });

  it('keeps phone numbers as text in Excel', async () => {
    const file = path.join(t.dir, 'out.xlsx');
    await exportLeads(t.db, input({ format: 'xlsx' }), file);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(file);
    expect(workbook.worksheets[0]!.getRow(3).getCell(3).value).toBe('09000000002');
  });

  it('stops CSV cells running as formulas without altering phone numbers', () => {
    expect(guardCsvCell('=1+1')).toBe("'=1+1");
    expect(guardCsvCell('@cmd')).toBe("'@cmd");
    expect(guardCsvCell('+cmd|x')).toBe("'+cmd|x");
    expect(guardCsvCell('+91 90000 00001')).toBe('+91 90000 00001');
    expect(unguardCsvCell(guardCsvCell('=1+1'))).toBe('=1+1');
    expect(unguardCsvCell("'quoted'")).toBe("'quoted'");
  });

  // Each of these was seen to be changed by Microsoft Excel when left as written.
  it.each([
    '+91-90000-00001',
    '+1-202-555-0100',
    '+919000000011',
    '-9000000001',
    '09000000012',
    '919000000011',
    '(9000000001)',
    '98765.43210',
    '+91 - 90000 - 00001',
  ])('keeps %s as text in a CSV file and gets it back', (phone) => {
    expect(guardCsvCell(phone)).toBe(`'${phone}`);
    expect(unguardCsvCell(guardCsvCell(phone))).toBe(phone);
  });

  // Excel shows these as written, so they are not given a visible apostrophe.
  it.each(['+91 90000 00001', '+1 (202) 555-0100', '022-2345-6789', '9000000001', '2026-12-01', 'Asha Verma', ''])(
    'leaves %s unchanged',
    (value) => {
      expect(guardCsvCell(value)).toBe(value);
      expect(unguardCsvCell(value)).toBe(value);
    },
  );

  it('returns text that already starts with an apostrophe exactly', () => {
    for (const value of ["'+919000000011", "'09000000012", "''=1+1", "'quoted'", "'+91 90000 00001"]) {
      expect(unguardCsvCell(guardCsvCell(value))).toBe(value);
    }
  });

  it('imports an exported CSV with every phone number exactly as saved', async () => {
    const phones = ['+91-90000-00011', '+919000000012', '09000000013', '919000000014', '(9000000015)', '+91 90000 00016'];
    const source = createTestDatabase();
    const other = createTestDatabase();
    try {
      phones.forEach((mobileNumber, i) =>
        createLead(source.db, leadInput({ contactName: `Phone ${i}`, mobileNumber }), { allowDuplicate: true }),
      );
      const file = path.join(source.dir, 'phones.csv');
      await exportLeads(source.db, input(), file);
      const sessions = createImportSessions();
      const opened = await sessions.open(file);
      const result = sessions.run(other.db, {
        token: opened.token,
        sheet: 0,
        mapping: opened.preview.suggestedMapping,
        duplicateAction: 'skip',
        decisions: [],
      });
      expect(result.rows.map((r) => getLeadDetail(other.db, r.leadId!).lead.mobileNumber)).toEqual(phones);
    } finally {
      source.cleanup();
      other.cleanup();
    }
  });

  it('explains when the file cannot be written', async () => {
    await expect(exportLeads(t.db, input(), t.dir)).rejects.toThrow(/could not be saved/);
  });
});
