import test from 'node:test';
import assert from 'node:assert/strict';
import { authSettings, createAuth } from '../src/services/auth.service.js';
import { testConnection } from './helpers/models.js';

test('auth rejects missing secrets and insecure production URLs', () => {
  assert.throws(() => authSettings({}));
  assert.throws(() => authSettings({ BETTER_AUTH_SECRET: 'x'.repeat(48), NODE_ENV: 'production', APP_URL: 'http://api.aktunotes.itsansh.xyz' }));
  assert.throws(() => authSettings({ BETTER_AUTH_SECRET: 'x'.repeat(48), NODE_ENV: 'production', APP_URL: 'https://api.aktunotes.itsansh.xyz' }));
});
test('missing providers are disabled rather than simulated', () => {
  const config = authSettings({ BETTER_AUTH_SECRET: 'x'.repeat(48) });
  assert.equal(config.emailReady, false); assert.equal(config.googleReady, false);
});
test('email password minimum length is 8 characters and email-otp plugin is enabled', async () => {
  const connection = testConnection();
  connection.db = { collection: () => ({ createIndex: async () => {}, indexes: async () => [] }) };
  connection.getClient = () => ({});
  const auth = createAuth(connection, { BETTER_AUTH_SECRET: 'x'.repeat(48) }, async () => {});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(auth.options.emailAndPassword.minPasswordLength, 8);
  assert.equal(auth.options.emailAndPassword.maxPasswordLength, 128);
  assert.equal(auth.options.emailVerification.autoSignInAfterVerification, true);
  assert.ok(auth.options.plugins.some(plugin => plugin.id === 'email-otp'));
});
