import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ResultHistoryStore } from '../mobile/services/result-history-model.ts';
import {
  OFFICIAL_ERP_URL,
  OFFICIAL_ONEVIEW_URL,
  parseResultApiError
} from '../mobile/services/result-api-helpers.ts';

function sqlAdapter(db) {
  return {
    exec: async (sql) => {
      db.exec(sql);
    },
    run: async (sql, args = []) => db.prepare(sql).run(...args),
    all: async (sql, args = []) => db.prepare(sql).all(...args)
  };
}

test('ResultHistoryStore persists at most 3 valid recent roll numbers on-device and clears cleanly', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());

  const store = new ResultHistoryStore(sqlAdapter(db));
  await store.saveRecentRoll('123');
  assert.deepEqual(await store.listRecentRolls(), []);

  await store.saveRecentRoll('2400540100001', 1000);
  await store.saveRecentRoll('2400540100002', 2000);
  await store.saveRecentRoll('2400540100003', 3000);
  await store.saveRecentRoll('2400540100004', 4000);

  assert.deepEqual(await store.listRecentRolls(), [
    '2400540100004',
    '2400540100003',
    '2400540100002'
  ]);

  // Re-saving an existing roll moves it to the front without duplicating
  await store.saveRecentRoll('2400540100002', 5000);
  assert.deepEqual(await store.listRecentRolls(), [
    '2400540100002',
    '2400540100004',
    '2400540100003'
  ]);

  await store.clearRecentRolls();
  assert.deepEqual(await store.listRecentRolls(), []);
});

test('parseResultApiError formats 429 retryAfterSeconds, 502 provider down, and official portal URLs', () => {
  const err429 = parseResultApiError(
    429,
    { error: 'RATE_LIMITED', message: 'Too many requests', retryAfterSeconds: 8 },
    'Fallback'
  );
  assert.equal(err429.status, 429);
  assert.equal(err429.code, 'RATE_LIMITED');
  assert.equal(err429.retryAfterSeconds, 8);
  assert.match(err429.message, /8s/);

  const err502 = parseResultApiError(
    502,
    { error: 'PROVIDER_DOWN', message: 'No-DOB provider is down. Try official View Result above.' },
    'Fallback'
  );
  assert.equal(err502.status, 502);
  assert.equal(err502.code, 'PROVIDER_DOWN');

  assert.equal(OFFICIAL_ONEVIEW_URL, 'https://oneview.aktu.ac.in/WebPages/AKTU/OneView.aspx');
  assert.equal(OFFICIAL_ERP_URL, 'https://erp.aktu.ac.in/WebPages/OneView/OneView.aspx');
});
