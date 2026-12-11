import type { Db } from './db';

/**
 * One database handle that stays valid when the connection behind it is replaced, which
 * restoring a backup does. Everything is given `db`; only the restore calls `replace`.
 */
export interface DatabaseSlot {
  readonly db: Db;
  readonly current: Db;
  replace(next: Db): void;
}

export function createDatabaseSlot(initial: Db): DatabaseSlot {
  let current = initial;
  const db = new Proxy({} as Db, {
    get(_target, property) {
      const value: unknown = Reflect.get(current, property, current);
      return typeof value === 'function' ? value.bind(current) : value;
    },
  });
  return {
    db,
    get current() {
      return current;
    },
    replace(next: Db) {
      current = next;
    },
  };
}
