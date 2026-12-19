import { maskRollNo, normalizeResultPayload, parseRollNo } from './result-calc.service.js';

export const DEFAULT_PROVIDER_TIMEOUT_MS = 15000;

const ALLOWED_DIRECT_AKTU_HOSTS = new Set([
  'oneview.aktu.ac.in',
  'erp.aktu.ac.in'
]);

/**
 * Typed error raised by the pluggable No-DOB AKTU result provider.
 */
export class ResultProviderError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.name = 'ResultProviderError';
    this.code = code;
    this.status = status;
  }
}

function isBlockedPrivateHostname(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === 'localhost.' ||
    host.endsWith('.local') ||
    host.endsWith('.local.') ||
    host.endsWith('.internal') ||
    host.endsWith('.internal.')
  ) {
    return true;
  }
  if (/^(?:127|10|0)\./.test(host) || /^169\.254\./.test(host) || /^192\.168\./.test(host)) {
    return true;
  }
  const match172 = /^172\.(\d{1,3})\./.exec(host);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (
    host === '::1' ||
    host === '::' ||
    /^(?:0*:){7}0*1$/.test(host) ||
    /^fe[89ab][0-9a-f]{0,2}:/i.test(host) ||
    /^f[cd][0-9a-f]{0,2}:/i.test(host)
  ) {
    return true;
  }
  if (host.startsWith('::ffff:')) {
    const mapped = host.slice(7);
    return mapped.includes('.') ? isBlockedPrivateHostname(mapped) : true;
  }
  return false;
}

/**
 * Validates and parses the configured RESULT_NODOB_PROVIDER_URL.
 */
export function resolveProviderConfig(env = process.env) {
  const rawUrl = typeof env.RESULT_NODOB_PROVIDER_URL === 'string' ? env.RESULT_NODOB_PROVIDER_URL.trim() : '';
  if (!rawUrl) {
    return { configured: false, url: null, method: 'POST', timeoutMs: DEFAULT_PROVIDER_TIMEOUT_MS };
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { configured: false, url: null, method: 'POST', timeoutMs: DEFAULT_PROVIDER_TIMEOUT_MS };
  }
  const isProd = env.NODE_ENV === 'production';
  const allowedProtocol = parsed.protocol === 'https:' || (!isProd && parsed.protocol === 'http:');
  if (!allowedProtocol) {
    return { configured: false, url: null, method: 'POST', timeoutMs: DEFAULT_PROVIDER_TIMEOUT_MS };
  }
  if (isProd && isBlockedPrivateHostname(parsed.hostname)) {
    return { configured: false, url: null, method: 'POST', timeoutMs: DEFAULT_PROVIDER_TIMEOUT_MS };
  }

  const method = String(env.RESULT_NODOB_PROVIDER_METHOD || 'POST').trim().toUpperCase() === 'GET' ? 'GET' : 'POST';
  const rawTimeout = Number(env.RESULT_NODOB_PROVIDER_TIMEOUT_MS);
  const timeoutMs =
    Number.isInteger(rawTimeout) && rawTimeout >= 1000 && rawTimeout <= 30000
      ? rawTimeout
      : DEFAULT_PROVIDER_TIMEOUT_MS;

  return {
    configured: true,
    url: parsed.toString(),
    method,
    timeoutMs
  };
}

/**
 * Extracts a safe direct AKTU printable marksheet URL if the provider supplies one.
 */
export function extractSafeDirectAktuUrl(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw.directUrl ?? raw.printUrl ?? raw.oneViewPrintUrl ?? null;
  if (typeof candidate !== 'string' || !candidate.trim()) return null;
  try {
    const parsed = new URL(candidate.trim());
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_DIRECT_AKTU_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Creates a pluggable No-DOB provider service with isolated failure tracking and 15s timeout.
 */
export function createAktuNoDobProvider(options = {}) {
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || fetch;
  const logger = options.logger || console;
  let lastFailureAt = 0;

  async function fetchResultDetailsByRollNo(rawRollNo) {
    const rollNo = parseRollNo(rawRollNo);
    if (!rollNo) {
      throw new ResultProviderError('INVALID_ROLL', 'Enter 13-digit university roll number', 400);
    }

    const config = resolveProviderConfig(env);
    if (!config.configured || !config.url) {
      throw new ResultProviderError(
        'PROVIDER_NOT_CONFIGURED',
        'No-DOB provider is down. Try official View Result above.',
        502
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    const startedAt = Date.now();
    let statusCode = 0;

    try {
      let targetUrl = config.url;
      if (config.method === 'GET') {
        const url = new URL(config.url);
        url.searchParams.set('rollNo', rollNo);
        targetUrl = url.toString();
      }

      const requestInit = {
        method: config.method,
        signal: controller.signal,
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          ...(config.method === 'POST' ? { 'Content-Type': 'application/json' } : {})
        },
        ...(config.method === 'POST' ? { body: JSON.stringify({ rollNo }) } : {})
      };

      const response = await fetchImpl(targetUrl, requestInit);
      statusCode = response.status;

      if (response.status === 404) {
        lastFailureAt = 0;
        throw new ResultProviderError(
          'NO_RESULT',
          'No result found for this roll number. Check the number, or try official.',
          404
        );
      }

      if (!response.ok) {
        lastFailureAt = Date.now();
        throw new ResultProviderError(
          'PROVIDER_DOWN',
          'No-DOB provider is down. Try official View Result above.',
          502
        );
      }

      let body;
      try {
        body = await response.json();
      } catch {
        lastFailureAt = Date.now();
        throw new ResultProviderError(
          'PROVIDER_DOWN',
          'No-DOB provider is down. Try official View Result above.',
          502
        );
      }

      if (!body || typeof body !== 'object' || body.found === false || body.error === 'NO_RESULT') {
        lastFailureAt = 0;
        throw new ResultProviderError(
          'NO_RESULT',
          'No result found for this roll number. Check the number, or try official.',
          404
        );
      }

      const payload = body.result && typeof body.result === 'object' ? body.result : body;
      const normalized = normalizeResultPayload(payload, rollNo, { source: 'no-dob-provider' });
      if (!normalized || (!normalized.name && normalized.years.length === 0)) {
        lastFailureAt = 0;
        throw new ResultProviderError(
          'NO_RESULT',
          'No result found for this roll number. Check the number, or try official.',
          404
        );
      }

      lastFailureAt = 0;
      const directUrl = extractSafeDirectAktuUrl(body) || extractSafeDirectAktuUrl(payload);
      return { result: normalized, directUrl };
    } catch (error) {
      if (error instanceof ResultProviderError) throw error;
      lastFailureAt = Date.now();
      throw new ResultProviderError(
        'PROVIDER_DOWN',
        'No-DOB provider is down. Try official View Result above.',
        502
      );
    } finally {
      clearTimeout(timer);
      const durationMs = Date.now() - startedAt;
      logger.info(`[result-provider] roll=${maskRollNo(rollNo)} status=${statusCode} durationMs=${durationMs}`);
    }
  }

  async function fetchResultByRollNo(rollNo) {
    const { result } = await fetchResultDetailsByRollNo(rollNo);
    return result;
  }

  function getHealth() {
    const config = resolveProviderConfig(env);
    if (!config.configured) {
      return {
        official: 'unknown',
        noDobProvider: 'not-configured',
        providerUrlConfigured: false
      };
    }
    const recentlyFailed = lastFailureAt > 0 && Date.now() - lastFailureAt < 60_000;
    return {
      official: 'unknown',
      noDobProvider: recentlyFailed ? 'down' : 'up',
      providerUrlConfigured: true
    };
  }

  return {
    fetchResultByRollNo,
    fetchResultDetailsByRollNo,
    getHealth
  };
}
