import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { authSettings, createAuth, readExpoScheme, resolveTrustedOrigins } from '../src/services/auth.service.js';
import { testConnection } from './helpers/models.js';

function createFakeAuthConnection() {
  const collections = new Map();
  const matches = (doc, query = {}) =>
    Object.entries(query).every(([key, value]) => {
      if (key === '$and') return value.every(clause => matches(doc, clause));
      if (key === '$or') return value.some(clause => matches(doc, clause));
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        if ('$eq' in value && doc[key] !== value.$eq) return false;
        if ('$ne' in value && doc[key] === value.$ne) return false;
        if ('$lt' in value && !(doc[key] < value.$lt)) return false;
        if ('$lte' in value && !(doc[key] <= value.$lte)) return false;
        if ('$gt' in value && !(doc[key] > value.$gt)) return false;
        if ('$gte' in value && !(doc[key] >= value.$gte)) return false;
        return true;
      }
      return String(doc[key]) === String(value);
    });
  const getCollection = (name) => {
    if (!collections.has(name)) collections.set(name, []);
    const docs = collections.get(name);
    return {
      createIndex: async () => {},
      indexes: async () => [],
      findOne: async (query) => docs.find(doc => matches(doc, query)) ?? null,
      insertOne: async (doc) => {
        const record = { _id: `${docs.length + 1}`, ...doc };
        docs.push(record);
        return { insertedId: record._id };
      },
      findOneAndUpdate: async (query, update) => {
        const target = docs.find(doc => matches(doc, query));
        if (!target) return { value: null };
        if (update.$set) Object.assign(target, update.$set);
        if (update.$inc) {
          for (const [k, v] of Object.entries(update.$inc)) target[k] = (target[k] || 0) + v;
        }
        return { value: target };
      },
      findOneAndDelete: async (query) => {
        const idx = docs.findIndex(doc => matches(doc, query));
        if (idx === -1) return { value: null };
        const [removed] = docs.splice(idx, 1);
        return { value: removed };
      },
      updateOne: async (query, update, options = {}) => {
        let target = docs.find(doc => matches(doc, query));
        if (!target && options.upsert) {
          target = { _id: `${docs.length + 1}`, ...query };
          docs.push(target);
        }
        if (!target) return { matchedCount: 0, modifiedCount: 0 };
        if (update.$set) Object.assign(target, update.$set);
        if (update.$inc) {
          for (const [k, v] of Object.entries(update.$inc)) target[k] = (target[k] || 0) + v;
        }
        return { matchedCount: 1, modifiedCount: 1 };
      },
      updateMany: async (query = {}, update = {}) => {
        let modifiedCount = 0;
        for (const target of docs) {
          if (matches(target, query)) {
            if (update.$set) Object.assign(target, update.$set);
            if (update.$inc) {
              for (const [k, v] of Object.entries(update.$inc)) target[k] = (target[k] || 0) + v;
            }
            modifiedCount += 1;
          }
        }
        return { modifiedCount };
      },
      deleteOne: async (query) => {
        const idx = docs.findIndex(doc => matches(doc, query));
        if (idx === -1) return { deletedCount: 0 };
        docs.splice(idx, 1);
        return { deletedCount: 1 };
      },
      deleteMany: async (query = {}) => {
        let deletedCount = 0;
        for (let i = docs.length - 1; i >= 0; i -= 1) {
          if (matches(docs[i], query)) {
            docs.splice(i, 1);
            deletedCount += 1;
          }
        }
        return { deletedCount };
      },
      aggregate: (pipeline = []) => {
        let result = [...docs];
        for (const stage of pipeline) {
          if (stage.$match) result = result.filter(doc => matches(doc, stage.$match));
          if (stage.$sort) {
            const [[field, dir]] = Object.entries(stage.$sort);
            result.sort((a, b) => (a[field] > b[field] ? 1 : -1) * dir);
          }
          if (stage.$limit) result = result.slice(0, stage.$limit);
        }
        return { toArray: async () => result };
      },
      find: (query = {}) => {
        const filtered = docs.filter(doc => matches(doc, query));
        return {
          limit: (n) => ({ toArray: async () => filtered.slice(0, n) }),
          toArray: async () => filtered
        };
      }
    };
  };
  const connection = testConnection();
  connection.db = { collection: getCollection };
  connection.getClient = () => ({
    startSession: () => ({
      withTransaction: async (fn) => fn(),
      endSession: async () => {}
    })
  });
  return { connection, collections };
}

test('auth rejects missing secrets and insecure or missing production URLs', () => {
  assert.throws(() => authSettings({}));
  assert.throws(() => authSettings({ BETTER_AUTH_SECRET: 'x'.repeat(48), NODE_ENV: 'production' }));
  assert.throws(() => authSettings({ BETTER_AUTH_SECRET: 'x'.repeat(48), NODE_ENV: 'production', BETTER_AUTH_URL: 'http://api.aktunotes.itsansh.xyz' }));
  assert.throws(() => authSettings({ BETTER_AUTH_SECRET: 'x'.repeat(48), NODE_ENV: 'production', APP_URL: 'http://api.aktunotes.itsansh.xyz' }));
  assert.throws(() => authSettings({ BETTER_AUTH_SECRET: 'x'.repeat(48), NODE_ENV: 'production', BETTER_AUTH_URL: 'https://api.aktunotes.itsansh.xyz' }));
});

test('BETTER_AUTH_URL takes precedence over APP_URL and validates production settings', () => {
  const config = authSettings({
    BETTER_AUTH_SECRET: 'x'.repeat(48),
    NODE_ENV: 'production',
    BETTER_AUTH_URL: 'https://api.aktunotes.itsansh.xyz/',
    APP_URL: 'http://localhost:3000',
    RESEND_API_KEY: 're_test_123',
    EMAIL_FROM: 'noreply@aktunotes.itsansh.xyz',
    GOOGLE_CLIENT_ID: 'gid',
    GOOGLE_CLIENT_SECRET: 'gsec'
  });
  assert.equal(config.baseURL, 'https://api.aktunotes.itsansh.xyz');
  assert.equal(config.emailReady, true);
  assert.equal(config.googleReady, true);
});

test('missing providers are disabled rather than simulated', () => {
  const config = authSettings({ BETTER_AUTH_SECRET: 'x'.repeat(48) });
  assert.equal(config.emailReady, false); assert.equal(config.googleReady, false);
});

test('trustedOrigins reads scheme from mobile/app.json and includes API, web, and scheme patterns', () => {
  assert.equal(readExpoScheme(), 'aktunotes');
  const origins = resolveTrustedOrigins('https://api.aktunotes.itsansh.xyz', { NODE_ENV: 'production' });
  assert.ok(origins.includes('https://api.aktunotes.itsansh.xyz'));
  assert.ok(origins.includes('https://aktunotes.itsansh.xyz'));
  assert.ok(origins.includes('aktunotes://'));
  assert.ok(origins.includes('aktunotes://*'));
});

test('email password minimum length, expo/email-otp plugins, rate limits, and proxy IP headers are configured', async () => {
  const { connection } = createFakeAuthConnection();
  const auth = createAuth(connection, {
    BETTER_AUTH_SECRET: 'x'.repeat(48),
    BETTER_AUTH_URL: 'https://api.aktunotes.itsansh.xyz'
  }, async () => {});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(auth.options.baseURL, 'https://api.aktunotes.itsansh.xyz');
  assert.equal(auth.options.emailAndPassword.minPasswordLength, 8);
  assert.equal(auth.options.emailAndPassword.maxPasswordLength, 128);
  assert.equal(auth.options.emailVerification.autoSignInAfterVerification, true);
  assert.ok(auth.options.plugins.some(plugin => plugin.id === 'expo'));
  assert.ok(auth.options.plugins.some(plugin => plugin.id === 'email-otp'));
  assert.ok(auth.options.trustedOrigins.includes('https://api.aktunotes.itsansh.xyz'));
  assert.ok(auth.options.trustedOrigins.includes('https://aktunotes.itsansh.xyz'));
  assert.ok(auth.options.trustedOrigins.includes('aktunotes://'));
  assert.ok(auth.options.trustedOrigins.includes('aktunotes://*'));
  assert.equal(auth.options.rateLimit.max, 120);
  assert.equal(auth.options.rateLimit.customRules['/sign-up/*'].max, 20);
  assert.equal(auth.options.rateLimit.customRules['/sign-in/*'].max, 20);
  assert.ok(auth.options.advanced.ipAddress.ipAddressHeaders.includes('x-forwarded-for'));
  assert.ok(auth.options.advanced.ipAddress.ipAddressHeaders.includes('x-resolved-client-ip'));
});

test('Express forwards resolved client IP from X-Forwarded-For and prevents header spoofing', async () => {
  const { connection } = createFakeAuthConnection();
  let capturedHeaders;
  const fakeAuth = {
    handler: async (request) => {
      capturedHeaders = request.headers;
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    },
    api: { getSession: async () => null }
  };
  const server = createApp(connection, fakeAuth, { email: true, google: false }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const res = await fetch(`${base}/api/auth/get-session`, {
      headers: {
        'x-forwarded-for': '203.0.113.42',
        'x-resolved-client-ip': '198.51.100.99'
      }
    });
    assert.equal(res.status, 200);
    assert.equal(capturedHeaders.get('x-resolved-client-ip'), '203.0.113.42');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('sign-up accepts API Origin, web Origin, and Expo scheme origins and isolates rate limits per forwarded IP', async () => {
  const { connection, collections } = createFakeAuthConnection();
  const auth = createAuth(connection, {
    BETTER_AUTH_SECRET: 'x'.repeat(48),
    BETTER_AUTH_URL: 'https://api.aktunotes.itsansh.xyz',
    NODE_ENV: 'production',
    RESEND_API_KEY: 're_test_123',
    EMAIL_FROM: 'noreply@aktunotes.itsansh.xyz',
    GOOGLE_CLIENT_ID: 'gid',
    GOOGLE_CLIENT_SECRET: 'gsec'
  }, async () => {});

  const ctx = await auth.$context;
  assert.equal(ctx.isTrustedOrigin('https://api.aktunotes.itsansh.xyz'), true);
  assert.equal(ctx.isTrustedOrigin('https://aktunotes.itsansh.xyz'), true);
  assert.equal(ctx.isTrustedOrigin('aktunotes://'), true);
  assert.equal(ctx.isTrustedOrigin('aktunotes://verified'), true);
  assert.equal(ctx.isTrustedOrigin('https://evil.example'), false);

  const server = createApp(connection, auth, { email: true, google: true }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    // Short password triggers 400 validation ONLY after Better Auth's originCheckMiddleware passes;
    // an untrusted origin would fail earlier with 403 INVALID_ORIGIN.
    for (const headers of [
      { Origin: 'https://api.aktunotes.itsansh.xyz', 'X-Forwarded-For': '203.0.113.10' },
      { Origin: 'https://aktunotes.itsansh.xyz', 'X-Forwarded-For': '203.0.113.11' },
      { 'expo-origin': 'aktunotes://', 'X-Forwarded-For': '203.0.113.12' },
      { 'expo-origin': 'aktunotes://verified', 'X-Forwarded-For': '203.0.113.13, 10.0.0.5' }
    ]) {
      const res = await fetch(`${base}/api/auth/sign-up/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ name: 'Test', email: 'student@example.com', password: 'short', callbackURL: 'aktunotes://verified' })
      });
      assert.equal(res.status, 400, `Expected origin check to pass and password validation (400) to run for ${JSON.stringify(headers)}`);
    }

    const rateKeys = (collections.get('rateLimit') || []).map(entry => entry.key);
    assert.ok(rateKeys.includes('203.0.113.10|/sign-up/email'));
    assert.ok(rateKeys.includes('203.0.113.11|/sign-up/email'));
    assert.ok(rateKeys.includes('203.0.113.12|/sign-up/email'));
    assert.ok(!rateKeys.some(key => key.startsWith('no-trusted-ip|')));

    const untrusted = await fetch(`${base}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ name: 'Test', email: 'student@example.com', password: 'short', callbackURL: 'aktunotes://verified' })
    });
    assert.equal(untrusted.status, 403);
    const untrustedBody = await untrusted.json();
    assert.equal(untrustedBody.code, 'INVALID_ORIGIN');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('sign-up sends 1 OTP email, resend sends 1 new OTP invalidating the old one, and verify logs in with no extra email', async () => {
  const { connection } = createFakeAuthConnection();
  const mails = [];
  const auth = createAuth(connection, {
    BETTER_AUTH_SECRET: 'x'.repeat(48),
    BETTER_AUTH_URL: 'https://api.aktunotes.itsansh.xyz',
    NODE_ENV: 'production',
    RESEND_API_KEY: 're_test_123',
    EMAIL_FROM: 'noreply@aktunotes.itsansh.xyz',
    GOOGLE_CLIENT_ID: 'gid',
    GOOGLE_CLIENT_SECRET: 'gsec'
  }, async (mail) => { mails.push(mail); });

  const server = createApp(connection, auth, { email: true, google: true }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const signup = await fetch(`${base}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'expo-origin': 'aktunotes://' },
      body: JSON.stringify({
        name: 'Test Student',
        email: 'otp@example.com',
        password: 'ValidPassword123!',
        callbackURL: 'aktunotes://verified'
      })
    });
    assert.equal(signup.status, 200);
    assert.equal(mails.length, 1);
    assert.equal(mails[0].subject, 'Your AKTU Notes verification code');
    assert.ok(!mails[0].text.includes('/verify-email?token='), 'Expected 6-digit OTP email rather than link');
    const firstOtp = mails[0].text.match(/\b(\d{6})\b/)?.[1];
    assert.ok(firstOtp, 'Expected 6-digit OTP in sign-up email');

    // Resend verification code sends exactly 1 new email with a fresh OTP
    const resend = await fetch(`${base}/api/auth/email-otp/send-verification-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'expo-origin': 'aktunotes://' },
      body: JSON.stringify({ email: 'otp@example.com', type: 'email-verification' })
    });
    assert.equal(resend.status, 200);
    assert.equal(mails.length, 2);
    const secondOtp = mails[1].text.match(/\b(\d{6})\b/)?.[1];
    assert.ok(secondOtp, 'Expected 6-digit OTP in resend email');
    if (secondOtp !== firstOtp) {
      const staleAttempt = await fetch(`${base}/api/auth/email-otp/verify-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'expo-origin': 'aktunotes://' },
        body: JSON.stringify({ email: 'otp@example.com', otp: firstOtp })
      });
      assert.equal(staleAttempt.status, 400);
    }

    // Verify with the latest OTP: logs in automatically and sends no extra emails
    const verify = await fetch(`${base}/api/auth/email-otp/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'expo-origin': 'aktunotes://' },
      body: JSON.stringify({ email: 'otp@example.com', otp: secondOtp })
    });
    assert.equal(verify.status, 200);
    assert.equal(mails.length, 2);
    const verified = await verify.json();
    assert.equal(verified.status, true);
    assert.ok(verified.token, 'Expected session token on verification');
    assert.equal(verified.user.emailVerified, true);
    const cookie = verify.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
    assert.ok(cookie, 'Expected session cookie on verification');

    const me = await fetch(`${base}/api/me`, { headers: { Cookie: cookie } });
    assert.equal(me.status, 200);
    assert.equal((await me.json()).user.email, 'otp@example.com');

    // Forgot password / change password sends a 6-digit reset OTP; resending sends 1 new OTP and invalidates old one
    const forgot = await fetch(`${base}/api/auth/email-otp/request-password-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'expo-origin': 'aktunotes://' },
      body: JSON.stringify({ email: 'otp@example.com' })
    });
    assert.equal(forgot.status, 200);
    assert.equal(mails.length, 3);
    assert.equal(mails[2].subject, 'Your AKTU Notes password reset code');
    const firstResetOtp = mails[2].text.match(/\b(\d{6})\b/)?.[1];
    assert.ok(firstResetOtp, 'Expected 6-digit OTP in password reset email');

    const resendReset = await fetch(`${base}/api/auth/email-otp/request-password-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'expo-origin': 'aktunotes://' },
      body: JSON.stringify({ email: 'otp@example.com' })
    });
    assert.equal(resendReset.status, 200);
    assert.equal(mails.length, 4);
    assert.equal(mails[3].subject, 'Your AKTU Notes password reset code');
    const resetOtp = mails[3].text.match(/\b(\d{6})\b/)?.[1];
    assert.ok(resetOtp, 'Expected 6-digit OTP in resent password reset email');
    if (resetOtp !== firstResetOtp) {
      const staleReset = await fetch(`${base}/api/auth/email-otp/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'expo-origin': 'aktunotes://' },
        body: JSON.stringify({ email: 'otp@example.com', otp: firstResetOtp, password: 'NewValidPassword456!' })
      });
      assert.equal(staleReset.status, 400);
    }

    const reset = await fetch(`${base}/api/auth/email-otp/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'expo-origin': 'aktunotes://' },
      body: JSON.stringify({ email: 'otp@example.com', otp: resetOtp, password: 'NewValidPassword456!' })
    });
    assert.equal(reset.status, 200);

    const revoked = await fetch(`${base}/api/me`, { headers: { Cookie: cookie } });
    assert.equal(revoked.status, 401);

    const oldSignIn = await fetch(`${base}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'expo-origin': 'aktunotes://' },
      body: JSON.stringify({ email: 'otp@example.com', password: 'ValidPassword123!' })
    });
    assert.equal(oldSignIn.status, 401);

    const newSignIn = await fetch(`${base}/api/auth/sign-in/email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'expo-origin': 'aktunotes://' },
      body: JSON.stringify({ email: 'otp@example.com', password: 'NewValidPassword456!' })
    });
    assert.equal(newSignIn.status, 200);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
