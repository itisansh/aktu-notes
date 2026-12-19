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
import { formatSimpleMaterialTitle, formatSubjectShortName } from '../mobile/services/material-labels.ts';
import { staticSubjects } from '../mobile/services/static-subjects.ts';
import { parseDrivePath } from '../src/services/drive-path-parser.js';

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
    'QPA - Unit 2 - Multi Atoms'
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

test('mobile syllabus catalog has full 1-to-1 parity with canonical src/data/curriculum JSONs', async () => {
  const curriculumDir = fileURLToPath(new URL('../src/data/curriculum/', import.meta.url));
  assert.ok(existsSync(curriculumDir), 'Canonical src/data/curriculum directory must exist.');

  const entries = await readdir(curriculumDir, { withFileTypes: true });
  const syllabusFiles = entries
    .filter((entry) => entry.isFile() && /^syllabus-.*\.json$/i.test(entry.name))
    .map((entry) => join(curriculumDir, entry.name))
    .sort();
  assert.ok(syllabusFiles.length >= 4, 'Canonical curriculum directory must contain at least 4 syllabus JSON files.');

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
          shortName: item.shortName ? String(item.shortName).trim().toUpperCase() : undefined,
          branches: syllabus.branches,
          semester,
          syllabusVersion: syllabus.syllabusVersion,
          aliases: item.aliases || [],
          units: unitMap
        });
      }
    }
  }

  const overridesPath = join(curriculumDir, 'subjects.json');
  assert.ok(existsSync(overridesPath), 'Canonical subjects.json override file must exist.');
  const overrides = JSON.parse(await readFile(overridesPath, 'utf8'));
  for (const [key, item] of Object.entries(overrides)) {
    if (!item || typeof item !== 'object') continue;
    const code = (item.code || key).toUpperCase();
    const prev = expected.get(code) || {};
    expected.set(code, { ...prev, ...item, code });
  }

  assert.equal(SYLLABUS_SUBJECTS.length, expected.size);
  for (const [code, exp] of expected.entries()) {
    const match = findSyllabusSubject(code, exp.semester);
    assert.ok(match, `Missing ${code} in syllabus-catalog.ts`);
    assert.equal(match.code, exp.code);
    assert.equal(match.name, exp.name);
    assert.equal(match.shortName, exp.shortName);
    assert.deepEqual(match.branches ? [...match.branches] : [], exp.branches);
    assert.equal(match.semester, exp.semester);
    assert.equal(match.syllabusVersion, exp.syllabusVersion);
    assert.deepEqual(match.aliases ? [...match.aliases] : [], exp.aliases);
    assert.deepEqual(match.units, exp.units);
  }
});

test('extra-subjects.json adheres to canonical schema and preserves branch/alias fixes (1.1 & 1.8)', async () => {
  const extraPath = fileURLToPath(new URL('../src/data/curriculum/extra-subjects.json', import.meta.url));
  assert.ok(existsSync(extraPath), 'extra-subjects.json must exist.');
  const data = JSON.parse(await readFile(extraPath, 'utf8'));

  assert.ok(data && typeof data === 'object' && !Array.isArray(data));
  assert.ok(data.branchGroups && typeof data.branchGroups === 'object');
  assert.ok(Array.isArray(data.branchGroups.CSE_FAMILY) && data.branchGroups.CSE_FAMILY.includes('CSE'));
  assert.ok(data.legacyAliases && typeof data.legacyAliases === 'object');
  assert.ok(Array.isArray(data.subjects) && data.subjects.length > 0);

  const seenCodes = new Set();
  for (const entry of data.subjects) {
    assert.equal(typeof entry.code, 'string', 'code must be string');
    assert.match(entry.code, /^[A-Z0-9-]+$/, `Invalid code format: ${entry.code}`);
    assert.equal(seenCodes.has(entry.code), false, `Duplicate code in extra-subjects.json: ${entry.code}`);
    seenCodes.add(entry.code);
    assert.equal(typeof entry.name, 'string', `Missing name for ${entry.code}`);
    assert.ok(entry.name.trim().length > 0, `Empty name for ${entry.code}`);
    assert.equal(typeof entry.shortName, 'string', `Missing shortName for ${entry.code}`);
    assert.ok(entry.shortName.trim().length > 0, `Empty shortName for ${entry.code}`);
    assert.ok(Number.isInteger(entry.semester) && entry.semester >= 1 && entry.semester <= 8, `Invalid semester for ${entry.code}`);
    assert.equal(typeof entry.syllabusVersion, 'string', `Missing syllabusVersion for ${entry.code}`);
    assert.match(entry.syllabusVersion, /^\d{4}-\d{2}$/, `Invalid syllabusVersion for ${entry.code}`);
    assert.ok(
      (Array.isArray(entry.branches) && entry.branches.length > 0) || typeof entry.branchGroup === 'string',
      `Missing branches/branchGroup for ${entry.code}`
    );
    if (entry.aliases !== undefined) {
      assert.ok(Array.isArray(entry.aliases) && entry.aliases.every((a) => typeof a === 'string' && a.trim().length > 0));
    }
    if (entry.strictBranches !== undefined) {
      assert.equal(typeof entry.strictBranches, 'boolean');
    }
    if (entry.discontinued !== undefined) {
      assert.equal(typeof entry.discontinued, 'boolean');
    }
  }

  for (const [canonicalCode, legacyList] of Object.entries(data.legacyAliases)) {
    assert.match(canonicalCode, /^[A-Z0-9-]+$/);
    assert.ok(Array.isArray(legacyList) && legacyList.length > 0 && legacyList.every((c) => typeof c === 'string' && c.trim().length > 0));
  }

  // Bug 1.1: branch-exclusive Sem 5 subjects must never leak into CSE.
  const byCode = new Map(data.subjects.map((s) => [s.code, s]));
  assert.deepEqual(byCode.get('BCAI051')?.branches, ['CSE-AIML']);
  assert.equal(byCode.get('BCAI051')?.strictBranches, true);
  assert.deepEqual(byCode.get('BCDS051')?.branches, ['CSE-DS']);
  assert.equal(byCode.get('BCDS051')?.strictBranches, true);
  assert.deepEqual(byCode.get('BCDS501')?.branches, ['CSE-DS']);
  assert.equal(byCode.get('BCDS501')?.strictBranches, true);

  // Bug 1.8: BOE309 and BOE409 must include 'EE' in aliases.
  assert.ok(byCode.get('BOE309')?.aliases?.includes('EE'), 'BOE309 aliases must include EE');
  assert.ok(byCode.get('BOE409')?.aliases?.includes('EE'), 'BOE409 aliases must include EE');
  const boe309Parsed = parseDrivePath('B.Tech/CSE/PYQs/2nd Year/Sem 3/Electronics Engineering (BOE309)/BOE309-2023-24.pdf');
  const boe409Parsed = parseDrivePath('B.Tech/CSE/PYQs/2nd Year/Sem 4/Electronics Engineering (BOE409)/BOE409-2023-24.pdf');
  assert.deepEqual(boe309Parsed.subject.aliases, ['EE', 'KOE038']);
  assert.deepEqual(boe409Parsed.subject.aliases, ['EE', 'KOE048']);
});

test('curriculum JSON and static subjects have non-empty shortName, zero same-semester collisions, and resolve BOE061-BOE069', async () => {
  const curriculumDir = fileURLToPath(new URL('../src/data/curriculum/', import.meta.url));
  const entries = await readdir(curriculumDir, { withFileTypes: true });
  const syllabusFiles = entries
    .filter((entry) => entry.isFile() && /^syllabus-.*\.json$/i.test(entry.name))
    .map((entry) => join(curriculumDir, entry.name))
    .sort();
  assert.ok(syllabusFiles.length >= 4, 'Expected 4 curriculum syllabus JSON files');

  const seenBySem = new Map();
  for (const file of syllabusFiles) {
    const data = JSON.parse(await readFile(file, 'utf8'));
    for (const [semKey, semData] of Object.entries(data.semesters)) {
      const sem = Number(semKey);
      if (!seenBySem.has(sem)) seenBySem.set(sem, new Map());
      const semShortMap = seenBySem.get(sem);
      for (const item of semData.subjects) {
        const shortName = String(item.shortName || '').trim().toUpperCase();
        assert.ok(shortName.length > 0, `Missing shortName for ${item.code} (${item.name}) in ${file}`);
        assert.equal(
          semShortMap.has(shortName),
          false,
          `Duplicate same-semester shortName "${shortName}" in sem ${sem}: ${semShortMap.get(shortName)} vs ${item.code}`
        );
        semShortMap.set(shortName, item.code);
      }
    }
  }

  const overrides = JSON.parse(await readFile(join(curriculumDir, 'subjects.json'), 'utf8'));
  for (const [code, item] of Object.entries(overrides)) {
    assert.ok(String(item.shortName || '').trim().length > 0, `Missing shortName in subjects.json for ${code}`);
  }

  // Every staticSubjects() entry resolves a non-empty shortName with zero same-semester collisions.
  const allStatic = staticSubjects();
  const staticBySem = new Map();
  for (const subj of allStatic) {
    const resolved = formatSubjectShortName(subj);
    assert.ok(resolved && resolved.trim().length > 0, `Missing shortName for static subject ${subj.code}`);
    const key = `${subj.semester}:${resolved}`;
    assert.equal(
      staticBySem.has(key),
      false,
      `Same-semester shortName collision in staticSubjects(): ${key} (${staticBySem.get(key)} vs ${subj.code})`
    );
    staticBySem.set(key, subj.code);
  }

  // Verify BOE061-BOE069 resolve exact shortNames from Subject objects, string names, and parseDrivePath.
  const expectedOeShorts = [
    ['BOE061', 'Real Time Systems', 'RTS'],
    ['BOE062', 'Embedded System', 'ES'],
    ['BOE063', 'Introduction to MEMS', 'MEMS'],
    ['BOE064', 'Object Oriented Programming', 'OOP'],
    ['BOE065', 'Computer Based Numerical Techniques', 'CBNT'],
    ['BOE066', 'GIS and Remote Sensing', 'GIS'],
    ['BOE067', 'Basics of Database Management Systems', 'BDBMS'],
    ['BOE068', 'Software Project Management', 'SPM'],
    ['BOE069', 'Understanding the Human Being Comprehensively', 'UHB']
  ];
  const sem6Static = staticSubjects({ semester: 6 });
  for (const [code, name, expectedShort] of expectedOeShorts) {
    const subjObj = sem6Static.find((s) => s.code === code);
    assert.ok(subjObj, `Expected ${code} in staticSubjects({ semester: 6 })`);
    assert.equal(formatSubjectShortName(subjObj), expectedShort);
    assert.equal(formatSubjectShortName(name, 6), expectedShort);

    const parsed = parseDrivePath(`B.Tech/CSE/PYQs/3rd Year/Sem 6/${name} (${code})/${code}-2023-24.pdf`);
    assert.equal(parsed.subject.code, code);
    assert.equal(parsed.subject.shortName, expectedShort);
  }
});

test('LibraryScreen uses section-aware bulk download copy (Download all PYQs) and gates Syllabus pill on hasSubjectSyllabus', async () => {
  const ui = await readFile(fileURLToPath(new URL('../mobile/screens/LibraryScreen.tsx', import.meta.url)), 'utf8');

  // Bulk download copy adapts to section === 'pyq' -> 'PYQs' -> "Download all PYQs (...)".
  assert.match(ui, /const\s+bulkNoun\s*=\s*section\s*===\s*'pyq'\s*\?\s*'PYQs'/);
  assert.match(ui, /Download all \$\{bulkNoun\}/);
  assert.match(ui, /Download all \$\{pendingSubjectDownloads\.length\} \$\{bulkNoun\}/);

  // Syllabus pill is hidden in subject view when !hasSubjectSyllabus (e.g. Open Electives without unit metadata).
  assert.match(
    ui,
    /const\s+hasSubjectSyllabus\s*=\s*Boolean\(\s*subjectSyllabusUnits\s*&&\s*Object\.keys\(subjectSyllabusUnits\)\.length\s*>\s*0\s*\)/
  );
  assert.match(ui, /showSyllabus:\s*!subject\s*\|\|\s*hasSubjectSyllabus/);

  // Confirm Open Electives (e.g. BOE069) lack unit syllabus data while Core subjects (e.g. BCS502) have it.
  const oe = findSyllabusSubject('BOE069', 6);
  assert.equal(Boolean(oe?.units && Object.keys(oe.units).length > 0), false);
  const core = findSyllabusSubject('BCS502', 5);
  assert.equal(Boolean(core?.units && Object.keys(core.units).length > 0), true);
});
