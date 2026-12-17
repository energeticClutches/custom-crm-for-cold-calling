/**
 * Puts the same person on several rows of one file into one lead. Pure functions.
 *
 * Same person means the same LinkedIn profile, the same email (with a name that can
 * belong to the same person), or the same name at the same company. Two different
 * people at one company are never merged. The first row wins; later rows only fill
 * blanks, a different number goes in the alternative slot, and remarks are joined.
 */
import { normalizeEmail, normalizeName, normalizePhone } from '../../../shared/utils/normalize';

export interface Person {
  contactName: string;
  companyName: string;
  designation: string;
  mobileNumber: string;
  alternativeMobile: string;
  email: string;
  linkedinUrl: string;
  notes: string;
}

export interface MergeEntry {
  rowNumber: number;
  person: Person;
}

export interface MergeGroup {
  /** The first row; its row number identifies the lead. */
  leader: number;
  person: Person;
  /** Later rows folded into the leader, in file order. */
  followers: number[];
  warnings: string[];
}

/** A LinkedIn address without protocol, "www", query, fragment or trailing slash, in lower case. */
export function normalizeLinkedin(url: string): string | null {
  const cleaned = url
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');
  return cleaned || null;
}

/** True when two names can belong to one person: equal, one inside the other, or the same first name and last initial. */
export function namesCompatible(a: string, b: string): boolean {
  const left = normalizeName(a)?.split(' ') ?? [];
  const right = normalizeName(b)?.split(' ') ?? [];
  if (left.length === 0 || right.length === 0) return false;
  const inside = (small: string[], big: string[]) => small.every((word) => big.includes(word));
  if (inside(left, right) || inside(right, left)) return true;
  return left[0] === right[0] && left[left.length - 1]![0] === right[right.length - 1]![0];
}

function keysOf(person: Person): { kind: 'linkedin' | 'email' | 'company'; key: string }[] {
  const keys: { kind: 'linkedin' | 'email' | 'company'; key: string }[] = [];
  const linkedin = normalizeLinkedin(person.linkedinUrl);
  if (linkedin) keys.push({ kind: 'linkedin', key: linkedin });
  const email = normalizeEmail(person.email);
  if (email) keys.push({ kind: 'email', key: email });
  const name = normalizeName(person.contactName);
  const company = normalizeName(person.companyName);
  if (name && company) keys.push({ kind: 'company', key: `${company}\u0000${name}` });
  return keys;
}

const samePhone = (a: string, b: string) => (normalizePhone(a) ?? a) === (normalizePhone(b) ?? b);

/** True if the saved text already holds this note as whole lines. */
function hasLine(saved: string, note: string): boolean {
  const lines = (text: string) => `\n${text.replace(/\r\n?/g, '\n')}\n`;
  return lines(saved).includes(lines(note));
}

/** The leader's values with the follower's blanks filled in, plus what could not be kept. */
function foldIn(leader: Person, follower: Person, rowNumber: number): { person: Person; warnings: string[] } {
  const person = { ...leader };
  const warnings: string[] = [];

  const different = (label: string, kept: string, other: string, same: (a: string, b: string) => boolean) => {
    if (other && kept && !same(kept, other)) {
      warnings.push(`Row ${rowNumber} has a different ${label} (${other}). The first row's was kept.`);
    }
  };
  const sameText = (a: string, b: string) => normalizeName(a) === normalizeName(b);
  for (const [field, label, same] of [
    ['companyName', 'company', sameText],
    ['designation', 'designation', sameText],
    ['email', 'email', (a: string, b: string) => normalizeEmail(a) === normalizeEmail(b)],
    ['linkedinUrl', 'LinkedIn URL', (a: string, b: string) => normalizeLinkedin(a) === normalizeLinkedin(b)],
  ] as const) {
    if (person[field] === '') person[field] = follower[field];
    else different(label, person[field], follower[field], same);
  }

  for (const number of [follower.mobileNumber, follower.alternativeMobile]) {
    if (number === '' || samePhone(number, person.mobileNumber) || samePhone(number, person.alternativeMobile)) continue;
    if (person.mobileNumber === '') person.mobileNumber = number;
    else if (person.alternativeMobile === '') person.alternativeMobile = number;
    else warnings.push(`Row ${rowNumber} has another phone number (${number}). Only two numbers are stored, so it was not kept.`);
  }

  if (follower.notes !== '' && !hasLine(person.notes, follower.notes)) {
    person.notes = person.notes ? `${person.notes}\n${follower.notes}` : follower.notes;
  }
  return { person, warnings };
}

/**
 * Groups the rows in file order. `accepts` is asked whether a merged person is still
 * valid; if not, the row stays a separate lead instead of being folded in.
 */
export function groupSamePerson(entries: MergeEntry[], accepts: (person: Person) => boolean): MergeGroup[] {
  const groups: MergeGroup[] = [];
  const byKey = new Map<string, MergeGroup>();
  const register = (group: MergeGroup, person: Person) => {
    for (const { kind, key } of keysOf(person)) {
      const id = `${kind}:${key}`;
      if (!byKey.has(id)) byKey.set(id, group);
    }
  };

  for (const entry of entries) {
    let target: MergeGroup | undefined;
    for (const { kind, key } of keysOf(entry.person)) {
      const found = byKey.get(`${kind}:${key}`);
      // A shared mailbox is not one person: an email only joins rows whose names can match.
      if (found && (kind !== 'email' || namesCompatible(found.person.contactName, entry.person.contactName))) {
        target = found;
        break;
      }
    }
    if (target) {
      const folded = foldIn(target.person, entry.person, entry.rowNumber);
      if (accepts(folded.person)) {
        target.person = folded.person;
        target.followers.push(entry.rowNumber);
        target.warnings.push(...folded.warnings);
        register(target, entry.person);
        register(target, folded.person);
        continue;
      }
    }
    const group: MergeGroup = { leader: entry.rowNumber, person: entry.person, followers: [], warnings: [] };
    groups.push(group);
    register(group, entry.person);
  }
  return groups;
}
