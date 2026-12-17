import { describe, expect, it } from 'vitest';
import { buildSheet } from '../../electron/services/import/read-file';

const sheet = (...lines: string[][]) => buildSheet('Sheet', lines.map((cells, i) => ({ rowNumber: i + 1, cells })));

describe('lead lists with separate first and last names', () => {
  it('maps the first and last name columns and every other kept column', () => {
    const result = sheet(
      ['First Name', 'Last Name', 'Title', 'Company Name', 'Email', 'Mobile Phone', 'Person Linkedin Url', 'Website', 'Remarks'],
      ['Test', 'Person', 'Founder', 'Example Ltd', 'test@example.com', '+91 90000 00001', 'http://www.linkedin.com/in/test', 'https://example.com', 'Note'],
      ['Solo', '', '', 'Example Ltd', '', '', '', '', ''],
    );
    // The website column is not kept, so it is left out of the mapping.
    expect(result.layout.mapping).toEqual({
      firstName: 0,
      lastName: 1,
      designation: 2,
      companyName: 3,
      email: 4,
      mobileNumber: 5,
      linkedinUrl: 6,
      notes: 8,
    });
  });

  it('keeps notes typed in the unheaded cells beside the remarks', () => {
    const result = sheet(
      ['First Name', 'Last Name', 'Remarks', '', ''],
      ['Test', 'Person', 'Called once', 'Follow up', '2026-12-31'],
      ['Other', 'Person', '', 'Send a mail', ''],
      ['Third', 'Person', 'Busy', '', ''],
    );
    const notes = result.layout.mapping.notes!;
    expect(result.rows.map((r) => r.cells[notes])).toEqual(['Called once\nFollow up\n2026-12-31', 'Send a mail', 'Busy']);
    expect(result.warnings).toContain('Column D has no heading. Its text is added to the remarks.');
  });

  it('uses a name column and the first and last name columns together', () => {
    const result = sheet(['Name', 'First Name', 'Last Name'], ['Test Person', 'Test', 'Person']);
    expect(result.headers).toEqual(['Name', 'First Name', 'Last Name']);
    expect(result.layout.mapping).toEqual({ contactName: 0, firstName: 1, lastName: 2 });
  });
});
