import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { connectDatabase } from '../database/db.js';
import { createAuth } from '../services/auth.service.js';
import { createApp } from '../app.js';
import { verifyPassword } from 'better-auth/crypto';
import { Schema, Types } from 'mongoose';
import { resetVerifiedAccount } from '../services/operator-account.service.js';

const { connection } = await connectDatabase();
// Dedicated test-only database; never touches student accounts or sends mail.
const testDatabaseName = `aktu_auth_test_${randomUUID().replaceAll('-', '').slice(0, 16)}`;
const testConnection = connection.useDb(testDatabaseName, { useCache: true });
// These small models are only for cleaning up synthetic test accounts.
// Better Auth owns the complete authentication schemas.
const cleanupOptions = { autoCreate: false, autoIndex: false, versionKey: false };
const User = testConnection.model('AuthCheckUser', new Schema({ email: String }, cleanupOptions), 'user');
const Session = testConnection.model('AuthCheckSession', new Schema({ userId: Schema.Types.Mixed }, cleanupOptions), 'session');
const Account = testConnection.model('AuthCheckAccount', new Schema({ userId: Schema.Types.Mixed }, cleanupOptions), 'account');
const mails = [];
const email = `check-${randomUUID()}@example.invalid`;
const server = createServer();
let userId;
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const auth = createAuth(testConnection, { BETTER_AUTH_SECRET: randomUUID() + randomUUID(), APP_URL: origin }, async mail => { mails.push(mail); });
  server.on('request', createApp(testConnection, auth, { email: true, google: false }, { env: { APP_URL: origin } }));
  const request = (path, body, cookie) => fetch(`${origin}/api/auth${path}`, { redirect: 'manual', method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json', Origin: origin } : {}), ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.deepEqual(await (await fetch(`${origin}/api/auth-config`)).json(), { email: true, google: false });
  assert.equal((await fetch(`${origin}/api/me`)).status, 401);
  let response = await request('/sign-up/email', { name: 'Auth check', email, password: 'Test-only-password-482!', callbackURL: 'aktunotes://verified' });
  assert.equal(response.status, 200);
  userId = (await response.json()).user.id;
  response = await request('/sign-in/email', { email, password: 'Test-only-password-482!' });
  assert.equal(response.status, 403);
  const otpMatch = mails[0].text.match(/\b(\d{6})\b/);
  assert.ok(otpMatch, 'Expected 6-digit verification code in sign-up email');
  response = await request('/email-otp/verify-email', { email, otp: otpMatch[1] });
  assert.equal(response.status, 200);
  const verifiedPayload = await response.json();
  assert.equal(verifiedPayload.status, true);
  assert.equal(verifiedPayload.user.emailVerified, true);
  response = await request('/sign-in/email', { email, password: 'Test-only-password-482!' });
  assert.equal(response.status, 200);
  const cookie = response.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  assert.ok(cookie);
  const session = await (await request('/get-session', null, cookie)).json();
  assert.equal(session.user.email, email);
  const me = await fetch(`${origin}/api/me`, { headers: { Cookie: cookie } });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.email, email);
  response = await request('/request-password-reset', { email, redirectTo: 'aktunotes://reset-password' });
  assert.equal(response.status, 200);
  const resetURL = mails.at(-1).text.split('\n').find(line => line.startsWith('http'));
  response = await fetch(resetURL, { redirect: 'manual' });
  assert.ok(response.headers.get('location')?.startsWith('aktunotes://reset-password?'));
  const token = new URL(response.headers.get('location')).searchParams.get('token');
  assert.ok(token);
  response = await request('/reset-password', { token, newPassword: 'Updated-test-password-482!' });
  assert.equal(response.status, 200);
  assert.equal(await (await request('/get-session', null, cookie)).json(), null);
  assert.equal((await fetch(`${origin}/api/me`, { headers: { Cookie: cookie } })).status, 401);
  response = await request('/reset-password', { token, newPassword: 'Updated-test-password-482!' });
  assert.ok(response.status >= 400);
  response = await request('/sign-in/email', { email, password: 'Updated-test-password-482!' });
  assert.equal(response.status, 200);
  const newCookie = response.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  assert.equal((await request('/sign-out', {}, newCookie)).status, 200);
  assert.equal(await (await request('/get-session', null, newCookie)).json(), null);
  response = await request('/sign-in/email', { email, password: 'Updated-test-password-482!' });
  assert.equal(response.status, 200);
  const operatorCookie = response.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const operatorUser = await testConnection.db.collection('user').findOne({ email });
  await resetVerifiedAccount(testConnection, operatorUser, { name: 'Auth check', password: 'Operator-updated-password-482!' });
  assert.equal(await (await request('/get-session', null, operatorCookie)).json(), null);
  const changedCredential = await testConnection.db.collection('account').findOne({ userId: operatorUser._id, providerId: 'credential' });
  assert.equal(await verifyPassword({ hash: changedCredential.password, password: 'Updated-test-password-482!' }), false);
  assert.equal((await request('/sign-in/email', { email, password: 'Operator-updated-password-482!' })).status, 200);
  console.log('PASS: operator reset rejects the previous password and revokes existing sessions.');
  console.log('PASS: Express auth routes, signup, verification deep link, verified login, /api/me, reset deep link, token replay rejection, session revocation and logout. No email sent.');
} finally {
  await new Promise(resolve => server.close(resolve));
  // Delete only this run's synthetic account and its associated sessions/accounts.
  const rawUser = await User.findOne({ email }).lean();
  const resolvedId = userId || rawUser?._id?.toString();
  if (resolvedId) {
    const userIds = [
      resolvedId,
      ...(rawUser?._id ? [rawUser._id] : Types.ObjectId.isValid(resolvedId) ? [new Types.ObjectId(resolvedId)] : [])
    ];
    await Session.deleteMany({ userId: { $in: userIds } });
    await Account.deleteMany({ userId: { $in: userIds } });
    await User.deleteOne({ _id: rawUser?._id ?? resolvedId, email });
  }
  if (testConnection.name !== testDatabaseName || !testDatabaseName.startsWith('aktu_auth_test_')) throw Error('Unexpected test database');
  await testConnection.dropDatabase();
  await connection.close();
}
