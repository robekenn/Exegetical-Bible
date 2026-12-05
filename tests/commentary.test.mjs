import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {hasChapterCommentary,chapterCommentaries} from '../lib/commentary-coverage.js';
import {createBibleHandler,validPath} from '../api/bible.js';

async function reader(){
 const dom=new JSDOM(await readFile(new URL('../index.html',import.meta.url),'utf8'),{url:'https://example.test/',runScripts:'outside-only'}),context=dom.getInternalVMContext();
 let code=await readFile(new URL('../app.js',import.meta.url),'utf8');code=code.replace(/^import .*;\n/gm,'');code=code.slice(0,code.lastIndexOf('start().catch'));vm.runInContext(code,context);
 vm.runInContext(`state.book='SNG';state.chapter=8;state.verse=1;state.books=[{id:'SNG',name:'Song',numberOfChapters:8}];state.commentaries=[{id:'matthew-henry',name:'Missing work'},{id:'tyndale',name:'Available work'}];state.commentary='matthew-henry';state.data={chapter:{content:[{type:'verse',number:1,content:['A selected verse']}]}};state.tab='commentary';`,context);
 return {dom,context,d:dom.window.document,run:code=>vm.runInContext(code,context)};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('chapter coverage includes introductions and actual text, excludes empty notes, and distinguishes failures',async()=>{
 assert.equal(hasChapterCommentary({chapter:{content:[{type:'verse',content:['  ',{text:''}]}]}}),false);
 assert.equal(hasChapterCommentary({chapter:{introduction:'Chapter introduction',content:[]}}),true);
 assert.equal(hasChapterCommentary({chapter:{introduction:['Introduction'],content:[]}}),true);
 assert.equal(hasChapterCommentary({chapter:{content:[{type:'verse',content:[{text:'A note'}]}]}}),true);
 const result=await chapterCommentaries(['yes','intro','empty','matthew-henry','outage'].map(id=>({id})),async id=>{
  if(id==='matthew-henry')throw Object.assign(Error('Missing'),{status:404});
  if(id==='outage')throw Error('Network');
  return {chapter:{introduction:id==='intro'?'Introduction':'',content:id==='yes'?[{type:'verse',content:['Note']}]:[]}};
 });
 assert.deepEqual(result,{commentaries:[{id:'yes'},{id:'intro'}],incomplete:true});
});

test('chooser filters by chapter, switches unavailable authors, retains a selected author and handles empty chapters',async()=>{
 const {dom,d,run}=await reader();
 try{
  run(`api=async path=>path.startsWith('available_commentaries/')?{commentaries:state.chapter===8?[{id:'tyndale',name:'Available work'}]:state.chapter===7?[{id:'matthew-henry',name:'Missing work'},{id:'tyndale',name:'Available work'}]:[]}:{commentary:{name:'Available work',licenseUrl:'https://example.test/license'},chapter:{content:[{type:'verse',number:1,content:['Sourced commentary.']}]}};`);
  await run('renderStudy()');
  assert.deepEqual([...d.querySelectorAll('#commentarySelect option')].map(o=>o.value),['tyndale']);
  assert.equal(run('state.commentary'),'tyndale');
  assert.match(d.getElementById('commentaryContent').textContent,/Sourced commentary/);
  assert.match(d.getElementById('studyBody').textContent,/A selected verse/);
  await run('state.chapter=7;renderStudy()');
  assert.equal(d.querySelectorAll('#commentarySelect option').length,2);
  assert.equal(d.getElementById('commentarySelect').value,'tyndale');
  d.getElementById('commentarySelect').focus();d.getElementById('commentarySelect').value='matthew-henry';
  d.getElementById('commentarySelect').dispatchEvent(new dom.window.Event('change'));await tick();
  assert.equal(run('state.commentary'),'matthew-henry');assert.equal(d.activeElement.id,'commentaryContent');
  await run('state.chapter=6;renderStudy()');
  assert.equal(d.getElementById('commentarySelect').disabled,true);
  assert.match(d.getElementById('commentaryContent').textContent,/No commentary is available for this chapter/);
 }finally{dom.window.close();}
});

test('coverage errors offer retry, incomplete checks are explained, and stale checks cannot replace a newer chapter',async()=>{
 const {dom,d,run}=await reader();
 try{
  run(`api=async()=>{throw Error('Network unavailable');};`);await run('renderStudy()');
  assert.match(d.getElementById('commentaryContent').textContent,/Network unavailable/);
  assert.ok(d.querySelector('#commentaryContent .retry'));
  run(`let rejectOld;api=()=>new Promise((resolve,reject)=>{rejectOld=reject;});let oldRequest=renderStudy();`);
  assert.equal(d.getElementById('commentaryContent').getAttribute('aria-busy'),'true');
  run(`state.chapter=7;api=async path=>path.startsWith('available_commentaries/')?{commentaries:[{id:'tyndale',name:'Available work'}],incomplete:true}:{commentary:{name:'Available work'},chapter:{content:[{type:'verse',number:1,content:['Newer result']}]}};`);
  await run('renderStudy()');await run(`rejectOld(Error('Old request failed'));oldRequest;`);
  assert.match(d.getElementById('commentaryContent').textContent,/Newer result/);
  assert.doesNotMatch(d.getElementById('commentaryContent').textContent,/Old request failed/);
  assert.match(d.getElementById('commentaryHelp').textContent,/could not be checked/);
  assert.ok(d.querySelector('#commentaryHelp .retry'));
 }finally{dom.window.close();}
});

test('coverage API stays restricted and filters local and provider works, preserving outage retry semantics',async()=>{
 assert.equal(validPath('available_commentaries/PSA/23.json'),true);
 for(const path of ['available_commentaries/../23.json','available_commentaries/PSA/0.json','available_commentaries/https://example.com/23.json'])assert.equal(validPath(path),false);
 const original=global.fetch,handler=createBibleHandler();
 const request=async path=>{
  const result={headers:{}};await handler({method:'GET',query:{path},headers:{}},{setHeader(k,v){result.headers[k]=v;},status(n){result.status=n;return this;},json(data){result.data=data;}});return result;
 };
 try{
  global.fetch=async url=>{
   if(url.endsWith('available_commentaries.json'))return {ok:true,json:async()=>({commentaries:['notes','intro','empty','matthew-henry','outage'].map(id=>({id,name:id}))})};
   assert.match(url,/^https:\/\/bible\.helloao\.org\/api\/c\/[a-z-]+\/PSA\/23\.json$/);
   const id=url.split('/')[5];
   if(id==='matthew-henry')return {ok:false,status:404};
   if(id==='outage')throw Error('Network');
   return {ok:true,json:async()=>({commentary:{id},book:{id:'PSA'},chapter:{number:23,introduction:id==='intro'?'Introduction':'',content:id==='notes'?[{type:'verse',number:1,content:['Notes']}]:[]}})};
  };
  const result=await request('available_commentaries/PSA/23.json');
  assert.equal(result.status,200);assert.equal(result.data.incomplete,true);
  assert.deepEqual(result.data.commentaries.map(c=>c.id),['notes','intro','spurgeon-treasury','spurgeon-expositions']);
  assert.equal(result.headers['Cache-Control'],'private, no-store');
  global.fetch=async()=>{throw Error('Provider down');};
  const fallback=await request('available_commentaries/JHN/1.json');
  assert.deepEqual(fallback.data.commentaries.map(c=>c.id),['spurgeon-expositions']);assert.equal(fallback.data.incomplete,true);
 }finally{global.fetch=original;}
});

test('cached choices discard a newly missing source, and rapid verse changes share the coverage request',async()=>{
 const {dom,d,run}=await reader();
 try{
  run(`let coverageCalls=0,releaseCoverage;
   fetch=async url=>{
    const path=new URL(url,'https://example.test').searchParams.get('path');
    if(path.startsWith('available_commentaries/')){
     coverageCalls++;await new Promise(resolve=>releaseCoverage=resolve);
     return {ok:true,json:async()=>({commentaries:state.commentaries})};
    }
    if(path.startsWith('c/matthew-henry/'))return {ok:false,status:404,json:async()=>({error:'Missing chapter'})};
    return {ok:true,json:async()=>({commentary:{name:'Available work'},chapter:{content:[{type:'verse',number:1,content:['Available notes']}]}})};
   };
   let firstRender=renderStudy();let secondRender=renderStudy();releaseCoverage();
  `);
  await run('Promise.all([firstRender,secondRender])');
  assert.equal(run('coverageCalls'),1);
  assert.equal(d.getElementById('commentarySelect').value,'tyndale');
  assert.deepEqual([...d.querySelectorAll('#commentarySelect option')].map(o=>o.value),['tyndale']);
  assert.match(d.getElementById('commentaryContent').textContent,/Available notes/);
 }finally{dom.window.close();}
});

test('commentary library starts with five, adds searched works, persists extras and removes them',async()=>{
 const {dom,d,run}=await reader();
 try{
  d.getElementById('modal').showModal=function(){this.open=true;};d.getElementById('modal').close=function(){this.open=false;};
  run(`state.commentaries=['matthew-henry','tyndale','spurgeon-expositions','john-calvin','luther','work-5','work-6','work-7'].map((id,i)=>({id,name:i===7?'<Extra work>':'Work '+i}));api=async path=>path.startsWith('available_commentaries/')?{commentaries:state.commentaries}:{commentary:{name:'Fixture work'},chapter:{content:[{type:'verse',number:1,content:['Fixture note']}]}};`);
  await run('renderStudy()');assert.equal(d.querySelectorAll('#commentarySelect option').length,5);
  d.getElementById('addCommentaries').click();assert.equal(d.getElementById('modal').open,true);
  assert.equal(d.querySelectorAll('#commentaryLibrary input:disabled').length,5);
  const search=d.getElementById('commentarySearch');search.value='extra';search.dispatchEvent(new dom.window.Event('input'));
  assert.equal(d.querySelectorAll('.commentary-library-row:not([hidden])').length,1);
  assert.equal(d.querySelector('extra'),null);
  d.querySelector('#commentaryLibrary input[value="work-7"]').checked=true;
  d.getElementById('commentaryLibrary').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));await tick();
  assert.equal(d.querySelectorAll('#commentarySelect option').length,6);
  assert.match(dom.window.localStorage.getItem('exegetical-commentary-additions'),/work-7/);
  await run('renderStudy()');assert.equal(d.querySelectorAll('#commentarySelect option').length,6);
  d.getElementById('commentarySelect').value='work-7';d.getElementById('commentarySelect').dispatchEvent(new dom.window.Event('change'));await tick();
  assert.equal(run('state.commentary'),'work-7');
  d.getElementById('addCommentaries').click();d.querySelector('#commentaryLibrary input[value="work-7"]').checked=false;
  d.getElementById('commentaryLibrary').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));await tick();
  assert.equal(d.querySelectorAll('#commentarySelect option').length,5);assert.equal(run('state.commentary'),'matthew-henry');
 }finally{dom.window.close();}
});

test('saved commentary additions remain chapter-filtered and isolated between accounts',async()=>{
 const {dom,d,run}=await reader();
 try{
  run(`state.commentaries=['matthew-henry','tyndale','spurgeon-expositions','john-calvin','luther','work-5','work-6','work-7'].map((id,i)=>({id,name:'Work '+i}));account={cacheKey:key=>'user-first-'+key};localStorage.setItem('user-first-exegetical-commentary-additions',JSON.stringify(['work-6','work-7']));api=async path=>path.startsWith('available_commentaries/')?{commentaries:state.commentaries.slice(0,7)}:{commentary:{name:'Fixture'},chapter:{content:[]}};`);
  await run('renderStudy()');assert.deepEqual([...d.querySelectorAll('#commentarySelect option')].map(o=>o.value),['matthew-henry','tyndale','spurgeon-expositions','john-calvin','luther','work-6']);
  await run(`account={cacheKey:key=>'user-second-'+key};renderStudy()`);assert.equal(d.querySelectorAll('#commentarySelect option').length,5);
  await run(`account=null;renderStudy()`);assert.equal(d.querySelectorAll('#commentarySelect option').length,5);
 }finally{dom.window.close();}
});

test('the five requested defaults have a fixed order, without substituting unrelated works for missing coverage',async()=>{
 const {dom,d,run}=await reader();
 try{
  run(`state.commentaries=[{id:'other',name:'Other commentary'},...['luther','john-calvin','spurgeon-expositions','tyndale','matthew-henry'].map(id=>({id,name:id}))];api=async path=>path.startsWith('available_commentaries/')?{commentaries:state.commentaries}:{commentary:{name:'Fixture'},chapter:{content:[]}};`);
  await run('renderStudy()');
  assert.deepEqual([...d.querySelectorAll('#commentarySelect option')].map(o=>o.value),['matthew-henry','tyndale','spurgeon-expositions','john-calvin','luther']);
  await run(`state.commentaries=state.commentaries.filter(c=>c.id==='tyndale'||c.id==='other');renderStudy()`);
  assert.deepEqual([...d.querySelectorAll('#commentarySelect option')].map(o=>o.value),['tyndale']);
  await run(`state.commentaries=[{id:'other',name:'Other commentary'}];renderStudy()`);
  assert.equal(d.getElementById('commentarySelect').disabled,true);
  assert.equal(d.getElementById('addCommentaries').disabled,false);
  assert.match(d.getElementById('commentaryContent').textContent,/selected commentaries do not cover/);
 }finally{dom.window.close();}
});
