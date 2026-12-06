export async function loadAuthProviders(url: string, signal?: AbortSignal, fetcher: typeof fetch = fetch, timeoutMs = 10000): Promise<{ email: boolean; google: boolean }> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { controller.abort(); reject(new Error('Authentication configuration timed out.')); }, timeoutMs);
  });
  try {
    return await Promise.race([timeout, (async () => {
      const response = await fetcher(`${url}/api/auth-config`, { signal: controller.signal });
      if (!response.ok) throw new Error('Authentication configuration unavailable.');
      const value = await response.json();
      if (typeof value?.email !== 'boolean' || typeof value?.google !== 'boolean') throw new Error('Invalid authentication configuration.');
      return { email: value.email, google: value.google };
    })()]);
  } finally { clearTimeout(timer!); signal?.removeEventListener('abort', abort); }
}

export async function signOutAccount(cleanup: () => Promise<unknown>, signOut: () => Promise<{ error?: unknown }>) {
  // Session termination is attempted even when private file cleanup fails.
  const [local, remote] = await Promise.allSettled([Promise.resolve().then(cleanup), Promise.resolve().then(signOut)]);
  return { cleanupFailed: local.status === 'rejected', revocationFailed: remote.status === 'rejected' || !!remote.value?.error };
}
