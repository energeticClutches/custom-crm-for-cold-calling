/**
 * Template placeholders such as {{contact_name}}. Filling is plain text replacement: a
 * placeholder without a value is left in the text, so it can never go unnoticed.
 */

export const PLACEHOLDERS = [
  { key: 'contact_name', label: 'Contact name' },
  { key: 'company_name', label: 'Company name' },
  { key: 'designation', label: 'Designation' },
  { key: 'industry', label: 'Industry' },
  { key: 'website', label: 'Website' },
] as const;

export type PlaceholderKey = (typeof PLACEHOLDERS)[number]['key'];
export type PlaceholderValues = Record<string, string>;

const pattern = () => /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

/** The value for a placeholder, ignoring names every object has, such as "constructor". */
export function placeholderValue(values: PlaceholderValues, key: string): string {
  return Object.hasOwn(values, key) ? values[key]! : '';
}

export function placeholderLabel(key: string): string {
  return PLACEHOLDERS.find((p) => p.key === key)?.label ?? `{{${key}}}`;
}

export function isKnownPlaceholder(key: string): boolean {
  return PLACEHOLDERS.some((p) => p.key === key);
}

/** The placeholders used in the texts, each once, in order of appearance. */
export function findPlaceholders(...texts: string[]): string[] {
  const found = texts.flatMap((t) => [...t.matchAll(pattern())].map((m) => m[1]!.toLowerCase()));
  return [...new Set(found)];
}

/** The values a lead provides. Anything it does not have is an empty string. */
export function leadPlaceholderValues(
  lead: { contactName: string; designation: string },
  company: { name: string; industry: string; website: string } | null,
): Record<PlaceholderKey, string> {
  return {
    contact_name: lead.contactName,
    company_name: company?.name ?? '',
    designation: lead.designation,
    industry: company?.industry ?? '',
    website: company?.website ?? '',
  };
}

/** Splits a text into plain parts and placeholders that have no value (for highlighting). */
export function fillParts(text: string, values: PlaceholderValues): { text: string; missing: boolean }[] {
  const parts: { text: string; missing: boolean }[] = [];
  const add = (value: string, missing: boolean) => {
    if (value) parts.push({ text: value, missing });
  };
  let end = 0;
  for (const match of text.matchAll(pattern())) {
    add(text.slice(end, match.index), false);
    const value = placeholderValue(values, match[1]!.toLowerCase()).trim();
    add(value || match[0], !value);
    end = match.index + match[0].length;
  }
  add(text.slice(end), false);
  return parts;
}

export function fillTemplate(text: string, values: PlaceholderValues): string {
  return fillParts(text, values)
    .map((p) => p.text)
    .join('');
}

/** Placeholders used in the texts that still have no value. */
export function missingPlaceholders(values: PlaceholderValues, ...texts: string[]): string[] {
  return findPlaceholders(...texts).filter((key) => !placeholderValue(values, key).trim());
}
