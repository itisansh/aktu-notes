import { fetchWithTimeout, readJsonSafe } from './fetch-with-timeout.ts';

const SEMVER_RE = /^\d+\.\d+\.\d+$/;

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

export type UpdateInstallState =
  | { phase: 'idle' }
  | { phase: 'downloading'; fraction: number; receivedBytes: number; totalBytes: number }
  | { phase: 'ready'; path: string; version: string; needsPermission: boolean }
  | { phase: 'error'; message: string };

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

export function formatUpdateDownloadSize(receivedBytes: number, totalBytes: number): string {
  if (totalBytes <= 0) return '';
  const recMb = (receivedBytes / (1024 * 1024)).toFixed(1);
  const totMb = (totalBytes / (1024 * 1024)).toFixed(1);
  return `${recMb} / ${totMb} MB`;
}

/**
 * Returns true when an HTTPS URL points directly to an Android APK binary rather than a web page.
 */
export function isDirectApkUrl(value: unknown): boolean {
  const safe = validApkDownloadUrl(value);
  if (!safe) return false;
  try {
    return new URL(safe).pathname.toLowerCase().endsWith('.apk');
  } catch {
    return false;
  }
}

export async function fetchAppUpdate(
  apiURL: string,
  currentVersion: string,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
  timeoutMs = 8000
): Promise<AppUpdateState> {
  const base = apiURL.replace(/\/+$/, '');
  const response = await fetchWithTimeout(
    `${base}/api/app-version`,
    {},
    timeoutMs,
    { signal, fetcher, timeoutMessage: 'App update check timed out.' }
  );
  if (!response.ok) return { status: 'up-to-date' };
  const data = await readJsonSafe<Record<string, unknown>>(response);
  if (!data) return { status: 'up-to-date' };
  const latestVersion = typeof data?.latestVersion === 'string' && parseSemver(data.latestVersion) ? data.latestVersion.trim() : null;
  const apkUrl = validApkDownloadUrl(data?.apkUrl);
  if (!latestVersion || !apkUrl) return { status: 'up-to-date' };

  const minSupported =
    typeof data?.minSupportedVersion === 'string' && parseSemver(data.minSupportedVersion)
      ? data.minSupportedVersion.trim()
      : null;
  const releaseNotes =
    typeof data?.releaseNotes === 'string' && data.releaseNotes.trim()
      ? data.releaseNotes.trim().slice(0, 500)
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
}
