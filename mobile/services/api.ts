import { apiURL, authClient } from '../auth-client';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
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
