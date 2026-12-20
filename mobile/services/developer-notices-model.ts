import { compareSemver } from './app-update.ts';

export type DeveloperNoticeTag = 'Update' | 'Notes' | 'Fix' | 'Alert';

export interface DeveloperNotice {
  id: string;
  title: string;
  body: string;
  tag: DeveloperNoticeTag;
  createdAt: string;
  url?: string;
}

export interface DeveloperNoticeFeed {
  items: DeveloperNotice[];
  lastUpdated: string | null;
  stale: boolean;
}

const VALID_TAGS = new Set<DeveloperNoticeTag>(['Update', 'Notes', 'Fix', 'Alert']);

export function isSafeDeveloperNoticeUrl(raw: unknown): boolean {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function parseDeveloperNoticeFeed(raw: unknown, installedVersion?: string): DeveloperNoticeFeed {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid developer notice feed');
  }
  const feed = raw as Record<string, unknown>;
  if (!Array.isArray(feed.items) || feed.items.length > 50) {
    throw new Error('Invalid developer notice list');
  }
  const items = feed.items.map((item): DeveloperNotice => {
    if (!item || typeof item !== 'object') {
      throw new Error('Invalid developer notice item');
    }
    const row = item as Record<string, unknown>;
    if (
      typeof row.id !== 'string' ||
      !row.id.trim() ||
      typeof row.title !== 'string' ||
      !row.title.trim() ||
      row.title.length > 140 ||
      typeof row.body !== 'string' ||
      !row.body.trim() ||
      row.body.length > 2000 ||
      typeof row.createdAt !== 'string' ||
      !Number.isFinite(Date.parse(row.createdAt))
    ) {
      throw new Error('Invalid developer notice item');
    }
    const tag: DeveloperNoticeTag =
      typeof row.tag === 'string' && VALID_TAGS.has(row.tag as DeveloperNoticeTag)
        ? (row.tag as DeveloperNoticeTag)
        : 'Update';
    const url = typeof row.url === 'string' && isSafeDeveloperNoticeUrl(row.url) ? row.url.trim() : undefined;
    return {
      id: row.id.trim(),
      title: row.title.trim(),
      body: row.body.trim(),
      tag,
      createdAt: row.createdAt,
      ...(url ? { url } : {})
    };
  });

  const lastUpdated =
    typeof feed.lastUpdated === 'string' && Number.isFinite(Date.parse(feed.lastUpdated))
      ? feed.lastUpdated
      : null;

  return {
    items: items.filter(item => {
      if (!installedVersion || item.tag !== 'Update') return true;
      const version = item.url?.match(/^https:\/\/github\.com\/itisansh\/aktu-notes\/releases\/(?:download|tag)\/v?(\d+\.\d+\.\d+)(?:\/|$)/i)?.[1]
        ?? item.title.match(/^AKTU Notes v(\d+\.\d+\.\d+) is now available\b/i)?.[1];
      return !version || compareSemver(installedVersion, version) < 0;
    }),
    lastUpdated,
    stale: feed.stale === true
  };
}

/**
 * Returns IDs of notices that are neither previously known nor already marked seen.
 */
export function detectNewUnseenNoticeIds(
  items: readonly DeveloperNotice[],
  knownIds: readonly string[],
  seenIds: readonly string[]
): string[] {
  const known = new Set(knownIds);
  const seen = new Set(seenIds);
  return items.filter((item) => !known.has(item.id) && !seen.has(item.id)).map((item) => item.id);
}
