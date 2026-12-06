import * as SQLite from 'expo-sqlite';
import {
  BRANCH_OPTIONS,
  DEFAULT_PREFERENCES,
  parsePreferencesMap,
  relevantMaterialQuery
} from './preferences-model';
import type { PreferredMaterialType, UserPreferences } from './preferences-model';

export { BRANCH_OPTIONS, DEFAULT_PREFERENCES, parsePreferencesMap, relevantMaterialQuery };
export type { PreferredMaterialType, UserPreferences };

let dbPromise: Promise<SQLite.SQLiteDatabase> | undefined;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('aktu-notes-prefs.db');
      await db.execAsync('CREATE TABLE IF NOT EXISTS prefs (key TEXT PRIMARY KEY, value TEXT NOT NULL);');
      return db;
    })().catch((err) => {
      dbPromise = undefined;
      throw err;
    });
  }
  return dbPromise;
}

export async function loadPreferences(): Promise<UserPreferences> {
  try {
    const db = await getDb();
    const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM prefs');
    return parsePreferencesMap(new Map(rows.map((r) => [r.key, r.value])));
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export async function savePreference<K extends keyof UserPreferences>(
  key: K,
  value: UserPreferences[K]
): Promise<void> {
  try {
    const db = await getDb();
    const serialized = value === null || value === undefined ? '' : String(value);
    await db.runAsync(
      'INSERT INTO prefs(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
      [key, serialized]
    );
  } catch {
    // Non-fatal: UI keeps the in-memory preference even if SQLite write fails.
  }
}
