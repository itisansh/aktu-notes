import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { createApp } from '../src/app.js';
import { importMaterials } from '../src/services/material-import.service.js';
import { testConnection } from './helpers/models.js';
import { LibraryRepository } from '../mobile/services/library-repository.ts';
import { PrivateDownloads } from '../mobile/services/private-downloads.ts';
import {
  enterBrowseSection,
  selectBrowseYear,
  selectEducatorSource,
  stepBackBrowseFlow
} from '../mobile/services/browse-flow.ts';
import {
  formatFullMaterialName,
  formatPageCount,
  formatSimpleMaterialTitle
} from '../mobile/services/material-labels.ts';
import {
  parsePreferencesMap,
  relevantMaterialQuery,
  shouldShowCreatorToast
} from '../mobile/services/preferences-model.ts';
import {
  pageFromSliderX,
  stepReaderZoom
} from '../mobile/services/reader-controls.ts';
import { isGuestFreeMaterial } from '../mobile/services/types.ts';

function sqlAdapter(db) {
  const adapter = {
    exec: async sql => { db.exec(sql); },
    run: async (sql, args = []) => db.prepare(sql).run(...args),
    all: async (sql, args = []) => db.prepare(sql).all(...args),
    transaction: async action => {
      db.exec('BEGIN IMMEDIATE');
      try {
        const out = await action(adapter);
        db.exec('COMMIT');
        return out;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
  };
  return adapter;
}

test('Phase 7 end-to-end journey: launch, auth/guest, educator, year, subject, PDF, download, offline reopen, back, sign-out, Results', async t => {
  const root = await mkdtemp(join(tmpdir(), 'aktu-phase7-e2e-'));
  const uploadDir = join(root, 'uploads');
  const appStorage = join(root, 'app-storage');
  const dbPath = join(root, 'library.db');
  await mkdir(join(uploadDir, 'bitwise'), { recursive: true });
  await mkdir(join(uploadDir, 'multi'), { recursive: true });
  await mkdir(appStorage, { recursive: true });

  const pdf1 = await PDFDocument.create();
  pdf1.addPage();
  pdf1.addPage();
  pdf1.addPage();
  const unit1Bytes = Buffer.from(await pdf1.save());

  const pdf2 = await PDFDocument.create();
  pdf2.addPage();
  pdf2.addPage();
  const unit2Bytes = Buffer.from(await pdf2.save());

  await writeFile(join(uploadDir, 'bitwise', 'mlt-u1.pdf'), unit1Bytes);
  await writeFile(join(uploadDir, 'bitwise', 'mlt-u2.pdf'), unit2Bytes);
  await writeFile(join(uploadDir, 'multi', 'mlt-u1.pdf'), unit1Bytes);

  const connection = testConnection();
  const env = { UPLOAD_DIR: uploadDir, RESULT_NODOB_PROVIDER_URL: '' };
  const mltSubject = {
    name: 'Machine Learning Techniques',
    code: 'MLT',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25'
  };

  await importMaterials(
    connection,
    [
      {
        file: 'bitwise/mlt-u1.pdf',
        title: 'Machine Learning Techniques — Unit 1: MLT UNIT 1 COMPLETE NOTES (notes)',
        type: 'notes',
        source: 'Bitwise Learning',
        unit: '1',
        status: 'published',
        subject: mltSubject
      },
      {
        file: 'bitwise/mlt-u2.pdf',
        title: 'Machine Learning Techniques — Unit 2: MLT UNIT 2 COMPLETE NOTES (notes)',
        type: 'notes',
        source: 'Bitwise Learning',
        unit: '2',
        status: 'published',
        subject: mltSubject
      },
      {
        file: 'multi/mlt-u1.pdf',
        title: 'Machine Learning Techniques — Unit 1: MLT Unit-1 Notes',
        type: 'notes',
        source: 'Multi Atoms',
        unit: '1',
        status: 'published',
        subject: mltSubject
      }
    ],
    { env }
  );

  const userId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  const auth = {
    handler: () => {},
    api: {
      getSession: async ({ headers }) =>
        headers.get('cookie') === 'session=valid'
          ? { user: { id: userId, name: 'Ansh', email: 'ansh@example.com', emailVerified: true }, session: { id: 'sess1' } }
          : null
    }
  };
  const server = createApp(connection, auth, { email: true, google: true }, { env }).listen(0, '127.0.0.1');
  await new Promise(resolveListen => server.once('listening', resolveListen));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const db = new DatabaseSync(dbPath);
  const repo = new LibraryRepository(sqlAdapter(db));
  await repo.initialize();

  let allowNetwork = true;
  const safePath = target => {
    const part = relative(appStorage, resolve(target));
    if (!part || part === '..' || part.startsWith(`..${sep}`) || resolve(target) === appStorage) {
      throw Error('Unsafe file path');
    }
  };

  const privateFiles = {
    documents: join(appStorage, 'documents'),
    cache: join(appStorage, 'cache'),
    exists: p => stat(p).then(() => true, () => false),
    mkdir: p => mkdir(p, { recursive: true }).then(() => {}),
    list: p => readdir(p),
    remove: async p => { safePath(p); await rm(p, { recursive: true, force: true }); },
    copy: async (from, to) => { safePath(to); await copyFile(from, to); },
    move: async (from, to) => { safePath(from); safePath(to); await rename(from, to); },
    size: async p => (await stat(p)).size,
    hash: async p => createHash('sha256').update(await readFile(p)).digest('hex'),
    freeSpace: async () => 1024 * 1024 * 1024,
    download: async (material, destination, signal, progress) => {
      if (!allowNetwork) throw Error('Offline');
      safePath(destination);
      const res = await fetch(`${origin}/api/materials/${material._id}/file`, {
        headers: { cookie: 'session=valid' },
        signal
      });
      assert.equal(res.status, 200);
      await writeFile(destination, Buffer.from(await res.arrayBuffer()));
      progress(1);
    }
  };

  const downloadManager = new PrivateDownloads(privateFiles, repo, async (id, signal) => {
    if (!allowNetwork) throw Error('Offline');
    const res = await fetch(`${origin}/api/materials/${id}`, { signal });
    assert.equal(res.status, 200);
    return res.json();
  });

  t.after(async () => {
    db.close();
    await new Promise(resolveClose => server.close(resolveClose));
    if (dirname(root) !== resolve(tmpdir()) || !basename(root).startsWith('aktu-phase7-e2e-')) {
      throw Error('Unexpected cleanup directory');
    }
    await rm(root, { recursive: true, force: true });
    await connection.close();
  });

  // 1. Launch: creator popup limit & persisted academic preferences
  assert.equal(shouldShowCreatorToast(0), true);
  assert.equal(shouldShowCreatorToast(1), true);
  assert.equal(shouldShowCreatorToast(2), false);
  const prefs = parsePreferencesMap(
    new Map([
      ['year', ''],
      ['branch', 'CSE'],
      ['preferredSource', 'Bitwise Learning'],
      ['creatorToastCount', '2']
    ])
  );
  assert.equal(shouldShowCreatorToast(prefs.creatorToastCount), false);
  assert.equal(relevantMaterialQuery(prefs).source, 'Bitwise Learning');

  // 2. Auth & Health check
  assert.equal((await fetch(`${origin}/health`)).status, 200);
  assert.equal((await fetch(`${origin}/api/me`)).status, 401);
  const meRes = await fetch(`${origin}/api/me`, { headers: { cookie: 'session=valid' } });
  assert.equal(meRes.status, 200);
  assert.equal((await meRes.json()).user.id, userId);

  // 3. Browse flow without selected year -> Educator -> Year -> Subject -> Notes
  const sourcesJson = await (await fetch(`${origin}/api/sources?type=notes`)).json();
  assert.ok(sourcesJson.items.some(item => item.source === 'Bitwise Learning'));

  const browse0 = enterBrowseSection('notes', prefs.year);
  assert.equal(browse0.step, 'sources');
  const browse1 = selectEducatorSource(browse0, 'Bitwise Learning', prefs.year);
  assert.equal(browse1.step, 'years');
  const browse2 = selectBrowseYear(browse1, '3');
  assert.equal(browse2.step, 'subjects');

  const subjJson = await (
    await fetch(`${origin}/api/subjects?type=notes&source=${encodeURIComponent('Bitwise Learning')}&year=3`)
  ).json();
  assert.equal(subjJson.total, 1);
  const mlt = subjJson.items[0];
  assert.equal(mlt.code, 'MLT');

  const matsJson = await (
    await fetch(`${origin}/api/materials?subjectId=${mlt._id}&type=notes&source=${encodeURIComponent('Bitwise Learning')}`)
  ).json();
  assert.equal(matsJson.total, 2);
  assert.ok(matsJson.items.every(m => m.source === 'Bitwise Learning'));

  const unit1 = matsJson.items.find(m => m.unit === '1');
  const unit2 = matsJson.items.find(m => m.unit === '2');

  // Verify simplified display title, full filename, and page labels
  assert.equal(
    formatSimpleMaterialTitle(unit1, mlt.name),
    'Machine Learning Techniques - Unit 1 - Bitwise Learning'
  );
  assert.equal(
    formatFullMaterialName(unit1),
    'Machine Learning Techniques — Unit 1: MLT UNIT 1 COMPLETE NOTES (notes)'
  );
  assert.equal(formatPageCount(unit1.pageCount), '3 pages');

  // 4. Guest access rules: Unit 1 free, Unit 2 requires auth
  assert.equal(isGuestFreeMaterial(unit1), true);
  assert.equal(isGuestFreeMaterial(unit2), false);
  assert.equal((await fetch(`${origin}/api/materials/${unit1._id}/file`)).status, 200);
  assert.equal((await fetch(`${origin}/api/materials/${unit2._id}/file`)).status, 401);

  // 5. Download Unit 2, save reading position & bookmark, test reader zoom/slider
  const savedPath = await downloadManager.save(userId, unit2);
  assert.equal(stepReaderZoom(1.8, -0.25), 1.55);
  assert.equal(pageFromSliderX(200, 200, unit2.pageCount), 2);
  await repo.savePage(userId, unit2, 2);
  await repo.toggleBookmark(userId, unit2, 2);

  // 6. Offline reopen with network disabled
  allowNetwork = false;
  const offlinePath = await downloadManager.readable(userId, unit2, false);
  assert.equal(offlinePath, savedPath);
  assert.equal(await repo.page(userId, unit2), 2);
  assert.deepEqual(await repo.bookmarks(userId, unit2), [2]);

  // 7. Return to Browse step-by-step
  const inMaterials = { ...browse2, subject: mlt, step: 'materials' };
  const backToSubjects = stepBackBrowseFlow(inMaterials);
  assert.equal(backToSubjects?.step, 'subjects');
  const backToYears = stepBackBrowseFlow(backToSubjects);
  assert.equal(backToYears?.step, 'years');
  const backToSources = stepBackBrowseFlow(backToYears);
  assert.equal(backToSources?.step, 'sources');

  // 8. Sign-out cleanup clears private downloads & reading data
  await downloadManager.clearAccount(userId);
  assert.equal((await downloadManager.list(userId)).length, 0);

  // 9. Results endpoint health & validation
  allowNetwork = true;
  const statusJson = await (await fetch(`${origin}/api/result/health`)).json();
  assert.deepEqual(statusJson, {
    official: 'unknown',
    noDobProvider: 'not-configured',
    providerUrlConfigured: false
  });
  assert.equal(
    (
      await fetch(`${origin}/api/result/no-dob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rollNo: 'abc' })
      })
    ).status,
    400
  );
  assert.equal(
    (
      await fetch(`${origin}/api/result/no-dob`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rollNo: '2200560100001' })
      })
    ).status,
    502
  );
});
