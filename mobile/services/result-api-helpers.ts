import type { ResultHealthStatus } from './result-calc';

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
