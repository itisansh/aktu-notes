import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAnnouncementService, parseAnnouncements, officialAttachment, startAnnouncementCollector, CIRCULARS_SOURCE, CIRCULARS_PAGE } from '../src/services/announcements.service.js';
import { createAdminRouter } from '../src/routes/admin.routes.js';
import { parseAnnouncementFeed, isAnnouncementUrl } from '../mobile/services/announcements-model.ts';
import express from 'express';
import { createApp } from '../src/app.js';
import { testConnection } from './helpers/models.js';
const fixture = readFileSync(new URL('./fixtures/aktu-circulars.html', import.meta.url),'utf8');
const response = html => new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
function store() {
  let value = null;
  return {
    connection: { db: { collection(name) { assert.equal(name, 'announcementFeed'); return {
      async findOne() { return structuredClone(value); },
      async updateOne(filter, update) { value = { ...value, ...structuredClone(update.$set) }; }
    }; } } },
    get value() { return value; }
  };
}

test('real AKTU rows parse original titles, department, date and secure official attachment', () => {
  const items = parseAnnouncements(fixture);
  assert.equal(items.length,3);
  assert.equal(items[0].department,'Registrar Office');
  assert.equal(items[0].publishedAt,'2026-12-09');
  assert.match(items[0].title,/Kashi Tamil Sangamam/);
  assert.equal(items[0].url,'https://fms.aktu.ac.in/Resources/Attachments/Circular/211313uo5pajtt.pdf');
  const mobile = parseAnnouncementFeed({ items, lastUpdated:'2026-12-09T12:00:00Z', stale:false });
  assert.deepEqual(mobile.items, items);
  assert.equal(parseAnnouncements(fixture.replace('Kashi Tamil','Revised Kashi Tamil'))[0].id, items[0].id);
});

test('invalid source/empty table, invalid dates, and untrusted URLs cannot become notices', () => {
  for (const html of ['', '<html>Maintenance</html>', fixture.replaceAll('2026','xxxx')]) assert.throws(()=>parseAnnouncements(html));
  for (const url of ['https://evil.example/x.pdf','https://fms.aktu.ac.in.evil.example/x.pdf','https://user@fms.aktu.ac.in/Resources/Attachments/Circular/x.pdf','javascript:alert(1)','https://fms.aktu.ac.in/Resources/Attachments/Circular/x.pdf?next=evil']) {
    assert.equal(officialAttachment(url),null);
    assert.equal(isAnnouncementUrl(url),false);
  }
  assert.throws(()=>parseAnnouncementFeed({items:[{url:'https://evil.example'}]}));
});

test('deduplication, sorting and maximum 200 items are stable', () => {
  const row=fixture.match(/<tr>[\s\S]*?<\/tr>/)[0];
  assert.equal(parseAnnouncements('<table id="tbList"><tbody>'+row+row+'</tbody></table>').length,1);
  const many=Array.from({length:250},(_,i)=>row.replace('211313uo5pajtt.pdf', i+'.pdf')).join('');
  assert.equal(parseAnnouncements('<table id="tbList"><tbody>'+many+'</tbody></table>').length,200);
});

test('sync is atomic, revises existing notices, coalesces requests and retains cache on failure', async () => {
  const db=store(); let html=fixture; let calls=0; let clock=new Date('2026-12-09T12:00:00Z');
  const warnings=[];
  const service=createAnnouncementService(db.connection,{now:()=>clock, logger:{warn:(msg)=>warnings.push(msg)}, fetchImpl:async(url,options)=>{
    assert.equal(url,CIRCULARS_SOURCE); assert.equal(options.redirect,'follow'); assert.equal(options.headers.Cookie,'AspxAutoDetectCookieSupport=1'); calls++; return response(html);
  }});
  assert.equal((await service.read()).stale,true);
  await Promise.all([service.refresh(),service.refresh()]); assert.equal(calls,1);
  const initial=await service.read(); assert.equal(initial.items.length,3); assert.equal(initial.stale,false);
  assert.equal(db.value.lastUpdated,db.value.lastAttempt);
  assert.equal(db.value.lastError,null);
  html=fixture.replace('Kashi Tamil','Updated Kashi Tamil'); await service.refresh();
  assert.equal((await service.read()).items.length,3); assert.match((await service.read()).items[0].title,/Updated/);
  const previous=db.value;
  html='<html>Unavailable</html>'; clock=new Date('2026-12-09T14:00:00Z');
  assert.equal(await service.refresh(),false);
  const cached=await service.read(); assert.deepEqual(cached.items,previous.items); assert.equal(cached.lastUpdated,initial.lastUpdated); assert.equal(cached.stale,true);
  assert.deepEqual(Object.keys(cached).sort(),['items','lastUpdated','source','stale']);
  assert.equal(cached.source,CIRCULARS_PAGE);
  assert.match(db.value.lastError,/skippedRows=0/);
  assert.equal(warnings.length,1);
  // Recovery clears lastError.
  html=fixture; clock=new Date('2026-12-09T14:05:00Z');
  assert.equal(await service.refresh(),true);
  assert.equal(db.value.lastError,null);
  assert.equal(db.value.lastUpdated,'2026-12-09T14:05:00.000Z');
  assert.equal(db.value.lastAttempt,'2026-12-09T14:05:00.000Z');
});

test('HTTP errors and excessive HTML do not overwrite a working snapshot',async()=>{
  const silentLogger={warn(){}};
  for (const fetchImpl of [async()=>new Response('',{status:503}),async()=>response('x'.repeat(16*1024*1024+1)),async()=>{throw Error('timeout');}]) {
    const db=store();const service=createAnnouncementService(db.connection,{fetchImpl,logger:silentLogger});
    assert.equal(await service.refresh(),false);assert.deepEqual((await service.read()).items,[]);
    assert.ok(db.value.lastError);
  }
});

test('numeric dates, separator variants, Exams keywords, and skippedRows error reporting', () => {
  const row = fixture.match(/<tr>[\s\S]*?<\/tr>/)[0];
  const numericHyphen = row
    .replace('09-Dec-2026', '05-03-2026')
    .replace('211313uo5pajtt.pdf', 'a.pdf')
    .replace(/Regarding[\s\S]*?<\/span>/, 'Carry Over Schedule for B.Tech</span>');
  const numericSlash = row
    .replace('09-Dec-2026', '14/02/2026')
    .replace('211313uo5pajtt.pdf', 'b.pdf');
  const namedSlash = row
    .replace('09-Dec-2026', '01/Jan/2026')
    .replace('211313uo5pajtt.pdf', 'c.pdf');
  const namedSpace = row
    .replace('09-Dec-2026', '02 Jan 2026')
    .replace('211313uo5pajtt.pdf', 'd.pdf');
  const items = parseAnnouncements(`<table id="tbList"><tbody>${numericHyphen}${numericSlash}${namedSlash}${namedSpace}</tbody></table>`);
  assert.deepEqual(items.map(item => item.publishedAt), ['2026-03-05', '2026-02-14', '2026-01-02', '2026-01-01']);
  assert.equal(items[0].category, 'Exams');
  const badRow = row.replace('09-Dec-2026', '32-13-2026');
  assert.throws(() => parseAnnouncements(`<table id="tbList"><tbody>${badRow}</tbody></table>`), /skippedRows=1/);
});

test('case-insensitive content-type accepted and long lastError truncated to 300 chars', async () => {
  const db = store();
  const service = createAnnouncementService(db.connection, {
    logger: { warn() {} },
    fetchImpl: async () => new Response(fixture, { headers: { 'Content-Type': 'TEXT/HTML; charset=UTF-8' } })
  });
  assert.equal(await service.refresh(), true);
  assert.equal((await service.read()).items.length, 3);

  const failing = createAnnouncementService(db.connection, {
    logger: { warn() {} },
    fetchImpl: async () => { throw new Error('E'.repeat(500)); }
  });
  assert.equal(await failing.refresh(), false);
  assert.equal(db.value.lastError.length, 300);
});

test('unsafe redirects are rejected and body cancelled', async () => {
  const badUrls = [
    'https://evil.example/circulars.html',
    'https://erp.aktu.ac.in.evil.example/circulars.html',
    'http://erp.aktu.ac.in/circulars.html',
    'https://erp.aktu.ac.in:8443/circulars.html',
    'https://user@erp.aktu.ac.in/circulars.html',
    'not-a-url'
  ];
  for (const badUrl of badUrls) {
    let cancelled = false;
    const db = store();
    const service = createAnnouncementService(db.connection, {
      logger: { warn() {} },
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        url: badUrl,
        headers: new Headers({ 'content-type': 'text/html' }),
        body: {
          async cancel() { cancelled = true; },
          async *[Symbol.asyncIterator]() { yield Buffer.from(fixture); }
        }
      })
    });
    assert.equal(await service.refresh(), false);
    assert.equal(cancelled, true, `expected body cancel for ${badUrl}`);
    assert.match(db.value.lastError, /Unexpected redirect URL/);
  }
});

test('MAX_BYTES overflow cancels response body inside loop', async () => {
  let cancelled = false;
  const db = store();
  const service = createAnnouncementService(db.connection, {
    logger: { warn() {} },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      url: CIRCULARS_SOURCE,
      headers: new Headers({ 'content-type': 'text/html' }),
      body: {
        async cancel() { cancelled = true; },
        async *[Symbol.asyncIterator]() {
          yield Buffer.alloc(16 * 1024 * 1024);
          yield Buffer.from('x');
        }
      }
    })
  });
  assert.equal(await service.refresh(), false);
  assert.equal(cancelled, true);
  assert.equal(db.value.lastError, 'AKTU source too large.');
});

test('scheduler runs immediately, repeats and aborts on stop',async()=>{
  let calls=0;let signal;const collector=startAnnouncementCollector({async refresh(s){calls++;signal=s;return true;}},{intervalMs:5});
  await new Promise(resolve=>setTimeout(resolve,25));collector.stop();const stopped=calls;
  await new Promise(resolve=>setTimeout(resolve,15));assert.ok(calls>=2);assert.equal(calls,stopped);assert.equal(signal.aborted,true);
});

test('public announcements API returns cached notices without making upstream requests',async()=>{
  const connection=testConnection();const feed={items:parseAnnouncements(fixture),lastUpdated:'2026-12-09T12:00:00Z',stale:false};
  const server=createApp(connection,null,{}, {announcements:{read:async()=>feed}}).listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  try {
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/api/announcements');
    assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/max-age=60/);assert.deepEqual(await res.json(),feed);
  } finally {await new Promise(resolve=>server.close(resolve));await connection.close();}
});

test('admin announcements refresh route requires auth, forwards feed, and preserves unconfigured Drive 503', async () => {
  const connection = testConnection();
  const feed = { items: parseAnnouncements(fixture), lastUpdated: '2026-12-09T12:00:00Z', stale: false, source: CIRCULARS_PAGE };
  let refreshCalls = 0;
  const server = createApp(connection, null, {}, {
    env: { DRIVE_SYNC_SECRET: 'test-sync-secret' },
    announcements: {
      refresh: async () => { refreshCalls++; return true; },
      read: async () => feed
    }
  }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const unauth = await fetch(`${base}/api/admin/announcements/refresh`, { method: 'POST' });
    assert.equal(unauth.status, 401);

    const res = await fetch(`${base}/api/admin/announcements/refresh`, {
      method: 'POST',
      headers: { Authorization: 'Bearer test-sync-secret' }
    });
    assert.equal(res.status, 200);
    assert.equal(refreshCalls, 1);
    assert.deepEqual(await res.json(), { ok: true, ...feed });

    const driveRes = await fetch(`${base}/api/admin/drive-sync`, {
      method: 'POST',
      headers: { Authorization: 'Bearer test-sync-secret' }
    });
    assert.equal(driveRes.status, 503);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await connection.close();
  }
});

test('admin announcements refresh returns 503 when announcements service is omitted', async () => {
  const connection = testConnection();
  const app = express();
  app.use('/standalone-admin', createAdminRouter(connection, { env: { DRIVE_SYNC_SECRET: 'test-sync-secret' } }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/standalone-admin/announcements/refresh`, {
      method: 'POST',
      headers: { Authorization: 'Bearer test-sync-secret' }
    });
    assert.equal(res.status, 503);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await connection.close();
  }
});

test('announcements refresh logs and persists error.cause code and message on fetch failure', async () => {
  const db = store();
  const warnings = [];
  const logger = { warn: (msg) => warnings.push(msg) };
  const fetchImpl = async () => {
    const cause = Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' });
    throw new TypeError('fetch failed', { cause });
  };
  const service = createAnnouncementService(db.connection, { fetchImpl, logger });
  const ok = await service.refresh();
  assert.equal(ok, false);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0], '[announcements] Sync failed: fetch failed (ETIMEDOUT: connect ETIMEDOUT)');
  assert.equal(db.value.lastError, 'fetch failed (ETIMEDOUT: connect ETIMEDOUT)');
});
