export const MAX_CALCULATOR_HISTORY = 10;

export type CalculatorMode = 'sgpa' | 'cgpa';

export type SqlBindValue = string | number | null | boolean | Uint8Array;

export interface CalculatorSqlStore {
  exec(sql: string): Promise<void>;
  run(sql: string, args?: SqlBindValue[]): Promise<unknown>;
  all<T = Record<string, unknown>>(sql: string, args?: SqlBindValue[]): Promise<T[]>;
}

export interface CalculatorHistoryEntry {
  id: string;
  mode: CalculatorMode;
  value: number;
  formattedValue: string;
  totalCredits: number;
  totalPoints: number;
  itemCount: number;
  summary: string;
  createdAt: number;
}

export interface NewCalculatorHistoryEntry {
  mode: CalculatorMode;
  value: number;
  totalCredits: number;
  totalPoints: number;
  itemCount: number;
  summary: string;
  createdAt?: number;
}

interface StoredCalculatorRow {
  id: string;
  mode: string;
  value: number;
  total_credits: number;
  total_points: number;
  item_count: number;
  summary: string;
  created_at: number;
}

function isValidMode(value: string): value is CalculatorMode {
  return value === 'sgpa' || value === 'cgpa';
}

function isValidEntry(input: NewCalculatorHistoryEntry): boolean {
  if (!isValidMode(input.mode)) return false;
  if (typeof input.value !== 'number' || !Number.isFinite(input.value) || input.value < 0 || input.value > 10) {
    return false;
  }
  if (typeof input.totalCredits !== 'number' || !Number.isFinite(input.totalCredits) || input.totalCredits <= 0) {
    return false;
  }
  if (typeof input.totalPoints !== 'number' || !Number.isFinite(input.totalPoints) || input.totalPoints < 0) {
    return false;
  }
  if (!Number.isInteger(input.itemCount) || input.itemCount < 1) {
    return false;
  }
  if (typeof input.summary !== 'string' || !input.summary.trim()) {
    return false;
  }
  return true;
}

/**
 * Pure SQLite repository storing up to 10 SGPA/CGPA calculations locally on-device.
 * Never transmits or stores calculator data on any server.
 */
export class CalculatorHistoryStore {
  private db: CalculatorSqlStore;
  private ready?: Promise<void>;
  private sequence = 0;

  constructor(db: CalculatorSqlStore) {
    this.db = db;
  }

  async initialize(): Promise<void> {
    if (!this.ready) {
      this.ready = this.db
        .exec(
          'CREATE TABLE IF NOT EXISTS calculator_history (id TEXT PRIMARY KEY, mode TEXT NOT NULL, value REAL NOT NULL, total_credits REAL NOT NULL, total_points REAL NOT NULL, item_count INTEGER NOT NULL, summary TEXT NOT NULL, created_at INTEGER NOT NULL);'
        )
        .catch((err) => {
          this.ready = undefined;
          throw err;
        });
    }
    await this.ready;
  }

  async listEntries(): Promise<CalculatorHistoryEntry[]> {
    await this.initialize();
    const rows = await this.db.all<StoredCalculatorRow>(
      'SELECT id, mode, value, total_credits, total_points, item_count, summary, created_at FROM calculator_history ORDER BY created_at DESC, rowid DESC LIMIT ?',
      [MAX_CALCULATOR_HISTORY]
    );
    const result: CalculatorHistoryEntry[] = [];
    for (const row of rows) {
      if (
        !row ||
        typeof row.id !== 'string' ||
        !isValidMode(row.mode) ||
        typeof row.value !== 'number' ||
        !Number.isFinite(row.value) ||
        typeof row.total_credits !== 'number' ||
        !Number.isFinite(row.total_credits) ||
        typeof row.total_points !== 'number' ||
        !Number.isFinite(row.total_points) ||
        typeof row.item_count !== 'number' ||
        !Number.isFinite(row.item_count) ||
        typeof row.summary !== 'string' ||
        typeof row.created_at !== 'number' ||
        !Number.isFinite(row.created_at)
      ) {
        continue;
      }
      result.push({
        id: row.id,
        mode: row.mode,
        value: row.value,
        formattedValue: row.value.toFixed(2),
        totalCredits: row.total_credits,
        totalPoints: row.total_points,
        itemCount: row.item_count,
        summary: row.summary,
        createdAt: row.created_at
      });
    }
    return result;
  }

  async saveEntry(input: NewCalculatorHistoryEntry): Promise<CalculatorHistoryEntry[]> {
    if (!isValidEntry(input)) {
      return this.listEntries();
    }
    await this.initialize();
    const createdAt =
      typeof input.createdAt === 'number' && Number.isFinite(input.createdAt) ? input.createdAt : Date.now();
    this.sequence += 1;
    const id = `${createdAt}-${this.sequence}-${Math.random().toString(36).slice(2, 7)}`;

    await this.db.run(
      'INSERT INTO calculator_history(id, mode, value, total_credits, total_points, item_count, summary, created_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?)',
      [
        id,
        input.mode,
        input.value,
        input.totalCredits,
        input.totalPoints,
        input.itemCount,
        input.summary.trim(),
        createdAt
      ]
    );
    await this.db.run(
      'DELETE FROM calculator_history WHERE id NOT IN (SELECT id FROM calculator_history ORDER BY created_at DESC, rowid DESC LIMIT ?)',
      [MAX_CALCULATOR_HISTORY]
    );
    return this.listEntries();
  }

  async clearHistory(): Promise<void> {
    await this.initialize();
    await this.db.run('DELETE FROM calculator_history');
  }
}
