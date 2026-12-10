/** Added by the independent test of Phases 3-4. Tests named KI-n cover bugs listed in docs/KNOWN_ISSUES.md. */
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportLeads } from '../../electron/services/export.service';
import { createImportSessions, type ImportSessions } from '../../electron/services/import/session';
import {
  createLead,
  getLeadDetail,
  listLeads,
  setLeadArchived,
  setLeadStatus,
} from '../../electron/services/leads.service';
import { listCompanies, setCompanyArchived } from '../../electron/services/companies.service';
import { guardCsvCell, unguardCsvCell } from '../../electron/services/spreadsheet';
import { planImport } from '../../src/pages/Leads/import/plan';
import type { DuplicateAction } from '../../shared/constants/lead';
import type { LeadFilter } from '../../shared/schemas/lead';
import { leadInput } from '../helpers/lead-input';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

let t: TestDatabase;
let sessions: ImportSessions;
beforeEach(() => {
  t = createTestDatabase();
  sessions = createImportSessions();
});
afterEach(() => t.cleanup());

function save(input: Parameters<typeof leadInput>[0]): number {
  const result = createLead(t.db, leadInput(input), { allowDuplicate: true });
  if (result.status !== 'saved') throw new Error('not saved');
  return result.id;
}

async function openCsv(content: string | Buffer) {
  const file = path.join(t.dir, 'in.csv');
  fs.writeFileSync(file, content);
  return sessions.open(file);
}

async function importCsv(content: string | Buffer, duplicateAction: DuplicateAction = 'skip') {
  const file = await openCsv(content);
  const mapping = file.preview.suggestedMapping;
  const analysis = sessions.analyse(t.db, file.token, 0, mapping);
  const result = sessions.run(t.db, { token: file.token, sheet: 0, mapping, duplicateAction, decisions: [] });
  return { analysis, result };
}

const filter = (overrides: Partial<LeadFilter> = {}): LeadFilter => ({
  search: '',
  status: '',
  source: '',
  industry: '',
  assignedFrom: '',
  assignedTo: '',
  show: 'active',
  ...overrides,
});
const sort = { key: 'contactName', direction: 'asc' } as const;
const search = (text: string) =>
  listLeads(t.db, { filter: filter({ search: text }), sort, page: 1, pageSize: 25 }).items.map((l) => l.contactName);

describe('filters with pagination, bulk update and export', () => {
  beforeEach(() => {
    for (let i = 1; i <= 80; i++) {
      save({
        contactName: `Person ${String(i).padStart(2, '0')}`,
        leadStatus: i % 2 ? 'New' : 'Contacted',
        company: { name: i % 4 ? 'Retail Co' : 'Mining Co', industry: i % 4 ? 'Retail' : 'Mining' },
      });
    }
  });

  const chosen = filter({ status: 'New', industry: 'Retail' });
  const pageOf = (page: number) => listLeads(t.db, { filter: chosen, sort, page, pageSize: 25 });

  it('shows every match exactly once across pages and exports all of them', async () => {
    const first = pageOf(1);
    const ids = [...first.items, ...pageOf(2).items].map((l) => l.id);
    expect(first.total).toBe(40);
    expect(new Set(ids).size).toBe(40);
    const file = path.join(t.dir, 'filtered.csv');
    expect(await exportLeads(t.db, { format: 'csv', ids: null, filter: chosen, sort }, file)).toBe(40);
  });

  it('bulk updates only the selected leads, even when they then leave the filter', () => {
    const selected = pageOf(2).items.map((l) => l.id);
    expect(setLeadStatus(t.db, selected, 'DNP')).toEqual({ updated: 15, unchanged: 0 });
    const dnp = listLeads(t.db, { filter: filter({ status: 'DNP' }), sort, page: 1, pageSize: 100 });
    expect(dnp.items.map((l) => l.id).sort()).toEqual([...selected].sort());
    expect(pageOf(2)).toMatchObject({ page: 1, total: 25 });
  });
});

describe('non-English text', () => {
  it('imports a UTF-16 file unchanged and recognises the same person again', async () => {
    const text = 'Contact name,Company name\r\nप्रिया शर्मा,नमूना उद्योग\r\n张伟,示例公司\r\n';
    const content = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
    expect((await importCsv(content)).result.created).toBe(2);
    expect(search('प्रिया')).toEqual(['प्रिया शर्मा']);
    expect((await importCsv(content)).result).toMatchObject({ created: 0, skipped: 2 });
  });

  it('finds an accented name typed with the same capitals', () => {
    save({ contactName: 'Élodie Brûlé' });
    expect(search('Élodie')).toEqual(['Élodie Brûlé']);
  });

  it('KI-10: finds an accented name whatever the capitals', () => {
    save({ contactName: 'Élodie Brûlé' });
    expect(search('élodie')).toEqual(['Élodie Brûlé']);
    expect(search('BRÛLÉ')).toEqual(['Élodie Brûlé']);
  });

  it('KI-10: does the same for companies, and still treats % as ordinary text', () => {
    save({ contactName: 'Person', company: { name: 'Ünal Örnek' } });
    const find = (text: string) =>
      listCompanies(t.db, { search: text, show: 'active', page: 1, pageSize: 25 }).items.map((c) => c.name);
    expect(find('ünal ö')).toEqual(['Ünal Örnek']);
    expect(find('%')).toEqual([]);
    expect(search('%')).toEqual([]);
  });
});

describe('spreadsheet safety', () => {
  it('stores formula-like text in Excel files as text, not as a formula', async () => {
    save({ contactName: '=HYPERLINK("x")', designation: '@SUM(A1)', notes: '+1+1' });
    const file = path.join(t.dir, 'out.xlsx');
    await exportLeads(t.db, { format: 'xlsx', ids: null, filter: filter(), sort }, file);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(file);
    const values: unknown[] = [];
    workbook.worksheets[0]!.getRow(2).eachCell((cell) => values.push(cell.value));
    expect(values).toContain('=HYPERLINK("x")');
    expect(values).toContain('@SUM(A1)');
    expect(values.every((v) => typeof v === 'string')).toBe(true);
  });

  // Confirmed in Microsoft Excel: this cell is calculated and shows -89910.
  it('KI-7: does not let Excel calculate a hyphenated phone number', () => {
    expect(guardCsvCell('+91-90000-00001')).not.toBe('+91-90000-00001');
  });

  it('gets a hyphenated phone number back unchanged', () => {
    expect(unguardCsvCell(guardCsvCell('+91-90000-00001'))).toBe('+91-90000-00001');
  });
});

describe('updating by import', () => {
  const row = (notes: string) => `Contact name,Mobile number,Notes\nAsha Verma,9000000001,${notes}\n`;

  it('KI-8: adds a new note even if its words already appear in the old notes', async () => {
    const id = save({ mobileNumber: '9000000001', notes: 'Do not call before 5 pm' });
    await importCsv(row('call'), 'update');
    expect(getLeadDetail(t.db, id).lead.notes).toBe('Do not call before 5 pm\ncall');
  });

  it('KI-8: does not add the same note twice', async () => {
    const id = save({ mobileNumber: '9000000001', notes: 'First line\nCall after lunch\nLast line' });
    const { result } = await importCsv(row('Call after lunch'), 'update');
    expect(result).toMatchObject({ updated: 0, skipped: 1 });
    expect(getLeadDetail(t.db, id).lead.notes).toBe('First line\nCall after lunch\nLast line');
  });

  it('KI-9: never makes notes too long for the edit form to save', async () => {
    const id = save({ mobileNumber: '9000000001', notes: 'x'.repeat(6000) });
    const { result } = await importCsv(row('y'.repeat(6000)), 'update');
    expect(getLeadDetail(t.db, id).lead.notes).toBe('x'.repeat(6000));
    expect(result.rows[0]).toMatchObject({ outcome: 'skipped', message: 'Nothing was updated.' });
    expect(result.rows[0]!.warnings.join(' ')).toMatch(/Notes were not added/);
  });
});

describe('what the confirmation step promises', () => {
  it('matches what the import then does', async () => {
    save({ mobileNumber: '9000000001' });
    const csv = 'Contact name,Mobile number,Designation\nAsha Verma,9000000001,Director\nNew Person,9000000002,\n,,\nSomeone,12,\n';
    for (const action of ['skip', 'update', 'create'] as const) {
      const other = createTestDatabase();
      try {
        createLead(other.db, leadInput({ mobileNumber: '9000000001' }), { allowDuplicate: true });
        const file = await openCsv(csv);
        const mapping = file.preview.suggestedMapping;
        const plan = planImport(sessions.analyse(other.db, file.token, 0, mapping), action, new Map());
        const result = sessions.run(other.db, { token: file.token, sheet: 0, mapping, duplicateAction: action, decisions: [] });
        expect([plan.add, plan.update]).toEqual([result.created, result.updated]);
      } finally {
        other.cleanup();
      }
    }
  });

  it('KI-12: does not promise an update for a row that changes nothing', async () => {
    save({ mobileNumber: '9000000001' });
    const { analysis, result } = await importCsv('Contact name,Mobile number\nAsha Verma,9000000001\n', 'update');
    expect(planImport(analysis, 'update', new Map()).update).toBe(result.updated);
    expect(planImport(analysis, 'update', new Map())).toMatchObject({ update: 0, unchanged: 1 });
  });
});

describe('archived companies', () => {
  it('KI-11: restoring a lead does not leave its company archived', () => {
    const id = save({ company: { name: 'Dormant Org' } });
    const companyId = getLeadDetail(t.db, id).company!.id;
    setLeadArchived(t.db, id, true);
    setCompanyArchived(t.db, companyId, true);
    setLeadArchived(t.db, id, false);
    expect(getLeadDetail(t.db, id).company!.archived).toBe(false);
  });

  it('KI-11: importing a lead into an archived company restores the company', async () => {
    const first = save({ company: { name: 'Dormant Org' } });
    const companyId = getLeadDetail(t.db, first).company!.id;
    setLeadArchived(t.db, first, true);
    setCompanyArchived(t.db, companyId, true);
    const { result } = await importCsv('Contact name,Company name\nNew Person,Dormant Org\n');
    expect(getLeadDetail(t.db, result.rows[0]!.leadId!).company).toMatchObject({ id: companyId, archived: false });
    expect(result.rows[0]!.warnings.join(' ')).toMatch(/restored/);
  });
});
