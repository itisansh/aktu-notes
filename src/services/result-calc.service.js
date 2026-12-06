import { InputError } from '../utils/errors.js';

export const ROLL_NO_REGEX = /^\d{13}$/;

export const GRADE_POINTS = Object.freeze({
  O: 10,
  'A+': 9,
  A: 8,
  'B+': 7,
  B: 6,
  C: 5,
  P: 4,
  F: 0
});

export const GRADE_ORDER = Object.freeze(['O', 'A+', 'A', 'B+', 'B', 'C', 'P', 'F']);
const NON_EARNED_GRADES = new Set(['F', 'AB', 'ABS', 'DET', 'UFM', 'I', 'W']);

/**
 * Rounds a finite number to 2 decimal places, returning null for non-finite values.
 */
export function round2(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Parses a finite number from numeric or string input, or returns null when absent.
 */
function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'number' ? value : Number(String(value).trim());
  return Number.isFinite(num) ? num : null;
}

/**
 * Trims a string value or returns null when empty/missing.
 */
function toNullableString(value) {
  if (typeof value !== 'string') {
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Normalizes a grade string and returns its canonical key or null if unknown.
 */
export function normalizeGrade(grade) {
  const raw = toNullableString(grade);
  if (!raw) return null;
  const upper = raw.toUpperCase().replace(/\s+/g, '');
  return upper;
}

/**
 * Returns the AKTU grade point for a grade string, or null if not in the scale.
 */
export function gradePointFor(grade) {
  const key = normalizeGrade(grade);
  if (!key || !(key in GRADE_POINTS)) return null;
  return GRADE_POINTS[key];
}

/**
 * Validates and extracts a strict 13-digit AKTU university roll number.
 */
export function parseRollNo(raw) {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const cleaned = String(raw).trim();
  return ROLL_NO_REGEX.test(cleaned) ? cleaned : null;
}

/**
 * Asserts a valid 13-digit roll number or throws InputError.
 */
export function assertValidRollNo(raw) {
  const rollNo = parseRollNo(raw);
  if (!rollNo) {
    throw new InputError('Enter 13-digit university roll number');
  }
  return rollNo;
}

/**
 * Masks a 13-digit roll number for privacy-safe server logs (e.g. 2400******43).
 */
export function maskRollNo(rollNo) {
  const valid = parseRollNo(rollNo);
  if (!valid) return 'invalid-roll';
  return `${valid.slice(0, 4)}******${valid.slice(-2)}`;
}

/**
 * Computes SGPA from a list of subjects using credit-weighted grade points.
 */
export function sgpaFromSubjects(subjects) {
  if (!Array.isArray(subjects) || subjects.length === 0) return null;
  let weightedSum = 0;
  let totalCredits = 0;
  for (const subject of subjects) {
    if (!subject || typeof subject !== 'object') continue;
    const credits = toFiniteNumber(subject.credits);
    const explicitGp = toFiniteNumber(subject.gradePoint);
    const gp = explicitGp !== null ? explicitGp : gradePointFor(subject.grade);
    if (credits === null || credits <= 0 || gp === null || gp < 0 || gp > 10) continue;
    weightedSum += credits * gp;
    totalCredits += credits;
  }
  if (totalCredits <= 0) return null;
  return round2(weightedSum / totalCredits);
}

/**
 * Computes YGPA (credit-weighted average across a year's semesters/subjects).
 */
export function ygpaForYear(year) {
  if (!year || typeof year !== 'object') return null;
  const fromSubjects = sgpaFromSubjects(year.subjects);
  if (fromSubjects !== null) return fromSubjects;
  const sgpa = toFiniteNumber(year.sgpa);
  return sgpa !== null ? round2(sgpa) : null;
}

/**
 * Summarizes earned and attempted credits across all academic years.
 */
export function creditsSummary(years) {
  if (!Array.isArray(years)) return { earned: 0, attempted: 0 };
  let earned = 0;
  let attempted = 0;
  for (const year of years) {
    if (!year || !Array.isArray(year.subjects)) continue;
    for (const subject of year.subjects) {
      if (!subject || typeof subject !== 'object') continue;
      const credits = toFiniteNumber(subject.credits);
      if (credits === null || credits <= 0) continue;
      attempted += credits;
      const grade = normalizeGrade(subject.grade);
      const isBack = subject.backPaper === true || (grade !== null && NON_EARNED_GRADES.has(grade));
      if (!isBack) earned += credits;
    }
  }
  return {
    earned: Math.round((earned + Number.EPSILON) * 100) / 100,
    attempted: Math.round((attempted + Number.EPSILON) * 100) / 100
  };
}

/**
 * Computes grade counts across all subjects (excluding unknown/null grades).
 */
export function gradeDistribution(years) {
  const counts = { O: 0, 'A+': 0, A: 0, 'B+': 0, B: 0, C: 0, P: 0, F: 0 };
  if (!Array.isArray(years)) return counts;
  for (const year of years) {
    if (!year || !Array.isArray(year.subjects)) continue;
    for (const subject of year.subjects) {
      const grade = normalizeGrade(subject?.grade);
      if (grade && grade in counts) counts[grade] += 1;
    }
  }
  return counts;
}

/**
 * Collects unique carry-over subject codes across all years.
 */
export function collectCarryOvers(years) {
  const seen = new Set();
  if (!Array.isArray(years)) return [];
  for (const year of years) {
    if (!year || typeof year !== 'object') continue;
    if (Array.isArray(year.carryOver)) {
      for (const code of year.carryOver) {
        const cleaned = toNullableString(code);
        if (cleaned) seen.add(cleaned);
      }
    }
    if (Array.isArray(year.subjects)) {
      for (const subject of year.subjects) {
        const grade = normalizeGrade(subject?.grade);
        if (subject?.backPaper === true || grade === 'F') {
          const code = toNullableString(subject?.code) || toNullableString(subject?.name);
          if (code) seen.add(code);
        }
      }
    }
  }
  return Array.from(seen);
}

/**
 * Computes the SGPA required in the next semester to reach targetCgpa.
 */
export function requiredSgpaForTarget(currentCgpa, totalCreditsSoFar, targetCgpa, nextSemCredits = 22) {
  const cgpa = toFiniteNumber(currentCgpa);
  const credits = toFiniteNumber(totalCreditsSoFar);
  const target = toFiniteNumber(targetCgpa);
  const nextCredits = toFiniteNumber(nextSemCredits);
  if (cgpa === null || credits === null || credits <= 0 || target === null || nextCredits === null || nextCredits <= 0) {
    return { targetCgpa: target ?? targetCgpa, requiredSgpa: null, status: 'insufficient-data' };
  }
  if (cgpa >= target) {
    return { targetCgpa: round2(target), requiredSgpa: 0, status: 'already-reached' };
  }
  const required = (target * (credits + nextCredits) - cgpa * credits) / nextCredits;
  const rounded = round2(required);
  if (rounded === null) {
    return { targetCgpa: round2(target), requiredSgpa: null, status: 'insufficient-data' };
  }
  if (rounded > 10) {
    return { targetCgpa: round2(target), requiredSgpa: rounded, status: 'impossible' };
  }
  if (rounded <= 0) {
    return { targetCgpa: round2(target), requiredSgpa: 0, status: 'already-reached' };
  }
  return { targetCgpa: round2(target), requiredSgpa: rounded, status: 'achievable' };
}

function normalizeSubject(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const code = toNullableString(raw.code ?? raw.subjectCode) || 'UNKNOWN';
  const name = toNullableString(raw.name ?? raw.subjectName) || code;
  const type = toNullableString(raw.type ?? raw.subjectType);
  const internal = toFiniteNumber(raw.internal ?? raw.internalMarks);
  const external = toFiniteNumber(raw.external ?? raw.externalMarks);
  const total = toFiniteNumber(raw.total ?? raw.totalMarks);
  const credits = toFiniteNumber(raw.credits);
  const grade = normalizeGrade(raw.grade);
  const rawGp = toFiniteNumber(raw.gradePoint);
  const gradePoint = rawGp !== null ? rawGp : gradePointFor(grade);
  const backPaper = Boolean(raw.backPaper === true || grade === 'F');

  return {
    code,
    name,
    type,
    internal,
    external,
    total,
    credits,
    grade,
    gradePoint,
    backPaper
  };
}

function normalizeYear(raw, index) {
  if (!raw || typeof raw !== 'object') return null;
  const subjects = Array.isArray(raw.subjects)
    ? raw.subjects.map(normalizeSubject).filter(Boolean)
    : [];

  const semesters = Array.isArray(raw.semesters)
    ? raw.semesters.map(toFiniteNumber).filter((s) => s !== null && Number.isInteger(s))
    : [];

  const yearNum = toFiniteNumber(raw.year);
  const explicitSgpa = toFiniteNumber(raw.sgpa);
  const computedSgpa = explicitSgpa !== null ? round2(explicitSgpa) : sgpaFromSubjects(subjects);
  const explicitCgpa = toFiniteNumber(raw.cgpa);

  const carryOverSet = new Set();
  if (Array.isArray(raw.carryOver)) {
    for (const item of raw.carryOver) {
      const cleaned = toNullableString(item);
      if (cleaned) carryOverSet.add(cleaned);
    }
  }
  for (const subject of subjects) {
    if (subject.backPaper && subject.code !== 'UNKNOWN') {
      carryOverSet.add(subject.code);
    }
  }

  return {
    year: yearNum !== null && Number.isInteger(yearNum) ? yearNum : index + 1,
    session: toNullableString(raw.session),
    semesters,
    result: toNullableString(raw.result ?? raw.resultStatus),
    marksObtained: toFiniteNumber(raw.marksObtained),
    marksTotal: toFiniteNumber(raw.marksTotal),
    sgpa: computedSgpa,
    cgpa: explicitCgpa !== null ? round2(explicitCgpa) : null,
    carryOver: Array.from(carryOverSet),
    audit: toNullableString(raw.audit),
    dateOfDeclaration: toNullableString(raw.dateOfDeclaration),
    subjects
  };
}

/**
 * Normalizes provider payload into the exact section 3.3 response contract.
 * Missing fields become null; percentage is never calculated or emitted.
 */
export function normalizeResultPayload(raw, rollNoFallback, options = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const rollNo = parseRollNo(raw.rollNo ?? raw.rollNumber ?? rollNoFallback);
  if (!rollNo) return null;

  const years = Array.isArray(raw.years)
    ? raw.years.map((item, index) => normalizeYear(item, index)).filter(Boolean)
    : [];

  const creditStats = creditsSummary(years);
  const carryOvers = collectCarryOvers(years);

  const rawOverall = raw.overall && typeof raw.overall === 'object' ? raw.overall : {};
  const explicitOverallCgpa = toFiniteNumber(rawOverall.cgpa ?? raw.cgpa);
  let inferredCgpa = explicitOverallCgpa !== null ? round2(explicitOverallCgpa) : null;
  if (inferredCgpa === null && years.length > 0) {
    const lastWithCgpa = [...years].reverse().find((y) => y.cgpa !== null);
    if (lastWithCgpa) {
      inferredCgpa = lastWithCgpa.cgpa;
    } else {
      const allSubjects = years.flatMap((y) => y.subjects);
      inferredCgpa = sgpaFromSubjects(allSubjects);
    }
  }

  const explicitCreditsEarned = toFiniteNumber(rawOverall.totalCreditsEarned);
  const totalCreditsEarned =
    explicitCreditsEarned !== null
      ? explicitCreditsEarned
      : creditStats.attempted > 0
        ? creditStats.earned
        : null;

  const explicitTotalCarryOvers = toFiniteNumber(rawOverall.totalCarryOvers);
  const totalCarryOvers =
    explicitTotalCarryOvers !== null
      ? explicitTotalCarryOvers
      : carryOvers.length;

  const rawInstitute = raw.institute && typeof raw.institute === 'object' ? raw.institute : {};
  const rawCourse = raw.course && typeof raw.course === 'object' ? raw.course : {};

  return {
    rollNo,
    enrollmentNo: toNullableString(raw.enrollmentNo),
    name: toNullableString(raw.name ?? raw.studentName),
    hindiName: toNullableString(raw.hindiName),
    fatherName: toNullableString(raw.fatherName),
    gender: toNullableString(raw.gender),
    dob: toNullableString(raw.dob),
    institute: {
      code: toNullableString(rawInstitute.code ?? raw.instituteCode),
      name: toNullableString(rawInstitute.name ?? raw.instituteName ?? raw.college)
    },
    course: {
      code: toNullableString(rawCourse.code ?? raw.courseCode),
      name: toNullableString(rawCourse.name ?? raw.courseName),
      branchCode: toNullableString(rawCourse.branchCode ?? raw.branchCode),
      branchName: toNullableString(rawCourse.branchName ?? raw.branchName)
    },
    years,
    overall: {
      cgpa: inferredCgpa,
      totalCreditsEarned,
      totalCarryOvers,
      division: toNullableString(rawOverall.division)
    },
    source: toNullableString(options.source) || 'no-dob-provider',
    fetchedAt: toNullableString(options.fetchedAt) || new Date().toISOString()
  };
}
