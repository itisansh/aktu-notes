import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogueQuery, objectId, sourcesQuery, subjectMaterialScope } from '../src/utils/catalogueQuery.js';
import { createCatalogueService } from '../src/services/catalogue.service.js';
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
  const service = createCatalogueService(connection);
  const page1 = await service.listSubjects({});
  assert.equal(page1.total, 1);
  assert.equal(countCalls, 0);
  const fullPage = await service.listSubjects({ limit: '1' });
  assert.equal(fullPage.total, 1);
  assert.equal(countCalls, 1);
});

test('paginate skips countDocuments on partial page > 1 but checks when empty or full', async () => {
  const connection = testConnection();
  const Subject = getSubjectModel(connection);
  for (let i = 1; i <= 3; i += 1) {
    await Subject.create({ name: `Subject ${i}`, code: `BCS50${i}`, branches: ['CSE'], semester: 5, syllabusVersion: '2024-25' });
  }
  let countCalls = 0;
  const originalCount = Subject.countDocuments;
  Subject.countDocuments = async filter => {
    countCalls += 1;
    return originalCount(filter);
  };
  const service = createCatalogueService(connection);

  // Page 2 with limit 2 returns 1 item (< limit), so total = 2 + 1 = 3 without countDocuments.
  const partialPage2 = await service.listSubjects({ page: '2', limit: '2' });
  assert.equal(partialPage2.items.length, 1);
  assert.equal(partialPage2.total, 3);
  assert.equal(countCalls, 0);

  // Page 3 with limit 2 returns 0 items, so countDocuments is required to get total = 3.
  const emptyPage3 = await service.listSubjects({ page: '3', limit: '2' });
  assert.equal(emptyPage3.items.length, 0);
  assert.equal(emptyPage3.total, 3);
  assert.equal(countCalls, 1);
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

  const service = createCatalogueService(connection);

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

  const service = createCatalogueService(connection);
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

  const service = createCatalogueService(connection);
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
