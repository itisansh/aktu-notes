import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertValidRollNo,
  collectCarryOvers as serverCollectCarryOvers,
  creditsSummary as serverCreditsSummary,
  gradeDistribution as serverGradeDistribution,
  maskRollNo,
  normalizeResultPayload,
  parseRollNo,
  requiredSgpaForTarget as serverRequiredSgpaForTarget,
  sgpaFromSubjects as serverSgpaFromSubjects,
  ygpaForYear as serverYgpaForYear
} from '../src/services/result-calc.service.js';
import {
  collectCarryOvers as mobileCollectCarryOvers,
  creditsSummary as mobileCreditsSummary,
  gradeDistribution as mobileGradeDistribution,
  requiredSgpaForTarget as mobileRequiredSgpaForTarget,
  sanitizeRollInput,
  sgpaFromSubjects as mobileSgpaFromSubjects,
  sgpaTrend,
  validateRollNumber,
  ygpaForYear as mobileYgpaForYear
} from '../mobile/services/result-calc.ts';
import { InputError } from '../src/utils/errors.js';

function assertNoPercentageField(value, path = 'root') {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertNoPercentageField(item, `${path}[${idx}]`));
    return;
  }
  for (const [key, nested] of Object.entries(value)) {
    assert.equal(key.toLowerCase().includes('percent'), false, `Unexpected percentage key at ${path}.${key}`);
    assertNoPercentageField(nested, `${path}.${key}`);
  }
}

test('roll number validation accepts 13 digits and rejects invalid formats', () => {
  assert.equal(parseRollNo('123'), null);
  assert.equal(parseRollNo('2400540100043'), '2400540100043');
  assert.equal(parseRollNo('2400540100043A'), null);
  assert.equal(assertValidRollNo(' 2400540100043 '), '2400540100043');
  assert.throws(() => assertValidRollNo('2400540100043A'), InputError);
  assert.equal(maskRollNo('2400540100043'), '2400******43');

  assert.equal(validateRollNumber('123').valid, false);
  assert.equal(validateRollNumber('2400540100043').valid, true);
  assert.equal(validateRollNumber('2400540100043A').valid, false);
  assert.equal(sanitizeRollInput('2400-54010-0043A99'), '2400540100043');
});

test('SGPA, YGPA, credits, grade distribution, and carry-overs match between backend and mobile', () => {
  const subjects = [
    { code: 'BAS101', name: 'Engineering Physics', type: 'Theory', internal: 23, external: 33, total: 56, credits: 4, grade: 'C', gradePoint: null, backPaper: false },
    { code: 'BAS103', name: 'Engineering Mathematics-I', type: 'Theory', internal: 28, external: 52, total: 80, credits: 4, grade: 'A+', gradePoint: null, backPaper: false },
    { code: 'BEE101', name: 'Electrical Engineering', type: 'Theory', internal: 20, external: 41, total: 61, credits: 3, grade: 'B+', gradePoint: null, backPaper: false },
    { code: 'BCS101', name: 'Programming for Problem Solving', type: 'Theory', internal: 10, external: 12, total: 22, credits: 3, grade: 'F', gradePoint: null, backPaper: true }
  ];
  // Hand calculation: (4*5 + 4*9 + 3*7 + 3*0) / (4+4+3+3) = (20 + 36 + 21 + 0) / 14 = 77 / 14 = 5.5
  assert.equal(serverSgpaFromSubjects(subjects), 5.5);
  assert.equal(mobileSgpaFromSubjects(subjects), 5.5);

  const years = [
    {
      year: 1,
      session: '2024-25(REGULAR)',
      semesters: [1, 2],
      result: 'PCP',
      marksObtained: null,
      marksTotal: null,
      sgpa: null,
      cgpa: 5.5,
      carryOver: ['BCS101'],
      audit: 'Cleared',
      dateOfDeclaration: '15/06/2025',
      subjects
    },
    {
      year: 2,
      session: '2025-26(REGULAR)',
      semesters: [3, 4],
      result: 'PASS',
      marksObtained: null,
      marksTotal: null,
      sgpa: 8.2,
      cgpa: 7.1,
      carryOver: [],
      audit: 'Cleared',
      dateOfDeclaration: null,
      subjects: []
    }
  ];

  assert.equal(serverYgpaForYear(years[0]), 5.5);
  assert.equal(mobileYgpaForYear(years[0]), 5.5);
  assert.equal(serverYgpaForYear(years[1]), 8.2);
  assert.equal(mobileYgpaForYear(years[1]), 8.2);

  assert.deepEqual(serverCreditsSummary(years), { earned: 11, attempted: 14 });
  assert.deepEqual(mobileCreditsSummary(years), { earned: 11, attempted: 14 });

  const dist = serverGradeDistribution(years);
  assert.deepEqual(dist, mobileGradeDistribution(years));
  assert.equal(dist['A+'], 1);
  assert.equal(dist['B+'], 1);
  assert.equal(dist.C, 1);
  assert.equal(dist.F, 1);

  assert.deepEqual(serverCollectCarryOvers(years), ['BCS101']);
  assert.deepEqual(mobileCollectCarryOvers(years), ['BCS101']);

  const trend = sgpaTrend(years);
  assert.equal(trend.points.length, 2);
  assert.equal(trend.best?.sgpa, 8.2);
  assert.equal(trend.worst?.sgpa, 5.5);
});

test('requiredSgpaForTarget handles achievable, already-reached, impossible, and missing data', () => {
  const achievable = serverRequiredSgpaForTarget(7.0, 44, 7.5, 22);
  assert.equal(achievable.status, 'achievable');
  // (7.5 * 66 - 7.0 * 44) / 22 = (495 - 308) / 22 = 187 / 22 = 8.5
  assert.equal(achievable.requiredSgpa, 8.5);
  assert.deepEqual(achievable, mobileRequiredSgpaForTarget(7.0, 44, 7.5, 22));

  const impossible = serverRequiredSgpaForTarget(5.0, 88, 8.0, 22);
  assert.equal(impossible.status, 'impossible');
  assert.ok(impossible.requiredSgpa > 10);
  assert.deepEqual(impossible, mobileRequiredSgpaForTarget(5.0, 88, 8.0, 22));

  const reached = serverRequiredSgpaForTarget(8.1, 44, 7.5, 22);
  assert.equal(reached.status, 'already-reached');
  assert.deepEqual(reached, mobileRequiredSgpaForTarget(8.1, 44, 7.5, 22));

  const missing = serverRequiredSgpaForTarget(null, 44, 7.5, 22);
  assert.equal(missing.status, 'insufficient-data');
  assert.deepEqual(missing, mobileRequiredSgpaForTarget(null, 44, 7.5, 22));
});

test('normalizeResultPayload preserves null marks, computes missing SGPA, and omits any percentage', () => {
  const normalized = normalizeResultPayload(
    {
      rollNo: '2400540100043',
      name: 'ANSH TEST',
      percentage: 78.5,
      institute: { code: '054', name: 'BBDNITM' },
      course: { code: '04', name: 'B.TECH', branchCode: '10', branchName: 'CSE' },
      years: [
        {
          year: 1,
          session: '2024-25(REGULAR)',
          semesters: [1, 2],
          result: 'PASS',
          percentage: 78.5,
          subjects: [
            { code: 'BAS101', name: 'Engineering Physics', credits: 4, grade: 'A' },
            { code: 'BAS103', name: 'Engineering Maths', credits: 4, grade: 'O' }
          ]
        }
      ],
      overall: { percentage: 78.5 }
    },
    '2400540100043'
  );

  assert.ok(normalized);
  assert.equal(normalized.dob, null);
  assert.equal(normalized.enrollmentNo, null);
  assert.equal(normalized.years[0].subjects[0].internal, null);
  assert.equal(normalized.years[0].subjects[0].external, null);
  assert.equal(normalized.years[0].subjects[0].total, null);
  assert.equal(normalized.years[0].sgpa, 9);
  assert.equal(normalized.overall.cgpa, 9);
  assert.equal(normalized.overall.totalCreditsEarned, 8);
  assert.equal(normalized.overall.totalCarryOvers, 0);
  assertNoPercentageField(normalized);
});

test('creditsSummary excludes non-earned AKTU statuses such as AB and DET', () => {
  const years = [
    {
      subjects: [
        { credits: 4, grade: 'A', backPaper: false },
        { credits: 4, grade: 'AB', backPaper: false },
        { credits: 3, grade: 'DET', backPaper: false },
        { credits: 2, grade: 'F', backPaper: false }
      ]
    }
  ];
  assert.deepEqual(serverCreditsSummary(years), { earned: 4, attempted: 13 });
  assert.deepEqual(mobileCreditsSummary(years), { earned: 4, attempted: 13 });
});
