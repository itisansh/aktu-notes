import test from 'node:test';
import assert from 'node:assert/strict';
import { LibraryRepository } from '../mobile/services/library-repository.ts';
import { sortMaterialsByMode } from '../mobile/services/material-sorting.ts';
import { sortMaterialsForDisplay } from '../mobile/services/browse-flow.ts';

function createFakeSqlStore() {
  const docs = new Map();
  const bookmarks = new Set();
  let userVersion = 2;

  const docKey = (owner, id, hash) => `${owner}|${id}|${hash}`;
  const bmKey = (owner, id, hash, page) => `${owner}|${id}|${hash}|${page}`;

  const store = {
    async exec(sql) {
      if (/PRAGMA user_version = 2/i.test(sql)) userVersion = 2;
    },
    async transaction(action) {
      await action(store);
    },
    async run(sql, args = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized.startsWith('INSERT INTO documents')) {
        const [owner, id, hash, metadata] = args;
        const k = docKey(owner, id, hash);
        const existing = docs.get(k);
        if (existing) {
          existing.metadata = metadata;
        } else {
          docs.set(k, { owner, id, hash, metadata, offline: 0, page: 1, last_read: 0, saved: 0 });
        }
      } else if (normalized.startsWith('UPDATE documents SET offline=0 WHERE owner=? AND id=? AND hash=?')) {
        const d = docs.get(docKey(args[0], args[1], args[2]));
        if (d) d.offline = 0;
      } else if (normalized.startsWith('UPDATE documents SET offline=0 WHERE owner=? AND id=?')) {
        for (const d of docs.values()) {
          if (d.owner === args[0] && d.id === args[1]) d.offline = 0;
        }
      } else if (normalized.startsWith('UPDATE documents SET offline=1')) {
        const d = docs.get(docKey(args[0], args[1], args[2]));
        if (d) d.offline = 1;
      } else if (normalized.startsWith('UPDATE documents SET saved=?')) {
        const d = docs.get(docKey(args[1], args[2], args[3]));
        if (d) d.saved = args[0];
      } else if (normalized.startsWith('UPDATE documents SET page=?,last_read=?')) {
        const d = docs.get(docKey(args[2], args[3], args[4]));
        if (d) {
          d.page = args[0];
          d.last_read = args[1];
        }
      } else if (normalized.startsWith('UPDATE documents SET last_read = 0')) {
        const d = docs.get(docKey(args[0], args[1], args[2]));
        if (d) d.last_read = 0;
      } else if (normalized.startsWith('INSERT INTO bookmarks')) {
        bookmarks.add(bmKey(args[0], args[1], args[2], args[3]));
      } else if (normalized.startsWith('DELETE FROM bookmarks')) {
        bookmarks.delete(bmKey(args[0], args[1], args[2], args[3]));
      } else if (normalized.startsWith('DELETE FROM documents WHERE owner=?')) {
        for (const [k, d] of docs.entries()) {
          if (d.owner === args[0]) docs.delete(k);
        }
      }
    },
    async all(sql, args = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized === 'PRAGMA user_version') return [{ user_version: userVersion }];
      if (normalized.startsWith('SELECT d.metadata')) {
        const owner = args[0];
        let rows = [...docs.values()].filter(d => d.owner === owner);
        if (normalized.includes('AND d.offline=1')) rows = rows.filter(d => d.offline === 1);
        if (normalized.includes('AND d.saved=1')) rows = rows.filter(d => d.saved === 1);
        if (normalized.includes('AND d.last_read > 0')) rows = rows.filter(d => d.last_read > 0);
        rows.sort((a, b) => b.last_read - a.last_read || a.id.localeCompare(b.id));
        return rows.map(d => {
          const prefix = `${d.owner}|${d.id}|${d.hash}|`;
          const bookmark_count = [...bookmarks].filter(k => k.startsWith(prefix)).length;
          return {
            metadata: d.metadata,
            offline: d.offline,
            page: d.page,
            last_read: d.last_read,
            bookmark_count
          };
        });
      }
      if (normalized.startsWith('SELECT page FROM documents')) {
        const d = docs.get(docKey(args[0], args[1], args[2]));
        return d ? [{ page: d.page }] : [];
      }
      if (normalized.startsWith('SELECT page FROM bookmarks WHERE owner=? AND id=? AND hash=? AND page=?')) {
        return bookmarks.has(bmKey(args[0], args[1], args[2], args[3])) ? [{ page: args[3] }] : [];
      }
      if (normalized.startsWith('SELECT page FROM bookmarks')) {
        const prefix = `${args[0]}|${args[1]}|${args[2]}|`;
        return [...bookmarks]
          .filter(k => k.startsWith(prefix))
          .map(k => ({ page: Number(k.slice(prefix.length)) }))
          .sort((a, b) => a.page - b.page);
      }
      return [];
    }
  };
  return store;
}

const makeReadable = (id, title) => ({
  _id: id.padStart(24, '0'),
  title,
  type: 'notes',
  source: 'Bitwise',
  unit: '1',
  semester: 5,
  branches: ['CSE'],
  syllabusVersion: '2024-25',
  pageCount: 40,
  size: 1024 * 1024,
  contentHash: id.padStart(64, 'a')
});

test('LibraryRepository.dismissRecent hides item from recent list while preserving page, bookmarks, saved, and offline', async () => {
  const repo = new LibraryRepository(createFakeSqlStore());
  await repo.initialize();

  const owner = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  const docA = makeReadable('1', 'DBMS Unit 1');
  const docB = makeReadable('2', 'DAA Unit 1');

  await repo.markOffline(owner, docA);
  await repo.setSaved(owner, docA, true);
  await repo.toggleBookmark(owner, docA, 12);
  await repo.savePage(owner, docA, 14);
  await new Promise(resolve => setTimeout(resolve, 5));
  await repo.savePage(owner, docB, 3);

  const beforeDismiss = await repo.list(owner, 'recent');
  assert.equal(beforeDismiss.length, 2);
  assert.equal(beforeDismiss[0].material._id, docB._id);

  await repo.dismissRecent(owner, docA);

  const afterDismissRecent = await repo.list(owner, 'recent');
  assert.deepEqual(afterDismissRecent.map(d => d.material._id), [docB._id]);

  // All other state preserved intact
  const saved = await repo.list(owner, 'saved');
  assert.equal(saved.length, 1);
  assert.equal(saved[0].material._id, docA._id);
  assert.equal(saved[0].page, 14);
  assert.equal(saved[0].offline, true);
  assert.equal(saved[0].bookmarkCount, 1);
  assert.deepEqual(await repo.bookmarks(owner, docA), [12]);
  assert.equal(await repo.page(owner, docA), 14);

  // Reopening bumps last_read and brings docA back to index 0
  await new Promise(resolve => setTimeout(resolve, 5));
  await repo.savePage(owner, docA, 15);
  const reopenedRecent = await repo.list(owner, 'recent');
  assert.equal(reopenedRecent.length, 2);
  assert.equal(reopenedRecent[0].material._id, docA._id);
  assert.equal(reopenedRecent[0].page, 15);
});

test('sortMaterialsByMode supports default, title, size, and pages without mutating input', () => {
  const items = [
    { _id: '1', title: 'Unit 2 Notes', type: 'notes', unit: '2', size: 5000, pageCount: 20, branches: ['CSE'], semester: 5, source: 'X', syllabusVersion: '2024-25', contentHash: '1'.repeat(64) },
    { _id: '2', title: 'Alpha Intro', type: 'notes', unit: '1', size: 1000, pageCount: 80, branches: ['CSE'], semester: 5, source: 'X', syllabusVersion: '2024-25', contentHash: '2'.repeat(64) },
    { _id: '3', title: 'Unit 10 Review', type: 'notes', unit: '10', size: 3000, pageCount: 45, branches: ['CSE'], semester: 5, source: 'X', syllabusVersion: '2024-25', contentHash: '3'.repeat(64) }
  ];
  const originalIds = items.map(i => i._id);

  assert.deepEqual(
    sortMaterialsByMode(items, 'default').map(i => i._id),
    sortMaterialsForDisplay(items).map(i => i._id)
  );
  assert.deepEqual(
    sortMaterialsByMode(items, 'title').map(i => i.title),
    ['Alpha Intro', 'Unit 2 Notes', 'Unit 10 Review']
  );
  assert.deepEqual(
    sortMaterialsByMode(items, 'size').map(i => i._id),
    ['2', '3', '1']
  );
  assert.deepEqual(
    sortMaterialsByMode(items, 'pages').map(i => i._id),
    ['2', '3', '1']
  );
  assert.deepEqual(items.map(i => i._id), originalIds);
});
