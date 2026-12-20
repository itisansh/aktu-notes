import * as SQLite from 'expo-sqlite';
import { apiEndpoint } from './api';
import { fetchWithTimeout } from './fetch-with-timeout';
import { parseDeveloperNoticeFeed } from './developer-notices-model';
import type { DeveloperNoticeFeed } from './developer-notices-model';

import Constants from 'expo-constants';
import { getAppVersion } from './app-constants';

const installedVersion = getAppVersion(Constants.expoConfig?.version);

let dbPromise: Promise<SQLite.SQLiteDatabase> | undefined;

async function noticeDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('aktu-developer-notices.db');
      await db.execAsync(
        'CREATE TABLE IF NOT EXISTS feed (id INTEGER PRIMARY KEY, value TEXT NOT NULL);' +
          'CREATE TABLE IF NOT EXISTS seen_state (id INTEGER PRIMARY KEY, value TEXT NOT NULL);' +
          'CREATE TABLE IF NOT EXISTS known_state (id INTEGER PRIMARY KEY, value TEXT NOT NULL);'
      );
      return db;
    })().catch((err) => {
      dbPromise = undefined;
      throw err;
    });
  }
  return dbPromise;
}

export async function loadCachedDeveloperNotices(): Promise<DeveloperNoticeFeed | null> {
  try {
    const db = await noticeDb();
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM feed WHERE id = 1');
    return row ? { ...parseDeveloperNoticeFeed(JSON.parse(row.value), installedVersion), stale: true } : null;
  } catch {
    return null;
  }
}

export async function fetchDeveloperNotices(signal: AbortSignal): Promise<DeveloperNoticeFeed> {
  const response = await fetchWithTimeout(
    apiEndpoint('/api/developer-notices'),
    { redirect: 'error' },
    15000,
    { signal }
  );
  if (!response.ok) throw new Error('Developer notices unavailable');
  const feed = parseDeveloperNoticeFeed(await response.json(), installedVersion);
  try {
    const db = await noticeDb();
    await db.runAsync('INSERT OR REPLACE INTO feed (id, value) VALUES (1, ?)', [JSON.stringify(feed)]);
  } catch {
    // Non-fatal if cache write fails.
  }
  return { ...feed, stale: false };
}

async function readIdList(table: 'seen_state' | 'known_state'): Promise<string[]> {
  try {
    const db = await noticeDb();
    const row = await db.getFirstAsync<{ value: string }>(`SELECT value FROM ${table} WHERE id = 1`);
    const parsed: unknown = row ? JSON.parse(row.value) : [];
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string').slice(0, 100)
      : [];
  } catch {
    return [];
  }
}

async function writeIdList(table: 'seen_state' | 'known_state', ids: string[]): Promise<void> {
  try {
    const db = await noticeDb();
    await db.runAsync(`INSERT OR REPLACE INTO ${table} (id, value) VALUES (1, ?)`, [
      JSON.stringify(ids.slice(0, 100))
    ]);
  } catch {
    // Non-fatal if state persistence fails.
  }
}

export const loadSeenDeveloperNotices = () => readIdList('seen_state');
export const saveSeenDeveloperNotices = (ids: string[]) => writeIdList('seen_state', ids);
export const loadKnownDeveloperNoticeIds = () => readIdList('known_state');
export const saveKnownDeveloperNoticeIds = (ids: string[]) => writeIdList('known_state', ids);
