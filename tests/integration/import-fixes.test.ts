import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { detectLayout } from '../../electron/services/import/layout';
import { looksLikePhone, splitNumbers } from '../../electron/services/import/phones';
import { createImportSessions, type ImportSessions } from '../../electron/services/import/session';
import { getLeadDetail } from '../../electron/services/leads.service';
import type { ImportFileInfo, ImportResult } from '../../shared/types/leads';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

/**
 * The V1.1 fix pass: a lone second phone becomes the mobile number (KI-30), several notes
 * columns are joined (KI-31), extensions are dropped from phone cells (KI-32), placeholders
 * in the other cells become blank (KI-33) and workbooks with several sheets say which one
 * was imported (KI-35a). Synthetic data only.
 */

let t: TestDatabase;
let sessions: ImportSessions;
beforeEach(() => {
  t = createTestDatabase();
  sessions = createImportSessions();
});
afterEach(() => t.cleanup());

type Cell = string | number | null;

const csvLine = (cells: Cell[]) => cells.map((c) => (c === null ? '' : /[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(',');

async function openCsv(grid: Cell[][], name = 'leads.csv'): Promise<ImportFileInfo> {
  const file = path.join(t.dir, name);
  fs.writeFileSync(file, grid.map(csvLine).join('\r\n') + '\r\n');
  return sessions.open(file);
}

async function openWorkbook(sheets: { name: string; rows: Cell[][] }[], name = 'book.xlsx'): Promise<ImportFileInfo> {
  const workbook = new ExcelJS.Workbook();
  for (const sheet of sheets) {
    const ws = workbook.addWorksheet(sheet.name);
    sheet.rows.forEach((cells, r) => cells.forEach((value, c) => value !== null && value !== '' && (ws.getCell(r + 1, c + 1).value = value)));
  }
  const file = path.join(t.dir, name);
  await workbook.xlsx.writeFile(file);
  return sessions.open(file);
}

function run(file: ImportFileInfo): ImportResult {
  return sessions.run(t.db, {
    token: file.token,
    sheet: file.preview.sheet,
    mapping: file.preview.suggestedMapping,
    duplicateAction: 'skip',
    decisions: [],
  });
}

function created(result: ImportResult) {
  return result.rows
    .filter((r) => r.outcome === 'created')
    .map((r) => {
      const detail = getLeadDetail(t.db, r.leadId!);
      return { ...detail.lead, company: detail.company?.name ?? '' };
    });
}

describe('KI-30: a number only in the second phone column is the mobile number', () => {
  const header = ['Name', 'Company', 'Phone 1', 'Phone 2'];

  it('moves a lone second number into Mobile and leaves Alternative blank; keeps both when both exist', async () => {
    const file = await openCsv([
      header,
      ['Farid Khan', 'Khan Exports', '9811100001', '9811100002'],
      ['Gita Rane', 'Rane Co', null, '9811100012'],
      ['Hari Om', 'Om Traders', '9811100021', null],
    ]);
    const leads = created(run(file));
    expect(leads.map((l) => [l.contactName, l.mobileNumber, l.alternativeMobile])).toEqual([
      ['Farid Khan', '9811100001', '9811100002'],
      ['Gita Rane', '9811100012', ''],
      ['Hari Om', '9811100021', ''],
    ]);
  });

  it('uses both numbers of a second cell that holds two, and warns about a third', async () => {
    const file = await openCsv([header, ['Ira Das', 'Das Co', null, '9811100031, 9811100032, 9811100033']]);
    const result = run(file);
    expect(created(result).map((l) => [l.mobileNumber, l.alternativeMobile])).toEqual([['9811100031', '9811100032']]);
    expect(result.rows[0]?.warnings.join(' ')).toMatch(/Not kept: 9811100033/);
  });

  it('gives the mobile number to a sheet where only an alternative column is mapped by hand', async () => {
    const file = await openCsv([['Name', 'Phone'], ['Jai Rao', '9811100041']]);
    const result = sessions.run(t.db, {
      token: file.token,
      sheet: 0,
      mapping: { contactName: 0, alternativeMobile: 1 },
      duplicateAction: 'skip',
      decisions: [],
    });
    expect(created(result).map((l) => [l.mobileNumber, l.alternativeMobile])).toEqual([['9811100041', '']]);
  });
});

describe('KI-31: several notes columns are joined', () => {
  it('joins Remark, Comments and Feedback in column order, one per line, skipping empty cells and exact repeats', async () => {
    const file = await openCsv([
      ['Name', 'Company', 'Remark', 'Call Status', 'Feedback', 'Comments'],
      ['Ann One', 'One Co', 'Interested', 'Connected', 'Send price list', 'Interested'],
      ['Bob Two', 'Two Co', '', 'DNP', '', 'Call on Monday'],
      ['Cy Three', 'Three Co', '', '', '', ''],
    ]);
    expect(file.preview.suggestedMapping.notes).toBeDefined();
    expect(file.preview.notesColumns).toEqual([2, 4, 5]);
    expect(file.preview.warnings.join(' ')).toMatch(/"Remark", "Feedback", "Comments" are all joined into Remarks/);
    expect(file.preview.fieldChoices.find((c) => c.key === 'notes')?.reason).toMatch(/Joined with the other notes columns/);
    expect(created(run(file)).map((l) => l.notes)).toEqual(['Interested\nSend price list', 'Call on Monday', '']);
  });

  it('never joins Company Notes, but keeps Remarks and Comments', async () => {
    const file = await openCsv([
      ['Name', 'Company Notes', 'Company', 'Mobile', 'Remarks', 'Comments'],
      ['Gus Hall', 'Big account, handle with care', 'Hall Ltd', '9966600001', 'Remark text', 'Comment text'],
    ]);
    expect(file.preview.notesColumns).toEqual([4, 5]);
    expect(file.preview.warnings.join(' ')).toMatch(/"Company Notes" also looks like Remarks/);
    expect(created(run(file))[0]?.notes).toBe('Remark text\nComment text');
  });

  it('keeps the unheaded cells to the right of the Remarks column, in column order', async () => {
    const file = await openCsv([
      ['Name', 'Remarks', 'Comments', ''],
      ['Dee Four', 'First', 'Second', 'Third'],
    ]);
    expect(file.preview.notesColumns).toEqual([1, 2, 3]);
    expect(created(run(file))[0]?.notes).toBe('First\nSecond\nThird');
  });

  it('lists every joined column as imported, and only the chosen one when the user picks another', async () => {
    const file = await openCsv([
      ['Name', 'Remark', 'Feedback', 'Other'],
      ['Eve Five', 'A', 'B', 'C'],
    ]);
    const result = sessions.run(t.db, {
      token: file.token,
      sheet: 0,
      mapping: { contactName: 0, notes: 3 },
      duplicateAction: 'skip',
      decisions: [],
    });
    expect(created(result)[0]?.notes).toBe('C');
  });
});

describe('KI-32: an extension or trailing text keeps the main number', () => {
  it.each([
    ['9876543231 ext 12', '9876543231', 'ext 12'],
    ['9876543231 x12', '9876543231', 'x12'],
    ['9876543231 ext. 12', '9876543231', 'ext. 12'],
    ['9876543231 (office)', '9876543231', '(office)'],
    ['+91 98765 43231 Ext: 4', '+91 98765 43231', 'Ext: 4'],
    ['022-23456789 extension 204', '022-23456789', 'extension 204'],
    ['9876543231 office', '9876543231', 'office'],
  ])('reads %s', (cell, main, dropped) => {
    expect(splitNumbers(cell)).toEqual([{ text: main, lost: false, dropped }]);
    expect(looksLikePhone(cell)).toBe(true);
  });

  it('leaves cells with no usable number alone', () => {
    for (const cell of ['ext 12', 'call me', 'Not reachable', '12 ext 3', '9876543231 or']) {
      expect(splitNumbers(cell).every((n) => n.dropped === undefined || n.text.replace(/\D/g, '').length >= 7)).toBe(true);
    }
    expect(splitNumbers('ext 12')).toEqual([{ text: 'ext 12', lost: false }]);
    expect(splitNumbers('12 ext 3')).toEqual([{ text: '12 ext 3', lost: false }]);
  });

  it('imports the lead with the main number and a warning on that row', async () => {
    const file = await openCsv([
      ['Name', 'Company', 'Mobile', 'Alternate'],
      ['Case s', 'S Co', '9876543231 ext 12', '9876543232 (home)'],
      ['Case t', 'T Co', '9876543233 / 9876543234 x5', null],
    ]);
    const result = run(file);
    expect(result).toMatchObject({ created: 2, failed: 0 });
    expect(created(result).map((l) => [l.mobileNumber, l.alternativeMobile])).toEqual([
      ['9876543231', '9876543232'],
      ['9876543233', '9876543234'],
    ]);
    expect(result.rows[0]?.warnings.join(' ')).toMatch(/Mobile number: "ext 12" was dropped from the number\. The main number 9876543231 was kept\./);
    expect(result.rows[0]?.warnings.join(' ')).toMatch(/"\(home\)" was dropped/);
  });

  it('still refuses a row whose phone cell holds no readable number', async () => {
    const file = await openCsv([
      ['Name', 'Mobile'],
      ['No Number', 'ext 12'],
      ['Few Digits', '12345 ext 3'],
    ]);
    const result = run(file);
    expect(result).toMatchObject({ created: 0, failed: 2 });
    expect(result.rows[0]?.message).toMatch(/Mobile number "ext 12"/);
  });
});

describe('KI-33: placeholders in the other cells become blank', () => {
  it.each(['N/A', 'n/a', 'NA', 'na', 'None', 'nil', 'NULL', '-', '--', '—', '?', 'Unknown', '#N/A'])('treats %s as blank', async (placeholder) => {
    const file = await openCsv([
      ['Name', 'Company', 'Title', 'LinkedIn', 'Remarks'],
      ['Pat Ph', placeholder, placeholder, placeholder, placeholder],
    ]);
    const result = run(file);
    expect(created(result)[0]).toMatchObject({ contactName: 'Pat Ph', company: '', designation: '', linkedinUrl: '', notes: '' });
    const warnings = result.rows[0]!.warnings;
    for (const label of ['Company name', 'Designation', 'LinkedIn URL', 'Remarks']) {
      expect(warnings).toContain(`${label} "${placeholder}" was treated as empty.`);
    }
  });

  it('does not touch a real value that merely contains those letters', async () => {
    const file = await openCsv([
      ['Name', 'Company', 'Title', 'Remarks'],
      ['Nina Nano', 'Nano Co', 'Nil Officer', 'None of the above, call later'],
      ['Nik Nilgiri', 'Nilgiri Foods', 'Navigator', 'Nan Bakery'],
    ]);
    const result = run(file);
    expect(created(result).map((l) => [l.company, l.designation, l.notes])).toEqual([
      ['Nano Co', 'Nil Officer', 'None of the above, call later'],
      ['Nilgiri Foods', 'Navigator', 'Nan Bakery'],
    ]);
    expect(result.rows.every((r) => r.warnings.length === 0)).toBe(true);
  });

  it('skips a placeholder cell when joining several notes columns', async () => {
    const file = await openCsv([
      ['Name', 'Remark', 'Feedback'],
      ['Quin Q', 'N/A', 'Real feedback'],
    ]);
    expect(created(run(file))[0]?.notes).toBe('Real feedback');
  });
});

describe('KI-35a: workbooks with several sheets', () => {
  const leads = [['Name', 'Company', 'Mobile'], ['Sana Qureshi', 'Qureshi Co', '9866600001'], ['Tara Bhat', 'Bhat Co', '9866600002']];

  it('opens the best-looking sheet when the first is a cover page, and says so', async () => {
    const file = await openWorkbook([
      { name: 'Read me', rows: [['How to use this file'], ['Fill the Leads sheet.']] },
      { name: 'Archive', rows: [['Name', 'Mobile'], ['Old Person', '9866600099']] },
      { name: 'Leads', rows: leads },
    ]);
    expect(file.sheets.map((s) => s.name)).toEqual(['Read me', 'Archive', 'Leads']);
    expect(file.preview.sheet).toBe(2);
    expect(file.openedSheetNote).toMatch(/The first sheet "Read me" has no column that holds contact names, so "Leads"/);
    expect(file.preview.problem).toBeNull();
    const result = run(file);
    expect(result).toMatchObject({ created: 2, sheetName: 'Leads', otherSheets: ['Read me', 'Archive'] });
  });

  it('keeps the first sheet when it is a lead list, and names the sheets that were not imported', async () => {
    const file = await openWorkbook([
      { name: 'North', rows: leads },
      { name: 'South', rows: [leads[0]!, ['Vani South', 'South Co', '9877700002'], ['Wes South', 'South Co', '9877700003']] },
    ]);
    expect(file.preview.sheet).toBe(0);
    expect(file.openedSheetNote).toBeNull();
    const result = run(file);
    expect(result).toMatchObject({ created: 2, sheetName: 'North', otherSheets: ['South'] });
  });

  it('falls back to the first usable sheet when no sheet looks like a lead list', async () => {
    const file = await openWorkbook([
      { name: 'Empty', rows: [[null]] },
      { name: 'Notes', rows: [['Some text'], ['More text']] },
    ]);
    expect(file.preview.sheet).toBe(1);
    expect(file.openedSheetNote).toBeNull();
  });

  it('a single-sheet file has no other sheets', async () => {
    const file = await openCsv(leads);
    expect(run(file)).toMatchObject({ sheetName: 'leads.csv', otherSheets: [] });
  });
});

describe('the layout lists notes columns', () => {
  it('has no notes columns when the sheet has none', () => {
    expect(detectLayout(['Name'], [{ rowNumber: 2, cells: ['Asha Rao'] }]).notesColumns).toEqual([]);
  });
});
