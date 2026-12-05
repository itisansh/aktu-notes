import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { databaseConfig } from '../src/database/db.js';

test('missing or invalid MongoDB settings fail without exposing credentials', () => {
  assert.throws(() => databaseConfig({}), /MONGODB_URI/);
  assert.throws(() => databaseConfig({ MONGODB_URI: 'secret' }), /MONGODB_URI/);
});
for (const healthy of [true, false]) {
  test(`health endpoint reports database ${healthy ? 'available' : 'unavailable'}`, async () => {
    const db = { command: async () => { if (!healthy) throw new Error('private diagnostic'); return { ok: 1 }; } };
    const server = createApp(db).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/health`);
      assert.equal(response.status, healthy ? 200 : 503);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal((await response.json()).database, healthy ? 'connected' : 'disconnected');
    } finally { await new Promise(resolve => server.close(resolve)); }
  });
}

test('routes enforce validation errors, 404 fallback, and auth middleware', async () => {
  const db = {
    command: async () => ({ ok: 1 }),
    collection: () => ({
      find: () => ({ sort: () => ({ skip: () => ({ limit: () => ({ toArray: async () => [] }) }) }) }),
      countDocuments: async () => 0,
      findOne: async () => null
    })
  };
  const auth = {
    handler: () => {},
    api: {
      getSession: async ({ headers }) =>
        headers.get('x-test-user') ? { user: { id: '1', name: 'A', email: 'a@b.c', emailVerified: true }, session: { id: 's1' } } : null
    }
  };
  const server = createApp(db, auth, { email: true, google: false }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await fetch(`${base}/api/subjects`)).status, 200);
    assert.equal((await fetch(`${base}/api/subjects/invalid`)).status, 400);
    assert.equal((await fetch(`${base}/unknown`)).status, 404);
    assert.equal((await fetch(`${base}/api/me`)).status, 401);
    const meRes = await fetch(`${base}/api/me`, { headers: { 'x-test-user': '1' } });
    assert.equal(meRes.status, 200);
    assert.equal((await meRes.json()).user.email, 'a@b.c');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
