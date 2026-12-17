import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { insertLeadRow, type LeadValues } from '../../database/repositories/leads.repository';
import { createImportSessions, type ImportSessions } from '../../electron/services/import/session';
import { createLead, listLeads } from '../../electron/services/leads.service';
import { DEFAULT_LEAD_SORT, DEFAULT_PAGE_SIZE, LEAD_SORT_KEYS, MAX_PAGE_SIZE, PAGE_SIZES, toPageSize } from '../../shared/constants/lead';
import { leadListQuerySchema, pageSize as pageSizeSchema, type LeadFilter, type LeadSort } from '../../shared/schemas/lead';
import { leadInput } from '../helpers/lead-input';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

/**
 * The lead list: page sizes, the default order (the order of the imported file) and a
 * page of 1000 leads. All data is synthetic.
 */

let t: TestDatabase;
let sessions: ImportSessions;
beforeEach(() => {
  t = createTestDatabase();
  sessions = createImportSessions();
});
afterEach(() => t.cleanup());

const noFilter: LeadFilter = { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'active' };
const SHEET_ORDER: LeadSort = { key: 'sheetOrder', direction: 'asc' };

const list = (page: number, pageSize: number, sort: LeadSort = SHEET_ORDER, filter: Partial<LeadFilter> = {}) =>
  listLeads(t.db, { filter: { ...noFilter, ...filter }, sort, page, pageSize });

/** Names that are NOT in alphabetical order, so a name sort and the file order differ. */
const nameOfRow = (i: number) => `Person ${String((i * 37) % 1000).padStart(4, '0')} Row${i}`;

function csv(fileName: string, count: number, prefix: string): string {
  const lines = ['Contact name,Company name,Mobile number,Email'];
  for (let i = 1; i <= count; i++) {
    lines.push(`${nameOfRow(i)} ${prefix},Synthetic Co ${prefix}${i},+91 9${prefix.charCodeAt(0) % 10}${String(i).padStart(8, '0')},p${i}.${prefix}@example.com`);
  }
  const file = path.join(t.dir, fileName);
  fs.writeFileSync(file, `${lines.join('\r\n')}\r\n`);
  return file;
}

async function importFile(file: string): Promise<void> {
  const info = await sessions.open(file);
  const result = sessions.run(t.db, {
    token: info.token,
    sheet: info.preview.sheet,
    mapping: info.preview.suggestedMapping,
    duplicateAction: 'skip',
    decisions: [],
  });
  expect(result.failed).toBe(0);
  expect(result.skipped).toBe(0);
}

describe('page sizes', () => {
  it('offers 100, 250, 500 and 1000 with 100 as the default', () => {
    expect([...PAGE_SIZES]).toEqual([100, 250, 500, 1000]);
    expect(DEFAULT_PAGE_SIZE).toBe(100);
    expect(MAX_PAGE_SIZE).toBe(1000);
  });

  it('accepts 100, 250, 500 and 1000 in the shared page-size schema and rejects 1001 and 0', () => {
    for (const size of [100, 250, 500, 1000]) expect(pageSizeSchema.safeParse(size).success).toBe(true);
    expect(pageSizeSchema.safeParse(1001).success).toBe(false);
    expect(pageSizeSchema.safeParse(0).success).toBe(false);
    expect(pageSizeSchema.safeParse(100.5).success).toBe(false);
    const query = { filter: noFilter, sort: SHEET_ORDER, page: 1 };
    expect(leadListQuerySchema.safeParse({ ...query, pageSize: 1000 }).success).toBe(true);
    expect(leadListQuerySchema.safeParse({ ...query, pageSize: 1001 }).success).toBe(false);
  });

  it('turns a saved choice that is no longer on offer (25, 50, 1001, junk) into 100', () => {
    for (const saved of [25, 50, 1001, 0, -1, 'abc', '', null, undefined, NaN]) expect(toPageSize(saved)).toBe(100);
    for (const size of PAGE_SIZES) expect(toPageSize(size)).toBe(size);
    expect(toPageSize('250')).toBe(250);
  });
});

describe('lead order follows the file', () => {
  it('shows row 1 of a 150-row file first: 100 rows on page 1, the other 50 on page 2', async () => {
    await importFile(csv('first.csv', 150, 'A'));

    const first = list(1, DEFAULT_PAGE_SIZE);
    const second = list(2, DEFAULT_PAGE_SIZE);
    expect(first.total).toBe(150);
    expect(first.items.map((l) => l.contactName)).toEqual(Array.from({ length: 100 }, (_, i) => `${nameOfRow(i + 1)} A`));
    expect(second.items.map((l) => l.contactName)).toEqual(Array.from({ length: 50 }, (_, i) => `${nameOfRow(i + 101)} A`));
    // The file order is not the alphabetical order, so this really tests the sort.
    const names = first.items.map((l) => l.contactName);
    expect(names).not.toEqual([...names].sort());
  });

  it('puts a later upload after the earlier ones, and leads added by hand last', async () => {
    await importFile(csv('first.csv', 5, 'A'));
    await importFile(csv('second.csv', 4, 'B'));
    const manual = createLead(t.db, leadInput({ contactName: 'Aaron Added By Hand' }), { allowDuplicate: false });
    expect(manual.status).toBe('saved');

    const names = list(1, 100).items.map((l) => l.contactName);
    expect(names).toEqual([
      ...Array.from({ length: 5 }, (_, i) => `${nameOfRow(i + 1)} A`),
      ...Array.from({ length: 4 }, (_, i) => `${nameOfRow(i + 1)} B`),
      'Aaron Added By Hand',
    ]);
  });

  it('keeps every lead exactly once and never reorders between pages, whatever the page size', async () => {
    await importFile(csv('first.csv', 150, 'A'));
    const all = list(1, 1000).items.map((l) => l.id);
    expect(all).toEqual([...all].sort((a, b) => a - b));
    for (const size of [7, 100]) {
      const pages = Math.ceil(150 / size);
      const joined = Array.from({ length: pages }, (_, p) => list(p + 1, size).items.map((l) => l.id)).flat();
      expect(joined).toEqual(all);
    }
  });

  it('is the default sort the Leads page uses, and the key is part of the sort list', () => {
    expect(DEFAULT_LEAD_SORT).toEqual({ key: 'sheetOrder', direction: 'asc' });
    expect(LEAD_SORT_KEYS).toContain('sheetOrder');
    expect(leadListQuerySchema.safeParse({ filter: noFilter, sort: DEFAULT_LEAD_SORT, page: 1, pageSize: 100 }).success).toBe(true);
  });

  it('still sorts by another column, and the sheet order can be chosen again, also reversed', async () => {
    await importFile(csv('first.csv', 30, 'A'));
    const byName = list(1, 100, { key: 'contactName', direction: 'asc' }).items.map((l) => l.contactName);
    expect(byName).toEqual([...byName].sort((a, b) => a.localeCompare(b)));
    const byNameDesc = list(1, 100, { key: 'contactName', direction: 'desc' }).items.map((l) => l.contactName);
    expect(byNameDesc).toEqual([...byName].reverse());

    const back = list(1, 100, SHEET_ORDER).items.map((l) => l.contactName);
    expect(back).toEqual(Array.from({ length: 30 }, (_, i) => `${nameOfRow(i + 1)} A`));
    const reversed = list(1, 100, { key: 'sheetOrder', direction: 'desc' }).items.map((l) => l.contactName);
    expect(reversed).toEqual([...back].reverse());
  });

  it('keeps the sheet order inside a filter', async () => {
    await importFile(csv('first.csv', 40, 'A'));
    const filtered = list(1, 100, SHEET_ORDER, { search: 'Row1' }).items.map((l) => l.contactName);
    const expected = Array.from({ length: 40 }, (_, i) => `${nameOfRow(i + 1)} A`).filter((n) => n.includes('Row1'));
    expect(filtered).toEqual(expected);
    expect(filtered.length).toBeGreaterThan(1);
  });
});

describe('1000 leads on one page', () => {
  function insertMany(count: number): void {
    const insert = t.db.transaction(() => {
      for (let i = 1; i <= count; i++) {
        const company = Number(
          t.db
            .prepare('INSERT INTO companies (company_name, industry, created_at, updated_at) VALUES (?, ?, ?, ?)')
            .run(`Synthetic Co ${i}`, i % 2 ? 'Steel' : '', '2026-12-10T09:00:00.000Z', '2026-12-10T09:00:00.000Z').lastInsertRowid,
        );
        const values: LeadValues = {
          contact_name: nameOfRow(i),
          designation: i % 3 ? 'Purchase Head' : null,
          mobile_number: `+91 9${String(i).padStart(9, '0')}`,
          mobile_normalized: `919${String(i).padStart(9, '0')}`,
          alternative_mobile: null,
          email: i % 4 ? `p${i}@example.com` : null,
          email_normalized: i % 4 ? `p${i}@example.com` : null,
          linkedin_url: null,
          company_id: company,
          lead_status: 'New',
          lead_source: null,
          assigned_date: null,
          notes: null,
        };
        insertLeadRow(t.db, values);
      }
    });
    insert();
  }

  it('returns all 1000 in file order with no database query per row, quickly', () => {
    insertMany(1000);
    const prepare = vi.spyOn(t.db, 'prepare');
    const started = performance.now();
    const page = list(1, 1000);
    const elapsed = performance.now() - started;

    expect(page.items).toHaveLength(1000);
    expect(page.total).toBe(1000);
    expect(page.items.map((l) => l.contactName)).toEqual(Array.from({ length: 1000 }, (_, i) => nameOfRow(i + 1)));
    // One count and one page query, however many rows: nothing is looked up per row.
    expect(prepare.mock.calls.length).toBeLessThanOrEqual(3);
    console.warn(`listLeads with 1000 leads on one page: ${elapsed.toFixed(1)} ms, ${prepare.mock.calls.length} prepared queries`);
    expect(elapsed).toBeLessThan(1000);
  });

  it('shows blank phone, email, designation and company as empty text, not a placeholder', () => {
    insertMany(12);
    const blank = list(1, 100).items.find((l) => l.email === '')!;
    expect(blank).toMatchObject({ email: '', designation: expect.any(String) });
    const none = createLead(t.db, leadInput({ contactName: 'No Details At All' }), { allowDuplicate: false });
    expect(none.status).toBe('saved');
    const item = list(1, 100).items.find((l) => l.contactName === 'No Details At All')!;
    expect(item).toMatchObject({ mobileNumber: '', email: '', designation: '', companyName: '', industry: '' });
  });
});
