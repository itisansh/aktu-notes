import test from 'node:test';
import assert from 'node:assert/strict';
import { authSettings } from '../src/services/auth.service.js';

test('auth rejects missing secrets and insecure production URLs', () => {
  assert.throws(() => authSettings({}));
  assert.throws(() => authSettings({ BETTER_AUTH_SECRET: 'x'.repeat(48), NODE_ENV: 'production', APP_URL: 'http://api.aktunotes.itsansh.xyz' }));
  assert.throws(() => authSettings({ BETTER_AUTH_SECRET: 'x'.repeat(48), NODE_ENV: 'production', APP_URL: 'https://api.aktunotes.itsansh.xyz' }));
});
test('missing providers are disabled rather than simulated', () => {
  const config = authSettings({ BETTER_AUTH_SECRET: 'x'.repeat(48) });
  assert.equal(config.emailReady, false); assert.equal(config.googleReady, false);
});
