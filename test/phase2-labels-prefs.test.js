import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatFullMaterialName,
  formatNoteStyleTag,
  formatPageCount,
  formatSimpleMaterialTitle,
  formatSubjectShortName
} from '../mobile/services/material-labels.ts';
import {
  BRANCH_OPTIONS,
  cycleAcademicYear,
  cycleYearSemester,
  formatBranchLabel,
  FOURTH_YEAR_BRANCH_FILTERS,
  parsePreferencesMap,
  relevantMaterialQuery
} from '../mobile/services/preferences-model.ts';
import { documentName } from '../mobile/services/types.ts';

test('formatPageCount formats singular and plural page labels cleanly', () => {
  assert.equal(formatPageCount(1), '1 page');
  assert.equal(formatPageCount(12), '12 pages');
  assert.equal(formatPageCount(0), '');
  assert.equal(formatPageCount(undefined), '');
});

test('formatSimpleMaterialTitle formats subject, unit, educator, and note style while keeping full title', () => {
  const mltUnit1 = {
    title: 'Machine Learning Techniques — Unit 1: MLT UNIT 1 COMPLETE NOTES (notes)',
    source: 'Bitwise Learning',
    type: 'notes',
    unit: '1'
  };
  assert.equal(
    formatSimpleMaterialTitle(mltUnit1, 'Machine Learning Techniques'),
    'MLT - Unit 1 - Bitwise Learning'
  );
  assert.equal(
    formatFullMaterialName(mltUnit1),
    'Machine Learning Techniques — Unit 1: MLT UNIT 1 COMPLETE NOTES (notes)'
  );

  const handwritten = {
    title: 'Database Management Systems — Unit 2: Handwritten Revision Pack',
    source: 'Core Concepts',
    type: 'handwritten',
    unit: '2'
  };
  assert.equal(
    formatSimpleMaterialTitle(handwritten),
    'DBMS - Unit 2 - Core Concepts - Handwritten'
  );

  const oneShot = {
    title: 'MLT Unit 3 One Shot Revision',
    source: 'Bitwise Learning',
    type: 'notes',
    unit: '3'
  };
  assert.equal(
    formatSimpleMaterialTitle(oneShot, 'Machine Learning Techniques'),
    'MLT - Unit 3 - Bitwise Learning - One Shot'
  );

  const allUnitsOneShot = {
    title: 'Compiler Design One Shot Complete Notes',
    source: 'Multi Atoms',
    type: 'handwritten',
    unit: 'ALL'
  };
  assert.equal(formatNoteStyleTag(allUnitsOneShot), 'Handwritten · One Shot');
  assert.equal(
    formatSimpleMaterialTitle(allUnitsOneShot, 'Compiler Design'),
    'CD - All Units - Multi Atoms - Handwritten · One Shot'
  );

  const pyq = {
    title: 'BCS501 End Sem Paper',
    source: 'AKTU',
    type: 'pyq',
    examSession: '2023-24'
  };
  assert.equal(
    formatSimpleMaterialTitle(pyq, 'Database Management Systems'),
    'DBMS - PYQ 2023-24 - AKTU'
  );
  assert.equal(
    formatSimpleMaterialTitle({ title: 'Unit 1 Notes', source: 'Multi Atoms', type: 'notes', unit: '1', semester: 5 }, 'Data Analytics'),
    'DA - Unit 1 - Multi Atoms'
  );
  assert.equal(
    formatSimpleMaterialTitle({ title: 'Unit 2 Notes', source: 'Core Concepts', type: 'notes', unit: '2', semester: 5 }, 'Object Oriented System Design with C++'),
    'OOSD - Unit 2 - Core Concepts'
  );
  assert.equal(formatSubjectShortName('Data Analytics', 5), 'DA');
  assert.equal(formatSubjectShortName('Object Oriented System Design with C++', 5), 'OOSD');
  assert.equal(formatSubjectShortName('Database Management Systems', 5), 'DBMS');
  assert.equal(formatSubjectShortName('Unknown Subject Name'), null);
});

test('parsePreferencesMap persists academic profile and constrains semester to selected year', () => {
  const parsed = parsePreferencesMap(
    new Map([
      ['displayName', 'Ansh'],
      ['rollNumber', '2200560100001'],
      ['year', '3'],
      ['semester', '5'],
      ['branch', 'cse'],
      ['preferredSource', 'Bitwise Learning'],
      ['preferredType', 'notes'],
      ['theme', 'dark']
    ])
  );

  assert.deepEqual(parsed, {
    displayName: 'Ansh',
    year: '3',
    semester: 5,
    branch: 'CSE',
    preferredSource: 'Bitwise Learning',
    preferredType: 'notes',
    theme: 'dark',
    creatorToastCount: 0
  });

  assert.deepEqual(relevantMaterialQuery(parsed), {
    year: 3,
    semester: 5,
    branch: 'CSE',
    source: 'Bitwise Learning',
    type: 'notes,handwritten',
    limit: 3
  });

  const mismatched = parsePreferencesMap(
    new Map([
      ['year', '3'],
      ['semester', '2'],
      ['branch', 'ALL'],
      ['preferredType', 'all']
    ])
  );
  assert.equal(mismatched.semester, null);
  assert.deepEqual(relevantMaterialQuery(mismatched), {
    year: 3,
    semester: undefined,
    branch: undefined,
    source: undefined,
    type: 'notes,handwritten',
    limit: 3
  });
});

test('material label edge cases handle missing metadata, long filenames, and preserve file identity', () => {
  const underscoreFile = {
    _id: '507f1f77bcf86cd799439011',
    subjectId: '507f1f77bcf86cd799439012',
    title: 'Machine_Learning_Unit_4_Very_Long_Detailed_Notes_2025.pdf',
    source: '',
    type: 'notes',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25',
    size: 1024,
    pageCount: 1,
    contentHash: 'a'.repeat(64)
  };
  assert.equal(formatPageCount(underscoreFile.pageCount), '1 page');
  assert.equal(formatSimpleMaterialTitle(underscoreFile), 'ML - Unit 4');
  assert.equal(
    formatFullMaterialName(underscoreFile),
    'Machine_Learning_Unit_4_Very_Long_Detailed_Notes_2025.pdf'
  );
  // Display-title formatting never alters the canonical storage key used to open/verify PDFs.
  assert.equal(documentName(underscoreFile), `${underscoreFile._id}-${'a'.repeat(64)}.pdf`);

  const blankTitle = { title: '   ', source: 'Multi Atoms', type: 'notes' };
  assert.equal(formatSimpleMaterialTitle(blankTitle), 'Study Material - Multi Atoms');
  assert.equal(formatFullMaterialName(blankTitle), 'Untitled material');
});

test('Phase 3 label edge cases resolve alias+style, unit-first, bracketed tags, and PYQ session fallbacks', () => {
  assert.equal(
    formatSimpleMaterialTitle({
      title: 'MLT_One_Shot.pdf',
      source: 'Bitwise Learning',
      type: 'notes',
      semester: 5
    }),
    'MLT - Bitwise Learning - One Shot'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'COA_Handwritten.pdf',
      source: 'Multi Atoms',
      type: 'handwritten',
      semester: 3
    }),
    'COA - Multi Atoms - Handwritten'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'Unit 2: Operating System',
      source: 'Core Concepts',
      type: 'notes',
      semester: 4
    }),
    'OS - Unit 2 - Core Concepts'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'Unit 3 — Compiler Design',
      source: 'Multi Atoms',
      type: 'notes',
      semester: 6
    }),
    'CD - Unit 3 - Multi Atoms'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'MLT (One Shot).pdf',
      source: 'Bitwise Learning',
      type: 'notes',
      semester: 5
    }),
    'MLT - Bitwise Learning - One Shot'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'DBMS [Handwritten].pdf',
      source: 'Bitwise Learning',
      type: 'notes',
      semester: 5
    }),
    'DBMS - Bitwise Learning - Handwritten'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'Operating_System_Complete_Notes.pdf',
      source: 'Multi Atoms',
      type: 'notes',
      semester: 4
    }),
    'OS - All Units - Multi Atoms'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'BCS501 2023-24 End Sem Paper',
      source: 'AKTU',
      type: 'pyq',
      semester: 5
    }),
    'DBMS - PYQ 2023-24 - AKTU'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'Database Management Systems — All Notes',
      source: 'Bitwise Learning',
      type: 'notes',
      semester: 5
    }),
    'DBMS - All Notes - Bitwise Learning'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'Database Management Systems — 4 Year PYQs Solved',
      source: 'Bitwise Learning',
      type: 'notes',
      semester: 5
    }),
    'DBMS - 4 Year PYQs Solved - Bitwise Learning'
  );

  assert.equal(
    formatSimpleMaterialTitle(
      {
        title: '4 Year PYQs Solved.pdf',
        source: 'AKTU',
        type: 'pyq',
        semester: 5
      },
      'Database Management Systems'
    ),
    'DBMS - 4 Year PYQs Solved - AKTU'
  );

  assert.equal(
    formatSimpleMaterialTitle(
      {
        title: 'Mathematics-IV — Unit 3: MATH IV UNIT 3 LAST 4 YEARS PYQs SOLUTIONS (pyqs)',
        source: 'Bitwise Learning',
        type: 'notes',
        unit: '3',
        semester: 4
      },
      'Mathematics-IV'
    ),
    'Mathematics-IV - Unit 3 - LAST 4 YEARS PYQs SOLUTIONS - Bitwise Learning'
  );
});

test('cycleAcademicYear and cycleYearSemester step through years and odd/even semesters cleanly', () => {
  assert.equal(cycleAcademicYear('3'), '4');
  assert.equal(cycleAcademicYear('4'), '1');
  assert.equal(cycleAcademicYear('1'), '2');
  assert.equal(cycleAcademicYear('2'), '3');
  assert.equal(cycleAcademicYear(''), '1');

  assert.equal(cycleYearSemester('3', null), 5);
  assert.equal(cycleYearSemester('3', 5), 6);
  assert.equal(cycleYearSemester('3', 6), null);
  assert.equal(cycleYearSemester('1', null), 1);
  assert.equal(cycleYearSemester('1', 1), 2);
  assert.equal(cycleYearSemester('1', 2), null);
  assert.equal(cycleYearSemester('', 5), null);
});

test('BRANCH_OPTIONS prioritizes Computer Science branches and formats branch labels cleanly', () => {
  const values = BRANCH_OPTIONS.map((item) => item.value);
  assert.deepEqual(values.slice(0, 4), ['CSE', 'CSE-AIML', 'CSE-DS', 'ALL']);
  assert.deepEqual(values.slice(4), ['CS', 'IT', 'ECE', 'EE', 'ME', 'CE']);
  for (const val of values) {
    assert.match(val, /^[A-Z0-9 &-]{1,40}$/);
  }
  assert.deepEqual(
    FOURTH_YEAR_BRANCH_FILTERS.map((item) => item.label),
    ['All', 'CSE', 'Data Science', 'AI & ML']
  );
  assert.equal(formatBranchLabel('CSE'), 'CSE');
  assert.equal(formatBranchLabel('CSE-AIML'), 'AI & ML');
  assert.equal(formatBranchLabel('CSE-DS'), 'Data Science');
  assert.equal(formatBranchLabel('ALL'), 'All branches');
});

test('formatSimpleMaterialTitle keeps Lab titles descriptive without AKTU Lab noise', () => {
  assert.equal(
    formatSimpleMaterialTitle(
      {
        title: 'Database Management Systems Lab',
        source: 'AKTU Lab',
        type: 'notes',
        semester: 5
      },
      'Database Management Systems Lab'
    ),
    'Database Management Systems Lab'
  );
  assert.equal(
    formatSimpleMaterialTitle(
      {
        title: 'Database Management Systems Lab — Lab Manual',
        source: 'AKTU Lab',
        type: 'notes',
        semester: 5
      },
      'Database Management Systems Lab'
    ),
    'Database Management Systems Lab - Lab Manual'
  );
});
