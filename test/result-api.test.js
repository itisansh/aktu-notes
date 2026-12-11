import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { createResultGuard } from '../src/services/result-rate-limit.service.js';
import { testConnection } from './helpers/models.js';

async function startTestServer(options = {}) {
  const connection = testConnection();
  const app = createApp(connection, null, {}, options);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolveListen) => server.once('listening', resolveListen));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    origin,
    close: async () => {
      await new Promise((resolveClose) => server.close(resolveClose));
      await connection.close();
    }
  };
}

test('GET /api/result/health and POST /api/result/no-dob handle unconfigured provider and invalid rolls', async (t) => {
  const srv = await startTestServer({ env: { RESULT_NODOB_PROVIDER_URL: '' } });
  t.after(srv.close);

  const healthRes = await fetch(`${srv.origin}/api/result/health`);
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await healthRes.json(), {
    official: 'unknown',
    noDobProvider: 'not-configured',
    providerUrlConfigured: false
  });

  const bad1 = await fetch(`${srv.origin}/api/result/no-dob`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rollNo: '123' })
  });
  assert.equal(bad1.status, 400);
  assert.deepEqual(await bad1.json(), {
    error: 'INVALID_ROLL',
    message: 'Enter 13-digit university roll number'
  });

  const bad2 = await fetch(`${srv.origin}/api/result/no-dob`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rollNo: '9900000100001A' })
  });
  assert.equal(bad2.status, 400);

  const downRes = await fetch(`${srv.origin}/api/result/no-dob`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rollNo: '9900000100001' })
  });
  assert.equal(downRes.status, 502);
  const downBody = await downRes.json();
  assert.equal(downBody.error, 'PROVIDER_DOWN');
  assert.match(downBody.message, /official View Result/i);
});

test('POST /api/result/no-dob normalizes provider response, caches for 10 min, and logs masked rollNo only', async (t) => {
  let providerCalls = 0;
  const logs = [];
  const srv = await startTestServer({
    env: { RESULT_NODOB_PROVIDER_URL: 'https://provider.example/check' },
    logger: { info: (msg) => logs.push(msg) },
    fetchImpl: async () => {
      providerCalls += 1;
      return new Response(
        JSON.stringify({
          rollNo: '9900000100001',
          name: 'PRIYA SHARMA',
          dob: '01/01/2000',
          percentage: 82.4,
          institute: { code: '999', name: 'SAMPLE INSTITUTE' },
          course: { code: '04', name: 'B.TECH', branchCode: '10', branchName: 'CSE' },
          years: [
            {
              year: 1,
              session: '2024-25(REGULAR)',
              semesters: [1, 2],
              result: 'PASS',
              subjects: [
                { code: 'BAS101', name: 'Engineering Physics', credits: 4, grade: 'A' },
                { code: 'BAS103', name: 'Engineering Maths', credits: 4, grade: 'O' }
              ]
            }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
  });
  t.after(srv.close);

  const healthBefore = await (await fetch(`${srv.origin}/api/result/health`)).json();
  assert.deepEqual(healthBefore, {
    official: 'unknown',
    noDobProvider: 'up',
    providerUrlConfigured: true
  });

  const first = await fetch(`${srv.origin}/api/result/no-dob`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rollNo: '9900000100001' })
  });
  assert.equal(first.status, 200);
  const firstJson = await first.json();
  assert.equal(firstJson.rollNo, '9900000100001');
  assert.equal(firstJson.name, 'PRIYA SHARMA');
  assert.equal(firstJson.dob, '01/01/2000');
  assert.equal(firstJson.overall.cgpa, 9);
  assert.equal(firstJson.percentage, undefined);
  assert.equal(providerCalls, 1);

  const second = await fetch(`${srv.origin}/api/result/no-dob`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rollNo: '9900000100001' })
  });
  assert.equal(second.status, 200);
  assert.equal(providerCalls, 1);

  assert.equal(logs.length, 1);
  assert.match(logs[0], /9900\*\*\*\*\*\*01/);
  assert.equal(logs[0].includes('9900000100001'), false);
  assert.equal(logs[0].includes('01/01/2000'), false);
  assert.equal(logs[0].includes('PRIYA SHARMA'), false);
});

test('POST /api/result/no-dob handles NO_RESULT (404) and provider 5xx/timeout (502)', async (t) => {
  let mode = 'not-found';
  const srv = await startTestServer({
    env: { RESULT_NODOB_PROVIDER_URL: 'https://provider.example/check', RESULT_NODOB_PROVIDER_TIMEOUT_MS: '1000' },
    logger: { info: () => {} },
    fetchImpl: async () => {
      if (mode === 'not-found') {
        return new Response(JSON.stringify({ found: false }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response('upstream error', { status: 503 });
    }
  });
  t.after(srv.close);

  const notFoundRes = await fetch(`${srv.origin}/api/result/no-dob`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rollNo: '9900000100002' })
  });
  assert.equal(notFoundRes.status, 404);
  assert.equal((await notFoundRes.json()).error, 'NO_RESULT');

  mode = 'error';
  const downRes = await fetch(`${srv.origin}/api/result/no-dob`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rollNo: '9900000100002' })
  });
  assert.equal(downRes.status, 502);
  assert.equal((await downRes.json()).error, 'PROVIDER_DOWN');

  const healthAfter = await (await fetch(`${srv.origin}/api/result/health`)).json();
  assert.equal(healthAfter.noDobProvider, 'down');
});

test('Rate limiter enforces 10/min per IP (11th returns 429), 5s distinct-roll cooldown, and 20/day cap', async (t) => {
  const srv = await startTestServer({
    env: { RESULT_NODOB_PROVIDER_URL: 'https://provider.example/check' },
    logger: { info: () => {} },
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          rollNo: '9900000100001',
          name: 'STUDENT',
          years: []
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
  });
  t.after(srv.close);

  for (let i = 1; i <= 10; i += 1) {
    const res = await fetch(`${srv.origin}/api/result/no-dob`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rollNo: '9900000100001' })
    });
    assert.equal(res.status, 200, `Request ${i} should succeed`);
  }

  const eleventh = await fetch(`${srv.origin}/api/result/no-dob`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rollNo: '9900000100001' })
  });
  assert.equal(eleventh.status, 429);
  const body = await eleventh.json();
  assert.equal(body.error, 'RATE_LIMITED');
  assert.ok(Number.isInteger(body.retryAfterSeconds) && body.retryAfterSeconds >= 1);

  let fakeNow = 1_000_000;
  const guard = createResultGuard({ now: () => fakeNow });

  assert.equal(guard.checkLookupLimit('1.2.3.4', '9900000100001', { isCached: false }).allowed, true);
  const cooldownBlocked = guard.checkLookupLimit('1.2.3.4', '9900000100002', { isCached: false });
  assert.equal(cooldownBlocked.allowed, false);
  assert.equal(cooldownBlocked.retryAfterSeconds, 5);

  for (let i = 2; i <= 20; i += 1) {
    fakeNow += 61_000;
    const roll = `99000001000${String(i).padStart(2, '0')}`;
    assert.equal(guard.checkLookupLimit('1.2.3.4', roll, { isCached: false }).allowed, true);
  }
  fakeNow += 61_000;
  const dailyBlocked = guard.checkLookupLimit('1.2.3.4', '9900000100099', { isCached: false });
  assert.equal(dailyBlocked.allowed, false);
  assert.ok(dailyBlocked.retryAfterSeconds >= 1);
});

test('GET provider mode appends rollNo cleanly even with query params and URL fragments', async (t) => {
  const seenUrls = [];
  const srv = await startTestServer({
    env: {
      RESULT_NODOB_PROVIDER_URL: 'https://provider.example/check?mode=fast#frag',
      RESULT_NODOB_PROVIDER_METHOD: 'GET'
    },
    logger: { info: () => {} },
    fetchImpl: async (url) => {
      seenUrls.push(String(url));
      return new Response(
        JSON.stringify({ rollNo: '9900000100001', name: 'STUDENT', years: [] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
  });
  t.after(srv.close);

  const res = await fetch(`${srv.origin}/api/result/no-dob`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rollNo: '9900000100001' })
  });
  assert.equal(res.status, 200);
  assert.equal(seenUrls.length, 1);
  const parsed = new URL(seenUrls[0]);
  assert.equal(parsed.searchParams.get('mode'), 'fast');
  assert.equal(parsed.searchParams.get('rollNo'), '9900000100001');
});
