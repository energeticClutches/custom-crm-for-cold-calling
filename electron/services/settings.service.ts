import type { Db } from '../../database/db';
import { insertActivity } from '../../database/repositories/history.repository';
import { getSetting, setSetting } from '../../database/repositories/settings.repository';
import { LIST_KEYS, LOCKED_VALUES, type ListKey } from '../../shared/constants/settings';
import type { ListRenameInput, ListValueInput } from '../../shared/schemas/settings';
import type { SettingsLists } from '../../shared/types/settings';
import { AppError } from '../ipc/errors';

/**
 * Editing the value lists. Removing a value only takes it out of the choices: records that
 * carry it keep it. Renaming a lead status or source also renames it on the leads. Saved
 * calls can never change, and follow-ups keep the type they were made with.
 */

const USED_IN: Record<ListKey, string> = {
  lead_statuses: 'SELECT COUNT(*) AS n FROM leads WHERE lead_status = ?',
  lead_sources: 'SELECT COUNT(*) AS n FROM leads WHERE lead_source = ?',
  call_outcomes: 'SELECT COUNT(*) AS n FROM call_logs WHERE call_outcome = ?',
  followup_categories: 'SELECT COUNT(*) AS n FROM followups WHERE followup_type = ?',
};

const MAX_VALUES = 50;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const isLocked = (list: ListKey, value: string) => LOCKED_VALUES[list].some((v) => same(v, value));

export function getLists(db: Db): SettingsLists {
  return Object.fromEntries(
    LIST_KEYS.map((list) => {
      const used = db.prepare(USED_IN[list]);
      return [
        list,
        getSetting(db, list).map((value) => ({
          value,
          locked: isLocked(list, value),
          used: (used.get(value) as { n: number }).n,
        })),
      ];
    }),
  ) as SettingsLists;
}

function requireEditable(db: Db, list: ListKey, value: string): string[] {
  const values: string[] = getSetting(db, list);
  if (!values.includes(value)) throw new AppError('NOT_FOUND', `"${value}" is no longer in the list.`);
  if (isLocked(list, value)) {
    throw new AppError('CONFLICT', `"${value}" is used by the dashboard and reports, so it cannot be renamed or removed.`);
  }
  return values;
}

export function addListValue(db: Db, { list, value }: ListValueInput): null {
  const values: string[] = getSetting(db, list);
  if (values.some((v) => same(v, value))) throw new AppError('CONFLICT', `"${value}" is already in the list.`);
  if (values.length >= MAX_VALUES) throw new AppError('VALIDATION', `A list can hold ${MAX_VALUES} values.`);
  setSetting(db, list, [...values, value]);
  return null;
}

export function renameListValue(db: Db, { list, from, to }: ListRenameInput): null {
  db.transaction(() => {
    const values = requireEditable(db, list, from);
    if (from === to) return;
    if (values.some((v) => v !== from && same(v, to))) throw new AppError('CONFLICT', `"${to}" is already in the list.`);
    // A name the reports count must not be handed to records that were something else.
    if (isLocked(list, to)) throw new AppError('CONFLICT', `"${to}" is a built-in name. Choose another.`);
    // Leads keep a removed value. Taking its name would merge two groups that cannot be separated again.
    if ((list === 'lead_statuses' || list === 'lead_sources') && !same(from, to)) {
      const used = (query: string, value: string) => (db.prepare(query).get(value) as { n: number }).n;
      if (used(USED_IN[list], from) > 0 && used(`${USED_IN[list]} COLLATE NOCASE`, to) > 0) {
        throw new AppError(
          'CONFLICT',
          `Some leads still have "${to}", so renaming "${from}" to it would merge the two groups. Choose another name.`,
        );
      }
    }
    setSetting(
      db,
      list,
      values.map((v) => (v === from ? to : v)),
    );

    const now = new Date().toISOString();
    if (list === 'lead_statuses') {
      const leads = db.prepare('SELECT id FROM leads WHERE lead_status = ?').all(from) as { id: number }[];
      db.prepare('UPDATE leads SET lead_status = ?, updated_at = ? WHERE lead_status = ?').run(to, now, from);
      for (const { id } of leads) {
        insertActivity(db, { leadId: id, type: 'Status Change', title: `Status renamed to ${to}`, description: `Was: ${from}` });
      }
    } else if (list === 'lead_sources') {
      db.prepare('UPDATE leads SET lead_source = ?, updated_at = ? WHERE lead_source = ?').run(to, now, from);
    }
  })();
  return null;
}

export function removeListValue(db: Db, { list, value }: ListValueInput): null {
  const values = requireEditable(db, list, value);
  if (values.length === 1) throw new AppError('CONFLICT', 'A list needs at least one value.');
  setSetting(
    db,
    list,
    values.filter((v) => v !== value),
  );
  return null;
}
