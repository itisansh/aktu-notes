import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { PDFDocument } from 'pdf-lib';
import { importMaterials } from '../src/services/material-import.service.js';

const syncDir = fileURLToPath(new URL('../notes-sync/', import.meta.url));

test('notes-sync resolves syllabus JSON catalogs, Windows-safe folders, and dry-run import parity when present', async (t) => {
  if (!existsSync(join(syncDir, 'sync.mjs'))) return t.skip('Local notes-sync tools are unavailable.');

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

  const { subjects, yearMeta } = await loadSubjectsAndSyllabus(syncDir);
  assert.equal(Object.keys(subjects).length, 106);
  assert.equal(yearMeta[1]?.syllabusVersion, '2026-27');
  assert.equal(yearMeta[2]?.syllabusVersion, '2023-24');
  assert.equal(yearMeta[3]?.syllabusVersion, '2024-25');
  assert.equal(yearMeta[4]?.syllabusVersion, '2025-26');

  // Windows path sanitization removes '/' and forbidden Windows chars
  assert.equal(sanitizeFolderSegment('Internship Assessment / Mini Project'), 'Internship Assessment - Mini Project');

  const starterFolders = buildStarterFolders(subjects, { educators: ['Multi Atoms', 'Core Concepts', 'Bitwise Learning'] });
  assert.ok(starterFolders.includes('Notes/Multi Atoms/1st Year/Sem 1/Quantum Physics and Applications (AAS101E)'));
  assert.ok(starterFolders.includes('Notes/Multi Atoms/1st Year/Sem 2/Quantum Physics and Applications (AAS201E)'));
  assert.ok(starterFolders.includes('Notes/Multi Atoms/2nd Year/Sem 3/Mathematics-IV (BAS303)'));
  assert.ok(starterFolders.includes('Notes/Multi Atoms/2nd Year/Sem 4/Mathematics-IV (BAS403)'));
  assert.ok(starterFolders.includes('Notes/Multi Atoms/3rd Year/Sem 5/Constitution of India (BNC501)'));
  assert.ok(starterFolders.includes('Notes/Multi Atoms/3rd Year/Sem 6/Constitution of India (BNC601)'));
  assert.ok(starterFolders.includes('PYQs/1st Year/Sem 2/Quantum Physics and Applications (AAS201E)'));
  assert.ok(starterFolders.includes('PYQs/3rd Year/Sem 6/Constitution of India (BNC601)'));
  assert.ok(starterFolders.includes('PYQs/3rd Year/Sem 5/Cloud Computing (BCAM051)'));
  assert.ok(starterFolders.includes('PYQs/3rd Year/Sem 5/Artificial Intelligence (BCAI501)'));
  assert.ok(starterFolders.includes('Notes/Multi Atoms/2nd Year/Sem 3/Data Structure (BCS301)'));
  assert.ok(starterFolders.includes('Notes/Multi Atoms/3rd Year/Sem 5/Machine Learning Techniques (BCS055)'));
  assert.ok(starterFolders.includes('Notes/Multi Atoms/4th Year/Sem 7/Artificial Intelligence (BCS701)'));
  assert.ok(starterFolders.includes('Handwritten/Multi Atoms/3rd Year/Sem 5/Database Management Systems (BCS501)'));
  assert.ok(starterFolders.includes('Handwritten/Core Concepts/3rd Year/Sem 5/Database Management Systems (BCS501)'));
  assert.ok(starterFolders.includes('Handwritten/Bitwise Learning/3rd Year/Sem 5/Database Management Systems (BCS501)'));
  assert.ok(starterFolders.includes('Labs/3rd Year/Sem 5/Database Management Systems Lab (BCS551)'));
  assert.equal(starterFolders.includes('Notes/Multi Atoms/3rd Year/Sem 5/Database Management Systems Lab (BCS551)'), false);
  assert.equal(starterFolders.some((f) => f.includes('/Unit 1')), false);
  assert.equal(starterFolders.some((f) => f.includes('/All Units')), false);
  assert.equal(starterFolders.some((f) => f.startsWith('One Shot/')), false);
  assert.equal(starterFolders.some((f) => f.endsWith('/One Shot')), false);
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

  const labEntry = buildEntry('Labs/3rd Year/Sem 5/Database Management Systems Lab (BCS551)/DBMS_Lab_Manual.pdf', {}, subjects, config, yearMeta);
  assert.equal(labEntry.type, 'notes');
  assert.equal(labEntry.source, 'AKTU Lab');
  assert.equal(labEntry.subject.code, 'BCS551');
  assert.doesNotMatch(labEntry.title, /One Shot/i);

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
  assert.match(noteEntry.title, /One Shot/i);

  const customAllNotesEntry = buildEntry(
    'Notes/Bitwise Learning/3rd Year/Sem 5/Database Management Systems (BCS501)/All Notes.pdf',
    {},
    subjects,
    config,
    yearMeta
  );
  assert.equal(customAllNotesEntry.unit, undefined);
  assert.equal(customAllNotesEntry.title, 'Database Management Systems — All Notes');

  const customPyqSolvedEntry = buildEntry(
    'Notes/Bitwise Learning/3rd Year/Sem 5/Database Management Systems (BCS501)/4 year pyqs solved.pdf',
    {},
    subjects,
    config,
    yearMeta
  );
  assert.equal(customPyqSolvedEntry.unit, undefined);
  assert.equal(customPyqSolvedEntry.title, 'Database Management Systems — 4 Year PYQs Solved');

  const unitPyqSolutionsEntry = buildEntry(
    'Notes/Bitwise Learning/2nd Year/Sem 4/Mathematics-IV (BAS403)/MATH IV UNIT 3 LAST 4 YEARS PYQs SOLUTIONS (pyqs).pdf',
    {},
    subjects,
    config,
    yearMeta
  );
  assert.equal(unitPyqSolutionsEntry.unit, '3');
  assert.doesNotMatch(unitPyqSolutionsEntry.title, /One Shot/i);
  assert.match(unitPyqSolutionsEntry.title, /LAST 4 YEARS PYQs SOLUTIONS/i);

  const handwrittenEntry = buildEntry(
    'Handwritten/Core Concepts/3rd Year/Sem 5/Database Management Systems (BCS501)/DBMS Unit-1 notes.pdf',
    {},
    subjects,
    config,
    yearMeta
  );
  assert.equal(handwrittenEntry.type, 'handwritten');
  assert.equal(handwrittenEntry.source, 'Core Concepts');
  assert.equal(handwrittenEntry.subject.code, 'BCS501');
  assert.equal(handwrittenEntry.unit, '1');
  assert.doesNotMatch(handwrittenEntry.title, /One Shot/i);

  const pdfTitleFallbackEntry = buildEntry(
    'Notes/Core Concepts/3rd Year/Sem 5/Database Management Systems (BCS501)/notes.pdf',
    {},
    subjects,
    config,
    yearMeta,
    { pdfTitle: 'DBMS Unit-2 Complete Notes' }
  );
  assert.equal(pdfTitleFallbackEntry.type, 'notes');
  assert.equal(pdfTitleFallbackEntry.unit, '2');

  const oneShotFilenameEntry = buildEntry(
    'Notes/Bitwise Learning/3rd Year/Sem 5/Machine Learning Techniques (BCS055)/MLT_One_Shot.pdf',
    {},
    subjects,
    config,
    yearMeta
  );
  assert.equal(oneShotFilenameEntry.unit, 'ALL');
  assert.match(oneShotFilenameEntry.title, /One Shot/i);

  const cloudPyqRel = 'PYQs/3rd Year/Sem 5/Cloud Computing (BCAM051)/BCAM051 2024-25.pdf';
  const aiPyqRel = 'PYQs/3rd Year/Sem 5/Artificial Intelligence (BCAI501)/BCAI501 2024-25.pdf';
  await mkdir(join(dir, 'PYQs/3rd Year/Sem 5/Cloud Computing (BCAM051)'), { recursive: true });
  await mkdir(join(dir, 'PYQs/3rd Year/Sem 5/Artificial Intelligence (BCAI501)'), { recursive: true });
  await writeFile(join(dir, cloudPyqRel), await doc.save());
  await writeFile(join(dir, aiPyqRel), await doc.save());

  const cloudPyqEntry = buildEntry(cloudPyqRel, {}, subjects, config, yearMeta);
  assert.equal(cloudPyqEntry.type, 'pyq');
  assert.equal(cloudPyqEntry.subject.code, 'BCAM051');
  assert.equal(cloudPyqEntry.subject.semester, 5);
  assert.deepEqual(cloudPyqEntry.subject.branches, ['CSE', 'CSE-AIML']);
  assert.equal(cloudPyqEntry.examSession, '2024-25');

  const aiPyqEntry = buildEntry(aiPyqRel, {}, subjects, config, yearMeta);
  assert.equal(aiPyqEntry.type, 'pyq');
  assert.equal(aiPyqEntry.subject.code, 'BCAI501');
  assert.equal(aiPyqEntry.subject.semester, 5);
  assert.deepEqual(aiPyqEntry.subject.branches, ['CSE', 'CSE-AIML']);
  assert.equal(aiPyqEntry.examSession, '2024-25');

  assert.throws(
    () => buildEntry('One Shot/Multi Atoms/3rd Year/Sem 5/Database Management Systems (BCS501)/DBMS.pdf', {}, subjects, config, yearMeta),
    /Invalid folder layout/
  );

  // Missing or unknown educator folder in Notes/Handwritten must fail instead of defaulting to Multi Atoms
  assert.throws(
    () => buildEntry('Notes/3rd Year/Sem 5/Machine Learning Techniques (BCS055)/notes.pdf', {}, subjects, config, yearMeta),
    /Expected educator folder/
  );
  assert.throws(
    () => buildEntry('Handwritten/Unknown Educator/3rd Year/Sem 5/Database Management Systems (BCS501)/notes.pdf', {}, subjects, config, yearMeta),
    /Expected educator folder/
  );

  const conn = mongoose.createConnection();
  const validated = await importMaterials(conn, [noteEntry, cloudPyqEntry, aiPyqEntry], { env: { UPLOAD_DIR: dir }, dryRun: true });
  await conn.close();
  assert.equal(validated.length, 3);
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

test('notes-sync compress selects oversized PDFs, steps presets safely, and protects originals on failure', async (t) => {
  if (!existsSync(join(syncDir, 'compress.mjs'))) return t.skip('Local notes-sync compressor is unavailable.');

  const {
    QUALITY_PRESETS,
    buildGhostscriptArgs,
    compressPdfFile,
    ensureGhostscript,
    findTargetPdfs,
    parseCompressArgs
  } = await import('../notes-sync/compress.mjs');
  const { resolveCommand } = await import('../notes-sync/commands.mjs');

  assert.equal(resolveCommand('compress')?.alias, 'compress');
  assert.ok(resolveCommand('compress')?.script.endsWith('compress.mjs'));

  const parsed = parseCompressArgs(['--dry-run', '--oversized-only', '--max-mb=24.5', '--dir=/tmp/notes']);
  assert.equal(parsed.dryRun, true);
  assert.equal(parsed.oversizedOnly, true);
  assert.equal(parsed.includeAll, false);
  assert.equal(parsed.maxBytes, Math.floor(24.5 * 1024 * 1024));
  assert.equal(parsed.dirOverride, resolve('/tmp/notes'));
  assert.throws(() => parseCompressArgs(['--max-mb=0']), /Invalid --max-mb/);

  assert.throws(
    () => ensureGhostscript('gs', () => ({ error: new Error('ENOENT'), status: null })),
    /Ghostscript \(gs\) is not installed/
  );

  const gsArgs = buildGhostscriptArgs('/in.pdf', '/out.pdf', QUALITY_PRESETS[0]);
  assert.ok(gsArgs.includes('-sDEVICE=pdfwrite'));
  assert.ok(gsArgs.includes('-dColorImageResolution=300'));
  assert.ok(gsArgs.includes('-dColorConversionStrategy=/LeaveColorUnchanged'));
  assert.ok(gsArgs.includes('-sOutputFile=/out.pdf'));

  const dir = await mkdtemp(join(tmpdir(), 'aktu-compress-test-'));
  t.after(async () => rm(dir, { recursive: true, force: true }));

  const createValidPdf = async (filePath, pages = 1, extraBytes = 0) => {
    const doc = await PDFDocument.create();
    for (let i = 0; i < pages; i += 1) doc.addPage([200, 200]);
    if (extraBytes > 0) {
      doc.setSubject(randomBytes(extraBytes).toString('hex'));
    }
    const bytes = await doc.save();
    await writeFile(filePath, bytes);
    return bytes;
  };

  const smallPdf = join(dir, 'small.pdf');
  const bigPdf = join(dir, 'big.pdf');
  const smallBytes = await createValidPdf(smallPdf, 1, 0);
  const bigBytes = await createValidPdf(bigPdf, 2, 4000);

  const threshold = smallBytes.length + 100;
  const allFound = await findTargetPdfs([dir], { maxBytes: threshold });
  assert.equal(allFound.length, 2);
  const oversizedOnly = await findTargetPdfs([dir], { maxBytes: threshold, includeAll: false });
  assert.deepEqual(
    oversizedOnly.map((x) => x.fullPath),
    [bigPdf]
  );

  // Files <= maxBytes only try the first high-quality 300 DPI preset and preserve original if not smaller
  let smallCalls = 0;
  const smallSkipRes = await compressPdfFile(smallPdf, {
    maxBytes: threshold,
    runProcess: (_bin, args) => {
      smallCalls += 1;
      const outFile = args.find((a) => a.startsWith('-sOutputFile=')).slice('-sOutputFile='.length);
      return spawnWriteSync(outFile, Buffer.concat([Buffer.from(smallBytes), Buffer.from('\n')]));
    }
  });
  assert.equal(smallCalls, 1);
  assert.equal(smallSkipRes.status, 'skipped-not-smaller');
  assert.deepEqual(await readFile(smallPdf), Buffer.from(smallBytes));

  // Dry-run does not invoke gs or modify the file
  const dryRes = await compressPdfFile(bigPdf, {
    maxBytes: threshold,
    dryRun: true,
    runProcess: () => {
      throw new Error('Should not run gs in dry-run');
    }
  });
  assert.equal(dryRes.status, 'dry-run');
  assert.equal(dryRes.pageCount, 2);

  // Steps from first preset (too big) to second preset (fits under threshold)
  const compressedBytes = await createValidPdf(join(dir, 'template-compressed.pdf'), 2, 0);
  const stillTooBigBytes = await createValidPdf(join(dir, 'template-still-big.pdf'), 2, 2500);
  let callIndex = 0;
  const stepRes = await compressPdfFile(bigPdf, {
    maxBytes: threshold,
    runProcess: (_bin, args) => {
      const outArg = args.find((a) => a.startsWith('-sOutputFile='));
      const outFile = outArg.slice('-sOutputFile='.length);
      callIndex += 1;
      const payload = callIndex === 1 ? stillTooBigBytes : compressedBytes;
      return spawnWriteSync(outFile, payload);
    }
  });
  assert.equal(stepRes.status, 'compressed');
  assert.equal(stepRes.preset, QUALITY_PRESETS[1].name);
  assert.equal((await readFile(bigPdf)).length, compressedBytes.length);

  // Preserves original if gs corrupts page count or fails to meet maxBytes
  const wrongPagesBytes = await createValidPdf(join(dir, 'template-wrong-pages.pdf'), 1, 0);
  await writeFile(bigPdf, bigBytes);
  await assert.rejects(
    () =>
      compressPdfFile(bigPdf, {
        maxBytes: threshold,
        runProcess: (_bin, args) => {
          const outFile = args.find((a) => a.startsWith('-sOutputFile=')).slice('-sOutputFile='.length);
          return spawnWriteSync(outFile, wrongPagesBytes);
        }
      }),
    /Page count changed/
  );
  assert.deepEqual(await readFile(bigPdf), Buffer.from(bigBytes));
});

function spawnWriteSync(outFile, bytes) {
  writeFileSync(outFile, bytes);
  return { status: 0, stdout: '', stderr: '' };
}
