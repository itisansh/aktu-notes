import test from 'node:test';
import assert from 'node:assert/strict';
import {
  apiSearchQuery,
  combineSourceSummaries,
  createGlobalSearchBrowseState,
  createInitialBrowseState,
  enterBrowseSection,
  filterNotesByStyle,
  filterSearchMaterials,
  isExplicitHandwrittenQuery,
  isExplicitOneShotQuery,
  mergeEducatorSources,
  mergeHighlightNotes,
  mergeSubjectLists,
  mergeUniqueMaterials,
  selectBrowseYear,
  selectEducatorSource,
  stepBackBrowseFlow
} from '../mobile/services/browse-flow.ts';
import { isHandwrittenMaterial, isOneShotMaterial } from '../mobile/services/material-labels.ts';

const sampleSubject = {
  _id: '507f1f77bcf86cd799439011',
  name: 'Machine Learning Techniques',
  code: 'MLT',
  branches: ['CSE'],
  semester: 5,
  syllabusVersion: '2024-25'
};

test('notes flow shows educators first, skips year when selected, and steps back cleanly', () => {
  const start = enterBrowseSection('notes', '3');
  assert.equal(start.step, 'sources');
  assert.equal(start.selectedSource, null);

  const afterEducator = selectEducatorSource(start, 'Bitwise Learning', '3');
  assert.equal(afterEducator.step, 'subjects');
  assert.equal(afterEducator.selectedSource, 'Bitwise Learning');
  assert.equal(afterEducator.browseYear, '3');
  assert.equal(afterEducator.enteredViaYearList, false);

  const inMaterials = { ...afterEducator, subject: sampleSubject, step: 'materials' };
  const backToSubjects = stepBackBrowseFlow(inMaterials);
  assert.equal(backToSubjects?.step, 'subjects');
  assert.equal(backToSubjects?.selectedSource, 'Bitwise Learning');

  const backToSources = stepBackBrowseFlow(backToSubjects);
  assert.equal(backToSources?.step, 'sources');
  assert.equal(backToSources?.selectedSource, null);

  assert.equal(stepBackBrowseFlow(backToSources), null);
});

test('notes flow shows year list when no year is selected and steps back through years', () => {
  const start = enterBrowseSection('notes', '');
  assert.equal(start.step, 'sources');

  const afterEducator = selectEducatorSource(start, 'Multi Atoms', '');
  assert.equal(afterEducator.step, 'years');
  assert.equal(afterEducator.selectedSource, 'Multi Atoms');
  assert.equal(afterEducator.browseYear, null);
  assert.equal(afterEducator.enteredViaYearList, true);

  const afterYear = selectBrowseYear(afterEducator, '3');
  assert.equal(afterYear.step, 'subjects');
  assert.equal(afterYear.browseYear, '3');
  assert.equal(afterYear.selectedSource, 'Multi Atoms');

  const backToYears = stepBackBrowseFlow(afterYear);
  assert.equal(backToYears?.step, 'years');
  assert.equal(backToYears?.browseYear, null);

  const backToSources = stepBackBrowseFlow(backToYears);
  assert.equal(backToSources?.step, 'sources');
  assert.equal(backToSources?.selectedSource, null);
});

test('pyq and syllabus skip educators and honor conditional year selection', () => {
  const pyqWithYear = enterBrowseSection('pyq', '3');
  assert.equal(pyqWithYear.step, 'subjects');
  assert.equal(pyqWithYear.browseYear, '3');
  assert.equal(stepBackBrowseFlow(pyqWithYear), null);

  const syllabusNoYear = enterBrowseSection('syllabus', '');
  assert.equal(syllabusNoYear.step, 'years');
  const picked = selectBrowseYear(syllabusNoYear, '3');
  assert.equal(picked.step, 'subjects');
  assert.equal(stepBackBrowseFlow(picked)?.step, 'years');
});

test('mergeEducatorSources keeps core presets and appends newly uploaded educators without duplicates', () => {
  const merged = mergeEducatorSources('notes', [
    {
      source: 'Bitwise Learning',
      materialCount: 4,
      subjectCount: 1,
      years: {
        1: { materials: 0, subjects: 0 },
        2: { materials: 0, subjects: 0 },
        3: { materials: 4, subjects: 1 },
        4: { materials: 0, subjects: 0 }
      }
    },
    {
      source: 'New Educator',
      materialCount: 2,
      subjectCount: 1,
      years: {
        1: { materials: 0, subjects: 0 },
        2: { materials: 0, subjects: 0 },
        3: { materials: 2, subjects: 1 },
        4: { materials: 0, subjects: 0 }
      }
    }
  ]);

  assert.deepEqual(
    merged.map(item => [item.source, item.materialCount]),
    [
      ['Multi Atoms', 0],
      ['Core Concepts', 0],
      ['Bitwise Learning', 4],
      ['New Educator', 2]
    ]
  );
});

test('dashboard hit stepBack returns to dashboard while global search subject stepBack returns to subjects', () => {
  const fromHit = {
    ...createInitialBrowseState('3'),
    step: 'materials',
    fromDashboardHit: true,
    subject: sampleSubject
  };
  assert.equal(stepBackBrowseFlow(fromHit), null);

  const fromGlobalSearch = {
    ...createGlobalSearchBrowseState(),
    step: 'materials',
    subject: sampleSubject
  };
  assert.equal(stepBackBrowseFlow(fromGlobalSearch)?.step, 'subjects');
  assert.equal(createGlobalSearchBrowseState().browseYear, 'all');
});

test('handwritten section lists Multi Atoms, Core Concepts, and Bitwise Learning educators before year and subjects', () => {
  const presets = mergeEducatorSources('handwritten', []);
  assert.deepEqual(
    presets.map((item) => item.source),
    ['Multi Atoms', 'Core Concepts', 'Bitwise Learning']
  );

  const start = enterBrowseSection('handwritten', '');
  assert.equal(start.step, 'sources');
  const afterEducator = selectEducatorSource(start, 'Core Concepts', '');
  assert.equal(afterEducator.step, 'years');
  assert.equal(afterEducator.selectedSource, 'Core Concepts');
  const afterYear = selectBrowseYear(afterEducator, '3');
  assert.equal(afterYear.step, 'subjects');
  assert.equal(afterYear.browseYear, '3');
});

test('combineSourceSummaries, mergeSubjectLists, filterNotesByStyle, and mergeHighlightNotes unify One Shot and Handwritten notes', () => {
  const combined = combineSourceSummaries(
    [
      {
        source: 'Multi Atoms',
        materialCount: 5,
        subjectCount: 2,
        years: {
          1: { materials: 0, subjects: 0 },
          2: { materials: 2, subjects: 1 },
          3: { materials: 3, subjects: 1 },
          4: { materials: 0, subjects: 0 }
        }
      }
    ],
    [
      {
        source: 'Multi Atoms',
        materialCount: 3,
        subjectCount: 2,
        years: {
          1: { materials: 0, subjects: 0 },
          2: { materials: 0, subjects: 0 },
          3: { materials: 3, subjects: 2 },
          4: { materials: 0, subjects: 0 }
        }
      },
      {
        source: 'Core Concepts',
        materialCount: 2,
        subjectCount: 1,
        years: {
          1: { materials: 2, subjects: 1 },
          2: { materials: 0, subjects: 0 },
          3: { materials: 0, subjects: 0 },
          4: { materials: 0, subjects: 0 }
        }
      }
    ]
  );

  assert.deepEqual(
    combined.map((item) => [item.source, item.materialCount, item.subjectCount, item.years[3]]),
    [
      ['Multi Atoms', 8, 2, { materials: 6, subjects: 2 }],
      ['Core Concepts', 2, 1, { materials: 0, subjects: 0 }]
    ]
  );

  const mergedSubjects = mergeSubjectLists(
    [{ ...sampleSubject, materialCount: 2 }],
    [
      { ...sampleSubject, materialCount: 1 },
      { ...sampleSubject, _id: '507f1f77bcf86cd799439012', name: 'Compiler Design', code: 'BCS602', semester: 6, materialCount: 3 }
    ]
  );
  assert.deepEqual(
    mergedSubjects.map((s) => [s.code, s.materialCount]),
    [
      ['MLT', 3],
      ['BCS602', 3]
    ]
  );

  const unitNote = {
    _id: 'm1',
    title: 'MLT Unit 1 Notes',
    subjectId: sampleSubject._id,
    source: 'Bitwise Learning',
    type: 'notes',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25'
  };
  const oneShotNote = {
    _id: 'm2',
    title: 'MLT One Shot Complete Notes',
    subjectId: sampleSubject._id,
    source: 'Bitwise Learning',
    type: 'notes',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25'
  };
  const handwrittenNote = {
    _id: 'm3',
    title: 'DBMS Unit 2 Handwritten',
    subjectId: sampleSubject._id,
    source: 'Multi Atoms',
    type: 'handwritten',
    branches: ['CSE'],
    semester: 3,
    syllabusVersion: '2023-24'
  };
  const bothStyleNote = {
    _id: 'm4',
    title: 'Compiler Design One Shot Revision',
    subjectId: '507f1f77bcf86cd799439012',
    source: 'Core Concepts',
    type: 'handwritten',
    branches: ['CSE'],
    semester: 6,
    syllabusVersion: '2024-25'
  };

  assert.equal(isOneShotMaterial(oneShotNote), true);
  assert.equal(isOneShotMaterial(unitNote), false);
  assert.equal(isHandwrittenMaterial(handwrittenNote), true);
  assert.equal(isHandwrittenMaterial(bothStyleNote), true);

  const allMaterials = mergeUniqueMaterials([unitNote, oneShotNote], [oneShotNote, handwrittenNote, bothStyleNote]);
  assert.deepEqual(allMaterials.map((m) => m._id), ['m1', 'm2', 'm3', 'm4']);
  assert.deepEqual(filterNotesByStyle(allMaterials, 'unit').map((m) => m._id), ['m1']);
  assert.deepEqual(filterNotesByStyle(allMaterials, 'one-shot').map((m) => m._id), ['m2', 'm4']);
  assert.deepEqual(filterNotesByStyle(allMaterials, 'handwritten').map((m) => m._id), ['m3', 'm4']);

  // mergeHighlightNotes filters false positives (like unitNote), dedups, and puts preferred year (3 -> Sem 5,6) first
  const highlights = mergeHighlightNotes([unitNote, oneShotNote], [handwrittenNote, bothStyleNote], '3');
  assert.deepEqual(highlights.map((m) => m._id), ['m2', 'm4', 'm3']);

  // Unit Notes style filter excludes PYQs and Syllabus when browsing mixed subject results
  const pyqItem = {
    _id: 'm5',
    title: 'BCS501 PYQ 2023-24',
    subjectId: sampleSubject._id,
    source: 'AKTU',
    type: 'pyq',
    branches: ['CSE'],
    semester: 5,
    syllabusVersion: '2024-25'
  };
  assert.deepEqual(filterNotesByStyle([...allMaterials, pyqItem], 'unit').map((m) => m._id), ['m1']);

  // Explicit "one-shot" search normalization and filtering
  assert.equal(isExplicitOneShotQuery('one-shot'), true);
  assert.equal(isExplicitOneShotQuery('DBMS one-shot'), true);
  assert.equal(isExplicitOneShotQuery('unit 1'), false);
  assert.equal(isExplicitHandwrittenQuery('handwritten'), true);
  assert.equal(apiSearchQuery('one-shot'), 'one shot');
  assert.equal(apiSearchQuery('DBMS one-shot'), 'DBMS one shot');
  assert.deepEqual(filterSearchMaterials(allMaterials, 'one-shot').map((m) => m._id), ['m2', 'm4']);
  assert.deepEqual(filterSearchMaterials(allMaterials, 'handwritten').map((m) => m._id), ['m3', 'm4']);
});
