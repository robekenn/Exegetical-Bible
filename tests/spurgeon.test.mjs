import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {createBibleHandler} from '../api/bible.js';
import {localCommentaries,localCommentary} from '../lib/local-commentaries.js';
import {JSDOM} from 'jsdom';
import vm from 'node:vm';

const root=new URL('../data/commentaries/',import.meta.url);
test('bundled Spurgeon works preserve all chapters, overlapping source entries and introductions',async()=>{
 assert.equal(localCommentaries.length,2);
 const counts=[];
 for(const work of localCommentaries){
  let chapters=0,entries=0,intros=0;
  const books=await readdir(new URL(`${work.id}/`,root));
  assert.equal(books.length,work.numberOfBooks);
  for(const book of books){
   for(const file of await readdir(new URL(`${work.id}/${book}/`,root))){
    const path=`c/${work.id}/${book}/${file}`;
    const data=await localCommentary(path);
    assert.equal(data.book.id,book);assert.equal(data.chapter.number,Number(file.replace('.json','')));
    assert.equal(data.commentary.id,work.id);
    assert.ok(data.chapter.content.length||data.chapter.introduction.length);
    for(const entry of data.chapter.content){
     assert.ok(Number.isInteger(entry.number)&&entry.number>=1);
     assert.ok(Number.isInteger(entry.endVerse)&&entry.endVerse>=entry.number);
     assert.ok(entry.content[0].length>20);
     assert.doesNotMatch(entry.content[0],/<\/?(?:p|div|hi|script|reference)\b/i);
    }
    chapters++;entries+=data.chapter.content.length;intros+=data.chapter.introduction.length;
   }
  }
  assert.equal(chapters,work.totalNumberOfChapters);
  counts.push([chapters,entries,intros]);
 }
 assert.deepEqual(counts,[[150,150,0],[639,975,22]]);
 for(const chapter of [1,23,119,121,150]){
  const data=await localCommentary(`c/spurgeon-treasury/PSA/${chapter}.json`);
  assert.equal(data.chapter.content[0].label,'Chapter commentary');
 }
 const matthew=await localCommentary('c/spurgeon-expositions/MAT/1.json');
 assert.match(matthew.chapter.content[0].content[0],/Pedigree of the King/);
 assert.match((await localCommentary('c/spurgeon-expositions/SNG/1.json')).sourceUrl,/\/SOS\/1$/);
 await assert.rejects(localCommentary('c/spurgeon-treasury/JHN/1.json'),{status:404});
 assert.equal(await localCommentary('c/spurgeon-treasury/../1.json'),null);
});

test('proxy serves bundled chapters without upstream and merges catalogs with outage fallback',async()=>{
 const original=global.fetch;
 const handler=createBibleHandler(()=>async()=>{throw Error('No paid-provider budget needed');});
 let calls=0;
 const request=async path=>{
  const result={headers:{}};
  const res={setHeader(k,v){result.headers[k]=v;},status(n){result.status=n;return this;},json(data){result.data=data;}};
  await handler({method:'GET',query:{path},headers:{}},res);return result;
 };
 try{
  global.fetch=async()=>{calls++;throw Error('Upstream unavailable');};
  assert.equal((await request('c/spurgeon-expositions/MAT/28.json')).status,200);
  assert.equal((await request('c/spurgeon-treasury/PSA/119.json')).status,200);
  assert.equal((await request('c/spurgeon-treasury/PSA/151.json')).status,404);
  assert.equal((await request('c/spurgeon-expositions/JUD/2.json')).status,404);
  assert.equal(calls,0);
  const fallback=await request('available_commentaries.json');
  assert.deepEqual(fallback.data.commentaries,localCommentaries);assert.match(fallback.headers['Cache-Control'],/s-maxage=60$/);
  global.fetch=async()=>({ok:true,json:async()=>({commentaries:[{id:'matthew-henry',name:'Matthew Henry'}]})});
  const merged=await request('available_commentaries.json');
  assert.deepEqual(merged.data.commentaries.map(x=>x.id),['matthew-henry',...localCommentaries.map(x=>x.id)]);
 }finally{global.fetch=original;}
});

test('Study uses explicit ranges for overlaps and gaps and escapes imported text',async()=>{
 const dom=new JSDOM(await readFile(new URL('../index.html',import.meta.url),'utf8'),{url:'https://example.test/',runScripts:'outside-only'}),context=dom.getInternalVMContext(),d=dom.window.document;
 let code=await readFile(new URL('../app.js',import.meta.url),'utf8');code=code.replace(/^import .*;\n/gm,'');code=code.slice(0,code.lastIndexOf('start().catch'));vm.runInContext(code,context);
 vm.runInContext(`state.book='MAT';state.chapter=1;state.verse=2;state.books=[{id:'MAT',name:'Matthew',numberOfChapters:28}];state.commentaries=[{id:'spurgeon-expositions',name:'Spurgeon'}];state.commentary='spurgeon-expositions';state.tab='commentary';state.data={chapter:{content:Array.from({length:25},(_,i)=>({type:'verse',number:i+1,content:['Scripture']}))}};api=async path=>path.startsWith('available_commentaries/')?{commentaries:state.commentaries}:({commentary:{name:'Spurgeon',licenseUrl:'https://example.test/license',licenseNotice:'Public-domain source'},sourceUrl:'https://example.test/chapter',chapter:{introduction:['<img src=x onerror=alert(1)>'],content:[{type:'verse',number:1,endVerse:2,content:['First note']},{type:'verse',number:1,endVerse:2,content:['Overlapping note']},{type:'verse',number:5,endVerse:6,content:['Later note']}]}});`,context);
 await vm.runInContext('renderStudy()',context);
 assert.equal(d.querySelectorAll('.commentary-section').length,2);
 assert.match(d.querySelector('#commentaryContent').textContent,/Overlapping note/);
 assert.equal(d.querySelector('#commentaryContent img'),null);
 assert.match(d.querySelector('#commentaryContent details').textContent,/<img/);
 assert.equal(d.querySelector('#commentaryContent a:last-child').href,'https://example.test/chapter');
 await vm.runInContext('state.verse=3;renderStudy()',context);
 assert.equal(d.querySelectorAll('.commentary-section').length,0);
 assert.match(d.querySelector('#commentaryContent').textContent,/No commentary is available for this passage/);
 dom.window.close();
});
