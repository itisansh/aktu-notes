import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { LibraryRepository } from '../mobile/services/library-repository.ts';
import {
  MAX_READER_CACHE_BYTES,
  MAX_READER_CACHE_FILES,
  PrivateDownloads,
  READER_CACHE_META_FILE
} from '../mobile/services/private-downloads.ts';
import { newGuestOwner } from '../mobile/services/guest-session.ts';
import { GUEST_ACCOUNT_ID, documentName } from '../mobile/services/types.ts';

const owner = '111111111111111111111111';
const other = '222222222222222222222222';
const subjectId = '444444444444444444444444';

function hexId(index) {
  return (index + 100).toString(16).padStart(24, '0');
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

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

function accountCacheDir(port, account) {
  return `${port.cache}/aktu-notes/accounts/${account}`;
}

function accountDocsDir(port, account) {
  return `${port.documents}/aktu-notes/accounts/${account}`;
}

async function listPdfs(dir) {
  try {
    const names = await readdir(dir);
    return names.filter(name => name.endsWith('.pdf')).sort();
  } catch {
    return [];
  }
}

async function createBasePdf() {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  return Buffer.from(await pdf.save());
}

function makeMaterial(index, basePdf, overrides = {}) {
  const bytes = Buffer.concat([basePdf, Buffer.from(`\n% material-${index}\n`)]);
  const contentHash = overrides.contentHash ?? sha256(bytes);
  const size = overrides.size ?? bytes.length;
  const material = {
    _id: overrides._id ?? hexId(index),
    subjectId,
    title: overrides.title ?? `Cache Test PDF ${index}`,
    source: 'Automated test',
    type: 'notes',
    branches: ['CSE'],
    semester: 1,
    syllabusVersion: 'test',
    size,
    pageCount: 1,
    contentHash
  };
  return { material, bytes, fileName: documentName(material) };
}

async function fixture(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'aktu-cache-test-'));
  const database = join(root, 'library.db');
  const db = new DatabaseSync(database);
  const repo = new LibraryRepository(sqlAdapter(db));
  await repo.initialize();

  const basePdf = await createBasePdf();
  const payloadById = new Map();
  const simulatedSizeByFile = new Map();
  const simulatedHashByFile = new Map();
  const downloadCounts = new Map();
  let totalCalls = 0;
  let free = 1024 * 1024 * 1024;
  let readMetaCalls = 0;
  let writeMetaCalls = 0;

  const safe = path => {
    const part = relative(root, resolve(path));
    if (!part || part === '..' || part.startsWith(`..${sep}`) || resolve(path) === root) {
      throw Error(`Unsafe private file operation: ${path}`);
    }
  };

  const port = {
    documents: join(root, 'documents'),
    cache: join(root, 'cache'),
    exists: path => stat(path).then(() => true, () => false),
    mkdir: path => mkdir(path, { recursive: true }).then(() => {}),
    list: path => readdir(path),
    remove: async path => { safe(path); await rm(path, { recursive: true, force: true }); },
    copy: async (from, to) => { safe(to); await copyFile(from, to); },
    move: async (from, to) => { safe(from); safe(to); await rename(from, to); },
    size: async path => {
      const name = basename(path).replace(/\.part$/, '');
      if (simulatedSizeByFile.has(name)) return simulatedSizeByFile.get(name);
      return (await stat(path)).size;
    },
    hash: async path => {
      const name = basename(path).replace(/\.part$/, '');
      if (simulatedHashByFile.has(name)) return simulatedHashByFile.get(name);
      return sha256(await readFile(path));
    },
    freeSpace: async () => free,
    download: async (material, destination, _signal, progress) => {
      safe(destination);
      totalCalls++;
      downloadCounts.set(material._id, (downloadCounts.get(material._id) || 0) + 1);
      const entry = payloadById.get(material._id);
      if (!entry) throw Error(`Missing fixture payload for ${material._id}`);
      await writeFile(destination, entry.bytes);
      progress(1);
    }
  };

  if (options.withMetaPersistence !== false) {
    port.readText = async path => {
      readMetaCalls++;
      return readFile(path, 'utf8');
    };
    port.writeText = async (path, content) => {
      safe(path);
      writeMetaCalls++;
      await writeFile(path, content, 'utf8');
    };
  }

  const fresh = async id => {
    const entry = payloadById.get(id);
    if (!entry) throw Error(`Unexpected network lookup for ${id}`);
    return entry.material;
  };

  const register = (index, overrides = {}) => {
    const item = makeMaterial(index, basePdf, overrides);
    payloadById.set(item.material._id, item);
    if (overrides.simulatedSize !== undefined) {
      simulatedSizeByFile.set(item.fileName, overrides.simulatedSize);
    }
    if (overrides.simulatedHash !== undefined) {
      simulatedHashByFile.set(item.fileName, overrides.simulatedHash);
    }
    return item;
  };

  const manager = new PrivateDownloads(port, repo, fresh);

  t.after(async () => {
    db.close();
    if (dirname(root) !== resolve(tmpdir()) || !basename(root).startsWith('aktu-cache-test-')) {
      throw Error('Unsafe test cleanup');
    }
    await rm(root, { recursive: true, force: true });
  });

  return {
    root,
    database,
    db,
    repo,
    port,
    manager,
    fresh,
    basePdf,
    register,
    simulatedSizeByFile,
    simulatedHashByFile,
    totalCalls: () => totalCalls,
    callsFor: id => downloadCounts.get(id) || 0,
    readMetaCalls: () => readMetaCalls,
    writeMetaCalls: () => writeMetaCalls,
    setFree: value => { free = value; }
  };
}

test('cache limits match expected defaults', () => {
  assert.equal(MAX_READER_CACHE_FILES, 6);
  assert.equal(MAX_READER_CACHE_BYTES, 60 * 1024 * 1024);
  assert.equal(READER_CACHE_META_FILE, '.reader-cache.json');
});

test('release() retains the cached PDF for instant reopen with zero re-download', async t => {
  const f = await fixture(t);
  const { material, bytes, fileName } = f.register(1);

  const firstPath = await f.manager.readable(owner, material, true);
  assert.ok(firstPath.startsWith(f.port.cache));
  assert.equal(f.totalCalls(), 1);
  assert.deepEqual(await readFile(firstPath), bytes);

  await f.manager.release(owner, material);
  assert.equal(await f.port.exists(firstPath), true);
  assert.deepEqual(await listPdfs(accountCacheDir(f.port, owner)), [fileName]);

  // Reopen online and offline — both must hit cache with zero extra downloads.
  const secondPath = await f.manager.readable(owner, material, true);
  assert.equal(secondPath, firstPath);
  assert.equal(f.totalCalls(), 1);

  await f.manager.release(owner, material);
  const offlinePath = await f.manager.readable(owner, material, false);
  assert.equal(offlinePath, firstPath);
  assert.equal(f.totalCalls(), 1);
});

test('evicts least-recently-used PDFs once count exceeds MAX_READER_CACHE_FILES (6)', async t => {
  const f = await fixture(t);
  const items = Array.from({ length: 8 }, (_, i) => f.register(i + 1));
  const cacheDir = accountCacheDir(f.port, owner);

  for (let i = 0; i < MAX_READER_CACHE_FILES; i++) {
    await f.manager.readable(owner, items[i].material, true);
    await f.manager.release(owner, items[i].material);
  }
  assert.equal((await listPdfs(cacheDir)).length, 6);

  // Opening item 7 evicts item 1 (oldest).
  await f.manager.readable(owner, items[6].material, true);
  await f.manager.release(owner, items[6].material);
  assert.deepEqual(
    await listPdfs(cacheDir),
    items.slice(1, 7).map(item => item.fileName).sort()
  );
  assert.equal(await f.port.exists(`${cacheDir}/${items[0].fileName}`), false);

  // Opening item 8 evicts item 2.
  await f.manager.readable(owner, items[7].material, true);
  await f.manager.release(owner, items[7].material);
  assert.deepEqual(
    await listPdfs(cacheDir),
    items.slice(2, 8).map(item => item.fileName).sort()
  );
  assert.equal(await f.port.exists(`${cacheDir}/${items[1].fileName}`), false);

  const meta = JSON.parse(await readFile(`${cacheDir}/${READER_CACHE_META_FILE}`, 'utf8'));
  assert.equal(Object.keys(meta.entries).length, 6);
  assert.equal(meta.entries[items[0].fileName], undefined);
  assert.equal(meta.entries[items[1].fileName], undefined);
});

test('cache hit promotion via readable() keeps hot PDFs alive while evicting older unread PDFs', async t => {
  const f = await fixture(t);
  const items = Array.from({ length: 7 }, (_, i) => f.register(i + 1));
  const cacheDir = accountCacheDir(f.port, owner);

  for (let i = 0; i < MAX_READER_CACHE_FILES; i++) {
    await f.manager.readable(owner, items[i].material, true);
    await f.manager.release(owner, items[i].material);
  }

  // Hit item 1 (no re-download) so it becomes MRU; item 2 is now LRU.
  const hitPath = await f.manager.readable(owner, items[0].material, true);
  assert.equal(f.callsFor(items[0].material._id), 1);
  assert.equal(await f.port.exists(hitPath), true);
  await f.manager.release(owner, items[0].material);

  // Open item 7 -> must evict item 2, keeping item 1 alive.
  await f.manager.readable(owner, items[6].material, true);
  await f.manager.release(owner, items[6].material);

  assert.equal(await f.port.exists(`${cacheDir}/${items[0].fileName}`), true);
  assert.equal(await f.port.exists(`${cacheDir}/${items[1].fileName}`), false);

  // Hot item 1 still opens offline with zero re-download.
  const reopened = await f.manager.readable(owner, items[0].material, false);
  assert.equal(reopened, hitPath);
  assert.equal(f.callsFor(items[0].material._id), 1);

  // Evicted item 2 cannot open offline.
  await assert.rejects(f.manager.readable(owner, items[1].material, false), /not downloaded/);
});

test('evicts inactive entries before active ones, and still enforces cap if all remain un-released', async t => {
  const f = await fixture(t);
  const items = Array.from({ length: 8 }, (_, i) => f.register(i + 1));
  const cacheDir = accountCacheDir(f.port, owner);

  // Item 1 remains active (never released); items 2..6 are released.
  await f.manager.readable(owner, items[0].material, true);
  for (let i = 1; i < 6; i++) {
    await f.manager.readable(owner, items[i].material, true);
    await f.manager.release(owner, items[i].material);
  }

  // Adding item 7 should evict item 2 (oldest inactive) rather than active item 1.
  await f.manager.readable(owner, items[6].material, true);
  assert.equal(await f.port.exists(`${cacheDir}/${items[0].fileName}`), true);
  assert.equal(await f.port.exists(`${cacheDir}/${items[1].fileName}`), false);

  // Keep item 7 active and mark remaining ones active too; adding item 8 falls back to pass 2.
  for (let i = 2; i < 7; i++) {
    await f.manager.readable(owner, items[i].material, true);
  }
  await f.manager.readable(owner, items[7].material, true);
  assert.equal((await listPdfs(cacheDir)).length, MAX_READER_CACHE_FILES);
  assert.equal(await f.port.exists(`${cacheDir}/${items[0].fileName}`), false);
  assert.equal(await f.port.exists(`${cacheDir}/${items[7].fileName}`), true);
});

test('evicts least-recently-used PDFs once total bytes exceed MAX_READER_CACHE_BYTES (60 MB)', async t => {
  const f = await fixture(t);
  const size22Mb = 22 * 1024 * 1024;
  const items = [1, 2, 3, 4].map(i =>
    f.register(i, { size: size22Mb, simulatedSize: size22Mb })
  );
  const cacheDir = accountCacheDir(f.port, owner);

  await f.manager.readable(owner, items[0].material, true);
  await f.manager.release(owner, items[0].material);
  await f.manager.readable(owner, items[1].material, true);
  await f.manager.release(owner, items[1].material);
  assert.equal((await listPdfs(cacheDir)).length, 2); // 44 MB <= 60 MB

  // Third 22 MB PDF pushes total to 66 MB > 60 MB -> evicts item 1.
  await f.manager.readable(owner, items[2].material, true);
  await f.manager.release(owner, items[2].material);
  assert.deepEqual(
    await listPdfs(cacheDir),
    [items[1].fileName, items[2].fileName].sort()
  );

  // Promote item 2, then open item 4 -> evicts item 3, keeps item 2 and item 4.
  await f.manager.readable(owner, items[1].material, false);
  await f.manager.release(owner, items[1].material);
  await f.manager.readable(owner, items[3].material, true);
  await f.manager.release(owner, items[3].material);
  assert.deepEqual(
    await listPdfs(cacheDir),
    [items[1].fileName, items[3].fileName].sort()
  );
});

test('solo cached file exceeding MAX_READER_CACHE_BYTES (60 MB) is evicted in pass 3', async t => {
  const f = await fixture(t);
  const cacheDir = accountCacheDir(f.port, owner);
  await mkdir(cacheDir, { recursive: true });

  const soloName = `${hexId(99)}-${'a'.repeat(64)}.pdf`;
  const soloPath = `${cacheDir}/${soloName}`;
  await writeFile(soloPath, f.basePdf);
  f.simulatedSizeByFile.set(soloName, MAX_READER_CACHE_BYTES + 5 * 1024 * 1024);

  const evicted = await f.manager.pruneReaderCache(owner, soloName);
  assert.deepEqual(evicted, [soloName]);
  assert.equal(await f.port.exists(soloPath), false);
  assert.equal(await f.port.exists(`${cacheDir}/${READER_CACHE_META_FILE}`), false);
});

test('initialize() removes orphaned .pdf.part files while keeping valid cached PDFs and pruning excess', async t => {
  const f = await fixture(t);
  const cacheDir = accountCacheDir(f.port, owner);
  const docsDir = accountDocsDir(f.port, owner);
  await mkdir(cacheDir, { recursive: true });
  await mkdir(docsDir, { recursive: true });

  const items = Array.from({ length: 7 }, (_, i) => f.register(i + 1));
  const entries = {};
  for (let i = 0; i < items.length; i++) {
    await writeFile(`${cacheDir}/${items[i].fileName}`, items[i].bytes);
    entries[items[i].fileName] = i + 1;
  }
  await writeFile(`${cacheDir}/${READER_CACHE_META_FILE}`, JSON.stringify({ seq: 7, entries }));

  // Orphaned .part files matching PART_FILE_RE in both cache and permanent dirs.
  const cachePart1 = `${hexId(50)}-${'b'.repeat(64)}.pdf.part`;
  const cachePart2 = `${hexId(51)}-${'c'.repeat(64)}.pdf.part`;
  const docsPart = `${hexId(52)}-${'d'.repeat(64)}.pdf.part`;
  await writeFile(`${cacheDir}/${cachePart1}`, 'partial-1');
  await writeFile(`${cacheDir}/${cachePart2}`, 'partial-2');
  await writeFile(`${docsDir}/${docsPart}`, 'partial-doc');

  await f.manager.initialize(owner);

  assert.equal(await f.port.exists(`${cacheDir}/${cachePart1}`), false);
  assert.equal(await f.port.exists(`${cacheDir}/${cachePart2}`), false);
  assert.equal(await f.port.exists(`${docsDir}/${docsPart}`), false);

  // Oldest cached PDF (item 1) pruned; items 2..7 kept intact.
  assert.equal(await f.port.exists(`${cacheDir}/${items[0].fileName}`), false);
  assert.deepEqual(
    await listPdfs(cacheDir),
    items.slice(1, 7).map(item => item.fileName).sort()
  );

  // Remaining valid cached PDF opens offline with zero network calls.
  const opened = await f.manager.readable(owner, items[1].material, false);
  assert.equal(opened, `${cacheDir}/${items[1].fileName}`);
  assert.equal(f.totalCalls(), 0);
});

test('LRU order persists across simulated restart via optional readText/writeText', async t => {
  const f = await fixture(t);
  const items = Array.from({ length: 7 }, (_, i) => f.register(i + 1));
  const cacheDir = accountCacheDir(f.port, owner);

  for (let i = 0; i < MAX_READER_CACHE_FILES; i++) {
    await f.manager.readable(owner, items[i].material, true);
    await f.manager.release(owner, items[i].material);
  }
  // Promote item 1 so item 2 becomes LRU before restart.
  await f.manager.readable(owner, items[0].material, false);
  await f.manager.release(owner, items[0].material);
  assert.ok(f.writeMetaCalls() > 0);

  // Simulate app restart with a fresh manager and reopened DB sharing only persisted files.
  const reopenedDb = new DatabaseSync(f.database);
  try {
    const restartedRepo = new LibraryRepository(sqlAdapter(reopenedDb));
    await restartedRepo.initialize();
    const restarted = new PrivateDownloads(f.port, restartedRepo, f.fresh);
    const readsBefore = f.readMetaCalls();

    await restarted.readable(owner, items[6].material, true);
    await restarted.release(owner, items[6].material);
    assert.ok(f.readMetaCalls() > readsBefore);

    assert.equal(await f.port.exists(`${cacheDir}/${items[0].fileName}`), true);
    assert.equal(await f.port.exists(`${cacheDir}/${items[1].fileName}`), false);
    assert.equal(await f.port.exists(`${cacheDir}/${items[6].fileName}`), true);
  } finally {
    reopenedDb.close();
  }
});

test('recovers gracefully from corrupt .reader-cache.json metadata and without readText/writeText', async t => {
  const f = await fixture(t);
  const { material, bytes, fileName } = f.register(1);
  const cacheDir = accountCacheDir(f.port, owner);
  const metaPath = `${cacheDir}/${READER_CACHE_META_FILE}`;
  await mkdir(cacheDir, { recursive: true });
  await writeFile(`${cacheDir}/${fileName}`, bytes);

  const corruptPayloads = [
    '{not valid json',
    '["unexpected-array"]',
    JSON.stringify({ seq: 'bad', entries: { 'invalid.pdf': 1, [fileName]: -5 } })
  ];

  for (const payload of corruptPayloads) {
    await writeFile(metaPath, payload, 'utf8');
    const freshManager = new PrivateDownloads(f.port, f.repo, f.fresh);
    const path = await freshManager.readable(owner, material, false);
    assert.equal(path, `${cacheDir}/${fileName}`);
    await freshManager.release(owner, material);
    const healed = JSON.parse(await readFile(metaPath, 'utf8'));
    assert.equal(typeof healed.seq, 'number');
    assert.ok(healed.seq > 0);
    assert.equal(typeof healed.entries[fileName], 'number');
    assert.equal(healed.entries['invalid.pdf'], undefined);
  }

  // Adapter without optional readText/writeText works cleanly.
  const minimal = await fixture(t, { withMetaPersistence: false });
  const item = minimal.register(2);
  const cachedPath = await minimal.manager.readable(owner, item.material, true);
  await minimal.manager.release(owner, item.material);
  assert.equal(await minimal.manager.readable(owner, item.material, false), cachedPath);
  assert.equal(minimal.totalCalls(), 1);
});

test('clearAccount(), retireGuestSession(), and clearGuestSessions() wipe only targeted caches', async t => {
  const f = await fixture(t);
  const { material } = f.register(1);
  const guestA = newGuestOwner();
  const guestB = newGuestOwner();
  const orphanGuest = newGuestOwner();

  for (const id of [owner, other, guestA, guestB, GUEST_ACCOUNT_ID]) {
    await f.manager.readable(id, material, true);
    await f.manager.release(id, material);
    assert.equal((await listPdfs(accountCacheDir(f.port, id))).length, 1);
  }
  await mkdir(accountCacheDir(f.port, orphanGuest), { recursive: true });
  await writeFile(`${accountCacheDir(f.port, orphanGuest)}/leftover.pdf.part`, 'x');

  // clearAccount wipes owner immediately without touching other or guests.
  await f.manager.clearAccount(owner);
  assert.equal(await f.port.exists(accountCacheDir(f.port, owner)), false);
  assert.equal(await f.port.exists(accountDocsDir(f.port, owner)), false);
  for (const id of [other, guestA, guestB, GUEST_ACCOUNT_ID]) {
    assert.equal((await listPdfs(accountCacheDir(f.port, id))).length, 1);
  }

  // retireGuestSession wipes guestA immediately without touching other or remaining guests.
  await f.manager.retireGuestSession(guestA);
  assert.equal(await f.port.exists(accountCacheDir(f.port, guestA)), false);
  await assert.rejects(f.manager.readable(guestA, material, true), /cancelled/);
  for (const id of [other, guestB, GUEST_ACCOUNT_ID]) {
    assert.equal((await listPdfs(accountCacheDir(f.port, id))).length, 1);
  }

  // clearGuestSessions wipes all guest caches (including legacy and orphan) without touching signed-in other.
  await f.manager.clearGuestSessions();
  for (const id of [guestB, GUEST_ACCOUNT_ID, orphanGuest]) {
    assert.equal(await f.port.exists(accountCacheDir(f.port, id)), false);
    assert.equal(await f.port.exists(accountDocsDir(f.port, id)), false);
  }
  const callsBefore = f.totalCalls();
  assert.equal((await listPdfs(accountCacheDir(f.port, other))).length, 1);
  const otherPath = await f.manager.readable(other, material, false);
  assert.ok(otherPath.startsWith(accountCacheDir(f.port, other)));
  assert.equal(f.totalCalls(), callsBefore);
});

test('corrupted or modified cached PDFs fail size/SHA-256 verification and re-download cleanly', async t => {
  const f = await fixture(t);
  const { material, bytes, fileName } = f.register(1);
  const cacheDir = accountCacheDir(f.port, owner);

  const cachedPath = await f.manager.readable(owner, material, true);
  await f.manager.release(owner, material);
  assert.equal(f.callsFor(material._id), 1);

  // Case 1: same size, flipped byte (SHA-256 mismatch) -> re-downloads cleanly online.
  const tampered = Buffer.from(bytes);
  tampered[tampered.length - 2] = tampered[tampered.length - 2] ^ 0xff;
  assert.equal(tampered.length, bytes.length);
  await writeFile(cachedPath, tampered);

  const healedPath = await f.manager.readable(owner, material, true);
  assert.equal(healedPath, cachedPath);
  assert.equal(f.callsFor(material._id), 2);
  assert.deepEqual(await readFile(cachedPath), bytes);

  // Case 2: truncated file (size mismatch) -> evicts corrupt entry offline, then re-downloads online.
  await writeFile(cachedPath, bytes.subarray(0, Math.floor(bytes.length / 2)));
  await assert.rejects(f.manager.readable(owner, material, false), /not downloaded/);
  assert.equal(await f.port.exists(cachedPath), false);
  const metaAfterEvict = await f.port.exists(`${cacheDir}/${READER_CACHE_META_FILE}`)
    ? JSON.parse(await readFile(`${cacheDir}/${READER_CACHE_META_FILE}`, 'utf8'))
    : { entries: {} };
  assert.equal(metaAfterEvict.entries[fileName], undefined);

  const redownloadedPath = await f.manager.readable(owner, material, true);
  assert.equal(redownloadedPath, cachedPath);
  assert.equal(f.callsFor(material._id), 3);
  assert.deepEqual(await readFile(cachedPath), bytes);
});

test('save() removes reader cache by default and retains it when keepReaderCache is true', async t => {
  const f = await fixture(t);
  const first = f.register(1);
  const second = f.register(2);
  const cacheDir = accountCacheDir(f.port, owner);

  await f.manager.save(owner, first.material);
  assert.equal(await f.port.exists(`${cacheDir}/${first.fileName}`), false);
  assert.equal((await f.manager.list(owner)).length, 1);

  await f.manager.save(owner, second.material, () => {}, true);
  assert.equal(await f.port.exists(`${cacheDir}/${second.fileName}`), true);
  assert.equal((await f.manager.list(owner)).length, 2);
});
