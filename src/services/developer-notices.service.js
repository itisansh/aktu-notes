import { randomUUID } from 'node:crypto';
import { verifyBearerToken } from '../utils/bearerAuth.js';

export const MAX_DEVELOPER_NOTICES = 50;
export const DEVELOPER_NOTICE_TAGS = ['Update', 'Notes', 'Fix', 'Alert'];

const cseNotice = {
  id: 'aktu-cse-all-years-v103',
  title: 'Major update: CSE notes and PYQs for all four years',
  body: 'Explore notes and previous-year question papers for CSE from first through fourth year. The link below opens the VirusTotal report for the v1.0.3 APK.',
  url: 'https://www.virustotal.com/gui/file/80e80aefe768c180cf34ffb43557a024bc0e9a77ed72552b3d4f59f64d97e8b8?nocache=1',
  tag: 'Notes',
  createdAt: '2026-12-20T07:12:00.000Z'
};

// Present the release once per device without rewriting stored notices on deployment.
export function releaseFeed(feed, latestVersion) {
  if (!latestVersion) return feed;
  const items = [cseNotice, ...feed.items.filter(item => item.id !== cseNotice.id)]
    .map(item => {
      // Keep historical release text, but don't offer an old APK to legacy clients.
      const version = item.url?.match(/^https:\/\/github\.com\/itisansh\/aktu-notes\/releases\/download\/v?(\d+\.\d+\.\d+)\//i)?.[1];
      if (!version || version === latestVersion) return item;
      const { url, ...history } = item;
      return history;
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, MAX_DEVELOPER_NOTICES);
  return {
    ...feed,
    items,
    lastUpdated: Date.parse(feed.lastUpdated) > Date.parse(cseNotice.createdAt) ? feed.lastUpdated : cseNotice.createdAt
  };
}

export const DEFAULT_WELCOME_NOTICE = Object.freeze({
  id: 'aktu-3rd-year-notes-v3',
  title: 'AKTU B.Tech notes are live for all 4 years',
  body: 'Notes, handwritten PDFs, and PYQs are now available for 1st, 2nd, 3rd & 4th year AKTU B.Tech students.',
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
  const configured = String(env.DEV_NOTICE_SECRET || env.ADMIN_SECRET || '').trim();
  return verifyBearerToken(authHeader, configured, {
    unconfiguredError: 'Developer notifications secret is not configured.',
    missingError: 'Missing developer authorization token.',
    invalidError: 'Invalid developer authorization token.'
  });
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
