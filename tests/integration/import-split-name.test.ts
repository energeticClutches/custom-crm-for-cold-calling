import { describe, expect, it } from 'vitest';
import { suggestMapping } from '../../electron/services/import/analyse';
import { buildSheet } from '../../electron/services/import/read-file';

const sheet = (...lines: string[][]) => buildSheet('Sheet', lines.map((cells, i) => ({ rowNumber: i + 1, cells })));

describe('lead lists with separate first and last names', () => {
  it('joins the two into a full name and maps every column', () => {
    const result = sheet(
      ['First Name', 'Last Name', 'Title', 'Company Name', 'Email', 'Mobile Phone', 'Person Linkedin Url', 'Website', 'Remarks'],
      ['Test', 'Person', 'Founder', 'Example Ltd', 'test@example.com', '+91 90000 00001', 'http://www.linkedin.com/in/test', 'https://example.com', 'Note'],
      ['Solo', '', '', 'Example Ltd', '', '', '', '', ''],
    );
    const mapping = suggestMapping(result.headers);
    expect(result.rows.map((r) => r.cells[mapping.contactName!])).toEqual(['Test Person', 'Solo']);
    expect(mapping).toMatchObject({
      designation: 2,
      companyName: 3,
      email: 4,
      mobileNumber: 5,
      linkedinUrl: 6,
      companyWebsite: 7,
      notes: 8,
    });
  });

  it('leaves a sheet that already has a name column alone', () => {
    const result = sheet(['Name', 'First Name', 'Last Name'], ['Test Person', 'Test', 'Person']);
    expect(result.headers).toEqual(['Name', 'First Name', 'Last Name']);
  });
});
