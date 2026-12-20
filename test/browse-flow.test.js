import test from 'node:test';
import assert from 'node:assert/strict';
import {
  apiSearchQuery,
  createGlobalSearchBrowseState,
  createInitialBrowseState,
  enterBrowseSection,
  enterDirectSubjectBrowse,
  filterMaterialsForProfile,
  filterNotesByStyle,
  filterSearchMaterials,
  isExplicitHandwrittenQuery,
  isExplicitOneShotQuery,
  educatorPreview,
  mergeEducatorSources,
  mergeHighlightNotes,
  mergeUniqueMaterials,
  parseSectionSearchQuery,
  selectBrowseSubject,
  selectBrowseYear,
  selectEducatorSource,
  selectSubjectEducator,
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

test('PYQs preserve year selection and Syllabus goes straight to materials', () => {
  const pyqWithYear = enterBrowseSection('pyq', '3');
  assert.equal(pyqWithYear.step, 'subjects');
  assert.equal(pyqWithYear.browseYear, '3');
  assert.equal(stepBackBrowseFlow(pyqWithYear), null);

  for (const preference of ['', '3']) {
    const syllabus = enterBrowseSection('syllabus', preference);
    assert.equal(syllabus.step, 'materials');
    assert.equal(syllabus.browseYear, null);
    assert.equal(syllabus.subject, null);
    assert.equal(stepBackBrowseFlow(syllabus), null);
  }
});

test('educator preview ranks by the selected year and expands without dropping sources', () => {
  const input = [7, 50, 16, 70, 27, 37, 51].map((materials, index) => ({
    source: 'Tutor ' + index, materialCount: 100 - index, subjectCount: 1,
    years: { '3': { materials, subjects: 1 } }
  }));
  const cards = mergeEducatorSources('notes', input, '3');
  const preview = educatorPreview(cards, false);
  assert.equal(preview.hasMoreEducators, true);
  assert.deepEqual(preview.visibleEducators.map(item => item.materialCount), [70, 51, 50, 37]);
  assert.equal(educatorPreview(cards, true).visibleEducators.length, 7);
  assert.deepEqual(educatorPreview(cards, false), preview);
  for (const length of [0, 1, 4]) {
    const small = cards.slice(0, length);
    assert.deepEqual(educatorPreview(small, false), { hasMoreEducators: false, visibleEducators: small });
  }
});

test('mergeEducatorSources filters out zero-count educators and scopes counts dynamically by year', () => {
  const sources = [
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
        1: { materials: 2, subjects: 1 },
        2: { materials: 0, subjects: 0 },
        3: { materials: 0, subjects: 0 },
        4: { materials: 0, subjects: 0 }
      }
    }
  ];

  assert.deepEqual(
    mergeEducatorSources('notes', sources).map(item => [item.source, item.materialCount]),
    [
      ['Bitwise Learning', 4],
      ['New Educator', 2]
    ]
  );

  assert.deepEqual(
    mergeEducatorSources('notes', sources, '3').map(item => [item.source, item.materialCount]),
    [['Bitwise Learning', 4]]
  );

  assert.deepEqual(
    mergeEducatorSources('notes', sources, '1').map(item => [item.source, item.materialCount]),
    [['New Educator', 2]]
  );

  assert.deepEqual(mergeEducatorSources('notes', sources, '4'), []);

  // Missing year key must resolve to 0 rather than falling back to overall materialCount.
  const partialYears = [
    { source: 'Partial Educator', materialCount: 5, subjectCount: 2, years: { 1: { materials: 5, subjects: 2 } } }
  ];
  assert.deepEqual(mergeEducatorSources('notes', partialYears, '3'), []);
});

test('mergeEducatorSources scopes Year 4 strictly, sorts by Year-4 counts, and avoids generic subtitles for top educators', () => {
  const apiSources = [
    {
      source: 'Gateway Classes',
      materialCount: 120,
      subjectCount: 24,
      years: {
        1: { materials: 40, subjects: 8 },
        2: { materials: 40, subjects: 8 },
        3: { materials: 36, subjects: 6 },
        4: { materials: 4, subjects: 2 }
      }
    },
    {
      source: 'NotesGallery',
      materialCount: 30,
      subjectCount: 5,
      years: {
        1: { materials: 30, subjects: 5 },
        2: { materials: 0, subjects: 0 },
        3: { materials: 0, subjects: 0 },
        4: { materials: 0, subjects: 0 }
      }
    },
    {
      source: 'Missing Year Four',
      materialCount: 50,
      subjectCount: 10,
      years: {
        1: { materials: 25, subjects: 5 },
        2: { materials: 25, subjects: 5 }
      }
    },
    {
      source: 'Code Like Lily',
      materialCount: 18,
      subjectCount: 4,
      years: {
        1: { materials: 0, subjects: 0 },
        2: { materials: 0, subjects: 0 },
        3: { materials: 6, subjects: 2 },
        4: { materials: 12, subjects: 3 }
      }
    },
    {
      source: 'Brevi Learning',
      materialCount: 12,
      subjectCount: 4,
      years: {
        1: { materials: 0, subjects: 0 },
        2: { materials: 0, subjects: 0 },
        3: { materials: 0, subjects: 0 },
        4: { materials: 12, subjects: 4 }
      }
    },
    {
      source: 'AKTutor',
      materialCount: 10,
      subjectCount: 2,
      years: {
        1: { materials: 6, subjects: 1 },
        2: { materials: 0, subjects: 0 },
        3: { materials: 0, subjects: 0 },
        4: { materials: 4, subjects: 2 }
      }
    }
  ];

  const year4 = mergeEducatorSources('notes', apiSources, '4');
  assert.deepEqual(
    year4.map((item) => [item.source, item.materialCount, item.subjectCount]),
    [
      ['Brevi Learning', 12, 4],
      ['Code Like Lily', 12, 3],
      ['AKTutor', 4, 2],
      ['Gateway Classes', 4, 2]
    ]
  );

  // Verify every top educator preset across years has a dedicated subtitle (not generic fallback).
  const topEducators = [
    'Gateway Classes',
    'Multi Atoms',
    'Bitwise Learning',
    'EduShine',
    'Core Concepts',
    'I Tech World',
    'NotesGallery',
    'EIOV',
    'AKTutor',
    'Code Like Lily',
    'Brevi Learning'
  ].map((source) => ({
    source,
    materialCount: 1,
    subjectCount: 1,
    years: {
      1: { materials: 1, subjects: 1 },
      2: { materials: 0, subjects: 0 },
      3: { materials: 0, subjects: 0 },
      4: { materials: 0, subjects: 0 }
    }
  }));
  for (const card of mergeEducatorSources('notes', topEducators)) {
    assert.notEqual(card.subtitle, 'Uploaded study materials', `${card.source} should have a preset subtitle`);
  }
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

test('handwritten section dynamically merges educators with uploads and steps to year and subjects', () => {
  assert.deepEqual(mergeEducatorSources('handwritten', []), []);
  const active = mergeEducatorSources('handwritten', [
    {
      source: 'Core Concepts',
      materialCount: 5,
      subjectCount: 1,
      years: { 1: { materials: 0, subjects: 0 }, 2: { materials: 0, subjects: 0 }, 3: { materials: 5, subjects: 1 }, 4: { materials: 0, subjects: 0 } }
    }
  ]);
  assert.deepEqual(active.map((item) => item.source), ['Core Concepts']);

  const start = enterBrowseSection('handwritten', '');
  assert.equal(start.step, 'sources');
  const afterEducator = selectEducatorSource(start, 'Core Concepts', '');
  assert.equal(afterEducator.step, 'years');
  assert.equal(afterEducator.selectedSource, 'Core Concepts');
  const afterYear = selectBrowseYear(afterEducator, '3');
  assert.equal(afterYear.step, 'subjects');
  assert.equal(afterYear.browseYear, '3');
});

test('style filters and highlight previews unify One Shot and Handwritten notes', () => {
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
  assert.deepEqual(filterNotesByStyle(allMaterials, 'all').map((m) => m._id), ['m1', 'm2', 'm3', 'm4']);
  assert.deepEqual(filterNotesByStyle(allMaterials, 'one-shot').map((m) => m._id), ['m2', 'm4']);
  assert.deepEqual(filterNotesByStyle(allMaterials, 'handwritten').map((m) => m._id), ['m3', 'm4']);

  // mergeHighlightNotes filters false positives (like unitNote), dedups, and puts preferred year (3 -> Sem 5,6) first
  const highlights = mergeHighlightNotes([unitNote, oneShotNote], [handwrittenNote, bothStyleNote], '3');
  assert.deepEqual(highlights.map((m) => m._id), ['m2', 'm4', 'm3']);

  // filterMaterialsForProfile restricts highlight notes strictly to the chosen year and semester
  assert.deepEqual(filterMaterialsForProfile(highlights, '3', null).map((m) => m._id), ['m2', 'm4']);
  assert.deepEqual(filterMaterialsForProfile(highlights, '3', 5).map((m) => m._id), ['m2']);
  assert.deepEqual(filterMaterialsForProfile(highlights, '2', null).map((m) => m._id), ['m3']);
  assert.deepEqual(filterMaterialsForProfile(highlights, '', null).map((m) => m._id), ['m2', 'm4', 'm3']);

  // Default combined results remain visible; note-style filters exclude unrelated paper types.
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
  assert.deepEqual(filterNotesByStyle([...allMaterials, pyqItem], 'handwritten').map((m) => m._id), ['m3', 'm4']);

  // Explicit "one-shot" search normalization and filtering
  assert.equal(isExplicitOneShotQuery('one-shot'), true);
  assert.equal(isExplicitOneShotQuery('DBMS one-shot'), true);
  assert.equal(isExplicitOneShotQuery('unit 1'), false);
  assert.equal(isExplicitHandwrittenQuery('handwritten'), true);
  assert.equal(apiSearchQuery('one-shot'), 'one shot');
  assert.equal(apiSearchQuery('DBMS one-shot'), 'DBMS one shot');
  assert.deepEqual(filterSearchMaterials(allMaterials, 'one-shot').map((m) => m._id), ['m2', 'm4']);
  assert.deepEqual(filterSearchMaterials(allMaterials, 'handwritten').map((m) => m._id), ['m3', 'm4']);

  assert.deepEqual(parseSectionSearchQuery('DBMS PYQ', null), { query: 'DBMS', targetSection: 'pyq' });
  assert.deepEqual(parseSectionSearchQuery('DBMS PYQs', 'pyq'), { query: 'DBMS', targetSection: 'pyq' });
  assert.deepEqual(parseSectionSearchQuery('DBMS', 'pyq'), { query: 'DBMS', targetSection: 'pyq' });
  assert.deepEqual(parseSectionSearchQuery('DBMS syllabus', null), { query: 'DBMS', targetSection: 'syllabus' });
});

test('enterDirectSubjectBrowse routes Subject -> Educators -> Materials for notes and steps back cleanly', () => {
  const withYear = enterDirectSubjectBrowse(enterBrowseSection('notes', '3'), '3');
  assert.equal(withYear.step, 'subjects');
  assert.equal(withYear.selectedSource, null);
  assert.equal(withYear.browseYear, '3');
  assert.equal(withYear.enteredViaYearList, false);
  assert.equal(withYear.enteredViaSubjectBrowse, true);

  const afterSubject = selectBrowseSubject(withYear, sampleSubject);
  assert.equal(afterSubject.step, 'subject-sources');
  assert.equal(afterSubject.subject?._id, sampleSubject._id);

  const inMaterials = selectSubjectEducator(afterSubject, 'Bitwise Learning');
  assert.equal(inMaterials.step, 'materials');
  assert.equal(inMaterials.selectedSource, 'Bitwise Learning');

  const backToSubjectEducators = stepBackBrowseFlow(inMaterials);
  assert.equal(backToSubjectEducators?.step, 'subject-sources');
  assert.equal(backToSubjectEducators?.selectedSource, null);

  const backToSubjects = stepBackBrowseFlow(backToSubjectEducators);
  assert.equal(backToSubjects?.step, 'subjects');
  assert.equal(backToSubjects?.subject, null);

  const backToSources = stepBackBrowseFlow(backToSubjects);
  assert.equal(backToSources?.step, 'sources');
  assert.equal(backToSources?.selectedSource, null);

  const withoutYear = enterDirectSubjectBrowse(enterBrowseSection('handwritten', ''), '');
  assert.equal(withoutYear.step, 'years');
  assert.equal(withoutYear.selectedSource, null);
  assert.equal(withoutYear.enteredViaYearList, true);

  const afterYear = selectBrowseYear(withoutYear, '2');
  assert.equal(afterYear.step, 'subjects');
  assert.equal(afterYear.selectedSource, null);
  assert.equal(afterYear.browseYear, '2');

  const backToYears = stepBackBrowseFlow(afterYear);
  assert.equal(backToYears?.step, 'years');
  const backToHandwrittenSources = stepBackBrowseFlow(backToYears);
  assert.equal(backToHandwrittenSources?.step, 'sources');
});

test('third year promotes Bitwise in both lists without changing other years', () => {
  const cards = ['A', 'B', 'C', 'D', 'Bitwise Learning'].map(source => ({ source }));
  assert.deepEqual(educatorPreview(cards, false, '3').visibleEducators, [cards[0], cards[1], cards[4], cards[2]]);
  assert.deepEqual(educatorPreview(cards, true, '3').visibleEducators.map(c => c.source), ['A','B','Bitwise Learning','C','D']);
  assert.deepEqual(educatorPreview(cards, true, '2').visibleEducators.map(c => c.source), ['A','B','C','D','Bitwise Learning']);
});
