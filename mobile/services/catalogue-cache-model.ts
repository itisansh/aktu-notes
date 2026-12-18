export const MAX_CATALOGUE_SWR_ENTRIES = 48;
export const CATALOGUE_SWR_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const MAX_CACHE_KEY_LENGTH = 180;

export type CatalogueSwrBindValue = string | number | null;

export interface CatalogueSwrSqlStore {
  exec(sql: string): Promise<void>;
  run(sql: string, args?: CatalogueSwrBindValue[]): Promise<unknown>;
  first<T = Record<string, unknown>>(sql: string, args?: CatalogueSwrBindValue[]): Promise<T | null>;
}

type StoredRow = {
  payload: string;
  updated_at: number;
};

function normalizeKey(cacheKey: string): string {
  return String(cacheKey).trim().slice(0, MAX_CACHE_KEY_LENGTH);
}

export class CatalogueSwrStore {
  private readonly db: CatalogueSwrSqlStore;
  private readonly maxEntries: number;
  private readonly maxAgeMs: number;
  private ready: Promise<void> | undefined;

  constructor(
    db: CatalogueSwrSqlStore,
    options: { maxEntries?: number; maxAgeMs?: number } = {},
  ) {
    this.db = db;
    this.maxEntries = options.maxEntries ?? MAX_CATALOGUE_SWR_ENTRIES;
    this.maxAgeMs = options.maxAgeMs ?? CATALOGUE_SWR_MAX_AGE_MS;
  }

  initialize(): Promise<void> {
    if (!this.ready) {
      this.ready = this.db
        .exec(
          'CREATE TABLE IF NOT EXISTS catalogue_swr (cache_key TEXT PRIMARY KEY, payload TEXT NOT NULL, updated_at INTEGER NOT NULL);',
        )
        .catch(error => {
          this.ready = undefined;
          throw error;
        });
    }
    return this.ready;
  }

  async read<T>(cacheKey: string, nowMs = Date.now()): Promise<T | null> {
    const key = normalizeKey(cacheKey);
    if (!key) return null;

    await this.initialize();
    const row = await this.db.first<StoredRow>(
      'SELECT payload, updated_at FROM catalogue_swr WHERE cache_key = ?',
      [key],
    );
    if (!row || typeof row.payload !== 'string' || typeof row.updated_at !== 'number') {
      return null;
    }

    if (nowMs - row.updated_at > this.maxAgeMs) {
      await this.db.run('DELETE FROM catalogue_swr WHERE cache_key = ?', [key]).catch(() => {});
      return null;
    }

    try {
      return JSON.parse(row.payload) as T;
    } catch {
      return null;
    }
  }

  async write(cacheKey: string, value: unknown, nowMs = Date.now()): Promise<void> {
    const key = normalizeKey(cacheKey);
    if (!key) return;

    const payload = JSON.stringify(value);
    if (payload === undefined) return;

    await this.initialize();
    await this.db.run(
      `INSERT INTO catalogue_swr (cache_key, payload, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(cache_key) DO UPDATE SET
         payload = excluded.payload,
         updated_at = excluded.updated_at`,
      [key, payload, nowMs],
    );
    await this.db.run(
      'DELETE FROM catalogue_swr WHERE cache_key NOT IN (SELECT cache_key FROM catalogue_swr ORDER BY updated_at DESC LIMIT ?)',
      [this.maxEntries],
    );
  }

  async clear(): Promise<void> {
    await this.initialize();
    await this.db.run('DELETE FROM catalogue_swr');
  }
}
