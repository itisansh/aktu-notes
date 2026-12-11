import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAnnouncementService, parseAnnouncements, officialAttachment, startAnnouncementCollector, CIRCULARS_SOURCE } from '../src/services/announcements.service.js';
import { parseAnnouncementFeed, isAnnouncementUrl } from '../mobile/services/announcements-model.ts';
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
  const service=createAnnouncementService(db.connection,{now:()=>clock, fetchImpl:async(url,options)=>{
    assert.equal(url,CIRCULARS_SOURCE); assert.equal(options.redirect,'error'); assert.equal(options.headers.Cookie,'AspxAutoDetectCookieSupport=1'); calls++; return response(html);
  }});
  assert.equal((await service.read()).stale,true);
  await Promise.all([service.refresh(),service.refresh()]); assert.equal(calls,1);
  const initial=await service.read(); assert.equal(initial.items.length,3); assert.equal(initial.stale,false);
  html=fixture.replace('Kashi Tamil','Updated Kashi Tamil'); await service.refresh();
  assert.equal((await service.read()).items.length,3); assert.match((await service.read()).items[0].title,/Updated/);
  const previous=db.value;
  html='<html>Unavailable</html>'; clock=new Date('2026-12-09T14:00:00Z');
  assert.equal(await service.refresh(),false);
  const cached=await service.read(); assert.deepEqual(cached.items,previous.items); assert.equal(cached.lastUpdated,initial.lastUpdated); assert.equal(cached.stale,true);
});

test('HTTP errors and excessive HTML do not overwrite a working snapshot',async()=>{
  for (const fetchImpl of [async()=>new Response('',{status:503}),async()=>response('x'.repeat(16*1024*1024+1)),async()=>{throw Error('timeout');}]) {
    const db=store();const service=createAnnouncementService(db.connection,{fetchImpl});
    assert.equal(await service.refresh(),false);assert.deepEqual((await service.read()).items,[]);
  }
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
