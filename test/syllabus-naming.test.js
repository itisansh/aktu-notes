import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import {
  SYLLABUS_SUBJECTS,
  findSyllabusSubject,
  resolveCanonicalSubjectName
} from '../mobile/services/syllabus-catalog.ts';
import { formatSimpleMaterialTitle } from '../mobile/services/material-labels.ts';

test('syllabus catalog resolves subject codes and aliases across all 4 years', () => {
  assert.equal(SYLLABUS_SUBJECTS.length, 104);

  // 1st Year (Sem 1 & 2)
  assert.equal(findSyllabusSubject('AAS101E', 1)?.name, 'Quantum Physics and Applications');
  assert.equal(findSyllabusSubject('ACS101', 1)?.name, 'Programming Languages');
  assert.equal(findSyllabusSubject('AAS203D', 2)?.name, 'Numerical Methods');
  assert.equal(findSyllabusSubject('ACS201', 2)?.name, 'Essentials of Data Structures');

  // 2nd Year (Sem 3 & 4)
  assert.equal(findSyllabusSubject('BCS301', 3)?.name, 'Data Structure');
  assert.equal(findSyllabusSubject('COA', 3)?.code, 'BCS302');
  assert.equal(findSyllabusSubject('Python', 3)?.code, 'BCC302');
  assert.equal(findSyllabusSubject('Python', 4)?.code, 'BCC402');
  assert.equal(findSyllabusSubject('TAFL', 4)?.name, 'Theory of Automata and Formal Languages');

  // 3rd Year (Sem 5 & 6)
  assert.equal(findSyllabusSubject('MLT', 5)?.code, 'BCS055');
  assert.equal(findSyllabusSubject('BCS-055', 5)?.name, 'Machine Learning Techniques');
  assert.equal(findSyllabusSubject('Constitution of India', 5)?.code, 'BNC501');
  assert.equal(findSyllabusSubject('Constitution of India', 6)?.code, 'BNC601');

  // 4th Year (Sem 7 & 8)
  assert.equal(findSyllabusSubject('BCS701', 7)?.name, 'Artificial Intelligence');
  assert.equal(findSyllabusSubject('IoT', 7)?.code, 'BCS070');
  assert.equal(findSyllabusSubject('BCS851', 8)?.name, 'Project-II');
});

test('formatSimpleMaterialTitle uses canonical subject names for all years even without subjectName', () => {
  assert.equal(
    formatSimpleMaterialTitle({
      title: 'AAS101E Unit 2 Notes',
      source: 'Multi Atoms',
      type: 'notes',
      unit: '2',
      semester: 1
    }),
    'Quantum Physics and Applications - Unit 2 - Multi Atoms'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'BCS301_Unit_1_One_Shot.pdf',
      source: 'Core Concepts',
      type: 'notes',
      unit: '1',
      semester: 3
    }),
    'Data Structure - Unit 1 - Core Concepts - One Shot'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'MLT Unit 3 One Shot Revision',
      source: 'Bitwise Learning',
      type: 'notes',
      unit: '3',
      semester: 5
    }),
    'Machine Learning Techniques - Unit 3 - Bitwise Learning - One Shot'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'BCS701 Unit 4 Handwritten Notes',
      source: 'Anshika Bajpai',
      type: 'handwritten',
      unit: '4',
      semester: 7
    }),
    'Artificial Intelligence - Unit 4 - Anshika Bajpai - Handwritten'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'BCS501 End Sem Paper',
      source: 'AKTU',
      type: 'pyq',
      examSession: '2023-24',
      semester: 5
    }),
    'Database Management Systems - PYQ 2023-24 - AKTU'
  );

  assert.equal(resolveCanonicalSubjectName('BCS-063', 6), 'Blockchain Architecture Design');
  assert.equal(resolveCanonicalSubjectName('BCS_301', 3), 'Data Structure');
  assert.equal(
    resolveCanonicalSubjectName('Database Management Systems (BCS501)', 5),
    'Database Management Systems'
  );
  assert.equal(
    resolveCanonicalSubjectName('Machine Learning (BCS_055)', 5),
    'Machine Learning Techniques'
  );
  assert.equal(findSyllabusSubject('BCS_055', 5)?.code, 'BCS055');
});

test('mobile syllabus catalog matches local notes-sync JSON files when present', async () => {
  if (!existsSync('./notes-sync/subjects.json')) return;
  const subjects = JSON.parse(await readFile('./notes-sync/subjects.json', 'utf8'));
  for (const [code, item] of Object.entries(subjects)) {
    const match = findSyllabusSubject(code, item.semester);
    assert.ok(match, `Missing ${code} in syllabus-catalog.ts`);
    assert.equal(match.name, item.name);
    assert.equal(match.semester, item.semester);
  }
});
