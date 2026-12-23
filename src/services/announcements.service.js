import { load } from 'cheerio';
import { createHash } from 'node:crypto';

export const CIRCULARS_PAGE = 'https://aktu.ac.in/circulars.html';
export const CIRCULARS_SOURCE = 'https://erp.aktu.ac.in/Webpages/Public/Circular/frmCircularForWebsite.aspx';
export const ANNOUNCEMENT_INTERVAL_MS = 30 * 60 * 1000;
const MAX_ITEMS = 200;
const MAX_BYTES = 16 * 1024 * 1024;
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function officialAttachment(raw) {
  try {
    const url = new URL(String(raw || '').trim(), CIRCULARS_SOURCE);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.hostname !== 'fms.aktu.ac.in' ||
      url.port ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname.includes('..') ||
      !/^\/Resources\/Attachments\/Circular\/[a-z0-9_.-]+\.pdf$/i.test(url.pathname)
    ) {
      return null;
    }
    url.protocol = 'https:';
    return url.href;
  } catch {
    return null;
  }
}

function parseDate(text) {
  const cleaned = String(text || '').trim();
  let day;
  let month;
  let year;

  const named = /^(\d{1,2})[-/\s]([a-z]{3})[-/\s](\d{4})$/i.exec(cleaned);
  if (named) {
    day = Number(named[1]);
    month = MONTHS.indexOf(named[2].toLowerCase());
    year = Number(named[3]);
  } else {
    const numeric = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(cleaned);
    if (!numeric) return null;
    day = Number(numeric[1]);
    month = Number(numeric[2]) - 1;
    year = Number(numeric[3]);
  }

  if (month < 0 || month > 11) return null;
  const date = new Date(Date.UTC(year, month, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

export function parseAnnouncements(html) {
  const $ = load(html);
  const items = new Map();
  let skippedRows = 0;

  $('#tbList tbody tr').each((_, row) => {
    const title = $(row).find('[id*="lblTitle_"]').text().replace(/\s+/g, ' ').trim();
    const department = $(row).find('[id*="lblDepartment_"]').text().replace(/\s+/g, ' ').trim();
    const publishedAt = parseDate($(row).find('[id*="lblCreateTs_"]').text().trim());
    const url = officialAttachment($(row).find('a[id*="hlpkAttachment_"]').attr('href'));
    if (!title || title.length > 2000 || !publishedAt || !url) {
      if (title) skippedRows++;
      return;
    }
    const category = /result|scrutiny|revaluation/i.test(title)
      ? 'Results'
      : /exam|admit|date.?sheet|schedule|carry.?over/i.test(`${title} ${department}`)
        ? 'Exams'
        : 'General';
    const id = createHash('sha256').update(url).digest('hex');
    items.set(id, { id, title, department, publishedAt, url, category });
  });

  if (!items.size) throw new Error(`AKTU circular table was empty or changed (skippedRows=${skippedRows}).`);
  return [...items.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, MAX_ITEMS);
}

function isSafeAktuCircularUrl(url) {
  const host = url.hostname.toLowerCase();
  const isAktuHost = host === 'aktu.ac.in' || host.endsWith('.aktu.ac.in');
  return url.protocol === 'https:' && isAktuHost && !url.username && !url.password && !url.port;
}

function resolveAktuCircularUrl(raw, fallback) {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    const url = new URL(raw.trim());
    if (!isSafeAktuCircularUrl(url)) return fallback;
    return url.href;
  } catch {
    return fallback;
  }
}

async function fetchCirculars(fetchImpl, signal, sourceUrl = CIRCULARS_SOURCE) {
  const response = await fetchImpl(sourceUrl, {
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(45_000)]) : AbortSignal.timeout(45_000),
    redirect: 'follow',
    headers: {
      Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-IN,en;q=0.9',
      'User-Agent': BROWSER_UA,
      Cookie: 'AspxAutoDetectCookieSupport=1'
    }
  });

  if (response.url) {
    let finalUrl;
    try {
      finalUrl = new URL(response.url);
    } catch {
      await response.body?.cancel?.().catch(() => {});
      throw new Error('Unexpected redirect URL.');
    }
    if (!isSafeAktuCircularUrl(finalUrl)) {
      await response.body?.cancel?.().catch(() => {});
      throw new Error(`Unexpected redirect URL: ${finalUrl.href}`);
    }
  }

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok || !contentType.toLowerCase().includes('text/html')) {
    await response.body?.cancel?.().catch(() => {});
    throw new Error(`AKTU source unavailable (status=${response.status}, contentType=${contentType || 'none'}).`);
  }

  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_BYTES) {
      await response.body?.cancel?.().catch(() => {});
      throw new Error('AKTU source too large.');
    }
    chunks.push(Buffer.from(chunk));
  }
  return parseAnnouncements(Buffer.concat(chunks).toString('utf8'));
}

export function createAnnouncementService(connection, { fetchImpl = fetch, now = () => new Date(), env = process.env, logger = console } = {}) {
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
        const items = [...merged.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, MAX_ITEMS);
        const ts = now().toISOString();
        await collection().updateOne(
          { _id: 'aktu' },
          { $set: { items, lastUpdated: ts, lastAttempt: ts, sourceAvailable: true, lastError: null } },
          { upsert: true }
        );
        return true;
      } catch (error) {
        const baseReason = error instanceof Error ? error.message : String(error || 'Unknown error');
        const cause = error instanceof Error ? error.cause : null;
        const causeDetail = cause && typeof cause === 'object'
          ? [cause.code, cause.message].filter(Boolean).join(': ')
          : cause
            ? String(cause)
            : '';
        const reason = causeDetail ? `${baseReason} (${causeDetail})` : baseReason;
        logger.warn(`[announcements] Sync failed: ${reason}`);
        await collection().updateOne(
          { _id: 'aktu' },
          { $set: { lastAttempt: now().toISOString(), sourceAvailable: false, lastError: reason.slice(0, 300) } },
          { upsert: true }
        );
        return false;
      }
    })().finally(() => { pending = undefined; });
    return pending;
  };

  return {
    refresh,
    async read() {
      const snapshot = await collection().findOne({ _id: 'aktu' });
      return {
        items: snapshot?.items || [],
        lastUpdated: snapshot?.lastUpdated || null,
        stale:
          !snapshot?.sourceAvailable ||
          !snapshot?.lastUpdated ||
          now().getTime() - Date.parse(snapshot.lastUpdated) > ANNOUNCEMENT_INTERVAL_MS * 2,
        source: pageUrl
      };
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
