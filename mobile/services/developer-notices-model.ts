import { compareSemver, validApkDownloadUrl } from './app-update.ts';
import type { AppUpdateState } from './app-update.ts';

export type DeveloperNoticeTag = 'Update' | 'Notes' | 'Fix' | 'Alert';

export interface DeveloperNoticeAction {
  label: string;
  url: string;
}

export interface DeveloperNotice {
  id: string;
  title: string;
  body: string;
  tag: DeveloperNoticeTag;
  createdAt: string;
  url?: string;
  actions?: DeveloperNoticeAction[];
}

export interface DeveloperNoticeFeed {
  items: DeveloperNotice[];
  lastUpdated: string | null;
  stale: boolean;
}

const VALID_TAGS = new Set<DeveloperNoticeTag>(['Update', 'Notes', 'Fix', 'Alert']);
const MAX_NOTICE_ACTIONS = 4;
const MAX_ACTION_LABEL_LENGTH = 48;
const APK_URL_RE = /\.apk(?:[?#]|$)/i;
const GITHUB_RELEASES_RE = /^https:\/\/github\.com\/itisansh\/aktu-notes\/releases\//i;

export function isOfficialGithubApkUrl(raw: unknown): boolean {
  if (typeof raw !== 'string' || !APK_URL_RE.test(raw.trim())) return false;
  const safeUrl = validApkDownloadUrl(raw);
  return Boolean(safeUrl && GITHUB_RELEASES_RE.test(safeUrl));
}

function sanitizeDeveloperNoticeAction(raw: unknown): DeveloperNoticeAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.label !== 'string' || typeof rec.url !== 'string') return null;
  const label = rec.label.trim();
  if (!label || label.length > MAX_ACTION_LABEL_LENGTH) return null;
  if (!isSafeDeveloperNoticeUrl(rec.url)) return null;
  const url = rec.url.trim();
  if (APK_URL_RE.test(url)) {
    const safeApk = validApkDownloadUrl(url);
    if (!safeApk || !GITHUB_RELEASES_RE.test(safeApk)) return null;
    return { label, url: safeApk };
  }
  return { label, url };
}

function parseDeveloperNoticeActions(raw: unknown): DeveloperNoticeAction[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const actions: DeveloperNoticeAction[] = [];
  for (const entry of raw.slice(0, MAX_NOTICE_ACTIONS)) {
    const action = sanitizeDeveloperNoticeAction(entry);
    if (action) actions.push(action);
  }
  return actions.length > 0 ? actions : undefined;
}

export function isSafeDeveloperNoticeUrl(raw: unknown): boolean {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function isPastRelease(item: DeveloperNotice, installed: string): boolean {
  if (item.tag !== 'Update') return false;
  const version = item.title.match(/^AKTU Notes v(\d+\.\d+\.\d+)\b/i)?.[1];
  return Boolean(version && compareSemver(installed, version) >= 0);
}

// The update action belongs to the live version check, never to a cached announcement.
export function githubUpdateUrl(installed: string, update?: AppUpdateState | null): string | null {
  if (!update || update.status === 'up-to-date' || compareSemver(installed, update.latestVersion) >= 0) return null;
  const url = validApkDownloadUrl(update.apkUrl);
  const version = url?.match(/^https:\/\/github\.com\/itisansh\/aktu-notes\/releases\/download\/v?(\d+\.\d+\.\d+)\/[^/?#]+\.apk(?:[?#].*)?$/i)?.[1];
  return version === update.latestVersion ? url : null;
}

export function parseDeveloperNoticeFeed(raw: unknown): DeveloperNoticeFeed {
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
    const actions = parseDeveloperNoticeActions(row.actions);
    return {
      id: row.id.trim(),
      title: row.title.trim(),
      body: row.body.trim(),
      tag,
      createdAt: row.createdAt,
      ...(url && !APK_URL_RE.test(url) ? { url } : {}),
      ...(actions ? { actions } : {})
    };
  });

  const lastUpdated =
    typeof feed.lastUpdated === 'string' && Number.isFinite(Date.parse(feed.lastUpdated))
      ? feed.lastUpdated
      : null;

  return {
    items: items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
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
