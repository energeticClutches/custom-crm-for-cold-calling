import type { DuplicateReason } from '../../shared/constants/lead';
import { normalizeEmail, normalizeName, normalizePhone } from '../../shared/utils/normalize';

/** The parts of a lead that can identify it. */
export interface DuplicateKeys {
  contactName: string;
  companyName: string;
  mobileNumber: string;
  alternativeMobile: string;
  email: string;
}

export interface DuplicateHit<T> {
  ref: T;
  reasons: DuplicateReason[];
  /** False when only a number or email is shared, which colleagues often do. */
  sameName: boolean;
}

interface Normalized {
  name: string | null;
  phones: string[];
  email: string | null;
  /** Company and contact name together; never the company alone. */
  companyContact: string | null;
}

export function normalizeKeys(keys: DuplicateKeys): Normalized {
  const name = normalizeName(keys.contactName);
  const company = normalizeName(keys.companyName);
  const phones = [normalizePhone(keys.mobileNumber), normalizePhone(keys.alternativeMobile)];
  return {
    name,
    phones: [...new Set(phones.filter((p): p is string => p !== null))],
    email: normalizeEmail(keys.email),
    companyContact: name && company ? `${company}\u0000${name}` : null,
  };
}

/**
 * Finds likely duplicates by phone number, email, or company plus contact name.
 * It only reports them: nothing is ever merged here.
 */
export class DuplicateIndex<T> {
  private readonly entries: { ref: T; name: string | null }[] = [];
  private readonly byKey = new Map<string, number[]>();

  add(keys: DuplicateKeys, ref: T): void {
    const n = normalizeKeys(keys);
    const index = this.entries.push({ ref, name: n.name }) - 1;
    for (const [key] of lookupKeys(n)) {
      const list = this.byKey.get(key);
      if (list) list.push(index);
      else this.byKey.set(key, [index]);
    }
  }

  /** Matches with the same name come first. */
  find(keys: DuplicateKeys): DuplicateHit<T>[] {
    const n = normalizeKeys(keys);
    const found = new Map<number, Set<DuplicateReason>>();
    for (const [key, reason] of lookupKeys(n)) {
      for (const index of this.byKey.get(key) ?? []) {
        const reasons = found.get(index) ?? new Set<DuplicateReason>();
        reasons.add(reason);
        found.set(index, reasons);
      }
    }
    return [...found]
      .sort(([a], [b]) => a - b)
      .map(([index, reasons]) => {
        const entry = this.entries[index]!;
        return { ref: entry.ref, reasons: [...reasons], sameName: n.name !== null && entry.name === n.name };
      })
      .sort((a, b) => Number(b.sameName) - Number(a.sameName));
  }
}

function lookupKeys(n: Normalized): [string, DuplicateReason][] {
  const keys: [string, DuplicateReason][] = n.phones.map((p) => [`p:${p}`, 'mobile']);
  if (n.email) keys.push([`e:${n.email}`, 'email']);
  if (n.companyContact) keys.push([`c:${n.companyContact}`, 'company_contact']);
  return keys;
}
