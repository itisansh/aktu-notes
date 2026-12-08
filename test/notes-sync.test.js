import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import mongoose from 'mongoose';
import { PDFDocument } from 'pdf-lib';
import { importMaterials } from '../src/services/material-import.service.js';

const SYNC_PATH = './notes-sync/sync.mjs';

test('notes-sync resolves syllabus JSON catalogs, Windows-safe folders, and dry-run import parity when present', async (t) => {
  if (!existsSync(SYNC_PATH)) return;

  const {
    buildEntry,
    buildStarterFolders,
    chunkManifestBatches,
    chunkUploadItems,
    loadSubjectsAndSyllabus,
    parseSubjectFolder,
    resolveNotesDir,
    sanitizeFolderSegment
  } = await import('../notes-sync/sync.mjs');

  const { subjects, yearMeta } = await loadSubjectsAndSyllabus('./notes-sync');
  assert.equal(Object.keys(subjects).length, 104);
  assert.equal(yearMeta[1]?.syllabusVersion, '2026-27');
  assert.equal(yearMeta[2]?.syllabusVersion, '2023-24');
  assert.equal(yearMeta[3]?.syllabusVersion, '2024-25');
  assert.equal(yearMeta[4]?.syllabusVersion, '2025-26');

  // Windows path sanitization removes '/' and forbidden Windows chars
  assert.equal(sanitizeFolderSegment('Internship Assessment / Mini Project'), 'Internship Assessment - Mini Project');

  const starterFolders = buildStarterFolders(subjects, { educators: ['Multi Atoms', 'Core Concepts', 'Bitwise Learning'] });
  assert.ok(starterFolders.some((f) => f.includes('1st Year/Sem 1/Quantum Physics and Applications (AAS101E)/Unit 1')));
  assert.ok(starterFolders.some((f) => f.includes('2nd Year/Sem 3/Data Structure (BCS301)/Unit 1')));
  assert.ok(starterFolders.some((f) => f.includes('3rd Year/Sem 5/Machine Learning Techniques (BCS055)/Unit 1')));
  assert.ok(starterFolders.some((f) => f.includes('4th Year/Sem 7/Artificial Intelligence (BCS701)/Unit 1')));
  assert.ok(starterFolders.includes('Handwritten/Multi Atoms/3rd Year/Sem 5/Database Management Systems (BCS501)/Unit 1'));
  assert.ok(starterFolders.includes('Handwritten/Core Concepts/3rd Year/Sem 5/Database Management Systems (BCS501)/Unit 1'));
  assert.ok(starterFolders.includes('Handwritten/Bitwise Learning/3rd Year/Sem 5/Database Management Systems (BCS501)/Unit 1'));
  assert.equal(starterFolders.some((f) => f.startsWith('Handwritten/3rd Year/')), false);
  assert.equal(starterFolders.some((f) => f.includes('Anshika Bajpai')), false);
  assert.ok(starterFolders.includes('Syllabus/1st Year'));
  for (const folder of starterFolders) {
    for (const seg of folder.split('/')) {
      assert.equal(/[<>:"/\\|?*]/.test(seg), false, `Unsafe Windows folder char in ${folder}`);
    }
  }

  // Canonical code resolution from alias and semester disambiguation
  assert.equal(parseSubjectFolder('Machine Learning Techniques (MLT)', subjects, 5, {}).subject.code, 'BCS055');
  assert.equal(parseSubjectFolder('Python (BCC302)', subjects, 3, {}).subject.code, 'BCC302');
  assert.equal(parseSubjectFolder('Python', subjects, 4, {}).subject.code, 'BCC402');
  assert.equal(
    parseSubjectFolder('Internship Assessment - Mini Project (BCC351)', subjects, 3, {}).subject.name,
    'Internship Assessment / Mini Project'
  );

  // Syllabus year version takes precedence over filename session
  const config = {
    educators: ['Multi Atoms', 'Core Concepts', 'Bitwise Learning'],
    defaultBranches: ['CSE'],
    defaultSyllabusVersion: '2024-25',
    defaultStatus: 'published'
  };
  const sylEntry = buildEntry('Syllabus/1st Year/AKTU_2024-25_Syllabus.pdf', {}, subjects, config, yearMeta);
  assert.equal(sylEntry.subject.code, 'SYLLABUS-Y1');
  assert.equal(sylEntry.subject.syllabusVersion, '2026-27');

  // Verify generated entries validate cleanly against backend importMaterials dry-run
  const dir = await mkdtemp(join(tmpdir(), 'aktu-sync-test-'));
  t.after(async () => rm(dir, { recursive: true, force: true }));

  const relPdf = 'Notes/Bitwise Learning/3rd Year/Sem 5/Machine Learning Techniques (MLT)/MLT_Unit_1.pdf';
  const fullPdf = join(dir, relPdf);
  await mkdir(join(dir, 'Notes/Bitwise Learning/3rd Year/Sem 5/Machine Learning Techniques (MLT)'), { recursive: true });
  const doc = await PDFDocument.create();
  doc.addPage([200, 200]);
  await writeFile(fullPdf, await doc.save());

  const noteEntry = buildEntry(relPdf, {}, subjects, config, yearMeta);
  assert.equal(noteEntry.subject.code, 'BCS055');
  assert.equal(noteEntry.unit, '1');

  const handwrittenEntry = buildEntry(
    'Handwritten/Core Concepts/3rd Year/Sem 5/Database Management Systems (BCS501)/Unit 1/notes.pdf',
    {},
    subjects,
    config,
    yearMeta
  );
  assert.equal(handwrittenEntry.type, 'handwritten');
  assert.equal(handwrittenEntry.source, 'Core Concepts');
  assert.equal(handwrittenEntry.subject.code, 'BCS501');
  assert.equal(handwrittenEntry.unit, '1');

  // Missing or unknown educator folder in Notes/Handwritten must fail instead of defaulting to Multi Atoms
  assert.throws(
    () => buildEntry('Notes/3rd Year/Sem 5/Machine Learning Techniques (BCS055)/Unit 1/notes.pdf', {}, subjects, config, yearMeta),
    /Expected educator folder/
  );
  assert.throws(
    () => buildEntry('Handwritten/Unknown Educator/3rd Year/Sem 5/Database Management Systems (BCS501)/Unit 1/notes.pdf', {}, subjects, config, yearMeta),
    /Expected educator folder/
  );

  const conn = mongoose.createConnection();
  const validated = await importMaterials(conn, [noteEntry], { env: { UPLOAD_DIR: dir }, dryRun: true });
  await conn.close();
  assert.equal(validated.length, 1);
  assert.equal(validated[0].pageCount, 1);

  // Batch chunking protects 1 MB manifest limit and 40 MB tar upload cap
  const bigBatches = chunkManifestBatches(Array.from({ length: 500 }, () => noteEntry));
  assert.ok(bigBatches.length >= 2);
  const tarBatches = chunkUploadItems([
    { relPosix: 'a.pdf', size: 25 * 1024 * 1024 },
    { relPosix: 'b.pdf', size: 25 * 1024 * 1024 }
  ]);
  assert.equal(tarBatches.length, 2);

  // Path helper respects platform conventions
  assert.ok(resolveNotesDir({ localNotesDir: '/mnt/c/Users/anshd/Documents/aktu-notes-library' }).includes('aktu-notes-library'));
});
