import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { createApp } from '../src/app.js';
import { importMaterials } from '../src/services/material-import.service.js';
import { MAX_PDF_BYTES, materialDirectory } from '../src/services/material-files.service.js';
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
      assert.equal((await getFile(syllabus.id, false)).status, 401);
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
