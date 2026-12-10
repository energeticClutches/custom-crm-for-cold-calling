/** Normalised forms used to recognise the same person written in different ways. */

const MIN_PHONE_DIGITS = 7;
const NATIONAL_DIGITS = 10;

/**
 * Digits only, without leading zeros, keeping at most the last 10 digits, so that
 * "+91 90000 00001", "090000 00001" and "9000000001" are the same number.
 * Returns null for values too short to identify anyone.
 */
export function normalizePhone(value: string | null | undefined): string | null {
  const digits = (value ?? '').replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length < MIN_PHONE_DIGITS) return null;
  return digits.slice(-NATIONAL_DIGITS);
}

export function normalizeEmail(value: string | null | undefined): string | null {
  return value?.trim().toLowerCase() || null;
}

/** Lower case, punctuation and extra spaces removed: "Acme  Pvt. Ltd" equals "acme pvt ltd". */
export function normalizeName(value: string | null | undefined): string | null {
  const cleaned = (value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
  return cleaned || null;
}
