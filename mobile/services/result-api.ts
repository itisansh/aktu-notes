import { apiEndpoint } from './api';
import {
  OFFICIAL_ERP_URL,
  OFFICIAL_ONEVIEW_URL,
  parseResultApiError,
  ResultApiError
} from './result-api-helpers';
import type { RawResultErrorBody } from './result-api-helpers';
import type { AktuResultPayload, ResultHealthStatus } from './result-calc';

export { OFFICIAL_ERP_URL, OFFICIAL_ONEVIEW_URL, ResultApiError };

const HEALTH_TIMEOUT_MS = 10000;
const LOOKUP_TIMEOUT_MS = 20000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (externalSignal?.aborted) abort();
  externalSignal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      redirect: 'error'
    });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', abort);
  }
}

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
    { method: 'GET' },
    HEALTH_TIMEOUT_MS,
    signal
  );
  if (!response.ok) {
    throw parseResultApiError(response.status, await readErrorBody(response), 'Could not check result service status.');
  }
  return (await response.json()) as ResultHealthStatus;
}

/**
 * Looks up normalized AKTU result JSON via backend No-DOB endpoint.
 */
export async function fetchResultNoDob(rollNo: string, signal?: AbortSignal): Promise<AktuResultPayload> {
  const response = await fetchWithTimeout(
    apiEndpoint('/api/result/no-dob'),
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ rollNo: rollNo.trim() })
    },
    LOOKUP_TIMEOUT_MS,
    signal
  );

  if (!response.ok) {
    throw parseResultApiError(
      response.status,
      await readErrorBody(response),
      'No-DOB provider is unavailable right now. Try official View Result.'
    );
  }

  return (await response.json()) as AktuResultPayload;
}

/**
 * Builds the backend result PDF endpoint URL for a validated 13-digit roll number.
 */
export function resultPdfEndpoint(rollNo: string): string {
  return apiEndpoint(`/api/result/no-dob/pdf?rollNo=${encodeURIComponent(rollNo.trim())}`);
}
