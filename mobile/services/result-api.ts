import { apiEndpoint } from './api';
import { fetchWithTimeout } from './fetch-with-timeout';
import {
  getNoDobMode,
  OFFICIAL_ERP_URL,
  OFFICIAL_ONEVIEW_URL,
  parseResultApiError,
  ResultApiError,
  sanitizeResultHealth,
  sanitizeResultPayload
} from './result-api-helpers';
import type { NoDobAvailabilityMode, RawResultErrorBody } from './result-api-helpers';
import type { AktuResultPayload, ResultHealthStatus } from './result-calc';

export { getNoDobMode, OFFICIAL_ERP_URL, OFFICIAL_ONEVIEW_URL, ResultApiError };
export type { NoDobAvailabilityMode };

const HEALTH_TIMEOUT_MS = 10000;
const LOOKUP_TIMEOUT_MS = 20000;

async function readErrorBody(response: Response): Promise<RawResultErrorBody | null> {
  try {
    return (await response.json()) as RawResultErrorBody;
  } catch {
    return null;
  }
}

/**
 * Checks whether the backend No-DOB provider is configured and reachable.
 */
export async function fetchResultHealth(signal?: AbortSignal): Promise<ResultHealthStatus> {
  const response = await fetchWithTimeout(
    apiEndpoint('/api/result/health'),
    { method: 'GET', redirect: 'error' },
    HEALTH_TIMEOUT_MS,
    { signal }
  );
  if (!response.ok) {
    throw parseResultApiError(response.status, await readErrorBody(response), 'Could not check result service status.');
  }
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new ResultApiError(502, 'INVALID_HEALTH_RESPONSE', 'Result service status is unavailable right now.');
  }
  const health = sanitizeResultHealth(raw);
  if (!health) {
    throw new ResultApiError(502, 'INVALID_HEALTH_RESPONSE', 'Result service status is unavailable right now.');
  }
  return health;
}

/**
 * Looks up normalized AKTU result JSON via backend No-DOB endpoint.
 */
export async function fetchResultNoDob(rollNo: string, signal?: AbortSignal): Promise<AktuResultPayload> {
  const response = await fetchWithTimeout(
    apiEndpoint('/api/result/no-dob'),
    {
      method: 'POST',
      redirect: 'error',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ rollNo: rollNo.trim() })
    },
    LOOKUP_TIMEOUT_MS,
    { signal }
  );

  if (!response.ok) {
    throw parseResultApiError(
      response.status,
      await readErrorBody(response),
      'Instant result summary is unavailable right now. Open AKTU Result Portal.'
    );
  }

  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new ResultApiError(
      502,
      'INVALID_RESULT_RESPONSE',
      'Instant result summary is unavailable right now. Open AKTU Result Portal.'
    );
  }
  const normalized = sanitizeResultPayload(raw);
  if (!normalized) {
    throw new ResultApiError(
      502,
      'INVALID_RESULT_RESPONSE',
      'Instant result summary is unavailable right now. Open AKTU Result Portal.'
    );
  }
  return normalized;
}

/**
 * Builds the backend result PDF endpoint URL for a validated 13-digit roll number.
 */
export function resultPdfEndpoint(rollNo: string): string {
  return apiEndpoint(`/api/result/no-dob/pdf?rollNo=${encodeURIComponent(rollNo.trim())}`);
}
