const SEMVER_RE = /^\d+\.\d+\.\d+$/;

function cleanString(value, maxLength) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

function validHttpsUrl(value) {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Resolves and validates public app-update metadata from environment variables.
 * Never throws on unconfigured deployments; invalid values safely disable update prompts.
 */
export function appUpdateInfo(env = process.env) {
  const latest = cleanString(env.APP_LATEST_VERSION, 32);
  const minimum = cleanString(env.APP_MIN_VERSION, 32);
  const apkUrl = validHttpsUrl(cleanString(env.APP_APK_URL, 512));
  const releaseNotes = cleanString(env.APP_RELEASE_NOTES, 240);

  const latestVersion = latest && SEMVER_RE.test(latest) ? latest : null;
  const minSupportedVersion = minimum && SEMVER_RE.test(minimum) ? minimum : null;

  if (!latestVersion || !apkUrl) {
    return {
      latestVersion: null,
      minSupportedVersion: null,
      apkUrl: null,
      releaseNotes: null
    };
  }

  return {
    latestVersion,
    minSupportedVersion,
    apkUrl,
    releaseNotes
  };
}
