import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCooldown,
  isValidEmail,
  loadAuthProviders,
  remainingCooldownSeconds,
  RESEND_COOLDOWN_SECONDS,
  signOutAccount,
  validateAuthForm
} from '../mobile/services/account-recovery.ts';

test('provider configuration recovers after failure and validates provider flags', async () => {
  let attempts = 0;
  const fetcher = async () => { if (++attempts === 1) throw Error('offline'); return new Response(JSON.stringify({ email: true, google: false })); };
  await assert.rejects(loadAuthProviders('https://example.test', undefined, fetcher));
  assert.deepEqual(await loadAuthProviders('https://example.test', undefined, fetcher), { email: true, google: false });
  await assert.rejects(loadAuthProviders('https://example.test', undefined, async () => new Response('{"email":"true"}')));
});
test('a hanging provider request times out and aborts its network work', async () => {
  let signal;
  await assert.rejects(loadAuthProviders('https://example.test', undefined, async (_, options) => { signal = options.signal; return new Promise(() => {}); }, 10), /timed out/);
  assert.equal(signal.aborted, true);
});
test('signout attempts revocation despite cleanup failure and reports partial failure', async () => {
  let called = false;
  assert.deepEqual(await signOutAccount(async () => { throw Error('disk'); }, async () => { called = true; return {}; }), { cleanupFailed: true, revocationFailed: false });
  assert.equal(called, true);
  assert.deepEqual(await signOutAccount(async () => {}, async () => ({ error: { message: 'offline' } })), { cleanupFailed: false, revocationFailed: true });
  assert.deepEqual(await signOutAccount(async () => {}, async () => { throw Error('network'); }), { cleanupFailed: false, revocationFailed: true });
});

test('resend cooldown helpers enforce multi-minute delay and format MM:SS cleanly', () => {
  assert.equal(isValidEmail('student@aktu.ac.in'), true);
  assert.equal(isValidEmail('invalid-email'), false);
  assert.equal(RESEND_COOLDOWN_SECONDS, 120);
  assert.equal(remainingCooldownSeconds(null, 1000), 0);
  assert.equal(remainingCooldownSeconds(1000, 1000), 0);
  assert.equal(remainingCooldownSeconds(121000, 1000), 120);
  assert.equal(remainingCooldownSeconds(61500, 1000), 61);
  assert.equal(formatCooldown(120), '02:00');
  assert.equal(formatCooldown(61), '01:01');
  assert.equal(formatCooldown(5), '00:05');
  assert.equal(formatCooldown(-3), '00:00');
});

test('validateAuthForm requires name, email, and password on signup and 6-digit OTP on verify/reset', () => {
  const base = { name: '', email: '', password: '', confirm: '', otp: '', token: '' };
  assert.equal(validateAuthForm({ ...base, mode: 'signup', email: 'a@b.com', password: 'password123' }), 'Enter your full name.');
  assert.equal(validateAuthForm({ ...base, mode: 'signup', name: 'Ansh', email: 'bad', password: 'password123' }), 'Enter a valid email address.');
  assert.equal(validateAuthForm({ ...base, mode: 'signup', name: 'Ansh', email: 'a@b.com', password: 'short' }), 'Use a password of 8–128 characters.');
  assert.equal(validateAuthForm({ ...base, mode: 'signup', name: 'Ansh', email: 'a@b.com', password: 'password123' }), null);

  assert.equal(validateAuthForm({ ...base, mode: 'login', email: 'a@b.com', password: '' }), 'Enter your password.');
  assert.equal(validateAuthForm({ ...base, mode: 'login', email: 'a@b.com', password: 'secret' }), null);

  assert.equal(validateAuthForm({ ...base, mode: 'verify', email: 'a@b.com', otp: '12345' }), 'Enter the 6-digit code from your email.');
  assert.equal(validateAuthForm({ ...base, mode: 'verify', email: 'a@b.com', otp: '123456' }), null);

  assert.equal(
    validateAuthForm({ ...base, mode: 'reset', email: 'a@b.com', otp: '123456', password: 'password123', confirm: 'mismatch' }),
    'Passwords do not match.'
  );
  assert.equal(
    validateAuthForm({ ...base, mode: 'reset', token: 'tok', password: 'password123', confirm: 'password123' }),
    null
  );
});
