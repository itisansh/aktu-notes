import assert from 'node:assert/strict';
import { connectDatabase } from '../database/db.js';
import { createApp } from '../app.js';

const { connection } = await connectDatabase();
const server = createApp(connection).listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
try {
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const path of ['/api/subjects', '/api/materials', '/api/subjects?branch=CSE&semester=5', '/api/materials?q=database']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.ok(Array.isArray(body.items));
    assert.equal(typeof body.total, 'number');
    console.log(`${path}: OK`);
  }
  for (const path of ['/api/subjects/invalid', '/api/materials?status=draft', '/api/subjects?limit=1000']) {
    assert.equal((await fetch(base + path)).status, 400);
  }
  assert.equal((await fetch(base + '/api/materials', { method: 'POST' })).status, 404);
  console.log('Invalid requests rejected; public writes unavailable. No data changed.');
} finally {
  await new Promise(resolve => server.close(resolve));
  await connection.close();
}
