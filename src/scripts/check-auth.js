import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { connectDatabase } from '../database/db.js';
import { createAuth } from '../services/auth.service.js';

const { client, db } = await connectDatabase();
// Dedicated test-only database; never touches student accounts or sends mail.
const testDb = client.db(`${db.databaseName}_auth_test`);
const mails = [];
const email = `check-${randomUUID()}@example.invalid`;
const auth = createAuth(testDb, client, { BETTER_AUTH_SECRET: randomUUID() + randomUUID(), APP_URL: 'http://localhost:3000' }, async mail => { mails.push(mail); });
const request = async (path, body, cookie) => auth.handler(new Request(`http://localhost:3000/api/auth${path}`, { method: body ? 'POST' : 'GET', headers: { ...(body ? { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' } : {}), ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }));
let userId;
try {
  let response = await request('/sign-up/email', { name: 'Auth check', email, password: 'Test-only-password-482!', callbackURL: 'aktunotes://verified' });
  assert.equal(response.status, 200);
  userId = (await response.json()).user.id;
  response = await request('/sign-in/email', { email, password: 'Test-only-password-482!' });
  assert.equal(response.status, 403);
  const verificationURL = mails[0].text.split('\n').find(line => line.startsWith('http'));
  assert.ok(verificationURL);
  response = await auth.handler(new Request(verificationURL));
  assert.ok(response.status === 302 || response.status === 200);
  response = await request('/sign-in/email', { email, password: 'Test-only-password-482!' });
  assert.equal(response.status, 200);
  const cookie = response.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  assert.ok(cookie);
  const session = await (await request('/get-session', null, cookie)).json();
  assert.equal(session.user.email, email);
  response = await request('/request-password-reset', { email, redirectTo: 'aktunotes://reset-password' });
  assert.equal(response.status, 200);
  const resetURL = mails.at(-1).text.split('\n').find(line => line.startsWith('http'));
  response = await auth.handler(new Request(resetURL));
  const token = new URL(response.headers.get('location')).searchParams.get('token');
  assert.ok(token);
  response = await request('/reset-password', { token, newPassword: 'Updated-test-password-482!' });
  assert.equal(response.status, 200);
  assert.equal(await (await request('/get-session', null, cookie)).json(), null);
  response = await request('/reset-password', { token, newPassword: 'Updated-test-password-482!' });
  assert.ok(response.status >= 400);
  response = await request('/sign-in/email', { email, password: 'Updated-test-password-482!' });
  assert.equal(response.status, 200);
  const newCookie = response.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  assert.equal((await request('/sign-out', {}, newCookie)).status, 200);
  assert.equal(await (await request('/get-session', null, newCookie)).json(), null);
  console.log('PASS: signup, verification gate, verified login, session, password reset, token replay rejection, session revocation and logout. No email sent.');
} finally {
  // Delete only this run's synthetic account and its associated sessions/accounts.
  if (userId) {
    const { ObjectId } = await import('mongodb');
    const id = new ObjectId(userId);
    await testDb.collection('session').deleteMany({ userId: id });
    await testDb.collection('account').deleteMany({ userId: id });
    await testDb.collection('user').deleteOne({ _id: id, email });
  }
  await client.close();
}
