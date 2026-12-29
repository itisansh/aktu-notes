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
  const releaseNotes = cleanString(env.APP_RELEASE_NOTES, 500);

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

  // Migrate only the previous public release pair. Custom URLs and disabled updates stay untouched.
  if (latestVersion === '1.0.1' && apkUrl === 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.1/aktu-notes-v1.0.1.apk') {
    return {
      latestVersion: '1.0.3',
      minSupportedVersion,
      apkUrl: 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.3/aktu-notes-v1.0.3.apk',
      releaseNotes: 'CSE notes and previous-year question papers for all four years, updated navigation and reader controls.'
    };
  }

  return {
    latestVersion,
    minSupportedVersion,
    apkUrl,
    releaseNotes
  };
}

/**
 * Returns public remote configuration flags and cache limits for mobile clients.
 */
export function appConfigInfo(env = process.env) {
  const update = appUpdateInfo(env);
  const usePresignedUrls = String(env.APP_USE_PRESIGNED_URLS || '').trim().toLowerCase() === 'true';
  return {
    minSupportedVersion: update.minSupportedVersion || '1.0.3',
    latestVersion: update.latestVersion || '1.0.3',
    updateBanner: {
      enabled: Boolean(update.latestVersion && update.apkUrl),
      message: update.releaseNotes || '',
      url: update.apkUrl || ''
    },
    cache: {
      maxFiles: 25,
      maxBytes: 250 * 1024 * 1024
    },
    features: {
      noDobResultEnabled: Boolean(String(env.RESULT_NODOB_PROVIDER_URL || '').trim()),
      guestPyqPreviewPrefetch: 1,
      usePresignedUrls
    }
  };
}
