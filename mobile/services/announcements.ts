import * as SQLite from 'expo-sqlite';
import { apiEndpoint } from './api';
import { fetchWithTimeout } from './fetch-with-timeout';
import { parseAnnouncementFeed } from './announcements-model';
import type { AnnouncementFeed } from './announcements-model';
async function cacheDb() {
  const db = await SQLite.openDatabaseAsync('aktu-public-announcements.db', { useNewConnection: true });
  await db.execAsync('CREATE TABLE IF NOT EXISTS feed (id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
  return db;
}
export async function loadCachedAnnouncements(): Promise<AnnouncementFeed | null> {
  try {
    const db = await cacheDb();
    try {
      const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM feed WHERE id = 1');
      return row ? { ...parseAnnouncementFeed(JSON.parse(row.value)), stale: true } : null;
    } finally { await db.closeAsync(); }
  } catch { return null; }
}
export async function fetchAnnouncements(signal: AbortSignal): Promise<AnnouncementFeed> {
  const response = await fetchWithTimeout(apiEndpoint('/api/announcements'), { redirect: 'error' }, 20000, { signal });
  if (!response.ok) throw new Error('Announcements unavailable');
  const feed = parseAnnouncementFeed(await response.json());
  if (!feed.lastUpdated) throw new Error('Announcements not synced yet');
  try {
    const db = await cacheDb();
    try { await db.runAsync('INSERT OR REPLACE INTO feed (id,value) VALUES (1,?)', [JSON.stringify(feed)]); }
    finally { await db.closeAsync(); }
  } catch { /* A cache write must not prevent displaying fresh notices. */ }
  return feed;
}

export async function loadSeenAnnouncements(): Promise<string[]> {
  const db = await cacheDb();
  try {
    await db.execAsync('CREATE TABLE IF NOT EXISTS notification_state (id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM notification_state WHERE id = 1');
    const ids: unknown = row ? JSON.parse(row.value) : [];
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string').slice(0, 200) : [];
  } catch { return []; }
  finally { await db.closeAsync(); }
}
export async function saveSeenAnnouncements(ids: string[]): Promise<void> {
  const db = await cacheDb();
  try {
    await db.execAsync('CREATE TABLE IF NOT EXISTS notification_state (id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    await db.runAsync('INSERT OR REPLACE INTO notification_state (id,value) VALUES (1,?)', [JSON.stringify(ids.slice(0, 200))]);
  } finally { await db.closeAsync(); }
}
