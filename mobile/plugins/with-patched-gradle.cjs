const fs = require('node:fs');
const path = require('node:path');

// GHSA-586q-8676-p43g is fixed in both 8.14.9 and 9.9.4+.
// React Native 0.83 / Expo SDK 55 ship AGP 8.12.0 + Kotlin 2.1.20, which cannot read
// Gradle 9.9.4's Kotlin 2.4.21 stdlib metadata (max readable: 2.2.0).
// Pin unpatched 8.x and 9.x (< 9.9.4) to 8.14.9 so builds stay patched and compatible.
const PATCHED_FALLBACK_VERSION = '8.14.9';
const PATCHED_MIN_VERSIONS = {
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
 * Rewrites gradle-wrapper.properties distributionUrl to the GHSA-586q-8676-p43g patched
 * Gradle 8.14.9 release when the current wrapper is an unpatched 8.x (< 8.14.9) or
 * 9.x (< 9.9.4) release, and strips stale distributionSha256Sum lines.
 */
function patchGradleWrapperProperties(contents) {
  const match = DIST_URL_RE.exec(contents);
  if (!match) {
    return { contents, changed: false };
  }
  const major = Number(match[2]);
  const minor = Number(match[3]);
  const patch = match[4] !== undefined ? Number(match[4]) : 0;
  const minPatched = PATCHED_MIN_VERSIONS[major];
  if (!minPatched || !isOlderVersion([major, minor, patch], minPatched)) {
    return { contents, changed: false };
  }

  let updated = contents.replace(DIST_URL_RE, `$1${PATCHED_FALLBACK_VERSION}$5`);
  updated = updated.replace(SHA256_LINE_RE, '');
  return { contents: updated, changed: updated !== contents };
}

const JETBRAINS_ANNOTATIONS_FIX_MARKER = '// aktu-notes: force compatible org.jetbrains:annotations across consistent resolution';
const JETBRAINS_ANNOTATIONS_FIX_BLOCK = [
  '',
  JETBRAINS_ANNOTATIONS_FIX_MARKER,
  'subprojects {',
  '  configurations.configureEach {',
  '    resolutionStrategy.force "org.jetbrains:annotations:23.0.0"',
  '  }',
  '}',
  ''
].join('\n');

/**
 * Ensures Gradle subprojects resolve org.jetbrains:annotations consistently to 23.0.0
 * (fixes Expo SDK 55 releaseCompileClasspath conflict with {strictly 13.0} on Gradle 8.14.9).
 */
function patchRootBuildGradle(contents) {
  if (contents.includes(JETBRAINS_ANNOTATIONS_FIX_MARKER) || contents.includes('org.jetbrains:annotations:23.0.0')) {
    return { contents, changed: false };
  }
  const trimmed = contents.endsWith('\n') ? contents : `${contents}\n`;
  return { contents: `${trimmed}${JETBRAINS_ANNOTATIONS_FIX_BLOCK}`, changed: true };
}

/**
 * Expo config plugin that pins Android's Gradle wrapper to a GHSA-586q-8676-p43g patched
 * release compatible with Expo SDK 55 / Kotlin 2.1.20, and aligns org.jetbrains:annotations.
 */
function withPatchedGradle(config) {
  const { withDangerousMod, withProjectBuildGradle } = require('expo/config-plugins');
  const next = withProjectBuildGradle(config, (modConfig) => {
    if (modConfig.modResults && modConfig.modResults.language === 'groovy') {
      const result = patchRootBuildGradle(modConfig.modResults.contents);
      if (result.changed) {
        modConfig.modResults.contents = result.contents;
      }
    }
    return modConfig;
  });
  return withDangerousMod(next, [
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
withPatchedGradle.patchRootBuildGradle = patchRootBuildGradle;
module.exports = withPatchedGradle;
