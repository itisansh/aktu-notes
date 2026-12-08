import { ROLL_NO_REGEX } from './result-calc.ts';
import type { AktuResultPayload, AktuResultYear, ResultHealthStatus } from './result-calc.ts';

export const OFFICIAL_ONEVIEW_URL = 'https://oneview.aktu.ac.in/WebPages/AKTU/OneView.aspx';
export const OFFICIAL_ERP_URL = 'https://erp.aktu.ac.in/WebPages/OneView/OneView.aspx';

export type NoDobAvailabilityMode = 'coming-soon' | 'live' | 'down';

/**
 * Classifies whether the roll-number-only lookup should show Coming soon, live lookup, or down notice.
 */
export function getNoDobMode(health: ResultHealthStatus | null): NoDobAvailabilityMode {
  if (!health || !health.providerUrlConfigured || health.noDobProvider === 'not-configured') {
    return 'coming-soon';
  }
  return health.noDobProvider === 'up' ? 'live' : 'down';
}

export class ResultApiError extends Error {
  status: number;
  code: string;
  retryAfterSeconds?: number;

  constructor(status: number, code: string, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ResultApiError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface RawResultErrorBody {
  error?: unknown;
  message?: unknown;
  retryAfterSeconds?: unknown;
}

/**
 * Normalizes a non-2xx /api/result/* response body into a typed ResultApiError.
 */
export function parseResultApiError(status: number, body: RawResultErrorBody | null, fallbackMessage: string): ResultApiError {
  const code = typeof body?.error === 'string' && body.error.trim() ? body.error.trim() : 'REQUEST_FAILED';
  const rawMessage = typeof body?.message === 'string' && body.message.trim() ? body.message.trim() : fallbackMessage;
  const retry =
    typeof body?.retryAfterSeconds === 'number' && Number.isFinite(body.retryAfterSeconds) && body.retryAfterSeconds > 0
      ? Math.ceil(body.retryAfterSeconds)
      : undefined;

  if (status === 429 && retry !== undefined && !rawMessage.toLowerCase().includes(`${retry}s`)) {
    return new ResultApiError(status, code, `${rawMessage} (wait ${retry}s)`, retry);
  }
  return new ResultApiError(status, code, rawMessage, retry);
}

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function asNullableNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Validates /api/result/health payloads so unexpected proxy/HTML responses never poison UI state.
 */
export function sanitizeResultHealth(raw: unknown): ResultHealthStatus | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.providerUrlConfigured !== 'boolean') return null;
  const noDobProvider =
    obj.noDobProvider === 'up' || obj.noDobProvider === 'down' || obj.noDobProvider === 'not-configured'
      ? obj.noDobProvider
      : null;
  if (!noDobProvider) return null;
  return {
    official: typeof obj.official === 'string' && obj.official.trim() ? obj.official.trim() : 'unknown',
    noDobProvider,
    providerUrlConfigured: obj.providerUrlConfigured
  };
}

/**
 * Normalizes /api/result/no-dob JSON defensively so missing nested sections
 * (years, institute, course, overall) can never crash result cards.
 */
export function sanitizeResultPayload(raw: unknown): AktuResultPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rollNo = asNullableString(obj.rollNo);
  if (!rollNo || !ROLL_NO_REGEX.test(rollNo)) return null;

  const rawInstitute = obj.institute && typeof obj.institute === 'object' ? (obj.institute as Record<string, unknown>) : {};
  const rawCourse = obj.course && typeof obj.course === 'object' ? (obj.course as Record<string, unknown>) : {};
  const rawOverall = obj.overall && typeof obj.overall === 'object' ? (obj.overall as Record<string, unknown>) : {};
  const rawYears = Array.isArray(obj.years) ? obj.years : [];

  const years: AktuResultYear[] = rawYears
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((yearObj, idx) => ({
      year: typeof yearObj.year === 'number' && Number.isFinite(yearObj.year) ? yearObj.year : idx + 1,
      session: asNullableString(yearObj.session),
      semesters: Array.isArray(yearObj.semesters)
        ? yearObj.semesters.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
        : [],
      result: asNullableString(yearObj.result),
      marksObtained: asNullableNumber(yearObj.marksObtained),
      marksTotal: asNullableNumber(yearObj.marksTotal),
      sgpa: asNullableNumber(yearObj.sgpa),
      cgpa: asNullableNumber(yearObj.cgpa),
      carryOver: Array.isArray(yearObj.carryOver)
        ? yearObj.carryOver.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
        : [],
      audit: asNullableString(yearObj.audit),
      dateOfDeclaration: asNullableString(yearObj.dateOfDeclaration),
      subjects: Array.isArray(yearObj.subjects)
        ? yearObj.subjects
            .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
            .map((subj) => ({
              code: asNullableString(subj.code) || '—',
              name: asNullableString(subj.name) || 'Subject',
              type: asNullableString(subj.type),
              internal: asNullableNumber(subj.internal),
              external: asNullableNumber(subj.external),
              total: asNullableNumber(subj.total),
              credits: asNullableNumber(subj.credits),
              grade: asNullableString(subj.grade),
              gradePoint: asNullableNumber(subj.gradePoint),
              backPaper: Boolean(subj.backPaper)
            }))
        : []
    }));

  return {
    rollNo,
    enrollmentNo: asNullableString(obj.enrollmentNo),
    name: asNullableString(obj.name),
    hindiName: asNullableString(obj.hindiName),
    fatherName: asNullableString(obj.fatherName),
    gender: asNullableString(obj.gender),
    dob: asNullableString(obj.dob),
    institute: {
      code: asNullableString(rawInstitute.code),
      name: asNullableString(rawInstitute.name)
    },
    course: {
      code: asNullableString(rawCourse.code),
      name: asNullableString(rawCourse.name),
      branchCode: asNullableString(rawCourse.branchCode),
      branchName: asNullableString(rawCourse.branchName)
    },
    years,
    overall: {
      cgpa: asNullableNumber(rawOverall.cgpa),
      totalCreditsEarned: asNullableNumber(rawOverall.totalCreditsEarned),
      totalCarryOvers: asNullableNumber(rawOverall.totalCarryOvers),
      division: asNullableString(rawOverall.division)
    },
    source: asNullableString(obj.source) || 'result-service',
    fetchedAt: asNullableString(obj.fetchedAt) || ''
  };
}
