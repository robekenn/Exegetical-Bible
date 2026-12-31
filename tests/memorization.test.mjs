import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {answerFor,checkAnswer,hiddenWord,parts,sections} from '../memorization-model.js';
import {createMemoryStore} from '../memorization-store.js';
import {setupMemorization} from '../memorization.js';
const tick=()=>new Promise(r=>setImmediate(r));
const fixture=()=>({id:'00000000-0000-4000-8000-000000000001',book:'JHN',translation:'BSB',name:'Fixture',scope:'verses',chapter:1,chapters:21,first:1,last:1,progress:{}});
test('memorization handles digits, Unicode, punctuation, alternating masks and full recall',()=>{
 assert.equal(answerFor('Hello, 123 world!',1),'h1w');assert.equal(answerFor('Hello, 123 world!',3),'hello123world');
 assert.equal(checkAnswer('Hello, 123 world!',3,'HELLO 123 world.').correct,true);assert.equal(checkAnswer('Hello world',1,'hx').wrong,true);
 assert.equal(answerFor('Été — שָׁלוֹם',1),'éש');assert.equal(parts('Hello, world!').map(p=>p.text).join(''),'Hello, world!');
 assert.deepEqual([0,1,2,3].map(i=>hiddenWord(i,2,0)),[true,false,true,false]);assert.deepEqual([0,1,2,3].map(i=>hiddenWord(i,2,1)),[false,true,false,true]);
 assert.deepEqual(sections([1,2,3,4,5,6]).map(p=>p.length),[5,1]);
});
test('guest and account memorization caches stay separate and cloud conflicts retain device progress',async()=>{
 const d=new JSDOM('',{url:'https://example.test'});let user=null;
 const account={getUser:()=>user,getClient:()=>({auth:{getSession:async()=>({data:{session:{user,access_token:'fixture'}}})},from:()=>({select(){return this;},eq(){return this;},setHeader(){return this;},then(r){r({data:[]});}}),rpc:()=>({setHeader(){return this;},then(r){r({error:{code:'40001',message:'Conflict'}});}})})};
 const store=createMemoryStore({account,storage:d.window.localStorage});await store.load();await store.save(fixture());assert.equal(store.targets.length,1);
 user={id:'reader'};await store.load();assert.equal(store.targets.length,0);await store.save({...fixture(),name:'Device edit'});assert.match(store.status,/another device/);assert.equal(store.targets[0].name,'Device edit');user=null;await store.load();assert.equal(store.targets[0].name,'Fixture');d.window.close();
});
test('three practice stages work with provider text, rotate masks, preserve punctuation and prevent assisted completion',async()=>{
 const d=new JSDOM('<button id="memorizeNav"></button><button id="mobileMemorizeButton"></button><main id="modalBody"></main>',{url:'https://example.test'}),w=d.window,doc=w.document;w.confirm=()=>true;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const controller=setupMemorization({canUse:()=>true,account:{getUser:()=>null},api:async path=>path.endsWith('books.json')?{books:[{id:'JHN',name:'John',numberOfChapters:21}]}:{translation:{name:'Fixture edition'},chapter:{content:[{type:'verse',number:1,content:['Hello, 123 world!']}] }},modal:(title,html)=>doc.querySelector('main').innerHTML=html,esc,getCurrent:()=>({book:'JHN',chapter:1,verse:1,translation:'BSB'}),doc,win:w,storage:w.localStorage});
 const click=async(a,extra='')=>{doc.querySelector(`[data-memory="${a}"]${extra}`).click();await tick();await tick();};
 const answer=async value=>{const f=doc.querySelector('#memoryPractice');doc.querySelector('#memoryAnswer').value=value;doc.querySelector('#memoryAnswer').dispatchEvent(new w.InputEvent('input',{bubbles:true}));await tick();};
 await controller.open();await click('add');doc.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));await tick();await tick();await click('practice');assert.match(doc.querySelector('.memory-passage').textContent,/Hello, 123 world!/);
 assert.equal(doc.querySelector('#memoryPractice textarea'),null);
 assert.equal(doc.querySelector('#memoryAnswer').parentElement,doc.querySelector('#memoryTypingSurface'));
 assert.equal(doc.querySelector('#memoryAnswer').getAttribute('form'),'memoryPractice');
 const surface=doc.querySelector('#memoryTypingSurface');surface.getBoundingClientRect=()=>({top:50,left:30});
 doc.querySelector('[data-memory-word="1"]').getBoundingClientRect=()=>({top:90,left:130,bottom:120});
 const scroller=doc.querySelector('main');scroller.getBoundingClientRect=()=>({top:40,bottom:110});scroller.scrollTop=0;


 const type=value=>{const input=doc.querySelector('#memoryAnswer');input.value=value;input.dispatchEvent(new w.InputEvent('input',{bubbles:true}));};
 type('h');assert.equal(scroller.scrollTop,22);assert.equal(doc.querySelector('#memoryAnswer').style.top,'40px');assert.equal(doc.querySelector('#memoryAnswer').style.left,'100px');assert.equal(doc.querySelector('[data-memory-word="0"]').classList.contains('memory-done'),true);type('hx');assert.equal(doc.querySelector('#memoryAnswer').value,'h');assert.match(doc.querySelector('#memoryFeedback').textContent,/doesn’t match/);assert.equal(doc.querySelector('[data-memory-word="1"]').classList.contains('memory-done'),false);type('');assert.equal(doc.querySelectorAll('.memory-done').length,0);
 await answer('h1w');await click('next-stage');const mask=[...doc.querySelectorAll('.memory-hidden')].map(e=>e.textContent);assert.ok(mask.length);type('h');assert.equal(doc.querySelector('[data-memory-word="0"]').textContent,'Hello');assert.equal(doc.querySelector('[data-memory-word="0"]').classList.contains('memory-hidden'),false);type('');assert.equal(doc.querySelector('[data-memory-word="0"]').classList.contains('memory-hidden'),true);await click('restart');assert.notEqual(doc.querySelectorAll('.memory-hidden').length,mask.length);
 await click('stage','[data-stage="3"]');assert.equal(doc.querySelector('.memory-passage').textContent.includes('Hello'),false);type('h');assert.equal(doc.querySelector('[data-memory-word="0"]').textContent,'H•••');type('he');assert.equal(doc.querySelector('[data-memory-word="0"]').textContent,'He•••');await click('hint');assert.equal(doc.querySelector('#memoryAnswer').value,'he');await click('hint');assert.equal(doc.querySelector('#memoryAnswer').value,'he');await answer('Hello 123 world');assert.match(doc.querySelector('.memory-shell').textContent,/Try again with the passage hidden/);
 await click('next-stage');await answer('Hello 123 world');assert.match(doc.querySelector('.memory-shell').textContent,/Section completed/);await click('home');assert.match(doc.querySelector('.memory-library').textContent,/1 sections completed/);w.close();
});

test('book and chapter selections split on demand and resume the last practiced section',async()=>{
 const d=new JSDOM('<button id="memorizeNav"></button><button id="mobileMemorizeButton"></button><main id="modalBody"></main>',{url:'https://example.test'}),w=d.window,doc=w.document,requests=[];
 const controller=setupMemorization({canUse:()=>true,account:{getUser:()=>null},api:async path=>{requests.push(path);return path.endsWith('books.json')?{books:[{id:'JHN',name:'John',numberOfChapters:21}]}:{translation:{name:'Fixture'},chapter:{content:Array.from({length:6},(_,i)=>({type:'verse',number:i+1,content:['Fixture sentence.']}))}};},modal:(t,h)=>doc.querySelector('main').innerHTML=h,esc:s=>String(s??''),getCurrent:()=>({book:'JHN',chapter:1,verse:1,translation:'BSB'}),doc,win:w,storage:w.localStorage});
 const click=async a=>{doc.querySelector(`[data-memory="${a}"]`).click();await tick();await tick();};
 await controller.open();await click('add');const scope=doc.querySelector('#memoryScope');scope.value='book';scope.dispatchEvent(new w.Event('change'));assert.equal(doc.querySelector('#memoryChapter').disabled,true);doc.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));await tick();await tick();await click('practice');assert.equal(requests.some(p=>p.endsWith('/2.json')),false);await click('next-section');assert.match(doc.querySelector('.memory-heading').textContent,/Verses 6–6/);await click('home');await click('practice');assert.match(doc.querySelector('.memory-heading').textContent,/Verses 6–6/);await click('next-section');assert.equal(requests.at(-1),'BSB/JHN/2.json');w.close();
});

test('account changes during session lookup prevent a stale memorization write',async()=>{
 const d=new JSDOM('',{url:'https://example.test'});let user={id:'first'},release,hold=false,writes=0;
 const client={auth:{getSession:()=>hold?new Promise(r=>release=r):Promise.resolve({data:{session:{user,access_token:'fixture'}}})},from:()=>({select(){return this;},eq(){return this;},setHeader(){return this;},then(r){r({data:[]});}}),rpc(){writes++;throw Error('Stale request');}};
 const store=createMemoryStore({account:{getUser:()=>user,getClient:()=>client},storage:d.window.localStorage});await store.load();hold=true;const pending=store.save(fixture());await tick();user={id:'second'};store.clear();release({data:{session:{user:{id:'first'},access_token:'first-token'}}});await pending;assert.equal(writes,0);assert.equal(store.targets.length,0);d.window.close();
});

test('memorization rejects direct opens without verified beta access and cancels stale opens',async()=>{
 const d=new JSDOM('<button id="memorizeNav"></button><button id="mobileMemorizeButton"></button><dialog open><main id="modalBody"></main></dialog>',{url:'https://example.test'}),w=d.window,doc=w.document;
 let allowed=false,requests=0,opened=0,release;
 const controller=setupMemorization({canUse:()=>allowed,account:{getUser:()=>null},api:()=>{requests++;return new Promise(r=>release=r);},modal:(title,html)=>{opened++;doc.querySelector('main').innerHTML=html;},esc:String,getCurrent:()=>({translation:'BSB'}),doc,win:w,storage:w.localStorage});
 await controller.open();doc.querySelector('#memorizeNav').click();assert.equal(opened,0);assert.equal(requests,0);
 allowed=true;const pending=controller.open();await tick();assert.equal(opened,1);assert.equal(requests,1);
 doc.querySelector('dialog').close=()=>doc.querySelector('dialog').removeAttribute('open');
 allowed=false;doc.dispatchEvent(new w.CustomEvent('beta-access-changed'));release({books:[]});await pending;
 assert.equal(doc.querySelector('dialog').open,false);assert.equal(doc.querySelector('.memory-shell').textContent,'');assert.equal(w.localStorage.length,0);w.close();
});
test('disabling beta preserves saved device progress and blocks new writes',async()=>{
 const d=new JSDOM('',{url:'https://example.test'});let allowed=true;
 const store=createMemoryStore({account:{getUser:()=>null},storage:d.window.localStorage,canUse:()=>allowed});
 await store.load();await store.save(fixture());const saved=d.window.localStorage.getItem('exegetical-memory-guest');
 allowed=false;store.clear();await store.load();await assert.rejects(store.save({...fixture(),name:'Denied'}),/beta previews/);
 assert.equal(store.targets.length,0);assert.equal(d.window.localStorage.getItem('exegetical-memory-guest'),saved);
 allowed=true;await store.load();assert.equal(store.targets[0].name,'Fixture');d.window.close();
});
