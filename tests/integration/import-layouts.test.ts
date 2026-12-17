import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listImportBatches } from '../../electron/services/import/batches';
import { createImportSessions, type ImportSessions } from '../../electron/services/import/session';
import { createLead, getLeadDetail } from '../../electron/services/leads.service';
import type { ImportRunInput } from '../../shared/schemas/import';
import type { ImportFileInfo, ImportResult } from '../../shared/types/leads';
import { leadInput } from '../helpers/lead-input';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

/**
 * Sheets in many layouts must import with no manual column matching: every test below
 * takes the mapping the checker suggests and imports with it. Synthetic data only.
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

async function openXlsx(grid: Cell[][], name = 'leads.xlsx'): Promise<ImportFileInfo> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Leads');
  grid.forEach((cells, i) => {
    // Row numbers follow the grid, so a blank row stays blank.
    if (cells.length > 0) sheet.getRow(i + 1).values = [null, ...cells];
  });
  const file = path.join(t.dir, name);
  await workbook.xlsx.writeFile(file);
  return sessions.open(file);
}

function run(file: ImportFileInfo, options: Partial<Pick<ImportRunInput, 'duplicateAction' | 'decisions'>> = {}): ImportResult {
  return sessions.run(t.db, {
    token: file.token,
    sheet: file.preview.sheet,
    mapping: file.preview.suggestedMapping,
    duplicateAction: 'skip',
    decisions: [],
    ...options,
  });
}

/** The saved lead behind every row that created one, in sheet order. */
function created(result: ImportResult) {
  return result.rows
    .filter((r) => r.outcome === 'created')
    .map((r) => {
      const detail = getLeadDetail(t.db, r.leadId!);
      return { ...detail.lead, company: detail.company?.name ?? '' };
    });
}

const OLD_HEADER = ['First Name', 'Last Name', 'Title', 'Company Name', 'Email', 'Mobile Phone', 'Person Linkedin Url', 'Website', 'Remarks'];

describe('the old nine-column format', () => {
  it('imports with no manual matching and keeps only the kept fields', async () => {
    const file = await openCsv([
      OLD_HEADER,
      ['Asha', 'Verma', 'Director', 'Example Industries', 'asha@example.com', '+91 90000 00001', 'https://www.linkedin.com/in/asha-verma', 'https://example.com', 'Asked for a brochure'],
      ['Rohan', 'Mehta', 'Buyer', 'Example Industries', 'rohan@example.com', '9000000002', '', 'https://example.com', ''],
    ]);
    expect(file.preview.suggestedMapping).toEqual({
      firstName: 0, lastName: 1, designation: 2, companyName: 3, email: 4, mobileNumber: 5, linkedinUrl: 6, notes: 8,
    });
    expect(file.preview.fieldChoices.every((c) => c.source === 'heading' || c.source === 'both')).toBe(true);

    const result = run(file);
    expect(result).toMatchObject({ total: 2, created: 2, merged: 0 });
    expect(created(result)).toMatchObject([
      {
        contactName: 'Asha Verma',
        designation: 'Director',
        company: 'Example Industries',
        email: 'asha@example.com',
        mobileNumber: '+91 90000 00001',
        alternativeMobile: '',
        linkedinUrl: 'https://www.linkedin.com/in/asha-verma',
        notes: 'Asked for a brochure',
        leadStatus: 'New',
      },
      { contactName: 'Rohan Mehta', linkedinUrl: '', notes: '' },
    ]);
  });

  it('does not import the website column', async () => {
    const result = run(await openCsv([OLD_HEADER, ['Asha', 'Verma', '', 'Example Industries', '', '', '', 'https://example.com', '']]));
    const company = t.db.prepare('SELECT * FROM companies').get() as Record<string, unknown>;
    expect(company).toMatchObject({ company_name: 'Example Industries', website: null });
    expect(created(result)).toHaveLength(1);
  });
});

describe('other layouts', () => {
  it('accepts one Name column', async () => {
    const file = await openCsv([['Name', 'Company', 'Phone'], ['Asha Verma', 'Example', '9000000001']]);
    expect(file.preview.suggestedMapping).toEqual({ contactName: 0, companyName: 1, mobileNumber: 2 });
    expect(created(run(file))).toMatchObject([{ contactName: 'Asha Verma', company: 'Example', mobileNumber: '9000000001' }]);
  });

  it('finds columns with other heading names in a different order', async () => {
    const file = await openCsv([
      ['Comments', 'Mobile No', 'Organisation', 'Surname', 'Given Name', 'E-mail', 'Position', 'LinkedIn ID'],
      ['Call after Diwali', '9000000001', 'Example Ltd', 'Verma', 'Asha', 'asha@example.com', 'Head of Buying', 'linkedin.com/in/asha'],
    ]);
    expect(file.preview.suggestedMapping).toEqual({
      notes: 0, mobileNumber: 1, companyName: 2, lastName: 3, firstName: 4, email: 5, designation: 6, linkedinUrl: 7,
    });
    expect(created(run(file))).toMatchObject([
      {
        contactName: 'Asha Verma',
        notes: 'Call after Diwali',
        mobileNumber: '9000000001',
        company: 'Example Ltd',
        email: 'asha@example.com',
        designation: 'Head of Buying',
        linkedinUrl: 'linkedin.com/in/asha',
      },
    ]);
  });

  it('skips title rows and blank rows above the headings', async () => {
    const file = await openXlsx([
      ['Lead list, December'],
      ['Prepared by the sales team'],
      [],
      ['Name', 'Company', 'Mobile'],
      ['Asha Verma', 'Example', '9000000001'],
      ['Rohan Mehta', 'Example', '9000000002'],
    ]);
    expect(file.preview.headingRow).toBe(4);
    expect(file.preview.rowCount).toBe(2);
    expect(file.preview.warnings.join(' ')).toMatch(/Rows 1 to 2 above the headings \(row 4\)/);
    const result = run(file);
    expect(result.rows.map((r) => r.rowNumber)).toEqual([5, 6]);
    expect(created(result).map((l) => l.contactName)).toEqual(['Asha Verma', 'Rohan Mehta']);
  });

  it('keeps every row of a sheet that has no headings and finds columns by their values', async () => {
    const file = await openCsv([
      ['Asha Verma', 'asha@example.com', '9000000001'],
      ['Rohan Mehta', 'rohan@example.com', '9000000002'],
    ]);
    expect(file.preview.headingRow).toBeNull();
    expect(file.preview.rowCount).toBe(2);
    const result = run(file);
    expect(result.created).toBe(2);
    expect(created(result)).toMatchObject([{ contactName: 'Asha Verma', mobileNumber: '9000000001', email: 'asha@example.com' }, { contactName: 'Rohan Mehta' }]);
  });
});

describe('phone numbers', () => {
  it('maps the first phone column to mobile and the second to alternative', async () => {
    const file = await openCsv([
      ['Name', 'Phone 1', 'Phone 2', 'Mobile 3'],
      ['Asha Verma', '9000000001', '9000000002', '9000000003'],
    ]);
    expect(file.preview.suggestedMapping).toMatchObject({ mobileNumber: 1, alternativeMobile: 2 });
    expect(Object.values(file.preview.suggestedMapping)).not.toContain(3);
    expect(file.preview.warnings.join(' ')).toMatch(/"Mobile 3" is a third phone column/);
    expect(created(run(file))).toMatchObject([{ mobileNumber: '9000000001', alternativeMobile: '9000000002' }]);
  });

  it('orders unnamed-order phone columns by position, and a heading that says alternate goes second', async () => {
    const file = await openCsv([
      ['Name', 'Alternate Number', 'Mobile'],
      ['Asha Verma', '9000000002', '9000000001'],
    ]);
    expect(created(run(file))).toMatchObject([{ mobileNumber: '9000000001', alternativeMobile: '9000000002' }]);
  });

  it('splits two numbers in one cell, whatever the separator', async () => {
    const result = run(
      await openCsv([
        ['Name', 'Phone'],
        ['A One', '9000000001 / 9000000002'],
        ['B Two', '9000000003, 9000000004'],
        ['C Three', '9000000005; 9000000006'],
        ['D Four', '9000000007 or 9000000008'],
        ['E Five', '9000000009\n9000000010'],
        ['F Six', '+91 90000 00011'],
      ]),
    );
    expect(created(result).map((l) => [l.mobileNumber, l.alternativeMobile])).toEqual([
      ['9000000001', '9000000002'],
      ['9000000003', '9000000004'],
      ['9000000005', '9000000006'],
      ['9000000007', '9000000008'],
      ['9000000009', '9000000010'],
      ['+91 90000 00011', ''],
    ]);
  });

  it('prefers the alternative column over a second number in the mobile cell, and says what was not kept', async () => {
    const result = run(await openCsv([['Name', 'Phone', 'Alternate'], ['Asha Verma', '9000000001, 9000000005', '9000000002']]));
    expect(created(result)).toMatchObject([{ mobileNumber: '9000000001', alternativeMobile: '9000000002' }]);
    expect(result.rows[0]?.warnings.join(' ')).toContain('9000000005');
  });

  it('repairs phone numbers stored as numbers, floats and scientific notation', async () => {
    const xlsx = run(await openXlsx([['Name', 'Phone', 'Phone 2'], ['A One', 919000000001, 9000000002.0], ['B Two', 9000000003, null]]));
    expect(created(xlsx).map((l) => [l.mobileNumber, l.alternativeMobile])).toEqual([
      ['919000000001', '9000000002'],
      ['9000000003', ''],
    ]);

    const csv = run(
      await openCsv(
        [['Name', 'Phone'], ['C Three', '9000000004.0'], ['D Four', '9.19000000005E+11'], ['E Five', "'9000000006"], ['F Six', '+9.19000000007E+11']],
        'floats.csv',
      ),
    );
    expect(created(csv).map((l) => l.mobileNumber)).toEqual(['9000000004', '919000000005', '9000000006', '+919000000007']);
  });

  it('refuses a number whose digits Excel already dropped, instead of inventing them', async () => {
    const result = run(await openCsv([['Name', 'Phone'], ['A One', '9.19E+11']]));
    expect(result).toMatchObject({ created: 0, failed: 1 });
    expect(result.rows[0]?.message).toMatch(/scientific notation/);
  });

  it('does not add a country code', async () => {
    const result = run(await openCsv([['Name', 'Phone'], ['A One', '9000000001']]));
    expect(created(result)[0]?.mobileNumber).toBe('9000000001');
  });
});

describe('values decide when headings cannot', () => {
  it('finds columns with unknown headings by what their cells look like', async () => {
    const file = await openCsv([
      ['Name', 'Reach them on', 'Write to', 'Profile page'],
      ['Asha Verma', '9000000001', 'asha@example.com', 'https://www.linkedin.com/in/asha'],
      ['Rohan Mehta', '9000000002', 'rohan@example.com', 'https://www.linkedin.com/in/rohan'],
    ]);
    expect(file.preview.suggestedMapping).toEqual({ contactName: 0, mobileNumber: 1, email: 2, linkedinUrl: 3 });
    expect(file.preview.fieldChoices.filter((c) => c.source === 'values').map((c) => c.key)).toEqual(['mobileNumber', 'linkedinUrl', 'email']);
    expect(created(run(file))[1]).toMatchObject({ mobileNumber: '9000000002', email: 'rohan@example.com' });
  });

  it('trusts the values when a heading disagrees with them, and warns', async () => {
    const file = await openCsv([
      ['Name', 'Phone', 'Email'],
      ['Asha Verma', 'asha@example.com', '9000000001'],
      ['Rohan Mehta', 'rohan@example.com', '9000000002'],
    ]);
    expect(file.preview.suggestedMapping).toEqual({ contactName: 0, email: 1, mobileNumber: 2 });
    expect(file.preview.warnings.join(' ')).toMatch(/Column "Phone" is headed like Mobile number but its values look like email addresses/);
    expect(created(run(file))).toMatchObject([{ email: 'asha@example.com', mobileNumber: '9000000001' }, { email: 'rohan@example.com' }]);
  });

  it('does not import a column whose values contradict its heading and match nothing else', async () => {
    const file = await openCsv([
      ['Name', 'Email'],
      ['Asha Verma', 'A Longer Sentence That Is Not An Address But Free Text About The Call We Had'],
    ]);
    expect(file.preview.suggestedMapping).toEqual({ contactName: 0 });
    expect(file.preview.warnings.join(' ')).toMatch(/not imported/);
  });
});

describe('the same person on several rows of one file', () => {
  const header = ['Name', 'Company', 'Designation', 'Phone', 'Email', 'Remarks'];

  it('becomes one lead: first row wins, later rows fill blanks, the extra number goes second, remarks join', async () => {
    const file = await openCsv([
      header,
      ['Asha Verma', 'Example', '', '9000000001', 'asha@example.com', 'Asked for a brochure'],
      ['Rohan Mehta', 'Example', 'Buyer', '9000000009', '', ''],
      ['Asha Verma', 'Example', 'Director', '9000000002', 'other@example.com', 'Meeting next week'],
    ]);
    const analysis = sessions.analyse(t.db, file.token, 0, file.preview.suggestedMapping);
    expect(analysis.counts).toMatchObject({ total: 3, new: 2, merged: 1 });
    expect(analysis.rows[2]).toMatchObject({ state: 'merged', mergedInto: 2 });
    expect(analysis.rows[0]).toMatchObject({ mergedRows: [4] });

    const result = run(file);
    expect(result).toMatchObject({ total: 3, created: 2, merged: 1 });
    expect(result.rows.map((r) => r.outcome)).toEqual(['created', 'created', 'merged']);
    expect(result.rows[2]?.leadId).toBe(result.rows[0]?.leadId);
    expect(created(result)[0]).toMatchObject({
      contactName: 'Asha Verma',
      designation: 'Director',
      mobileNumber: '9000000001',
      alternativeMobile: '9000000002',
      email: 'asha@example.com',
      notes: 'Asked for a brochure\nMeeting next week',
    });
    // The different email is reported, not silently dropped.
    expect(result.rows[0]?.warnings.join(' ')).toMatch(/Row 4 has a different email \(other@example.com\)/);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get()).toEqual({ n: 2 });
  });

  it('merges by LinkedIn address or by email even when the name is written differently', async () => {
    const result = run(
      await openCsv([
        ['Name', 'LinkedIn', 'Email', 'Phone'],
        ['Asha Verma', 'https://www.linkedin.com/in/asha/', '', '9000000001'],
        ['Asha V', 'http://linkedin.com/in/asha?trk=x', '', '9000000002'],
        ['Rohan Mehta', '', 'rohan@example.com', '9000000003'],
        ['Rohan', '', 'ROHAN@example.com', '9000000004'],
      ]),
    );
    expect(result).toMatchObject({ created: 2, merged: 2 });
    expect(created(result).map((l) => [l.contactName, l.mobileNumber, l.alternativeMobile])).toEqual([
      ['Asha Verma', '9000000001', '9000000002'],
      ['Rohan Mehta', '9000000003', '9000000004'],
    ]);
  });

  it('never merges two different people at one company or sharing one mailbox', async () => {
    const file = await openCsv([
      ['Name', 'Company', 'Email'],
      ['Asha Verma', 'Example', 'sales@example.com'],
      ['Rohan Mehta', 'Example', 'sales@example.com'],
      ['Meera Iyer', 'Example', ''],
    ]);
    const analysis = sessions.analyse(t.db, file.token, 0, file.preview.suggestedMapping);
    expect(analysis.counts).toMatchObject({ merged: 0, new: 2, duplicate: 1 });
    // The shared mailbox is flagged for the user to decide, as before.
    expect(analysis.rows[1]).toMatchObject({ state: 'duplicate', sameAsRows: [2] });
    expect(run(file).created).toBe(2);
  });

  it('keeps the rows in the report', async () => {
    const file = await openCsv([header, ['Asha Verma', 'Example', '', '', 'a@example.com', ''], ['Asha Verma', 'Example', '', '9000000001', '', '']]);
    run(file);
    const report = path.join(t.dir, 'report.csv');
    expect(await sessions.writeReport(file.token, report)).toBe(1);
    expect(fs.readFileSync(report, 'utf8')).toContain('merged');
  });
});

describe('blank cells', () => {
  it('stay blank: no placeholder text anywhere', async () => {
    const result = run(await openCsv([['Name', 'Company', 'Title', 'Phone', 'Phone 2', 'Email', 'LinkedIn', 'Remarks'], ['Asha Verma', '', '', '', '', '', '', '']]));
    const lead = created(result)[0]!;
    expect(lead).toMatchObject({ designation: '', mobileNumber: '', alternativeMobile: '', email: '', linkedinUrl: '', notes: '', company: '' });
    const row = t.db.prepare('SELECT * FROM leads').get() as Record<string, unknown>;
    for (const column of ['designation', 'mobile_number', 'alternative_mobile', 'email', 'linkedin_url', 'notes', 'company_id', 'lead_source', 'assigned_date']) {
      expect(row[column]).toBeNull();
    }
  });

  it('skips a row with no name, phone, email or LinkedIn address, and says why', async () => {
    const result = run(await openCsv([['Name', 'Company', 'Remarks'], ['', 'Example', 'just a note'], ['Asha Verma', '', '']]));
    expect(result.rows.map((r) => r.outcome)).toEqual(['skipped', 'created']);
    expect(result.rows[0]?.message).toMatch(/nothing to import/);
  });

  it('lists a row with a phone but no name as invalid', async () => {
    const result = run(await openCsv([['Name', 'Phone'], ['', '9000000001']]));
    expect(result.rows[0]).toMatchObject({ outcome: 'failed' });
    expect(result.rows[0]?.message).toMatch(/Contact name is missing/);
  });
});

describe('upload records', () => {
  it('records a batch for every import and tags the leads it created, in sheet order', async () => {
    const manual = createLead(t.db, leadInput({ contactName: 'Added By Hand' }), { allowDuplicate: true });
    expect(manual.status).toBe('saved');

    const first = run(await openCsv([['Name', 'Phone'], ['Asha Verma', '9000000001'], ['', ''], ['Rohan Mehta', '9000000002'], ['Meera Iyer', '9000000003']], 'first.csv'));
    const second = run(await openCsv([['Name', 'Phone', 'Email'], ['Kabir Rao', '9000000004', 'kabir@example.com'], ['Kabir Rao', '', 'kabir@example.com']], 'second.csv'));

    const ids = first.rows.filter((r) => r.leadId).map((r) => r.leadId!);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    expect(t.db.prepare('SELECT import_batch_id AS b FROM leads WHERE contact_name = ?').get('Added By Hand')).toEqual({ b: null });

    const batches = listImportBatches(t.db);
    expect(batches.map((b) => b.fileName)).toEqual(['second.csv', 'first.csv']);
    expect(batches[1]).toMatchObject({ id: first.batchId, rowsRead: 4, leadsCreated: 3, rowsMerged: 0, rowsSkipped: 1, leadCount: 3 });
    expect(batches[0]).toMatchObject({ id: second.batchId, rowsRead: 2, leadsCreated: 1, rowsMerged: 1, leadCount: 1 });
    expect(batches[0]?.importedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('records a batch even when nothing was added, and none when the import fails', async () => {
    const file = await openCsv([['Name', 'Company'], ['', 'Example']]);
    run(file);
    expect(listImportBatches(t.db)).toMatchObject([{ rowsRead: 1, leadsCreated: 0, rowsSkipped: 1, leadCount: 0 }]);

    t.db.exec("CREATE TRIGGER fail_row BEFORE INSERT ON leads WHEN NEW.contact_name = 'Boom' BEGIN SELECT RAISE(ABORT, 'disk problem'); END");
    const bad = await openCsv([['Name'], ['Fine'], ['Boom']], 'bad.csv');
    expect(() => run(bad)).toThrow(/disk problem/);
    expect(listImportBatches(t.db)).toHaveLength(1);
  });

  it('counts leads that still exist, so deleting some later shows in the list', async () => {
    const result = run(await openCsv([['Name', 'Phone'], ['Asha Verma', '9000000001'], ['Rohan Mehta', '9000000002']]));
    t.db.prepare('UPDATE leads SET import_batch_id = NULL WHERE id = ?').run(result.rows[0]!.leadId);
    expect(listImportBatches(t.db)[0]).toMatchObject({ leadsCreated: 2, leadCount: 1 });
  });
});

describe('existing duplicate choices still apply', () => {
  const save = (input: Parameters<typeof leadInput>[0]) => {
    const r = createLead(t.db, leadInput(input), { allowDuplicate: true });
    if (r.status !== 'saved') throw new Error('not saved');
    return r.id;
  };

  it('update fills a blank alternative number and leaves everything else alone', async () => {
    const id = save({ mobileNumber: '9000000001', notes: 'Old note' });
    const file = await openCsv([['Name', 'Phone', 'Phone 2'], ['Asha Verma', '9000000001', '9000000002']]);
    const result = run(file, { duplicateAction: 'update' });
    expect(result.rows[0]).toMatchObject({ outcome: 'updated', leadId: id });
    expect(getLeadDetail(t.db, id).lead).toMatchObject({ mobileNumber: '9000000001', alternativeMobile: '9000000002', notes: 'Old note' });
  });

  it('skip leaves the saved lead untouched and still records the upload', async () => {
    const id = save({ mobileNumber: '9000000001' });
    const before = t.db.prepare('SELECT * FROM leads WHERE id = ?').get(id);
    const result = run(await openCsv([['Name', 'Phone', 'Phone 2'], ['Asha Verma', '9000000001', '9000000002']]));
    expect(result).toMatchObject({ created: 0, skipped: 1 });
    expect(t.db.prepare('SELECT * FROM leads WHERE id = ?').get(id)).toEqual(before);
    expect(listImportBatches(t.db)[0]).toMatchObject({ leadsCreated: 0, rowsSkipped: 1, leadCount: 0 });
  });

  it('create adds a separate lead next to the saved one', async () => {
    save({ mobileNumber: '9000000001' });
    const result = run(await openCsv([['Name', 'Phone'], ['Asha Verma', '9000000001']]), { duplicateAction: 'create' });
    expect(result.created).toBe(1);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get()).toEqual({ n: 2 });
  });
});
