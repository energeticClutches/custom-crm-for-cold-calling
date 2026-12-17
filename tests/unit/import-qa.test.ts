import { describe, expect, it } from 'vitest';
import { detectLayout } from '../../electron/services/import/layout';
import { buildSheet, cellText } from '../../electron/services/import/read-file';
import type { ImportRow } from '../../shared/types/leads';

/** Found by the independent tester of version 1.1, with sheets from other tools. All data is made up. */

const rows = (...lines: string[][]): ImportRow[] => lines.map((cells, i) => ({ rowNumber: i + 2, cells }));

describe('a heading that is one of the listed names beats a heading that only contains its words', () => {
  it('uses "Company Name", not an "Account Owner" column that sits further left', () => {
    const data = rows(
      ['Sam Seller', 'Aarav', 'Singh', 'Singh Steel'],
      ['Sam Seller', 'Bhavna', 'Sethi', 'Sethi Silks'],
    );
    const layout = detectLayout(['Account Owner', 'First Name', 'Last Name', 'Company Name'], data);
    expect(layout.mapping.companyName).toBe(3);
  });

  it('does not take a domain column for the company, wherever it stands', () => {
    const data = rows(['singh.example', 'Singh Steel', 'Aarav Singh'], ['sethi.example', 'Sethi Silks', 'Bhavna Sethi']);
    const layout = detectLayout(['Company Domain Name', 'Company Name', 'Name'], data);
    expect(layout.mapping.companyName).toBe(1);
  });

  it('uses "Remarks" for the notes, not "Company Notes" further left', () => {
    const data = rows(['Hall', 'Big account, handle with care', 'Remark text', 'Comment text']);
    const layout = detectLayout(['Name', 'Company Notes', 'Remarks', 'Comments'], data);
    expect(layout.mapping.notes).toBe(2);
  });

  it('still takes an owner column for nothing', () => {
    const layout = detectLayout(['Name', 'Lead Owner', 'Contact owner', 'Account Manager'], rows(['Asha Rao', 'Rita Rep', 'Rita Rep', 'Sam Seller']));
    expect(layout.mapping).toEqual({ contactName: 0 });
  });
});

describe('cells that hold a link', () => {
  it('uses the address when the shown text is a label', () => {
    expect(cellText({ text: 'Email Zara', hyperlink: 'mailto:zara@link.example' })).toBe('zara@link.example');
    expect(cellText({ text: 'View profile', hyperlink: 'https://www.linkedin.com/in/yash-link' })).toBe('https://www.linkedin.com/in/yash-link');
  });

  it('keeps the shown text when it already is the address or says something else', () => {
    expect(cellText({ text: 'yash@link.example', hyperlink: 'mailto:yash@link.example' })).toBe('yash@link.example');
    expect(cellText({ text: 'linkedin.com/in/zara', hyperlink: 'https://www.linkedin.com/in/zara' })).toBe('linkedin.com/in/zara');
    expect(cellText({ text: 'Our website', hyperlink: 'https://example.com' })).toBe('Our website');
  });

  it('falls back to the link when there is no text, without the mailto: prefix', () => {
    expect(cellText({ hyperlink: 'mailto:a@b.example' })).toBe('a@b.example');
    expect(cellText({ hyperlink: 'https://example.com/x' })).toBe('https://example.com/x');
  });
});

describe('a sheet from a sales database with three phone columns', () => {
  const headers = ['First Name', 'Last Name', 'Work Direct Phone', 'Mobile Phone', 'Corporate Phone', 'Industry'];
  const data = rows(
    ['Anil', 'Mehta', '+91 22 4000 0001', '+91 98200 00001', '+91 22 4000 0000', 'Textiles'],
    ['Bina', 'Joshi', '+91 22 4000 0002', '', '+91 22 4000 0099', 'Textiles'],
  );

  it('keeps the own numbers of the person (direct dial, then mobile) and drops the company switchboard', () => {
    const layout = detectLayout(headers, data);
    expect(layout.mapping.mobileNumber).toBe(2);
    expect(layout.mapping.alternativeMobile).toBe(3);
    expect(layout.warnings.join(' ')).toMatch(/"Corporate Phone" is a third phone column/);
  });
});

describe('a sheet with only one banner row above the headings', () => {
  it('keeps every data row', () => {
    const grid: ImportRow[] = [
      { rowNumber: 1, cells: ['Prospects Q4'] },
      { rowNumber: 3, cells: ['Name', 'Mobile'] },
      { rowNumber: 4, cells: ['Jaya Iyer', '9833300001'] },
    ];
    const sheet = buildSheet('Q4', grid);
    expect(sheet.problem).toBeNull();
    expect(sheet.headingRow).toBe(3);
    expect(sheet.rows).toHaveLength(1);
  });
});
