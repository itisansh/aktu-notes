import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  AKTU_GRADES,
  AKTU_GRADE_POINTS,
  MAX_CGPA_SEMESTERS,
  MAX_SGPA_SUBJECTS,
  calculateCgpa,
  calculateSgpa,
  getGradePoint,
  normalizeAktuGrade
} from '../mobile/services/calculator.ts';
import {
  CalculatorHistoryStore,
  MAX_CALCULATOR_HISTORY
} from '../mobile/services/calculator-history-model.ts';

function sqlAdapter(db) {
  return {
    exec: async (sql) => {
      db.exec(sql);
    },
    run: async (sql, args = []) => db.prepare(sql).run(...args),
    all: async (sql, args = []) => db.prepare(sql).all(...args)
  };
}

test('AKTU 10-point grade scale matches official OneView points', () => {
  assert.deepEqual([...AKTU_GRADES], ['O', 'A+', 'A', 'B+', 'B', 'C', 'P', 'F']);
  assert.deepEqual(AKTU_GRADE_POINTS, {
    O: 10,
    'A+': 9,
    A: 8,
    'B+': 7,
    B: 6,
    C: 5,
    P: 4,
    F: 0
  });
  assert.equal(normalizeAktuGrade(' a+ '), 'A+');
  assert.equal(getGradePoint('b+'), 7);
  assert.equal(getGradePoint('F'), 0);
  assert.equal(getGradePoint('AB'), null);
});

test('calculateSgpa computes exact spec example (8.11) and handles grade F correctly', () => {
  const spec = calculateSgpa([
    { credits: 4, grade: 'A' },
    { credits: 3, grade: 'A+' },
    { credits: 2, grade: 'B+' }
  ]);
  assert.equal(spec.valid, true);
  assert.equal(spec.sgpa, 8.11);
  assert.equal(spec.formattedSgpa, '8.11');
  assert.equal(spec.totalCredits, 9);
  assert.equal(spec.totalGradePoints, 73);
  assert.equal(spec.subjectCount, 3);

  // Adding a 3-credit F (0) increases denominator to 12 while keeping numerator at 73 -> 6.08
  const withFail = calculateSgpa([
    { credits: 4, grade: 'A' },
    { credits: 3, grade: 'A+' },
    { credits: 2, grade: 'B+' },
    { credits: 3, grade: 'F' }
  ]);
  assert.equal(withFail.valid, true);
  assert.equal(withFail.totalCredits, 12);
  assert.equal(withFail.totalGradePoints, 73);
  assert.equal(withFail.sgpa, 6.08);
  assert.equal(withFail.formattedSgpa, '6.08');
  assert.ok(withFail.sgpa < spec.sgpa);
});

test('calculateSgpa validates row limits, credits, and grades cleanly', () => {
  assert.equal(calculateSgpa([]).valid, false);
  assert.equal(
    calculateSgpa(Array.from({ length: MAX_SGPA_SUBJECTS }, () => ({ credits: 3, grade: 'O' }))).valid,
    true
  );
  assert.equal(
    calculateSgpa(Array.from({ length: MAX_SGPA_SUBJECTS + 1 }, () => ({ credits: 3, grade: 'O' }))).valid,
    false
  );

  assert.equal(calculateSgpa([{ credits: 0, grade: 'A' }]).valid, false);
  assert.equal(calculateSgpa([{ credits: -3, grade: 'A' }]).valid, false);
  assert.equal(calculateSgpa([{ credits: Number.NaN, grade: 'A' }]).valid, false);
  assert.equal(calculateSgpa([{ credits: Number.POSITIVE_INFINITY, grade: 'A' }]).valid, false);
  assert.equal(calculateSgpa([{ credits: 4, grade: 'Z' }]).valid, false);
  assert.equal(calculateSgpa([{ credits: 4, grade: '' }]).valid, false);
});

test('calculateCgpa computes exact spec example (8.18) and validates bounds cleanly', () => {
  const spec = calculateCgpa([
    { sgpa: 8.2, credits: 25 },
    { sgpa: 7.8, credits: 24 },
    { sgpa: 8.5, credits: 26 }
  ]);
  assert.equal(spec.valid, true);
  assert.equal(spec.cgpa, 8.18);
  assert.equal(spec.formattedCgpa, '8.18');
  assert.equal(spec.totalCredits, 75);
  assert.equal(spec.totalWeightedPoints, 613.2);
  assert.equal(spec.semesterCount, 3);

  assert.equal(calculateCgpa([]).valid, false);
  assert.equal(
    calculateCgpa(Array.from({ length: MAX_CGPA_SEMESTERS }, () => ({ sgpa: 8.0, credits: 24 }))).valid,
    true
  );
  assert.equal(
    calculateCgpa(Array.from({ length: MAX_CGPA_SEMESTERS + 1 }, () => ({ sgpa: 8.0, credits: 24 }))).valid,
    false
  );

  assert.equal(calculateCgpa([{ sgpa: 0, credits: 20 }]).valid, true);
  assert.equal(calculateCgpa([{ sgpa: 10, credits: 20 }]).valid, true);
  assert.equal(calculateCgpa([{ sgpa: -0.1, credits: 20 }]).valid, false);
  assert.equal(calculateCgpa([{ sgpa: 10.01, credits: 20 }]).valid, false);
  assert.equal(calculateCgpa([{ sgpa: Number.NaN, credits: 20 }]).valid, false);
  assert.equal(calculateCgpa([{ sgpa: 8.5, credits: 0 }]).valid, false);
  assert.equal(calculateCgpa([{ sgpa: 8.5, credits: -2 }]).valid, false);
  assert.equal(calculateCgpa([{ sgpa: 8.5, credits: Number.POSITIVE_INFINITY }]).valid, false);
});

test('CalculatorHistoryStore keeps up to 10 local entries and clears cleanly', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());

  const store = new CalculatorHistoryStore(sqlAdapter(db));
  assert.deepEqual(await store.listEntries(), []);

  // Rejects invalid payloads silently without saving
  await store.saveEntry({
    mode: 'sgpa',
    value: 11,
    totalCredits: 20,
    totalPoints: 220,
    itemCount: 5,
    summary: 'Invalid'
  });
  assert.deepEqual(await store.listEntries(), []);

  for (let i = 1; i <= 12; i += 1) {
    await store.saveEntry({
      mode: i % 2 === 0 ? 'cgpa' : 'sgpa',
      value: Number((7 + i * 0.1).toFixed(2)),
      totalCredits: 20 + i,
      totalPoints: 150 + i,
      itemCount: i,
      summary: `Entry ${i}`,
      createdAt: i * 1000
    });
  }

  const entries = await store.listEntries();
  assert.equal(entries.length, MAX_CALCULATOR_HISTORY);
  assert.equal(entries[0].summary, 'Entry 12');
  assert.equal(entries[0].formattedValue, '8.20');
  assert.equal(entries[9].summary, 'Entry 3');

  await store.clearHistory();
  assert.deepEqual(await store.listEntries(), []);
});

test('calculator module stays offline-only with zero forbidden terms or network calls', () => {
  const forbiddenTerm = new RegExp(`\\b${'per'}${'cent'}(age)?\\b`, 'i');
  const networkTerm = /\b(fetch\(|axios|XMLHttpRequest|mongoose|mongodb)\b/i;

  const implementationFiles = [
    'mobile/services/calculator.ts',
    'mobile/services/calculator-history-model.ts',
    'mobile/services/calculator-history.ts',
    'mobile/screens/CalculatorScreen.tsx'
  ];

  for (const relPath of [...implementationFiles, 'test/calculator.test.js']) {
    const content = fs.readFileSync(path.resolve(relPath), 'utf8');
    assert.equal(forbiddenTerm.test(content), false, `Found forbidden term in ${relPath}`);
  }

  for (const relPath of implementationFiles) {
    const content = fs.readFileSync(path.resolve(relPath), 'utf8');
    assert.equal(networkTerm.test(content), false, `Found network/server reference in ${relPath}`);
  }
});
