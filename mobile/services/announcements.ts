import * as SQLite from 'expo-sqlite';
import { apiEndpoint } from './api';
import { fetchWithTimeout } from './fetch-with-timeout';
import { parseAnnouncementFeed } from './announcements-model';
import type { AnnouncementFeed } from './announcements-model';

let dbPromise: Promise<SQLite.SQLiteDatabase> | undefined;

async function cacheDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('aktu-public-announcements.db');
      await db.execAsync(
        'CREATE TABLE IF NOT EXISTS feed (id INTEGER PRIMARY KEY, value TEXT NOT NULL);' +
        'CREATE TABLE IF NOT EXISTS notification_state (id INTEGER PRIMARY KEY, value TEXT NOT NULL);'
      );
      return db;
    })().catch((err) => {
      dbPromise = undefined;
      throw err;
    });
  }
  return dbPromise;
}

export async function loadCachedAnnouncements(): Promise<AnnouncementFeed | null> {
  try {
    const db = await cacheDb();
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM feed WHERE id = 1');
    return row ? { ...parseAnnouncementFeed(JSON.parse(row.value)), stale: true } : null;
  } catch { return null; }
}
export async function fetchAnnouncements(signal: AbortSignal): Promise<AnnouncementFeed> {
  const response = await fetchWithTimeout(apiEndpoint('/api/announcements'), { redirect: 'error' }, 20000, { signal });
  if (!response.ok) throw new Error('Announcements unavailable');
  const feed = parseAnnouncementFeed(await response.json());
  if (!feed.lastUpdated) throw new Error('Announcements not synced yet');
  try {
    const db = await cacheDb();
    await db.runAsync('INSERT OR REPLACE INTO feed (id,value) VALUES (1,?)', [JSON.stringify(feed)]);
  } catch { /* A cache write must not prevent displaying fresh notices. */ }
  return feed;
}

export async function loadSeenAnnouncements(): Promise<string[] | null> {
  try {
    const db = await cacheDb();
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM notification_state WHERE id = 1');
    // A stored [] means the first feed contained just one unread circular.
    if (!row) return null;
    const ids: unknown = JSON.parse(row.value);
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string').slice(0, 200) : null;
  } catch { return null; }
}
export async function saveSeenAnnouncements(ids: string[]): Promise<void> {
  try {
    const db = await cacheDb();
    await db.runAsync('INSERT OR REPLACE INTO notification_state (id,value) VALUES (1,?)', [JSON.stringify(ids.slice(0, 200))]);
  } catch { /* Non-fatal if notification state persistence fails. */ }
}
