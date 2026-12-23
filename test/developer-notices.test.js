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

function matchesNoticeQuery(doc, query) {
  if (!doc || query._id !== doc._id) return false;
  if ('items.id' in query) {
    return Array.isArray(doc.items) && doc.items.some((item) => item?.id === query['items.id']);
  }
  return true;
}

function applyNoticeUpdate(target, update, { isInsert }) {
  const before = JSON.stringify(target);
  if (isInsert && update.$setOnInsert) {
    Object.assign(target, structuredClone(update.$setOnInsert));
  }
  if (update.$set) {
    Object.assign(target, structuredClone(update.$set));
  }
  if (update.$push) {
    for (const [field, spec] of Object.entries(update.$push)) {
      const current = Array.isArray(target[field]) ? [...target[field]] : [];
      if (spec && typeof spec === 'object' && !Array.isArray(spec) && Array.isArray(spec.$each)) {
        const values = structuredClone(spec.$each);
        const pos = Number.isInteger(spec.$position)
          ? Math.max(0, Math.min(current.length, spec.$position))
          : current.length;
        current.splice(pos, 0, ...values);
        if (Number.isInteger(spec.$slice)) {
          target[field] = spec.$slice >= 0
            ? current.slice(0, spec.$slice)
            : current.slice(spec.$slice);
        } else {
          target[field] = current;
        }
      } else {
        current.push(structuredClone(spec));
        target[field] = current;
      }
    }
  }
  if (update.$pull) {
    for (const [field, condition] of Object.entries(update.$pull)) {
      if (!Array.isArray(target[field])) continue;
      if (condition && typeof condition === 'object' && !Array.isArray(condition)) {
        target[field] = target[field].filter(
          (entry) => !Object.entries(condition).every(([k, v]) => entry?.[k] === v)
        );
      } else {
        target[field] = target[field].filter((entry) => entry !== condition);
      }
    }
  }
  return JSON.stringify(target) !== before;
}

function fakeConnection(initialDoc = null) {
  let stored = initialDoc ? structuredClone(initialDoc) : null;
  const db = {
    collection(name) {
      assert.equal(name, 'developerNotices');
      return {
        async findOne(query) {
          return matchesNoticeQuery(stored, query) ? structuredClone(stored) : null;
        },
        async updateOne(query, update, options = {}) {
          if (matchesNoticeQuery(stored, query)) {
            const modified = applyNoticeUpdate(stored, update, { isInsert: false });
            return { matchedCount: 1, modifiedCount: modified ? 1 : 0, upsertedCount: 0 };
          }
          if (options.upsert && !stored && query._id === 'feed') {
            stored = { _id: 'feed' };
            applyNoticeUpdate(stored, update, { isInsert: true });
            return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
          }
          return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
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

test('concurrent developer notice publishes seed welcome notice once and lose no writes', async () => {
  const conn = fakeConnection();
  let tick = 0;
  const service = createDeveloperNoticeService(conn, {
    now: () => new Date(Date.UTC(2026, 11, 12, 10, tick++))
  });

  const published = await Promise.all([
    service.publish({ title: 'First', body: 'Concurrent 1', tag: 'Update' }),
    service.publish({ title: 'Second', body: 'Concurrent 2', tag: 'Notes' }),
    service.publish({ title: 'Third', body: 'Concurrent 3', tag: 'Alert' })
  ]);
  const feed = await service.read();
  assert.equal(feed.items.length, 4);
  for (const item of published) {
    assert.ok(feed.items.some((entry) => entry.id === item.id));
  }
  assert.equal(feed.items.at(-1).id, DEFAULT_WELCOME_NOTICE.id);
  assert.equal(await service.remove(''), false);
  assert.equal(await service.remove('   '), false);
  assert.equal(await service.remove(published[0].id), true);
  assert.equal(await service.remove(published[0].id), false);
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
  assert.deepEqual(next.items.map(i => i.id), ['new', old.id, DEFAULT_WELCOME_NOTICE.id]);
  assert.equal(next.items[0].url, newest.url);
  assert.equal(next.items[1].url, undefined);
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

test('normalizeDeveloperNoticeInput validates optional actions and rejects invalid, non-HTTPS, or excess entries', () => {
  const websiteUrl = 'https://aktunotes.itsansh.xyz';
  const apkUrl = asset('1.0.3');

  const valid = normalizeDeveloperNoticeInput({
    title: 'AKTU Notes v1.0.3 is now available',
    body: 'Website and GitHub APK download links included.',
    tag: 'Update',
    url: websiteUrl,
    actions: [
      { label: '  Open   Website  ', url: websiteUrl },
      { label: 'Download APK (GitHub)', url: apkUrl }
    ]
  });
  assert.equal(valid.url, `${websiteUrl}/`);
  assert.deepEqual(valid.actions, [
    { label: 'Open Website', url: `${websiteUrl}/` },
    { label: 'Download APK (GitHub)', url: apkUrl }
  ]);

  const omitted = normalizeDeveloperNoticeInput({ title: 'No actions', body: 'Empty list omitted.', actions: [] });
  assert.equal('actions' in omitted, false);

  assert.throws(() => normalizeDeveloperNoticeInput({ title: 'Bad', body: 'ok', actions: 'not-an-array' }), /array/i);
  assert.throws(() => normalizeDeveloperNoticeInput({ title: 'Bad', body: 'ok', actions: [null] }), /object/i);
  assert.throws(() => normalizeDeveloperNoticeInput({ title: 'Bad', body: 'ok', actions: [{ label: '   ', url: websiteUrl }] }), /label/i);
  assert.throws(() => normalizeDeveloperNoticeInput({ title: 'Bad', body: 'ok', actions: [{ label: 'x'.repeat(49), url: websiteUrl }] }), /label/i);
  assert.throws(() => normalizeDeveloperNoticeInput({ title: 'Bad', body: 'ok', actions: [{ label: 'Missing URL' }] }), /HTTPS/i);
  assert.throws(() => normalizeDeveloperNoticeInput({ title: 'Bad', body: 'ok', actions: [{ label: 'HTTP', url: 'http://aktunotes.itsansh.xyz' }] }), /HTTPS/i);
  assert.throws(() => normalizeDeveloperNoticeInput({ title: 'Bad', body: 'ok', actions: [{ label: 'JS', url: 'javascript:alert(1)' }] }), /HTTPS/i);
  assert.throws(() => normalizeDeveloperNoticeInput({ title: 'Bad', body: 'ok', actions: [{ label: 'Creds', url: 'https://user:pass@aktunotes.itsansh.xyz' }] }), /HTTPS/i);
  assert.throws(
    () => normalizeDeveloperNoticeInput({
      title: 'Too many',
      body: 'ok',
      actions: Array.from({ length: 5 }, (_, i) => ({ label: `Link ${i + 1}`, url: websiteUrl }))
    }),
    /4 items/i
  );
});

test('releaseFeed preserves existing user notices and strips stale APK action links only when version != latestVersion', () => {
  const v101 = {
    id: 'c6c5d78b-0d49-4ccb-9cac-9a57bcb48886',
    title: 'AKTU Notes v1.0.1 is now available',
    body: 'Initial release notes.',
    tag: 'Update',
    url: asset('1.0.1'),
    actions: [
      { label: 'Open Website', url: 'https://aktunotes.itsansh.xyz' },
      { label: 'Download v1.0.1 APK', url: asset('1.0.1') }
    ],
    createdAt: '2026-12-12T00:00:00.000Z'
  };
  const welcome = {
    ...DEFAULT_WELCOME_NOTICE,
    id: 'aktu-3rd-year-notes-v3'
  };
  const apkOnlyOld = {
    id: 'apk-only-v102',
    title: 'AKTU Notes v1.0.2 is now available',
    body: 'Old APK-only action notice.',
    tag: 'Update',
    actions: [{ label: 'Download v1.0.2 APK', url: asset('1.0.2') }],
    createdAt: '2026-12-15T00:00:00.000Z'
  };
  const v103 = {
    id: 'v103-notice',
    title: 'AKTU Notes v1.0.3 is now available',
    body: 'Rebuilt v1.0.3 APK is live.',
    tag: 'Update',
    url: 'https://aktunotes.itsansh.xyz',
    actions: [
      { label: 'Open Website', url: 'https://aktunotes.itsansh.xyz' },
      { label: 'Download APK (GitHub)', url: asset('1.0.3') }
    ],
    createdAt: '2026-12-20T09:00:00.000Z'
  };
  const feed = { items: [v103, apkOnlyOld, v101, welcome], lastUpdated: v103.createdAt };

  const at103 = releaseFeed(feed, '1.0.3');
  assert.deepEqual(
    at103.items.map((i) => i.id),
    ['v103-notice', 'apk-only-v102', 'c6c5d78b-0d49-4ccb-9cac-9a57bcb48886', 'aktu-3rd-year-notes-v3']
  );
  // Current version APK action is preserved.
  assert.deepEqual(at103.items[0].actions, v103.actions);
  // Stale APK-only action notice drops the actions key while keeping the notice item.
  assert.equal('actions' in at103.items[1], false);
  // Older v1.0.1 notice stays intact with website action kept and stale APK url/action stripped.
  assert.equal('url' in at103.items[2], false);
  assert.deepEqual(at103.items[2].actions, [{ label: 'Open Website', url: 'https://aktunotes.itsansh.xyz' }]);
  // Welcome notice is preserved completely unchanged.
  assert.deepEqual(at103.items[3], welcome);
  // Original objects are not mutated.
  assert.equal(v101.url, asset('1.0.1'));
  assert.equal(v101.actions.length, 2);

  // When latestVersion moves forward, v1.0.3 APK action is stripped too while Website stays.
  const at104 = releaseFeed(feed, '1.0.4');
  const v103At104 = at104.items.find((i) => i.id === 'v103-notice');
  assert.deepEqual(v103At104.actions, [{ label: 'Open Website', url: 'https://aktunotes.itsansh.xyz' }]);
  assert.equal(v103.actions.length, 2);
});

test('parseDeveloperNoticeFeed keeps valid Website and official GitHub APK actions and drops untrusted ones without failing', () => {
  const websiteUrl = 'https://aktunotes.itsansh.xyz';
  const officialApk = 'https://github.com/itisansh/aktu-notes/releases/download/v1.0.3/aktu-notes-v1.0.3.apk';

  const parsed = parseDeveloperNoticeFeed({
    items: [
      {
        id: 'mixed-actions',
        title: 'AKTU Notes v1.0.3 is now available',
        body: 'Two trusted actions plus invalid ones that should be dropped.',
        tag: 'Update',
        url: officialApk,
        createdAt: '2026-12-20T09:00:00.000Z',
        actions: [
          { label: '  Open Website  ', url: websiteUrl },
          { label: 'Download APK (GitHub)', url: officialApk },
          { label: 'Untrusted Host APK', url: 'https://evil.example/aktu-notes-v1.0.3.apk' },
          { label: 'HTTP APK', url: 'http://github.com/itisansh/aktu-notes/releases/download/v1.0.3/aktu-notes-v1.0.3.apk' }
        ]
      },
      {
        id: 'more-bad-actions',
        title: 'Another Notice',
        body: 'All actions invalid or unsafe.',
        tag: 'Alert',
        createdAt: '2026-12-19T09:00:00.000Z',
        actions: [
          { label: 'Other Repo APK', url: 'https://github.com/other/aktu-notes/releases/download/v1.0.3/app.apk' },
          { label: 'Query APK', url: 'https://evil.example/app.apk?dl=1' },
          { label: 'x'.repeat(49), url: websiteUrl },
          { label: 'HTTP Website', url: 'http://aktunotes.itsansh.xyz' }
        ]
      },
      {
        id: 'valid-url-kept',
        title: 'Website Notice',
        body: 'Legacy single URL still works.',
        tag: 'Notes',
        url: websiteUrl,
        createdAt: '2026-12-18T09:00:00.000Z'
      }
    ],
    lastUpdated: '2026-12-20T09:00:00.000Z',
    stale: false
  });

  assert.equal(parsed.items.length, 3);
  // Single item.url still strips .apk links.
  assert.equal(parsed.items[0].url, undefined);
  assert.deepEqual(parsed.items[0].actions, [
    { label: 'Open Website', url: websiteUrl },
    { label: 'Download APK (GitHub)', url: officialApk }
  ]);
  // Invalid-only actions are omitted without failing the feed.
  assert.equal('actions' in parsed.items[1], false);
  assert.equal(parsed.items[2].url, websiteUrl);
});
