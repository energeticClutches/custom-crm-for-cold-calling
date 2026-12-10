import { format, isValid, parseISO } from 'date-fns';

export interface DateFormats {
  date: string;
  time: string;
}

export const DEFAULT_FORMATS: DateFormats = { date: 'dd MMM yyyy', time: 'hh:mm a' };

function formatWith(value: string | null | undefined, pattern: string): string {
  if (!value) return '';
  // parseISO reads a plain yyyy-MM-dd as a local date and a UTC timestamp as UTC.
  const date = parseISO(value);
  return isValid(date) ? format(date, pattern) : value;
}

export const formatDate = (value: string | null | undefined, formats: DateFormats) => formatWith(value, formats.date);

export const formatDateTime = (value: string | null | undefined, formats: DateFormats) =>
  formatWith(value, `${formats.date}, ${formats.time}`);

/** An address safe to open in the browser, or null if the text is not a web address. */
export function toWebUrl(value: string): string | null {
  const text = value.trim();
  if (/^https?:\/\/\S+$/i.test(text)) return text;
  if (/^[^\s:@/]+\.[^\s:@]+$/.test(text)) return `https://${text}`;
  return null;
}

export function plural(count: number, word: string, many = `${word}s`): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? word : many}`;
}
