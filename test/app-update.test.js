import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createApp } from '../src/app.js';
import { appUpdateInfo } from '../src/services/app-update.service.js';
import { compareSemver, fetchAppUpdate, isDirectApkUrl, validApkDownloadUrl } from '../mobile/services/app-update.ts';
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
  assert.equal(validApkDownloadUrl('https://github.com/itisansh/aktu-notes/releases/latest'), 'https://github.com/itisansh/aktu-notes/releases/latest');
  assert.equal(isDirectApkUrl('https://github.com/itisansh/aktu-notes/releases/download/v1.0.2/AKTU-Notes.apk?download=1'), true);
  assert.equal(isDirectApkUrl('https://github.com/itisansh/aktu-notes/releases/latest'), false);
  assert.equal(isDirectApkUrl('http://example.com/app.apk'), false);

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

test('mobile v1.0.2 Play Protect cleanup removes APK dropper permissions/code and opens updates in browser', () => {
  const appJson = JSON.parse(readFileSync(new URL('../mobile/app.json', import.meta.url), 'utf8'));
  assert.equal(appJson.expo.version, '1.0.2');
  assert.equal(appJson.expo.android.versionCode, 3);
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
