import { timingSafeEqual } from 'node:crypto';

function safeEquals(presented, expected) {
  if (typeof presented !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(presented.trim(), 'utf8');
  const b = Buffer.from(expected.trim(), 'utf8');
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

function cleanIp(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return /^[a-fA-F0-9:.,]{3,64}$/.test(trimmed) ? trimmed.split(',')[0].trim() : '';
}

/**
 * Resolves the real student IP behind Cloudflare -> Render safely.
 * Trusts X-Client-Ip ONLY when X-Worker-Secret matches WORKER_SHARED_SECRET,
 * and trusts CF-Connecting-IP ONLY when X-Origin-Verify matches ORIGIN_VERIFY_SECRET.
 */
export function resolveClientIp(req, env = process.env) {
  const workerSecret = String(env.WORKER_SHARED_SECRET || '').trim();
  if (workerSecret && safeEquals(req.headers?.['x-worker-secret'], workerSecret)) {
    const workerClientIp = cleanIp(req.headers?.['x-client-ip']);
    if (workerClientIp) return workerClientIp;
  }

  const originVerify = String(env.ORIGIN_VERIFY_SECRET || '').trim();
  if (originVerify && safeEquals(req.headers?.['x-origin-verify'], originVerify)) {
    const cfIp = cleanIp(req.headers?.['cf-connecting-ip']);
    if (cfIp) return cfIp;
  }

  return String(req?.ip || req?.socket?.remoteAddress || 'unknown');
}
