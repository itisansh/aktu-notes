import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MessageChannel, Worker } from 'node:worker_threads';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { testConnection } from './helpers/models.js';
import { getSubjectModel } from '../src/models/subject.model.js';
import { getMaterialModel } from '../src/models/material.model.js';
import { createCatalogueService } from '../src/services/catalogue.service.js';
import { getDriveSyncStatus } from '../src/services/drive-sync.service.js';
import { createCatalogueRateLimiter } from '../src/services/catalogue-rate-limit.service.js';
import { LibraryRepository } from '../mobile/services/library-repository.ts';

function sqlAdapter(db) {
  const adapter = {
    exec: async (sql) => { db.exec(sql); },
    run: async (sql, args = []) => db.prepare(sql).run(...args),
    all: async (sql, args = []) => db.prepare(sql).all(...args),
    transaction: async (action) => {
      db.exec('BEGIN IMMEDIATE');
      try {
        await action(adapter);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
  };
  return adapter;
}

function makeMaterial(id, overrides = {}) {
  return {
    _id: id.repeat(24),
    subjectId: 'a'.repeat(24),
    title: `Material ${id}`,
    source: 'Gateway Classes',
    type: 'notes',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25',
    size: 1024,
    pageCount: 10,
    contentHash: id.repeat(64),
    ...overrides
  };
}

function createMockRes() {
  const headers = new Map();
  let statusCode = 200;
  let body = null;
  return {
    headers,
    get statusCode() { return statusCode; },
    get body() { return body; },
    setHeader(name, value) { headers.set(String(name).toLowerCase(), value); },
    status(code) { statusCode = code; return this; },
    json(payload) { body = payload; return this; }
  };
}

test('LibraryRepository.listReadingProgress returns dismissed item progress while recent excludes it', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const repo = new LibraryRepository(sqlAdapter(db));
    await repo.initialize();
    const owner = '1'.repeat(24);
    const dismissed = makeMaterial('2');
    const active = makeMaterial('3');
    const onPageOne = makeMaterial('4');

    await repo.savePage(owner, dismissed, 4);
    await repo.dismissRecent(owner, dismissed);
    await repo.savePage(owner, active, 2);
    await repo.savePage(owner, onPageOne, 1);

    const recent = await repo.list(owner, 'recent');
    assert.deepEqual(
      recent.map((entry) => entry.material._id).sort(),
      [active._id, onPageOne._id].sort()
    );

    const progress = await repo.listReadingProgress(owner);
    const byId = new Map(progress.map((entry) => [entry.material._id, entry.page]));
    assert.equal(byId.get(dismissed._id), 4);
    assert.equal(byId.get(active._id), 2);
    assert.equal(byId.has(onPageOne._id), false);
    assert.equal(progress.length, 2);
  } finally {
    db.close();
  }
});

test('catalogue.service deduplicates concurrent cache misses (stampede protection)', async () => {
  const connection = testConnection();
  try {
    const Subject = getSubjectModel(connection);
    const Material = getMaterialModel(connection);
    const subj = await Subject.create({
      name: 'Operating Systems',
      code: 'BCS401',
      branches: ['CSE'],
      semester: 4,
      syllabusVersion: '2024-25'
    });
    await Material.create({
      subjectId: subj._id,
      title: 'OS Unit 1 Notes',
      source: 'Gateway Classes',
      type: 'notes',
      unit: 'Unit 1',
      branches: ['CSE'],
      semester: 4,
      syllabusVersion: '2024-25',
      status: 'published',
      storageProvider: 'local',
      filePath: 'os-u1.pdf'
    });

    const origAggregate = Material.aggregate;
    let aggregateCalls = 0;
    Material.aggregate = async (...args) => {
      aggregateCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 25));
      return origAggregate.apply(Material, args);
    };

    const service = createCatalogueService(connection);
    const [first, second] = await Promise.all([
      service.listSources({ branch: 'CSE', semester: '4' }),
      service.listSources({ semester: '4', branch: 'CSE' })
    ]);

    assert.equal(aggregateCalls, 1);
    assert.deepEqual(first, second);
    assert.equal(first.items.length, 1);
    assert.equal(first.items[0].source, 'Gateway Classes');
  } finally {
    await connection.close();
  }
});

test('catalogue.service evicts only the least recently used entry past 256 keys', async () => {
  const connection = testConnection();
  try {
    const Material = getMaterialModel(connection);
    const origAggregate = Material.aggregate;
    let aggregateCalls = 0;
    Material.aggregate = async (...args) => {
      aggregateCalls += 1;
      return origAggregate.apply(Material, args);
    };

    const service = createCatalogueService(connection);
    for (let i = 0; i < 256; i += 1) {
      await service.listSources({ branch: `B${i}` });
    }
    assert.equal(aggregateCalls, 256);

    // Promote B0 to most-recently-used; B1 is now the oldest entry.
    await service.listSources({ branch: 'B0' });
    assert.equal(aggregateCalls, 256);

    // Adding B256 should evict only B1.
    await service.listSources({ branch: 'B256' });
    assert.equal(aggregateCalls, 257);

    // B0, B255, and B256 remain cached.
    await service.listSources({ branch: 'B0' });
    await service.listSources({ branch: 'B255' });
    await service.listSources({ branch: 'B256' });
    assert.equal(aggregateCalls, 257);

    // B1 was evicted, so fetching it triggers a query.
    await service.listSources({ branch: 'B1' });
    assert.equal(aggregateCalls, 258);
  } finally {
    await connection.close();
  }
});

test('catalogue.service getMaterialFile skips sibling PYQ query when includeGuestAccess is false', async () => {
  const connection = testConnection();
  try {
    const Subject = getSubjectModel(connection);
    const Material = getMaterialModel(connection);
    const subj = await Subject.create({
      name: 'Compiler Design',
      code: 'BCS602',
      branches: ['CSE'],
      semester: 6,
      syllabusVersion: '2024-25'
    });
    const pyq = await Material.create({
      subjectId: subj._id,
      title: 'Compiler Design 2024-25 PYQ',
      examSession: '2024-25',
      source: 'AKTU',
      type: 'pyq',
      branches: ['CSE'],
      semester: 6,
      syllabusVersion: '2024-25',
      status: 'published',
      storageProvider: 'local',
      filePath: 'cd-2024.pdf'
    });

    const origFind = Material.find;
    let findCalls = 0;
    Material.find = (...args) => {
      findCalls += 1;
      return origFind.apply(Material, args);
    };

    const service = createCatalogueService(connection);
    const internalDoc = await service.getMaterialFile(String(pyq._id), { includeGuestAccess: false });
    assert.equal(findCalls, 0);
    assert.equal(internalDoc?.filePath, 'cd-2024.pdf');
    assert.equal('guestAccessible' in internalDoc, false);

    const withGuestDoc = await service.getMaterialFile(String(pyq._id));
    assert.equal(findCalls, 1);
    assert.equal(withGuestDoc?.guestAccessible, true);
  } finally {
    await connection.close();
  }
});

test('getDriveSyncStatus computes latestDriveModifiedAt via $group $max without findOne().sort()', async () => {
  const connection = testConnection();
  try {
    const Subject = getSubjectModel(connection);
    const Material = getMaterialModel(connection);
    const subj = await Subject.create({
      name: 'Software Engineering',
      code: 'BCS601',
      branches: ['CSE'],
      semester: 6,
      syllabusVersion: '2024-25'
    });

    // Empty case: no driveModifiedTime yields null.
    const emptyStatus = await getDriveSyncStatus(connection);
    assert.equal(emptyStatus.latestDriveModifiedAt, null);

    // Pick dates where alphabetical Date.toString() order ('Mon' > 'Fri') disagrees with chronology.
    const olderMonday = new Date('2026-12-14T10:00:00.000Z');
    const newerFriday = new Date('2026-12-18T10:00:00.000Z');
    const base = {
      subjectId: subj._id,
      type: 'notes',
      source: 'Gateway Classes',
      branches: ['CSE'],
      semester: 6,
      syllabusVersion: '2024-25'
    };
    await Material.create({
      ...base,
      title: 'SE Older',
      status: 'published',
      storageProvider: 'gdrive',
      driveFileId: 'drv-old',
      driveModifiedTime: olderMonday
    });
    await Material.create({
      ...base,
      title: 'SE Newer',
      status: 'archived',
      storageProvider: 'gdrive',
      driveFileId: 'drv-new',
      driveModifiedTime: newerFriday
    });
    await Material.create({
      ...base,
      title: 'SE Local',
      status: 'draft',
      storageProvider: 'local',
      filePath: 'se-local.pdf'
    });

    const origFind = Material.find;
    const origFindOne = Material.findOne;
    const origAggregate = Material.aggregate;
    let findCalls = 0;
    let findOneCalls = 0;
    let capturedPipeline = null;
    Material.find = (...args) => { findCalls += 1; return origFind.apply(Material, args); };
    Material.findOne = (...args) => { findOneCalls += 1; return origFindOne.apply(Material, args); };
    Material.aggregate = async (pipeline) => {
      capturedPipeline = pipeline;
      return origAggregate.call(Material, pipeline);
    };

    const status = await getDriveSyncStatus(connection);
    assert.equal(findCalls, 0);
    assert.equal(findOneCalls, 0);
    assert.deepEqual(capturedPipeline?.[0]?.$group?.latestDriveModifiedAt, { $max: '$driveModifiedTime' });
    assert.equal(status.latestDriveModifiedAt, newerFriday.toISOString());
    assert.deepEqual(status.materials, {
      total: 3,
      published: 1,
      archived: 1,
      draft: 1,
      gdrive: 2,
      local: 1
    });
  } finally {
    await connection.close();
  }
});

test('catalogue-rate-limit allows up to max, returns 429 with Retry-After on max+1, and resets after windowMs', async () => {
  const windowMs = 80;
  const max = 3;
  const limiter = createCatalogueRateLimiter({ windowMs, max, enforceInTest: true });
  const req = { ip: '203.0.113.10' };

  for (let i = 0; i < max; i += 1) {
    let called = false;
    const res = createMockRes();
    limiter(req, res, () => { called = true; });
    assert.equal(called, true);
    assert.equal(res.statusCode, 200);
  }

  let blockedNext = false;
  const blockedRes = createMockRes();
  limiter(req, blockedRes, () => { blockedNext = true; });
  assert.equal(blockedNext, false);
  assert.equal(blockedRes.statusCode, 429);
  const retryAfter = Number(blockedRes.headers.get('retry-after'));
  assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1);

  await new Promise((resolve) => setTimeout(resolve, windowMs + 30));

  let resetCalled = false;
  const resetRes = createMockRes();
  limiter(req, resetRes, () => { resetCalled = true; });
  assert.equal(resetCalled, true);
  assert.equal(resetRes.statusCode, 200);
});

async function createTwoPagePdf(label) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let p = 1; p <= 2; p += 1) {
    const page = doc.addPage([200, 260]);
    page.drawText(`${label} - Page ${p}`, { x: 24, y: 130, size: 14, font });
  }
  return Buffer.from(await doc.save());
}

test('pyq-preview-worker reuses cached PDF handle on same file and destroys previous handle on file switch', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aktu-pyq-worker-test-'));
  const pdfA = join(dir, 'a.pdf');
  const pdfB = join(dir, 'b.pdf');
  await writeFile(pdfA, await createTwoPagePdf('File A'));
  await writeFile(pdfB, await createTwoPagePdf('File B'));

  const workerScriptUrl = pathToFileURL(fileURLToPath(new URL('../src/services/pyq-preview-worker.js', import.meta.url))).href;
  const realPdfJsUrl = import.meta.resolve('pdfjs-dist/legacy/build/pdf.mjs');
  const { port1: statsReader, port2: statsWriter } = new MessageChannel();

  const harness = `
    import { registerHooks } from 'node:module';
    import { workerData } from 'node:worker_threads';

    const state = { loads: 0, docDestroys: 0, loadingDestroys: 0, events: [] };
    globalThis.__pyqWorkerStats = state;
    workerData.statsPort.on('message', (msg) => {
      if (msg === 'snapshot') {
        workerData.statsPort.postMessage({ ...state, events: [...state.events] });
      }
    });

    const shimUrl = 'data:text/javascript,' + encodeURIComponent(\`
      import * as realPdfJs from \${JSON.stringify(workerData.realPdfJsUrl)};
      export * from \${JSON.stringify(workerData.realPdfJsUrl)};
      export function getDocument(params) {
        const s = globalThis.__pyqWorkerStats;
        const id = ++s.loads;
        s.events.push('load:' + id);
        const loading = realPdfJs.getDocument(params);
        const origLoadingDestroy = loading.destroy?.bind(loading);
        if (origLoadingDestroy) {
          loading.destroy = async () => {
            s.loadingDestroys += 1;
            s.events.push('loadingDestroy:' + id);
            return origLoadingDestroy();
          };
        }
        const wrappedPromise = loading.promise.then((doc) => {
          return new Proxy(doc, {
            get(target, prop) {
              if (prop === 'destroy') {
                return async (...args) => {
                  s.docDestroys += 1;
                  s.events.push('docDestroy:' + id);
                  return target.destroy?.(...args);
                };
              }
              const value = Reflect.get(target, prop, target);
              return typeof value === 'function' ? value.bind(target) : value;
            }
          });
        });
        return new Proxy(loading, {
          get(target, prop) {
            if (prop === 'promise') return wrappedPromise;
            const value = Reflect.get(target, prop, target);
            return typeof value === 'function' ? value.bind(target) : value;
          }
        });
      }
    \`);

    registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier === 'pdfjs-dist/legacy/build/pdf.mjs' && !context.parentURL?.startsWith('data:')) {
          return { url: shimUrl, shortCircuit: true };
        }
        return nextResolve(specifier, context);
      }
    });

    await import(workerData.workerScriptUrl);
  `;

  const worker = new Worker(harness, {
    eval: true,
    workerData: { workerScriptUrl, realPdfJsUrl, statsPort: statsWriter },
    transferList: [statsWriter]
  });

  const render = (path, page) => new Promise((resolve, reject) => {
    const onMessage = (msg) => {
      cleanup();
      if (msg?.error) reject(new Error(`Worker failed rendering ${path} page ${page}`));
      else resolve(Buffer.from(msg.png));
    };
    const onError = (err) => { cleanup(); reject(err); };
    const cleanup = () => {
      worker.off('message', onMessage);
      worker.off('error', onError);
    };
    worker.once('message', onMessage);
    worker.once('error', onError);
    worker.postMessage({ path, page });
  });

  const readStats = () => new Promise((resolve) => {
    statsReader.once('message', resolve);
    statsReader.postMessage('snapshot');
  });

  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

  try {
    const pngA1 = await render(pdfA, 1);
    assert.ok(pngA1.subarray(0, 4).equals(pngSig), 'File A page 1 should be a PNG buffer');
    const afterA1 = await readStats();
    assert.equal(afterA1.loads, 1);
    assert.equal(afterA1.docDestroys, 0);

    // Consecutive page of same file reuses the cached PDF handle.
    const pngA2 = await render(pdfA, 2);
    assert.ok(pngA2.subarray(0, 4).equals(pngSig), 'File A page 2 should be a PNG buffer');
    const afterA2 = await readStats();
    assert.equal(afterA2.loads, 1);
    assert.equal(afterA2.docDestroys, 0);

    // Switching to another file destroys the previous handle before loading the new one.
    const pngB1 = await render(pdfB, 1);
    assert.ok(pngB1.subarray(0, 4).equals(pngSig), 'File B page 1 should be a PNG buffer');
    const afterB1 = await readStats();
    assert.equal(afterB1.loads, 2);
    assert.equal(afterB1.docDestroys, 1);
    assert.ok(afterB1.events.indexOf('docDestroy:1') !== -1);
    assert.ok(afterB1.events.indexOf('docDestroy:1') < afterB1.events.indexOf('load:2'));

    // Consecutive page of File B reuses the new cached handle.
    const pngB2 = await render(pdfB, 2);
    assert.ok(pngB2.subarray(0, 4).equals(pngSig), 'File B page 2 should be a PNG buffer');
    const afterB2 = await readStats();
    assert.equal(afterB2.loads, 2);
    assert.equal(afterB2.docDestroys, 1);
  } finally {
    await worker.terminate();
    statsReader.close();
    await rm(dir, { recursive: true, force: true });
  }
});
