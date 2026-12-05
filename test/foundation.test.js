import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { databaseConfig } from '../src/db.js';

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
