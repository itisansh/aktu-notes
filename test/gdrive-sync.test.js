import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, readdir, rm, stat, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { createApp } from '../src/app.js';
import { getMaterialModel } from '../src/models/material.model.js';
import { getSubjectModel } from '../src/models/subject.model.js';
import { parseDrivePath } from '../src/services/drive-path-parser.js';
import { getDriveSyncStatus, syncDriveLibrary } from '../src/services/drive-sync.service.js';
import { createDriveClient } from '../src/services/gdrive.service.js';
import { syncCatalogueValidators } from '../src/scripts/setup-catalogue.js';
import { verifyRenderConfig } from '../src/scripts/check-render.js';
import { isDriveStorageEnabled, prepareMaterialStorage } from '../src/services/storage-startup.service.js';
import { sourcesQuery } from '../src/utils/catalogueQuery.js';
import { testConnection } from './helpers/models.js';

function createFakeDriveClient(initialFiles = []) {
  const files = new Map(initialFiles.map(item => [item.driveFileId, { ...item }]));
  return {
    fetchCount: 0,
    async listDriveTree() {
      return {
        files: Array.from(files.values()).map(({ bytes, ...meta }) => meta),
        folders: []
      };
    },
    async fetchFileBuffer(fileId) {
      this.fetchCount++;
      const entry = files.get(fileId);
      if (!entry) throw new Error('Not found');
      return entry.bytes;
    },
    async getFileStream(fileId, { rangeHeader } = {}) {
      const entry = files.get(fileId);
      if (!entry) {
        const err = new Error('PDF unavailable');
        err.status = 404;
        throw err;
      }
      const buf = entry.bytes;
      if (rangeHeader) {
        const m = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
        if (m) {
          const start = Number(m[1]);
          const end = m[2] ? Math.min(Number(m[2]), buf.length - 1) : buf.length - 1;
          const slice = buf.subarray(start, end + 1);
          return {
            status: 206,
            contentType: 'application/pdf',
            contentLength: String(slice.length),
            contentRange: `bytes ${start}-${end}/${buf.length}`,
            body: new ReadableStream({ start(c) { c.enqueue(slice); c.close(); } })
          };
        }
      }
      return {
        status: 200,
        contentType: 'application/pdf',
        contentLength: String(buf.length),
        contentRange: null,
        body: new ReadableStream({ start(c) { c.enqueue(buf); c.close(); } })
      };
    },
    setFile(item) {
      files.set(item.driveFileId, { ...item });
    },
    deleteFile(fileId) {
      files.delete(fileId);
    }
  };
}

test('parseDrivePath supports hybrid B.Tech/CSE + future programmes, both subject formats, One Shot subfolders, and legacy trees', () => {
  const yearFirst = parseDrivePath(
    'B.Tech/CSE/Notes/3rd Year/Sem 5/Database Management Systems (BCS501)/Gateway Classes/Notes/One Shot/unit-1.pdf'
  );
  assert.equal(yearFirst.type, 'notes');
  assert.equal(yearFirst.source, 'Gateway Classes');
  assert.equal(yearFirst.unit, '1');
  assert.match(yearFirst.title, /One Shot/);
  assert.equal(yearFirst.subject.code, 'BCS501');
  assert.equal(yearFirst.subject.programme, 'B.Tech');
  assert.deepEqual(yearFirst.subject.branches, ['CSE']);

  const codePrefixHandwritten = parseDrivePath(
    'B.E./ECE/Notes/3rd Year/Sem 5/BCAM051 - Cloud Computing/Gateway Classes/Handwritten/unit-2.pdf'
  );
  assert.equal(codePrefixHandwritten.type, 'handwritten');
  assert.equal(codePrefixHandwritten.unit, '2');
  assert.equal(codePrefixHandwritten.subject.code, 'BCAM051');
  assert.equal(codePrefixHandwritten.subject.programme, 'B.E.');
  assert.ok(codePrefixHandwritten.subject.branches.includes('ECE'));

  const pyqEntry = parseDrivePath(
    'PYQs/3rd Year/Sem 5/Data Analytics (BCS052)/e 22-23 DATA-ANALYTICS-KIT-601.pdf'
  );
  assert.equal(pyqEntry.type, 'pyq');
  assert.equal(pyqEntry.source, 'AKTU');
  assert.equal(pyqEntry.examSession, '2022-23');
  assert.equal(pyqEntry.paperCode, 'KIT601');
  assert.equal(pyqEntry.examParity, 'Even');
  assert.match(pyqEntry.title, /KIT601 2022-23 \(Even\) \[PYQ\]/);

  const syllabusEntry = parseDrivePath('Syllabus/1st Year/BTech CSE Syllabus 2026-27.pdf');
  assert.equal(syllabusEntry.type, 'syllabus');
  assert.equal(syllabusEntry.subject.code, 'SYLLABUS-Y1');
  assert.equal(syllabusEntry.subject.semester, 1);

  const legacyEducatorFirst = parseDrivePath(
    'Handwritten/Core Concepts/3rd Year/Sem 5/Database Management Systems (BCS501)/DBMS Unit-1 notes.pdf'
  );
  assert.equal(legacyEducatorFirst.type, 'handwritten');
  assert.equal(legacyEducatorFirst.source, 'Core Concepts');
  assert.equal(legacyEducatorFirst.unit, '1');
  assert.equal(legacyEducatorFirst.subject.code, 'BCS501');
});

test('drive-sync preserves legacy _ids without duplicates, skips unchanged MD5, updates moves, and soft-archives on prune', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  const doc1 = await PDFDocument.create();
  doc1.addPage();
  const pdf1 = Buffer.from(await doc1.save());
  const hash1 = createHash('sha256').update(pdf1).digest('hex');
  const md5_1 = createHash('md5').update(pdf1).digest('hex');

  const doc2 = await PDFDocument.create();
  doc2.addPage();
  doc2.addPage();
  const pdf2 = Buffer.from(await doc2.save());
  const md5_2 = createHash('md5').update(pdf2).digest('hex');

  const subj = await Subject.create({
    name: 'Database Management Systems',
    code: 'BCS501',
    university: 'AKTU',
    programme: 'B.Tech',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25'
  });

  // Legacy local doc without driveFileId
  const legacyMat = await Material.create({
    title: 'DBMS Unit 1',
    subjectId: subj._id,
    type: 'notes',
    status: 'published',
    source: 'Core Concepts',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25',
    storageProvider: 'local',
    filePath: 'Notes/Core Concepts/3rd Year/Sem 5/Database Management Systems (BCS501)/unit-1.pdf',
    unit: '1',
    size: pdf1.length,
    pageCount: 1,
    contentHash: hash1
  });

  const driveClient = createFakeDriveClient([
    {
      driveFileId: 'drive-id-1',
      name: 'unit-1.pdf',
      drivePath: 'B.Tech/CSE/Notes/3rd Year/Sem 5/Database Management Systems (BCS501)/Core Concepts/Notes/unit-1.pdf',
      size: pdf1.length,
      md5Checksum: md5_1,
      modifiedTime: new Date('2026-12-15T10:00:00Z'),
      bytes: pdf1
    },
    {
      driveFileId: 'drive-id-2',
      name: 'One-Shot.pdf',
      drivePath: 'B.Tech/CSE/Notes/3rd Year/Sem 5/Database Management Systems (BCS501)/Gateway Classes/Notes/One Shot/One-Shot.pdf',
      size: pdf2.length,
      md5Checksum: md5_2,
      modifiedTime: new Date('2026-12-15T10:05:00Z'),
      bytes: pdf2
    }
  ]);

  const dry = await syncDriveLibrary(connection, { driveClient, rootFolderId: 'root-1', dryRun: true });
  assert.equal(dry.added, 1);
  assert.equal(dry.updated, 1);
  assert.equal(dry.changes.find(c => c.driveFileId === 'drive-id-1')?.matchedId, String(legacyMat._id));

  const firstRun = await syncDriveLibrary(connection, { driveClient, rootFolderId: 'root-1' });
  assert.equal(firstRun.added, 1);
  assert.equal(firstRun.updated, 1);
  assert.equal(connection.records.materials.length, 2);
  assert.equal(String(connection.records.materials[0]._id), String(legacyMat._id));
  assert.equal(connection.records.materials[0].driveFileId, 'drive-id-1');
  assert.equal(connection.records.materials[0].storageProvider, 'gdrive');

  // Re-run with no changes: must skip without downloading PDF bytes!
  const beforeFetches = driveClient.fetchCount;
  const secondRun = await syncDriveLibrary(connection, { driveClient, rootFolderId: 'root-1' });
  assert.equal(secondRun.skipped, 2);
  assert.equal(driveClient.fetchCount, beforeFetches);

  // Move/rename drive-id-2 without changing bytes: updates title/drivePath with zero extra PDF download
  driveClient.setFile({
    driveFileId: 'drive-id-2',
    name: 'Complete-One-Shot.pdf',
    drivePath: 'B.Tech/CSE/Notes/3rd Year/Sem 5/Database Management Systems (BCS501)/Gateway Classes/Notes/One Shot/Complete-One-Shot.pdf',
    size: pdf2.length,
    md5Checksum: md5_2,
    modifiedTime: new Date('2026-12-15T10:10:00Z'),
    bytes: pdf2
  });
  const renameRun = await syncDriveLibrary(connection, { driveClient, rootFolderId: 'root-1' });
  assert.equal(renameRun.updated, 1);
  assert.equal(renameRun.skipped, 1);
  assert.equal(driveClient.fetchCount, beforeFetches);

  // Delete drive-id-2: default sync keeps it; prune=true soft-archives it
  driveClient.deleteFile('drive-id-2');
  const noPrune = await syncDriveLibrary(connection, { driveClient, rootFolderId: 'root-1', prune: false });
  assert.equal(noPrune.archived, 0);
  const withPrune = await syncDriveLibrary(connection, { driveClient, rootFolderId: 'root-1', prune: true });
  assert.equal(withPrune.archived, 1);
  const archivedDoc = connection.records.materials.find(m => m.driveFileId === 'drive-id-2');
  assert.equal(archivedDoc.status, 'archived');

  const status = await getDriveSyncStatus(connection);
  assert.equal(status.materials.published, 1);
  assert.equal(status.materials.archived, 1);
  assert.equal(status.materials.gdrive, 2);
});

test('admin drive-sync HTTP endpoints, Drive PDF streaming, and subjectId source filtering work end-to-end', async () => {
  const connection = testConnection();
  const doc = await PDFDocument.create();
  doc.addPage();
  const pdf = Buffer.from(await doc.save());
  const md5 = createHash('md5').update(pdf).digest('hex');

  const driveClient = createFakeDriveClient([
    {
      driveFileId: 'drive-file-abc',
      name: 'unit-1.pdf',
      drivePath: 'B.Tech/CSE/Notes/3rd Year/Sem 5/Database Management Systems (BCS501)/Gateway Classes/Notes/unit-1.pdf',
      size: pdf.length,
      md5Checksum: md5,
      modifiedTime: new Date('2026-12-15T11:00:00Z'),
      bytes: pdf
    }
  ]);

  const env = {
    NODE_ENV: 'test',
    STORAGE_MODE: 'gdrive',
    GDRIVE_ROOT_FOLDER_ID: 'root-folder-123',
    DRIVE_SYNC_SECRET: 'super-secret-sync-token'
  };

  const server = createApp(connection, null, {}, { env, driveClient }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await fetch(`${base}/api/admin/drive-sync/status`)).status, 401);
    assert.equal((await fetch(`${base}/api/admin/drive-sync`, { method: 'POST', headers: { Authorization: 'Bearer wrong' } })).status, 401);

    const syncRes = await fetch(`${base}/api/admin/drive-sync`, {
      method: 'POST',
      headers: { Authorization: 'Bearer super-secret-sync-token' }
    });
    assert.equal(syncRes.status, 200);
    const syncBody = await syncRes.json();
    assert.equal(syncBody.added, 1);

    const statusRes = await fetch(`${base}/api/admin/drive-sync/status`, {
      headers: { Authorization: 'Bearer super-secret-sync-token' }
    });
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.materials.gdrive, 1);

    const subjectsRes = await fetch(`${base}/api/subjects`);
    const { items: subjects } = await subjectsRes.json();
    assert.equal(subjects.length, 1);

    const sourcesRes = await fetch(`${base}/api/sources?subjectId=${subjects[0]._id}&type=notes,handwritten`);
    assert.equal(sourcesRes.status, 200);
    const { items: sources } = await sourcesRes.json();
    assert.deepEqual(sources.map(s => s.source), ['Gateway Classes']);

    const matId = syncBody.changes[0].id;
    const fileRes = await fetch(`${base}/api/materials/${matId}/file`);
    assert.equal(fileRes.status, 200);
    assert.equal(fileRes.headers.get('content-type'), 'application/pdf');
    assert.deepEqual(new Uint8Array(await fileRes.arrayBuffer()), new Uint8Array(pdf));

    const rangeRes = await fetch(`${base}/api/materials/${matId}/file`, { headers: { Range: 'bytes=0-3' } });
    assert.equal(rangeRes.status, 206);
    assert.equal(await rangeRes.text(), '%PDF');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('gdrive storage startup skips Render disk checks and syncCatalogueValidators patches $jsonSchema via collMod', async () => {
  const env = {
    NODE_ENV: 'production',
    STORAGE_MODE: 'gdrive',
    GDRIVE_ROOT_FOLDER_ID: 'root-id',
    GDRIVE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      client_email: 'sa@proj.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\nkey\n-----END PRIVATE KEY-----'
    }),
    MONGODB_URI: 'mongodb+srv://user:pass@cluster.example/aktu-notes-app',
    BETTER_AUTH_SECRET: '0123456789abcdef0123456789abcdef',
    BETTER_AUTH_URL: 'https://api.aktunotes.itsansh.xyz',
    RESEND_API_KEY: 're_test',
    EMAIL_FROM: 'AKTU Notes <noreply@aktunotes.itsansh.xyz>',
    GOOGLE_CLIENT_ID: 'cid',
    GOOGLE_CLIENT_SECRET: 'csec'
  };
  assert.equal(isDriveStorageEnabled(env), true);
  assert.doesNotThrow(() => verifyRenderConfig(env));
  assert.throws(() => verifyRenderConfig({ ...env, GDRIVE_SERVICE_ACCOUNT_JSON: '{' }), /credentials/i);
  assert.throws(
    () => verifyRenderConfig({
      ...env,
      GDRIVE_SERVICE_ACCOUNT_JSON: JSON.stringify({ client_email: 'sa@proj.iam.gserviceaccount.com', private_key: 'not-a-pem' })
    }),
    /credentials/i
  );
  assert.equal(await prepareMaterialStorage(env), null);

  assert.equal(sourcesQuery({ subjectId: '507f1f77bcf86cd799439011' }).subjectId.toString(), '507f1f77bcf86cd799439011');

  const commands = [];
  const fakeDb = {
    listCollections() {
      return {
        async toArray() {
          return [
            { name: 'subjects', options: { validator: { $jsonSchema: { bsonType: 'object', properties: { programme: { enum: ['B.Tech'] } } } } } },
            { name: 'materials', options: { validator: { $jsonSchema: { bsonType: 'object', properties: { type: { enum: ['notes'] } } } } } }
          ];
        }
      };
    },
    async command(cmd) {
      commands.push(cmd);
      return { ok: 1 };
    }
  };
  const updated = await syncCatalogueValidators(fakeDb, () => {});
  assert.deepEqual(updated, ['subjects', 'materials']);
  assert.equal(commands[0].collMod, 'subjects');
  assert.equal(commands[1].collMod, 'materials');
  assert.ok(commands[1].validator.$jsonSchema.properties.driveFileId);
});

test('drive-migrate normalizeStagingRelativePath maps Neon educator/subject names and ignores excluded docs when present', async () => {
  const mapPath = join(process.cwd(), 'notes-sync', 'drive-migration-map.json');
  if (!existsSync(mapPath)) return;
  const { normalizeStagingRelativePath } = await import('../notes-sync/drive-migrate.mjs');
  const mapConfig = JSON.parse(readFileSync(mapPath, 'utf8'));

  const mapped1 = normalizeStagingRelativePath(
    '1st Year/Sem 1/BAS101 - Engineering Physics/Gateway Classes (GW) One Shot Notes/Unit-1.pdf',
    mapConfig
  );
  assert.equal(
    mapped1,
    'B.Tech/CSE/Notes/1st Year/Sem 1/Quantum Physics and Applications (AAS101E)/Gateway Classes/Notes/One Shot/Unit-1.pdf'
  );
  const parsed1 = parseDrivePath(mapped1);
  assert.equal(parsed1.source, 'Gateway Classes');
  assert.equal(parsed1.type, 'notes');
  assert.equal(parsed1.subject.code, 'AAS101E');
  assert.match(parsed1.title, /One Shot/);

  const mapped2 = normalizeStagingRelativePath(
    'Handwritten/Core Concepts/3rd Year/Sem 5/Database Management Systems (BCS501)/DBMS Unit-1 notes.pdf',
    mapConfig
  );
  assert.equal(
    mapped2,
    'B.Tech/CSE/Notes/3rd Year/Sem 5/Database Management Systems (BCS501)/Core Concepts/Handwritten/DBMS Unit-1 notes.pdf'
  );

  assert.equal(
    normalizeStagingRelativePath('AKTU B.Tech Notes - Phase 2 Master Links & Drive Directory/links.pdf', mapConfig),
    null
  );

  const oeMapped = normalizeStagingRelativePath(
    'PYQs/Year 2/Open Electives/BOE301-BOE401 Electric and Hybrid Vehicles/BOE301-2024-25.pdf',
    mapConfig
  );
  assert.equal(
    oeMapped,
    'B.Tech/CSE/PYQs/2nd Year/Sem 3/Electric and Hybrid Vehicles (BOE301)/BOE301-2024-25.pdf'
  );
  const oeParsed = parseDrivePath(oeMapped);
  assert.equal(oeParsed.type, 'pyq');
  assert.equal(oeParsed.subject.code, 'BOE301');
  assert.equal(oeParsed.subject.semester, 3);
  assert.equal(oeParsed.examSession, '2024-25');

  const spacePyqMapped = normalizeStagingRelativePath(
    'PYQs/Year 1/Sem 1/BAS101 Engineering Physics/BAS101-2024-25.pdf',
    mapConfig
  );
  assert.equal(
    spacePyqMapped,
    'B.Tech/CSE/PYQs/1st Year/Sem 1/Quantum Physics and Applications (AAS101E)/BAS101-2024-25.pdf'
  );

  // KCS061 / KCS075 / KOE032 / BCS201 merge into canonical equivalent codes by verified subject name.
  const kcs061Mapped = normalizeStagingRelativePath(
    '4th Year/Sem 8/KCS061 - Big Data/EIOV One Shot Notes/Big Data Unit 1.pdf',
    mapConfig
  );
  assert.equal(
    kcs061Mapped,
    'B.Tech/CSE/Notes/3rd Year/Sem 6/Big Data (BCS061)/EIOV/Notes/One Shot/Big Data Unit 1.pdf'
  );

  const koe032Mapped = normalizeStagingRelativePath(
    'PYQs/Year 2/Open Electives/BOE303-BOE403 Material Science/KOE032-2021-22.pdf',
    mapConfig
  );
  assert.equal(
    koe032Mapped,
    'B.Tech/CSE/PYQs/2nd Year/Sem 3/Material Science (BOE303)/KOE032-2021-22.pdf'
  );
  const koe032Parsed = parseDrivePath(koe032Mapped);
  assert.equal(koe032Parsed.subject.code, 'BOE303');
  assert.equal(koe032Parsed.subject.category, 'Open Elective');
  assert.ok(koe032Parsed.subject.aliases.includes('KOE032'));
  assert.match(koe032Parsed.title, /KOE032 2021-22/);

  const bcs201Mapped = normalizeStagingRelativePath(
    'B.Tech/CSE/PYQs/Year 1/Sem 2/BCS201 Programming for Problem Solving/BCS201-2024-25.pdf',
    mapConfig
  );
  assert.equal(
    bcs201Mapped,
    'B.Tech/CSE/PYQs/1st Year/Sem 1/Programming Languages (ACS101)/BCS201-2024-25.pdf'
  );
  const bcs201Parsed = parseDrivePath(bcs201Mapped);
  assert.equal(bcs201Parsed.subject.code, 'ACS101');
  assert.ok(bcs201Parsed.subject.aliases.includes('BCS201'));
});

test('category priority sort keeps Core subjects ahead of BOE Open Electives and One Shot inside Handwritten sets isOneShot', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  const oeSubj = await Subject.create({
    name: 'Energy Science and Engineering',
    code: 'BOE304',
    category: 'Open Elective',
    branches: ['CSE'],
    semester: 3,
    syllabusVersion: '2023-24'
  });
  const hsmcSubj = await Subject.create({
    name: 'Technical Communication',
    code: 'BAS301',
    category: 'HS',
    branches: ['CSE'],
    semester: 3,
    syllabusVersion: '2023-24'
  });
  const coreSubj = await Subject.create({
    name: 'Data Structure',
    code: 'BCS301',
    category: 'PC',
    branches: ['CSE'],
    semester: 3,
    syllabusVersion: '2023-24'
  });

  // Give Open Elective more PYQs than Core to prove category priority overrides raw count.
  for (let i = 0; i < 4; i++) {
    await Material.create({
      title: `Energy Science 202${i} PYQ`,
      subjectId: oeSubj._id,
      type: 'pyq',
      status: 'published',
      source: 'AKTU',
      examSession: `202${i}-2${i + 1}`,
      branches: ['CSE'],
      semester: 3,
      syllabusVersion: '2023-24'
    });
  }
  await Material.create({
    title: 'Technical Communication Unit 1 One Shot',
    subjectId: hsmcSubj._id,
    type: 'notes',
    isOneShot: true,
    status: 'published',
    source: 'Gateway Classes',
    branches: ['CSE'],
    semester: 3,
    syllabusVersion: '2023-24'
  });
  await Material.create({
    title: 'Data Structure — Unit 1 Handwritten One Shot',
    subjectId: coreSubj._id,
    type: 'handwritten',
    isOneShot: true,
    status: 'published',
    source: 'Multi Atoms',
    branches: ['CSE'],
    semester: 3,
    syllabusVersion: '2023-24'
  });

  const parsedHandwrittenOneShot = parseDrivePath(
    'B.Tech/CSE/Notes/2nd Year/Sem 3/Data Structure (BCS301)/Multi Atoms/Handwritten/One Shot/unit-1.pdf'
  );
  assert.equal(parsedHandwrittenOneShot.type, 'handwritten');
  assert.equal(parsedHandwrittenOneShot.isOneShot, true);

  const isolatedKcs072 = parseDrivePath(
    'B.Tech/CSE/Notes/4th Year/Sem 8/Real Time Systems (KCS072)/Amool Saxena/Notes/One Shot/unit-1.pdf'
  );
  assert.equal(isolatedKcs072.status, 'draft');
  assert.equal(isolatedKcs072.subject.syllabusVersion, '2022-23');

  const { createCatalogueService } = await import('../src/services/catalogue.service.js');
  const service = createCatalogueService(connection);
  const sem3 = await service.listSubjects({ semester: '3' });
  assert.deepEqual(sem3.items.map(s => s.code), ['BCS301', 'BAS301', 'BOE304']);

  const oneShotList = await service.listMaterials({ type: 'notes,handwritten', q: 'one shot' });
  assert.equal(oneShotList.total, 2);
});

test('createDriveClient.listDriveTree uses flat paginated queries scoped to rootFolderId and ignores underscore folders', async () => {
  const { createDriveClient } = await import('../src/services/gdrive.service.js');
  const requestedUrls = [];
  const client = createDriveClient(
    {
      GDRIVE_ROOT_FOLDER_ID: 'root-id',
      GDRIVE_OAUTH_CLIENT_ID: 'cid',
      GDRIVE_OAUTH_CLIENT_SECRET: 'csec',
      GDRIVE_OAUTH_REFRESH_TOKEN: 'rtok'
    },
    {
      fetchImpl: async (url) => {
        if (String(url).includes('oauth2.googleapis.com')) {
          return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3600 }), { status: 200 });
        }
        requestedUrls.push(String(url));
        const parsedUrl = new URL(String(url));
        const q = parsedUrl.searchParams.get('q') || '';
        if (q.includes('application/vnd.google-apps.folder')) {
          return new Response(JSON.stringify({
            files: [
              { id: 'f-btech', name: 'B.Tech', parents: ['root-id'] },
              { id: 'f-brain', name: '_sync-brain', parents: ['root-id'] },
              { id: 'f-outside', name: 'Foreign', parents: ['other-root'] }
            ]
          }), { status: 200 });
        }
        return new Response(JSON.stringify({
          files: [
            { id: 'p-1', name: 'unit-1.pdf', parents: ['f-btech'], size: '1024', md5Checksum: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
            { id: 'p-ignored', name: 'ignored.pdf', parents: ['f-brain'], size: '1024' },
            { id: 'p-outside', name: 'outside.pdf', parents: ['f-outside'], size: '1024' }
          ]
        }), { status: 200 });
      }
    }
  );

  const tree = await client.listDriveTree('root-id');
  assert.equal(requestedUrls.length, 2);
  assert.equal(tree.files.length, 1);
  assert.equal(tree.files[0].drivePath, 'B.Tech/unit-1.pdf');
});

test('parseDrivePath preserves BOE309/BOE409 Open Electives, BAI701 Core metadata, handwritten All Units, and One Shot title spacing', () => {
  const boe309 = parseDrivePath(
    'B.Tech/CSE/PYQs/2nd Year/Sem 3/Electronics Engineering (BOE309)/BOE309-2023-24.pdf'
  );
  assert.equal(boe309.subject.code, 'BOE309');
  assert.equal(boe309.subject.semester, 3);
  assert.equal(boe309.subject.syllabusVersion, '2023-24');
  assert.equal(boe309.subject.category, 'Open Elective');
  assert.deepEqual(boe309.subject.aliases, ['EE', 'KOE038']);
  assert.match(boe309.title, /\(Odd\)/);

  const boe409 = parseDrivePath(
    'B.Tech/CSE/PYQs/2nd Year/Sem 4/Electronics Engineering (BOE409)/BOE409-2023-24.pdf'
  );
  assert.equal(boe409.subject.code, 'BOE409');
  assert.equal(boe409.subject.semester, 4);
  assert.equal(boe409.subject.syllabusVersion, '2023-24');
  assert.equal(boe409.subject.category, 'Open Elective');
  assert.deepEqual(boe409.subject.aliases, ['EE', 'KOE048']);
  assert.match(boe409.title, /\(Even\)/);

  const bai701 = parseDrivePath(
    'B.Tech/CSE/Notes/4th Year/Sem 7/Deep Learning (BAI701)/Multi Atoms/Notes/unit-1.pdf'
  );
  assert.equal(bai701.subject.code, 'BAI701');
  assert.equal(bai701.subject.syllabusVersion, '2025-26');
  assert.equal(bai701.subject.category, 'Core');
  assert.deepEqual(bai701.subject.branches, ['CSE', 'CSE-AIML']);

  const bcds061 = parseDrivePath(
    'B.Tech/CSE/PYQs/3rd Year/Sem 6/Image Analytics (BCDS061)/BCDS061-2024-25.pdf'
  );
  assert.deepEqual(bcds061.subject.branches, ['CSE-DS']);

  const bcds601 = parseDrivePath(
    'B.Tech/CSE/PYQs/3rd Year/Sem 6/Big Data and Analytics (BCDS601)/BCDS601-2024-25.pdf'
  );
  assert.deepEqual(bcds601.subject.branches, ['CSE-DS']);

  const bai071 = parseDrivePath(
    'B.Tech/CSE/PYQs/4th Year/Sem 7/Blockchain Architecture and Design (BAI071)/BAI071-2025-26.pdf'
  );
  assert.deepEqual(bai071.subject.branches, ['CSE-AIML']);

  const handwrittenAllUnits = parseDrivePath(
    'B.Tech/CSE/Notes/3rd Year/Sem 5/Image Processing (BCS057)/EC Academy/Handwritten/BCS057_EC_Academy_Handwritten_All_Units.pdf'
  );
  assert.equal(handwrittenAllUnits.type, 'handwritten');
  assert.equal(handwrittenAllUnits.unit, 'ALL');

  const oneShotTitle = parseDrivePath(
    'B.Tech/CSE/Notes/1st Year/Sem 1/Quantum Physics and Applications (AAS101E)/Gateway Classes/Notes/One Shot/BAS101_Gateway_Classes_OneShot_Unit1.pdf'
  );
  assert.equal(oneShotTitle.isOneShot, true);
  assert.equal(oneShotTitle.unit, '1');
  assert.match(oneShotTitle.title, /\bOne Shot\b/);
  assert.doesNotMatch(oneShotTitle.title, /\bOneShot\b/);
});

test('normalizeStagingRelativePath routes dual-code KOE042 PYQ, KOT501 to BCS070 Sem 7, and handwritten ITechWorld files', async () => {
  const mapPath = join(process.cwd(), 'notes-sync', 'drive-migration-map.json');
  if (!existsSync(mapPath)) return;
  const { normalizeStagingRelativePath } = await import('../notes-sync/drive-migrate.mjs');
  const mapConfig = JSON.parse(readFileSync(mapPath, 'utf8'));

  const koe042Mapped = normalizeStagingRelativePath(
    'PYQs/Year 2/Open Electives/BOE303-BOE403 Material Science/KOE042-2021-22.pdf',
    mapConfig
  );
  assert.equal(
    koe042Mapped,
    'B.Tech/CSE/PYQs/2nd Year/Sem 4/Material Science (BOE403)/KOE042-2021-22.pdf'
  );
  const koe042Parsed = parseDrivePath(koe042Mapped);
  assert.equal(koe042Parsed.subject.code, 'BOE403');
  assert.equal(koe042Parsed.subject.semester, 4);
  assert.match(koe042Parsed.title, /\(Even\)/);

  const kot501Mapped = normalizeStagingRelativePath(
    'PYQs/Year 3/Sem 5/KOT501 Introduction to Internet of Things/KOT501-2022-23.pdf',
    mapConfig
  );
  assert.equal(
    kot501Mapped,
    'B.Tech/CSE/PYQs/4th Year/Sem 7/Internet of Things (BCS070)/KOT501-2022-23.pdf'
  );
  const kot501Parsed = parseDrivePath(kot501Mapped);
  assert.equal(kot501Parsed.subject.code, 'BCS070');
  assert.equal(kot501Parsed.subject.semester, 7);
  assert.match(kot501Parsed.title, /\(Odd\)/);

  const itechHandwrittenMapped = normalizeStagingRelativePath(
    '1st Year/Sem 1/BAS104 - Environment and Ecology/ITech World One Shot Notes/BAS104_ITechWorld_Handwritten_U1.pdf',
    mapConfig
  );
  assert.match(itechHandwrittenMapped, /\/Handwritten\//);
  assert.doesNotMatch(itechHandwrittenMapped, /\/Notes\/One Shot\//);
  assert.doesNotMatch(itechHandwrittenMapped, /\/Handwritten\/One Shot\//);
  const itechParsed = parseDrivePath(itechHandwrittenMapped);
  assert.equal(itechParsed.type, 'handwritten');
  assert.equal(itechParsed.isOneShot, false);

  const sanjayMapped = normalizeStagingRelativePath(
    '2nd Year/Sem 3/BAS303 - Mathematics-IV/CodeWithSanjayAgarwal One Shot Notes/BAS303_CodeWithSanjayAgarwal_Handwritten_U2.pdf',
    mapConfig
  );
  assert.doesNotMatch(sanjayMapped, /\/One Shot\//);
  assert.equal(parseDrivePath(sanjayMapped).isOneShot, false);

  const directKoe042 = parseDrivePath('B.Tech/CSE/PYQs/2nd Year/Sem 4/Material Science (KOE042)/KOE042-2022-23.pdf');
  assert.equal(directKoe042.subject.code, 'BOE403');
  assert.equal(directKoe042.subject.semester, 4);

  const wordCodeGuard = parseDrivePath('B.Tech/CSE/Notes/2nd Year/Sem 3/Applied Physics (Physics)/Gateway Classes/Notes/unit-1.pdf');
  assert.equal(wordCodeGuard.subject.code, 'PHYSICS');
  assert.equal(wordCodeGuard.subject.semester, 3);
});

test('drive-sync prioritizes published legacy docs over archived history and matches recompressed basenames 1-to-1', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  const makePdf = async (pages) => {
    const d = await PDFDocument.create();
    for (let i = 0; i < pages; i++) d.addPage();
    return Buffer.from(await d.save());
  };

  const oldPdf = await makePdf(1);
  const newPdf1 = await makePdf(2);
  const newPdf2 = await makePdf(3);
  const oldHash = createHash('sha256').update(oldPdf).digest('hex');

  const subj = await Subject.create({
    name: 'Web Technology',
    code: 'BCS502',
    university: 'AKTU',
    programme: 'B.Tech',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25'
  });

  const aiSubj = await Subject.create({
    name: 'Artificial Intelligence',
    code: 'BCAI501',
    university: 'AKTU',
    programme: 'B.Tech',
    branches: ['CSE', 'CSE-AIML'],
    semester: 5,
    syllabusVersion: '2024-25'
  });

  // Historical archived copy shares same contentHash & tuple, but published doc must keep its _id.
  await Material.create({
    title: 'Web Technology — Historical Duplicate',
    subjectId: subj._id,
    type: 'pyq',
    status: 'archived',
    source: 'AKTU',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25',
    storageProvider: 'local',
    filePath: 'PYQs/3rd Year/Sem 5/Web Technology (BCS502)/o25-26.pdf',
    examSession: '2025-26',
    size: oldPdf.length,
    pageCount: 1,
    contentHash: oldHash
  });

  const liveDoc = await Material.create({
    title: 'Web Technology — 2025-26 Live',
    subjectId: subj._id,
    type: 'pyq',
    status: 'published',
    source: 'AKTU',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25',
    storageProvider: 'local',
    filePath: 'PYQs/3rd Year/Sem 5/Web Technology (BCS502)/o25-26.pdf',
    examSession: '2025-26',
    size: oldPdf.length,
    pageCount: 1,
    contentHash: oldHash
  });

  // Renamed PYQ in another subject whose old filename (o24-25.pdf) still exists in another subject on Drive.
  const aiDoc = await Material.create({
    title: 'Artificial Intelligence — 2024-25 Live',
    subjectId: aiSubj._id,
    type: 'pyq',
    status: 'published',
    source: 'AKTU',
    branches: ['CSE', 'CSE-AIML'],
    semester: 5,
    syllabusVersion: '2024-25',
    storageProvider: 'local',
    filePath: 'PYQs/3rd Year/Sem 5/Artificial Intelligence (BCAI501)/o24-25.pdf',
    examSession: '2024-25',
    size: oldPdf.length,
    pageCount: 1,
    contentHash: createHash('sha256').update(Buffer.from('legacy-ai-bytes')).digest('hex')
  });

  const driveClient = createFakeDriveClient([
    {
      driveFileId: 'drv-even',
      name: 'e-2025-26.pdf',
      drivePath: 'B.Tech/CSE/PYQs/3rd Year/Sem 5/Web Technology (BCS502)/e-2025-26.pdf',
      size: newPdf2.length,
      md5Checksum: createHash('md5').update(newPdf2).digest('hex'),
      modifiedTime: new Date('2026-12-15T12:00:00Z'),
      bytes: newPdf2
    },
    {
      driveFileId: 'drv-odd',
      name: 'o25-26.pdf',
      drivePath: 'B.Tech/CSE/PYQs/3rd Year/Sem 5/Web Technology (BCS502)/o25-26.pdf',
      size: newPdf1.length,
      md5Checksum: createHash('md5').update(newPdf1).digest('hex'),
      modifiedTime: new Date('2026-12-15T12:00:00Z'),
      bytes: newPdf1
    },
    {
      driveFileId: 'drv-wt-other',
      name: 'o24-25.pdf',
      drivePath: 'B.Tech/CSE/PYQs/3rd Year/Sem 5/Web Technology (BCS502)/o24-25.pdf',
      size: newPdf2.length,
      md5Checksum: createHash('md5').update(newPdf2).digest('hex'),
      modifiedTime: new Date('2026-12-15T12:00:00Z'),
      bytes: newPdf2
    },
    {
      driveFileId: 'drv-ai-renamed',
      name: 'BCAI501-2024-25.pdf',
      drivePath: 'B.Tech/CSE/PYQs/3rd Year/Sem 5/Artificial Intelligence (BCAI501)/BCAI501-2024-25.pdf',
      size: newPdf1.length,
      md5Checksum: createHash('md5').update(newPdf1).digest('hex'),
      modifiedTime: new Date('2026-12-15T12:00:00Z'),
      bytes: newPdf1
    }
  ]);

  const dry = await syncDriveLibrary(connection, { driveClient, rootFolderId: 'root-1', dryRun: true });
  assert.equal(dry.updated, 2);
  assert.equal(dry.added, 2);
  assert.equal(dry.changes.find(c => c.driveFileId === 'drv-odd')?.matchedId, String(liveDoc._id));
  assert.equal(dry.changes.find(c => c.driveFileId === 'drv-ai-renamed')?.matchedId, String(aiDoc._id));
  assert.equal(dry.changes.find(c => c.driveFileId === 'drv-even')?.action, 'add');
});

test('extractUnit recognizes All-Five-Units and multi-unit lists without misclassifying Unit_1_2026_One_Shot', () => {
  const allFive = parseDrivePath(
    'B.Tech/CSE/Notes/1st Year/Sem 1/Fundamentals of Electronics Engineering (AEC101A)/Multi Atoms/Notes/Digital Electronics All-Five-Units Notes.pdf'
  );
  assert.equal(allFive.unit, 'ALL');

  const multiList = parseDrivePath(
    'B.Tech/CSE/Notes/3rd Year/Sem 6/Data Compression (BCS064)/Multi Atoms/Handwritten/BCS064_Multi_Atoms_Handwritten_Units_1_2_4_5.pdf'
  );
  assert.equal(multiList.unit, 'ALL');

  const unitOne2026 = parseDrivePath(
    'B.Tech/CSE/Notes/3rd Year/Sem 6/Software Engineering (BCS601)/Gateway Classes/Notes/One Shot/BCS601_Gateway_Classes_Notes_Unit_1_2026_One_Shot.pdf'
  );
  assert.equal(unitOne2026.unit, '1');
});

test('compareSubjects sorts by code and name before _id tie-breaking', async () => {
  const { createCatalogueService } = await import('../src/services/catalogue.service.js');
  const connection = testConnection();
  const Subject = getSubjectModel(connection);

  // Create Z before A so Z gets a smaller _id in memory.
  await Subject.create({ name: 'Computer Networks', code: 'BCS603', category: 'Core', branches: ['CSE'], semester: 6, syllabusVersion: '2024-25' });
  await Subject.create({ name: 'Software Engineering', code: 'BCS601', category: 'Core', branches: ['CSE'], semester: 6, syllabusVersion: '2024-25' });

  const service = createCatalogueService(connection);
  const res = await service.listSubjects({ branch: 'CSE', semester: '6' });
  assert.deepEqual(res.items.map(s => s.code), ['BCS601', 'BCS603']);
});

test('streamDrivePdf keeps streaming if req finishes before body and aborts upstream silently on res close', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  const subj = await Subject.create({
    name: 'Database Management Systems',
    code: 'BCS501',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25'
  });
  const mat = await Material.create({
    title: 'DBMS PYQ 2024-25',
    subjectId: subj._id,
    type: 'pyq',
    status: 'published',
    source: 'AKTU',
    examSession: '2024-25',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25',
    storageProvider: 'gdrive',
    driveFileId: 'drv-stream-1',
    size: 10,
    pageCount: 1,
    contentHash: 'a'.repeat(64)
  });

  const abortedSignals = [];
  let releaseSecondChunk;
  let chunk1WrittenResolve;
  const chunk1Written = new Promise(r => { chunk1WrittenResolve = r; });

  const driveClient = {
    async getFileStream(_fileId, { signal } = {}) {
      signal?.addEventListener('abort', () => abortedSignals.push(true), { once: true });
      const body = new ReadableStream({
        async start(controller) {
          controller.enqueue(new TextEncoder().encode('%PDF-'));
          chunk1WrittenResolve();
          await new Promise(resolve => { releaseSecondChunk = resolve; });
          if (!signal?.aborted) {
            controller.enqueue(new TextEncoder().encode('1.4\n%'));
            controller.close();
          }
        }
      });
      return { status: 200, contentType: 'application/pdf', contentLength: '10', body };
    }
  };

  const server = createApp(connection, null, {}, { env: { NODE_ENV: 'test', STORAGE_MODE: 'gdrive', GDRIVE_ROOT_FOLDER_ID: 'r' }, driveClient }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const resPromise = fetch(`${base}/api/materials/${mat._id}/file`);
    await chunk1Written;
    // Allow second chunk after HTTP GET request finishes arriving on Node 24.
    await new Promise(r => setTimeout(r, 25));
    releaseSecondChunk();
    const res = await resPromise;
    assert.equal(res.status, 200);
    assert.equal(await res.text(), '%PDF-1.4\n%');
    assert.equal(abortedSignals.length, 0);

    // Client socket close must trigger AbortController abort cleanly.
    const abortPromise = new Promise(r => { chunk1WrittenResolve = r; });
    const ac = new AbortController();
    const abortedFetch = fetch(`${base}/api/materials/${mat._id}/file`, { signal: ac.signal }).catch(e => e);
    await abortPromise;
    ac.abort();
    await abortedFetch;
    await new Promise(r => setTimeout(r, 30));
    releaseSecondChunk?.();
    assert.ok(abortedSignals.length >= 1);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('parseDrivePath distinguishes same-session multi-scheme PYQs and maps KCS052 to Web Designing', () => {
  const kcs052 = parseDrivePath(
    'B.Tech/CSE/PYQs/3rd Year/Sem 5/Web Designing (KCS052)/KCS052-2022-23.pdf'
  );
  const kcs602 = parseDrivePath(
    'B.Tech/CSE/PYQs/3rd Year/Sem 5/Web Technology (BCS502)/e 22-23 WEB-TECHNOLOGY-KCS-602.pdf'
  );
  const bcs502 = parseDrivePath(
    'B.Tech/CSE/PYQs/3rd Year/Sem 5/Web Technology (BCS502)/BCS502-2022-23.pdf'
  );

  assert.equal(kcs052.type, 'pyq');
  assert.equal(kcs052.subject.code, 'KCS052');
  assert.equal(kcs052.subject.name, 'Web Designing');
  assert.equal(kcs052.subject.shortName, 'WD');
  assert.equal(kcs052.examSession, '2022-23');
  assert.equal(kcs052.paperCode, 'KCS052');
  assert.equal(kcs052.examParity, 'Odd');
  assert.equal(kcs052.title, 'WD — KCS052 2022-23 (Odd) [PYQ]');

  assert.equal(kcs602.type, 'pyq');
  assert.equal(bcs502.type, 'pyq');
  assert.equal(kcs602.subject.code, 'BCS502');
  assert.equal(bcs502.subject.code, 'BCS502');
  assert.equal(kcs602.subject.shortName, 'WT');
  assert.equal(bcs502.subject.shortName, 'WT');
  assert.equal(kcs602.examSession, '2022-23');
  assert.equal(bcs502.examSession, '2022-23');
  assert.equal(kcs602.paperCode, 'KCS602');
  assert.equal(bcs502.paperCode, 'BCS502');
  assert.notEqual(kcs602.paperCode, bcs502.paperCode);
  assert.equal(kcs602.examParity, 'Even');
  assert.equal(bcs502.examParity, 'Odd');
  assert.equal(kcs602.title, 'WT — KCS602 2022-23 (Even) [PYQ]');
  assert.equal(bcs502.title, 'WT — BCS502 2022-23 (Odd) [PYQ]');
  assert.notEqual(kcs602.title, bcs502.title);

  // Guard against BOE309/BOE409 -> AEC101A alias collision (with or without explicit code)
  const eeSem3 = parseDrivePath('B.Tech/CSE/Notes/2nd Year/Sem 3/Electronics Engineering/Multi Atoms/Notes/Notes_Final.pdf');
  const eeSem4 = parseDrivePath('B.Tech/CSE/Notes/2nd Year/Sem 4/Electronics Engineering/Multi Atoms/Notes/Notes_Final.pdf');
  assert.equal(eeSem3.subject.code, 'BOE309');
  assert.equal(eeSem4.subject.code, 'BOE409');
  assert.equal(eeSem3.unit, 'ALL');
  assert.equal(eeSem4.unit, 'ALL');

  // Guard: OneShot always renders with a space in title and Final resolves to unit ALL
  const finalNote = parseDrivePath('B.Tech/CSE/Notes/4th Year/Sem 7/Cloud Computing (BCS071)/University Academy/Handwritten/BCS071_Cloud_Computing_Notes_Final.pdf');
  assert.equal(finalNote.unit, 'ALL');
  const oneShotNote = parseDrivePath('B.Tech/CSE/Notes/3rd Year/Sem 5/Web Technology (BCS502)/EIOV/Notes/OneShot/BCS502_OneShot_Unit1.pdf');
  assert.equal(oneShotNote.isOneShot, true);
  assert.ok(oneShotNote.title.includes('One Shot'));
  assert.ok(!/oneshot/i.test(oneShotNote.title));

  const wtOdd = parseDrivePath(
    'B.Tech/CSE/PYQs/3rd Year/Sem 5/Web Technology (BCS502)/o25-26-BCS502.pdf'
  );
  assert.equal(wtOdd.title, 'WT — BCS502 2025-26 (Odd) [PYQ]');
  assert.equal(wtOdd.paperCode, 'BCS502');
  assert.equal(wtOdd.examParity, 'Odd');

  const uhbEven = parseDrivePath(
    'B.Tech/CSE/PYQs/3rd Year/Sem 6/Understanding the Human Being Comprehensively (BOE069)/e23-24-KOE069.pdf'
  );
  assert.equal(uhbEven.subject.code, 'BOE069');
  assert.equal(uhbEven.subject.shortName, 'UHB');
  assert.equal(uhbEven.title, 'UHB — KOE069 2023-24 (Even) [PYQ]');
  assert.equal(uhbEven.paperCode, 'KOE069');
  assert.equal(uhbEven.examParity, 'Even');
});

test('drive-sync metadata-only sameDriveBytes updates shortName, paperCode, examParity, and title in-place with 0 fetches and 0 _id churn', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  const doc = await PDFDocument.create();
  doc.addPage();
  const pdf = Buffer.from(await doc.save());
  const contentHash = createHash('sha256').update(pdf).digest('hex');
  const md5 = createHash('md5').update(pdf).digest('hex');

  const subj = await Subject.create({
    name: 'Web Technology',
    code: 'BCS502',
    university: 'AKTU',
    programme: 'B.Tech',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25'
  });

  const drivePath = 'B.Tech/CSE/PYQs/3rd Year/Sem 5/Web Technology (BCS502)/o25-26-BCS502.pdf';
  const mat = await Material.create({
    title: 'Web Technology — 2025-26 PYQ',
    subjectId: subj._id,
    type: 'pyq',
    status: 'published',
    source: 'AKTU',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25',
    storageProvider: 'gdrive',
    driveFileId: 'drive-wt-meta-1',
    drivePath,
    driveMd5Checksum: md5,
    examSession: '2025-26',
    size: pdf.length,
    pageCount: 1,
    contentHash
  });

  const driveClient = createFakeDriveClient([
    {
      driveFileId: 'drive-wt-meta-1',
      name: 'o25-26-BCS502.pdf',
      drivePath,
      size: pdf.length,
      md5Checksum: md5,
      modifiedTime: new Date('2026-12-15T12:00:00Z'),
      bytes: pdf
    }
  ]);

  const metaRun = await syncDriveLibrary(connection, { driveClient, rootFolderId: 'root-1' });
  assert.equal(metaRun.updated, 1);
  assert.equal(metaRun.added, 0);
  assert.equal(metaRun.skipped, 0);
  assert.deepEqual(metaRun.errors, []);
  assert.equal(driveClient.fetchCount, 0);

  assert.equal(connection.records.subjects.length, 1);
  assert.equal(String(connection.records.subjects[0]._id), String(subj._id));
  assert.equal(connection.records.subjects[0].shortName, 'WT');

  assert.equal(connection.records.materials.length, 1);
  assert.equal(String(connection.records.materials[0]._id), String(mat._id));
  assert.equal(connection.records.materials[0].title, 'WT — BCS502 2025-26 (Odd) [PYQ]');
  assert.equal(connection.records.materials[0].paperCode, 'BCS502');
  assert.equal(connection.records.materials[0].examParity, 'Odd');

  // Subsequent run with no changes must skip cleanly with 0 fetches and 0 errors.
  const steadyRun = await syncDriveLibrary(connection, { driveClient, rootFolderId: 'root-1' });
  assert.equal(steadyRun.skipped, 1);
  assert.equal(steadyRun.updated, 0);
  assert.equal(steadyRun.added, 0);
  assert.deepEqual(steadyRun.errors, []);
  assert.equal(driveClient.fetchCount, 0);
});

test('parseDrivePath classifies standalone Numericals/Important Questions/Formula as unit ALL, preserves Unit_1_Important_Questions, and resolves CSE-DS/CSE-AIML branches', () => {
  const numericals = parseDrivePath(
    'B.Tech/CSE/Notes/3rd Year/Sem 6/Space Science (BOE068)/Brevi Learning/Handwritten/BOE068_Brevi_Learning_Handwritten_Numericals.pdf'
  );
  assert.equal(numericals.unit, 'ALL');

  const importantQuestions = parseDrivePath(
    'B.Tech/CSE/Notes/3rd Year/Sem 6/Space Science (BOE068)/Brevi Learning/Notes/Important_Questions.pdf'
  );
  assert.equal(importantQuestions.unit, 'ALL');

  const formulaSheet = parseDrivePath(
    'B.Tech/CSE/Notes/3rd Year/Sem 6/Space Science (BOE068)/Brevi Learning/Notes/Formula_Sheet.pdf'
  );
  assert.equal(formulaSheet.unit, 'ALL');

  const unitOneImportantQuestions = parseDrivePath(
    'B.Tech/CSE/Notes/3rd Year/Sem 6/Space Science (BOE068)/Brevi Learning/Notes/Unit_1_Important_Questions.pdf'
  );
  assert.equal(unitOneImportantQuestions.unit, '1');

  const bcds051 = parseDrivePath(
    'B.Tech/CSE/PYQs/3rd Year/Sem 5/Business Intelligence and Analytics (BCDS051)/BCDS051-2024-25.pdf'
  );
  assert.deepEqual(bcds051.subject.branches, ['CSE-DS']);

  const bcds501 = parseDrivePath(
    'B.Tech/CSE/PYQs/3rd Year/Sem 5/Introduction to Data Analytics and Visualization (BCDS501)/BCDS501-2024-25.pdf'
  );
  assert.deepEqual(bcds501.subject.branches, ['CSE-DS']);

  const bcai051 = parseDrivePath(
    'B.Tech/CSE/PYQs/3rd Year/Sem 5/Mathematical Foundation AI ML and Data Science (BCAI051)/BCAI051-2024-25.pdf'
  );
  assert.deepEqual(bcai051.subject.branches, ['CSE-AIML']);
});

test('batched Material.bulkWrite metadata-only sync updates searchText, paperCode, examParity, and shortName preserving all _ids with 0 fetches', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  const doc = await PDFDocument.create();
  doc.addPage();
  const pdf = Buffer.from(await doc.save());
  const contentHash = createHash('sha256').update(pdf).digest('hex');
  const md5 = createHash('md5').update(pdf).digest('hex');

  const acssSubj = await Subject.create({
    name: 'Applied Chemistry for Smart Systems',
    code: 'AAS102D',
    university: 'AKTU',
    programme: 'B.Tech',
    branches: ['CSE'],
    semester: 1,
    syllabusVersion: '2026-27'
  });
  const uhbSubj = await Subject.create({
    name: 'Understanding the Human Being Comprehensively',
    code: 'BOE069',
    university: 'AKTU',
    programme: 'B.Tech',
    branches: ['CSE'],
    semester: 6,
    syllabusVersion: '2024-25'
  });

  const acssDrivePath = 'B.Tech/CSE/PYQs/1st Year/Sem 1/Applied Chemistry for Smart Systems (AAS102D)/o24-25-BAS102.pdf';
  const uhbDrivePath = 'B.Tech/CSE/PYQs/3rd Year/Sem 6/Understanding the Human Being Comprehensively (BOE069)/e23-24-KOE069.pdf';

  const acssMat = await Material.create({
    title: 'Applied Chemistry — 2024-25 PYQ',
    subjectId: acssSubj._id,
    type: 'pyq',
    status: 'published',
    source: 'AKTU',
    branches: ['CSE'],
    semester: 1,
    syllabusVersion: '2026-27',
    storageProvider: 'gdrive',
    driveFileId: 'bulk-meta-acss',
    drivePath: acssDrivePath,
    driveMd5Checksum: md5,
    examSession: '2024-25',
    size: pdf.length,
    pageCount: 1,
    contentHash
  });
  const uhbMat = await Material.create({
    title: 'Understanding the Human Being — 2023-24 PYQ',
    subjectId: uhbSubj._id,
    type: 'pyq',
    status: 'published',
    source: 'AKTU',
    branches: ['CSE'],
    semester: 6,
    syllabusVersion: '2024-25',
    storageProvider: 'gdrive',
    driveFileId: 'bulk-meta-uhb',
    drivePath: uhbDrivePath,
    driveMd5Checksum: md5,
    examSession: '2023-24',
    size: pdf.length,
    pageCount: 1,
    contentHash
  });

  const bulkWriteCalls = [];
  const origBulkWrite = Material.bulkWrite;
  Material.bulkWrite = async (ops, opts) => {
    bulkWriteCalls.push(ops);
    return origBulkWrite(ops, opts);
  };

  const driveClient = createFakeDriveClient([
    {
      driveFileId: 'bulk-meta-acss',
      name: 'o24-25-BAS102.pdf',
      drivePath: acssDrivePath,
      size: pdf.length,
      md5Checksum: md5,
      modifiedTime: new Date('2026-12-15T12:00:00Z'),
      bytes: pdf
    },
    {
      driveFileId: 'bulk-meta-uhb',
      name: 'e23-24-KOE069.pdf',
      drivePath: uhbDrivePath,
      size: pdf.length,
      md5Checksum: md5,
      modifiedTime: new Date('2026-12-15T12:00:00Z'),
      bytes: pdf
    }
  ]);

  const run = await syncDriveLibrary(connection, { driveClient, rootFolderId: 'root-1' });
  assert.equal(run.updated, 2);
  assert.equal(run.added, 0);
  assert.equal(run.skipped, 0);
  assert.deepEqual(run.errors, []);
  assert.equal(driveClient.fetchCount, 0);
  assert.equal(bulkWriteCalls.length, 1);
  assert.equal(bulkWriteCalls[0].length, 2);

  const updatedAcssSubj = connection.records.subjects.find(s => String(s._id) === String(acssSubj._id));
  const updatedUhbSubj = connection.records.subjects.find(s => String(s._id) === String(uhbSubj._id));
  assert.equal(updatedAcssSubj?.shortName, 'ACSS');
  assert.equal(updatedUhbSubj?.shortName, 'UHB');

  assert.equal(connection.records.materials.length, 2);
  const updatedAcssMat = connection.records.materials.find(m => String(m._id) === String(acssMat._id));
  const updatedUhbMat = connection.records.materials.find(m => String(m._id) === String(uhbMat._id));
  assert.ok(updatedAcssMat);
  assert.ok(updatedUhbMat);
  assert.equal(updatedAcssMat.title, 'ACSS — BAS102 2024-25 (Odd) [PYQ]');
  assert.equal(updatedAcssMat.paperCode, 'BAS102');
  assert.equal(updatedAcssMat.examParity, 'Odd');
  assert.match(updatedAcssMat.searchText, /Applied Chemistry for Smart Systems/);
  assert.match(updatedAcssMat.searchText, /ACSS/);

  assert.equal(updatedUhbMat.title, 'UHB — KOE069 2023-24 (Even) [PYQ]');
  assert.equal(updatedUhbMat.paperCode, 'KOE069');
  assert.equal(updatedUhbMat.examParity, 'Even');
  assert.match(updatedUhbMat.searchText, /Understanding the Human Being Comprehensively/);
  assert.match(updatedUhbMat.searchText, /UHB/);

  // Re-running must skip both with 0 additional bulkWrite calls and 0 fetches.
  const rerun = await syncDriveLibrary(connection, { driveClient, rootFolderId: 'root-1' });
  assert.equal(rerun.skipped, 2);
  assert.equal(rerun.updated, 0);
  assert.deepEqual(rerun.errors, []);
  assert.equal(driveClient.fetchCount, 0);
  assert.equal(bulkWriteCalls.length, 1);
});

test('catalogue setup preserves legacy values and sibling rules and skips a second collMod', async () => {
  const options = { validator: {
    title: { $exists: true },
    $jsonSchema: { required: ['title', 'filePath'], properties: {
      type: { enum: ['old-format', 'notes'], description: 'Legacy type' }
    } }
  } };
  const db = {
    listCollections: () => ({ toArray: async () => [{ name: 'materials', options }] }),
    command: async command => { options.validator = command.validator; }
  };
  assert.deepEqual(await syncCatalogueValidators(db, () => {}), ['materials']);
  const { title, $jsonSchema } = options.validator;
  assert.deepEqual(title, { $exists: true });
  assert.deepEqual($jsonSchema.required, ['title']);
  assert.equal($jsonSchema.properties.type.description, 'Legacy type');
  assert.ok($jsonSchema.properties.type.enum.includes('old-format'));
  assert.ok($jsonSchema.properties.type.enum.includes('pyq'));
  assert.deepEqual(await syncCatalogueValidators(db, () => {}), []);
});

test('Drive refreshes credentials once without losing the PDF range or cancellation signal', async () => {
  const { signal } = new AbortController();
  const requests = [];
  let tokens = 0;
  const client = createDriveClient({}, {
    oauth: { clientId: 'test', clientSecret: 'test', refreshToken: 'test' },
    fetchImpl: async (url, init) => {
      if (init.method === 'POST') return Response.json({ access_token: String(++tokens) });
      assert.equal(init.signal, signal);
      assert.equal(init.headers.get('Range'), 'bytes=0-2');
      requests.push(init.headers.get('Authorization'));
      return new Response(null, { status: requests.length === 1 ? 401 : 206 });
    }
  });
  const result = await client.getFileStream('sample', { rangeHeader: 'bytes=0-2', signal });
  assert.equal(result.status, 206);
  assert.deepEqual(requests, ['Bearer 1', 'Bearer 2']);
});

test('getDriveSyncStatus uses Material.aggregate (not Material.find) and returns exact summary shape', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);
  const subj = await Subject.create({
    name: 'Database Management Systems',
    code: 'BCS501',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25'
  });
  const base = {
    subjectId: subj._id,
    type: 'notes',
    source: 'Gateway Classes',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25'
  };
  await Material.create({
    ...base,
    title: 'Drive Published',
    status: 'published',
    storageProvider: 'gdrive',
    driveFileId: 'drv-1',
    driveModifiedTime: new Date('2026-12-16T10:00:00.000Z')
  });
  await Material.create({
    ...base,
    title: 'Drive Archived',
    status: 'archived',
    storageProvider: 'gdrive',
    driveFileId: 'drv-2',
    driveModifiedTime: new Date('2026-12-15T10:00:00.000Z')
  });
  await Material.create({
    ...base,
    title: 'Local Draft',
    status: 'draft',
    storageProvider: 'local',
    filePath: 'draft.pdf'
  });

  const origFind = Material.find;
  const origAgg = Material.aggregate;
  let findCalls = 0;
  let aggCalls = 0;
  Material.find = (...args) => { findCalls++; return origFind.apply(Material, args); };
  Material.aggregate = async (...args) => { aggCalls++; return origAgg.apply(Material, args); };
  try {
    const status = await getDriveSyncStatus(connection);
    assert.equal(findCalls, 0);
    assert.equal(aggCalls, 1);
    assert.deepEqual(status, {
      subjects: 1,
      materials: {
        total: 3,
        published: 1,
        archived: 1,
        draft: 1,
        gdrive: 2,
        local: 1
      },
      latestDriveModifiedAt: '2026-12-16T10:00:00.000Z'
    });
  } finally {
    Material.find = origFind;
    Material.aggregate = origAgg;
    await connection.close();
  }
});

test('downloadToTempFile writes atomically with no leftover temp files and touches mtime on cache hit', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aktu-gdrive-atomic-'));
  let fetchCount = 0;
  try {
    const client = createDriveClient({}, {
      tempDir: dir,
      oauth: { clientId: 'test', clientSecret: 'test', refreshToken: 'test' },
      fetchImpl: async (_url, init) => {
        if (init.method === 'POST') return Response.json({ access_token: 'tok' });
        fetchCount++;
        return new Response(Buffer.from('%PDF-1.7 test'), {
          status: 200,
          headers: { 'content-type': 'application/pdf', 'content-length': '13' }
        });
      }
    });
    const hash = 'a'.repeat(64);
    const target = await client.downloadToTempFile('file-1', hash);
    assert.equal(fetchCount, 1);
    assert.deepEqual(await readdir(dir), [`${hash}.pdf`]);

    const oldDate = new Date('2020-01-01T00:00:00.000Z');
    await utimes(target, oldDate, oldDate);
    const hitTarget = await client.downloadToTempFile('file-1', hash);
    assert.equal(hitTarget, target);
    assert.equal(fetchCount, 1);
    const afterStat = await stat(target);
    assert.ok(afterStat.mtimeMs > oldDate.getTime() + 1000);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
