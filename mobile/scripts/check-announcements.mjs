import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
const ts=createRequire(import.meta.url)('typescript');
const source=ts.createSourceFile('AnnouncementSection.tsx',readFileSync(new URL('../components/AnnouncementSection.tsx',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const component=source.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='useAnnouncementSection');
const effect=component.body.statements.find(n=>n.getText(source).startsWith('useEffect(')).getText(source);
async function simulate({online, cached, fail=false, unmount=false}) {
 let feed=null,loading=true,refreshing=true,error='',calls=0,cleanup,signal;
 runInNewContext(ts.transpileModule(effect,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
  useEffect: fn=>{cleanup=fn();},AbortController,online,revision:0,refreshTimer:{current:null},clearTimeout,
  setFeed: value=>{feed=typeof value==='function'?value(feed):value;},setLoading:value=>{loading=value;},setRefreshing:value=>{refreshing=value;},setError:value=>{error=value;},
  loadCachedAnnouncements:async()=>cached,
  fetchAnnouncements:async s=>{calls++;signal=s;if(fail)throw Error('offline');return {...cached,stale:false};}
 });
 if(unmount)cleanup();
 await new Promise(resolve=>setImmediate(resolve));
 return {feed,loading,refreshing,error,calls,signal};
}
const cached={items:[{id:'one',title:'Existing notice'}],lastUpdated:'2026-12-09T00:00:00Z',stale:true};
test('offline launch reads saved announcements without fetching',async()=>{
 const state=await simulate({online:false,cached});assert.deepEqual(state.feed.items,cached.items);assert.equal(state.feed.stale,true);assert.equal(state.calls,0);assert.equal(state.loading,false);
});
test('failed refresh retains cached announcements and exposes stale status',async()=>{
 const state=await simulate({online:true,cached,fail:true});assert.deepEqual(state.feed.items,cached.items);assert.equal(state.feed.stale,true);assert.match(state.error,/refresh/);assert.equal(state.loading,false);
});
test('successful refresh replaces stale status; unmounted component does not update state',async()=>{
 const state=await simulate({online:true,cached});assert.equal(state.feed.stale,false);assert.equal(state.error,'');
 const stopped=await simulate({online:true,cached,unmount:true});assert.equal(stopped.feed,null);assert.equal(stopped.calls,0);
});

const seenEffect=component.body.statements.find(n=>n.getText(source).startsWith('useEffect(')&&n.getText(source).includes('saveSeenAnnouncements')).getText(source);
test('opening notifications marks loaded IDs seen; closed center preserves unread state',async()=>{
 for (const expanded of [false,true]) {
  let saved=null, nextSeen=null;
  runInNewContext(ts.transpileModule(seenEffect,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,{
   useEffect:fn=>fn(),expanded,feed:{items:[{id:'old'},{id:'new'}]},seen:['old'],
   setSeen:ids=>{nextSeen=ids;},saveSeenAnnouncements:async ids=>{saved=ids;}
  });
  assert.equal(saved!==null,expanded);
  if(expanded)assert.deepEqual(Array.from(nextSeen),['old','new']);
 }
});

test('the two inbox tabs only mark their own feed as read', () => {
 const feeds = [
  { name: 'Official', effect: seenEffect, save: 'saveSeenAnnouncements' },
  { name: 'Developer', save: 'saveSeenDeveloperNotices', effect: (() => {
   const path = new URL('../components/DeveloperNotificationBell.tsx', import.meta.url);
   const file = ts.createSourceFile('DeveloperNotificationBell.tsx', readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
   const hook = file.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'useDeveloperNotifications');
   return hook.body.statements.find(n => n.getText(file).startsWith('useEffect(') &&
    n.getText(file).includes('saveSeenDeveloperNotices')).getText(file);
  })() }
 ];
 const center = readFileSync(new URL('../components/NotificationCenter.tsx', import.meta.url), 'utf8');
 assert.match(center, /useAnnouncementSection\(\{[^}]*expanded: tab === 'Official'/);
 assert.match(center, /useDeveloperNotifications\(\{[^}]*expanded: tab === 'Developer'/);
 for (const tab of ['Official', 'Developer']) {
  const written = [];
  for (const { name, effect, save } of feeds) {
   runInNewContext(ts.transpileModule(effect, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, {
    useEffect: fn => fn(), expanded: tab === name, feed: { items: [{ id: name }] }, seen: [],
    setSeen() {}, [save]: async ids => { written.push(...ids); }
   });
  }
  assert.deepEqual(written, [tab]);
 }
});

test('initial AKTU sync leaves one unread, then tracks new arrivals until the tab opens', () => {
 const compiled = ts.transpileModule(seenEffect, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
 const count = component.body.statements.find(n => n.getText(source).startsWith('const unreadCount =')).getText(source);
 function sync(ids, seen, expanded = false) {
  let saved;
  const ctx = { feed: { items: ids.map(id => ({ id })) }, seen, expanded,
   useEffect: fn => fn(), setSeen() {}, saveSeenAnnouncements: async value => { saved = Array.from(value); } };
  const unread = runInNewContext(count + '\n unreadCount', ctx);
  runInNewContext(compiled, ctx);
  return { unread, saved };
 }
 const ids = Array.from({length: 200}, (_, i) => String(i));
 assert.deepEqual(sync(ids, undefined), {unread: 0, saved: undefined});
 assert.deepEqual(sync([], null), {unread: 0, saved: undefined});
 const first = sync(ids, null);
 assert.equal(first.unread, 1);
 assert.deepEqual(first.saved, ids.slice(1));
 assert.deepEqual(sync(ids, first.saved), {unread: 1, saved: undefined});
 const next = ['new', ...ids.slice(0, 199)];
 assert.equal(sync(next, first.saved).unread, 2);
 const opened = sync(next, first.saved, true);
 assert.equal(sync(next, opened.saved).unread, 0);
 assert.equal(sync(['another', ...next.slice(0, 199)], opened.saved).unread, 1);
 assert.deepEqual(sync(ids, null, true).saved, ids);
 assert.deepEqual(sync(['only'], null).saved, []);
 assert.equal(sync(['second','only'], []).unread, 2);
});
