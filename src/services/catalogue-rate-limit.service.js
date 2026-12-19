const DEFAULT_MAX_KEYS = 5_000;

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

function getClientIp(req) {
  return String(req?.ip || req?.socket?.remoteAddress || 'unknown');
}

/**
 * Creates a memory-bounded sliding-window per-IP rate limiter middleware.
 * Bypasses enforcement when NODE_ENV === 'test' unless enforceInTest is true.
 */
export function createCatalogueRateLimiter({
  windowMs,
  max,
  maxKeys = DEFAULT_MAX_KEYS,
  enforceInTest = false
} = {}) {
  const buckets = new Map();

  return function catalogueRateLimiter(req, res, next) {
    if (process.env.NODE_ENV === 'test' && !enforceInTest) {
      return next();
    }

    const now = Date.now();
    const key = getClientIp(req);
    const pruned = pruneTimestamps(buckets.get(key) || [], now - windowMs);

    if (pruned.length === 0) {
      buckets.delete(key);
    }

    if (pruned.length >= max) {
      if (buckets.has(key)) buckets.delete(key);
      buckets.set(key, pruned);
      const retryAfterSeconds = secondsUntilWindowOpens(pruned, windowMs, now);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.'
      });
    }

    const nextTimestamps = [...pruned, now];
    if (buckets.has(key)) {
      buckets.delete(key);
    } else {
      while (buckets.size >= maxKeys) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey === undefined) break;
        buckets.delete(oldestKey);
      }
    }
    buckets.set(key, nextTimestamps);

    return next();
  };
}
