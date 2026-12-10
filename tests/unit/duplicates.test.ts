import { describe, expect, it } from 'vitest';
import { DuplicateIndex, type DuplicateKeys } from '../../electron/services/duplicates';

const keys = (overrides: Partial<DuplicateKeys>): DuplicateKeys => ({
  contactName: '',
  companyName: '',
  mobileNumber: '',
  alternativeMobile: '',
  email: '',
  ...overrides,
});

function indexOf(...people: Partial<DuplicateKeys>[]) {
  const index = new DuplicateIndex<number>();
  people.forEach((p, i) => index.add(keys(p), i));
  return index;
}

describe('duplicate detection', () => {
  const asha = {
    contactName: 'Asha Verma',
    companyName: 'Example Industries',
    mobileNumber: '+91 90000 00001',
    email: 'asha@example.com',
  };

  it('matches on a phone number written differently, including the alternative number', () => {
    expect(indexOf(asha).find(keys({ contactName: 'A. Verma', mobileNumber: '09000000001' }))).toEqual([
      { ref: 0, reasons: ['mobile'], sameName: false },
    ]);
    expect(indexOf(asha).find(keys({ alternativeMobile: '9000000001' }))).toHaveLength(1);
  });

  it('matches on email regardless of case', () => {
    expect(indexOf(asha).find(keys({ email: 'ASHA@example.com' }))[0]?.reasons).toEqual(['email']);
  });

  it('matches the same name at the same company', () => {
    const hits = indexOf(asha).find(keys({ contactName: 'asha  verma', companyName: 'Example Industries.' }));
    expect(hits).toEqual([{ ref: 0, reasons: ['company_contact'], sameName: true }]);
  });

  it('never treats two people at the same company as duplicates', () => {
    expect(
      indexOf(asha).find(
        keys({ contactName: 'Rohan Mehta', companyName: 'Example Industries', mobileNumber: '9000000002', email: 'rohan@example.com' }),
      ),
    ).toEqual([]);
  });

  it('does not match on a name alone or on empty values', () => {
    expect(indexOf(asha).find(keys({ contactName: 'Asha Verma' }))).toEqual([]);
    expect(indexOf(asha).find(keys({ contactName: 'Asha Verma', companyName: 'Another Co' }))).toEqual([]);
    expect(indexOf({ contactName: 'No Details' }).find(keys({ contactName: 'Other' }))).toEqual([]);
  });

  it('lists the match with the same name first and gives every reason', () => {
    const index = indexOf({ contactName: 'Switchboard Colleague', mobileNumber: '9000000001' }, asha);
    const hits = index.find(keys(asha));
    expect(hits.map((h) => [h.ref, h.sameName])).toEqual([
      [1, true],
      [0, false],
    ]);
    expect(hits[0]?.reasons.sort()).toEqual(['company_contact', 'email', 'mobile']);
  });
});
