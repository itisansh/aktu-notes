import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { createApp } from '../src/app.js';
import { resolveClientIp } from '../src/utils/clientIp.js';
import { testConnection } from './helpers/models.js';

function createMockAuth() {
  return {
    handler: () => {},
    api: {
      getSession: async ({ headers }) => {
        const token = headers.get('x-test-session');
        if (!token) return null;
        return {
          user: { id: `user-${token}`, emailVerified: true },
          session: { id: `sess-${token}` }
        };
      }
    }
  };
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

async function createSamplePdf() {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const bytes = Buffer.from(await pdf.save());
  const contentHash = createHash('sha256').update(bytes).digest('hex');
  return { bytes, contentHash };
}

test('resolveClientIp ignores spoofed headers without valid secrets and trusts them with valid secrets', () => {
  const env = {
    WORKER_SHARED_SECRET: 'worker-secret-123',
    ORIGIN_VERIFY_SECRET: 'origin-secret-456'
  };

  // Spoofed headers with no secrets should fall back to req.ip
  assert.equal(
    resolveClientIp(
      {
        headers: {
          'cf-connecting-ip': '203.0.113.55',
          'x-client-ip': '198.51.100.77'
        },
        ip: '10.0.0.1'
      },
      env
    ),
    '10.0.0.1'
  );

  // Wrong secrets should still fall back to req.ip
  assert.equal(
    resolveClientIp(
      {
        headers: {
          'x-worker-secret': 'wrong-worker-secret',
          'x-client-ip': '198.51.100.77',
          'x-origin-verify': 'wrong-origin-secret',
          'cf-connecting-ip': '203.0.113.55'
        },
        ip: '10.0.0.2'
      },
      env
    ),
    '10.0.0.2'
  );

  // Valid worker secret trusts X-Client-Ip (even if CF-Connecting-IP is also present)
  assert.equal(
    resolveClientIp(
      {
        headers: {
          'x-worker-secret': 'worker-secret-123',
          'x-client-ip': '198.51.100.77',
          'cf-connecting-ip': '203.0.113.55'
        },
        ip: '10.0.0.3'
      },
      env
    ),
    '198.51.100.77'
  );

  // Valid origin verify secret trusts CF-Connecting-IP
  assert.equal(
    resolveClientIp(
      {
        headers: {
          'x-origin-verify': 'origin-secret-456',
          'cf-connecting-ip': '203.0.113.55'
        },
        ip: '10.0.0.4'
      },
      env
    ),
    '203.0.113.55'
  );

  // Unconfigured env ignores forwarded headers even if headers are present
  assert.equal(
    resolveClientIp(
      {
        headers: {
          'x-worker-secret': '',
          'x-client-ip': '198.51.100.77',
          'cf-connecting-ip': '203.0.113.55'
        },
        ip: '10.0.0.5'
      },
      {}
    ),
    '10.0.0.5'
  );

  // Malformed IP header falls back safely
  assert.equal(
    resolveClientIp(
      {
        headers: {
          'x-origin-verify': 'origin-secret-456',
          'cf-connecting-ip': 'not-an-ip!!'
        },
        socket: { remoteAddress: '127.0.0.1' }
      },
      env
    ),
    '127.0.0.1'
  );
});

test('POST /api/internal/materials/:id/authorize enforces secret, guest policy, export type, and token refresh', async () => {
  const subjectId = 'a'.repeat(24);
  const unit1Id = '1'.repeat(24);
  const unit3Id = '2'.repeat(24);
  const pyqFreeOld1Id = '3'.repeat(24);
  const pyqFreeOld2Id = '4'.repeat(24);
  const pyqLockedNewId = '5'.repeat(24);
  const contentHash = 'b'.repeat(64);

  const connection = testConnection();
  connection.records.subjects.push({
    _id: subjectId,
    name: 'Database Management Systems',
    code: 'BCS501',
    branches: ['CSE'],
    semester: 5,
    status: 'published'
  });
  connection.records.materials.push(
    {
      _id: unit1Id,
      subjectId,
      type: 'notes',
      unit: '1',
      title: 'DBMS Unit 1',
      source: 'Test',
      status: 'published',
      storageProvider: 'gdrive',
      driveFileId: 'drv-unit-1',
      size: 1234,
      contentHash
    },
    {
      _id: unit3Id,
      subjectId,
      type: 'notes',
      unit: '3',
      title: 'DBMS Unit 3',
      source: 'Test',
      status: 'published',
      storageProvider: 'gdrive',
      driveFileId: 'drv-unit-3',
      size: 2345,
      contentHash
    },
    {
      _id: pyqFreeOld1Id,
      subjectId,
      type: 'pyq',
      examSession: '2020',
      title: 'DBMS PYQ 2020',
      source: 'AKTU',
      status: 'published',
      storageProvider: 'gdrive',
      driveFileId: 'drv-pyq-2020',
      size: 3456,
      contentHash
    },
    {
      _id: pyqFreeOld2Id,
      subjectId,
      type: 'pyq',
      examSession: '2021',
      title: 'DBMS PYQ 2021',
      source: 'AKTU',
      status: 'published',
      storageProvider: 'gdrive',
      driveFileId: 'drv-pyq-2021',
      size: 3456,
      contentHash
    },
    {
      _id: pyqLockedNewId,
      subjectId,
      type: 'pyq',
      examSession: '2025',
      title: 'DBMS PYQ 2025',
      source: 'AKTU',
      status: 'published',
      storageProvider: 'gdrive',
      driveFileId: 'drv-pyq-2025',
      size: 4567,
      contentHash
    }
  );

  let tokenSeq = 0;
  let invalidateCount = 0;
  const fakeDriveClient = {
    getAccessToken: async () => `tok-${tokenSeq}`,
    invalidateToken: () => {
      invalidateCount += 1;
      tokenSeq += 1;
    }
  };

  const auth = createMockAuth();

  // 1. 503 when WORKER_SHARED_SECRET is unconfigured
  const unconfiguredApp = createApp(connection, auth, {}, {
    env: {},
    driveClient: fakeDriveClient
  });
  await withServer(unconfiguredApp, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/internal/materials/${unit1Id}/authorize`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'file' })
    });
    assert.equal(res.status, 503);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });

  // 2. Configured worker secret checks
  const env = { WORKER_SHARED_SECRET: 'super-secret-worker-key' };
  const app = createApp(connection, auth, {}, {
    env,
    driveClient: fakeDriveClient
  });
  await withServer(app, async (baseUrl) => {
    const postAuth = (id, body = {}, extraHeaders = {}) =>
      fetch(`${baseUrl}/api/internal/materials/${id}/authorize`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-worker-secret': env.WORKER_SHARED_SECRET,
          ...extraHeaders
        },
        body: JSON.stringify(body)
      });

    // 401 bad secret
    const badSecretRes = await fetch(`${baseUrl}/api/internal/materials/${unit1Id}/authorize`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-worker-secret': 'invalid-secret'
      },
      body: JSON.stringify({ action: 'file' })
    });
    assert.equal(badSecretRes.status, 401);

    // 401 guest on Unit 3
    const guestUnit3 = await postAuth(unit3Id, { action: 'file' });
    assert.equal(guestUnit3.status, 401);

    // 401 guest on locked PYQ (newest of 3)
    const guestLockedPyq = await postAuth(pyqLockedNewId, { action: 'file' });
    assert.equal(guestLockedPyq.status, 401);

    // 403 export on non-PYQ (Unit 1 notes)
    const exportNonPyq = await postAuth(unit1Id, { action: 'export' });
    assert.equal(exportNonPyq.status, 403);

    // 200 guest on Unit 1
    const guestUnit1 = await postAuth(unit1Id, { action: 'file' });
    assert.equal(guestUnit1.status, 200);
    assert.equal(guestUnit1.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await guestUnit1.json(), {
      allowed: true,
      storageProvider: 'gdrive',
      driveFileId: 'drv-unit-1',
      size: 1234,
      contentHash,
      contentDisposition: 'inline; filename="study-material.pdf"',
      driveAccessToken: 'tok-0'
    });

    // 200 guest on free older PYQ export
    const guestFreePyq = await postAuth(pyqFreeOld1Id, { action: 'export' });
    assert.equal(guestFreePyq.status, 200);
    const guestFreePyqBody = await guestFreePyq.json();
    assert.equal(guestFreePyqBody.allowed, true);
    assert.equal(guestFreePyqBody.driveFileId, 'drv-pyq-2020');
    assert.equal(guestFreePyqBody.contentDisposition, 'attachment; filename="aktu-question-paper.pdf"');

    // 200 signed-in on Unit 3 with forceRefreshToken calling invalidateToken
    assert.equal(invalidateCount, 0);
    const signedInRefresh = await postAuth(
      unit3Id,
      { action: 'file', forceRefreshToken: true },
      { 'x-test-session': 'student-1' }
    );
    assert.equal(signedInRefresh.status, 200);
    assert.equal(invalidateCount, 1);
    const refreshBody = await signedInRefresh.json();
    assert.equal(refreshBody.allowed, true);
    assert.equal(refreshBody.driveFileId, 'drv-unit-3');
    assert.equal(refreshBody.driveAccessToken, 'tok-1');
  });

  await connection.close();
});

test('previewPyq serves public immutable + 304 for guest-free PYQ, private + Vary for signed-in locked PYQ, and no-store 401 for guest locked PYQ', async () => {
  const tempDir = await mkdtemp(join(tmpdir(), 'aktu-zero-dollar-preview-'));
  const connection = testConnection();
  try {
    const { bytes, contentHash } = await createSamplePdf();
    const subjectId = 'c'.repeat(24);
    const freePyq1 = 'd'.repeat(24);
    const freePyq2 = 'e'.repeat(24);
    const lockedPyq = 'f'.repeat(24);

    await writeFile(join(tempDir, 'pyq.pdf'), bytes);
    connection.records.subjects.push({
      _id: subjectId,
      name: 'Operating Systems',
      code: 'BCS401',
      branches: ['CSE'],
      semester: 4,
      status: 'published'
    });
    connection.records.materials.push(
      {
        _id: freePyq1,
        subjectId,
        type: 'pyq',
        examSession: '2020',
        title: 'OS 2020',
        source: 'AKTU',
        status: 'published',
        storageProvider: 'local',
        filePath: 'pyq.pdf',
        pageCount: 1,
        size: bytes.length,
        contentHash
      },
      {
        _id: freePyq2,
        subjectId,
        type: 'pyq',
        examSession: '2021',
        title: 'OS 2021',
        source: 'AKTU',
        status: 'published',
        storageProvider: 'local',
        filePath: 'pyq.pdf',
        pageCount: 1,
        size: bytes.length,
        contentHash
      },
      {
        _id: lockedPyq,
        subjectId,
        type: 'pyq',
        examSession: '2025',
        title: 'OS 2025',
        source: 'AKTU',
        status: 'published',
        storageProvider: 'local',
        filePath: 'pyq.pdf',
        pageCount: 1,
        size: bytes.length,
        contentHash
      }
    );

    const app = createApp(connection, createMockAuth(), {}, { env: { UPLOAD_DIR: tempDir } });
    await withServer(app, async (baseUrl) => {
      // Guest-free PYQ preview -> public, max-age=86400, s-maxage=604800, immutable + ETag
      const freeRes = await fetch(`${baseUrl}/api/materials/${freePyq1}/preview/${contentHash}/1`);
      assert.equal(freeRes.status, 200);
      assert.equal(freeRes.headers.get('content-type'), 'image/png');
      const freeCacheControl = freeRes.headers.get('cache-control');
      assert.equal(freeCacheControl, 'public, max-age=86400, s-maxage=604800, immutable');
      const freeEtag = freeRes.headers.get('etag');
      assert.equal(freeEtag, `"${contentHash}-p1"`);

      // Conditional If-None-Match -> 304 Not Modified
      const notModified = await fetch(`${baseUrl}/api/materials/${freePyq1}/preview/${contentHash}/1`, {
        headers: { 'if-none-match': freeEtag }
      });
      assert.equal(notModified.status, 304);
      assert.equal(notModified.headers.get('cache-control'), 'public, max-age=86400, s-maxage=604800, immutable');

      // Weak ETag also matches 304
      const weakNotModified = await fetch(`${baseUrl}/api/materials/${freePyq1}/preview/${contentHash}/1`, {
        headers: { 'if-none-match': `W/${freeEtag}` }
      });
      assert.equal(weakNotModified.status, 304);

      // Guest on locked PYQ -> 401 with no-store
      const guestLocked = await fetch(`${baseUrl}/api/materials/${lockedPyq}/preview/${contentHash}/1`);
      assert.equal(guestLocked.status, 401);
      assert.equal(guestLocked.headers.get('cache-control'), 'no-store');

      // Signed-in on locked PYQ -> 200 private, max-age=3600 + Vary: Cookie
      const signedInLocked = await fetch(`${baseUrl}/api/materials/${lockedPyq}/preview/${contentHash}/1`, {
        headers: { 'x-test-session': 'student-2' }
      });
      assert.equal(signedInLocked.status, 200);
      assert.equal(signedInLocked.headers.get('cache-control'), 'private, max-age=3600');
      assert.match(String(signedInLocked.headers.get('vary') || ''), /\bCookie\b/i);
      const lockedEtag = signedInLocked.headers.get('etag');
      assert.equal(lockedEtag, `"${contentHash}-p1"`);

      const signedIn304 = await fetch(`${baseUrl}/api/materials/${lockedPyq}/preview/${contentHash}/1`, {
        headers: {
          'x-test-session': 'student-2',
          'if-none-match': lockedEtag
        }
      });
      assert.equal(signedIn304.status, 304);
      assert.equal(signedIn304.headers.get('cache-control'), 'private, max-age=3600');
    });
  } finally {
    await connection.close();
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('GET /api/app-config defaults features.usePresignedUrls to false and list routes emit s-maxage=300', async () => {
  const connection = testConnection();
  const app = createApp(connection, undefined, {}, {
    env: {},
    announcements: { read: async () => ({ items: [] }) },
    developerNotices: { read: async () => ({ items: [] }) }
  });
  await withServer(app, async (baseUrl) => {
    const configRes = await fetch(`${baseUrl}/api/app-config`);
    assert.equal(configRes.status, 200);
    assert.match(configRes.headers.get('cache-control') || '', /s-maxage=300/);
    const config = await configRes.json();
    assert.equal(config.features?.usePresignedUrls, false);
    assert.equal(config.cache?.maxFiles, 25);
    assert.equal(config.cache?.maxBytes, 250 * 1024 * 1024);

    // Non-search list route emits s-maxage=300
    const listRes = await fetch(`${baseUrl}/api/materials`);
    assert.equal(listRes.status, 200);
    assert.match(listRes.headers.get('cache-control') || '', /s-maxage=300/);

    // Search route omits s-maxage
    const searchRes = await fetch(`${baseUrl}/api/materials?q=dbms`);
    assert.equal(searchRes.status, 200);
    assert.doesNotMatch(searchRes.headers.get('cache-control') || '', /s-maxage/);

    // Announcements and developer-notices emit s-maxage
    const annRes = await fetch(`${baseUrl}/api/announcements`);
    assert.equal(annRes.status, 200);
    assert.match(annRes.headers.get('cache-control') || '', /s-maxage=300/);

    const devRes = await fetch(`${baseUrl}/api/developer-notices`);
    assert.equal(devRes.status, 200);
    assert.match(devRes.headers.get('cache-control') || '', /s-maxage=120/);
  });
  await connection.close();
});

test('v1.0.3 backward compatibility: GET /api/materials/:id/file returns 200 OK PDF with Content-Length and zero redirects', async () => {
  const { bytes, contentHash } = await createSamplePdf();
  const subjectId = '1'.repeat(23) + 'a';
  const materialId = '2'.repeat(23) + 'b';
  const connection = testConnection();
  connection.records.subjects.push({
    _id: subjectId,
    name: 'Computer Networks',
    code: 'BCS601',
    branches: ['CSE'],
    semester: 6,
    status: 'published'
  });
  connection.records.materials.push({
    _id: materialId,
    subjectId,
    type: 'notes',
    unit: '1',
    title: 'CN Unit 1',
    source: 'Test',
    status: 'published',
    storageProvider: 'gdrive',
    driveFileId: 'drv-cn-unit-1',
    size: bytes.length,
    contentHash
  });

  const fakeDriveClient = {
    getFileStream: async () => ({
      status: 200,
      contentType: 'application/pdf',
      contentLength: String(bytes.length),
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(bytes);
          controller.close();
        }
      })
    })
  };

  const app = createApp(connection, createMockAuth(), {}, {
    env: {},
    driveClient: fakeDriveClient
  });
  await withServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/materials/${materialId}/file`, {
      redirect: 'manual',
      headers: { 'accept-encoding': 'gzip, deflate, br' }
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('location'), null);
    assert.equal(res.headers.get('content-type'), 'application/pdf');
    assert.equal(res.headers.get('content-length'), String(bytes.length));
    assert.equal(res.headers.get('content-encoding'), null);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
  });
  await connection.close();
});

test('Cloudflare Worker routes PDFs to handlePdfRequest, proxies all other routes with manual redirect + headers, and edge-caches only safe public GET responses', async () => {
  const { default: worker } = await import('../worker/src/index.js');

  const cacheStore = new Map();
  const originalCaches = globalThis.caches;
  const originalFetch = globalThis.fetch;

  const mockCache = {
    match: async (req) => {
      const entry = cacheStore.get(typeof req === 'string' ? req : req.url);
      if (!entry) return undefined;
      return new Response(entry.body, { status: entry.status, headers: new Headers(entry.headers) });
    },
    put: async (req, res) => {
      const buf = Buffer.from(await res.arrayBuffer());
      cacheStore.set(typeof req === 'string' ? req : req.url, {
        body: buf,
        status: res.status,
        headers: [...res.headers.entries()]
      });
    }
  };

  const pendingTasks = [];
  const ctx = { waitUntil: (promise) => { pendingTasks.push(Promise.resolve(promise)); } };
  const env = {
    RENDER_ORIGIN: 'https://aktu-notes-api.onrender.com',
    WORKER_SHARED_SECRET: 'worker-edge-secret'
  };

  const fetchCalls = [];
  globalThis.caches = { default: mockCache };
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    fetchCalls.push({ url, init });

    // Auth redirect check (POST /api/auth/sign-in/social)
    if (url.includes('/api/auth/sign-in/social')) {
      return new Response(null, {
        status: 302,
        headers: {
          Location: 'https://accounts.google.com/o/oauth2/v2/auth',
          'Set-Cookie': 'better-auth.state=abc; HttpOnly'
        }
      });
    }

    // Public cacheable GET /api/subjects
    if (url === 'https://aktu-notes-api.onrender.com/api/subjects') {
      return new Response(JSON.stringify({ items: [{ code: 'BCS501' }] }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=60, s-maxage=300',
          ETag: '"subj-v1"'
        }
      });
    }

    // Search GET /api/subjects?q=dbms (must NOT cache)
    if (url === 'https://aktu-notes-api.onrender.com/api/subjects?q=dbms') {
      return new Response(JSON.stringify({ items: [] }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=60'
        }
      });
    }

    // Private PYQ preview (must NOT cache)
    if (url.includes('/preview/') && url.endsWith('/2')) {
      return new Response('private-png', {
        status: 200,
        headers: {
          'Content-Type': 'image/png',
          'Cache-Control': 'private, max-age=3600',
          Vary: 'Cookie'
        }
      });
    }

    // Public GET with Set-Cookie (must NOT cache)
    if (url === 'https://aktu-notes-api.onrender.com/api/app-config') {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=60',
          'Set-Cookie': 'sid=123; HttpOnly'
        }
      });
    }

    // Public guest-free PYQ preview (SHOULD cache)
    if (url.includes('/preview/') && url.endsWith('/1')) {
      return new Response('public-png', {
        status: 200,
        headers: {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=86400, s-maxage=604800, immutable',
          ETag: '"prev-p1"'
        }
      });
    }

    // PDF authorize call
    if (url.includes('/api/internal/materials/') && url.endsWith('/authorize')) {
      return new Response(JSON.stringify({
        allowed: true,
        storageProvider: 'gdrive',
        driveFileId: 'drv-123',
        size: 8,
        contentHash: 'a'.repeat(64),
        contentDisposition: 'inline; filename="study-material.pdf"',
        driveAccessToken: 'drive-tok-1'
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // Google Drive media stream
    if (url.includes('googleapis.com/drive/v3/files/drv-123')) {
      return new Response(Buffer.from('%PDF-1.7'), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Length': '8'
        }
      });
    }

    throw new Error(`Unexpected Worker fetch: ${url}`);
  };

  try {
    // 1. Non-PDF POST proxies to RENDER_ORIGIN with redirect: 'manual' and injected headers
    const authRes = await worker.fetch(
      new Request('https://api.aktunotes.itsansh.xyz/api/auth/sign-in/social', {
        method: 'POST',
        headers: {
          'CF-Connecting-IP': '203.0.113.10',
          'X-Worker-Secret': 'spoofed',
          'X-Client-Ip': '1.2.3.4'
        },
        body: JSON.stringify({ provider: 'google' })
      }),
      env,
      ctx
    );
    assert.equal(authRes.status, 302);
    assert.equal(authRes.headers.get('Location'), 'https://accounts.google.com/o/oauth2/v2/auth');
    const authCall = fetchCalls[0];
    assert.equal(authCall.url, 'https://aktu-notes-api.onrender.com/api/auth/sign-in/social');
    assert.equal(authCall.init.redirect, 'manual');
    assert.equal(authCall.init.headers.get('X-Worker-Secret'), 'worker-edge-secret');
    assert.equal(authCall.init.headers.get('X-Client-Ip'), '203.0.113.10');
    assert.equal(authCall.init.headers.get('X-Forwarded-Host'), 'api.aktunotes.itsansh.xyz');
    assert.equal(authCall.init.headers.get('X-Forwarded-Proto'), 'https');

    // 2. Spoofed X-Client-Ip is stripped when CF-Connecting-IP is absent
    await worker.fetch(
      new Request('https://api.aktunotes.itsansh.xyz/api/subjects?q=dbms', {
        method: 'GET',
        headers: { 'X-Client-Ip': '9.9.9.9' }
      }),
      env,
      ctx
    );
    const searchCall = fetchCalls[1];
    assert.equal(searchCall.init.headers.get('X-Client-Ip'), null);
    await Promise.all(pendingTasks);
    assert.equal(cacheStore.size, 0); // ?q= must NOT be cached

    // 3. Public GET /api/subjects caches (MISS -> HIT -> 304)
    const subjMiss = await worker.fetch(new Request('https://api.aktunotes.itsansh.xyz/api/subjects'), env, ctx);
    assert.equal(subjMiss.status, 200);
    assert.equal(subjMiss.headers.get('X-Edge-Cache'), 'MISS');
    assert.deepEqual(await subjMiss.json(), { items: [{ code: 'BCS501' }] });
    await Promise.all(pendingTasks);
    assert.equal(cacheStore.size, 1);

    const subjHit = await worker.fetch(new Request('https://api.aktunotes.itsansh.xyz/api/subjects'), env, ctx);
    assert.equal(subjHit.status, 200);
    assert.equal(subjHit.headers.get('X-Edge-Cache'), 'HIT');
    assert.deepEqual(await subjHit.json(), { items: [{ code: 'BCS501' }] });

    const subj304 = await worker.fetch(
      new Request('https://api.aktunotes.itsansh.xyz/api/subjects', { headers: { 'If-None-Match': '"subj-v1"' } }),
      env,
      ctx
    );
    assert.equal(subj304.status, 304);
    assert.equal(subj304.headers.get('X-Edge-Cache'), 'HIT');

    // 4. Private preview and response with Set-Cookie are NOT cached
    const id = 'a'.repeat(24);
    const hash = 'b'.repeat(64);
    await worker.fetch(new Request(`https://api.aktunotes.itsansh.xyz/api/materials/${id}/preview/${hash}/2`), env, ctx);
    await worker.fetch(new Request('https://api.aktunotes.itsansh.xyz/api/app-config'), env, ctx);
    await Promise.all(pendingTasks);
    assert.equal(cacheStore.size, 1);

    // 5. Public guest-free preview IS cached
    const prevMiss = await worker.fetch(
      new Request(`https://api.aktunotes.itsansh.xyz/api/materials/${id}/preview/${hash}/1`),
      env,
      ctx
    );
    assert.equal(prevMiss.headers.get('X-Edge-Cache'), 'MISS');
    assert.equal(await prevMiss.text(), 'public-png');
    await Promise.all(pendingTasks);
    assert.equal(cacheStore.size, 2);

    // 6. PDF route goes through handlePdfRequest (/authorize -> Drive -> caches.default HIT on 2nd request)
    const pdfMiss = await worker.fetch(
      new Request(`https://api.aktunotes.itsansh.xyz/api/materials/${id}/file`, {
        headers: { 'CF-Connecting-IP': '203.0.113.20' }
      }),
      env,
      ctx
    );
    assert.equal(pdfMiss.status, 200);
    assert.equal(pdfMiss.headers.get('X-PDF-Cache'), 'MISS');
    assert.equal(await pdfMiss.text(), '%PDF-1.7');
    await Promise.all(pendingTasks);

    const driveCallsBeforeHit = fetchCalls.filter((c) => c.url.includes('googleapis.com')).length;
    const pdfHit = await worker.fetch(
      new Request(`https://api.aktunotes.itsansh.xyz/api/materials/${id}/file`),
      env,
      ctx
    );
    assert.equal(pdfHit.status, 200);
    assert.equal(pdfHit.headers.get('X-PDF-Cache'), 'HIT');
    assert.equal(await pdfHit.text(), '%PDF-1.7');
    assert.equal(fetchCalls.filter((c) => c.url.includes('googleapis.com')).length, driveCallsBeforeHit);
  } finally {
    globalThis.caches = originalCaches;
    globalThis.fetch = originalFetch;
  }
});
