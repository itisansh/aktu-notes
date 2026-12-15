import test from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import { readFileSync } from 'node:fs';
import { testConnection } from './helpers/models.js';
import { createCatalogueService } from '../src/services/catalogue.service.js';
import { catalogueQuery } from '../src/utils/catalogueQuery.js';
import { loadBrowseCatalogue } from '../mobile/services/browse-catalogue.ts';
const id = n => new Types.ObjectId(n.toString(16).padStart(24,'0'));
const params = q => Object.fromEntries(Object.entries(q).filter(([,v])=>v!==undefined).map(([k,v])=>[k,String(v)]));
function fixture() {
 const connection=testConnection();
 connection.records.subjects=Array.from({length:230},(_,i)=>({_id:id(i+1),name:'Subject '+i,code:'S'+i,branches:['CSE'],semester:5,syllabusVersion:'test'}));
 connection.records.materials=Array.from({length:130},(_,i)=>({_id:id(1000+i),subjectId:id(1),title:'MLT Unit '+(i%5+1)+(i>=60?' One Shot':''),isOneShot:i>=60,type:i%2?'handwritten':'notes',source:'Bitwise Learning',unit:String(i%5+1),branches:['CSE'],semester:5,syllabusVersion:'test',status:'published'}));
 for(let i=1;i<230;i++) connection.records.materials.push({_id:id(2000+i),subjectId:id(i+1),title:'Subject notes',type:i%2?'handwritten':'notes',source:'Bitwise Learning',branches:['CSE'],semester:5,status:'published'});
 connection.records.materials.push({...connection.records.materials[0],_id:id(9000),source:'Other educator'});
 connection.records.materials.push({...connection.records.materials[0],_id:id(9001),type:'pyq',title:'MLT One Shot PYQ'});
 connection.records.materials.push({...connection.records.materials[0],_id:id(9002),status:'draft'});
 const service=createCatalogueService(connection);
 const queries=[];
 const port={materials:q=>{queries.push(q);return service.listMaterials(params(q));},subjects:q=>{queries.push(q);return service.listSubjects(params(q));}};
 return {connection,service,queries,port};
}

test('Syllabus loads four ordered PDFs without subject, branch, year or educator constraints',async()=>{
 const f=fixture();
 try {
  for(const semester of [7,3,1,5]) {
   f.connection.records.materials.push({_id:id(9100+semester),subjectId:id(1),title:'AKTU syllabus '+semester,
    type:'syllabus',source:'AKTU',branches:['CSE'],semester,syllabusVersion:'test',status:'published'});
  }
  const result=await loadBrowseCatalogue({section:'syllabus',page:1,year:3,semester:5,branch:'ECE',
   subjectId:String(id(5)),source:'Other educator',style:'one-shot'},f.port);
  assert.deepEqual(result.items.map(item=>item.semester),[1,3,5,7]);
  assert.equal(result.total,4);
  assert.deepEqual(params(f.queries[0]),{type:'syllabus',page:'1',limit:'20'});
  assert.equal(f.queries.length,1);
 } finally {await f.connection.close();}
});

test('combined subject listing reaches notes beyond the old 50-per-type limit, without duplicates',async()=>{
 const f=fixture();
 try {
  const seen=[];let total;
  for(let page=1;page<=7;page++){
   const result=await loadBrowseCatalogue({section:'notes',page,subjectId:String(id(1)),source:'Bitwise Learning',style:'all'},f.port);
   total=result.total;seen.push(...result.items);
  }
  assert.equal(total,130);assert.equal(seen.length,130);assert.equal(new Set(seen.map(item=>String(item._id))).size,130);
  assert.deepEqual([...new Set(seen.map(item=>item.type))].sort(),['handwritten','notes']);
  assert.ok(f.queries.every(q=>q.type==='notes,handwritten'&&q.limit===20));
 } finally {await f.connection.close();}
});

test('Handwritten and One Shot filters run before pagination and retain subject/educator constraints',async()=>{
 const f=fixture();try {
  const base={section:'notes',page:3,subjectId:String(id(1)),source:'Bitwise Learning'};
  const handwritten=await loadBrowseCatalogue({...base,style:'handwritten'},f.port);
  assert.equal(handwritten.total,65);assert.equal(handwritten.items.length,20);assert.ok(handwritten.items.every(item=>item.type==='handwritten'));
  const oneShot=await loadBrowseCatalogue({...base,style:'one-shot'},f.port);
  assert.equal(oneShot.total,70);assert.equal(oneShot.items.length,20);assert.ok(oneShot.items.every(item=>/One Shot/.test(item.title)&&item.source==='Bitwise Learning'));
  const empty=await loadBrowseCatalogue({...base,style:'one-shot',q:'missing-subject-name'},f.port);assert.equal(empty.total,0);
 } finally {await f.connection.close();}
});

test('combined subjects paginate beyond 200 and source statistics count distinct subjects accurately',async()=>{
 const f=fixture();try {
  const result=await loadBrowseCatalogue({section:'notes',page:12,year:3,source:'Bitwise Learning',style:'all'},f.port);
  assert.equal(result.total,230);assert.equal(result.items.length,10);assert.equal(result.items[0].code,'S220');
  const wrongYear=await loadBrowseCatalogue({section:'notes',page:1,year:2,source:'Bitwise Learning',style:'all'},f.port);assert.equal(wrongYear.total,0);
  const summary=(await f.service.listSources({type:'notes,handwritten',year:'3'})).items.find(item=>item.source==='Bitwise Learning');
  assert.equal(summary.subjectCount,230);assert.equal(summary.materialCount,359);
 } finally {await f.connection.close();}
});

test('PYQ, syllabus and handwritten section queries retain their original scope',async()=>{
 for(const section of ['pyq','syllabus','handwritten']){
  const calls=[];const empty={items:[],total:0,page:2,limit:20};
  await loadBrowseCatalogue({section,page:2,subjectId:'subject',style:'all'}, {materials:async q=>{calls.push(q);return empty;},subjects:async()=>{throw Error('unexpected subject query');}});
  assert.equal(calls[0].type,section);assert.equal(calls[0].page,2);assert.equal(calls[0].noteStyle,undefined);
 }
});

test('style validation rejects invalid/repeated values and regular unit files remain in the default query',()=>{
 for(const noteStyle of ['unit','all','bad',['one-shot','handwritten'],{$ne:'bad'}]) assert.throws(()=>catalogueQuery({noteStyle},true));
 const filter=catalogueQuery({type:'notes,handwritten',noteStyle:'one-shot',source:'Bitwise Learning',subjectId:String(id(1))},true).filter;
 assert.equal(filter.status,'published');assert.ok(filter.$and);assert.equal(filter.source,'Bitwise Learning');
 const plain=catalogueQuery({type:'notes,handwritten'},true).filter;assert.equal(plain.title,undefined);assert.equal(plain.$and,undefined);
 const ui=readFileSync(new URL('../mobile/screens/LibraryScreen.tsx',import.meta.url),'utf8');assert.equal(/Unit Notes|materialStyleCounts|fetchUnifiedMaterials|fetchAllSubjectsForType/.test(ui),false);
});

test('material-title search paginates even when no subject name matches, and failed requests reject',async()=>{
 const f=fixture();try {
  const seen=[];
  for(let page=1;page<=7;page++){
   const result=await loadBrowseCatalogue({section:'notes',page,q:'Unit',source:'Bitwise Learning',style:'all'},f.port);
   assert.equal(result.items.length,0);assert.equal(result.total,130);seen.push(...result.matchedMaterials);
  }
  assert.equal(seen.length,130);assert.equal(new Set(seen.map(item=>String(item._id))).size,130);
  await assert.rejects(loadBrowseCatalogue({section:'notes',page:1,q:'Unit',style:'all'}, {subjects:async()=>({items:[],total:0,page:1,limit:20}),materials:async()=>{throw Error('network failed');}}),/network failed/);
 } finally {await f.connection.close();}
});
