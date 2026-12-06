import type { AktuResultPayload, AktuResultSubject, AktuResultYear, TargetCgpaEstimate } from './result-calc.ts';

export const RESULT_DISCLAIMER =
  'Provisional result. Verify on official OneView at oneview.aktu.ac.in. AKTU Notes is not affiliated with AKTU.';

export type ResultStatusTone = 'pass' | 'warning' | 'danger' | 'neutral';

/**
 * Derives the student's current academic year from the highest year number present.
 */
export function deriveCurrentYear(years: ReadonlyArray<Pick<AktuResultYear, 'year'>>): number | null {
  if (!Array.isArray(years) || years.length === 0) return null;
  let highest: number | null = null;
  for (const item of years) {
    if (typeof item?.year === 'number' && Number.isInteger(item.year) && item.year > 0) {
      if (highest === null || item.year > highest) {
        highest = item.year;
      }
    }
  }
  return highest;
}

/**
 * Formats institute code and name without inventing missing parts.
 */
export function formatInstituteLabel(institute: AktuResultPayload['institute']): string | null {
  const code = institute?.code?.trim() || '';
  const name = institute?.name?.trim() || '';
  if (code && name) return `(${code}) ${name}`;
  return name || code || null;
}

/**
 * Formats course and branch into a concise display line.
 */
export function formatCourseBranchLabel(course: AktuResultPayload['course']): string | null {
  const courseText = course?.name?.trim() || course?.code?.trim() || '';
  const branchText = course?.branchName?.trim() || course?.branchCode?.trim() || '';
  if (courseText && branchText) return `${courseText} · ${branchText}`;
  return courseText || branchText || null;
}

/**
 * Maps an AKTU year result string (e.g. PASS, PCP, PWG, CP, FAIL) to a UI tone.
 */
export function resultStatusTone(result: string | null | undefined): ResultStatusTone {
  const normalized = typeof result === 'string' ? result.trim().toUpperCase() : '';
  if (!normalized) return 'neutral';
  if (normalized === 'PASS' || normalized.startsWith('PASS ')) return 'pass';
  if (normalized === 'PCP' || normalized === 'PWG' || normalized.includes('GRACE')) return 'warning';
  if (normalized === 'FAIL' || normalized === 'CP' || normalized.includes('FAIL')) return 'danger';
  return 'neutral';
}

/**
 * Returns true if any subject lacks raw internal/external/total marks.
 */
export function hasNullSubjectMarks(
  subjects: ReadonlyArray<Pick<AktuResultSubject, 'internal' | 'external' | 'total'>>
): boolean {
  return subjects.some(
    (subject) => subject.internal === null || subject.external === null || subject.total === null
  );
}

/**
 * Formats a TargetCgpaEstimate into user-facing planner guidance.
 */
export function formatTargetCgpaMessage(estimate: TargetCgpaEstimate): string {
  const target = estimate.targetCgpa.toFixed(1);
  if (estimate.status === 'already-reached') {
    return `Already reached (${target})`;
  }
  if (estimate.status === 'impossible') {
    return 'Not possible in one semester';
  }
  if (estimate.status === 'achievable' && estimate.requiredSgpa !== null) {
    return `You need ${estimate.requiredSgpa.toFixed(2)} SGPA next sem to reach ${target} overall`;
  }
  return 'Need CGPA and credits to estimate';
}
