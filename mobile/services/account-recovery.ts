import { fetchWithTimeout } from './fetch-with-timeout.ts';

export async function loadAuthProviders(
  url: string,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
  timeoutMs = 10000
): Promise<{ email: boolean; google: boolean }> {
  const response = await fetchWithTimeout(
    `${url}/api/auth-config`,
    {},
    timeoutMs,
    { signal, fetcher, timeoutMessage: 'Authentication configuration timed out.' }
  );
  if (!response.ok) throw new Error('Authentication configuration unavailable.');
  const value = await response.json();
  if (typeof value?.email !== 'boolean' || typeof value?.google !== 'boolean') {
    throw new Error('Invalid authentication configuration.');
  }
  return { email: value.email, google: value.google };
}

export async function signOutAccount(cleanup: () => Promise<unknown>, signOut: () => Promise<{ error?: unknown }>) {
  // Session termination is attempted even when private file cleanup fails.
  const [local, remote] = await Promise.allSettled([Promise.resolve().then(cleanup), Promise.resolve().then(signOut)]);
  return { cleanupFailed: local.status === 'rejected', revocationFailed: remote.status === 'rejected' || !!remote.value?.error };
}
