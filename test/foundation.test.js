import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { databaseConfig } from '../src/database/db.js';
import { errorHandler } from '../src/middlewares/error.middleware.js';
import { createAuthController } from '../src/controllers/auth.controller.js';
import { Subject, SUBJECT_COLLECTION, getSubjectModel } from '../src/models/subject.model.js';
import { Material, MATERIAL_COLLECTION, getMaterialModel } from '../src/models/material.model.js';
import { testConnection } from './helpers/models.js';

test('exported Mongoose models bind to default connection and support isolated connections', () => {
  assert.equal(Subject.modelName, 'Subject');
  assert.equal(Subject.collection.collectionName, SUBJECT_COLLECTION);
  assert.equal(Subject.db, mongoose.connection);
  assert.equal(getSubjectModel(), Subject);
  assert.equal(getSubjectModel(mongoose.connection), Subject);

  assert.equal(Material.modelName, 'Material');
  assert.equal(Material.collection.collectionName, MATERIAL_COLLECTION);
  assert.equal(Material.db, mongoose.connection);
  assert.equal(getMaterialModel(), Material);
  assert.equal(getMaterialModel(mongoose.connection), Material);

  const isolated = testConnection();
  assert.notEqual(getSubjectModel(isolated), Subject);
  assert.notEqual(getMaterialModel(isolated), Material);
});

test('missing or invalid MongoDB settings fail without exposing credentials', () => {
  assert.throws(() => databaseConfig({}), /MONGODB_URI/);
  assert.throws(() => databaseConfig({ MONGODB_URI: 'secret' }), /MONGODB_URI/);
});
for (const healthy of [true, false]) {
  test(`health endpoint reports database ${healthy ? 'available' : 'unavailable'}`, async () => {
    const connection = testConnection();
    connection.db.command = async () => { if (!healthy) throw new Error('private diagnostic'); return { ok: 1 }; };
    const server = createApp(connection).listen(0, '127.0.0.1');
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
  const connection = testConnection();
  const auth = {
    handler: () => {},
    api: {
      getSession: async ({ headers }) =>
        headers.get('x-test-user') ? { user: { id: '1', name: 'A', email: 'a@b.c', emailVerified: true }, session: { id: 's1' } } : null
    }
  };
  const server = createApp(connection, auth, { email: true, google: false }).listen(0, '127.0.0.1');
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

    const statusRes = await fetch(`${base}/api/result/health`);
    assert.equal(statusRes.status, 200);
    assert.deepEqual(await statusRes.json(), {
      official: 'unknown',
      noDobProvider: 'not-configured',
      providerUrlConfigured: false
    });
    assert.equal(
      (
        await fetch(`${base}/api/result/no-dob`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rollNo: 'bad' })
        })
      ).status,
      400
    );
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('errorHandler handles non-object errors and headersSent safely, and getCurrentUser guards missing user', () => {
  let nextErr = null;
  const sentRes = { headersSent: true, status() { throw new Error('should not write'); } };
  errorHandler(new Error('late'), {}, sentRes, err => { nextErr = err; });
  assert.equal(nextErr?.message, 'late');

  let statusCode;
  let body;
  const jsonRes = {
    headersSent: false,
    status(code) { statusCode = code; return this; },
    json(payload) { body = payload; }
  };
  errorHandler(null, {}, jsonRes, () => {});
  assert.equal(statusCode, 500);
  assert.deepEqual(body, { error: 'Unable to complete request' });

  const ctrl = createAuthController({ handler: () => {} });
  const headers = {};
  let meStatus;
  let meBody;
  ctrl.getCurrentUser(
    {},
    {
      set(k, v) { headers[k] = v; },
      status(code) { meStatus = code; return this; },
      json(payload) { meBody = payload; }
    }
  );
  assert.equal(headers['Cache-Control'], 'no-store');
  assert.equal(meStatus, 401);
  assert.deepEqual(meBody, { error: 'Sign in required' });
});
