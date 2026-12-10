export interface Migration {
  /** Strictly increasing, never reused. */
  version: number;
  name: string;
  /** SQL run inside a transaction. */
  up: string;
}
