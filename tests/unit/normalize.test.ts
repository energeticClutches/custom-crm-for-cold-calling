import { describe, expect, it } from 'vitest';
import { leadInputSchema } from '../../shared/schemas/lead';
import { normalizeEmail, normalizeName, normalizePhone } from '../../shared/utils/normalize';
import { leadInput } from '../helpers/lead-input';

describe('normalisation', () => {
  it('treats the ways of writing one phone number as equal', () => {
    const forms = ['+91 90000 00001', '+91-90000-00001', '0091 9000000001', '090000 00001', '9000000001', '(90000) 00001'];
    expect(new Set(forms.map(normalizePhone))).toEqual(new Set(['9000000001']));
  });

  it('keeps different numbers different and ignores fragments', () => {
    expect(normalizePhone('9000000001')).not.toBe(normalizePhone('9000000002'));
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });

  it('ignores case and spaces in email addresses', () => {
    expect(normalizeEmail('  Asha.Verma@Example.COM ')).toBe('asha.verma@example.com');
    expect(normalizeEmail('   ')).toBeNull();
  });

  it('ignores case, punctuation and spacing in names', () => {
    expect(normalizeName('Example  Industries Pvt. Ltd.')).toBe(normalizeName('example industries pvt ltd'));
    expect(normalizeName('  ')).toBeNull();
    expect(normalizeName('आशा वर्मा')).toBe('आशा वर्मा');
  });
});

describe('lead validation', () => {
  const errorsFor = (value: unknown) => {
    const result = leadInputSchema.safeParse(value);
    return result.success ? [] : result.error.issues.map((i) => i.path.join('.'));
  };

  it('needs only a contact name and a status', () => {
    expect(errorsFor(leadInput())).toEqual([]);
    expect(errorsFor(leadInput({ contactName: '   ' }))).toEqual(['contactName']);
    expect(errorsFor(leadInput({ leadStatus: '' }))).toEqual(['leadStatus']);
  });

  it('checks phone numbers, email and dates', () => {
    expect(errorsFor(leadInput({ mobileNumber: 'call me' }))).toEqual(['mobileNumber']);
    expect(errorsFor(leadInput({ mobileNumber: '12345' }))).toEqual(['mobileNumber']);
    expect(errorsFor(leadInput({ mobileNumber: '9000000001 / 9000000002' }))).toEqual(['mobileNumber']);
    expect(errorsFor(leadInput({ email: 'not-an-email' }))).toEqual(['email']);
    expect(errorsFor(leadInput({ assignedDate: '2026-02-30' }))).toEqual(['assignedDate']);
    expect(errorsFor(leadInput({ mobileNumber: '+91 (900) 000-0001', email: 'a@example.com', assignedDate: '2028-02-29' }))).toEqual([]);
  });

  it('needs a company name when company details are given', () => {
    expect(errorsFor(leadInput({ company: { industry: 'Steel' } }))).toEqual(['company.name']);
  });
});
