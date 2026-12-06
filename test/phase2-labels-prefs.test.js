import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatFullMaterialName,
  formatNoteStyleTag,
  formatPageCount,
  formatSimpleMaterialTitle
} from '../mobile/services/material-labels.ts';
import {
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
    'Machine Learning Techniques - Unit 1 - Bitwise Learning'
  );
  assert.equal(
    formatFullMaterialName(mltUnit1),
    'Machine Learning Techniques — Unit 1: MLT UNIT 1 COMPLETE NOTES (notes)'
  );

  const handwritten = {
    title: 'Database Management Systems — Unit 2: Handwritten Revision Pack',
    source: 'Anshika Bajpai',
    type: 'handwritten',
    unit: '2'
  };
  assert.equal(
    formatSimpleMaterialTitle(handwritten),
    'Database Management Systems - Unit 2 - Anshika Bajpai - Handwritten'
  );

  const oneShot = {
    title: 'MLT Unit 3 One Shot Revision',
    source: 'Bitwise Learning',
    type: 'notes',
    unit: '3'
  };
  assert.equal(
    formatSimpleMaterialTitle(oneShot, 'Machine Learning Techniques'),
    'Machine Learning Techniques - Unit 3 - Bitwise Learning - One Shot'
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
    'Compiler Design - All Units - Multi Atoms - Handwritten · One Shot'
  );

  const pyq = {
    title: 'BCS501 End Sem Paper',
    source: 'AKTU',
    type: 'pyq',
    examSession: '2023-24'
  };
  assert.equal(
    formatSimpleMaterialTitle(pyq, 'Database Management Systems'),
    'Database Management Systems - PYQ 2023-24 - AKTU'
  );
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
    rollNumber: '2200560100001',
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
    type: 'notes',
    limit: 6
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
    type: undefined,
    limit: 6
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
  assert.equal(formatSimpleMaterialTitle(underscoreFile), 'Machine Learning - Unit 4');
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
    'Machine Learning Techniques - Bitwise Learning - One Shot'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'COA_Handwritten.pdf',
      source: 'Anshika Bajpai',
      type: 'handwritten',
      semester: 3
    }),
    'Computer Organization and Architecture - Anshika Bajpai - Handwritten'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'Unit 2: Operating System',
      source: 'Core Concepts',
      type: 'notes',
      semester: 4
    }),
    'Operating System - Unit 2 - Core Concepts'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'Unit 3 — Compiler Design',
      source: 'Multi Atoms',
      type: 'notes',
      semester: 6
    }),
    'Compiler Design - Unit 3 - Multi Atoms'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'MLT (One Shot).pdf',
      source: 'Bitwise Learning',
      type: 'notes',
      semester: 5
    }),
    'Machine Learning Techniques - Bitwise Learning - One Shot'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'DBMS [Handwritten].pdf',
      source: 'Anshika Bajpai',
      type: 'notes',
      semester: 5
    }),
    'Database Management Systems - Anshika Bajpai - Handwritten'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'Operating_System_Complete_Notes.pdf',
      source: 'Multi Atoms',
      type: 'notes',
      semester: 4
    }),
    'Operating System - All Units - Multi Atoms'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'BCS501 2023-24 End Sem Paper',
      source: 'AKTU',
      type: 'pyq',
      semester: 5
    }),
    'Database Management Systems - PYQ 2023-24 - AKTU'
  );
});
