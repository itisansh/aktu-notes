import { randomUUID } from 'node:crypto';
import { verifyBearerToken } from '../utils/bearerAuth.js';

export const MAX_DEVELOPER_NOTICES = 50;
export const MAX_DEVELOPER_NOTICE_ACTIONS = 4;
export const DEVELOPER_NOTICE_TAGS = ['Update', 'Notes', 'Fix', 'Alert'];

const RELEASE_APK_VERSION_RE = /^https:\/\/github\.com\/itisansh\/aktu-notes\/releases\/download\/v?(\d+\.\d+\.\d+)\//i;

function isOldReleaseApk(url, latestVersion) {
  if (typeof url !== 'string') return false;
  const version = url.match(RELEASE_APK_VERSION_RE)?.[1];
  return Boolean(version && version !== latestVersion);
}

// Keep stored notices as the single source of truth; strip only stale release APK links.
export function releaseFeed(feed, latestVersion) {
  if (!latestVersion) return feed;
  const items = feed.items
    .map(item => {
      let next = item;
      // Keep historical release text, but don't offer an old APK to legacy clients.
      if (isOldReleaseApk(next.url, latestVersion)) {
        const { url, ...history } = next;
        next = history;
      }
      if (Array.isArray(next.actions)) {
        const filteredActions = next.actions.filter(action => !isOldReleaseApk(action?.url, latestVersion));
        if (filteredActions.length !== next.actions.length) {
          if (filteredActions.length > 0) {
            next = { ...next, actions: filteredActions };
          } else {
            const { actions, ...withoutActions } = next;
            next = withoutActions;
          }
        }
      }
      return next;
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, MAX_DEVELOPER_NOTICES);
  return {
    ...feed,
    items,
    lastUpdated: feed.lastUpdated || null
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

function normalizeDeveloperNoticeActions(raw) {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    throw new Error('Notice actions must be an array.');
  }
  if (raw.length === 0) return undefined;
  if (raw.length > MAX_DEVELOPER_NOTICE_ACTIONS) {
    throw new Error(`Notice actions cannot exceed ${MAX_DEVELOPER_NOTICE_ACTIONS} items.`);
  }
  return raw.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error('Each notice action must be an object with label and url.');
    }
    const label = typeof entry.label === 'string' ? entry.label.replace(/\s+/g, ' ').trim() : '';
    if (!label || label.length > 48) {
      throw new Error('Notice action label must be 1–48 characters.');
    }
    const url = validHttpsUrl(entry.url);
    if (!url) {
      throw new Error('Notice action URL must be a valid HTTPS URL.');
    }
    return { label, url };
  });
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
  const actions = normalizeDeveloperNoticeActions(input.actions);
  return {
    title,
    body,
    tag,
    ...(url ? { url } : {}),
    ...(actions ? { actions } : {})
  };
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
    try {
      await collection().updateOne(
        { _id: 'feed' },
        {
          $setOnInsert: {
            items: [DEFAULT_WELCOME_NOTICE],
            lastUpdated: DEFAULT_WELCOME_NOTICE.createdAt
          }
        },
        { upsert: true }
      );
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
    await collection().updateOne(
      { _id: 'feed' },
      {
        $push: {
          items: {
            $each: [item],
            $position: 0,
            $slice: MAX_DEVELOPER_NOTICES
          }
        },
        $set: { lastUpdated: createdAt }
      }
    );
    return item;
  }

  async function remove(id) {
    if (typeof id !== 'string' || !id.trim()) return false;
    const res = await collection().updateOne(
      { _id: 'feed', 'items.id': id },
      {
        $pull: { items: { id } },
        $set: { lastUpdated: now().toISOString() }
      }
    );
    return Number(res?.modifiedCount) > 0;
  }

  return { read, publish, remove };
}
