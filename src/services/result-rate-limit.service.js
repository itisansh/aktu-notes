export const RESULT_CACHE_TTL_MS = 10 * 60 * 1000;
export const RESULT_CACHE_MAX_ENTRIES = 200;

export const DEFAULT_RESULT_LIMITS = Object.freeze({
  lookupPerIpPerMinute: 10,
  lookupPerIpPerDay: 20,
  lookupPerRollPerHour: 30,
  lookupDistinctCooldownMs: 5_000,
  pdfPerRollPerHour: 5,
  pdfPerIpPerHour: 20,
  pdfPerIpPerDay: 15,
  pdfPerIpCooldownMs: 10_000
});

const ONE_MINUTE_MS = 60_000;
const ONE_HOUR_MS = 3_600_000;
const ONE_DAY_MS = 86_400_000;
const MAX_TRACKED_BUCKETS = 5_000;

function pruneTimestamps(list, cutoff) {
  let idx = 0;
  while (idx < list.length && list[idx] <= cutoff) {
    idx += 1;
  }
  return idx > 0 ? list.slice(idx) : list;
}

function secondsUntilWindowOpens(timestamps, windowMs, now) {
  if (!timestamps.length) return 1;
  const remainingMs = timestamps[0] + windowMs - now;
  return Math.max(1, Math.ceil(remainingMs / 1000));
}

function trimMapIfOversized(map, maxEntries = MAX_TRACKED_BUCKETS) {
  while (map.size > maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

/**
 * Creates a memory-bounded in-memory rate limiter + 10-minute result JSON cache.
 * Stores nothing on disk and nothing in MongoDB.
 */
export function createResultGuard(options = {}) {
  const limits = { ...DEFAULT_RESULT_LIMITS, ...(options.limits || {}) };
  const cacheTtlMs = options.cacheTtlMs ?? RESULT_CACHE_TTL_MS;
  const cacheMaxEntries = options.cacheMaxEntries ?? RESULT_CACHE_MAX_ENTRIES;
  const nowFn = options.now || (() => Date.now());

  const cache = new Map();
  const lookupIpMinute = new Map();
  const lookupIpDay = new Map();
  const lookupRollHour = new Map();
  const lookupIpLastDistinct = new Map();

  const pdfRollHour = new Map();
  const pdfIpHour = new Map();
  const pdfIpDay = new Map();
  const pdfIpLast = new Map();

  function getCachedResult(rollNo) {
    const entry = cache.get(rollNo);
    if (!entry) return null;
    const now = nowFn();
    if (entry.expiresAt <= now) {
      cache.delete(rollNo);
      return null;
    }
    cache.delete(rollNo);
    cache.set(rollNo, entry);
    return entry;
  }

  function setCachedResult(rollNo, payload) {
    const now = nowFn();
    if (cache.has(rollNo)) cache.delete(rollNo);
    while (cache.size >= cacheMaxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      cache.delete(oldestKey);
    }
    cache.set(rollNo, {
      ...payload,
      cachedAt: now,
      expiresAt: now + cacheTtlMs
    });
  }

  function checkWindow(map, key, maxCount, windowMs, now) {
    const pruned = pruneTimestamps(map.get(key) || [], now - windowMs);
    if (pruned.length === 0) map.delete(key);
    else map.set(key, pruned);
    if (pruned.length >= maxCount) {
      return {
        ok: false,
        retryAfterSeconds: secondsUntilWindowOpens(pruned, windowMs, now)
      };
    }
    return { ok: true, list: pruned };
  }

  function recordTimestamp(map, key, existingList, now) {
    const next = [...existingList, now];
    if (map.has(key)) map.delete(key);
    map.set(key, next);
    trimMapIfOversized(map);
  }

  function checkLookupLimit(ip, rollNo, { isCached = false } = {}) {
    const now = nowFn();
    const safeIp = String(ip || 'unknown');

    const minCheck = checkWindow(lookupIpMinute, safeIp, limits.lookupPerIpPerMinute, ONE_MINUTE_MS, now);
    if (!minCheck.ok) {
      return {
        allowed: false,
        retryAfterSeconds: minCheck.retryAfterSeconds,
        message: `Too many result checks. Wait ${minCheck.retryAfterSeconds}s and try again.`
      };
    }

    const rollCheck = checkWindow(lookupRollHour, rollNo, limits.lookupPerRollPerHour, ONE_HOUR_MS, now);
    if (!rollCheck.ok) {
      return {
        allowed: false,
        retryAfterSeconds: rollCheck.retryAfterSeconds,
        message: 'Hourly limit reached for this roll number. Please try again later.'
      };
    }

    const dayCheck = checkWindow(lookupIpDay, safeIp, limits.lookupPerIpPerDay, ONE_DAY_MS, now);
    if (!dayCheck.ok) {
      return {
        allowed: false,
        retryAfterSeconds: dayCheck.retryAfterSeconds,
        message: 'Daily limit of 20 result checks reached for today. Use Official View Result anytime.'
      };
    }

    const lastDistinct = lookupIpLastDistinct.get(safeIp);
    if (
      !isCached &&
      limits.lookupDistinctCooldownMs > 0 &&
      lastDistinct &&
      lastDistinct.rollNo !== rollNo &&
      now - lastDistinct.at < limits.lookupDistinctCooldownMs
    ) {
      const waitSeconds = Math.max(1, Math.ceil((limits.lookupDistinctCooldownMs - (now - lastDistinct.at)) / 1000));
      return {
        allowed: false,
        retryAfterSeconds: waitSeconds,
        message: `Please wait ${waitSeconds}s before checking another roll number.`
      };
    }

    recordTimestamp(lookupIpMinute, safeIp, minCheck.list, now);
    recordTimestamp(lookupRollHour, rollNo, rollCheck.list, now);
    if (!isCached) {
      recordTimestamp(lookupIpDay, safeIp, dayCheck.list, now);
      if (lookupIpLastDistinct.has(safeIp)) lookupIpLastDistinct.delete(safeIp);
      lookupIpLastDistinct.set(safeIp, { rollNo, at: now });
      trimMapIfOversized(lookupIpLastDistinct);
    }

    return { allowed: true };
  }

  function checkPdfLimit(ip, rollNo) {
    const now = nowFn();
    const safeIp = String(ip || 'unknown');

    const lastAt = pdfIpLast.get(safeIp);
    if (limits.pdfPerIpCooldownMs > 0 && lastAt && now - lastAt < limits.pdfPerIpCooldownMs) {
      const waitSeconds = Math.max(1, Math.ceil((limits.pdfPerIpCooldownMs - (now - lastAt)) / 1000));
      return {
        allowed: false,
        retryAfterSeconds: waitSeconds,
        message: `Please wait ${waitSeconds}s before downloading another result PDF.`
      };
    }

    const rollCheck = checkWindow(pdfRollHour, rollNo, limits.pdfPerRollPerHour, ONE_HOUR_MS, now);
    if (!rollCheck.ok) {
      return {
        allowed: false,
        retryAfterSeconds: rollCheck.retryAfterSeconds,
        message: 'PDF limit reached for this roll number (5/hour). Try again later.'
      };
    }

    const hourCheck = checkWindow(pdfIpHour, safeIp, limits.pdfPerIpPerHour, ONE_HOUR_MS, now);
    if (!hourCheck.ok) {
      return {
        allowed: false,
        retryAfterSeconds: hourCheck.retryAfterSeconds,
        message: 'Hourly PDF download limit reached. Please try again later.'
      };
    }

    const dayCheck = checkWindow(pdfIpDay, safeIp, limits.pdfPerIpPerDay, ONE_DAY_MS, now);
    if (!dayCheck.ok) {
      return {
        allowed: false,
        retryAfterSeconds: dayCheck.retryAfterSeconds,
        message: 'Daily PDF download limit reached (15/day). Use Official View Result to save straight from AKTU.'
      };
    }

    recordTimestamp(pdfRollHour, rollNo, rollCheck.list, now);
    recordTimestamp(pdfIpHour, safeIp, hourCheck.list, now);
    recordTimestamp(pdfIpDay, safeIp, dayCheck.list, now);
    if (pdfIpLast.has(safeIp)) pdfIpLast.delete(safeIp);
    pdfIpLast.set(safeIp, now);
    trimMapIfOversized(pdfIpLast);

    return { allowed: true };
  }

  return {
    getCachedResult,
    setCachedResult,
    checkLookupLimit,
    checkPdfLimit
  };
}
