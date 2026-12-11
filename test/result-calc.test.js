import test from 'node:test';
import assert from 'node:assert/strict';
import {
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
  assert.equal(parseRollNo('9900000100001'), '9900000100001');
  assert.equal(parseRollNo('9900000100001A'), null);
  assert.equal(maskRollNo('9900000100001'), '9900******01');

});

test('SGPA, YGPA, credits, grade distribution, and carry-overs retain expected backend values', () => {
  const subjects = [
    { code: 'BAS101', name: 'Engineering Physics', type: 'Theory', internal: 23, external: 33, total: 56, credits: 4, grade: 'C', gradePoint: null, backPaper: false },
    { code: 'BAS103', name: 'Engineering Mathematics-I', type: 'Theory', internal: 28, external: 52, total: 80, credits: 4, grade: 'A+', gradePoint: null, backPaper: false },
    { code: 'BEE101', name: 'Electrical Engineering', type: 'Theory', internal: 20, external: 41, total: 61, credits: 3, grade: 'B+', gradePoint: null, backPaper: false },
    { code: 'BCS101', name: 'Programming for Problem Solving', type: 'Theory', internal: 10, external: 12, total: 22, credits: 3, grade: 'F', gradePoint: null, backPaper: true }
  ];
  // Hand calculation: (4*5 + 4*9 + 3*7 + 3*0) / (4+4+3+3) = (20 + 36 + 21 + 0) / 14 = 77 / 14 = 5.5
  assert.equal(serverSgpaFromSubjects(subjects), 5.5);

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
  assert.equal(serverYgpaForYear(years[1]), 8.2);

  assert.deepEqual(serverCreditsSummary(years), { earned: 11, attempted: 14 });

  const dist = serverGradeDistribution(years);
  assert.equal(dist['A+'], 1);
  assert.equal(dist['B+'], 1);
  assert.equal(dist.C, 1);
  assert.equal(dist.F, 1);

  assert.deepEqual(serverCollectCarryOvers(years), ['BCS101']);

});

test('requiredSgpaForTarget handles achievable, already-reached, impossible, and missing data', () => {
  const achievable = serverRequiredSgpaForTarget(7.0, 44, 7.5, 22);
  assert.equal(achievable.status, 'achievable');
  // (7.5 * 66 - 7.0 * 44) / 22 = (495 - 308) / 22 = 187 / 22 = 8.5
  assert.equal(achievable.requiredSgpa, 8.5);

  const impossible = serverRequiredSgpaForTarget(5.0, 88, 8.0, 22);
  assert.equal(impossible.status, 'impossible');
  assert.ok(impossible.requiredSgpa > 10);

  const reached = serverRequiredSgpaForTarget(8.1, 44, 7.5, 22);
  assert.equal(reached.status, 'already-reached');

  const missing = serverRequiredSgpaForTarget(null, 44, 7.5, 22);
  assert.equal(missing.status, 'insufficient-data');
});

test('normalizeResultPayload preserves null marks, computes missing SGPA, and omits any percentage', () => {
  const normalized = normalizeResultPayload(
    {
      rollNo: '9900000100001',
      name: 'SAMPLE STUDENT',
      percentage: 78.5,
      institute: { code: '999', name: 'SAMPLE INSTITUTE' },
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
    '9900000100001'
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
});
