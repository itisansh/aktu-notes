import test from 'node:test';
import assert from 'node:assert/strict';
import { loadAuthProviders, signOutAccount } from '../mobile/services/account-recovery.ts';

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
