import { format, isValid, parse } from 'date-fns';

/**
 * Times are stored as UTC ISO strings and edited in local time. These helpers convert
 * between the two for <input type="date|time|datetime-local"> fields.
 */

const LOCAL_INPUT_FORMAT = "yyyy-MM-dd'T'HH:mm";

/** UTC ISO -> "yyyy-MM-ddTHH:mm" in local time, or '' when empty/invalid. */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  return isValid(date) ? format(date, LOCAL_INPUT_FORMAT) : '';
}

/** "yyyy-MM-ddTHH:mm" local -> UTC ISO, or null when empty/invalid. */
export function localInputToIso(value: string): string | null {
  if (!value) return null;
  const date = parse(value, LOCAL_INPUT_FORMAT, new Date());
  return isValid(date) ? date.toISOString() : null;
}

/** Combines separate local date ("yyyy-MM-dd") and time ("HH:mm") values into UTC ISO. */
export function localDateTimeToIso(date: string, time: string): string | null {
  if (!date || !time) return null;
  return localInputToIso(`${date}T${time}`);
}
