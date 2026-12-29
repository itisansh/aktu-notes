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

  assert.equal(formatSubjectShortName('Mathematics-IV', 4), 'MATH4');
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
    'MATH4 - Unit 3 - LAST 4 YEARS PYQs SOLUTIONS - Bitwise Learning'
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

// Simulates v1.0.1 (commit b1b641c) formatSimpleMaterialTitle behavior for PYQs/Home/Search backward compatibility.
function formatSimpleMaterialTitleV101(material, subjectName) {
  const v101ShortNames = {
    webtechnology: 'WT',
    databasemanagementsystems: 'DBMS'
  };
  const rawTitle = String(material.title || '').trim().replace(/\.pdf$/i, '').trim();
  const emDashSubject = rawTitle.split(/\s+[—–]\s+/)[0]?.trim() || rawTitle;
  const fullSubject = (subjectName || '').trim() || emDashSubject;
  const key = fullSubject.toLowerCase().replace(/[^a-z0-9]/g, '');
  const shortSubject = v101ShortNames[key] || null;
  const subject = shortSubject || fullSubject;

  const session =
    String(material.examSession || '').trim() ||
    /(20\d{2}[-–]\d{2,4})/.exec(rawTitle)?.[1]?.replace('–', '-') ||
    '';
  const parityMatch = /\((Odd|Even)\)|\b(Odd|Even)(?:\s+Sem(?:ester)?)?\b/i.exec(rawTitle);
  const parityRaw = parityMatch ? parityMatch[1] || parityMatch[2] : '';
  const parity = parityRaw ? ` (${parityRaw[0].toUpperCase()}${parityRaw.slice(1).toLowerCase()})` : '';
  const unitLabel = material.type === 'pyq' ? (session ? `PYQ ${session}${parity}` : `PYQ${parity}`) : '';

  const parts = [subject];
  if (unitLabel && !subject.toLowerCase().includes(unitLabel.toLowerCase())) {
    parts.push(unitLabel);
  }
  const educator = String(material.source || '').trim();
  if (educator && educator.toLowerCase() !== subject.toLowerCase()) {
    parts.push(educator);
  }
  return parts.join(' - ');
}

function assertNoDuplicatePyqOrSession(label, session) {
  assert.equal((label.match(/\bPYQ\b/gi) || []).length <= 1, true, `Duplicate PYQ in "${label}"`);
  assert.equal((label.match(new RegExp(session, 'g')) || []).length, 1, `Expected single "${session}" in "${label}"`);
  assert.equal((label.match(/\((Odd|Even)\)/gi) || []).length <= 1, true, `Duplicate parity in "${label}"`);
}

test('PYQ labels avoid duplicate PYQ/session in v1.0.1 and v1.0.2, keep exam year within 35 chars, and disambiguate same-session schemes', () => {
  const wtPyq = {
    title: 'WT — BCS502 2025-26 (Odd) [PYQ]',
    source: 'AKTU',
    type: 'pyq',
    examSession: '2025-26',
    examParity: 'Odd',
    paperCode: 'BCS502',
    semester: 5
  };

  const wtV101Home = formatSimpleMaterialTitleV101(wtPyq);
  const wtV101Subject = formatSimpleMaterialTitleV101(wtPyq, 'Web Technology');
  const wtV102Home = formatSimpleMaterialTitle(wtPyq, {
    subjectName: 'Web Technology',
    subjectCode: 'BCS502',
    subjectShortName: 'WT',
    inSubjectView: false
  });
  const wtV102Subject = formatSimpleMaterialTitle(wtPyq, {
    subjectName: 'Web Technology',
    subjectCode: 'BCS502',
    subjectShortName: 'WT',
    inSubjectView: true
  });

  assert.equal(wtV101Home, 'WT - PYQ 2025-26 (Odd) - AKTU');
  assert.equal(wtV101Subject, 'WT - PYQ 2025-26 (Odd) - AKTU');
  assert.equal(wtV102Home, 'WT - PYQ 2025-26 (Odd) - AKTU');
  assert.equal(wtV102Subject, '2025-26 (Odd) · BCS502');
  for (const label of [wtV101Home, wtV101Subject, wtV102Home, wtV102Subject]) {
    assertNoDuplicatePyqOrSession(label, '2025-26');
  }

  const uhbPyq = {
    title: 'UHB — KOE069 2023-24 (Even) [PYQ]',
    source: 'AKTU',
    type: 'pyq',
    examSession: '2023-24',
    examParity: 'Even',
    paperCode: 'KOE069',
    semester: 6
  };

  const uhbV101Home = formatSimpleMaterialTitleV101(uhbPyq);
  const uhbV102Outside = formatSimpleMaterialTitle(uhbPyq, {
    subjectName: 'Understanding the Human Being Comprehensively',
    subjectCode: 'BOE069',
    inSubjectView: false
  });
  const uhbV102Subject = formatSimpleMaterialTitle(uhbPyq, {
    subjectName: 'Understanding the Human Being Comprehensively',
    subjectCode: 'BOE069',
    subjectShortName: 'UHB',
    inSubjectView: true
  });

  assert.equal(uhbV101Home, 'UHB - PYQ 2023-24 (Even) - AKTU');
  assert.equal(uhbV102Outside, 'UHB - PYQ 2023-24 (Even) - AKTU');
  assert.equal(uhbV102Subject, '2023-24 (Even) · KOE069');
  for (const label of [uhbV101Home, uhbV102Outside, uhbV102Subject]) {
    assertNoDuplicatePyqOrSession(label, '2023-24');
    assert.ok(
      label.slice(0, 35).includes('2023-24'),
      `Expected "2023-24" within first 35 chars of "${label}"`
    );
  }

  // Same-session multi-scheme PYQs under BCS502 must render visually distinct labels in subject view.
  const bcs502 = {
    title: 'WT — BCS502 2022-23 (Odd) [PYQ]',
    source: 'AKTU',
    type: 'pyq',
    examSession: '2022-23',
    examParity: 'Odd',
    paperCode: 'BCS502',
    semester: 5
  };
  const kcs602 = {
    title: 'WT — KCS602 2022-23 (Even) [PYQ]',
    source: 'AKTU',
    type: 'pyq',
    examSession: '2022-23',
    examParity: 'Even',
    paperCode: 'KCS602',
    semester: 5
  };
  const labelBcs = formatSimpleMaterialTitle(bcs502, {
    subjectName: 'Web Technology',
    subjectCode: 'BCS502',
    subjectShortName: 'WT',
    inSubjectView: true
  });
  const labelKcs = formatSimpleMaterialTitle(kcs602, {
    subjectName: 'Web Technology',
    subjectCode: 'BCS502',
    subjectShortName: 'WT',
    inSubjectView: true
  });
  assert.equal(labelBcs, '2022-23 (Odd) · BCS502');
  assert.equal(labelKcs, '2022-23 (Even) · KCS602');
  assert.notEqual(labelBcs, labelKcs);
});

test('syllabus titles format uniformly across years while preserving raw title for long press', () => {
  const firstYear = {
    title: 'B.Tech 1st Year Common Syllabus 2026-27',
    source: 'AKTU',
    type: 'syllabus',
    semester: 1
  };
  const thirdYear = {
    title: 'B. Tech. CS CE and CSE Syllabus 3rd Year 2024 25 - AKTU',
    source: 'AKTU',
    type: 'syllabus',
    semester: 5
  };
  assert.equal(formatSimpleMaterialTitle(firstYear), '1st Year — B.Tech CSE Syllabus');
  assert.equal(formatSimpleMaterialTitle(thirdYear), '3rd Year — B.Tech CSE Syllabus');
  assert.equal(
    formatSimpleMaterialTitle({ title: 'B.Tech 4th Year Syllabus', source: 'AKTU', type: 'syllabus' }),
    '4th Year — B.Tech CSE Syllabus'
  );
  assert.equal(formatFullMaterialName(thirdYear), thirdYear.title);
});
