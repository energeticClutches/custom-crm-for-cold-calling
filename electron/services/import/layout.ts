/**
 * The layout checker: works out which column of a sheet holds which lead field.
 *
 * Deterministic and offline. Pure functions over text: no database, no network, no AI.
 * It looks at the headings and at the cells below them. A heading is trusted unless the
 * cells clearly say otherwise (a column headed "Phone" that holds email addresses); a
 * column with no usable heading is identified by its cells alone.
 */
import { IGNORED_HEADINGS, IMPORT_FIELDS, type ImportFieldKey } from '../../../shared/constants/lead';
import type { ColumnMapping } from '../../../shared/schemas/import';
import type { ImportFieldChoice, ImportRow } from '../../../shared/types/leads';
import { normalizeName } from '../../../shared/utils/normalize';
import { looksLikePhone } from './phones';

export interface SheetLayout {
  mapping: ColumnMapping;
  /** For each field that has a column: which one, and why. */
  choices: ImportFieldChoice[];
  warnings: string[];
  /**
   * The columns whose text is joined into the lead's notes, in column order. Holds the
   * column of `mapping.notes` and every other notes-like column (Remark, Comments, Feedback).
   */
  notesColumns: number[];
}

const LABELS = Object.fromEntries(IMPORT_FIELDS.map((f) => [f.key, f.label])) as Record<ImportFieldKey, string>;

/* ---------------------------------------------------------------- headings */

type HeadingClass =
  | { kind: 'field'; field: ImportFieldKey; exact: boolean; rank: number }
  | { kind: 'ignored' };

/** Case, punctuation and spaces do not matter: "E-mail", "e mail" and "EMAIL" are one heading. */
const squash = (text: string) => (normalizeName(text) ?? '').replace(/ /g, '');

const ALIASES = new Map<string, ImportFieldKey>();
for (const field of IMPORT_FIELDS) {
  for (const name of [field.label, ...field.aliases]) ALIASES.set(squash(name), field.key);
}
const IGNORED = new Set(IGNORED_HEADINGS.map(squash));

const SECONDARY_WORDS = ['alt', 'alternate', 'alternative', 'secondary', 'second', 'other', 'landline', 'office', 'work', 'home', 'two'];
const PHONE_WORDS = ['phone', 'phones', 'mobile', 'mobiles', 'cell', 'cellphone', 'telephone', 'tel', 'whatsapp', 'landline'];
const IGNORED_WORDS = [
  'owner', 'domain', 'manager',
  'website', 'web', 'url', 'site', 'industry', 'sector', 'location', 'city', 'state', 'country', 'region',
  'address', 'description', 'status', 'source', 'date', 'employees', 'size', 'revenue',
];

/** A heading that is not in the lists but clearly contains the words of one field. */
function partialHeading(normalized: string): HeadingClass | null {
  const words = normalized.split(' ');
  const has = (...wanted: string[]) => wanted.some((w) => words.includes(w));
  const field = (key: ImportFieldKey, rank = 0): HeadingClass => ({ kind: 'field', field: key, exact: false, rank });

  if (has('linkedin')) return has('company', 'organisation', 'organization') ? { kind: 'ignored' } : field('linkedinUrl');
  if (has('email', 'emailid', 'mail')) return field('email');
  if (has(...PHONE_WORDS) || (has('contact') && has('number', 'no', 'num'))) {
    // "Phone 2" is the second number, "Phone 3" a later one, "Alternate phone" the second.
    const number = Number(words[words.length - 1]);
    // A company or head-office number is the last choice; a person's own direct dial or mobile is not "secondary".
    const companyLine = has('company', 'corporate', 'hq', 'headquarters', 'switchboard', 'main', 'reception');
    const own = has('direct', 'mobile', 'cell', 'personal');
    return field('mobileNumber', number >= 3 || companyLine ? 2 : number === 2 || (has(...SECONDARY_WORDS) && !own) ? 1 : 0);
  }
  if (has(...IGNORED_WORDS)) return { kind: 'ignored' };
  if (has('remarks', 'remark', 'notes', 'note', 'comments', 'comment', 'feedback')) return field('notes');
  if (has('designation', 'title', 'position', 'role', 'jobtitle')) return field('designation');
  if (has('company', 'organisation', 'organization', 'employer', 'firm', 'account')) return field('companyName');
  if (has('name', 'nm')) {
    if (has('first', 'given')) return field('firstName');
    if (has('last', 'surname', 'family')) return field('lastName');
    if (has('full', 'contact', 'person', 'lead', 'prospect', 'customer', 'client')) return field('contactName');
  }
  return null;
}

/** What a heading says the column holds, or null if it says nothing the checker knows. */
export function classifyHeading(heading: string): HeadingClass | null {
  const normalized = normalizeName(heading);
  if (!normalized) return null;
  const exact = ALIASES.get(squash(heading));
  if (exact) return { kind: 'field', field: exact, exact: true, rank: exact === 'alternativeMobile' ? 1 : 0 };
  if (IGNORED.has(squash(heading))) return { kind: 'ignored' };
  return partialHeading(normalized);
}

/* ------------------------------------------------------------------ values */

type Kind = 'empty' | 'phone' | 'email' | 'linkedin' | 'long' | 'fullname' | 'text';

const KIND_TEXT: Record<Kind, string> = {
  empty: 'empty',
  phone: 'phone numbers',
  email: 'email addresses',
  linkedin: 'LinkedIn links',
  long: 'long free text',
  fullname: 'full names',
  text: 'text',
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LINKEDIN = /(^|[/.])(linkedin\.com|lnkd\.in)\//i;
const NAME_WORD = /^\p{L}[\p{L}\p{M}'.-]*$/u;
const NAME_PARTICLES = new Set(['van', 'von', 'de', 'del', 'di', 'da', 'bin', 'al', 'el', 'la', 'le']);

function looksLikeFullName(cell: string): boolean {
  if (cell.length > 50) return false;
  const words = cell.split(/\s+/);
  if (words.length < 2 || words.length > 4) return false;
  return words.every((w) => NAME_WORD.test(w) && (/^\p{Lu}/u.test(w) || NAME_PARTICLES.has(w.toLowerCase())));
}

const looksLong = (cell: string) => cell.length >= 40 && cell.split(/\s+/).length >= 6;

interface Profile {
  /** Cells with something in them, in the whole column. */
  filled: number;
  kind: Kind;
  /** Share of the sampled cells that fit `kind` (0 to 1). */
  share: number;
}

const SAMPLE = 500;
const DECISIVE = 0.6;

function profileColumn(rows: ImportRow[], column: number): Profile {
  let filled = 0;
  const counts = { phone: 0, email: 0, linkedin: 0, long: 0, fullname: 0 };
  let sampled = 0;
  for (const row of rows) {
    const cell = row.cells[column] ?? '';
    if (cell === '') continue;
    filled++;
    if (sampled >= SAMPLE) continue;
    sampled++;
    if (EMAIL.test(cell)) counts.email++;
    else if (LINKEDIN.test(cell)) counts.linkedin++;
    else if (looksLikePhone(cell)) counts.phone++;
    else if (looksLong(cell)) counts.long++;
    else if (looksLikeFullName(cell)) counts.fullname++;
  }
  if (sampled === 0) return { filled, kind: 'empty', share: 0 };
  const order: (keyof typeof counts)[] = ['phone', 'email', 'linkedin', 'long', 'fullname'];
  const best = order.reduce((a, b) => (counts[b] > counts[a] ? b : a));
  const share = counts[best] / sampled;
  const needed = best === 'fullname' ? 0.7 : best === 'long' ? 0.5 : DECISIVE;
  return share >= needed ? { filled, kind: best, share } : { filled, kind: 'text', share: 0 };
}

/** The kinds of cells a heading can hold without contradiction. */
const ACCEPTS: Record<ImportFieldKey, readonly Kind[]> = {
  firstName: ['empty', 'text', 'fullname'],
  lastName: ['empty', 'text', 'fullname'],
  contactName: ['empty', 'text', 'fullname'],
  companyName: ['empty', 'text', 'fullname'],
  designation: ['empty', 'text', 'fullname'],
  mobileNumber: ['empty', 'text', 'phone'],
  alternativeMobile: ['empty', 'text', 'phone'],
  linkedinUrl: ['empty', 'text', 'linkedin'],
  email: ['empty', 'text', 'email'],
  notes: ['empty', 'text', 'long', 'fullname'],
};

/** Kinds that confirm a heading (the cells say the same as the heading). */
const CONFIRMS: Partial<Record<ImportFieldKey, Kind>> = {
  mobileNumber: 'phone',
  alternativeMobile: 'phone',
  linkedinUrl: 'linkedin',
  email: 'email',
  notes: 'long',
  contactName: 'fullname',
};

const KIND_FIELD: Partial<Record<Kind, ImportFieldKey>> = {
  phone: 'mobileNumber',
  email: 'email',
  linkedin: 'linkedinUrl',
};

/* ------------------------------------------------------------- heading row */

/** How many leading rows are searched for the heading row. */
const HEADING_SEARCH_ROWS = 30;

const dataLike = (cell: string) => EMAIL.test(cell) || LINKEDIN.test(cell) || looksLikePhone(cell);

/**
 * Which of the non-blank rows holds the column headings. Title rows above it are skipped:
 * the heading row is the one with the most recognised headings (the earliest on a tie).
 * Returns null when no row looks like headings and the first row is data, so no row is lost.
 */
export function findHeadingRow(filled: ImportRow[]): number | null {
  let best = -1;
  let bestScore = 0;
  filled.slice(0, HEADING_SEARCH_ROWS).forEach((row, index) => {
    let score = 0;
    for (const cell of row.cells) {
      if (cell === '') continue;
      if (dataLike(cell)) score -= 2;
      else if (classifyHeading(cell)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  });
  if (best >= 0) return best;
  const first = filled[0];
  return first && first.cells.some((c) => c !== '' && dataLike(c)) ? null : 0;
}

/* ------------------------------------------------------------------ layout */

type Source = ImportFieldChoice['source'];

interface Claim {
  column: number;
  field: ImportFieldKey;
  source: Source;
  /** Phone columns only: 0 is the first number, 1 the second, 2 a later one. */
  rank: number;
  /** The heading is one of the listed names for the field, not only a heading that contains its words. */
  exact?: boolean;
  reason: string;
}

const RANK: Record<Source, number> = { both: 3, heading: 2, values: 1 };
const percent = (share: number) => `${Math.round(share * 100)}%`;
const quote = (text: string) => `"${text}"`;

/** The number of cells with something in them, for each of `width` columns. */
export function countFilled(width: number, rows: ImportRow[]): number[] {
  const counts = Array.from({ length: width }, () => 0);
  for (const row of rows) {
    for (let i = 0; i < width; i++) if ((row.cells[i] ?? '') !== '') counts[i]!++;
  }
  return counts;
}

/**
 * Decides the mapping for a sheet from its headings and cells. `headers[i]` is the
 * heading of column i; `rows` are the data rows below it.
 */
export function detectLayout(headers: string[], rows: ImportRow[]): SheetLayout {
  const warnings: string[] = [];
  const claims: Claim[] = [];
  const profiles = headers.map((_, i) => profileColumn(rows, i));
  const handled = new Set<number>();
  const hasHeading = (i: number) => !/^Column [A-Z]+$/.test(headers[i]!);

  /* 1. Headings, checked against the cells. */
  headers.forEach((header, i) => {
    const profile = profiles[i]!;
    const heading = hasHeading(i) ? classifyHeading(header) : null;
    if (!heading) return;
    handled.add(i);
    if (heading.kind === 'ignored') return;
    const { field } = heading;

    if (!ACCEPTS[field].includes(profile.kind)) {
      const other = KIND_FIELD[profile.kind];
      if (other && profile.filled > 0) {
        warnings.push(
          `Column ${quote(header)} is headed like ${LABELS[field]} but its values look like ${KIND_TEXT[profile.kind]}, so it is used as ${LABELS[other]}.`,
        );
        claims.push({
          column: i,
          field: other,
          source: 'values',
          rank: 0,
          reason: `Heading ${quote(header)} suggests ${LABELS[field]}, but ${percent(profile.share)} of its values look like ${KIND_TEXT[profile.kind]}.`,
        });
      } else {
        warnings.push(
          `Column ${quote(header)} is headed like ${LABELS[field]} but its values look like ${KIND_TEXT[profile.kind]}, so it is not imported.`,
        );
      }
      return;
    }

    const confirmed = CONFIRMS[field] === profile.kind;
    claims.push({
      column: i,
      field,
      source: confirmed ? 'both' : 'heading',
      rank: heading.rank,
      exact: heading.exact,
      reason: confirmed
        ? `Heading ${quote(header)} and its values (${percent(profile.share)} look like ${KIND_TEXT[profile.kind]}).`
        : `Heading ${quote(header)}.`,
    });
  });

  /* 2. Columns the headings did not explain: identify them by their cells. */
  const claimed = (field: ImportFieldKey) => claims.some((c) => c.field === field);
  const describeUnknown = (i: number) => (hasHeading(i) ? `Heading ${quote(headers[i]!)} is not recognised` : 'No heading');
  headers.forEach((_, i) => {
    if (handled.has(i)) return;
    const { kind, share } = profiles[i]!;
    const field = KIND_FIELD[kind];
    if (!field) return;
    handled.add(i);
    claims.push({
      column: i,
      field,
      source: 'values',
      rank: 0,
      reason: `${describeUnknown(i)}, but ${percent(share)} of its values look like ${KIND_TEXT[kind]}.`,
    });
  });
  if (!claimed('notes')) {
    const column = headers.findIndex((_, i) => !handled.has(i) && profiles[i]!.kind === 'long');
    if (column >= 0) {
      handled.add(column);
      claims.push({
        column,
        field: 'notes',
        source: 'values',
        rank: 0,
        reason: `${describeUnknown(column)}, but ${percent(profiles[column]!.share)} of its values look like long free text.`,
      });
    }
  }
  if (!['firstName', 'lastName', 'contactName'].some((f) => claimed(f as ImportFieldKey))) {
    const column = headers.findIndex((_, i) => !handled.has(i) && profiles[i]!.kind === 'fullname');
    if (column >= 0) {
      handled.add(column);
      warnings.push(`No heading says which column holds the name. ${quote(headers[column]!)} holds full names, so it is used as the contact name. Check it.`);
      claims.push({
        column,
        field: 'contactName',
        source: 'values',
        rank: 0,
        reason: `${describeUnknown(column)}, but ${percent(profiles[column]!.share)} of its values look like full names.`,
      });
    }
  }

  /* 3. One column per field; the best claim wins and the others are reported. */
  const phoneClaims = claims.filter((c) => c.field === 'mobileNumber' || c.field === 'alternativeMobile');
  const chosen: Claim[] = [];
  let notesColumns: number[] = [];
  // "Company Notes" describes the company, not the call, so it is never joined into the lead's notes.
  const aboutCompany = (column: number) => /\b(company|organi[sz]ation|firm|business)\b/.test(normalizeName(headers[column]!) ?? '');
  for (const field of IMPORT_FIELDS.map((f) => f.key)) {
    if (field === 'mobileNumber' || field === 'alternativeMobile') continue;
    const candidates = claims
      .filter((c) => c.field === field)
      .sort((a, b) => RANK[b.source] - RANK[a.source] || Number(b.exact ?? false) - Number(a.exact ?? false) || a.column - b.column);
    const [first, ...others] = candidates;
    if (!first) continue;
    let winner = first;
    let losers = others;
    if (field === 'notes') {
      // Several notes-like columns are all kept: their text is joined, in column order.
      const joined = others.filter((c) => profiles[c.column]!.filled > 0 && !aboutCompany(c.column));
      notesColumns = [first, ...joined].map((c) => c.column).sort((a, b) => a - b);
      losers = others.filter((c) => !joined.includes(c));
      if (joined.length > 0) {
        const names = notesColumns.map((c) => quote(headers[c]!)).join(', ');
        warnings.push(`${names} are all joined into ${LABELS.notes}, in column order, one per line. Empty cells and exact repeats are skipped.`);
        winner = { ...first, reason: `${first.reason} Joined with the other notes columns: ${names}.` };
      }
    }
    chosen.push(winner);
    for (const loser of losers) {
      if (profiles[loser.column]!.filled === 0) continue;
      warnings.push(`Column ${quote(headers[loser.column]!)} also looks like ${LABELS[field]}. Only ${quote(headers[winner.column]!)} is used.`);
    }
  }

  /* 4. Phone columns: the first is the mobile number, the second the alternative number. */
  const ordered = [...phoneClaims].sort((a, b) => a.rank - b.rank || a.column - b.column);
  const [first, second, ...extra] = ordered;
  if (first) {
    chosen.push({
      ...first,
      field: 'mobileNumber',
      reason: second ? `${first.reason} First phone column: the mobile number.` : first.reason,
    });
    if (first.rank > 0) {
      warnings.push(`${quote(headers[first.column]!)} is the only phone column, so it is used as the mobile number.`);
    }
  }
  if (second) {
    chosen.push({ ...second, field: 'alternativeMobile', reason: `${second.reason} Second phone column: the alternative number.` });
  }
  for (const c of extra) {
    warnings.push(
      `Column ${quote(headers[c.column]!)} is a third phone column. Only two numbers are stored (mobile and alternative), so it is not imported.`,
    );
  }

  const mapping: ColumnMapping = {};
  const choices: ImportFieldChoice[] = [];
  for (const { key } of IMPORT_FIELDS) {
    const c = chosen.find((x) => x.field === key);
    if (!c) continue;
    mapping[key] = c.column;
    choices.push({ key, column: c.column, source: c.source, reason: c.reason });
  }
  return { mapping, choices, warnings, notesColumns };
}
