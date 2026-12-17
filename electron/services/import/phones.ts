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
  /** An extension or trailing text that was cut off to keep the main number ("ext 12", "(office)"). */
  dropped?: string;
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

const DIGITS_ONLY_NUMBER = /^[\s(]*\+?[\d\s().-]+$/;
/** Trailing parts that are not part of a number: "(office)", "ext 12", "x12", "ext. 12", "office". */
const TRAILING = [
  /\s*\([^()]*\p{L}[^()]*\)\s*$/u,
  /[\s,;-]*(?:ext(?:ension|n)?\.?|x|#)\s*:?\s*\d{1,6}\s*$/i,
  /[\s,;-]+\p{L}[\p{L}\s.]*$/u,
];

/**
 * Cuts an extension or trailing text off a phone cell and keeps the main number. Only done
 * when what is left reads as a whole phone number (7 to 15 digits); otherwise the cell is
 * returned unchanged so the caller can refuse it.
 */
function withoutTrailingText(part: string): { text: string; dropped?: string } {
  let text = part.trim();
  const removed: string[] = [];
  for (let round = 0; round < 4; round++) {
    const rule = TRAILING.find((r) => r.test(text));
    if (!rule) break;
    removed.unshift(text.slice(text.search(rule)).replace(/^[\s,;-]+/, '').trim());
    text = text.replace(rule, '').trim();
  }
  const digits = text.replace(/\D/g, '').length;
  if (removed.length === 0 || !DIGITS_ONLY_NUMBER.test(text) || digits < 7 || digits > 15) return { text: part };
  return { text, dropped: removed.join(' ') };
}

const SEPARATORS = /[,;|\r\n]+|\s*\/\s*|\s+or\s+|\s+&\s+/i;
const digitCount = (text: string) => text.replace(/\D/g, '').length;

/**
 * The numbers in one cell. Two numbers separated by a comma, semicolon, slash, "or",
 * "&" or a new line are returned separately. A cell is only split when every part has
 * at least 7 digits, so "022/2345" or a number with a stray slash stays whole. An
 * extension or trailing text ("ext 12", "(office)") is cut off and reported in `dropped`.
 */
export function splitNumbers(cell: string): RepairedNumber[] {
  const trimmed = cell.trim();
  if (trimmed === '') return [];
  const parts = trimmed.split(SEPARATORS).map((p) => p.trim()).filter((p) => p !== '');
  const cleaned = parts.map(withoutTrailingText);
  const usable = parts.length > 1 && cleaned.every((p) => digitCount(repairNumber(p.text).text) >= 7 || SCIENTIFIC.test(p.text));
  const chosen = usable ? cleaned : [withoutTrailingText(trimmed)];
  return chosen.map(({ text, dropped }) => ({ ...repairNumber(text), ...(dropped === undefined ? {} : { dropped }) }));
}

/** True for a cell that holds one or more phone numbers, however the spreadsheet wrote them. */
export function looksLikePhone(cell: string): boolean {
  const numbers = splitNumbers(cell);
  if (numbers.length === 0) return false;
  return numbers.every(({ text, lost }) => {
    if (lost) return true;
    if (LOOKS_LIKE_DATE.test(text) || text.includes('@')) return false;
    if (!DIGITS_ONLY_NUMBER.test(text)) return false;
    const digits = digitCount(text);
    return digits >= 7 && digits <= 15;
  });
}
