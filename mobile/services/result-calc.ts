export const ROLL_NO_LENGTH = 13;
export const ROLL_NO_REGEX = /^\d{13}$/;

export const GRADE_POINTS: Record<string, number> = {
  O: 10,
  'A+': 9,
  A: 8,
  'B+': 7,
  B: 6,
  C: 5,
  P: 4,
  F: 0
};

export const GRADE_ORDER = ['O', 'A+', 'A', 'B+', 'B', 'C', 'P', 'F'] as const;
export type GradeBucket = (typeof GRADE_ORDER)[number];
const NON_EARNED_GRADES = new Set(['F', 'AB', 'ABS', 'DET', 'UFM', 'I', 'W']);

export interface AktuResultSubject {
  code: string;
  name: string;
  type: string | null;
  internal: number | null;
  external: number | null;
  total: number | null;
  credits: number | null;
  grade: string | null;
  gradePoint: number | null;
  backPaper: boolean;
}

export interface AktuResultYear {
  year: number;
  session: string | null;
  semesters: number[];
  result: string | null;
  marksObtained: number | null;
  marksTotal: number | null;
  sgpa: number | null;
  cgpa: number | null;
  carryOver: string[];
  audit: string | null;
  dateOfDeclaration: string | null;
  subjects: AktuResultSubject[];
}

export interface AktuResultPayload {
  rollNo: string;
  enrollmentNo: string | null;
  name: string | null;
  hindiName: string | null;
  fatherName: string | null;
  gender: string | null;
  dob: string | null;
  institute: {
    code: string | null;
    name: string | null;
  };
  course: {
    code: string | null;
    name: string | null;
    branchCode: string | null;
    branchName: string | null;
  };
  years: AktuResultYear[];
  overall: {
    cgpa: number | null;
    totalCreditsEarned: number | null;
    totalCarryOvers: number | null;
    division: string | null;
  };
  source: string;
  fetchedAt: string;
}

export interface ResultHealthStatus {
  official: string;
  noDobProvider: 'up' | 'down' | 'not-configured';
  providerUrlConfigured: boolean;
}

export interface TargetCgpaEstimate {
  targetCgpa: number;
  requiredSgpa: number | null;
  status: 'achievable' | 'impossible' | 'already-reached' | 'insufficient-data';
}

export interface SgpaTrendPoint {
  label: string;
  year: number;
  sgpa: number;
}

export interface SgpaTrendSummary {
  points: SgpaTrendPoint[];
  best: SgpaTrendPoint | null;
  worst: SgpaTrendPoint | null;
}

/**
 * Strips any non-digit characters and caps input at 13 digits.
 */
export function sanitizeRollInput(value: string): string {
  return value.replace(/\D/g, '').slice(0, ROLL_NO_LENGTH);
}

/**
 * Validates that the input is strictly a 13-digit AKTU university roll number.
 */
export function validateRollNumber(raw: string): { valid: boolean; rollNo: string; error: string | null } {
  const rollNo = raw.trim();
  if (!ROLL_NO_REGEX.test(rollNo)) {
    return {
      valid: false,
      rollNo,
      error: 'Enter the 13-digit university roll number from your admit card, not your college roll number.'
    };
  }
  return { valid: true, rollNo, error: null };
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function normalizeGrade(grade: string | null | undefined): string | null {
  if (typeof grade !== 'string') return null;
  const cleaned = grade.trim().toUpperCase().replace(/\s+/g, '');
  return cleaned.length > 0 ? cleaned : null;
}

export function gradePointFor(grade: string | null | undefined): number | null {
  const key = normalizeGrade(grade);
  if (!key || !(key in GRADE_POINTS)) return null;
  return GRADE_POINTS[key];
}

/**
 * Computes SGPA from subjects using credit-weighted grade points.
 */
export function sgpaFromSubjects(
  subjects: ReadonlyArray<Pick<AktuResultSubject, 'credits' | 'grade' | 'gradePoint'>>
): number | null {
  if (!Array.isArray(subjects) || subjects.length === 0) return null;
  let weightedSum = 0;
  let totalCredits = 0;
  for (const subject of subjects) {
    const credits = subject.credits;
    const gp =
      typeof subject.gradePoint === 'number' && Number.isFinite(subject.gradePoint)
        ? subject.gradePoint
        : gradePointFor(subject.grade);
    if (typeof credits !== 'number' || !Number.isFinite(credits) || credits <= 0) continue;
    if (gp === null || gp < 0 || gp > 10) continue;
    weightedSum += credits * gp;
    totalCredits += credits;
  }
  if (totalCredits <= 0) return null;
  return round2(weightedSum / totalCredits);
}

/**
 * Computes YGPA (credit-weighted GPA across the year's subjects, or falls back to year SGPA).
 */
export function ygpaForYear(year: Pick<AktuResultYear, 'subjects' | 'sgpa'>): number | null {
  const computed = sgpaFromSubjects(year.subjects);
  if (computed !== null) return computed;
  return typeof year.sgpa === 'number' && Number.isFinite(year.sgpa) ? round2(year.sgpa) : null;
}

/**
 * Summarizes earned and attempted credits across all years.
 */
export function creditsSummary(years: ReadonlyArray<Pick<AktuResultYear, 'subjects'>>): {
  earned: number;
  attempted: number;
} {
  let earned = 0;
  let attempted = 0;
  for (const year of years) {
    for (const subject of year.subjects) {
      if (typeof subject.credits !== 'number' || !Number.isFinite(subject.credits) || subject.credits <= 0) {
        continue;
      }
      attempted += subject.credits;
      const grade = normalizeGrade(subject.grade);
      if (!subject.backPaper && (!grade || !NON_EARNED_GRADES.has(grade))) {
        earned += subject.credits;
      }
    }
  }
  return { earned: round2(earned), attempted: round2(attempted) };
}

/**
 * Counts occurrences of each AKTU grade across all subjects.
 */
export function gradeDistribution(
  years: ReadonlyArray<Pick<AktuResultYear, 'subjects'>>
): Record<GradeBucket, number> {
  const counts: Record<GradeBucket, number> = {
    O: 0,
    'A+': 0,
    A: 0,
    'B+': 0,
    B: 0,
    C: 0,
    P: 0,
    F: 0
  };
  for (const year of years) {
    for (const subject of year.subjects) {
      const grade = normalizeGrade(subject.grade);
      if (grade && grade in counts) {
        counts[grade as GradeBucket] += 1;
      }
    }
  }
  return counts;
}

/**
 * Collects unique carry-over subject codes across all years.
 */
export function collectCarryOvers(
  years: ReadonlyArray<Pick<AktuResultYear, 'carryOver' | 'subjects'>>
): string[] {
  const seen = new Set<string>();
  for (const year of years) {
    for (const code of year.carryOver) {
      const trimmed = code.trim();
      if (trimmed) seen.add(trimmed);
    }
    for (const subject of year.subjects) {
      const grade = normalizeGrade(subject.grade);
      if (subject.backPaper || grade === 'F') {
        const label = subject.code.trim() || subject.name.trim();
        if (label) seen.add(label);
      }
    }
  }
  return Array.from(seen);
}

/**
 * Estimates SGPA needed in the next semester to reach a target CGPA.
 */
export function requiredSgpaForTarget(
  currentCgpa: number | null,
  totalCreditsSoFar: number | null,
  targetCgpa: number,
  nextSemCredits = 22
): TargetCgpaEstimate {
  if (
    currentCgpa === null ||
    !Number.isFinite(currentCgpa) ||
    totalCreditsSoFar === null ||
    !Number.isFinite(totalCreditsSoFar) ||
    totalCreditsSoFar <= 0 ||
    !Number.isFinite(nextSemCredits) ||
    nextSemCredits <= 0
  ) {
    return { targetCgpa: round2(targetCgpa), requiredSgpa: null, status: 'insufficient-data' };
  }
  if (currentCgpa >= targetCgpa) {
    return { targetCgpa: round2(targetCgpa), requiredSgpa: 0, status: 'already-reached' };
  }
  const required = (targetCgpa * (totalCreditsSoFar + nextSemCredits) - currentCgpa * totalCreditsSoFar) / nextSemCredits;
  const rounded = round2(required);
  if (rounded > 10) {
    return { targetCgpa: round2(targetCgpa), requiredSgpa: rounded, status: 'impossible' };
  }
  if (rounded <= 0) {
    return { targetCgpa: round2(targetCgpa), requiredSgpa: 0, status: 'already-reached' };
  }
  return { targetCgpa: round2(targetCgpa), requiredSgpa: rounded, status: 'achievable' };
}

/**
 * Builds the year-by-year SGPA trend along with best and worst entries.
 */
export function sgpaTrend(years: ReadonlyArray<AktuResultYear>): SgpaTrendSummary {
  const points: SgpaTrendPoint[] = [];
  for (const year of years) {
    const gpa = ygpaForYear(year);
    if (gpa === null) continue;
    const semText = year.semesters.length > 0 ? `Sem ${year.semesters.join('–')}` : `Year ${year.year}`;
    points.push({ label: semText, year: year.year, sgpa: gpa });
  }
  if (points.length === 0) return { points: [], best: null, worst: null };
  let best = points[0];
  let worst = points[0];
  for (const point of points) {
    if (point.sgpa > best.sgpa) best = point;
    if (point.sgpa < worst.sgpa) worst = point;
  }
  return { points, best, worst };
}
