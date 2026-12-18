import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatSimpleMaterialTitle, formatFullMaterialName } from '../mobile/services/material-labels.ts';
import { DEFAULT_PREFERENCES, relevantMaterialQuery } from '../mobile/services/preferences-model.ts';
import { documentName } from '../mobile/services/types.ts';
import { loadBrowseCatalogue } from '../mobile/services/browse-catalogue.ts';

test('note display abbreviates known subjects while preserving metadata, file identity and full title',()=>{
 const material=Object.freeze({_id:'1'.repeat(24),subjectId:'2'.repeat(24),title:'Machine Learning and Techniques — Unit 1 One Shot.pdf',source:'Bitwise Learning',type:'notes',unit:'1',semester:5,syllabusVersion:'test',branches:['CSE'],contentHash:'a'.repeat(64),size:100,pageCount:12});
 const before=JSON.stringify(material);const file=documentName(material);
 assert.equal(formatSimpleMaterialTitle(material),'MLT - Unit 1 - Bitwise Learning - One Shot');
 assert.equal(formatFullMaterialName(material),material.title);assert.equal(documentName(material),file);assert.equal(JSON.stringify(material),before);
 for(const [subject,short]of [['Database Management Systems','DBMS'],['Design and Analysis of Algorithm','DAA'],['Web Technology','WT'],['Compiler Design','CD'],['Software Engineering','SE'],['Computer Networks','CN']]){
  assert.equal(formatSimpleMaterialTitle({...material,title:'Unit 1 Handwritten',type:'handwritten'},subject),short+' - Unit 1 - Bitwise Learning - Handwritten');
 }
});

test('unknown subject labels and syllabus titles retain full names while PYQs abbreviate known subjects',()=>{
 const base={title:'Special Topics in Learning — Unit 2',type:'notes',unit:'2',source:'Educator'};
 assert.equal(formatSimpleMaterialTitle(base),'Special Topics in Learning - Unit 2 - Educator');
 assert.equal(formatSimpleMaterialTitle({...base,title:'Constructor — Unit 2'}),'Constructor - Unit 2 - Educator');
 assert.equal(formatSimpleMaterialTitle({title:'BCS501 PYQ 2024-25',type:'pyq',source:'AKTU',examSession:'2024-25'},'Database Management Systems'),'DBMS - PYQ 2024-25 - AKTU');
 assert.equal(formatSimpleMaterialTitle({title:'Compiler Design Syllabus',type:'syllabus',source:'AKTU'},'Compiler Design'),'Compiler Design - Syllabus - AKTU');
});

test('Relevant preview uses three results, both note styles and all saved academic filters',async()=>{
 const prefs={...DEFAULT_PREFERENCES,year:'3',semester:5,branch:'CSE',preferredSource:'Bitwise Learning'};
 const expected={year:3,semester:5,branch:'CSE',source:'Bitwise Learning',type:'notes,handwritten',limit:3};
 assert.deepEqual(relevantMaterialQuery(prefs),expected);
 assert.deepEqual(relevantMaterialQuery({...prefs,preferredType:'notes'}),expected);
 for(const type of ['handwritten','pyq','syllabus'])assert.equal(relevantMaterialQuery({...prefs,preferredType:type}).type,type);
 let query;
 await loadBrowseCatalogue({section:'notes',style:'all',page:1,year:3,semester:5,branch:'CSE',source:'Bitwise Learning'}, {
  subjects:async q=>{query=q;return {items:[],total:0,page:1,limit:20};}, materials:async()=>{throw Error('Unexpected search');}
 });
 assert.equal(query.branch,expected.branch);assert.equal(query.source,expected.source);assert.equal(query.year,expected.year);assert.equal(query.semester,expected.semester);assert.equal(query.type,expected.type);
});

test('compact Relevant rows keep their open and download actions and add a separate Save',()=>{
 const source=readFileSync(new URL('../mobile/screens/LibraryScreen.tsx',import.meta.url),'utf8');
 assert.match(source,/relevantItems\.slice\(0, 3\).*renderMaterialRow\(item, 'rel', true\)/);
 assert.match(source,/compact=\{compact\}/);
 assert.match(source,/onLongPress=\{\(\) => onInspect\(material\)\}/);
 assert.match(source,/onPress=\{\(\) => onOpen\(material\)\}/);
 assert.match(source,/onPress=\{\(\) => onDownload\(material\)\}/);
 assert.match(source,/onPress=\{\(\) => onSetSaved\(material, !saved\)\}/);
 assert.match(source,/onPress=\{openRelevantInBrowse\}[\s\S]{0,220}View all →/);
});
