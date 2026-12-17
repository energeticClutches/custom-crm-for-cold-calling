/**
 * Reading phone numbers from spreadsheet cells. Pure functions: no database, no network.
 * Spreadsheets damage phone numbers in a few well-known ways (floats, scientific
 * notation, two numbers in one cell); these functions undo what can be undone and say
 * so when digits are gone for good.
 */

/** Result of repairing one number. `lost` means digits were dropped by the program that saved the file. */
export interface RepairedNumber {
  text: string;
  lost: boolean;
}

const SCIENTIFIC = /^(\+?)(\d+)(?:\.(\d+))?e([+-]?\d+)$/i;
const FLOAT = /^(\+?\d+)\.0+$/;
const LOOKS_LIKE_DATE = /^\d{1,4}[-.]\d{1,2}[-.]\d{1,4}$/;

/**
 * Turns "9.19876543210E+11" or "919876543210.0" into "919876543210". Text that is not a
 * number written that way is returned unchanged. When the exponent needs more digits
 * than the text shows ("9.19E+11"), the original digits are gone: `lost` is true and
 * the text is returned unchanged, because guessing would invent a phone number.
 */
export function repairNumber(value: string): RepairedNumber {
  const text = value.trim().replace(/^'+/, '');
  const scientific = SCIENTIFIC.exec(text);
  if (scientific) {
    const [, sign = '', whole = '', fraction = '', exponentText = '0'] = scientific;
    const exponent = Number(exponentText);
    if (exponent < 0) return { text, lost: false };
    const digits = whole + fraction;
    const integerDigits = whole.length + exponent;
    if (digits.length < integerDigits) return { text, lost: true };
    if (/[1-9]/.test(digits.slice(integerDigits))) return { text, lost: false };
    return { text: `${sign}${digits.slice(0, integerDigits)}`, lost: false };
  }
  const float = FLOAT.exec(text);
  if (float) return { text: float[1]!, lost: false };
  return { text, lost: false };
}

const SEPARATORS = /[,;|\r\n]+|\s*\/\s*|\s+or\s+|\s+&\s+/i;
const digitCount = (text: string) => text.replace(/\D/g, '').length;

/**
 * The numbers in one cell. Two numbers separated by a comma, semicolon, slash, "or",
 * "&" or a new line are returned separately. A cell is only split when every part has
 * at least 7 digits, so "022/2345" or a number with a stray slash stays whole.
 */
export function splitNumbers(cell: string): RepairedNumber[] {
  const trimmed = cell.trim();
  if (trimmed === '') return [];
  const parts = trimmed.split(SEPARATORS).map((p) => p.trim()).filter((p) => p !== '');
  const usable = parts.length > 1 && parts.every((p) => digitCount(repairNumber(p).text) >= 7 || SCIENTIFIC.test(p));
  return (usable ? parts : [trimmed]).map(repairNumber);
}

/** True for a cell that holds one or more phone numbers, however the spreadsheet wrote them. */
export function looksLikePhone(cell: string): boolean {
  const numbers = splitNumbers(cell);
  if (numbers.length === 0) return false;
  return numbers.every(({ text, lost }) => {
    if (lost) return true;
    if (LOOKS_LIKE_DATE.test(text) || text.includes('@')) return false;
    if (!/^[\s(]*\+?[\d\s().-]+$/.test(text)) return false;
    const digits = digitCount(text);
    return digits >= 7 && digits <= 15;
  });
}
