export const OFFICIAL_CIRCULARS_URL = 'https://aktu.ac.in/circulars.html';
export type AnnouncementCategory = 'Exams' | 'Results' | 'General';
export interface Announcement { id: string; title: string; department: string; publishedAt: string; url: string; category: AnnouncementCategory }
export interface AnnouncementFeed { items: Announcement[]; lastUpdated: string | null; stale: boolean }
export function isAnnouncementUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && url.hostname === 'fms.aktu.ac.in' && !url.port && !url.username && !url.password && !url.search && !url.hash && /^\/Resources\/Attachments\/Circular\/[a-z0-9_.-]+\.pdf$/i.test(url.pathname);
  } catch { return false; }
}
export function parseAnnouncementFeed(raw: unknown): AnnouncementFeed {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid announcement feed');
  const feed = raw as Record<string, unknown>;
  if (!Array.isArray(feed.items) || feed.items.length > 200) throw new Error('Invalid announcement list');
  const items = feed.items.map((item): Announcement => {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || typeof item.title !== 'string' || !item.title.trim() || item.title.length > 2000 || typeof item.department !== 'string' || typeof item.publishedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.publishedAt) || !Number.isFinite(Date.parse(item.publishedAt)) || typeof item.url !== 'string' || !isAnnouncementUrl(item.url) || !['Exams','Results','General'].includes(item.category)) throw new Error('Invalid announcement');
    return { id: item.id, title: item.title, department: item.department, publishedAt: item.publishedAt, url: item.url, category: item.category };
  });
  return { items, lastUpdated: typeof feed.lastUpdated === 'string' && Number.isFinite(Date.parse(feed.lastUpdated)) ? feed.lastUpdated : null, stale: feed.stale !== false };
}
