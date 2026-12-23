import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { createAuth } from '../src/services/auth.service.js';
import { createDriveClient } from '../src/services/gdrive.service.js';
import { MAX_PDF_BYTES } from '../src/services/material-files.service.js';
import { resolveProviderConfig } from '../src/services/aktu-nodob-provider.service.js';
import { validApkDownloadUrl } from '../mobile/services/app-update.ts';
import { formatSimpleMaterialTitle } from '../mobile/services/material-labels.ts';
import { getElectiveSubjects } from '../mobile/services/syllabus-catalog.ts';
import { testConnection } from './helpers/models.js';

function createMinimalAuthConnection() {
  const connection = testConnection();
  connection.db = { collection: () => ({}) };
  connection.getClient = () => ({});
  return connection;
}

async function withServer(app, fn) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('createAuth restricts ipAddressHeaders strictly to x-resolved-client-ip', () => {
  const auth = createAuth(
    createMinimalAuthConnection(),
    {
      NODE_ENV: 'test',
      BETTER_AUTH_URL: 'http://127.0.0.1:3000',
      BETTER_AUTH_SECRET: 'test-secret-value-at-least-32-chars-long'
    },
    async () => {}
  );

  const headers = auth.options?.advanced?.ipAddress?.ipAddressHeaders;
  assert.deepEqual(headers, ['x-resolved-client-ip']);
  for (const spoofable of ['cf-connecting-ip', 'true-client-ip', 'x-real-ip', 'x-forwarded-for']) {
    assert.equal(headers.includes(spoofable), false);
  }
});

test('validApkDownloadUrl enforces trusted HTTPS download host allowlist', () => {
  assert.equal(
    validApkDownloadUrl('https://github.com/itisansh/aktu-notes/releases/tag/v1.0.2'),
    'https://github.com/itisansh/aktu-notes/releases/tag/v1.0.2'
  );
  assert.equal(
    validApkDownloadUrl('https://github.com/itisansh/aktu-notes/releases/download/v1.0.2/app.apk'),
    'https://github.com/itisansh/aktu-notes/releases/download/v1.0.2/app.apk'
  );
  assert.equal(
    validApkDownloadUrl('https://aktunotes.itsansh.xyz/#download'),
    'https://aktunotes.itsansh.xyz/#download'
  );
  assert.equal(
    validApkDownloadUrl('https://objects.githubusercontent.com/github-production-release-asset-2e65be/12345/app.apk?sp=r'),
    'https://objects.githubusercontent.com/github-production-release-asset-2e65be/12345/app.apk?sp=r'
  );

  assert.equal(validApkDownloadUrl('https://evil.example/app.apk'), null);
  assert.equal(validApkDownloadUrl('https://github.com/otheruser/repo/releases/app.apk'), null);
  assert.equal(validApkDownloadUrl('http://aktunotes.itsansh.xyz/app.apk'), null);
});

test('admin drive-sync validates folderId and write/search endpoints enforce rate limits', async () => {
  const connection = testConnection();
  const env = {
    DRIVE_SYNC_SECRET: 'test-drive-sync-token',
    DEV_NOTICE_SECRET: 'test-dev-notice-token'
  };
  const fakeDriveClient = {
    listDriveTree: async () => ({ files: [], folders: [] })
  };
  const fakeDeveloperNotices = {
    read: async () => ({ items: [] }),
    publish: async (body) => ({ id: 'notice-1', ...body }),
    remove: async () => true
  };
  const app = createApp(connection, undefined, {}, {
    env,
    driveClient: fakeDriveClient,
    developerNotices: fakeDeveloperNotices
  });

  await withServer(app, async (baseUrl) => {
    const badFolderRes = await fetch(`${baseUrl}/api/admin/drive-sync`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.DRIVE_SYNC_SECRET}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ folderId: 'bad/../../id' })
    });
    assert.equal(badFolderRes.status, 400);
    const badFolderBody = await badFolderRes.json();
    assert.match(badFolderBody.error, /folderId/i);

    for (let i = 0; i < 15; i += 1) {
      const res = await fetch(`${baseUrl}/api/developer-notices`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.DEV_NOTICE_SECRET}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ title: `Notice ${i}`, message: 'Rate limit test' })
      });
      assert.equal(res.status, 201, `expected 201 on developer-notices request ${i + 1}, got ${res.status}`);
    }
    const limitedNoticeRes = await fetch(`${baseUrl}/api/developer-notices`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.DEV_NOTICE_SECRET}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ title: 'Notice 16', message: 'Should be limited' })
    });
    assert.equal(limitedNoticeRes.status, 429);

    for (let i = 0; i < 120; i += 1) {
      const res = await fetch(`${baseUrl}/api/materials?q=notes`);
      assert.equal(res.status, 200, `expected 200 on search request ${i + 1}, got ${res.status}`);
    }
    const limitedSearchRes = await fetch(`${baseUrl}/api/materials?q=notes`);
    assert.equal(limitedSearchRes.status, 429);

    const plainListRes = await fetch(`${baseUrl}/api/materials`);
    assert.equal(plainListRes.status, 200);
  });
});

test('downloadToTempFile rejects upstream PDFs exceeding MAX_PDF_BYTES with 413 and cleans up .tmp files', async () => {
  const tempDir = await mkdtemp(join(tmpdir(), 'aktu-pass8-gdrive-'));
  const fakeOAuth = {
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret',
    refreshToken: 'test-refresh-token'
  };

  try {
    // Case A: Content-Length header exceeds MAX_PDF_BYTES
    let cancelled = false;
    const headerClient = createDriveClient({}, {
      oauth: fakeOAuth,
      tempDir,
      fetchImpl: async (url) => {
        if (String(url).includes('oauth2.googleapis.com')) {
          return new Response(JSON.stringify({ access_token: 'tok-1', expires_in: 3600 }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
          });
        }
        const body = new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(1024));
            controller.close();
          },
          cancel() {
            cancelled = true;
          }
        });
        return new Response(body, {
          status: 200,
          headers: {
            'content-type': 'application/pdf',
            'content-length': String(MAX_PDF_BYTES + 1)
          }
        });
      }
    });

    await assert.rejects(
      headerClient.downloadToTempFile('drive-file-header-cap'),
      (err) => err?.status === 413 || err?.statusCode === 413
    );
    assert.equal(cancelled, true);
    assert.deepEqual(await readdir(tempDir), []);

    // Case B: Missing Content-Length, streamed chunks exceed MAX_PDF_BYTES
    const chunkSize = 1024 * 1024;
    const totalChunks = Math.ceil(MAX_PDF_BYTES / chunkSize) + 1;
    const streamClient = createDriveClient({}, {
      oauth: fakeOAuth,
      tempDir,
      fetchImpl: async (url) => {
        if (String(url).includes('oauth2.googleapis.com')) {
          return new Response(JSON.stringify({ access_token: 'tok-2', expires_in: 3600 }), {
            status: 200,
            headers: { 'content-type': 'application/json' }
          });
        }
        let sent = 0;
        const body = new ReadableStream({
          pull(controller) {
            if (sent >= totalChunks) {
              controller.close();
              return;
            }
            sent += 1;
            controller.enqueue(new Uint8Array(chunkSize));
          }
        });
        return new Response(body, {
          status: 200,
          headers: { 'content-type': 'application/pdf' }
        });
      }
    });

    await assert.rejects(
      streamClient.downloadToTempFile('drive-file-stream-cap'),
      (err) => err?.status === 413 || err?.statusCode === 413
    );
    const remainingFiles = await readdir(tempDir);
    assert.deepEqual(remainingFiles.filter((name) => name.endsWith('.tmp')), []);
    assert.deepEqual(remainingFiles, []);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('resolveProviderConfig blocks loopback and metadata hosts in production (SSRF guard)', () => {
  const loopback = resolveProviderConfig({
    NODE_ENV: 'production',
    RESULT_NODOB_PROVIDER_URL: 'https://127.0.0.1/api'
  });
  assert.equal(loopback.configured, false);

  const metadata = resolveProviderConfig({
    NODE_ENV: 'production',
    RESULT_NODOB_PROVIDER_URL: 'https://169.254.169.254/latest'
  });
  assert.equal(metadata.configured, false);
});

test('createApp emits production security headers', async () => {
  const app = createApp(testConnection(), undefined, {}, {
    env: { NODE_ENV: 'production', UPLOAD_DIR: tmpdir() }
  });

  await withServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/app-version`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');
    assert.equal(res.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  });
});

test('de-hardcoding checks for syllabus titles, electives, and mobile/app.json security flags', () => {
  const itSyllabusTitle = formatSimpleMaterialTitle({
    title: 'B.Tech 3rd Year Syllabus',
    source: 'AKTU Syllabus',
    type: 'syllabus',
    unit: null,
    examSession: null,
    semester: 5,
    branches: ['IT']
  });
  assert.equal(itSyllabusTitle, '3rd Year — B.Tech IT Syllabus');

  const year3Electives = getElectiveSubjects('3').map((entry) => entry.code);
  assert.ok(year3Electives.includes('BCAI051'));
  assert.ok(year3Electives.includes('BCDS051'));

  const year2Electives = getElectiveSubjects('2');
  assert.ok(year2Electives.length > 0);
  assert.ok(year2Electives.every((entry) => entry.semester === 3 || entry.semester === 4));

  const appJson = JSON.parse(readFileSync(new URL('../mobile/app.json', import.meta.url), 'utf8'));
  const buildPropsPlugin = appJson.expo.plugins.find(
    (entry) => Array.isArray(entry) && entry[0] === 'expo-build-properties'
  );
  assert.equal(buildPropsPlugin?.[1]?.android?.usesCleartextTraffic, false);
  assert.ok(appJson.expo.android.blockedPermissions.includes('android.permission.REQUEST_INSTALL_PACKAGES'));
  assert.ok(appJson.expo.android.blockedPermissions.includes('android.permission.MODIFY_AUDIO_SETTINGS'));
});
