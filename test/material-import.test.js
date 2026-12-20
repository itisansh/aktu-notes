import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { createApp } from '../src/app.js';
import { importMaterials } from '../src/services/material-import.service.js';
import { formatImportError } from '../src/scripts/import-materials.js';
import { checkCatalogueValidators, detectValidatorDrift } from '../src/scripts/setup-catalogue.js';
import { MAX_PDF_BYTES, materialDirectory } from '../src/services/material-files.service.js';
import { getMaterialModel } from '../src/models/material.model.js';
import { getSubjectModel } from '../src/models/subject.model.js';
import { InputError } from '../src/utils/errors.js';
import { testConnection } from './helpers/models.js';

test('production PDF storage requires an absolute disk directory', () => {
  assert.throws(() => materialDirectory({ NODE_ENV: 'production' }), /UPLOAD_DIR/);
  assert.throws(() => materialDirectory({ NODE_ENV: 'production', UPLOAD_DIR: 'uploads' }), /UPLOAD_DIR/);
});

test('direct file registration and authenticated PDF delivery', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'aktu-import-test-'));
  const connection = testConnection();
  const env = { UPLOAD_DIR: directory };
  await mkdir(join(directory, 'subject'));
  const pdf = await PDFDocument.create(); pdf.addPage();
  const bytes = await pdf.save();
  await writeFile(join(directory, 'subject', 'unit 1.pdf'), bytes);
  await writeFile(join(directory, 'fake.pdf'), 'not a PDF');
  await writeFile(join(directory, 'oversized.pdf'), '%PDF-');
  await truncate(join(directory, 'oversized.pdf'), MAX_PDF_BYTES + 1);
  const entry = {
    file: 'subject/unit 1.pdf', title: 'Unit 1 handwritten notes', type: 'handwritten',
    source: 'Test author', unit: '1',
    subject: { name: 'Test subject', code: 'TEST101', branches: ['cse'], semester: 1, syllabusVersion: 'test-only' }
  };
  const auth = { handler: () => {}, api: { getSession: async ({ headers }) => headers.get('x-test-session') ? { user: { id: 'student', emailVerified: true }, session: { id: 'test-session' } } : null } };
  const server = createApp(connection, auth, {}, { env }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const getFile = (id, authenticated = true, headers = {}) => fetch(`${origin}/api/materials/${id}/file`, { headers: { ...(authenticated ? { 'x-test-session': 'test' } : {}), ...headers } });
  let result;
  try {
    await t.test('dry-run checks real PDFs and models without writing records or altering files', async () => {
      const validated = await importMaterials(connection, [entry], { env, dryRun: true });
      assert.equal(validated[0].pageCount, 1);
      assert.equal(connection.records.subjects.length, 0);
      assert.equal(connection.records.materials.length, 0);
      assert.deepEqual(new Uint8Array(await readFile(join(directory, entry.file))), bytes);
    });
    await t.test('preflight rejects missing/fake/oversized/escaped files and invalid metadata before writing', async () => {
      for (const bad of [
        { ...entry, file: 'missing.pdf' }, { ...entry, file: 'fake.pdf' },
        { ...entry, file: 'oversized.pdf' }, { ...entry, file: '../outside.pdf' },
        { ...entry, file: 'C:/outside.pdf' }, { ...entry, type: 'executable' },
        { ...entry, subject: { ...entry.subject, semester: 9 } }
      ]) await assert.rejects(importMaterials(connection, [entry, bad], { env }), /Entry/);
      assert.equal(connection.records.subjects.length, 0);
      assert.equal(connection.records.materials.length, 0);
    });
    await t.test('imports keep files in place, store curriculum/hash, and hide drafts and disk paths', async () => {
      [result] = await importMaterials(connection, [entry], { env });
      assert.equal(result.status, 'draft');
      const material = connection.records.materials[0];
      assert.deepEqual(material.branches, ['CSE']);
      assert.match(material.contentHash, /^[a-f\d]{64}$/);
      assert.equal((await getFile(result.id, false)).status, 401);
      assert.equal((await getFile(result.id)).status, 404);
      assert.equal((await (await fetch(`${origin}/api/materials`)).json()).total, 0);
      assert.deepEqual(new Uint8Array(await readFile(join(directory, entry.file))), bytes);
    });
    await t.test('rerunning the manifest updates the same material, and published files support byte ranges', async () => {
      const [published] = await importMaterials(connection, [{ ...entry, status: 'published' }], { env });
      assert.equal(published.id, result.id);
      assert.equal(connection.records.subjects.length, 1);
      assert.equal(connection.records.materials.length, 1);
      const response = await getFile(result.id);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'application/pdf');
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
      const range = await getFile(result.id, true, { Range: 'bytes=0-4' });
      assert.equal(range.status, 206); assert.equal(await range.text(), '%PDF-');
      const catalogue = await (await fetch(`${origin}/api/materials`)).json();
      assert.equal(catalogue.items[0].filePath, undefined);
      assert.match(catalogue.items[0].contentHash, /^[a-f\d]{64}$/);
      assert.equal((await getFile(result.id, false)).status, 200);
      await importMaterials(connection, [{ ...entry, unit: '2', status: 'published' }], { env });
      assert.equal((await getFile(result.id, false)).status, 200);
      assert.equal((await fetch(`${origin}/api/materials/${result.id}/export`)).status, 403);
      await importMaterials(connection, [{ ...entry, unit: '3', status: 'published' }], { env });
      assert.equal((await getFile(result.id, false)).status, 401);
      await importMaterials(connection, [{ ...entry, unit: '1', status: 'published' }], { env });
    });
    await t.test('syllabus imports are filterable, hide private paths and retain authenticated PDF delivery', async () => {
      const [syllabus] = await importMaterials(connection, [{ ...entry, type: 'syllabus', title: 'Subject syllabus', status: 'published' }], { env });
      const response = await fetch(`${origin}/api/materials?type=syllabus&semester=1`);
      assert.equal(response.status, 200);
      const catalogue = await response.json();
      assert.equal(catalogue.total, 1);
      assert.equal(catalogue.items[0].type, 'syllabus');
      assert.equal(catalogue.items[0].filePath, undefined);
      assert.equal((await getFile(syllabus.id, false)).status, 200);
      assert.equal((await fetch(`${origin}/api/materials/${syllabus.id}/export`)).status, 403);
      assert.equal((await getFile(syllabus.id)).status, 200);
      assert.equal((await (await fetch(`${origin}/api/materials?type=notes`)).json()).total, 0);
      await importMaterials(connection, [{ ...entry, status: 'published' }], { env });
    });
    await t.test('a failed material write rolls back its subject changes', async () => {
      connection.failInsert = true;
      await assert.rejects(importMaterials(connection, [{ ...entry, subject: { ...entry.subject, code: 'ROLLBACK' } }], { env }));
      assert.equal(connection.records.subjects.length, 1);
      assert.equal(connection.records.materials.length, 1);
      connection.failInsert = false;
    });
    await t.test('eligible guest PYQs support rendered pages and original PDF exports', async () => {
      await writeFile(join(directory, 'subject', 'pyq.pdf'), bytes);
      const [paper] = await importMaterials(connection, [{
        ...entry, file: 'subject/pyq.pdf', type: 'pyq', title: 'Previous-year question paper', examSession: '2025', status: 'published'
      }], { env });
      const materialUrl = `${origin}/api/materials/${paper.id}`;
      const metadata = await (await fetch(materialUrl)).json();
      const page = await fetch(`${materialUrl}/preview/${metadata.contentHash}/1`);
      assert.equal(page.status, 200);
      assert.equal(page.headers.get('content-type'), 'image/png');
      const image = Buffer.from(await page.arrayBuffer());
      assert.equal(image.subarray(1, 4).toString(), 'PNG');
      assert.equal((await fetch(`${materialUrl}/preview/${metadata.contentHash}/2`)).status, 404);
      assert.equal((await fetch(`${materialUrl}/preview/${'0'.repeat(64)}/1`)).status, 404);
      assert.equal(metadata.guestAccessible, true);
      assert.equal((await getFile(paper.id, false)).status, 200);
      assert.equal((await getFile(paper.id)).status, 200);
      assert.equal((await fetch(`${materialUrl}/export`)).status, 200);
      const headers = { 'x-test-session': 'test' };
      const attachment = await fetch(`${materialUrl}/export`, { headers });
      assert.equal(attachment.status, 200);
      assert.match(attachment.headers.get('content-disposition'), /^attachment;/);
      assert.deepEqual(new Uint8Array(await attachment.arrayBuffer()), bytes);
      assert.equal((await fetch(`${origin}/api/materials/${result.id}/export`, { headers })).status, 403);
      assert.equal((await fetch(`${origin}/api/materials/${result.id}/preview/${metadata.contentHash}/1`)).status, 404);
      for (const year of [2020, 2021]) {
        const file = `subject/pyq-${year}.pdf`;
        await writeFile(join(directory, file), bytes);
        await importMaterials(connection, [{ ...entry, file, type: 'pyq', title: `Paper ${year}`, examSession: String(year), status: 'published' }], { env });
      }
      assert.equal((await (await fetch(materialUrl)).json()).guestAccessible, false);
      assert.equal((await getFile(paper.id, false)).status, 401);
      assert.equal((await fetch(`${materialUrl}/export`)).status, 401);
      const lockedPreview = await fetch(`${materialUrl}/preview/${metadata.contentHash}/1`);
      assert.equal(lockedPreview.status, 401);
      assert.equal(lockedPreview.headers.get('cache-control'), 'no-store');
      assert.equal((await fetch(`${materialUrl}/preview/${metadata.contentHash}/1`, { headers })).status, 200);
      assert.equal((await fetch(`${materialUrl}/export`, { headers })).status, 200);
      const guestList = await (await fetch(`${origin}/api/materials?type=pyq`)).json();
      assert.equal(guestList.items.filter(item => item.guestAccessible).length, 2);
      const paperRecord = connection.records.materials.find(item => String(item._id) === paper.id);
      paperRecord.status = 'archived';
      assert.equal((await fetch(`${materialUrl}/preview/${metadata.contentHash}/1`)).status, 404);
      assert.equal((await fetch(`${materialUrl}/export`, { headers })).status, 404);
    });
    await t.test('archiving withdraws file access and a stored path cannot escape the disk', async () => {
      await importMaterials(connection, [{ ...entry, status: 'archived' }], { env });
      assert.equal((await getFile(result.id)).status, 404);
      connection.records.materials[0].status = 'published';
      connection.records.materials[0].filePath = '../.env';
      assert.equal((await getFile(result.id)).status, 404);
      assert.equal((await fetch(`${origin}/api/admin/materials`, { method: 'POST' })).status, 404);
    });
  } finally {
    await new Promise(resolve => server.close(resolve));
    if (dirname(directory) !== resolve(tmpdir()) || !basename(directory).startsWith('aktu-import-test-')) throw Error('Unexpected cleanup directory');
    await rm(directory, { recursive: true, force: true });
    await connection.close();
  }
});

test('importMaterials caches unique subjectKey upserts and skips duplicate runValidators', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'aktu-import-cache-'));
  const connection = testConnection();
  const env = { UPLOAD_DIR: directory };
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const bytes = await pdf.save();
  await writeFile(join(directory, 'u1.pdf'), bytes);
  await writeFile(join(directory, 'u2.pdf'), bytes);
  await writeFile(join(directory, 'u3.pdf'), bytes);

  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);
  let subjectUpserts = 0;
  let materialUpserts = 0;
  const runValidatorsFlags = [];
  const origSubjectUpsert = Subject.findOneAndUpdate;
  const origMaterialUpsert = Material.findOneAndUpdate;
  Subject.findOneAndUpdate = (filter, update, options = {}) => {
    subjectUpserts += 1;
    runValidatorsFlags.push(options.runValidators);
    return origSubjectUpsert(filter, update, options);
  };
  Material.findOneAndUpdate = (filter, update, options = {}) => {
    materialUpserts += 1;
    runValidatorsFlags.push(options.runValidators);
    return origMaterialUpsert(filter, update, options);
  };

  const sharedSubject = { name: 'Operating Systems', code: 'BCS401', branches: ['CSE'], semester: 4, syllabusVersion: '2024-25' };
  try {
    const results = await importMaterials(connection, [
      { file: 'u1.pdf', title: 'Unit 1', type: 'notes', source: 'Educator A', unit: '1', subject: sharedSubject },
      { file: 'u2.pdf', title: 'Unit 2', type: 'notes', source: 'Educator A', unit: '2', subject: sharedSubject },
      { file: 'u3.pdf', title: 'Unit 3', type: 'notes', source: 'Educator A', unit: '3', subject: sharedSubject }
    ], { env });
    assert.equal(results.length, 3);
    assert.equal(subjectUpserts, 1);
    assert.equal(materialUpserts, 3);
    assert.ok(runValidatorsFlags.every(flag => flag === undefined));
    assert.equal(connection.records.subjects.length, 1);
    assert.equal(connection.records.materials.length, 3);
    assert.ok(connection.records.materials.every(m => String(m.subjectId) === String(connection.records.subjects[0]._id)));
  } finally {
    await rm(directory, { recursive: true, force: true });
    await connection.close();
  }
});

test('formatImportError surfaces safe MongoDB validation and duplicate-key diagnostics', () => {
  assert.equal(formatImportError(new InputError('Entry 1: bad PDF')), 'Entry 1: bad PDF');

  const schemaErr = Object.assign(new Error('mongodb+srv://user:secret@cluster.example/db failed'), {
    code: 121,
    errInfo: {
      details: {
        schemaRulesNotSatisfied: [
          { propertiesNotSatisfied: [{ propertyName: 'type', details: [{ operatorName: 'enum' }] }] }
        ]
      }
    }
  });
  const formatted121 = formatImportError(schemaErr);
  assert.match(formatted121, /code 121/);
  assert.match(formatted121, /type \(enum\)/);
  assert.doesNotMatch(formatted121, /secret|mongodb\+srv/);

  const dupErr = Object.assign(new Error('E11000 duplicate key'), {
    code: 11000,
    keyPattern: { filePath: 1 }
  });
  const formatted11000 = formatImportError(dupErr);
  assert.match(formatted11000, /code 11000/);
  assert.match(formatted11000, /filePath/);

  const networkErr = Object.assign(new Error('connection timed out to mongodb+srv://secret'), {
    name: 'MongoServerSelectionError'
  });
  const formattedNet = formatImportError(networkErr);
  assert.match(formattedNet, /MongoServerSelectionError/);
  assert.doesNotMatch(formattedNet, /secret/);
});

test('setup-catalogue detects Atlas $jsonSchema enum drift without modifying data', async () => {
  const drifted = [
    {
      name: 'materials',
      options: {
        validator: {
          $jsonSchema: {
            properties: {
              type: { enum: ['notes', 'handwritten', 'pyq'] },
              status: { enum: ['draft', 'published', 'archived'] }
            }
          }
        }
      }
    }
  ];
  const warnings = detectValidatorDrift(drifted);
  assert.equal(warnings.length, 1);
  assert.deepEqual(warnings[0].missingEnums, ['syllabus']);
  assert.equal(warnings[0].collection, 'materials');
  assert.equal(warnings[0].field, 'type');

  const logged = [];
  const listFilters = [];
  const fakeDb = {
    listCollections: (filter) => {
      listFilters.push(filter);
      return { toArray: async () => drifted };
    }
  };
  const checked = await checkCatalogueValidators(fakeDb, msg => logged.push(msg));
  assert.equal(listFilters.length, 1);
  assert.equal(listFilters[0]?.name, undefined);
  assert.equal(checked.length, 1);
  assert.equal(logged.length, 1);
  assert.match(logged[0], /syllabus/);
  assert.match(logged[0], /untouched/);

  const aligned = [
    {
      name: 'materials',
      options: {
        validator: {
          $jsonSchema: {
            properties: {
              type: { enum: ['notes', 'handwritten', 'pyq', 'syllabus'] },
              status: { enum: ['draft', 'published', 'archived'] }
            }
          }
        }
      }
    }
  ];
  assert.deepEqual(detectValidatorDrift(aligned), []);
});
