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
    theme: 'dark'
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
