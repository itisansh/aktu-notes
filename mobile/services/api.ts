import { apiURL, authClient } from '../auth-client';
import type { AktuResult, ResultsStatus } from './types';

export class ApiError extends Error {
  status: number;
  underConstruction?: boolean;
  constructor(status: number, message: string, underConstruction = false) {
    super(message);
    this.status = status;
    this.underConstruction = underConstruction;
  }
}
export function apiEndpoint(path: string): string {
  return `${apiURL!.replace(/\/+$/, '')}${path}`;
}
export async function sessionHeaders(): Promise<Record<string, string>> {
  const cookie = await authClient.getCookie();
  return cookie ? { Cookie: cookie } : {};
}
export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, 20000);
  try {
    const response = await fetch(apiEndpoint(path), { headers: await sessionHeaders(), signal: controller.signal, redirect: 'error' });
    if (!response.ok) throw new ApiError(response.status, response.status === 401 ? 'Please sign in again.' : 'Could not load materials. Please try again.');
    return await response.json() as T;
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}

export async function fetchResultsStatus(signal?: AbortSignal): Promise<ResultsStatus> {
  return apiGet<ResultsStatus>('/api/results/status', signal);
}

export async function fetchAktuResult(rollNumber: string, signal?: AbortSignal): Promise<AktuResult> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, 20000);
  try {
    const response = await fetch(apiEndpoint(`/api/results?rollNumber=${encodeURIComponent(rollNumber.trim())}`), {
      headers: await sessionHeaders(),
      signal: controller.signal,
      redirect: 'error'
    });
    if (!response.ok) {
      let body: { error?: string; underConstruction?: boolean } | null = null;
      try { body = await response.json() as { error?: string; underConstruction?: boolean }; } catch {}
      throw new ApiError(
        response.status,
        body?.error || 'Could not load AKTU results. Please try again.',
        Boolean(body?.underConstruction)
      );
    }
    return await response.json() as AktuResult;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
