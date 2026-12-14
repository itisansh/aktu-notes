import * as SQLite from 'expo-sqlite';
import {
  BRANCH_OPTIONS,
  cycleAcademicYear,
  cycleYearSemester,
  DEFAULT_PREFERENCES,
  formatBranchLabel,
  FOURTH_YEAR_BRANCH_FILTERS,
  parsePreferencesMap,
  relevantMaterialQuery
} from './preferences-model';
import type { PreferredMaterialType, UserPreferences } from './preferences-model';
import { parseAvatarId } from './avatars';
import type { AvatarChoice } from './avatars';
import { accountId } from './types';

export {
  BRANCH_OPTIONS,
  cycleAcademicYear,
  cycleYearSemester,
  DEFAULT_PREFERENCES,
  formatBranchLabel,
  FOURTH_YEAR_BRANCH_FILTERS,
  parsePreferencesMap,
  relevantMaterialQuery
};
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

export async function loadAccountAvatar(owner: string): Promise<AvatarChoice | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM prefs WHERE key = ?', [`avatar:${accountId(owner)}`]);
  if (!row) return null;
  return row.value === 'account-photo' ? 'account-photo' : parseAvatarId(row.value);
}

export async function saveAccountAvatar(owner: string, avatar: AvatarChoice): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT INTO prefs(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
    [`avatar:${accountId(owner)}`, avatar]);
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

export async function loadOnboardingSeen(): Promise<boolean> {
  try {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM prefs WHERE key = ?', ['onboardingSeen']);
    return row?.value === '1';
  } catch {
    return false;
  }
}

export async function saveOnboardingSeen(seen: boolean): Promise<void> {
  try {
    const db = await getDb();
    await db.runAsync(
      'INSERT INTO prefs(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
      ['onboardingSeen', seen ? '1' : '0']
    );
  } catch {
    // Non-fatal: UI continues even if persistence fails.
  }
}

export async function loadElectives(): Promise<string[]> {
  try {
    const db = await getDb();
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM prefs WHERE key = ?', ['electives']);
    const parsed: unknown = row ? JSON.parse(row.value) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, 12) : [];
  } catch {
    return [];
  }
}

export async function saveElectives(codes: string[]): Promise<void> {
  try {
    const db = await getDb();
    const clean = Array.from(new Set(codes.map((c) => c.trim().toUpperCase()).filter(Boolean))).slice(0, 12);
    await db.runAsync(
      'INSERT INTO prefs(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
      ['electives', JSON.stringify(clean)]
    );
  } catch {
    // Non-fatal: UI keeps in-memory electives.
  }
}
