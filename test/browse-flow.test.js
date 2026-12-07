import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGlobalSearchBrowseState,
  createInitialBrowseState,
  enterBrowseSection,
  mergeEducatorSources,
  selectBrowseYear,
  selectEducatorSource,
  stepBackBrowseFlow
} from '../mobile/services/browse-flow.ts';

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
