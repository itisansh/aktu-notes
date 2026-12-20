import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createApp } from '../src/app.js';
import { appUpdateInfo } from '../src/services/app-update.service.js';
import { compareSemver, fetchAppUpdate, validApkDownloadUrl } from '../mobile/services/app-update.ts';
import { testConnection } from './helpers/models.js';

test('appUpdateInfo validates HTTPS URLs and semver strings safely', () => {
  assert.deepEqual(appUpdateInfo({}), {
    latestVersion: null,
    minSupportedVersion: null,
    apkUrl: null,
    releaseNotes: null
  });

  assert.deepEqual(
    appUpdateInfo({
      APP_LATEST_VERSION: '1.0.2',
      APP_APK_URL: 'http://insecure.example.com/app.apk'
    }),
    {
      latestVersion: null,
      minSupportedVersion: null,
      apkUrl: null,
      releaseNotes: null
    }
  );

  assert.deepEqual(
    appUpdateInfo({
      APP_LATEST_VERSION: '1.0.2',
      APP_MIN_VERSION: '1.0.0',
      APP_APK_URL: 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.2/AKTU-Notes-Free-v1.0.2.apk',
      APP_RELEASE_NOTES: '  Smaller APK and faster Browse tab.  '
    }),
    {
      latestVersion: '1.0.2',
      minSupportedVersion: '1.0.0',
      apkUrl: 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.2/AKTU-Notes-Free-v1.0.2.apk',
      releaseNotes: 'Smaller APK and faster Browse tab.'
    }
  );
});

test('GET /api/app-version serves update metadata with no-store caching', async () => {
  const connection = testConnection();
  const server = createApp(connection, undefined, {}, {
    env: {
      APP_LATEST_VERSION: '1.2.0',
      APP_MIN_VERSION: '1.0.0',
      APP_APK_URL: 'https://github.com/itisansh/aktu-notes/releases/download/v1.2.0/AKTU-Notes-Free.apk',
      APP_RELEASE_NOTES: 'Bug fixes'
    }
  }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/app-version`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await res.json(), {
      latestVersion: '1.2.0',
      minSupportedVersion: '1.0.0',
      apkUrl: 'https://github.com/itisansh/aktu-notes/releases/download/v1.2.0/AKTU-Notes-Free.apk',
      releaseNotes: 'Bug fixes'
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('compareSemver and validApkDownloadUrl handle ordering and unsafe URLs', () => {
  assert.equal(compareSemver('1.0.10', '1.0.2'), 1);
  assert.equal(compareSemver('0.1.0', '1.0.0'), -1);
  assert.equal(compareSemver('1.2.3', '1.2.3'), 0);
  assert.equal(compareSemver('bad', '1.0.0'), 0);
  assert.equal(validApkDownloadUrl('http://example.com/a.apk'), null);
  assert.equal(validApkDownloadUrl('javascript:alert(1)'), null);
  assert.equal(validApkDownloadUrl('https://user:pass@example.com/a.apk'), null);
  assert.equal(validApkDownloadUrl('https://evil.example/app.apk'), null);
  assert.equal(validApkDownloadUrl('https://github.com/otheruser/repo/releases/download/v1.0.2/app.apk'), null);
  assert.equal(validApkDownloadUrl('http://aktunotes.itsansh.xyz/app.apk'), null);
  assert.equal(validApkDownloadUrl('https://github.com/itisansh/aktu-notes/releases/latest'), 'https://github.com/itisansh/aktu-notes/releases/latest');

  const longNotes = 'A'.repeat(420);
  assert.equal(
    appUpdateInfo({
      APP_LATEST_VERSION: '1.0.2',
      APP_APK_URL: 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.2/AKTU-Notes.apk',
      APP_RELEASE_NOTES: longNotes
    }).releaseNotes?.length,
    420
  );
});

test('fetchAppUpdate classifies optional, required, up-to-date, and times out safely', async () => {
  const mkResp = (body) => async () => new Response(JSON.stringify(body));

  assert.deepEqual(
    await fetchAppUpdate(
      'https://api.example.test',
      '1.0.1',
      undefined,
      mkResp({
        latestVersion: '1.0.2',
        minSupportedVersion: '1.0.0',
        apkUrl: 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.2/app.apk',
        releaseNotes: 'Performance fixes'
      })
    ),
    {
      status: 'optional',
      latestVersion: '1.0.2',
      apkUrl: 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.2/app.apk',
      releaseNotes: 'Performance fixes'
    }
  );

  assert.deepEqual(
    await fetchAppUpdate(
      'https://api.example.test',
      '0.9.0',
      undefined,
      mkResp({
        latestVersion: '1.0.2',
        minSupportedVersion: '1.0.0',
        apkUrl: 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.2/app.apk',
        releaseNotes: 'Security update'
      })
    ),
    {
      status: 'required',
      latestVersion: '1.0.2',
      apkUrl: 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.2/app.apk',
      releaseNotes: 'Security update'
    }
  );

  assert.deepEqual(
    await fetchAppUpdate(
      'https://api.example.test',
      '1.0.2',
      undefined,
      mkResp({
        latestVersion: '1.0.2',
        minSupportedVersion: '1.0.0',
        apkUrl: 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.2/app.apk'
      })
    ),
    { status: 'up-to-date' }
  );

  assert.deepEqual(
    await fetchAppUpdate(
      'https://api.example.test',
      '0.1.0',
      undefined,
      mkResp({
        latestVersion: '1.0.2',
        apkUrl: 'http://insecure.example.test/app.apk'
      })
    ),
    { status: 'up-to-date' }
  );

  let signal;
  await assert.rejects(
    fetchAppUpdate(
      'https://api.example.test',
      '0.1.0',
      undefined,
      async (_, opts) => {
        signal = opts.signal;
        return new Promise(() => {});
      },
      10
    ),
    /timed out/
  );
  assert.equal(signal.aborted, true);
});

test('mobile v1.0.3 Play Protect cleanup removes APK dropper permissions/code and opens updates in browser', () => {
  const appJson = JSON.parse(readFileSync(new URL('../mobile/app.json', import.meta.url), 'utf8'));
  assert.equal(appJson.expo.version, '1.0.3');
  assert.equal(appJson.expo.android.versionCode, 4);
  assert.ok(appJson.expo.android.blockedPermissions.includes('android.permission.REQUEST_INSTALL_PACKAGES'));
  assert.ok(appJson.expo.android.blockedPermissions.includes('android.permission.MODIFY_AUDIO_SETTINGS'));
  assert.equal((appJson.expo.android.permissions || []).includes('android.permission.MODIFY_AUDIO_SETTINGS'), false);

  assert.equal(existsSync(new URL('../mobile/services/apk-updater.ts', import.meta.url)), false);

  const manifest = readFileSync(
    new URL('../mobile/modules/reader-native/android/src/main/AndroidManifest.xml', import.meta.url),
    'utf8'
  );
  assert.equal(manifest.includes('REQUEST_INSTALL_PACKAGES'), false);

  const sharePaths = readFileSync(
    new URL('../mobile/modules/reader-native/android/src/main/res/xml/reader_share_paths.xml', import.meta.url),
    'utf8'
  );
  assert.equal(sharePaths.includes('aktu-updates'), false);
  assert.match(sharePaths, /path="aktu-pyq-exports\/"/);

  const kt = readFileSync(
    new URL('../mobile/modules/reader-native/android/src/main/java/xyz/itsansh/reader/ReaderNativeModule.kt', import.meta.url),
    'utf8'
  );
  assert.doesNotMatch(kt, /canRequestPackageInstalls|MANAGE_UNKNOWN_APP_SOURCES|package-archive|installApk|canInstallPackages/);

  const appTsx = readFileSync(new URL('../mobile/App.tsx', import.meta.url), 'utf8');
  assert.match(appTsx, /openUpdateInBrowser\(current\.apkUrl\)/);
  assert.doesNotMatch(appTsx, /downloadUpdateApk|installDownloadedApk|canInstallApk|apk-updater/);
});

test('with-patched-gradle pins unpatched Gradle 8.x/9.x to 8.14.9 (Kotlin 2.1.20 compatible) and strips stale distributionSha256Sum', () => {
  const require = createRequire(import.meta.url);
  const plugin = require('../mobile/plugins/with-patched-gradle.cjs');
  const { patchGradleWrapperProperties } = plugin;

  const sample813 = [
    'distributionBase=GRADLE_USER_HOME',
    'distributionUrl=https\\://services.gradle.org/distributions/gradle-8.13-all.zip',
    'distributionSha256Sum=deadbeef1234',
    'zipStorePath=wrapper/dists'
  ].join('\n');
  const patched8 = patchGradleWrapperProperties(sample813);
  assert.equal(patched8.changed, true);
  assert.match(patched8.contents, /gradle-8\.14\.9-all\.zip/);
  assert.equal(patched8.contents.includes('distributionSha256Sum'), false);

  const sample91 = [
    'distributionUrl=https\\://services.gradle.org/distributions/gradle-9.1-bin.zip',
    'distributionSha256Sum=cafebabe5678'
  ].join('\n');
  const patched9 = patchGradleWrapperProperties(sample91);
  assert.equal(patched9.changed, true);
  assert.match(patched9.contents, /gradle-8\.14\.9-bin\.zip/);
  assert.equal(patched9.contents.includes('distributionSha256Sum'), false);

  const alreadyPatched8 = 'distributionUrl=https\\://services.gradle.org/distributions/gradle-8.14.9-bin.zip\ndistributionSha256Sum=valid8149\n';
  assert.deepEqual(patchGradleWrapperProperties(alreadyPatched8), { contents: alreadyPatched8, changed: false });

  const alreadyPatched9 = 'distributionUrl=https\\://services.gradle.org/distributions/gradle-9.9.4-bin.zip\ndistributionSha256Sum=valid994\n';
  assert.deepEqual(patchGradleWrapperProperties(alreadyPatched9), { contents: alreadyPatched9, changed: false });

  const newer9 = 'distributionUrl=https\\://services.gradle.org/distributions/gradle-9.10-all.zip\ndistributionSha256Sum=valid910\n';
  assert.deepEqual(patchGradleWrapperProperties(newer9), { contents: newer9, changed: false });

  const { patchRootBuildGradle } = plugin;
  const sampleGradle = 'allprojects {\n  repositories {\n    google()\n  }\n}\n';
  const patchedGradle = patchRootBuildGradle(sampleGradle);
  assert.equal(patchedGradle.changed, true);
  assert.match(patchedGradle.contents, /resolutionStrategy\.force "org\.jetbrains:annotations:23\.0\.0"/);
  assert.deepEqual(patchRootBuildGradle(patchedGradle.contents), { contents: patchedGradle.contents, changed: false });
});

test('previous public APK config migrates while custom and future releases remain configurable', () => {
  const env = { APP_LATEST_VERSION: '1.0.1', APP_APK_URL: 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.1/aktu-notes-v1.0.1.apk' };
  assert.equal(appUpdateInfo(env).latestVersion, '1.0.3');
  assert.match(appUpdateInfo(env).apkUrl, /v1\.0\.3\/aktu-notes-v1\.0\.3\.apk$/);
  env.APP_APK_URL = 'https://example.org/app.apk';
  assert.equal(appUpdateInfo(env).latestVersion, '1.0.1');
  env.APP_LATEST_VERSION = '1.0.4';
  assert.equal(appUpdateInfo(env).latestVersion, '1.0.4');
});

test('GET /api/download/latest redirects only to official GitHub Releases APKs with no-store', async () => {
  const cases = [
    [{}, 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.3/aktu-notes-v1.0.3.apk'],
    [
      {
        APP_LATEST_VERSION: '1.0.9',
        APP_APK_URL: 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.9/aktu-notes-v1.0.9.apk'
      },
      'https://github.com/itisansh/aktu-notes/releases/download/v1.0.9/aktu-notes-v1.0.9.apk'
    ],
    [
      { APP_LATEST_VERSION: '1.0.9', APP_APK_URL: 'https://evil.example.com/malware.apk' },
      'https://github.com/itisansh/aktu-notes/releases/download/v1.0.3/aktu-notes-v1.0.3.apk'
    ]
  ];

  for (const [env, expectedLocation] of cases) {
    const app = createApp(testConnection(), null, {}, { env });
    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const { port } = server.address();
      const res = await fetch(`http://127.0.0.1:${port}/api/download/latest`, { redirect: 'manual' });
      assert.equal(res.status, 302);
      assert.equal(res.headers.get('location'), expectedLocation);
      assert.equal(res.headers.get('cache-control'), 'no-store');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }
});
