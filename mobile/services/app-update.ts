const SEMVER_RE = /^\d+\.\d+\.\d+$/;

export type AppUpdateInfo = {
  status: 'optional' | 'required';
  latestVersion: string;
  apkUrl: string;
  releaseNotes: string | null;
};

export type AppUpdateState =
  | { status: 'up-to-date' }
  | {
      status: 'optional';
      latestVersion: string;
      apkUrl: string;
      releaseNotes: string | null;
    }
  | {
      status: 'required';
      latestVersion: string;
      apkUrl: string;
      releaseNotes: string | null;
    };

function parseSemver(version: string): [number, number, number] | null {
  const trimmed = version.trim();
  if (!SEMVER_RE.test(trimmed)) return null;
  const parts = trimmed.split('.').map(Number);
  if (parts.some((n) => !Number.isSafeInteger(n) || n < 0)) return null;
  return [parts[0], parts[1], parts[2]];
}

/**
 * Compares two MAJOR.MINOR.PATCH strings numerically.
 * Returns 1 if a > b, -1 if a < b, 0 if equal or invalid.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

export function validApkDownloadUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function fetchAppUpdate(
  apiURL: string,
  currentVersion: string,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
  timeoutMs = 8000
): Promise<AppUpdateState> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('App update check timed out.'));
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      timeout,
      (async (): Promise<AppUpdateState> => {
        const base = apiURL.replace(/\/+$/, '');
        const response = await fetcher(`${base}/api/app-version`, { signal: controller.signal });
        if (!response.ok) return { status: 'up-to-date' };
        const data = await response.json();
        const latestVersion = typeof data?.latestVersion === 'string' && parseSemver(data.latestVersion) ? data.latestVersion.trim() : null;
        const apkUrl = validApkDownloadUrl(data?.apkUrl);
        if (!latestVersion || !apkUrl) return { status: 'up-to-date' };

        const minSupported =
          typeof data?.minSupportedVersion === 'string' && parseSemver(data.minSupportedVersion)
            ? data.minSupportedVersion.trim()
            : null;
        const releaseNotes =
          typeof data?.releaseNotes === 'string' && data.releaseNotes.trim()
            ? data.releaseNotes.trim().slice(0, 240)
            : null;

        const required = Boolean(minSupported && compareSemver(currentVersion, minSupported) < 0);
        const optional = compareSemver(currentVersion, latestVersion) < 0;
        if (!required && !optional) return { status: 'up-to-date' };

        return {
          status: required ? 'required' : 'optional',
          latestVersion,
          apkUrl,
          releaseNotes
        };
      })()
    ]);
  } finally {
    clearTimeout(timer!);
    signal?.removeEventListener('abort', abort);
  }
}
