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

test('release feed retires old notices once and preserves unrelated notices', () => {
  const other = { ...DEFAULT_WELCOME_NOTICE, id: 'other', tag: 'Update' };
  const feed = { items: [DEFAULT_WELCOME_NOTICE, { id: 'c6c5d78b-0d49-4ccb-9cac-9a57bcb48886' }, other] };
  assert.equal(releaseFeed(feed, null), feed);
  const next = releaseFeed(feed, '1.0.3');
  assert.deepEqual(next.items.map(i => i.id), ['aktu-cse-all-years-v103', 'other']);
  assert.deepEqual(releaseFeed(next, '1.0.3'), next);
  assert.equal(feed.items.length, 3);
});

test('installed version hides older and equal APK notices only', () => {
  const items = ['1.0.1','1.0.3','1.0.10'].map(id => ({
    ...DEFAULT_WELCOME_NOTICE, id, tag: 'Update',
    url: 'https://github.com/itisansh/aktu-notes/releases/download/v' + id + '/app.apk'
  }));
  items.push(DEFAULT_WELCOME_NOTICE);
  assert.deepEqual(parseDeveloperNoticeFeed({ items }, '1.0.3').items.map(i => i.id), ['1.0.10', DEFAULT_WELCOME_NOTICE.id]);
});
