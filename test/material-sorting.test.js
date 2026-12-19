import test from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { testConnection } from './helpers/models.js';
import { createCatalogueService } from '../src/services/catalogue.service.js';
import { sortMaterialsForDisplay } from '../mobile/services/browse-flow.ts';
import { getElectiveSubjects, matchesSelectedElectives } from '../mobile/services/syllabus-catalog.ts';

const id = (n) => new Types.ObjectId(n.toString(16).padStart(24, '0'));

test('sortMaterialsForDisplay orders PYQs from latest exam year to oldest', () => {
  const pyqs = [
    {
      _id: '1',
      subjectId: 's1',
      title: 'Database Management Systems — KCS501 2021 22',
      source: 'AKTU',
      type: 'pyq',
      branches: ['CSE'],
      semester: 5,
      syllabusVersion: '2024-25',
      examSession: '2021-22'
    },
    {
      _id: '2',
      subjectId: 's1',
      title: 'Database Management Systems — BCS501 2025 26',
      source: 'AKTU',
      type: 'pyq',
      branches: ['CSE'],
      semester: 5,
      syllabusVersion: '2024-25',
      examSession: '2025-26'
    },
    {
      _id: '3',
      subjectId: 's1',
      title: 'Database Management Systems — KCS501 2023 24',
      source: 'AKTU',
      type: 'pyq',
      branches: ['CSE'],
      semester: 5,
      syllabusVersion: '2024-25'
    },
    {
      _id: '4',
      subjectId: 's1',
      title: 'Database Management Systems — BCS501 2024 25',
      source: 'AKTU',
      type: 'pyq',
      branches: ['CSE'],
      semester: 5,
      syllabusVersion: '2024-25',
      examSession: '2024-25'
    }
  ];

  const sorted = sortMaterialsForDisplay(pyqs);
  assert.deepEqual(
    sorted.map((item) => item._id),
    ['2', '4', '3', '1']
  );
});

test('sortMaterialsForDisplay orders Notes from Unit 1 to Unit 5 and places One Shot / All Units after', () => {
  const notes = [
    {
      _id: 'all',
      subjectId: 's1',
      title: 'DBMS Complete One Shot Notes',
      source: 'Multi Atoms',
      type: 'notes',
      branches: ['CSE'],
      semester: 5,
      syllabusVersion: '2024-25',
      unit: 'ALL'
    },
    {
      _id: 'u5',
      subjectId: 's1',
      title: 'DBMS Unit 5',
      source: 'Multi Atoms',
      type: 'notes',
      branches: ['CSE'],
      semester: 5,
      syllabusVersion: '2024-25',
      unit: '5'
    },
    {
      _id: 'u2',
      subjectId: 's1',
      title: 'DBMS Unit 2',
      source: 'Multi Atoms',
      type: 'notes',
      branches: ['CSE'],
      semester: 5,
      syllabusVersion: '2024-25',
      unit: '2'
    },
    {
      _id: 'u1',
      subjectId: 's1',
      title: 'DBMS Unit 1',
      source: 'Multi Atoms',
      type: 'notes',
      branches: ['CSE'],
      semester: 5,
      syllabusVersion: '2024-25',
      unit: '1'
    },
    {
      _id: 'u3',
      subjectId: 's1',
      title: 'DBMS — Unit 3 Notes',
      source: 'Multi Atoms',
      type: 'handwritten',
      branches: ['CSE'],
      semester: 5,
      syllabusVersion: '2024-25'
    }
  ];

  const sorted = sortMaterialsForDisplay(notes);
  assert.deepEqual(
    sorted.map((item) => item._id),
    ['u1', 'u2', 'u3', 'u5', 'all']
  );
});

test('backend catalogue listMaterials sorts PYQs latest-first and Notes Unit 1 to Unit 5', async () => {
  const connection = testConnection();
  try {
    const subjId = id(10);
    connection.records.materials = [
      { _id: id(1), subjectId: subjId, title: 'DBMS 2021-22', type: 'pyq', examSession: '2021-22', source: 'AKTU', branches: ['CSE'], semester: 5, status: 'published' },
      { _id: id(2), subjectId: subjId, title: 'DBMS 2025-26', type: 'pyq', examSession: '2025-26', source: 'AKTU', branches: ['CSE'], semester: 5, status: 'published' },
      { _id: id(3), subjectId: subjId, title: 'DBMS 2023-24', type: 'pyq', examSession: '2023-24', source: 'AKTU', branches: ['CSE'], semester: 5, status: 'published' },
      { _id: id(4), subjectId: subjId, title: 'DBMS Unit 5', type: 'notes', unit: '5', source: 'Multi Atoms', branches: ['CSE'], semester: 5, status: 'published' },
      { _id: id(5), subjectId: subjId, title: 'DBMS Unit 1', type: 'notes', unit: '1', source: 'Multi Atoms', branches: ['CSE'], semester: 5, status: 'published' },
      { _id: id(6), subjectId: subjId, title: 'DBMS Unit 3', type: 'notes', unit: '3', source: 'Multi Atoms', branches: ['CSE'], semester: 5, status: 'published' }
    ];

    const service = createCatalogueService(connection);
    const pyqs = await service.listMaterials({ type: 'pyq', subjectId: String(subjId) });
    assert.deepEqual(
      pyqs.items.map((item) => item.examSession),
      ['2025-26', '2023-24', '2021-22']
    );

    const notes = await service.listMaterials({ type: 'notes,handwritten', subjectId: String(subjId) });
    assert.deepEqual(
      notes.items.map((item) => item.unit),
      ['1', '3', '5']
    );
  } finally {
    await connection.close();
  }
});

test('year-only elective filters never include other academic years', () => {
  const all = getElectiveSubjects();
  for (const year of [1, 2, 3, 4]) {
    assert.deepEqual(getElectiveSubjects(String(year)), all.filter(({ semester }) =>
      semester === year * 2 - 1 || semester === year * 2));
  }
});

test('getElectiveSubjects and matchesSelectedElectives resolve Year 3/4 electives cleanly', () => {
  const y3Electives = getElectiveSubjects('3', null);
  assert.ok(y3Electives.some((s) => s.code === 'BCS055'));
  assert.ok(y3Electives.some((s) => s.code === 'BCS061'));
  assert.equal(y3Electives.some((s) => s.code === 'BCS071'), false);

  const sem5Electives = getElectiveSubjects('3', 5);
  assert.ok(sem5Electives.every((s) => s.semester === 5));

  assert.equal(matchesSelectedElectives('Machine Learning Techniques Unit 1', ['BCS055'], 5), true);
  assert.equal(matchesSelectedElectives('MLT Unit 2 One Shot', ['BCS055'], 5), true);
  assert.equal(matchesSelectedElectives('Database Management Systems Unit 1', ['BCS055'], 5), false);
});
