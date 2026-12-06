import * as SQLite from 'expo-sqlite';
import type { AcademicYear, ThemeMode } from './theme';

export interface UserPreferences {
  displayName: string;
  rollNumber: string;
  year: AcademicYear | '';
  theme: ThemeMode;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  displayName: '',
  rollNumber: '',
  year: '3',
  theme: 'light'
};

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
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const year = map.get('year');
    const theme = map.get('theme');
    return {
      displayName: map.get('displayName') ?? '',
      rollNumber: map.get('rollNumber') ?? '',
      year: year === '' || year === '1' || year === '2' || year === '3' || year === '4' ? year : '3',
      theme: theme === 'dark' ? 'dark' : 'light'
    };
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
    await db.runAsync(
      'INSERT INTO prefs(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
      [key, String(value)]
    );
  } catch {
    // Non-fatal: UI keeps the in-memory preference even if SQLite write fails.
  }
}
