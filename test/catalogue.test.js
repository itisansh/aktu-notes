import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogueQuery, isIncludeAllSources, objectId, sourcesQuery, subjectMaterialScope } from '../src/utils/catalogueQuery.js';
import { createCatalogueService, invalidateCatalogueCache } from '../src/services/catalogue.service.js';
import { InputError } from '../src/utils/errors.js';
import { testConnection } from './helpers/models.js';
import { getSubjectModel } from '../src/models/subject.model.js';
import { getMaterialModel } from '../src/models/material.model.js';

test('material reads always exclude unpublished items', () => {
  assert.equal(catalogueQuery({}, true).filter.status, 'published');
  assert.throws(() => catalogueQuery({ status: 'draft' }, true));
});
test('rejects injections, repeated filters and unbounded pagination', () => {
  for (const q of [{ branch: { $ne: '' } }, { semester: '1.5' }, { page: '0' }, { limit: '10000' }, { q: ['a', 'b'] }, { $where: 'true' }]) assert.throws(() => catalogueQuery(q));
  assert.throws(() => objectId('invalid'));
});
test('filters retain curriculum context and normalize branch', () => {
  const { filter, page, limit } = catalogueQuery({ branch: 'cse', semester: '5', syllabusVersion: '2024-25', page: '2', limit: '10' });
  assert.deepEqual(filter, { branches: 'CSE', semester: 5, syllabusVersion: '2024-25' });
  assert.equal(page, 2); assert.equal(limit, 10);
});

test('academic year covers exactly two semesters and rejects conflicting semester filters', () => {
  assert.deepEqual(catalogueQuery({ year: '3' }).filter, { semester: { $in: [5, 6] } });
  assert.deepEqual(catalogueQuery({ year: '3', semester: '6' }, true).filter, { status: 'published', semester: 6 });
  for (const query of [{ year: '0' }, { year: '5' }, { year: ['3'] }, { year: '3', semester: '2' }]) assert.throws(() => catalogueQuery(query));
});

test('query helpers reject null/array queries safely and page 1 avoids redundant countDocuments', async () => {
  assert.deepEqual(catalogueQuery().filter, {});
  for (const bad of [null, [], 'str']) {
    assert.throws(() => catalogueQuery(bad), /Invalid filter value/);
    assert.throws(() => sourcesQuery(bad), /Invalid filter value/);
    assert.throws(() => subjectMaterialScope(bad), /Invalid filter value/);
  }

  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  await Subject.create({ name: 'Algorithms', code: 'BCS503', branches: ['CSE'], semester: 5, syllabusVersion: '2024-25' });
  let countCalls = 0;
  const originalCount = Subject.countDocuments;
  Subject.countDocuments = async filter => {
    countCalls += 1;
    return originalCount(filter);
  };
  const service = createCatalogueService(connection, { minSourceThreshold: false });
  const page1 = await service.listSubjects({});
  assert.equal(page1.total, 1);
  assert.equal(countCalls, 0);
  const fullPage = await service.listSubjects({ limit: '1' });
  assert.equal(fullPage.total, 1);
  assert.equal(countCalls, 0);
});

test('listSubjects avoids countDocuments and excludes non-theory subjects before sorting and pagination', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  for (let i = 1; i <= 3; i += 1) {
    await Subject.create({ name: `Subject ${i}`, code: `BCS50${i}`, branches: ['CSE'], semester: 5, syllabusVersion: '2024-25' });
  }
  await Subject.create({ name: 'Database Lab', code: 'BCS551', branches: ['CSE'], semester: 5, syllabusVersion: '2024-25' });
  let countCalls = 0;
  const originalCount = Subject.countDocuments;
  Subject.countDocuments = async filter => {
    countCalls += 1;
    return originalCount(filter);
  };
  const service = createCatalogueService(connection, { minSourceThreshold: false });

  // Unscoped pagination excludes non-theory subjects before slicing, so total is 3 across every page.
  const page1 = await service.listSubjects({ page: '1', limit: '2' });
  assert.equal(page1.items.length, 2);
  assert.equal(page1.total, 3);
  assert.equal(page1.page, 1);
  assert.equal(page1.limit, 2);
  assert.ok(page1.items.every(item => item.code !== 'BCS551'));
  assert.equal(countCalls, 0);

  const partialPage2 = await service.listSubjects({ page: '2', limit: '2' });
  assert.equal(partialPage2.items.length, 1);
  assert.equal(partialPage2.total, 3);
  assert.ok(partialPage2.items.every(item => item.code !== 'BCS551'));
  assert.equal(countCalls, 0);

  const emptyPage3 = await service.listSubjects({ page: '3', limit: '2' });
  assert.equal(emptyPage3.items.length, 0);
  assert.equal(emptyPage3.total, 3);
  assert.equal(countCalls, 0);
});

test('listSources and scoped listSubjects use Material.aggregate with bounded $in pagination', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  const createdSubjects = [];
  for (let i = 1; i <= 3; i += 1) {
    const subj = await Subject.create({
      name: i === 2 ? 'Database Systems' : `Subject ${i}`,
      code: `BCS50${i}`,
      branches: ['CSE'],
      semester: 5 + (i === 3 ? 1 : 0),
      syllabusVersion: '2024-25'
    });
    createdSubjects.push(subj);
    await Material.create({
      title: `Unit 1 for ${subj.code}`,
      subjectId: subj._id,
      type: 'notes',
      status: 'published',
      source: 'Bitwise Learning',
      branches: ['CSE'],
      semester: subj.semester,
      syllabusVersion: '2024-25'
    });
  }

  let aggregateCalls = 0;
  let materialFindCalls = 0;
  const origAggregate = Material.aggregate;
  const origFind = Material.find;
  Material.aggregate = async pipeline => {
    aggregateCalls += 1;
    return origAggregate(pipeline);
  };
  Material.find = filter => {
    materialFindCalls += 1;
    return origFind(filter);
  };

  let lastSubjectInLength = 0;
  const origSubjectFind = Subject.find;
  Subject.find = filter => {
    if (filter?._id?.$in) lastSubjectInLength = filter._id.$in.length;
    return origSubjectFind(filter);
  };

  const service = createCatalogueService(connection, { minSourceThreshold: false });

  const sources = await service.listSources({ type: 'notes' });
  assert.equal(sources.items.length, 1);
  assert.equal(sources.items[0].subjectCount, 3);
  assert.equal(sources.items[0].years['3'].subjects, 3);
  assert.equal(aggregateCalls, 1);
  assert.equal(materialFindCalls, 0);

  const paged = await service.listSubjects({ type: 'notes', source: 'Bitwise Learning', page: '2', limit: '2' });
  assert.equal(paged.total, 3);
  assert.equal(paged.items.length, 1);
  assert.equal(paged.items[0].materialCount, 1);
  assert.equal(lastSubjectInLength, 1);
  assert.equal(aggregateCalls, 2);
  assert.equal(materialFindCalls, 0);

  const searched = await service.listSubjects({ q: 'Database', type: 'notes', source: 'Bitwise Learning' });
  assert.equal(searched.total, 1);
  assert.equal(searched.items[0].code, 'BCS502');
  assert.equal(searched.items[0].materialCount, 1);
  assert.equal(aggregateCalls, 3);
  assert.equal(materialFindCalls, 0);

  // Unscoped subject list also attaches materialCount and puts subjects with files above 0-file subjects.
  const emptySubj = await Subject.create({ name: 'Empty Subject', code: 'BCS509', branches: ['CSE'], semester: 5, syllabusVersion: '2024-25' });
  assert.ok(emptySubj._id);
  const unscoped = await service.listSubjects({ semester: '5' });
  assert.equal(unscoped.items.at(-1).code, 'BCS509');
  assert.equal(unscoped.items.at(-1).materialCount, 0);
  assert.ok(unscoped.items[0].materialCount >= 1);
});

test('scoped listSubjects filters branch and excludes labs before pagination slicing', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  const lab = await Subject.create({ name: 'Cloud Computing Lab', code: 'BCS751', branches: ['CSE'], semester: 7, syllabusVersion: '2025-26' });
  const cse = await Subject.create({ name: 'Cloud Computing', code: 'BCS071', branches: ['CSE'], semester: 7, syllabusVersion: '2025-26' });
  const aiml = await Subject.create({ name: 'Deep Learning', code: 'BAD071', branches: ['CSE-AIML'], semester: 7, syllabusVersion: '2025-26' });

  for (const [subj, count] of [[lab, 5], [cse, 3], [aiml, 2]]) {
    for (let i = 0; i < count; i += 1) {
      await Material.create({
        title: `${subj.name} Note ${i + 1}`,
        subjectId: subj._id,
        type: 'notes',
        status: 'published',
        source: subj === lab ? 'AKTU Lab' : 'Multi Atoms',
        branches: subj.branches,
        semester: 7,
        syllabusVersion: '2025-26'
      });
    }
  }

  const service = createCatalogueService(connection, { minSourceThreshold: false });
  const aimlPage = await service.listSubjects({ type: 'notes', branch: 'CSE-AIML', limit: '1', page: '1' });
  assert.equal(aimlPage.total, 1);
  assert.equal(aimlPage.items.length, 1);
  assert.equal(aimlPage.items[0].code, 'BAD071');

  const csePage = await service.listSubjects({ type: 'notes', year: '4', limit: '2', page: '1' });
  assert.equal(csePage.total, 2);
  assert.deepEqual(csePage.items.map(item => item.code), ['BCS071', 'BAD071']);
});

test('Sem 5 elective codes (BCS05x) remain visible in Notes and PYQs while Sem 5 labs (BCS55x) stay excluded', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  const da = await Subject.create({ name: 'Data Analytics', code: 'BCS052', branches: ['CSE'], semester: 5, syllabusVersion: '2024-25' });
  const mlt = await Subject.create({ name: 'Machine Learning Techniques', code: 'BCS055', branches: ['CSE'], semester: 5, syllabusVersion: '2024-25' });
  const lab = await Subject.create({ name: 'Database Management Systems Lab', code: 'BCS551', branches: ['CSE'], semester: 5, syllabusVersion: '2024-25' });

  for (const subj of [da, mlt, lab]) {
    await Material.create({
      title: `${subj.name} Unit 1`,
      subjectId: subj._id,
      type: 'notes',
      status: 'published',
      source: subj === lab ? 'AKTU Lab' : 'Multi Atoms',
      branches: ['CSE'],
      semester: 5,
      syllabusVersion: '2024-25'
    });
    if (subj !== lab) {
      await Material.create({
        title: `${subj.name} PYQ 2024-25`,
        subjectId: subj._id,
        type: 'pyq',
        status: 'published',
        source: 'AKTU',
        branches: ['CSE'],
        semester: 5,
        syllabusVersion: '2024-25'
      });
    }
  }

  const service = createCatalogueService(connection, { minSourceThreshold: false });
  const notesSubjects = await service.listSubjects({ type: 'notes', source: 'Multi Atoms', year: '3' });
  assert.deepEqual(
    notesSubjects.items.map(item => item.code).sort(),
    ['BCS052', 'BCS055']
  );

  const pyqSubjects = await service.listSubjects({ type: 'pyq', year: '3', semester: '5' });
  assert.deepEqual(
    pyqSubjects.items.map(item => item.code).sort(),
    ['BCS052', 'BCS055']
  );

  // Adding BCAM051 and BCAI501 PYQs exposes them dynamically in universal 3rd-year PYQ browsing.
  const bcam = await Subject.create({ name: 'Cloud Computing', code: 'BCAM051', branches: ['CSE', 'CSE-AIML'], semester: 5, syllabusVersion: '2024-25' });
  const bcai = await Subject.create({ name: 'Artificial Intelligence', code: 'BCAI501', branches: ['CSE', 'CSE-AIML'], semester: 5, syllabusVersion: '2024-25' });
  for (const subj of [bcam, bcai]) {
    await Material.create({
      title: `${subj.name} — ${subj.code} 2024-25 PYQ`,
      subjectId: subj._id,
      type: 'pyq',
      status: 'published',
      source: 'AKTU',
      examSession: '2024-25',
      branches: subj.branches,
      semester: 5,
      syllabusVersion: '2024-25'
    });
  }

  const universalPyqSubjects = await service.listSubjects({ type: 'pyq', year: '3' });
  assert.deepEqual(
    universalPyqSubjects.items.map(item => item.code).sort(),
    ['BCAI501', 'BCAM051', 'BCS052', 'BCS055']
  );
});

test('sourcesQuery allows includeAll without adding it to the MongoDB filter and rejects invalid values', () => {
  assert.equal(isIncludeAllSources(), false);
  assert.equal(isIncludeAllSources({}), false);

  for (const [raw, expected] of [
    ['true', true],
    ['1', true],
    ['false', false],
    ['0', false],
    [true, true],
    [false, false]
  ]) {
    assert.equal(isIncludeAllSources({ includeAll: raw }), expected);
    const filter = sourcesQuery({ type: 'notes', includeAll: raw });
    assert.deepEqual(filter, { status: 'published', type: 'notes' });
    assert.equal('includeAll' in filter, false);
  }

  for (const bad of ['yes', '', '   ', ['true'], 1, null]) {
    assert.throws(
      () => isIncludeAllSources({ includeAll: bad }),
      err => err instanceof InputError && /Invalid filter value/.test(err.message)
    );
    assert.throws(
      () => sourcesQuery({ includeAll: bad }),
      err => err instanceof InputError && /Invalid filter value/.test(err.message)
    );
  }
});

test('listSources enforces scope-aware thresholds, includeAll caching, subjectId drilldown, year scaling, and pyq exemption', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  // 3 Year-3 subjects (sem 5) and 2 Year-2 subjects (sem 3).
  const subjects = [];
  for (let i = 0; i < 5; i += 1) {
    const semester = i < 3 ? 5 : 3;
    subjects.push(
      await Subject.create({
        name: `Core Subject ${i + 1}`,
        code: `BCS${semester}0${i + 1}`,
        branches: ['CSE'],
        semester,
        syllabusVersion: '2024-25'
      })
    );
  }
  const sharedSubject = subjects[0];

  // Major educator: 5 subjects, 10 notes (6 across 3 subjects in Year 3).
  for (const subj of subjects) {
    for (let u = 1; u <= 2; u += 1) {
      await Material.create({
        title: `${subj.name} Unit ${u}`,
        subjectId: subj._id,
        type: 'notes',
        status: 'published',
        source: 'Gateway Classes',
        branches: ['CSE'],
        semester: subj.semester,
        syllabusVersion: '2024-25'
      });
    }
  }

  // Single-note educator on sharedSubject: hidden at global notes scope, kept on includeAll & subjectId drilldown.
  await Material.create({
    title: `${sharedSubject.name} Unit 1 EC`,
    subjectId: sharedSubject._id,
    type: 'notes',
    status: 'published',
    source: 'EC Academy',
    branches: ['CSE'],
    semester: sharedSubject.semester,
    syllabusVersion: '2024-25'
  });

  // Year-3 depth educator: 4 notes across 1 subject in Year 3 -> hidden globally (< 5 subjects / < 10 notes),
  // shown when year='3' applies OR threshold (materialCount >= 4 || subjectCount >= 3).
  for (let i = 0; i < 4; i += 1) {
    await Material.create({
      title: `${subjects[1].name} Year3 Depth Note ${i + 1}`,
      subjectId: subjects[1]._id,
      type: 'notes',
      status: 'published',
      source: 'Year3 Educator',
      branches: ['CSE'],
      semester: subjects[1].semester,
      syllabusVersion: '2024-25'
    });
  }

  // Year-3 breadth educator: 3 notes across 3 subjects in Year 3 -> hidden globally,
  // shown when year='3' applies OR threshold via subjectCount >= 3.
  for (const subj of [subjects[0], subjects[1], subjects[2]]) {
    await Material.create({
      title: `${subj.name} Year3 Breadth Note`,
      subjectId: subj._id,
      type: 'notes',
      status: 'published',
      source: 'Year3 Breadth',
      branches: ['CSE'],
      semester: subj.semester,
      syllabusVersion: '2024-25'
    });
  }

  // Year-3 below-threshold educator: 1 subject & 2 notes -> hidden even in year='3'.
  for (let i = 0; i < 2; i += 1) {
    await Material.create({
      title: `${subjects[1].name} Tiny Note ${i + 1}`,
      subjectId: subjects[1]._id,
      type: 'notes',
      status: 'published',
      source: 'Tiny Year3',
      branches: ['CSE'],
      semester: subjects[1].semester,
      syllabusVersion: '2024-25'
    });
  }

  // Single PYQ source: never thresholded.
  await Material.create({
    title: `${sharedSubject.name} 2024-25 PYQ`,
    subjectId: sharedSubject._id,
    type: 'pyq',
    status: 'published',
    source: 'AKTU',
    examSession: '2024-25',
    branches: ['CSE'],
    semester: sharedSubject.semester,
    syllabusVersion: '2024-25'
  });

  let aggregateCalls = 0;
  const origAggregate = Material.aggregate;
  Material.aggregate = async pipeline => {
    aggregateCalls += 1;
    return origAggregate(pipeline);
  };

  const service = createCatalogueService(connection);

  // Default notes,handwritten scope hides EC Academy (and smaller educators) with 1 aggregate call.
  const defaultSources = await service.listSources({ type: 'notes,handwritten' });
  assert.deepEqual(defaultSources.items.map(item => item.source), ['Gateway Classes']);
  assert.equal(aggregateCalls, 1);

  // includeAll='true' returns all educators and caches separately from the default call.
  const allSources = await service.listSources({ type: 'notes,handwritten', includeAll: 'true' });
  assert.deepEqual(
    allSources.items.map(item => item.source),
    ['Gateway Classes', 'Year3 Educator', 'Year3 Breadth', 'Tiny Year3', 'EC Academy']
  );
  assert.equal(aggregateCalls, 2);

  // Repeated calls hit their respective cache entries without additional aggregates.
  assert.deepEqual((await service.listSources({ type: 'notes,handwritten' })).items.map(i => i.source), ['Gateway Classes']);
  assert.equal((await service.listSources({ type: 'notes,handwritten', includeAll: 'true' })).items.length, 5);
  assert.equal(aggregateCalls, 2);

  // invalidateCatalogueCache clears both cached entries.
  invalidateCatalogueCache(connection);
  await service.listSources({ type: 'notes,handwritten' });
  assert.equal(aggregateCalls, 3);
  await service.listSources({ type: 'notes,handwritten', includeAll: 'true' });
  assert.equal(aggregateCalls, 4);

  // Subject -> Educators drilldown preserves 1-note educator without thresholding.
  const subjectSources = await service.listSources({ subjectId: String(sharedSubject._id), type: 'notes,handwritten' });
  assert.deepEqual(
    subjectSources.items.map(item => item.source),
    ['Gateway Classes', 'EC Academy', 'Year3 Breadth']
  );

  // Year-scoped threshold applies OR rule: materialCount >= 4 || subjectCount >= 3.
  const year3Sources = await service.listSources({ type: 'notes,handwritten', year: '3' });
  assert.deepEqual(
    year3Sources.items.map(item => item.source),
    ['Gateway Classes', 'Year3 Educator', 'Year3 Breadth']
  );
  assert.deepEqual(
    year3Sources.items.map(item => ({ source: item.source, materialCount: item.materialCount, subjectCount: item.subjectCount })),
    [
      { source: 'Gateway Classes', materialCount: 6, subjectCount: 3 },
      { source: 'Year3 Educator', materialCount: 4, subjectCount: 1 },
      { source: 'Year3 Breadth', materialCount: 3, subjectCount: 3 }
    ]
  );

  // PYQ scope returns 1-note PYQ sources without thresholding.
  const pyqSources = await service.listSources({ type: 'pyq' });
  assert.deepEqual(pyqSources.items.map(item => item.source), ['AKTU']);
});

test('listSources applies handwritten threshold (3 subjects, 6 notes) and falls back when no source meets threshold', async () => {
  // 1) Handwritten threshold: subjectCount >= 3 && materialCount >= 6.
  const hwConn = testConnection();
  const HwSubject = getSubjectModel(hwConn);
  const HwMaterial = getMaterialModel(hwConn);

  const hwSubjects = [];
  for (let i = 1; i <= 3; i += 1) {
    hwSubjects.push(
      await HwSubject.create({
        name: `HW Subject ${i}`,
        code: `BCS51${i}`,
        branches: ['CSE'],
        semester: 5,
        syllabusVersion: '2024-25'
      })
    );
  }

  for (const subj of hwSubjects) {
    for (let i = 1; i <= 2; i += 1) {
      await HwMaterial.create({
        title: `${subj.name} Handwritten ${i}`,
        subjectId: subj._id,
        type: 'handwritten',
        status: 'published',
        source: 'Handwritten Major',
        branches: ['CSE'],
        semester: 5,
        syllabusVersion: '2024-25'
      });
    }
  }

  // 2 subjects, 5 handwritten notes -> below handwritten threshold (3 subjects, 6 notes).
  for (const [subj, count] of [[hwSubjects[0], 3], [hwSubjects[1], 2]]) {
    for (let i = 1; i <= count; i += 1) {
      await HwMaterial.create({
        title: `${subj.name} Minor HW ${i}`,
        subjectId: subj._id,
        type: 'handwritten',
        status: 'published',
        source: 'Handwritten Minor',
        branches: ['CSE'],
        semester: 5,
        syllabusVersion: '2024-25'
      });
    }
  }

  const hwService = createCatalogueService(hwConn);
  const filteredHw = await hwService.listSources({ type: 'handwritten' });
  assert.deepEqual(filteredHw.items.map(item => item.source), ['Handwritten Major']);

  const allHw = await hwService.listSources({ type: 'handwritten', includeAll: 'true' });
  assert.deepEqual(allHw.items.map(item => item.source), ['Handwritten Major', 'Handwritten Minor']);

  // 2) Small-catalogue fallback: when no source meets threshold, still returns available sources.
  const smallConn = testConnection();
  const SmallSubject = getSubjectModel(smallConn);
  const SmallMaterial = getMaterialModel(smallConn);

  const s1 = await SmallSubject.create({ name: 'Small Subj 1', code: 'BCS101', branches: ['CSE'], semester: 1, syllabusVersion: '2024-25' });
  const s2 = await SmallSubject.create({ name: 'Small Subj 2', code: 'BCS102', branches: ['CSE'], semester: 1, syllabusVersion: '2024-25' });
  await SmallMaterial.create({
    title: 'Small Note 1',
    subjectId: s1._id,
    type: 'notes',
    status: 'published',
    source: 'Alpha Notes',
    branches: ['CSE'],
    semester: 1,
    syllabusVersion: '2024-25'
  });
  await SmallMaterial.create({
    title: 'Small Note 2',
    subjectId: s2._id,
    type: 'notes',
    status: 'published',
    source: 'Beta Notes',
    branches: ['CSE'],
    semester: 1,
    syllabusVersion: '2024-25'
  });

  const smallService = createCatalogueService(smallConn);
  const fallbackSources = await smallService.listSources({ type: 'notes' });
  assert.deepEqual(fallbackSources.items.map(item => item.source), ['Alpha Notes', 'Beta Notes']);
});

test('listSubjects projects shortName & aliases and listMaterials projects paperCode & examParity', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  const subj = await Subject.create({
    name: 'Web Technology',
    code: 'BCS502',
    shortName: 'WT',
    category: 'Core',
    aliases: ['WT', 'Web Tech', 'KCS052', 'KCS602'],
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25'
  });

  await Material.create({
    title: 'WT — KCS052 2022-23 (Odd) [PYQ]',
    subjectId: subj._id,
    type: 'pyq',
    status: 'published',
    source: 'AKTU',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25',
    examSession: '2022-23',
    paperCode: 'KCS052',
    examParity: 'Odd',
    storageProvider: 'gdrive',
    driveFileId: 'secret-drive-id',
    drivePath: 'B.Tech/CSE/PYQs/3rd Year/Sem 5/Web Technology (BCS502)/KCS052-2022-23.pdf'
  });

  const service = createCatalogueService(connection, { minSourceThreshold: false });

  for (const query of [{}, { semester: '5' }, { type: 'pyq', semester: '5' }, { type: 'pyq', year: '3' }]) {
    const res = await service.listSubjects(query);
    assert.equal(res.items.length, 1);
    assert.equal(res.items[0].shortName, 'WT');
    assert.deepEqual(res.items[0].aliases, ['WT', 'Web Tech', 'KCS052', 'KCS602']);
  }

  const mats = await service.listMaterials({ type: 'pyq', subjectId: String(subj._id) });
  assert.equal(mats.items.length, 1);
  assert.equal(mats.items[0].paperCode, 'KCS052');
  assert.equal(mats.items[0].examParity, 'Odd');
  assert.equal(mats.items[0].examSession, '2022-23');
  assert.equal(mats.items[0].driveFileId, undefined);
  assert.equal(mats.items[0].drivePath, undefined);
});

test('listSources supports year/semester handwritten OR rules, custom thresholds, tie-break sorting, and scoped caching', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  const y4Sem7Subj1 = await Subject.create({ name: 'Cloud Computing', code: 'BCS071', branches: ['CSE'], semester: 7, syllabusVersion: '2025-26' });
  const y4Sem7Subj2 = await Subject.create({ name: 'Deep Learning', code: 'BCS072', branches: ['CSE'], semester: 7, syllabusVersion: '2025-26' });
  const y4Sem8Subj3 = await Subject.create({ name: 'Big Data', code: 'BCS081', branches: ['CSE'], semester: 8, syllabusVersion: '2025-26' });

  const createNote = (subject, source, type = 'handwritten') =>
    Material.create({
      title: `${subject.code} ${source} Note ${Math.random()}`,
      subjectId: subject._id,
      type,
      status: 'published',
      source,
      branches: ['CSE'],
      semester: subject.semester,
      syllabusVersion: '2025-26'
    });

  // 3 handwritten notes in 1 subject (passes handwritten year OR rule: materialCount >= 3).
  for (let i = 0; i < 3; i += 1) await createNote(y4Sem7Subj1, 'HW Depth');
  // 2 handwritten notes across 2 subjects (passes handwritten year OR rule: subjectCount >= 2).
  await createNote(y4Sem7Subj1, 'HW Breadth');
  await createNote(y4Sem8Subj3, 'HW Breadth');
  // Tie-breaker with equal materialCount (2) and subjectCount (2): 'Alpha HW' < 'HW Breadth'.
  await createNote(y4Sem7Subj1, 'Alpha HW');
  await createNote(y4Sem7Subj2, 'Alpha HW');
  // 2 handwritten notes in 1 subject (hidden in year=4: 2 < 3 && 1 < 2).
  for (let i = 0; i < 2; i += 1) await createNote(y4Sem7Subj1, 'HW Tiny');
  // Regular notes in sem 7 (4 notes on 1 subject -> passes semester='7' notes OR rule: materialCount >= 4).
  for (let i = 0; i < 4; i += 1) await createNote(y4Sem7Subj2, 'Sem7 Notes', 'notes');

  let aggregateCalls = 0;
  const origAggregate = Material.aggregate;
  Material.aggregate = async pipeline => {
    aggregateCalls += 1;
    return origAggregate(pipeline);
  };

  const service = createCatalogueService(connection);
  const y4Hw = await service.listSources({ type: 'handwritten', year: '4' });
  assert.deepEqual(
    y4Hw.items.map(item => ({ source: item.source, materialCount: item.materialCount, subjectCount: item.subjectCount })),
    [
      { source: 'HW Depth', materialCount: 3, subjectCount: 1 },
      { source: 'Alpha HW', materialCount: 2, subjectCount: 2 },
      { source: 'HW Breadth', materialCount: 2, subjectCount: 2 }
    ]
  );

  // Semester scope caches separately and applies semester-scoped OR thresholds.
  const sem7Hw = await service.listSources({ type: 'handwritten', semester: '7' });
  assert.deepEqual(
    sem7Hw.items.map(item => item.source),
    ['HW Depth', 'Alpha HW']
  );
  const sem7Notes = await service.listSources({ type: 'notes,handwritten', semester: '7' });
  assert.deepEqual(
    sem7Notes.items.map(item => item.source),
    ['Sem7 Notes']
  );
  assert.equal(aggregateCalls, 3);

  // Custom object overrides support both 'or' and 'and' modes (clear cache since cache is keyed per connection).
  invalidateCatalogueCache(connection);
  const orService = createCatalogueService(connection, {
    minSourceThreshold: { mode: 'or', minMaterials: 4, minSubjects: 2 }
  });
  const customOr = await orService.listSources({ type: 'notes,handwritten', year: '4' });
  assert.deepEqual(
    customOr.items.map(item => item.source),
    ['Sem7 Notes', 'Alpha HW', 'HW Breadth']
  );

  invalidateCatalogueCache(connection);
  const andService = createCatalogueService(connection, {
    minSourceThreshold: { minMaterials: 2, minSubjects: 2 }
  });
  const customAnd = await andService.listSources({ type: 'handwritten', year: '4' });
  assert.deepEqual(
    customAnd.items.map(item => item.source),
    ['Alpha HW', 'HW Breadth']
  );
});

test('listSources({ branch: CSE-AIML, type: notes,handwritten }) executes 1 Material.aggregate call even on empty-threshold fallback', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  const Material = getMaterialModel(connection);

  const aimlSubject = await Subject.create({
    name: 'Mathematical Foundation AI ML and Data Science',
    code: 'BCAI051',
    shortName: 'MFAIML',
    branches: ['CSE-AIML'],
    semester: 5,
    syllabusVersion: '2024-25'
  });

  // Only small-volume educators on CSE-AIML (below global 5-subject / 10-material threshold).
  for (let i = 1; i <= 2; i += 1) {
    await Material.create({
      title: `MFAIML ShortNotes4U Unit ${i}`,
      subjectId: aimlSubject._id,
      type: 'handwritten',
      status: 'published',
      source: 'ShortNotes4U',
      branches: ['CSE-AIML'],
      semester: 5,
      syllabusVersion: '2024-25'
    });
  }
  await Material.create({
    title: 'MFAIML EC Academy Unit 1',
    subjectId: aimlSubject._id,
    type: 'notes',
    status: 'published',
    source: 'EC Academy',
    branches: ['CSE-AIML'],
    semester: 5,
    syllabusVersion: '2024-25'
  });

  let aggregateCalls = 0;
  const origAggregate = Material.aggregate;
  Material.aggregate = async pipeline => {
    aggregateCalls += 1;
    return origAggregate(pipeline);
  };

  const service = createCatalogueService(connection);
  const res = await service.listSources({ branch: 'CSE-AIML', type: 'notes,handwritten' });
  assert.equal(aggregateCalls, 1);
  assert.deepEqual(
    res.items.map(item => ({ source: item.source, materialCount: item.materialCount, subjectCount: item.subjectCount })),
    [
      { source: 'ShortNotes4U', materialCount: 2, subjectCount: 1 },
      { source: 'EC Academy', materialCount: 1, subjectCount: 1 }
    ]
  );
});
