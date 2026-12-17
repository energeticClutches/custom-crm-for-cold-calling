import { describe, expect, it } from 'vitest';
import { classifyHeading, countFilled, detectLayout, findHeadingRow } from '../../electron/services/import/layout';
import { groupSamePerson, namesCompatible, normalizeLinkedin, type Person } from '../../electron/services/import/merge';
import { looksLikePhone, repairNumber, splitNumbers } from '../../electron/services/import/phones';
import type { ImportRow } from '../../shared/types/leads';

const rows = (...lines: string[][]): ImportRow[] => lines.map((cells, i) => ({ rowNumber: i + 2, cells }));

describe('repairNumber', () => {
  it.each([
    ['9876543210', '9876543210'],
    ['9876543210.0', '9876543210'],
    ['9876543210.00', '9876543210'],
    ['9.19876543210E+11', '919876543210'],
    ['9.19876543210e11', '919876543210'],
    ['9.198765432100E+11', '919876543210'],
    ["'9876543210", '9876543210'],
    ['+91 98765 43210', '+91 98765 43210'],
    ['98765.5', '98765.5'],
  ])('reads %s as %s', (input, expected) => {
    expect(repairNumber(input)).toEqual({ text: expected, lost: false });
  });

  it('says so when the digits are already gone, and never pads them', () => {
    expect(repairNumber('9.19877E+11')).toEqual({ text: '9.19877E+11', lost: true });
  });

  it('keeps a leading plus on a repaired number', () => {
    expect(repairNumber('+9.19876543210E+11').text).toBe('+919876543210');
    expect(repairNumber('+919876543210.0').text).toBe('+919876543210');
  });
});

describe('splitNumbers', () => {
  it.each([
    ['9000000001, 9000000002', ['9000000001', '9000000002']],
    ['9000000001;9000000002', ['9000000001', '9000000002']],
    ['9000000001 / 9000000002', ['9000000001', '9000000002']],
    ['9000000001/9000000002', ['9000000001', '9000000002']],
    ['9000000001 or 9000000002', ['9000000001', '9000000002']],
    ['9000000001\n9000000002', ['9000000001', '9000000002']],
    ['+91 90000 00001 | 9000000002.0', ['+91 90000 00001', '9000000002']],
  ])('splits %j', (cell, expected) => {
    expect(splitNumbers(cell).map((n) => n.text)).toEqual(expected);
  });

  it('keeps one number whole, including spaces and brackets', () => {
    expect(splitNumbers('+91 (90000) 00001').map((n) => n.text)).toEqual(['+91 (90000) 00001']);
    expect(splitNumbers('022/2345').map((n) => n.text)).toEqual(['022/2345']);
    expect(splitNumbers('')).toEqual([]);
  });
});

describe('looksLikePhone', () => {
  it.each(['9000000001', '+91 90000 00001', '9000000001.0', '9.19000000001E+11', '9000000001, 9000000002', '(022) 2345-6789'])(
    'accepts %s',
    (cell) => expect(looksLikePhone(cell)).toBe(true),
  );
  it.each(['asha@example.com', '2026-12-01', '12', 'Call later', '01/12/2026', '1234567890123456'])('rejects %s', (cell) =>
    expect(looksLikePhone(cell)).toBe(false),
  );
});

describe('classifyHeading', () => {
  const field = (heading: string) => {
    const c = classifyHeading(heading);
    return c?.kind === 'field' ? c.field : c?.kind;
  };

  it.each([
    ['First Name', 'firstName'], ['given_name', 'firstName'], ['FNAME', 'firstName'],
    ['Last Name', 'lastName'], ['Surname', 'lastName'], ['family-name', 'lastName'], ['LastName', 'lastName'],
    ['Name', 'contactName'], ['Full Name', 'contactName'], ['Contact', 'contactName'], ['Person', 'contactName'],
    ['Job Title', 'designation'], ['Designation', 'designation'], ['Position', 'designation'], ['Role', 'designation'],
    ['Company Name', 'companyName'], ['Organisation', 'companyName'], ['Account', 'companyName'], ['Employer', 'companyName'],
    ['Mobile Phone', 'mobileNumber'], ['Cell', 'mobileNumber'], ['Contact Number', 'mobileNumber'], ['Direct Dial', 'mobileNumber'], ['Phone 1', 'mobileNumber'],
    ['Alternate Number', 'alternativeMobile'], ['Phone 2', 'alternativeMobile'], ['Secondary', 'alternativeMobile'], ['Mobile 2', 'alternativeMobile'],
    ['E-mail', 'email'], ['Email ID', 'email'], ['Mail', 'email'],
    ['Person Linkedin Url', 'linkedinUrl'], ['LinkedIn', 'linkedinUrl'], ['LinkedIn ID', 'linkedinUrl'], ['Profile', 'linkedinUrl'],
    ['Remarks', 'notes'], ['Notes', 'notes'], ['Comments', 'notes'],
    ['Website', 'ignored'], ['Industry', 'ignored'], ['Lead Status', 'ignored'], ['Assigned Date', 'ignored'], ['Company Address', 'ignored'], ['Source', 'ignored'],
  ])('%s is %s', (heading, expected) => expect(field(heading)).toBe(expected));

  it('recognises headings that only contain the words of a field', () => {
    expect(field('Primary Contact Email Address')).toBe('email');
    expect(field('Company LinkedIn Page')).toBe('ignored');
    expect(field('Prospect LinkedIn Profile Link')).toBe('linkedinUrl');
    expect(field('Customer Phone (WhatsApp)')).toBe('mobileNumber');
    expect(field('Call Remarks (latest)')).toBe('notes');
  });

  it('knows nothing about other headings', () => {
    expect(field('Banana')).toBeUndefined();
    expect(field('')).toBeUndefined();
  });
});

describe('findHeadingRow', () => {
  it('skips title rows and picks the row with the most known headings', () => {
    const grid = rows(['Lead list'], ['Name', 'Company', 'Phone'], ['Asha Verma', 'Example', '9000000001']);
    expect(findHeadingRow(grid)).toBe(1);
  });

  it('uses the first row when it is the headings', () => {
    expect(findHeadingRow(rows(['Name', 'Phone'], ['Asha Verma', '9000000001']))).toBe(0);
  });

  it('returns null when the first row is already data', () => {
    expect(findHeadingRow(rows(['Asha Verma', 'asha@example.com', '9000000001']))).toBeNull();
  });

  it('falls back to the first row when no heading is known and the row is not data', () => {
    expect(findHeadingRow(rows(['Alpha', 'Beta'], ['x', 'y']))).toBe(0);
  });
});

describe('detectLayout', () => {
  it('explains each choice and counts how many rows have a value', () => {
    const data = rows(
      ['Asha Verma', '9000000001', 'a@example.com', ''],
      ['Rohan Mehta', '9000000002', '', ''],
      ['Meera Iyer', '', 'm@example.com', 'x'],
    );
    const layout = detectLayout(['Name', 'Phone', 'Email', 'Other'], data);
    expect(layout.mapping).toEqual({ contactName: 0, mobileNumber: 1, email: 2 });
    expect(layout.choices.find((c) => c.key === 'mobileNumber')).toMatchObject({ column: 1, source: 'both' });
    expect(layout.choices.find((c) => c.key === 'mobileNumber')?.reason).toMatch(/Heading "Phone" and its values/);
    expect(countFilled(4, data)).toEqual([3, 2, 2, 1]);
  });

  it('never takes an ignored column for a kept field because of its cells', () => {
    const data = rows(['Asha', 'https://www.linkedin.com/in/asha', 'Makes steel and sells it across the whole country every single day']);
    const layout = detectLayout(['Name', 'Company LinkedIn', 'Company Description'], data);
    expect(layout.mapping).toEqual({ contactName: 0 });
  });

  it('picks the better of two columns for a field and reports the other', () => {
    const data = rows(['a@example.com', 'b@example.com'], ['c@example.com', 'd@example.com']);
    const layout = detectLayout(['Email', 'Other Email'], data);
    expect(layout.mapping).toEqual({ email: 0 });
    expect(layout.warnings.join(' ')).toMatch(/"Other Email" also looks like Email/);
  });

  it('uses the only phone column as mobile even when it is headed alternate, and says so', () => {
    const layout = detectLayout(['Name', 'Alternate Phone'], rows(['Asha', '9000000001']));
    expect(layout.mapping).toEqual({ contactName: 0, mobileNumber: 1 });
    expect(layout.warnings.join(' ')).toMatch(/only phone column/);
  });

  it('finds the name column by its values when no heading says which it is', () => {
    const layout = detectLayout(['Col1', 'Col2'], rows(['Asha Verma', '9000000001'], ['Rohan Mehta', '9000000002']));
    expect(layout.mapping).toEqual({ contactName: 0, mobileNumber: 1 });
    expect(layout.warnings.join(' ')).toMatch(/holds full names/);
  });

  it('finds free text by its values and uses it as remarks when nothing else is', () => {
    const layout = detectLayout(
      ['Name', 'What happened'],
      rows(['Asha Verma', 'She asked us to send the brochure and call again after the festival'], ['Rohan Mehta', 'Not interested right now but may reconsider in the new year']),
    );
    expect(layout.mapping.notes).toBe(1);
  });

  it('handles a large sheet quickly', () => {
    const big = Array.from({ length: 10000 }, (_, i) => ({ rowNumber: i + 2, cells: [`Person${i} Name`, `90000${String(10000 + i)}`, `p${i}@example.com`] }));
    const started = Date.now();
    expect(detectLayout(['Name', 'Phone', 'Email'], big).mapping).toEqual({ contactName: 0, mobileNumber: 1, email: 2 });
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('groupSamePerson', () => {
  const person = (over: Partial<Person>): Person => ({
    contactName: '', companyName: '', designation: '', mobileNumber: '', alternativeMobile: '', email: '', linkedinUrl: '', notes: '', ...over,
  });
  const accepts = () => true;

  it('merges the same name at the same company and fills blanks without overwriting', () => {
    const [group] = groupSamePerson(
      [
        { rowNumber: 2, person: person({ contactName: 'Asha Verma', companyName: 'Example Ltd', mobileNumber: '9000000001' }) },
        { rowNumber: 3, person: person({ contactName: 'asha verma', companyName: 'EXAMPLE LTD.', designation: 'Director', mobileNumber: '9000000002', notes: 'Hi' }) },
        { rowNumber: 4, person: person({ contactName: 'Asha Verma', companyName: 'Example Ltd', mobileNumber: '9000000003', notes: 'Hi' }) },
      ],
      accepts,
    );
    expect(group?.followers).toEqual([3, 4]);
    expect(group?.person).toMatchObject({ designation: 'Director', mobileNumber: '9000000001', alternativeMobile: '9000000002', notes: 'Hi' });
    expect(group?.warnings.join(' ')).toMatch(/Row 4 has another phone number \(9000000003\)/);
  });

  it('does not treat a number already held, written differently, as another number', () => {
    const [group] = groupSamePerson(
      [
        { rowNumber: 2, person: person({ contactName: 'Asha', email: 'a@example.com', mobileNumber: '9000000001' }) },
        { rowNumber: 3, person: person({ contactName: 'Asha', email: 'A@example.com', mobileNumber: '+91 90000 00001' }) },
      ],
      accepts,
    );
    expect(group?.person.alternativeMobile).toBe('');
    expect(group?.warnings).toEqual([]);
  });

  it('keeps people apart: same company different names, or the same email with unrelated names', () => {
    const groups = groupSamePerson(
      [
        { rowNumber: 2, person: person({ contactName: 'Asha Verma', companyName: 'Example', email: 'info@example.com' }) },
        { rowNumber: 3, person: person({ contactName: 'Rohan Mehta', companyName: 'Example', email: 'info@example.com' }) },
        { rowNumber: 4, person: person({ contactName: 'Meera Iyer', companyName: 'Example' }) },
      ],
      accepts,
    );
    expect(groups.map((g) => g.leader)).toEqual([2, 3, 4]);
  });

  it('leaves a row separate when the merged lead would not be valid', () => {
    const groups = groupSamePerson(
      [
        { rowNumber: 2, person: person({ contactName: 'Asha', email: 'a@example.com' }) },
        { rowNumber: 3, person: person({ contactName: 'Asha', email: 'a@example.com', notes: 'x' }) },
      ],
      (p) => p.notes === '',
    );
    expect(groups.map((g) => g.leader)).toEqual([2, 3]);
  });

  it('chains: a later row that shares a key with a merged row joins the same lead', () => {
    const [group, other] = groupSamePerson(
      [
        { rowNumber: 2, person: person({ contactName: 'Asha Verma', email: 'a@example.com' }) },
        { rowNumber: 3, person: person({ contactName: 'Asha Verma', email: 'a@example.com', linkedinUrl: 'linkedin.com/in/asha' }) },
        { rowNumber: 4, person: person({ contactName: 'A. Verma', linkedinUrl: 'https://www.linkedin.com/in/asha/' }) },
        { rowNumber: 5, person: person({ contactName: 'Someone Else' }) },
      ],
      accepts,
    );
    expect(group?.followers).toEqual([3, 4]);
    expect(other?.leader).toBe(5);
  });
});

describe('helpers', () => {
  it('normalises LinkedIn addresses', () => {
    expect(normalizeLinkedin('HTTPS://www.LinkedIn.com/in/Asha/?trk=1#x')).toBe('linkedin.com/in/asha');
    expect(normalizeLinkedin('  ')).toBeNull();
  });

  it('judges whether two names can be one person', () => {
    expect(namesCompatible('Asha Verma', 'asha verma')).toBe(true);
    expect(namesCompatible('Asha', 'Asha Verma')).toBe(true);
    expect(namesCompatible('Asha V.', 'Asha Verma')).toBe(true);
    expect(namesCompatible('Asha Verma', 'Rohan Mehta')).toBe(false);
    expect(namesCompatible('', 'Asha')).toBe(false);
  });
});
