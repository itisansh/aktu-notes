import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOGUE_SWR_MAX_AGE_MS,
  CatalogueSwrStore,
  MAX_CATALOGUE_SWR_ENTRIES
} from '../mobile/services/catalogue-cache-model.ts';

function createFakeSqlStore() {
  const rows = new Map();
  let initialized = false;

  const db = {
    rows,
    async exec(sql) {
      if (sql.includes('CREATE TABLE IF NOT EXISTS catalogue_swr')) {
        initialized = true;
      }
    },
    async first(sql, args = []) {
      assert.equal(initialized, true, 'table must be initialized before first()');
      if (sql.includes('SELECT payload, updated_at FROM catalogue_swr WHERE cache_key = ?')) {
        const key = String(args[0] ?? '');
        return rows.get(key) ?? null;
      }
      throw new Error(`Unexpected first() SQL: ${sql}`);
    },
    async run(sql, args = []) {
      assert.equal(initialized, true, 'table must be initialized before run()');
      if (sql.includes('INSERT INTO catalogue_swr')) {
        const [key, payload, updated_at] = args;
        rows.set(String(key), { payload: String(payload), updated_at: Number(updated_at) });
        return;
      }
      if (sql.includes('DELETE FROM catalogue_swr WHERE cache_key = ?')) {
        rows.delete(String(args[0] ?? ''));
        return;
      }
      if (sql.includes('ORDER BY updated_at DESC LIMIT ?')) {
        const limit = Number(args[0] ?? 0);
        const keep = new Set(
          Array.from(rows.entries())
            .sort((a, b) => b[1].updated_at - a[1].updated_at)
            .slice(0, limit)
            .map(([key]) => key)
        );
        for (const key of Array.from(rows.keys())) {
          if (!keep.has(key)) rows.delete(key);
        }
        return;
      }
      if (sql.trim() === 'DELETE FROM catalogue_swr') {
        rows.clear();
        return;
      }
      throw new Error(`Unexpected run() SQL: ${sql}`);
    }
  };

  return db;
}

test('writes and reads JSON payloads cleanly', async () => {
  const fakeDb = createFakeSqlStore();
  const store = new CatalogueSwrStore(fakeDb);
  const payload = { subjects: [{ _id: 'sub-1', name: 'Maths' }], count: 1 };

  assert.equal(MAX_CATALOGUE_SWR_ENTRIES, 48);
  assert.equal(CATALOGUE_SWR_MAX_AGE_MS, 7 * 24 * 60 * 60 * 1000);

  await store.write('  catalogue:sem1  ', payload, 1000);
  const result = await store.read('catalogue:sem1', 1500);
  assert.deepEqual(result, payload);
  assert.equal(await store.read('   ', 1500), null);
});

test('returns null and evicts expired entries older than maxAgeMs', async () => {
  const fakeDb = createFakeSqlStore();
  const store = new CatalogueSwrStore(fakeDb, { maxAgeMs: 5000 });

  await store.write('stale-key', { ok: true }, 1000);
  assert.deepEqual(await store.read('stale-key', 6000), { ok: true }); // age === maxAgeMs (not expired)
  assert.equal(await store.read('stale-key', 6001), null); // age > maxAgeMs (expired & evicted)
  assert.equal(fakeDb.rows.has('stale-key'), false);
});

test('prunes oldest rows when exceeding maxEntries', async () => {
  const fakeDb = createFakeSqlStore();
  const store = new CatalogueSwrStore(fakeDb, { maxEntries: 3 });

  await store.write('k1', { v: 1 }, 100);
  await store.write('k2', { v: 2 }, 200);
  await store.write('k3', { v: 3 }, 300);
  await store.write('k4', { v: 4 }, 400);

  assert.equal(fakeDb.rows.size, 3);
  assert.equal(await store.read('k1', 400), null);
  assert.deepEqual(await store.read('k2', 400), { v: 2 });
  assert.deepEqual(await store.read('k3', 400), { v: 3 });
  assert.deepEqual(await store.read('k4', 400), { v: 4 });
});

test('returns null safely on corrupt JSON payload', async () => {
  const fakeDb = createFakeSqlStore();
  const store = new CatalogueSwrStore(fakeDb);

  await store.initialize();
  fakeDb.rows.set('corrupt-key', { payload: '{bad-json', updated_at: 1000 });

  const result = await store.read('corrupt-key', 1000);
  assert.equal(result, null);
});

test('clear() wipes all rows', async () => {
  const fakeDb = createFakeSqlStore();
  const store = new CatalogueSwrStore(fakeDb);

  await store.write('a', { x: 1 }, 100);
  await store.write('b', { x: 2 }, 200);
  assert.equal(fakeDb.rows.size, 2);

  await store.clear();
  assert.equal(fakeDb.rows.size, 0);
  assert.equal(await store.read('a', 200), null);
  assert.equal(await store.read('b', 200), null);
});
