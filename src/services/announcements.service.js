import { load } from 'cheerio';
import { createHash } from 'node:crypto';

export const CIRCULARS_PAGE = 'https://aktu.ac.in/circulars.html';
export const CIRCULARS_SOURCE = 'https://erp.aktu.ac.in/Webpages/Public/Circular/frmCircularForWebsite.aspx';
export const ANNOUNCEMENT_INTERVAL_MS = 30 * 60 * 1000;
const MAX_ITEMS = 200;
const MAX_BYTES = 16 * 1024 * 1024;
const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];

export function officialAttachment(raw) {
  try {
    const url = new URL(raw, CIRCULARS_SOURCE);
    if (!['http:', 'https:'].includes(url.protocol) || url.hostname !== 'fms.aktu.ac.in' || url.port || url.username || url.password || url.search || url.hash || !/^\/Resources\/Attachments\/Circular\/[a-z0-9_.-]+\.pdf$/i.test(url.pathname)) return null;
    url.protocol = 'https:';
    return url.href;
  } catch { return null; }
}

function parseDate(text) {
  const match = /^(\d{1,2})-([a-z]{3})-(\d{4})$/i.exec(text);
  if (!match) return null;
  const month = MONTHS.indexOf(match[2].toLowerCase());
  if (month < 0) return null;
  const date = new Date(Date.UTC(Number(match[3]), month, Number(match[1])));
  if (date.getUTCMonth() !== month || date.getUTCDate() !== Number(match[1])) return null;
  return date.toISOString().slice(0, 10);
}

export function parseAnnouncements(html) {
  const $ = load(html);
  const items = new Map();
  $('#tbList tbody tr').each((_, row) => {
    const title = $(row).find('[id*="lblTitle_"]').text().replace(/\s+/g, ' ').trim();
    const department = $(row).find('[id*="lblDepartment_"]').text().replace(/\s+/g, ' ').trim();
    const publishedAt = parseDate($(row).find('[id*="lblCreateTs_"]').text().trim());
    const url = officialAttachment($(row).find('a[id*="hlpkAttachment_"]').attr('href'));
    if (!title || title.length > 2000 || !publishedAt || !url) return;
    const category = /result|scrutiny|revaluation/i.test(title) ? 'Results'
      : /exam|admit|date.?sheet/i.test(title + ' ' + department) ? 'Exams' : 'General';
    const id = createHash('sha256').update(url).digest('hex');
    items.set(id, { id, title, department, publishedAt, url, category });
  });
  if (!items.size) throw new Error('AKTU circular table was empty or changed.');
  return [...items.values()].sort((a,b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, MAX_ITEMS);
}

function resolveAktuCircularUrl(raw, fallback) {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    const url = new URL(raw.trim());
    const host = url.hostname.toLowerCase();
    const isAktuHost = host === 'aktu.ac.in' || host.endsWith('.aktu.ac.in');
    if (url.protocol !== 'https:' || !isAktuHost || url.username || url.password || url.port) {
      return fallback;
    }
    return url.href;
  } catch {
    return fallback;
  }
}

async function fetchCirculars(fetchImpl, signal, sourceUrl = CIRCULARS_SOURCE) {
  const response = await fetchImpl(sourceUrl, {
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(45000)]) : AbortSignal.timeout(45000),
    redirect: 'error',
    headers: {
      Accept: 'text/html',
      'User-Agent': 'AKTU-Notes-Announcements/1.0',
      Cookie: 'AspxAutoDetectCookieSupport=1'
    }
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw new Error('AKTU source unavailable.');
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_BYTES) { throw new Error('AKTU source too large.'); }
    chunks.push(Buffer.from(chunk));
  }
  return parseAnnouncements(Buffer.concat(chunks).toString('utf8'));
}

export function createAnnouncementService(connection, { fetchImpl = fetch, now = () => new Date(), env = process.env } = {}) {
  const collection = () => connection.db.collection('announcementFeed');
  const sourceUrl = resolveAktuCircularUrl(env?.AKTU_CIRCULARS_SOURCE_URL, CIRCULARS_SOURCE);
  const pageUrl = resolveAktuCircularUrl(env?.AKTU_CIRCULARS_PAGE_URL, CIRCULARS_PAGE);
  let pending;
  const refresh = (signal) => {
    if (pending) return pending;
    pending = (async () => {
      try {
        const incoming = await fetchCirculars(fetchImpl, signal, sourceUrl);
        const previous = await collection().findOne({ _id: 'aktu' });
        const merged = new Map((previous?.items || []).map(item => [item.id, item]));
        for (const item of incoming) merged.set(item.id, item);
        const items = [...merged.values()].sort((a,b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, MAX_ITEMS);
        await collection().updateOne({ _id: 'aktu' }, { $set: { items, lastUpdated: now().toISOString(), lastAttempt: now().toISOString(), sourceAvailable: true } }, { upsert: true });
        return true;
      } catch {
        // Do not replace a working snapshot with an empty/failed scrape.
        await collection().updateOne({ _id: 'aktu' }, { $set: { lastAttempt: now().toISOString(), sourceAvailable: false } }, { upsert: true });
        return false;
      }
    })().finally(() => { pending = undefined; });
    return pending;
  };
  return {
    refresh,
    async read() {
      const snapshot = await collection().findOne({ _id: 'aktu' });
      return { items: snapshot?.items || [], lastUpdated: snapshot?.lastUpdated || null, stale: !snapshot?.sourceAvailable || !snapshot?.lastUpdated || now().getTime() - Date.parse(snapshot.lastUpdated) > ANNOUNCEMENT_INTERVAL_MS * 2, source: pageUrl };
    }
  };
}

export function startAnnouncementCollector(service, { intervalMs = ANNOUNCEMENT_INTERVAL_MS, logger = console } = {}) {
  const controller = new AbortController();
  const warn = () => { if (!controller.signal.aborted) logger.warn('Announcement sync unavailable; cached feed retained.'); };
  const run = () => service.refresh(controller.signal).then(ok => { if (!ok) warn(); }).catch(warn);
  void run();
  const timer = setInterval(() => void run(), intervalMs);
  timer.unref?.();
  return { stop() { clearInterval(timer); controller.abort(); } };
}
