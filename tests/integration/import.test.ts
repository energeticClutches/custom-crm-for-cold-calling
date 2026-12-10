import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createImportSessions, type ImportSessions } from '../../electron/services/import/session';
import { parseImportDate, suggestMapping } from '../../electron/services/import/analyse';
import { createLead, getLeadDetail, setLeadArchived } from '../../electron/services/leads.service';
import type { ImportRunInput } from '../../shared/schemas/import';
import type { ImportFileInfo } from '../../shared/types/leads';
import { leadInput } from '../helpers/lead-input';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

let t: TestDatabase;
let sessions: ImportSessions;
beforeEach(() => {
  t = createTestDatabase();
  sessions = createImportSessions();
});
afterEach(() => t.cleanup());

function writeFile(name: string, content: string | Buffer): string {
  const file = path.join(t.dir, name);
  fs.writeFileSync(file, content);
  return file;
}

const openCsv = (content: string) => sessions.open(writeFile('leads.csv', content));

function analyse(file: ImportFileInfo) {
  return sessions.analyse(t.db, file.token, file.preview.sheet, file.preview.suggestedMapping);
}

function run(file: ImportFileInfo, options: Partial<Pick<ImportRunInput, 'duplicateAction' | 'decisions'>> = {}) {
  return sessions.run(t.db, {
    token: file.token,
    sheet: file.preview.sheet,
    mapping: file.preview.suggestedMapping,
    duplicateAction: 'skip',
    decisions: [],
    ...options,
  });
}

function save(input: Parameters<typeof leadInput>[0]): number {
  const result = createLead(t.db, leadInput(input), { allowDuplicate: true });
  if (result.status !== 'saved') throw new Error('not saved');
  return result.id;
}

const all = (table: string) => t.db.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as Record<string, unknown>[];
const snapshot = () => ({ leads: all('leads'), companies: all('companies'), activities: all('activities') });

/** Every row that existed before is still exactly as it was (new rows are allowed). */
function expectUntouched(before: ReturnType<typeof snapshot>, except: { leads?: number[]; companies?: number[] } = {}) {
  const after = snapshot();
  for (const table of ['leads', 'companies', 'activities'] as const) {
    const skip = new Set(table === 'activities' ? [] : except[table]);
    for (const row of before[table]) {
      if (skip.has(row['id'] as number)) continue;
      expect(after[table].find((r) => r['id'] === row['id'])).toEqual(row);
    }
  }
}

const HEADER = 'Contact name,Company name,Mobile number,Email,Designation,Industry,Status,Notes';

describe('reading files', () => {
  it('reads a CSV with a byte order mark, quotes, commas and blank rows', async () => {
    const file = await openCsv('\uFEFFName,Company,Phone,Remarks\r\n"Verma, Asha",Example,9000000001,"line one\nline two"\r\n\r\nRohan,Example,9000000002,\r\n\r\n');
    expect(file.preview.headers).toEqual(['Name', 'Company', 'Phone', 'Remarks']);
    expect(file.preview.suggestedMapping).toEqual({ contactName: 0, companyName: 1, mobileNumber: 2, notes: 3 });
    expect(file.preview.rowCount).toBe(3);
    expect(file.preview.sampleRows.map((r) => r.rowNumber)).toEqual([2, 3, 4]);
    expect(file.preview.sampleRows[0]?.cells[0]).toBe('Verma, Asha');
  });

  it('reads semicolon files and the old Windows text encoding', async () => {
    const file = await sessions.open(writeFile('w.csv', Buffer.from('Name;Company\r\nRen\xe9e;Caf\xe9 Ltd\r\n', 'latin1')));
    expect(file.preview.sampleRows[0]?.cells).toEqual(['Renée', 'Café Ltd']);
  });

  it('reads tab-separated files and single-column files', async () => {
    expect((await openCsv('Name\tCompany\nAsha\tExample, Ltd\n\n')).preview.sampleRows[0]?.cells).toEqual(['Asha', 'Example, Ltd']);
    expect((await openCsv('Name\nAsha; Verma\n')).preview.headers).toEqual(['Name']);
  });

  it('reads an Excel workbook with number, date, formula, link and rich text cells', async () => {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('Empty');
    const sheet = workbook.addWorksheet('Leads');
    sheet.addRow(['Contact name', 'Mobile number', 'Email', 'Assigned date', 'Company name']);
    sheet.addRow([
      { richText: [{ text: 'Asha ' }, { text: 'Verma' }] },
      919000000001,
      { text: 'asha@example.com', hyperlink: 'mailto:asha@example.com' },
      new Date(Date.UTC(2026, 11, 1)),
      { formula: '"Example "&"Industries"', result: 'Example Industries' },
    ]);
    sheet.getRow(4).values = ['Rohan Mehta'];
    const target = path.join(t.dir, 'book.xlsx');
    await workbook.xlsx.writeFile(target);

    const file = await sessions.open(target);
    expect(file.sheets.map((s) => s.name)).toEqual(['Empty', 'Leads']);
    expect(file.preview.sheet).toBe(1);
    expect(sessions.preview(file.token, 0).problem).toBe('This sheet is empty.');
    expect(file.preview.sampleRows[0]?.cells).toEqual([
      'Asha Verma',
      '919000000001',
      'asha@example.com',
      '2026-12-01',
      'Example Industries',
    ]);

    const result = run(file);
    expect(result).toMatchObject({ total: 3, created: 2, skipped: 1 });
    expect(result.rows.map((r) => [r.rowNumber, r.outcome])).toEqual([
      [2, 'created'],
      [3, 'skipped'],
      [4, 'created'],
    ]);
    expect(getLeadDetail(t.db, result.rows[0]!.leadId!).lead).toMatchObject({
      mobileNumber: '919000000001',
      assignedDate: '2026-12-01',
    });
  });

  it.each([
    ['empty.csv', '', /empty/i],
    ['bad.xlsx', 'this is not a zip file', /could not be read/],
    ['old.xls', 'x', /\.xls files are not supported/],
    ['notes.txt', 'x', /Excel \(\.xlsx\) or CSV/],
    ['quote.csv', 'Name\n"never closed\n', /quotation mark/],
    ['binary.csv', 'Name\u0000\u0001', /does not look like a CSV/],
  ])('rejects %s with a readable message', async (name, content, message) => {
    await expect(sessions.open(writeFile(name, content))).rejects.toThrow(message);
  });

  it('rejects a missing file', async () => {
    await expect(sessions.open(path.join(t.dir, 'nope.csv'))).rejects.toThrow(/could not be opened/);
  });

  it('explains header problems', async () => {
    expect((await openCsv('Name,Company\n')).preview.problem).toMatch(/no rows to import/);
    const file = await openCsv('Name,,Name\nA,b,C\n');
    expect(file.preview.headers).toEqual(['Name', 'Column B', 'Name (2)']);
    expect(file.preview.warnings).toEqual(['Column B has no heading.', 'The heading "Name" appears more than once.']);
  });

  it('refuses too many rows instead of cutting the file short', async () => {
    const file = await openCsv(`Name\n${'x\n'.repeat(10001)}`);
    expect(file.preview.problem).toMatch(/10,001 rows/);
    expect(() => run(file)).toThrow(/10,001 rows/);
  });

  it('recognises common headings', () => {
    expect(
      suggestMapping(['Full Name', 'Job Title', 'Phone', 'Alt Number', 'E-mail', 'LinkedIn', 'Organisation', 'Website', 'City', 'Lead Status', 'Remarks', 'Unrelated']),
    ).toEqual({
      contactName: 0,
      designation: 1,
      mobileNumber: 2,
      alternativeMobile: 3,
      email: 4,
      linkedinUrl: 5,
      companyName: 6,
      companyWebsite: 7,
      location: 8,
      leadStatus: 9,
      notes: 10,
    });
  });

  it('reads dates day first unless the settings say month first', () => {
    expect(parseImportDate('03/04/2026', false)).toBe('2026-04-03');
    expect(parseImportDate('03/04/2026', true)).toBe('2026-03-04');
    expect(parseImportDate('2026-04-03', false)).toBe('2026-04-03');
    expect(parseImportDate('3 Apr 2026', false)).toBe('2026-04-03');
    expect(parseImportDate('03-April-2026', false)).toBe('2026-04-03');
    expect(parseImportDate('31/02/2026', false)).toBeNull();
    expect(parseImportDate('soon', false)).toBeNull();
  });
});

describe('validating rows', () => {
  it('needs a column for the contact name', async () => {
    const file = await openCsv('Company\nExample\n');
    expect(() => analyse(file)).toThrow(/contact name/);
  });

  it('explains what is wrong with each bad row', async () => {
    const file = await openCsv(
      'Contact name,Mobile number,Email,Status,Assigned date\n' +
        ',9000000001,,,\n' +
        'Bad Phone,12,,,\n' +
        'Sci Phone,9.19E+11,,,\n' +
        'Bad Email,,asha at example,,\n' +
        'Bad Status,,,Maybe,\n' +
        'Bad Date,,,,yesterday\n' +
        'Fine,N/A,-,interested,01/12/2026\n',
    );
    const { rows, counts } = analyse(file);
    expect(counts).toEqual({ total: 7, new: 1, duplicate: 0, invalid: 6, blank: 0 });
    expect(rows.map((r) => r.errors.join(' '))).toEqual([
      expect.stringContaining('Contact name is missing'),
      expect.stringContaining('Mobile number "12"'),
      expect.stringContaining('scientific notation'),
      expect.stringContaining('Email'),
      expect.stringContaining('Status "Maybe" is not one of'),
      expect.stringContaining('is not a date'),
      '',
    ]);
    expect(rows[6]?.warnings).toHaveLength(2);

    const result = run(file);
    expect(result).toMatchObject({ total: 7, created: 1, failed: 6 });
    expect(getLeadDetail(t.db, result.rows[6]!.leadId!).lead).toMatchObject({
      leadStatus: 'Interested',
      assignedDate: '2026-12-01',
      mobileNumber: '',
      email: '',
    });
  });

  it('keeps company details in the notes when a row has no company name', async () => {
    const file = await openCsv('Contact name,Industry,Location,Notes\nAsha,Steel,Pune,Call later\n');
    const result = run(file);
    expect(getLeadDetail(t.db, result.rows[0]!.leadId!).lead.notes).toBe('Call later\nIndustry: Steel\nLocation: Pune');
    expect(result.rows[0]?.warnings[0]).toMatch(/added to the notes/);
  });
});

describe('importing never changes existing records unless chosen', () => {
  let asha: number;
  let rohan: number;
  let companyId: number;
  beforeEach(() => {
    asha = save({
      mobileNumber: '+91 90000 00001',
      email: 'asha@example.com',
      designation: 'Buyer',
      notes: 'Original note',
      company: { name: 'Example Industries', industry: 'Steel' },
    });
    rohan = save({ contactName: 'Rohan Mehta', mobileNumber: '9000000002', company: { name: 'Example Industries' } });
    companyId = getLeadDetail(t.db, asha).company!.id;
  });

  const incoming = [
    HEADER,
    // Same person as Asha, with new details and a conflicting company industry.
    'Asha Verma,Example Industries,09000000001,asha@example.com,Director,Changed Industry,Interested,New note',
    // New person at the same company.
    'Meera Iyer,Example Industries,9000000003,,Engineer,Changed Industry,,',
    // Same person as Rohan.
    'Rohan Mehta,Example Industries,9000000002,rohan@example.com,Manager,,,',
  ].join('\n');

  it('flags the duplicates but not the new colleague', async () => {
    const { rows } = analyse(await openCsv(incoming));
    expect(rows.map((r) => r.state)).toEqual(['duplicate', 'new', 'duplicate']);
    expect(rows[0]?.matches.map((m) => m.leadId)).toEqual([asha]);
    expect(rows[2]?.matches.map((m) => m.leadId)).toEqual([rohan]);
  });

  it('changes nothing at all while only checking the file', async () => {
    const before = snapshot();
    analyse(await openCsv(incoming));
    expect(snapshot()).toEqual(before);
  });

  it('leaves every existing record alone when duplicates are skipped', async () => {
    const before = snapshot();
    const result = run(await openCsv(incoming), { duplicateAction: 'skip' });
    expect(result).toMatchObject({ total: 3, created: 1, skipped: 2, updated: 0 });
    expect(result.rows[0]?.message).toMatch(/Duplicate of Asha Verma/);
    expect(result.rows[1]?.warnings[0]).toMatch(/details were not changed/);
    expectUntouched(before);
    expect(all('leads')).toHaveLength(3);
    expect(all('companies')).toHaveLength(1);
  });

  it('leaves every existing record alone when duplicates are imported as new leads', async () => {
    const before = snapshot();
    const result = run(await openCsv(incoming), { duplicateAction: 'create' });
    expect(result).toMatchObject({ total: 3, created: 3 });
    expectUntouched(before);
    expect(all('leads')).toHaveLength(5);
  });

  it('updates only the row the user chose', async () => {
    const before = snapshot();
    const result = run(await openCsv(incoming), {
      duplicateAction: 'skip',
      decisions: [{ rowNumber: 2, action: 'update', leadId: asha }],
    });
    expect(result).toMatchObject({ created: 1, updated: 1, skipped: 1 });
    expectUntouched(before, { leads: [asha] });

    const detail = getLeadDetail(t.db, asha);
    expect(detail.lead).toMatchObject({
      designation: 'Director',
      leadStatus: 'Interested',
      notes: 'Original note\nNew note',
      // The same number written differently is left as the user saved it.
      mobileNumber: '+91 90000 00001',
    });
    expect(detail.company?.industry).toBe('Steel');
    expect(detail.activities[0]).toMatchObject({ title: 'Updated by import' });
    expect(detail.activities[0]?.description).toContain('Designation: Buyer -> Director');
  });

  it('updates all duplicates only when asked, never erasing with empty cells', async () => {
    const file = await openCsv(`${HEADER}\nAsha Verma,,9000000001,,,,,\nRohan Mehta,,9000000002,rohan@example.com,,,,\n`);
    const ashaBefore = all('leads').find((l) => l['id'] === asha);
    const result = run(file, { duplicateAction: 'update' });
    expect(result.rows.map((r) => r.outcome)).toEqual(['skipped', 'updated']);
    expect(result.rows[0]?.message).toMatch(/Nothing to update/);
    expect(all('leads').find((l) => l['id'] === asha)).toEqual(ashaBefore);
    expect(getLeadDetail(t.db, rohan).lead).toMatchObject({ email: 'rohan@example.com', mobileNumber: '9000000002' });
  });

  it('never merges a different person who shares a number or email', async () => {
    const before = snapshot();
    const file = await openCsv(`${HEADER}\nPriya Shah,Example Industries,9000000001,asha@example.com,Intern,,,\n`);
    expect(analyse(file).rows[0]?.matches[0]).toMatchObject({ leadId: asha, sameName: false });
    const result = run(file, { duplicateAction: 'update' });
    expect(result.rows[0]).toMatchObject({ outcome: 'skipped' });
    expect(result.rows[0]?.message).toMatch(/different person/);
    expect(snapshot()).toEqual(before);
  });

  it('does not guess which lead to update when two have the same name', async () => {
    const twin = save({ mobileNumber: '9000000009', email: 'asha@example.com' });
    const before = snapshot();
    const result = run(await openCsv(`${HEADER}\nAsha Verma,,,asha@example.com,Director,,,\n`), { duplicateAction: 'update' });
    expect(result.rows[0]?.message).toMatch(/2 saved leads/);
    expect(snapshot()).toEqual(before);
    expect(twin).toBeGreaterThan(0);
  });

  it('updates a lead at most once in bulk', async () => {
    const result = run(await openCsv(`${HEADER}\nAsha Verma,,9000000001,,Director,,,\nAsha Verma,,9000000001,,Intern,,,\n`), {
      duplicateAction: 'update',
    });
    expect(result.rows.map((r) => r.outcome)).toEqual(['updated', 'skipped']);
    expect(getLeadDetail(t.db, asha).lead.designation).toBe('Director');
  });

  it('keeps the lead with its company when the file names another', async () => {
    const result = run(await openCsv(`${HEADER}\nAsha Verma,Other Co,9000000001,,Director,,,\n`), { duplicateAction: 'update' });
    expect(result.rows[0]?.warnings.join()).toMatch(/does not move leads/);
    expect(getLeadDetail(t.db, asha).company?.id).toBe(companyId);
    expect(all('companies')).toHaveLength(1);
  });

  it('flags matches with archived leads too', async () => {
    setLeadArchived(t.db, asha, true);
    const { rows } = analyse(await openCsv(`${HEADER}\nAsha Verma,,9000000001,,,,,\n`));
    expect(rows[0]?.matches[0]).toMatchObject({ leadId: asha, archived: true });
  });

  it('rejects an update aimed at a lead that is not a match, changing nothing', async () => {
    const before = snapshot();
    const file = await openCsv(incoming);
    expect(() => run(file, { decisions: [{ rowNumber: 2, action: 'update', leadId: rohan }] })).toThrow(/Check the rows again/);
    expect(() => run(file, { decisions: [{ rowNumber: 3, action: 'update', leadId: asha }] })).toThrow(/Check the rows again/);
    expect(snapshot()).toEqual(before);
  });

  it('rolls the whole import back if saving any row fails', async () => {
    const file = await openCsv(`${HEADER}\nFirst New,,9111111111,,,,,\nSecond New,,9222222222,,,,,\n`);
    t.db.exec("CREATE TRIGGER fail_second BEFORE INSERT ON leads WHEN NEW.contact_name = 'Second New' BEGIN SELECT RAISE(ABORT, 'disk problem'); END");
    const before = snapshot();
    expect(() => run(file)).toThrow(/disk problem/);
    expect(snapshot()).toEqual(before);
  });
});

describe('duplicates inside the file', () => {
  const twice = `${HEADER}\nAsha Verma,,9000000001,,,,,\nAsha Verma,,+91 90000 00001,,,,,\n`;

  it('are flagged and skipped by default, with the row they repeat', async () => {
    const file = await openCsv(twice);
    expect(analyse(file).rows[1]).toMatchObject({ state: 'duplicate', sameAsRows: [2], matches: [] });
    const result = run(file);
    expect(result.rows.map((r) => r.outcome)).toEqual(['created', 'skipped']);
    expect(result.rows[1]?.message).toBe('Duplicate of row 2 in this file.');
  });

  it('are imported separately when asked', async () => {
    expect(run(await openCsv(twice), { duplicateAction: 'create' }).created).toBe(2);
  });
});

describe('results and report', () => {
  it('accounts for every row and writes the problem rows with their original values', async () => {
    const file = await openCsv(`${HEADER}\nGood One,New Co,9111111111,,,,,\n,,,,,,,\n,,9222222222,,,,,\nGood One,New Co,9111111111,,,,,\n=HYPERLINK("x"),,bad,,,,,\nLast,,,,,,,\n`);
    const result = run(file);
    expect(result.total).toBe(6);
    expect(result.created + result.updated + result.skipped + result.failed).toBe(6);
    expect(result.rows.map((r) => r.outcome)).toEqual(['created', 'skipped', 'failed', 'skipped', 'failed', 'created']);

    const report = path.join(t.dir, 'report.csv');
    expect(await sessions.writeReport(file.token, report)).toBe(4);
    const text = fs.readFileSync(report, 'utf8');
    expect(text).toContain('Row,Result,Details,Warnings,Contact name');
    expect(text).toContain('Empty row.');
    expect(text).toContain('9222222222');
    // Spreadsheet formulas from the source file are neutralised.
    expect(text).toContain("'=HYPERLINK");
  });

  it('will not import the same open file twice', async () => {
    const file = await openCsv(`${HEADER}\nAsha Verma,,,,,,,\n`);
    run(file);
    expect(() => run(file)).toThrow(/already been imported/);
    expect(all('leads')).toHaveLength(1);
  });

  it('forgets the previous file when another is opened', async () => {
    const first = await openCsv(`${HEADER}\nAsha,,,,,,,\n`);
    await openCsv(`${HEADER}\nRohan,,,,,,,\n`);
    expect(() => run(first)).toThrow(/Choose the file again/);
  });

  it('creates one company for several rows and combines their details', async () => {
    run(await openCsv(`Contact name,Company name,Industry,Location\nA,New Co,Steel,\nB,new co,,Pune\n`));
    expect(all('companies')).toMatchObject([{ company_name: 'New Co', industry: 'Steel', location: 'Pune' }]);
  });

  it('says so when a later row gives a new company different details', async () => {
    const result = run(await openCsv(`Contact name,Company name,Industry\nA,New Co,Steel\nB,New Co,Food\nC,New Co,Steel\n`));
    expect(result.rows.map((r) => r.warnings.length)).toEqual([0, 1, 0]);
    expect(result.rows[1]?.warnings[0]).toMatch(/earlier row/);
    expect(all('companies')).toMatchObject([{ industry: 'Steel' }]);
  });

  it('says so when an update leaves different company details unused', async () => {
    save({ mobileNumber: '9000000001', company: { name: 'Example Industries', industry: 'Steel' } });
    const result = run(await openCsv(`${HEADER}\nAsha Verma,Example Industries,9000000001,,Director,Food,,\n`), {
      duplicateAction: 'update',
    });
    expect(result.rows[0]?.outcome).toBe('updated');
    expect(result.rows[0]?.warnings.join()).toMatch(/details were not changed/);
    expect(all('companies')).toMatchObject([{ industry: 'Steel' }]);
  });
});
