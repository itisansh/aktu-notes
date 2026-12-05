import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { connectDatabase } from '../database/db.js';
import { getSubjectModel } from '../models/subject.model.js';
import { getMaterialModel } from '../models/material.model.js';
import { importMaterials } from '../services/material-import.service.js';
import { createApp } from '../app.js';

const { connection } = await connectDatabase();
const testConnection = connection.useDb(`${connection.name}_import_test`, { useCache: true });
const Subject = getSubjectModel(testConnection);
const Material = getMaterialModel(testConnection);
const key = randomUUID();
const filename = `${key}.pdf`;
const code = `CHECK-${key}`.toUpperCase();
const directory = await mkdtemp(join(tmpdir(), 'aktu-import-check-'));
let server;
try {
  await Subject.createCollection(); await Material.createCollection();
  await Subject.createIndexes(); await Material.createIndexes();
  const pdf = await PDFDocument.create(); pdf.addPage();
  const bytes = await pdf.save();
  await writeFile(join(directory, filename), bytes);
  const env = { UPLOAD_DIR: directory };
  const entry = {
    file: filename, title: 'Synthetic PDF import check', source: 'Automated check', type: 'handwritten',
    subject: { name: 'Synthetic subject', code, branches: ['CSE'], semester: 1, syllabusVersion: 'test-only' }
  };
  await importMaterials(testConnection, [entry], { env, dryRun: true });
  assert.equal(await Material.countDocuments({ filePath: filename }), 0);
  const [draft] = await importMaterials(testConnection, [entry], { env });
  const [published] = await importMaterials(testConnection, [{ ...entry, status: 'published' }], { env });
  assert.equal(draft.id, published.id);
  assert.equal(await Material.countDocuments({ filePath: filename }), 1);
  assert.equal((await Material.findById(published.id).lean()).filePath, undefined);
  assert.deepEqual(new Uint8Array(await readFile(join(directory, filename))), bytes);
  const auth = { handler: () => {}, api: { getSession: async ({ headers }) => headers.get('x-test-session') ? { user: { id: 'test-user', emailVerified: true }, session: { id: 'test-session' } } : null } };
  server = createApp(testConnection, auth, {}, { env }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/materials/${published.id}/file`;
  assert.equal((await fetch(url)).status, 401);
  const response = await fetch(url, { headers: { 'x-test-session': 'test' } });
  assert.equal(response.status, 200);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
  const range = await fetch(url, { headers: { 'x-test-session': 'test', Range: 'bytes=0-4' } });
  assert.equal(range.status, 206); assert.equal(await range.text(), '%PDF-');
  console.log('PASS: real Mongoose transactions, PDF registration, repeat import, publication, authenticated delivery and byte ranges. Only synthetic test data was used.');
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  try {
    await Material.deleteMany({ filePath: filename });
    await Subject.deleteMany({ code, syllabusVersion: 'test-only' });
  } finally {
    await connection.close();
    if (dirname(directory) !== resolve(tmpdir()) || !basename(directory).startsWith('aktu-import-check-')) throw Error('Unexpected cleanup directory');
    await rm(directory, { recursive: true, force: true });
  }
}
