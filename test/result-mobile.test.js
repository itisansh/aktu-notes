import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { clearLegacyResultDetails, LEGACY_RESULT_DOB_KEY } from '../mobile/services/result-cleanup.ts';
import { parsePreferencesMap, DEFAULT_PREFERENCES } from '../mobile/services/preferences-model.ts';
import { OFFICIAL_RESULT_URL, isAllowedResourceUrl } from '../mobile/services/resources.ts';

test('upgrade clears legacy result values, preserves unrelated local data, and can run repeatedly',async()=>{
 const db=new DatabaseSync(':memory:');
 try {
  db.exec("CREATE TABLE recent_rolls (roll_no TEXT); INSERT INTO recent_rolls VALUES ('1234567890123'); CREATE TABLE prefs (key TEXT PRIMARY KEY,value TEXT); INSERT INTO prefs VALUES ('rollNumber','1234567890123'),('year','3'),('theme','dark'); CREATE TABLE bookmarks (page INTEGER); INSERT INTO bookmarks VALUES (7)");
  const secure=new Map([[LEGACY_RESULT_DOB_KEY,'01/01/2000'],['auth.session','keep']]);
  const storage={removeDob:async key=>secure.delete(key),removeRecentRolls:async sql=>db.exec(sql),removeRollPreference:async sql=>db.exec(sql)};
  assert.equal(await clearLegacyResultDetails(storage),true);
  assert.equal(await clearLegacyResultDetails(storage),true);
  assert.equal(secure.has(LEGACY_RESULT_DOB_KEY),false);assert.equal(secure.get('auth.session'),'keep');
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='recent_rolls'").get(),undefined);
  assert.equal(db.prepare("SELECT value FROM prefs WHERE key='rollNumber'").get(),undefined);
  assert.equal(db.prepare("SELECT value FROM prefs WHERE key='year'").get().value,'3');
  assert.equal(db.prepare("SELECT value FROM prefs WHERE key='theme'").get().value,'dark');
  assert.equal(db.prepare('SELECT page FROM bookmarks').get().page,7);
 } finally {db.close();}
});

test('one cleanup failure does not block other stores or reject app startup',async()=>{
 const calls=[];
 assert.equal(await clearLegacyResultDetails({
  removeDob:async()=>{calls.push('dob');throw Error('storage unavailable');},
  removeRecentRolls:async()=>{calls.push('rolls');},removeRollPreference:async()=>{calls.push('prefs');}
 }),false);
 assert.deepEqual(calls.sort(),['dob','prefs','rolls']);
});

test('legacy roll numbers cannot reappear through preferences or defaults',()=>{
 const prefs=parsePreferencesMap(new Map([['rollNumber','1234567890123'],['year','3'],['theme','dark']]));
 assert.equal('rollNumber' in prefs,false);assert.equal('rollNumber' in DEFAULT_PREFERENCES,false);
 assert.equal(prefs.year,'3');assert.equal(prefs.theme,'dark');
});

test('Results uses only the approved official viewer without app input, autofill or result API requests',()=>{
 const source=readFileSync(new URL('../mobile/screens/ResultsScreen.tsx',import.meta.url),'utf8');
 assert.equal(isAllowedResourceUrl(OFFICIAL_RESULT_URL),true);
 assert.match(OFFICIAL_RESULT_URL,/^https:\/\/oneview\.aktu\.ac\.in\//);
 assert.match(source,/ResourceWebViewScreen/);assert.match(source,/title="Check AKTU Result"/);
 for(const forbidden of ['initialRollNumber','TextInput','fetchResultNoDob','fetchResultHealth','saveSavedDob','saveRecentRoll','injectJavaScript','PortalWebViewModal']) assert.equal(source.includes(forbidden),false,forbidden);
 const library=readFileSync(new URL('../mobile/screens/LibraryScreen.tsx',import.meta.url),'utf8');
 assert.equal(/prefs\.rollNumber|without DOB|ROLL NUMBER — OPTIONAL/.test(library),false);
 const viewer=readFileSync(new URL('../mobile/screens/ResourceWebViewScreen.tsx',import.meta.url),'utf8');
 assert.equal(/injectJavaScript|injectedJavaScript|onMessage=/.test(viewer),false);
 assert.match(viewer,/goBack\(\)/);assert.match(viewer,/onClose\(\)/);
 const app=readFileSync(new URL('../mobile/App.tsx',import.meta.url),'utf8');assert.match(app,/void clearSavedResultDetails\(\)/);
});
