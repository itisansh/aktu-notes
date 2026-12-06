import { ROLL_NO_REGEX } from './result-calc.ts';

export const MAX_RECENT_ROLLS = 3;

export type SqlBindValue = string | number | null | boolean | Uint8Array;

export interface ResultSqlStore {
  exec(sql: string): Promise<void>;
  run(sql: string, args?: SqlBindValue[]): Promise<unknown>;
  all<T = Record<string, unknown>>(sql: string, args?: SqlBindValue[]): Promise<T[]>;
}

/**
 * Pure SQLite repository storing up to 3 recent 13-digit roll numbers locally on-device.
 * Never stores DOBs, captcha tokens, names, or marks.
 */
export class ResultHistoryStore {
  private db: ResultSqlStore;
  private ready?: Promise<void>;

  constructor(db: ResultSqlStore) {
    this.db = db;
  }

  async initialize(): Promise<void> {
    if (!this.ready) {
      this.ready = this.db
        .exec('CREATE TABLE IF NOT EXISTS recent_rolls (roll_no TEXT PRIMARY KEY, used_at INTEGER NOT NULL);')
        .catch((err) => {
          this.ready = undefined;
          throw err;
        });
    }
    await this.ready;
  }

  async listRecentRolls(): Promise<string[]> {
    await this.initialize();
    const rows = await this.db.all<{ roll_no: string }>(
      'SELECT roll_no FROM recent_rolls ORDER BY used_at DESC LIMIT ?',
      [MAX_RECENT_ROLLS]
    );
    return rows.map((row) => row.roll_no).filter((roll) => ROLL_NO_REGEX.test(roll));
  }

  async saveRecentRoll(rawRollNo: string, usedAt = Date.now()): Promise<string[]> {
    const rollNo = rawRollNo.trim();
    if (!ROLL_NO_REGEX.test(rollNo)) {
      return this.listRecentRolls();
    }
    await this.initialize();
    await this.db.run(
      'INSERT INTO recent_rolls(roll_no, used_at) VALUES(?, ?) ON CONFLICT(roll_no) DO UPDATE SET used_at=excluded.used_at',
      [rollNo, usedAt]
    );
    await this.db.run(
      'DELETE FROM recent_rolls WHERE roll_no NOT IN (SELECT roll_no FROM recent_rolls ORDER BY used_at DESC LIMIT ?)',
      [MAX_RECENT_ROLLS]
    );
    return this.listRecentRolls();
  }

  async clearRecentRolls(): Promise<void> {
    await this.initialize();
    await this.db.run('DELETE FROM recent_rolls');
  }
}
