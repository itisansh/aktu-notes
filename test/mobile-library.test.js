import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { LibraryRepository } from '../mobile/services/library-repository.ts';
import { PrivateDownloads } from '../mobile/services/private-downloads.ts';
import { GUEST_ACCOUNT_ID, isGuestFreeMaterial } from '../mobile/services/types.ts';

const owner = '111111111111111111111111';
const other = '222222222222222222222222';
function sqlAdapter(db) {
  const adapter = {
    exec: async sql => { db.exec(sql); },
    run: async (sql, args = []) => db.prepare(sql).run(...args),
    all: async (sql, args = []) => db.prepare(sql).all(...args),
    transaction: async action => {
      db.exec('BEGIN IMMEDIATE');
      try { await action(adapter); db.exec('COMMIT'); }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    }
  };
  return adapter;
}
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'aktu-private-test-'));
  const database = join(root, 'library.db');
  const db = new DatabaseSync(database);
  const repo = new LibraryRepository(sqlAdapter(db)); await repo.initialize();
  const pdf = await PDFDocument.create(); pdf.addPage(); pdf.addPage();
  const bytes = Buffer.from(await pdf.save());
  const material = { _id: '333333333333333333333333', subjectId: '444444444444444444444444', title: 'Private PDF test', source: 'Automated test', type: 'notes', branches: ['CSE'], semester: 1, syllabusVersion: 'test', size: bytes.length, pageCount: 2, contentHash: createHash('sha256').update(bytes).digest('hex') };
  let mode = 'valid'; let free = 1024 * 1024 * 1024; let calls = 0;
  let began; const started = new Promise(resolve => { began = resolve; });
  const safe = path => { const part = relative(root, resolve(path)); if (!part || part === '..' || part.startsWith(`..${sep}`) || resolve(path) === root) throw Error('Unsafe private file operation'); };
  const port = {
    documents: join(root, 'documents'), cache: join(root, 'cache'),
    exists: path => stat(path).then(() => true, () => false),
    mkdir: path => mkdir(path, { recursive: true }).then(() => {}),
    list: path => readdir(path),
    remove: async path => { safe(path); await rm(path, { recursive: true, force: true }); },
    copy: async (from, to) => { safe(to); await copyFile(from, to); },
    move: async (from, to) => { safe(from); safe(to); await rename(from, to); },
    size: async path => (await stat(path)).size,
    hash: async path => createHash('sha256').update(await readFile(path)).digest('hex'),
    freeSpace: async () => free,
    download: async (_material, destination, signal, progress) => {
      safe(destination); calls++; began();
      await writeFile(destination, mode === 'corrupt' ? Buffer.alloc(bytes.length) : bytes);
      if (mode === 'wait') await new Promise((_, reject) => {
        if (signal.aborted) reject(Error('Cancelled'));
        else signal.addEventListener('abort', () => reject(Error('Cancelled')), { once: true });
      });
      if (mode === 'fail') throw Error('Interrupted connection');
      progress(1);
    }
  };
  const manager = new PrivateDownloads(port, repo, async () => material);
  t.after(async () => {
    db.close();
    if (dirname(root) !== resolve(tmpdir()) || !basename(root).startsWith('aktu-private-test-')) throw Error('Unsafe test cleanup');
    await rm(root, { recursive: true, force: true });
  });
  return { root, database, db, repo, port, manager, material, bytes, started, calls: () => calls, setMode: value => { mode = value; }, setFree: value => { free = value; } };
}

test('verified PDFs persist privately across app restart and open without network calls', async t => {
  const f = await fixture(t);
  const path = await f.manager.save(owner, f.material);
  assert.ok(path.startsWith(f.port.documents));
  assert.deepEqual(await readFile(path), f.bytes);
  assert.equal((await f.manager.list(other)).length, 0);
  const reopened = new DatabaseSync(f.database);
  try {
    const repo = new LibraryRepository(sqlAdapter(reopened)); await repo.initialize();
    const manager = new PrivateDownloads(f.port, repo, async () => { throw Error('Offline access must not use network'); });
    const stored = await manager.list(owner);
    assert.equal(stored.length, 1);
    assert.equal(await manager.readable(owner, stored[0].material, false), path);
    assert.equal(f.calls(), 1);
  } finally { reopened.close(); }
});

test('bad checksum and interrupted downloads never become ready and leave no partial PDF', async t => {
  const f = await fixture(t);
  for (const mode of ['corrupt', 'fail']) {
    f.setMode(mode);
    await assert.rejects(f.manager.save(owner, f.material));
    assert.equal((await f.manager.list(owner)).length, 0);
    assert.deepEqual(await readdir(`${f.port.cache}/aktu-notes/accounts/${owner}`), []);
  }
});

test('low storage is detected before downloading and path/account manipulation is rejected', async t => {
  const f = await fixture(t); f.setFree(0);
  await assert.rejects(f.manager.save(owner, f.material), /storage/);
  assert.equal(f.calls(), 0);
  await assert.rejects(f.manager.clearAccount('../other'), /account/);
  await assert.rejects(f.manager.save(owner, { ...f.material, _id: '../../outside' }), /not ready/);
});

test('sign-out cancels an in-flight download and removes only that account', async t => {
  const f = await fixture(t);
  await f.manager.save(other, f.material);
  f.setMode('wait');
  let started;
  const ready = new Promise(resolve => { started = resolve; });
  const original = f.port.download;
  f.port.download = (...args) => { started(); return original(...args); };
  const pending = f.manager.save(owner, f.material);
  const failure = assert.rejects(pending);
  await ready; await f.manager.clearAccount(owner); await failure;
  assert.equal((await f.repo.list(owner)).length, 0);
  assert.equal((await f.manager.list(other)).length, 1);
  assert.equal(await f.port.exists(`${f.port.documents}/aktu-notes/accounts/${owner}`), false);
});

test('reading positions and bookmarks are account/version-scoped and concurrent writes stay consistent', async t => {
  const f = await fixture(t);
  await Promise.all([f.repo.savePage(owner, f.material, 2), f.repo.toggleBookmark(owner, f.material, 2)]);
  assert.equal(await f.repo.page(owner, f.material), 2);
  assert.deepEqual(await f.repo.bookmarks(owner, f.material), [2]);
  assert.equal(await f.repo.page(other, f.material), 1);
  assert.deepEqual(await f.repo.bookmarks(other, f.material), []);
  const newer = { ...f.material, contentHash: 'a'.repeat(64) };
  assert.equal(await f.repo.page(owner, newer), 1);
  await Promise.all([f.repo.toggleBookmark(owner, f.material, 1), f.repo.toggleBookmark(owner, f.material, 1)]);
  assert.deepEqual(await f.repo.bookmarks(owner, f.material), [2]);
  await f.repo.clearAccount(owner);
  assert.deepEqual(await f.repo.bookmarks(owner, f.material), []);
});

test('guest access helper allows only unit 1 notes/handwritten and isolates guest cache', async t => {
  const f = await fixture(t);
  assert.equal(isGuestFreeMaterial({ type: 'notes', unit: '1' }), true);
  assert.equal(isGuestFreeMaterial({ type: 'handwritten', unit: 'U1' }), true);
  assert.equal(isGuestFreeMaterial({ type: 'notes', unit: '2' }), false);
  assert.equal(isGuestFreeMaterial({ type: 'notes', unit: 'ALL' }), false);
  assert.equal(isGuestFreeMaterial({ type: 'pyq', unit: '1' }), false);
  assert.equal(isGuestFreeMaterial({ type: 'syllabus', unit: '1' }), false);

  const guestPath = await f.manager.readable(GUEST_ACCOUNT_ID, { ...f.material, unit: '1' }, true);
  assert.ok(guestPath.startsWith(f.port.cache));
  assert.equal((await f.manager.list(owner)).length, 0);
});
