import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { testConnection } from './helpers/models.js';
import {
  createDeveloperNoticeService,
  releaseFeed,
  DEFAULT_WELCOME_NOTICE,
  MAX_DEVELOPER_NOTICES,
  normalizeDeveloperNoticeInput,
  verifyDeveloperNoticeToken
} from '../src/services/developer-notices.service.js';
import {
  isPastRelease,
  githubUpdateUrl,
  detectNewUnseenNoticeIds,
  isSafeDeveloperNoticeUrl,
  parseDeveloperNoticeFeed
} from '../mobile/services/developer-notices-model.ts';

function fakeConnection(initialDoc = null) {
  let stored = initialDoc ? structuredClone(initialDoc) : null;
  const db = {
    collection(name) {
      assert.equal(name, 'developerNotices');
      return {
        async findOne(query) {
          if (query._id === 'feed') return stored ? structuredClone(stored) : null;
          return null;
        },
        async updateOne(query, update) {
          if (query._id === 'feed' && update.$set) {
            stored = { _id: 'feed', ...structuredClone(update.$set) };
          }
        }
      };
    }
  };
  return { db };
}

test('developer notices service returns welcome notice when unseeded, publishes newest-first up to 50, and deletes cleanly', async () => {
  const conn = fakeConnection();
  let tick = 0;
  const service = createDeveloperNoticeService(conn, {
    now: () => new Date(Date.UTC(2026, 11, 11, 12, tick++))
  });

  const initial = await service.read();
  assert.equal(initial.items.length, 1);
  assert.equal(initial.items[0].id, DEFAULT_WELCOME_NOTICE.id);

  const first = await service.publish({
    title: 'DBMS Unit 3 Added',
    body: 'Uploaded handwritten DBMS Unit 3 notes.',
    tag: 'Notes',
    url: 'https://aktunotes.itsansh.xyz'
  });
  assert.equal(first.tag, 'Notes');
  assert.equal(first.url, 'https://aktunotes.itsansh.xyz/');

  const second = await service.publish({
    title: 'v1.0.2 Live',
    body: 'Compact subject cards and developer bell are active.',
    tag: 'Update'
  });
  const afterTwo = await service.read();
  assert.deepEqual(afterTwo.items.map((i) => i.id), [second.id, first.id, DEFAULT_WELCOME_NOTICE.id]);

  assert.equal(await service.remove('non-existent'), false);
  assert.equal(await service.remove(first.id), true);
  assert.deepEqual((await service.read()).items.map((i) => i.id), [second.id, DEFAULT_WELCOME_NOTICE.id]);

  for (let i = 0; i < MAX_DEVELOPER_NOTICES + 5; i++) {
    await service.publish({ title: `Notice ${i}`, body: `Message ${i}` });
  }
  assert.equal((await service.read()).items.length, MAX_DEVELOPER_NOTICES);
});

test('normalizeDeveloperNoticeInput and verifyDeveloperNoticeToken enforce strict bounds and secret checks', () => {
  assert.throws(() => normalizeDeveloperNoticeInput({ title: '', body: 'ok' }), /title/i);
  assert.throws(() => normalizeDeveloperNoticeInput({ title: 'ok', body: '   ' }), /message/i);
  assert.throws(() => normalizeDeveloperNoticeInput({ title: 'ok', body: 'ok', url: 'javascript:alert(1)' }), /HTTPS/i);

  assert.equal(verifyDeveloperNoticeToken('Bearer abc', {}).status, 503);
  assert.equal(verifyDeveloperNoticeToken('', { DEV_NOTICE_SECRET: 'secret123' }).status, 401);
  assert.equal(verifyDeveloperNoticeToken('Bearer wrong', { DEV_NOTICE_SECRET: 'secret123' }).status, 401);
  assert.equal(verifyDeveloperNoticeToken('Bearer secret123', { DEV_NOTICE_SECRET: 'secret123' }).ok, true);
});

test('HTTP developer-notices endpoints enforce Bearer secret on publish/delete and allow public reads', async () => {
  const connection = testConnection();
  const developerNotices = createDeveloperNoticeService(fakeConnection());
  const app = createApp(connection, null, {}, { env: { DEV_NOTICE_SECRET: 'top-secret-token' }, developerNotices });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;

    const initialRes = await fetch(`${base}/api/developer-notices`);
    assert.equal(initialRes.status, 200);
    const initialJson = await initialRes.json();
    assert.equal(initialJson.items.length, 1);

    const unauth = await fetch(`${base}/api/developer-notices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Test', body: 'Unauthorized' })
    });
    assert.equal(unauth.status, 401);

    const createdRes = await fetch(`${base}/api/developer-notices`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer top-secret-token'
      },
      body: JSON.stringify({ title: 'Exam Schedule Tip', body: 'Check updated PYQs.', tag: 'Alert' })
    });
    assert.equal(createdRes.status, 201);
    const createdJson = await createdRes.json();
    assert.equal(createdJson.item.title, 'Exam Schedule Tip');

    const readAfter = await (await fetch(`${base}/api/developer-notices`)).json();
    assert.equal(readAfter.items.length, 2);
    assert.equal(readAfter.items[0].id, createdJson.item.id);
    assert.equal(readAfter.items[1].id, DEFAULT_WELCOME_NOTICE.id);

    const delRes = await fetch(`${base}/api/developer-notices/${createdJson.item.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer top-secret-token' }
    });
    assert.equal(delRes.status, 200);
    const afterDelete = await (await fetch(`${base}/api/developer-notices`)).json();
    assert.deepEqual(afterDelete.items.map((i) => i.id), [DEFAULT_WELCOME_NOTICE.id]);

    const delWelcomeRes = await fetch(`${base}/api/developer-notices/${DEFAULT_WELCOME_NOTICE.id}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer top-secret-token' }
    });
    assert.equal(delWelcomeRes.status, 200);
    const emptyAfter = await (await fetch(`${base}/api/developer-notices`)).json();
    assert.equal(emptyAfter.items.length, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await connection.close();
  }
});

test('mobile developer-notices model parses feeds strictly and detects newly arrived unseen IDs', () => {
  assert.equal(isSafeDeveloperNoticeUrl('https://aktunotes.itsansh.xyz'), true);
  assert.equal(isSafeDeveloperNoticeUrl('http://aktunotes.itsansh.xyz'), false);
  assert.equal(isSafeDeveloperNoticeUrl('javascript:alert(1)'), false);

  const parsed = parseDeveloperNoticeFeed({
    items: [
      {
        id: 'n2',
        title: 'New PYQs',
        body: '2025-26 PYQs uploaded',
        tag: 'Notes',
        createdAt: '2026-12-11T10:00:00.000Z',
        url: 'http://unsafe.example'
      },
      {
        id: 'n1',
        title: 'Welcome',
        body: 'Hello!',
        tag: 'Update',
        createdAt: '2026-12-10T10:00:00.000Z'
      }
    ],
    lastUpdated: '2026-12-11T10:00:00.000Z',
    stale: false
  });
  assert.equal(parsed.items[0].url, undefined);
  assert.deepEqual(detectNewUnseenNoticeIds(parsed.items, ['n1'], []), ['n2']);
  assert.deepEqual(detectNewUnseenNoticeIds(parsed.items, [], ['n2']), ['n1']);
  assert.deepEqual(detectNewUnseenNoticeIds(parsed.items, ['n1', 'n2'], []), []);
});

const asset = version => 'https://github.com/itisansh/aktu-notes/releases/download/v' + version + '/app.apk';

test('new notices precede release history and old downloads never displace the latest', () => {
  const old = { ...DEFAULT_WELCOME_NOTICE, id: 'c6c5d78b-0d49-4ccb-9cac-9a57bcb48886',
    tag: 'Update', url: asset('1.0.1'), createdAt: '2026-12-12T00:00:00Z' };
  const newest = { ...old, id: 'new', url: asset('1.0.4'), createdAt: '2026-12-21T00:00:00Z' };
  const feed = { items: [DEFAULT_WELCOME_NOTICE, old, newest], lastUpdated: newest.createdAt };
  assert.equal(releaseFeed(feed, null), feed);
  const next = releaseFeed(feed, '1.0.4');
  assert.deepEqual(next.items.map(i => i.id), ['new', 'aktu-cse-all-years-v103', old.id, DEFAULT_WELCOME_NOTICE.id]);
  assert.equal(next.items[0].url, newest.url);
  assert.equal(next.items[1].url, 'https://www.virustotal.com/gui/file/80e80aefe768c180cf34ffb43557a024bc0e9a77ed72552b3d4f59f64d97e8b8?nocache=1');
  assert.equal(next.items[2].url, undefined);
  assert.equal(old.url, asset('1.0.1'));
  assert.deepEqual(releaseFeed(next, '1.0.4'), next);
  const cached = parseDeveloperNoticeFeed(feed);
  assert.deepEqual(cached.items.map(i => i.id), ['new', old.id, DEFAULT_WELCOME_NOTICE.id]);
  assert.equal(cached.items[1].url, undefined);
  assert.equal(cached.items[2].url, DEFAULT_WELCOME_NOTICE.url);
});

test('only a newer version with a matching GitHub release asset offers a download', () => {
  const update = { status: 'optional', latestVersion: '1.0.10', apkUrl: asset('1.0.10') };
  assert.equal(githubUpdateUrl('1.0.3', update), update.apkUrl);
  assert.equal(githubUpdateUrl('1.0.10', update), null);
  assert.equal(githubUpdateUrl('1.1.0', update), null);
  assert.equal(githubUpdateUrl('1.0.3', null), null);
  for (const apkUrl of [asset('1.0.1'), asset('1.0.10').replace('itisansh', 'other'), 'https://example.com/x.apk']) {
    assert.equal(githubUpdateUrl('1.0.3', { ...update, apkUrl }), null);
  }
});

test('past releases stay readable without triggering a fresh alert', () => {
  const release = { tag: 'Update', title: 'AKTU Notes v1.0.3 is now available' };
  assert.equal(isPastRelease(release, '1.0.3'), true);
  assert.equal(isPastRelease(release, '1.0.10'), true);
  assert.equal(isPastRelease(release, '1.0.1'), false);
  assert.equal(isPastRelease({ ...release, title: 'New notes available' }, '1.0.3'), false);
});
