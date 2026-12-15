import { randomUUID, timingSafeEqual } from 'node:crypto';

export const MAX_DEVELOPER_NOTICES = 50;
export const DEVELOPER_NOTICE_TAGS = ['Update', 'Notes', 'Fix', 'Alert'];

export const DEFAULT_WELCOME_NOTICE = Object.freeze({
  id: 'aktu-3rd-year-notes-v3',
  title: 'AKTU 3rd Year notes are live',
  body: 'All AKTU 3rd Year notes are now available. Notes for 1st, 2nd & 4th years are coming soon.',
  tag: 'Notes',
  createdAt: '2026-12-11T00:00:00.000Z',
  url: 'https://aktunotes.itsansh.xyz'
});

function validHttpsUrl(raw) {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw !== 'string') throw new Error('Notice URL must be a string.');
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Notice URL must be a valid HTTPS URL.');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error('Notice URL must be a valid HTTPS URL.');
  }
  return parsed.toString();
}

export function normalizeDeveloperNoticeInput(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('Invalid developer notice payload.');
  }
  const title = typeof input.title === 'string' ? input.title.replace(/\s+/g, ' ').trim() : '';
  const body = typeof input.body === 'string' ? input.body.replace(/\s+/g, ' ').trim() : '';
  if (!title || title.length > 140) {
    throw new Error('Notice title must be 1–140 characters.');
  }
  if (!body || body.length > 2000) {
    throw new Error('Notice message must be 1–2000 characters.');
  }
  const tag = typeof input.tag === 'string' && DEVELOPER_NOTICE_TAGS.includes(input.tag) ? input.tag : 'Update';
  const url = validHttpsUrl(input.url);
  return { title, body, tag, ...(url ? { url } : {}) };
}

export function verifyDeveloperNoticeToken(authHeader, env = process.env) {
  const configured = (env.DEV_NOTICE_SECRET || env.ADMIN_SECRET || '').trim();
  if (!configured) return { ok: false, status: 503, error: 'Developer notifications secret is not configured.' };
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Missing developer authorization token.' };
  }
  const presented = authHeader.slice(7).trim();
  const a = Buffer.from(presented, 'utf8');
  const b = Buffer.from(configured, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: 'Invalid developer authorization token.' };
  }
  return { ok: true };
}

/**
 * MongoDB-backed developer notice feed so the app developer can publish,
 * list, and remove notices without rebuilding the mobile app.
 */
export function createDeveloperNoticeService(connection, { now = () => new Date() } = {}) {
  const collection = () => connection.db.collection('developerNotices');

  async function read() {
    const snapshot = await collection().findOne({ _id: 'feed' });
    if (!snapshot) {
      return {
        items: [DEFAULT_WELCOME_NOTICE],
        lastUpdated: DEFAULT_WELCOME_NOTICE.createdAt
      };
    }
    return {
      items: Array.isArray(snapshot.items) ? snapshot.items : [],
      lastUpdated: snapshot.lastUpdated || null
    };
  }

  async function publish(input) {
    const clean = normalizeDeveloperNoticeInput(input);
    const createdAt = now().toISOString();
    const item = {
      id: randomUUID(),
      ...clean,
      createdAt
    };
    const existing = await collection().findOne({ _id: 'feed' });
    const current = Array.isArray(existing?.items) ? existing.items : [DEFAULT_WELCOME_NOTICE];
    const items = [item, ...current].slice(0, MAX_DEVELOPER_NOTICES);
    await collection().updateOne(
      { _id: 'feed' },
      { $set: { items, lastUpdated: createdAt } },
      { upsert: true }
    );
    return item;
  }

  async function remove(id) {
    if (typeof id !== 'string' || !id.trim()) return false;
    const snapshot = await collection().findOne({ _id: 'feed' });
    if (!snapshot || !Array.isArray(snapshot.items)) return false;
    const filtered = snapshot.items.filter((item) => item.id !== id);
    if (filtered.length === snapshot.items.length) return false;
    await collection().updateOne(
      { _id: 'feed' },
      { $set: { items: filtered, lastUpdated: now().toISOString() } }
    );
    return true;
  }

  return { read, publish, remove };
}
