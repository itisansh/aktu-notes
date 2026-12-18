import { timingSafeEqual } from 'node:crypto';

/**
 * Verifies an HTTP Authorization Bearer header against a configured secret in constant time.
 */
export function verifyBearerToken(
  authHeader,
  configuredSecret,
  {
    unconfiguredError = 'Authorization secret is not configured.',
    missingError = 'Missing authorization token.',
    invalidError = 'Invalid authorization token.'
  } = {}
) {
  const configured = typeof configuredSecret === 'string' ? configuredSecret.trim() : '';
  if (!configured) {
    return { ok: false, status: 503, error: unconfiguredError };
  }
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: missingError };
  }
  const presented = authHeader.slice(7).trim();
  const a = Buffer.from(presented, 'utf8');
  const b = Buffer.from(configured, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: invalidError };
  }
  return { ok: true };
}
