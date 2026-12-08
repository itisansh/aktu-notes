export const AKTU_GRADES = ['O', 'A+', 'A', 'B+', 'B', 'C', 'P', 'F'] as const;

export type AktuGrade = (typeof AKTU_GRADES)[number];

export const AKTU_GRADE_POINTS: Record<AktuGrade, number> = {
  O: 10,
  'A+': 9,
  A: 8,
  'B+': 7,
  B: 6,
  C: 5,
  P: 4,
  F: 0
};

export const MAX_SGPA_SUBJECTS = 15;
export const MAX_CGPA_SEMESTERS = 10;

interface SgpaSubjectInput {
  credits: number;
  grade: string;
}

interface SgpaCalculation {
  valid: true;
  sgpa: number;
  formattedSgpa: string;
  totalCredits: number;
  totalGradePoints: number;
  subjectCount: number;
}

interface CgpaSemesterInput {
  sgpa: number;
  credits: number;
}

interface CgpaCalculation {
  valid: true;
  cgpa: number;
  formattedCgpa: string;
  totalCredits: number;
  totalWeightedPoints: number;
  semesterCount: number;
}

interface CalculationValidationError {
  valid: false;
  error: string;
}

type SgpaResult = SgpaCalculation | CalculationValidationError;
type CgpaResult = CgpaCalculation | CalculationValidationError;

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function normalizeAktuGrade(grade: string | null | undefined): AktuGrade | null {
  if (typeof grade !== 'string') return null;
  const cleaned = grade.trim().toUpperCase().replace(/\s+/g, '');
  if (!cleaned || !Object.prototype.hasOwnProperty.call(AKTU_GRADE_POINTS, cleaned)) {
    return null;
  }
  return cleaned as AktuGrade;
}

export function getGradePoint(grade: string | null | undefined): number | null {
  const normalized = normalizeAktuGrade(grade);
  return normalized ? AKTU_GRADE_POINTS[normalized] : null;
}

/**
 * Computes AKTU 10-point SGPA from 1 to 15 subject rows.
 * Grade F (0) includes credits in the denominator and adds 0 grade points.
 */
export function calculateSgpa(rows: ReadonlyArray<SgpaSubjectInput>): SgpaResult {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { valid: false, error: 'Add at least 1 subject.' };
  }
  if (rows.length > MAX_SGPA_SUBJECTS) {
    return { valid: false, error: `Maximum ${MAX_SGPA_SUBJECTS} subjects allowed.` };
  }

  let totalCredits = 0;
  let totalGradePoints = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || typeof row.credits !== 'number' || !Number.isFinite(row.credits) || row.credits <= 0) {
      return { valid: false, error: `Subject ${i + 1}: enter credits greater than 0.` };
    }
    const gradePoint = getGradePoint(row.grade);
    if (gradePoint === null) {
      return { valid: false, error: `Subject ${i + 1}: select a valid AKTU grade (O to F).` };
    }
    totalCredits += row.credits;
    totalGradePoints += row.credits * gradePoint;
  }

  const sgpa = roundTo(totalGradePoints / totalCredits, 2);
  return {
    valid: true,
    sgpa,
    formattedSgpa: sgpa.toFixed(2),
    totalCredits: roundTo(totalCredits, 4),
    totalGradePoints: roundTo(totalGradePoints, 4),
    subjectCount: rows.length
  };
}

/**
 * Computes AKTU 10-point CGPA from 1 to 10 completed semester rows.
 */
export function calculateCgpa(rows: ReadonlyArray<CgpaSemesterInput>): CgpaResult {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { valid: false, error: 'Add at least 1 semester.' };
  }
  if (rows.length > MAX_CGPA_SEMESTERS) {
    return { valid: false, error: `Maximum ${MAX_CGPA_SEMESTERS} semesters allowed.` };
  }

  let totalCredits = 0;
  let totalWeightedPoints = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row || typeof row.sgpa !== 'number' || !Number.isFinite(row.sgpa) || row.sgpa < 0 || row.sgpa > 10) {
      return { valid: false, error: `Semester ${i + 1}: enter SGPA between 0 and 10.` };
    }
    if (typeof row.credits !== 'number' || !Number.isFinite(row.credits) || row.credits <= 0) {
      return { valid: false, error: `Semester ${i + 1}: enter credits greater than 0.` };
    }
    totalCredits += row.credits;
    totalWeightedPoints += row.sgpa * row.credits;
  }

  const cgpa = roundTo(totalWeightedPoints / totalCredits, 2);
  return {
    valid: true,
    cgpa,
    formattedCgpa: cgpa.toFixed(2),
    totalCredits: roundTo(totalCredits, 4),
    totalWeightedPoints: roundTo(totalWeightedPoints, 4),
    semesterCount: rows.length
  };
}
