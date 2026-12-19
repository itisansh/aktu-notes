const fs = require('node:fs');
const path = require('node:path');

const PATCHED_TARGETS = {
  8: [8, 14, 9],
  9: [9, 9, 4]
};

const DIST_URL_RE = /^(\s*distributionUrl\s*=.*gradle-)(\d+)\.(\d+)(?:\.(\d+))?(-(bin|all)\.zip\s*)$/m;
const SHA256_LINE_RE = /^\s*distributionSha256Sum\s*=.*(?:\r?\n)?/gm;

function isOlderVersion(current, target) {
  for (let i = 0; i < 3; i += 1) {
    if (current[i] < target[i]) return true;
    if (current[i] > target[i]) return false;
  }
  return false;
}

/**
 * Rewrites gradle-wrapper.properties distributionUrl to the patched Gradle release
 * on the same major line (8.14.9 or 9.9.4) and strips stale distributionSha256Sum lines.
 */
function patchGradleWrapperProperties(contents) {
  const match = DIST_URL_RE.exec(contents);
  if (!match) {
    return { contents, changed: false };
  }
  const major = Number(match[2]);
  const minor = Number(match[3]);
  const patch = match[4] !== undefined ? Number(match[4]) : 0;
  const target = PATCHED_TARGETS[major];
  if (!target || !isOlderVersion([major, minor, patch], target)) {
    return { contents, changed: false };
  }

  const targetVersion = target.join('.');
  let updated = contents.replace(DIST_URL_RE, `$1${targetVersion}$5`);
  updated = updated.replace(SHA256_LINE_RE, '');
  return { contents: updated, changed: updated !== contents };
}

/**
 * Expo config plugin that pins Android's Gradle wrapper to a GHSA-586q-8676-p43g patched release.
 */
function withPatchedGradle(config) {
  const { withDangerousMod } = require('expo/config-plugins');
  return withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const wrapperPath = path.join(
        modConfig.modRequest.platformProjectRoot,
        'gradle',
        'wrapper',
        'gradle-wrapper.properties'
      );
      if (fs.existsSync(wrapperPath)) {
        const current = fs.readFileSync(wrapperPath, 'utf8');
        const result = patchGradleWrapperProperties(current);
        if (result.changed) {
          fs.writeFileSync(wrapperPath, result.contents, 'utf8');
        }
      }
      return modConfig;
    }
  ]);
}

withPatchedGradle.patchGradleWrapperProperties = patchGradleWrapperProperties;
module.exports = withPatchedGradle;
