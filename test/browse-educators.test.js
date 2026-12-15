import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { createApp } from '../src/app.js';
import { getMaterialModel } from '../src/models/material.model.js';
import { importMaterials } from '../src/services/material-import.service.js';
import { testConnection } from './helpers/models.js';
import {
  catalogueQuery,
  parseCatalogueSearch,
  sourcesQuery,
  subjectMaterialScope
} from '../src/utils/catalogueQuery.js';

test('catalogueQuery and sourcesQuery validate educator source and type filters', () => {
  assert.deepEqual(catalogueQuery({ type: 'notes', source: 'Multi Atoms' }, true).filter, {
    status: 'published',
    type: 'notes',
    source: 'Multi Atoms'
  });
  assert.deepEqual(catalogueQuery({ type: 'notes,handwritten' }, true).filter, {
    status: 'published',
    type: { $in: ['notes', 'handwritten'] }
  });
  assert.deepEqual(subjectMaterialScope({ type: 'notes', source: 'Bitwise Learning', year: '3' }), {
    status: 'published',
    semester: { $in: [5, 6] },
    type: 'notes',
    source: 'Bitwise Learning'
  });
  assert.deepEqual(sourcesQuery({ type: 'notes', year: '3' }), {
    status: 'published',
    semester: { $in: [5, 6] },
    type: 'notes'
  });
  assert.deepEqual(sourcesQuery({ type: 'notes', includeAll: 'true' }), {
    status: 'published',
    type: 'notes'
  });
  assert.equal(parseCatalogueSearch('one-shot').kind, 'one-shot');
  assert.equal(parseCatalogueSearch('one-shot').textSearch, null);
  assert.equal(parseCatalogueSearch('DBMS one-shot').textSearch, 'DBMS');
  assert.equal(parseCatalogueSearch('MLT_one-shot').kind, 'one-shot');
  assert.equal(parseCatalogueSearch('MLT_one-shot').textSearch, 'MLT');
  assert.throws(() => catalogueQuery({ source: '   ' }, true));
  assert.throws(() => catalogueQuery({ type: 'notes,bogus' }, true));
  assert.throws(() => sourcesQuery({ unknown: 'x' }));
  assert.throws(() => sourcesQuery({ includeAll: 'invalid' }));
});

test('educator sources, subject folders, and materials never mix educators', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'aktu-educator-test-'));
  const connection = testConnection();
  const env = { UPLOAD_DIR: directory };

  await mkdir(join(directory, 'bitwise'), { recursive: true });
  await mkdir(join(directory, 'multi'), { recursive: true });
  await mkdir(join(directory, 'drafts'), { recursive: true });

  const pdf = await PDFDocument.create();
  pdf.addPage();
  const bytes = await pdf.save();

  await writeFile(join(directory, 'bitwise', 'mlt-u1.pdf'), bytes);
  await writeFile(join(directory, 'bitwise', 'mlt-u2.pdf'), bytes);
  await writeFile(join(directory, 'multi', 'mlt-u1.pdf'), bytes);
  await writeFile(join(directory, 'multi', 'dbms-u1.pdf'), bytes);
  await writeFile(join(directory, 'drafts', 'core-u1.pdf'), bytes);

  const mltSubject = {
    name: 'Machine Learning Techniques',
    code: 'MLT',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25'
  };
  const dbmsSubject = {
    name: 'Database Management Systems',
    code: 'BCS501',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25'
  };

  await importMaterials(
    connection,
    [
      {
        file: 'bitwise/mlt-u1.pdf',
        title: 'MLT Unit 1',
        type: 'notes',
        source: 'Bitwise Learning',
        unit: '1',
        status: 'published',
        subject: mltSubject
      },
      {
        file: 'bitwise/mlt-u2.pdf',
        title: 'MLT Unit 2',
        type: 'notes',
        source: 'Bitwise Learning',
        unit: '2',
        status: 'published',
        subject: mltSubject
      },
      {
        file: 'multi/mlt-u1.pdf',
        title: 'MLT Unit 1',
        type: 'notes',
        source: 'Multi Atoms',
        unit: '1',
        status: 'published',
        subject: mltSubject
      },
      {
        file: 'multi/dbms-u1.pdf',
        title: 'DBMS Unit 1',
        type: 'notes',
        source: 'Multi Atoms',
        unit: '1',
        status: 'published',
        subject: dbmsSubject
      },
      {
        file: 'drafts/core-u1.pdf',
        title: 'Draft Core Concepts',
        type: 'notes',
        source: 'Core Concepts',
        unit: '1',
        status: 'draft',
        subject: mltSubject
      }
    ],
    { env }
  );

  const auth = {
    handler: () => {},
    api: {
      getSession: async ({ headers }) =>
        headers.get('x-test-session') ? { user: { id: 'student', emailVerified: true }, session: { id: 's1' } } : null
    }
  };
  const server = createApp(connection, auth, {}, { env, minSourceThreshold: false }).listen(0, '127.0.0.1');
  await new Promise(resolveListen => server.once('listening', resolveListen));
  const origin = `http://127.0.0.1:${server.address().port}`;

  const Material = getMaterialModel(connection);
  let aggregateCount = 0;
  let materialFindCount = 0;
  const origAggregate = Material.aggregate;
  const origMaterialFind = Material.find;
  Material.aggregate = async pipeline => {
    aggregateCount += 1;
    return origAggregate(pipeline);
  };
  Material.find = filter => {
    materialFindCount += 1;
    return origMaterialFind(filter);
  };

  try {
    // 1. /api/sources lists only published educators with accurate per-year counts.
    const sourcesRes = await fetch(`${origin}/api/sources?type=notes`);
    assert.equal(sourcesRes.status, 200);
    assert.equal(aggregateCount, 1);
    assert.equal(materialFindCount, 0);
    const sourcesJson = await sourcesRes.json();
    assert.deepEqual(
      sourcesJson.items.map(item => ({
        source: item.source,
        materialCount: item.materialCount,
        subjectCount: item.subjectCount,
        y3: item.years['3']
      })),
      [
        { source: 'Bitwise Learning', materialCount: 2, subjectCount: 1, y3: { materials: 2, subjects: 1 } },
        { source: 'Multi Atoms', materialCount: 2, subjectCount: 2, y3: { materials: 2, subjects: 2 } }
      ]
    );

    // 2. Subjects scoped to Bitwise Learning + Year 3 show only MLT (not DBMS).
    const bitwiseSubjects = await (
      await fetch(`${origin}/api/subjects?type=notes&source=${encodeURIComponent('Bitwise Learning')}&year=3`)
    ).json();
    assert.equal(bitwiseSubjects.total, 1);
    assert.equal(bitwiseSubjects.items[0].code, 'MLT');
    assert.equal(bitwiseSubjects.items[0].materialCount, 2);

    // 3. Subjects scoped to Multi Atoms + Year 3 show both MLT and DBMS.
    const multiSubjects = await (
      await fetch(`${origin}/api/subjects?type=notes&source=${encodeURIComponent('Multi Atoms')}&year=3`)
    ).json();
    assert.equal(multiSubjects.total, 2);
    const mltId = bitwiseSubjects.items[0]._id;

    // 3b. Searching by subject respects educator selection and clearing educator returns all matching subjects.
    const searchBitwiseDbms = await (
      await fetch(`${origin}/api/subjects?q=Database&source=${encodeURIComponent('Bitwise Learning')}`)
    ).json();
    assert.equal(searchBitwiseDbms.total, 0);

    const searchMultiDbms = await (
      await fetch(`${origin}/api/subjects?q=Database&source=${encodeURIComponent('Multi Atoms')}`)
    ).json();
    assert.equal(searchMultiDbms.total, 1);
    assert.equal(searchMultiDbms.items[0].code, 'BCS501');

    const searchClearedEducator = await (
      await fetch(`${origin}/api/subjects?q=Machine`)
    ).json();
    assert.equal(searchClearedEducator.total, 1);
    assert.equal(searchClearedEducator.items[0].code, 'MLT');

    // 4. Empty collection for educator/year with no published materials.
    const emptyCore = await (
      await fetch(`${origin}/api/subjects?type=notes&source=${encodeURIComponent('Core Concepts')}&year=3`)
    ).json();
    assert.equal(emptyCore.total, 0);
    assert.deepEqual(emptyCore.items, []);

    const emptyYear1 = await (
      await fetch(`${origin}/api/subjects?type=notes&source=${encodeURIComponent('Bitwise Learning')}&year=1`)
    ).json();
    assert.equal(emptyYear1.total, 0);

    // 5. Materials for MLT filtered by Bitwise Learning never include Multi Atoms (and vice versa).
    const bitwiseMlt = await (
      await fetch(`${origin}/api/materials?subjectId=${mltId}&type=notes&source=${encodeURIComponent('Bitwise Learning')}`)
    ).json();
    assert.equal(bitwiseMlt.total, 2);
    assert.ok(bitwiseMlt.items.every(item => item.source === 'Bitwise Learning'));

    const multiMlt = await (
      await fetch(`${origin}/api/materials?subjectId=${mltId}&type=notes&source=${encodeURIComponent('Multi Atoms')}`)
    ).json();
    assert.equal(multiMlt.total, 1);
    assert.ok(multiMlt.items.every(item => item.source === 'Multi Atoms'));

    // 6. PDF access rules remain consistent: Unit 1 free for guest, Unit 2 requires auth.
    const unit1 = bitwiseMlt.items.find(item => item.unit === '1');
    const unit2 = bitwiseMlt.items.find(item => item.unit === '2');
    assert.equal((await fetch(`${origin}/api/materials/${unit1._id}/file`)).status, 200);
    assert.equal((await fetch(`${origin}/api/materials/${unit2._id}/file`)).status, 401);
    assert.equal(
      (await fetch(`${origin}/api/materials/${unit2._id}/file`, { headers: { 'x-test-session': 'ok' } })).status,
      200
    );

    // 7. Universal Notes (type=notes,handwritten) and explicit one-shot search work cleanly.
    await mkdir(join(directory, 'core'), { recursive: true });
    await writeFile(join(directory, 'core', 'dbms-handwritten-u1.pdf'), bytes);
    await writeFile(join(directory, 'multi', 'dbms-oneshot.pdf'), bytes);
    await importMaterials(
      connection,
      [
        {
          file: 'core/dbms-handwritten-u1.pdf',
          title: 'DBMS Unit 1 Handwritten Notes',
          type: 'handwritten',
          source: 'Core Concepts',
          unit: '1',
          status: 'published',
          subject: dbmsSubject
        },
        {
          file: 'multi/dbms-oneshot.pdf',
          title: 'DBMS One Shot Revision',
          type: 'notes',
          source: 'Multi Atoms',
          unit: 'ALL',
          status: 'published',
          subject: dbmsSubject
        }
      ],
      { env }
    );

    const combinedSources = await (
      await fetch(`${origin}/api/sources?type=notes,handwritten`)
    ).json();
    assert.ok(combinedSources.items.some(item => item.source === 'Core Concepts' && item.materialCount === 1));

    const coreSubjects = await (
      await fetch(`${origin}/api/subjects?type=notes,handwritten&source=${encodeURIComponent('Core Concepts')}`)
    ).json();
    assert.equal(coreSubjects.total, 1);
    assert.equal(coreSubjects.items[0].code, 'BCS501');

    const dbmsId = coreSubjects.items[0]._id;
    const allDbmsNotes = await (
      await fetch(`${origin}/api/materials?subjectId=${dbmsId}&type=notes,handwritten`)
    ).json();
    assert.equal(allDbmsNotes.total, 3);
    assert.ok(allDbmsNotes.items.some(item => item.type === 'handwritten' && item.source === 'Core Concepts'));
    assert.ok(allDbmsNotes.items.some(item => /One Shot/i.test(item.title)));

    // Explicit "one-shot" search returns only One Shot materials & matching subjects (not "Unit 1" notes).
    const oneShotOnly = await (
      await fetch(`${origin}/api/materials?q=one-shot`)
    ).json();
    assert.equal(oneShotOnly.total, 1);
    assert.equal(oneShotOnly.items[0].title, 'DBMS One Shot Revision');
    assert.deepEqual(catalogueQuery({ type: 'notes', q: 'one shot', limit: '50' }, true).filter, {
      status: 'published',
      type: 'notes',
      isOneShot: true
    });

    const oneShotSubjects = await (
      await fetch(`${origin}/api/subjects?q=one-shot`)
    ).json();
    assert.equal(oneShotSubjects.total, 1);
    assert.equal(oneShotSubjects.items[0].code, 'BCS501');
    assert.equal(oneShotSubjects.items[0].materialCount, 1);

    // Subjects with more available materials are sorted on top.
    const sortedMulti = await (
      await fetch(`${origin}/api/subjects?type=notes,handwritten&source=${encodeURIComponent('Multi Atoms')}&year=3`)
    ).json();
    assert.deepEqual(
      sortedMulti.items.map(item => ({ code: item.code, count: item.materialCount })),
      [
        { code: 'BCS501', count: 2 },
        { code: 'MLT', count: 1 }
      ]
    );

    // Odd and even semesters remain strictly isolated (Sem 5 notes never appear under Sem 6).
    await writeFile(join(directory, 'coi-sem5-notes.pdf'), bytes);
    await writeFile(join(directory, 'coi-sem6-pyq.pdf'), bytes);
    await importMaterials(
      connection,
      [
        {
          file: 'coi-sem5-notes.pdf',
          title: 'Constitution of India — Unit 1 COI Notes',
          type: 'notes',
          source: 'Core Concepts',
          status: 'published',
          unit: '1',
          subject: { name: 'Constitution of India', code: 'BNC501', branches: ['CSE'], semester: 5, syllabusVersion: '2024-25' }
        },
        {
          file: 'coi-sem6-pyq.pdf',
          title: 'Constitution of India — BNC601 2024-25 PYQ',
          type: 'pyq',
          source: 'AKTU',
          status: 'published',
          examSession: '2024-25',
          subject: { name: 'Constitution of India', code: 'BNC601', branches: ['CSE'], semester: 6, syllabusVersion: '2024-25' }
        }
      ],
      { env }
    );

    const sem6CoiList = await (await fetch(`${origin}/api/subjects?q=BNC601&semester=6`)).json();
    const sem6CoiId = sem6CoiList.items[0]._id;
    const sem6Notes = await (
      await fetch(`${origin}/api/materials?subjectId=${sem6CoiId}&type=notes,handwritten&semester=6`)
    ).json();
    assert.equal(sem6Notes.total, 0);

    // Common subjects across odd/even semesters share PYQs in both semesters without affecting Notes.
    const sem5CoiPyqSubjects = await (
      await fetch(`${origin}/api/subjects?type=pyq&semester=5`)
    ).json();
    assert.ok(sem5CoiPyqSubjects.items.some(item => item.code === 'BNC501' && item.materialCount === 1));
    const sem5CoiId = sem5CoiPyqSubjects.items.find(item => item.code === 'BNC501')._id;
    const sem5CoiPyqs = await (
      await fetch(`${origin}/api/materials?subjectId=${sem5CoiId}&type=pyq&semester=5`)
    ).json();
    assert.equal(sem5CoiPyqs.total, 1);

    // Labs are served directly via /api/labs, excluded from /api/subjects, and never pollute /api/sources.
    assert.equal((await (await fetch(`${origin}/api/labs?year=3`)).json()).items.length, 0);
    await writeFile(join(directory, 'dbms-lab.pdf'), bytes);
    await importMaterials(
      connection,
      [
        {
          file: 'dbms-lab.pdf',
          title: 'Database Management Systems Lab',
          type: 'notes',
          source: 'AKTU Lab',
          status: 'published',
          subject: { name: 'Database Management Systems Lab', code: 'BCS551', branches: ['CSE'], semester: 5, syllabusVersion: '2024-25' }
        }
      ],
      { env }
    );
    const labsRes = await (await fetch(`${origin}/api/labs?year=3`)).json();
    assert.equal(labsRes.items.length, 1);
    assert.equal(labsRes.items[0].subjectCode, 'BCS551');
    assert.equal(labsRes.items[0].subjectName, 'Database Management Systems Lab');
    const year3Subjects = await (await fetch(`${origin}/api/subjects?type=notes,handwritten&year=3`)).json();
    assert.equal(year3Subjects.items.some(item => item.code === 'BCS551'), false);
    const notesSources = await (await fetch(`${origin}/api/sources?type=notes,handwritten`)).json();
    assert.equal(notesSources.items.some(item => item.source === 'AKTU Lab'), false);
  } finally {
    await new Promise(resolveClose => server.close(resolveClose));
    if (dirname(directory) !== resolve(tmpdir()) || !basename(directory).startsWith('aktu-educator-test-')) {
      throw Error('Unexpected cleanup directory');
    }
    await rm(directory, { recursive: true, force: true });
    await connection.close();
  }
});

test('GET /api/sources filters top-level low-volume educators while keeping subject drilldown, includeAll, handwritten, and file access intact', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'aktu-educator-threshold-test-'));
  const connection = testConnection();
  const env = { UPLOAD_DIR: directory };

  await mkdir(join(directory, 'multi'), { recursive: true });
  await mkdir(join(directory, 'gateway'), { recursive: true });
  await mkdir(join(directory, 'shortnotes'), { recursive: true });
  await mkdir(join(directory, 'ec'), { recursive: true });

  const pdf = await PDFDocument.create();
  pdf.addPage();
  const bytes = await pdf.save();

  const subjects = [
    { name: 'Database Management Systems', code: 'BCS501', branches: ['CSE'], semester: 5, syllabusVersion: '2024-25' },
    { name: 'Machine Learning Techniques', code: 'BCS502', branches: ['CSE'], semester: 5, syllabusVersion: '2024-25' },
    { name: 'Design and Analysis of Algorithm', code: 'BCS503', branches: ['CSE'], semester: 5, syllabusVersion: '2024-25' },
    { name: 'Compiler Design', code: 'BCS601', branches: ['CSE'], semester: 6, syllabusVersion: '2024-25' },
    { name: 'Computer Networks', code: 'BCS602', branches: ['CSE'], semester: 6, syllabusVersion: '2024-25' },
    { name: 'Software Engineering', code: 'BCS603', branches: ['CSE'], semester: 6, syllabusVersion: '2024-25' }
  ];
  const sharedSubject = subjects[0];

  const entries = [];
  const addEntry = async ({ folder, filename, title, type, source, unit, subject }) => {
    const relPath = `${folder}/${filename}`;
    await writeFile(join(directory, relPath), bytes);
    entries.push({ file: relPath, title, type, source, unit, status: 'published', subject });
  };

  // Multi Atoms: 12 materials across 6 subjects (6 handwritten across 3 subjects + 6 notes across 6 subjects)
  for (let i = 0; i < 3; i += 1) {
    await addEntry({
      folder: 'multi',
      filename: `hw-s${i}-u1.pdf`,
      title: `${subjects[i].code} Handwritten Unit 1`,
      type: 'handwritten',
      source: 'Multi Atoms',
      unit: '1',
      subject: subjects[i]
    });
    await addEntry({
      folder: 'multi',
      filename: `hw-s${i}-u2.pdf`,
      title: `${subjects[i].code} Handwritten Unit 2`,
      type: 'handwritten',
      source: 'Multi Atoms',
      unit: '2',
      subject: subjects[i]
    });
  }
  for (let i = 0; i < 6; i += 1) {
    await addEntry({
      folder: 'multi',
      filename: `notes-s${i}-u3.pdf`,
      title: `${subjects[i].code} Notes Unit 3`,
      type: 'notes',
      source: 'Multi Atoms',
      unit: '3',
      subject: subjects[i]
    });
  }

  // Gateway Classes: 10 materials across 5 subjects (9 notes + 1 handwritten)
  for (let i = 0; i < 5; i += 1) {
    await addEntry({
      folder: 'gateway',
      filename: `gw-s${i}-u1.pdf`,
      title: `${subjects[i].code} Gateway Unit 1`,
      type: 'notes',
      source: 'Gateway Classes',
      unit: '1',
      subject: subjects[i]
    });
    await addEntry({
      folder: 'gateway',
      filename: `gw-s${i}-u2.pdf`,
      title: `${subjects[i].code} Gateway Unit 2`,
      type: i === 0 ? 'handwritten' : 'notes',
      source: 'Gateway Classes',
      unit: '2',
      subject: subjects[i]
    });
  }

  // ShortNotes4U: 2 handwritten notes across 1 subject (below both top-level and handwritten thresholds)
  await addEntry({
    folder: 'shortnotes',
    filename: 'sn-u1.pdf',
    title: 'DBMS Short Handwritten Unit 1',
    type: 'handwritten',
    source: 'ShortNotes4U',
    unit: '1',
    subject: sharedSubject
  });
  await addEntry({
    folder: 'shortnotes',
    filename: 'sn-u2.pdf',
    title: 'DBMS Short Handwritten Unit 2',
    type: 'handwritten',
    source: 'ShortNotes4U',
    unit: '2',
    subject: sharedSubject
  });

  // EC Academy: 1 Unit 1 note on sharedSubject
  const ecEntryIndex = entries.length;
  await addEntry({
    folder: 'ec',
    filename: 'ec-dbms-u1.pdf',
    title: 'DBMS Unit 1 EC Academy',
    type: 'notes',
    source: 'EC Academy',
    unit: '1',
    subject: sharedSubject
  });

  const imported = await importMaterials(connection, entries, { env });
  const ecMaterialId = imported[ecEntryIndex].id;

  const auth = {
    handler: () => {},
    api: {
      getSession: async () => null
    }
  };
  const server = createApp(connection, auth, {}, { env }).listen(0, '127.0.0.1');
  await new Promise(resolveListen => server.once('listening', resolveListen));
  const origin = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Top-level /api/sources?type=notes,handwritten returns only Multi Atoms & Gateway Classes sorted by materialCount desc.
    const topLevelRes = await fetch(`${origin}/api/sources?type=notes,handwritten`);
    assert.equal(topLevelRes.status, 200);
    const topLevelJson = await topLevelRes.json();
    assert.deepEqual(
      topLevelJson.items.map(item => ({ source: item.source, materialCount: item.materialCount, subjectCount: item.subjectCount })),
      [
        { source: 'Multi Atoms', materialCount: 12, subjectCount: 6 },
        { source: 'Gateway Classes', materialCount: 10, subjectCount: 5 }
      ]
    );

    // Resolve sharedSubjectId from /api/subjects
    const subjectsRes = await fetch(`${origin}/api/subjects?type=notes,handwritten`);
    assert.equal(subjectsRes.status, 200);
    const subjectsJson = await subjectsRes.json();
    const sharedSubjectDoc = subjectsJson.items.find(item => item.code === sharedSubject.code);
    assert.ok(sharedSubjectDoc);
    const sharedSubjectId = sharedSubjectDoc._id;

    // 2. Subject drilldown STILL returns EC Academy alongside the major educators.
    const drilldownRes = await fetch(`${origin}/api/sources?subjectId=${sharedSubjectId}&type=notes,handwritten`);
    assert.equal(drilldownRes.status, 200);
    const drilldownJson = await drilldownRes.json();
    const drilldownSources = drilldownJson.items.map(item => item.source);
    assert.ok(drilldownSources.includes('EC Academy'));
    assert.ok(drilldownSources.includes('Multi Atoms'));
    assert.ok(drilldownSources.includes('Gateway Classes'));

    // 3. includeAll=true returns ALL educators including EC Academy and ShortNotes4U.
    const includeAllRes = await fetch(`${origin}/api/sources?type=notes,handwritten&includeAll=true`);
    assert.equal(includeAllRes.status, 200);
    const includeAllJson = await includeAllRes.json();
    assert.deepEqual(
      includeAllJson.items.map(item => item.source).sort(),
      ['EC Academy', 'Gateway Classes', 'Multi Atoms', 'ShortNotes4U']
    );

    // 4. type=handwritten applies subjectCount >= 3 && materialCount >= 6 (Multi Atoms visible, ShortNotes4U hidden).
    const handwrittenRes = await fetch(`${origin}/api/sources?type=handwritten`);
    assert.equal(handwrittenRes.status, 200);
    const handwrittenJson = await handwrittenRes.json();
    assert.deepEqual(
      handwrittenJson.items.map(item => item.source),
      ['Multi Atoms']
    );

    // 5. EC Academy's hidden-from-top-level material remains accessible via materials, subjects, and file download.
    const materialsRes = await fetch(`${origin}/api/materials?subjectId=${sharedSubjectId}&type=notes,handwritten`);
    assert.equal(materialsRes.status, 200);
    const materialsJson = await materialsRes.json();
    assert.ok(materialsJson.items.some(item => item._id === ecMaterialId && item.source === 'EC Academy'));

    const ecFileRes = await fetch(`${origin}/api/materials/${ecMaterialId}/file`);
    assert.equal(ecFileRes.status, 200);
    assert.equal(ecFileRes.headers.get('content-type'), 'application/pdf');
    await ecFileRes.arrayBuffer();
  } finally {
    await new Promise(resolveClose => server.close(resolveClose));
    if (dirname(directory) !== resolve(tmpdir()) || !basename(directory).startsWith('aktu-educator-threshold-test-')) {
      throw Error('Unexpected cleanup directory');
    }
    await rm(directory, { recursive: true, force: true });
    await connection.close();
  }
});
