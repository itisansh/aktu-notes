import { fetchWithTimeout, readJsonSafe } from './fetch-with-timeout.ts';

export type AuthMode = 'login' | 'signup' | 'verify' | 'forgot' | 'reset';

export const RESEND_COOLDOWN_SECONDS = 120;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_PATTERN = /^\d{6}$/;

/**
 * Checks whether an email address matches basic user@domain syntax.
 */
export function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email.trim());
}

/**
 * Returns whole seconds remaining until a resend cooldown expires.
 */
export function remainingCooldownSeconds(untilMs: number | null | undefined, nowMs = Date.now()): number {
  if (!untilMs || !Number.isFinite(untilMs) || untilMs <= nowMs) return 0;
  return Math.ceil((untilMs - nowMs) / 1000);
}

/**
 * Formats a non-negative second count as MM:SS for resend cooldown display.
 */
export function formatCooldown(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Validates fields for the active authentication mode and returns a user-facing error or null.
 */
export function validateAuthForm(input: {
  mode: AuthMode;
  name: string;
  email: string;
  password: string;
  confirm: string;
  otp: string;
  token: string;
}): string | null {
  const { mode, name, email, password, confirm, otp, token } = input;
  if (mode === 'signup' && !name.trim()) {
    return 'Enter your full name.';
  }
  if ((mode !== 'reset' || !token) && !isValidEmail(email)) {
    return 'Enter a valid email address.';
  }
  if ((mode === 'verify' || (mode === 'reset' && !token)) && !OTP_PATTERN.test(otp.trim())) {
    return 'Enter the 6-digit code from your email.';
  }
  if (mode === 'login' && !password) {
    return 'Enter your password.';
  }
  if ((mode === 'signup' || mode === 'reset') && (password.length < 8 || password.length > 128)) {
    return 'Use a password of 8–128 characters.';
  }
  if (mode === 'reset' && password !== confirm) {
    return 'Passwords do not match.';
  }
  return null;
}

export async function loadAuthProviders(
  url: string,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
  timeoutMs = 10000
): Promise<{ email: boolean; google: boolean }> {
  const response = await fetchWithTimeout(
    `${url}/api/auth-config`,
    {},
    timeoutMs,
    { signal, fetcher, timeoutMessage: 'Authentication configuration timed out.' }
  );
  if (!response.ok) throw new Error('Authentication configuration unavailable.');
  const value = await readJsonSafe<{ email?: unknown; google?: unknown }>(response);
  if (typeof value?.email !== 'boolean' || typeof value?.google !== 'boolean') {
    throw new Error('Invalid authentication configuration.');
  }
  return { email: value.email, google: value.google };
}

export async function signOutAccount(cleanup: () => Promise<unknown>, signOut: () => Promise<{ error?: unknown }>) {
  // Session termination is attempted even when private file cleanup fails.
  const [local, remote] = await Promise.allSettled([Promise.resolve().then(cleanup), Promise.resolve().then(signOut)]);
  return { cleanupFailed: local.status === 'rejected', revocationFailed: remote.status === 'rejected' || !!remote.value?.error };
}
