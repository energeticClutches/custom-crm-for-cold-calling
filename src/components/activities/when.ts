import { useState } from 'react';
import type { ZodError } from 'zod';
import { isoToLocalInput, localInputToIso } from '../../utils/datetime';

/**
 * The "Date and time" field of a call or record. It starts at the moment the form was
 * opened; if left alone, that exact moment is saved rather than the rounded minute.
 */
export function useWhenField() {
  const [openedAt] = useState(() => new Date().toISOString());
  const initial = isoToLocalInput(openedAt);
  const [value, setValue] = useState(initial);
  return {
    value,
    setValue,
    changed: value !== initial,
    /** UTC timestamp, or '' if the field is empty or invalid. */
    toIso: () => (value === initial ? openedAt : (localInputToIso(value) ?? '')),
  };
}

/** The first message for each field. */
export function fieldErrors(error: ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[issue.path.join('.')] ??= issue.message;
  return errors;
}
