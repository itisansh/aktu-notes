import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SYLLABUS_SUBJECTS,
  findSyllabusSubject,
  resolveCanonicalSubjectName
} from '../mobile/services/syllabus-catalog.ts';
import { formatSimpleMaterialTitle } from '../mobile/services/material-labels.ts';

test('syllabus catalog resolves subject codes and aliases across all 4 years', () => {
  assert.equal(SYLLABUS_SUBJECTS.length, 106);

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
  assert.equal(findSyllabusSubject('BCS_055', 5)?.code, 'BCS055');
  assert.equal(findSyllabusSubject('Constitution of India', 5)?.code, 'BNC501');
  assert.equal(findSyllabusSubject('Constitution of India', 6)?.code, 'BNC601');
  assert.equal(findSyllabusSubject('BCAM051', 5)?.name, 'Cloud Computing');
  assert.equal(findSyllabusSubject('BCAI501', 5)?.name, 'Artificial Intelligence');
  assert.equal(findSyllabusSubject('CC', 5)?.code, 'BCAM051');
  assert.equal(findSyllabusSubject('AI', 5)?.code, 'BCAI501');

  // 4th Year (Sem 7 & 8)
  assert.equal(findSyllabusSubject('BCS701', 7)?.name, 'Artificial Intelligence');
  assert.equal(findSyllabusSubject('IoT', 7)?.code, 'BCS070');
  assert.equal(findSyllabusSubject('BCS851', 8)?.name, 'Project-II');
});

test('formatSimpleMaterialTitle resolves canonical names, parenthesized codes, unit-first, and style tags across all years', () => {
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
    'DS - Unit 1 - Core Concepts - One Shot'
  );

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
      title: 'MLT (One Shot).pdf',
      source: 'Bitwise Learning',
      type: 'notes',
      semester: 5
    }),
    'MLT - Bitwise Learning - One Shot'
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
      title: 'BCS701 Unit 4 Handwritten Notes',
      source: 'Core Concepts',
      type: 'handwritten',
      unit: '4',
      semester: 7
    }),
    'AI - Unit 4 - Core Concepts - Handwritten'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'BCS501 End Sem Paper',
      source: 'AKTU',
      type: 'pyq',
      examSession: '2023-24',
      semester: 5
    }),
    'DBMS - PYQ 2023-24 - AKTU'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'BCAM051 End Sem Paper',
      source: 'AKTU',
      type: 'pyq',
      examSession: '2024-25',
      semester: 5
    }),
    'CC - PYQ 2024-25 - AKTU'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'BCAI501 End Sem Paper',
      source: 'AKTU',
      type: 'pyq',
      examSession: '2024-25',
      semester: 5
    }),
    'AI - PYQ 2024-25 - AKTU'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'BCS052 Unit 1 Notes',
      source: 'Multi Atoms',
      type: 'notes',
      unit: '1',
      semester: 5
    }),
    'DA - Unit 1 - Multi Atoms'
  );

  assert.equal(
    formatSimpleMaterialTitle({
      title: 'BCS054 Unit 3 Notes',
      source: 'Core Concepts',
      type: 'notes',
      unit: '3',
      semester: 5
    }),
    'OOSD - Unit 3 - Core Concepts'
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
});

test('mobile syllabus catalog has full parity with local notes-sync syllabus-*.json and subjects.json when present', async t => {
  const syncDir = fileURLToPath(new URL('../notes-sync/', import.meta.url));
  if (!existsSync(syncDir)) return t.skip('Local notes-sync folder is unavailable.');

  const entries = await readdir(syncDir, { withFileTypes: true });
  const syllabusFiles = entries
    .filter((entry) => entry.isFile() && /^syllabus-.*\.json$/i.test(entry.name))
    .map((entry) => join(syncDir, entry.name))
    .sort();
  assert.ok(syllabusFiles.length, 'The notes-sync folder must contain at least one syllabus JSON file.');

  const expected = new Map();
  for (const file of syllabusFiles) {
    const syllabus = JSON.parse(await readFile(file, 'utf8'));
    assert.deepEqual(syllabus.branches, ['CSE']);
    for (const [semKey, semData] of Object.entries(syllabus.semesters)) {
      const semester = Number(semKey);
      for (const item of semData.subjects) {
        const unitMap = Array.isArray(item.units)
          ? Object.fromEntries(item.units.map((u) => [String(u.unit), u.title]))
          : undefined;
        expected.set(item.code, {
          code: item.code,
          name: item.name,
          semester,
          syllabusVersion: syllabus.syllabusVersion,
          aliases: item.aliases || [],
          units: unitMap
        });
      }
    }
  }

  const overridesPath = join(syncDir, 'subjects.json');
  if (existsSync(overridesPath)) {
    const overrides = JSON.parse(await readFile(overridesPath, 'utf8'));
    for (const [key, item] of Object.entries(overrides)) {
      if (!item || typeof item !== 'object') continue;
      const code = (item.code || key).toUpperCase();
      const prev = expected.get(code) || {};
      expected.set(code, { ...prev, ...item, code });
    }
  }

  assert.equal(SYLLABUS_SUBJECTS.length, expected.size);
  for (const [code, exp] of expected.entries()) {
    const match = findSyllabusSubject(code, exp.semester);
    assert.ok(match, `Missing ${code} in syllabus-catalog.ts`);
    assert.equal(match.code, exp.code);
    assert.equal(match.name, exp.name);
    assert.equal(match.semester, exp.semester);
    assert.equal(match.syllabusVersion, exp.syllabusVersion);
    assert.deepEqual(match.aliases ? [...match.aliases] : [], exp.aliases);
    assert.deepEqual(match.units, exp.units);
  }
});
