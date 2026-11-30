import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {planCatalog,findPlan,planProgress,readPlanCache} from '../plan-catalog.js';
import {devotionalPlans} from '../devotional-plans.js';
import {sessionFlow} from '../plan-flow.js';
import {setupPlans} from '../plans.js';
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function ui(run){
 const dom=new JSDOM(html,{url:'https://example.test/'}),w=dom.window,d=w.document;w.scrollTo=()=>{};const opened=[],toasts=[];
 const controller=setupPlans({account:{getUser:()=>null},esc,toast:v=>toasts.push(v),getTranslation:()=> 'ESV',openPassage:async p=>{opened.push(p);return true;},doc:d,win:w,storage:w.localStorage});
 try{await tick();await run({w,d,controller,opened,toasts});}finally{controller.store.dispose();w.close();}
}

test('five attributed devotional plans contain 155 complete sourced readings and valid ordered steps',()=>{
 assert.equal(devotionalPlans.length,5);assert.equal(devotionalPlans.reduce((n,p)=>n+p.sessions.length,0),155);
 const versions=new Set();
 for(const plan of planCatalog){assert.ok(!versions.has(plan.versionId));versions.add(plan.versionId);}
 for(const plan of devotionalPlans){
  assert.equal(plan.sessions.length,31);assert.match(plan.author,/Spurgeon|Murray/);assert.match(plan.credits,/Public-domain/);
  for(const [i,item]of plan.sessions.entries()){
   assert.equal(item.number,i+1);assert.ok(item.devotional.length>500);assert.doesNotMatch(item.devotional,/<[^>]+>|Go To (?:Morning|Evening) Reading|VIEWNAME|CCEL Staff/);
   assert.match(item.sourceUrl,/^https:\/\/ccel\.org\/ccel\//);assert.ok(item.sourceLabel);assert.deepEqual(item.questions,[]);
   const flow=sessionFlow(item);assert.equal(flow[0].type,'devotional');assert.equal(flow.at(-1).type,'reflection');assert.equal(flow.filter(s=>s.type==='passage').length,item.passages.length);
   for(const p of item.passages){assert.match(p.book,/^[A-Z0-9]{3}$/);assert.ok(p.bookName);assert.ok(p.chapter>0);if(p.verse)assert.ok(p.endVerse>=p.verse);}
  }
 }
 assert.match(devotionalPlans[0].sessions[0].devotional,/Israel’s weary wanderings were all over/);
 assert.match(devotionalPlans[0].sessions[2].devotional,/My God, I am thine/); // Poetry is retained.
 assert.match(devotionalPlans[0].sessions[30].sourceLabel,/January 31/);
 assert.match(findPlan('murray-waiting-v1').sessions[30].devotional,/He only is my rock/);
 assert.equal(findPlan('murray-waiting-v1').sessions[30].passages[0].book,'PSA');
 assert.equal(findPlan('murray-working-v1').sessions[5].passages[0].chapter,4);
 assert.deepEqual(findPlan('murray-working-v1').sessions[0].passages.map(p=>p.chapter),[40,64]);
 assert.equal(findPlan('murray-working-v1').sessions[6].passages.length,2); // Both opening quotations.
});

test('Psalms has exactly chapters 1–150 while the old seven-day edition keeps its identity and notes',()=>{
 const plan=findPlan('psalms-v2'),old=findPlan('psalms-v1');
 assert.equal(plan.sessions.length,150);assert.equal(old.retired,true);
 assert.deepEqual(plan.sessions.map(s=>s.passages[0].chapter),Array.from({length:150},(_,i)=>i+1));
 assert.deepEqual(old.sessions.map(s=>s.passages[0].chapter),[1,8,23,46,51,103,139]);
 const cache=readPlanCache({format:1,runs:{'psalms-v1':{versionId:'psalms-v1',startedAt:new Date().toISOString()}},entries:{'psalms-v1:3':{versionId:'psalms-v1',session:3,reflection:'My Psalm 23 reflection',completed:true,revision:1}}});
 assert.equal(cache.entries['psalms-v1:3'].reflection,'My Psalm 23 reflection');assert.equal(planProgress(old,cache.entries).completed,1);assert.equal(planProgress(plan,cache.entries).completed,0);
});

test('devotional day opens original prose, then scripture, then private reflection without premature completion',async()=>{
 await ui(async({d,w,controller,opened,toasts})=>{
  d.getElementById('plansNav').click();d.querySelector('[data-kind="devotional"]').click();assert.equal(d.querySelectorAll('.plan-card').length,5);assert.doesNotMatch(d.querySelector('.plan-card-cover').textContent,/THE BOOK OF/);
  d.querySelector('[data-plan-action="explore"][data-version="spurgeon-morning-v1"]').click();assert.match(d.querySelector('.plan-sample').textContent,/Israel’s weary wanderings/);assert.equal(controller.store.state.runs['spurgeon-morning-v1'],undefined);d.querySelector('.plan-overview-start button').click();await tick();
  assert.equal(opened.length,0);assert.match(d.querySelector('.plan-devotional').textContent,/Israel’s weary wanderings/);assert.match(d.querySelector('.plan-devotional-byline').textContent,/Spurgeon/);
  assert.equal(d.querySelector('.plan-source a').href,'https://ccel.org/ccel/spurgeon/morneve.d0101am.html');assert.equal(d.querySelectorAll('.plan-flow-steps li').length,3);
  d.getElementById('planComplete').click();await tick();assert.equal(opened[0].book,'JOS');assert.equal(opened[0].verse,12);assert.equal(d.getElementById('plansPage').hidden,true);
  d.dispatchEvent(new w.CustomEvent('study-before-navigate',{cancelable:true,detail:{book:'JOS',chapter:6,verse:1}}));await tick();
  assert.ok(d.getElementById('planReflection'));assert.equal(controller.store.entry('spurgeon-morning-v1',1).completed,false);
  d.getElementById('planComplete').click();await tick();assert.equal(controller.store.entry('spurgeon-morning-v1',1).completed,true);assert.match(d.querySelector('#plansPage h1').textContent,/Day 1 complete/);assert.deepEqual(toasts,[]);
 });
});

test('long plans paginate through day 150 and existing seven-day studies remain visible only to their readers',async()=>{
 await ui(async({d,controller})=>{
  d.getElementById('plansNav').click();assert.equal(d.querySelector('[data-plan-action="explore"][data-version="psalms-v1"]'),null);
  d.querySelector('[data-plan-action="explore"][data-version="psalms-v2"]').click();assert.equal(d.querySelectorAll('.plan-session-list li').length,30);
  for(let i=0;i<4;i++)d.querySelector('[data-plan-action="days"]:last-child').click();
  assert.match(d.querySelector('.plan-days-pagination').textContent,/121–150/);assert.equal(d.querySelector('.plan-session-list li:last-child button').dataset.session,'150');
  d.querySelector('.plan-session-list li:last-child button').click();await tick();d.getElementById('planReadingDismiss').click();
  assert.equal(controller.store.state.runs['psalms-v2'].cursor.session,150);
  controller.store.update('psalms-v1',3,{reflection:'Saved at Psalm 23'});d.getElementById('plansNav').click();d.querySelector('[data-plan-action="explore"]').click();d.querySelector('[data-plan-action="catalog"]').click();d.querySelector('[data-filter="started"]').click();
  assert.ok(d.querySelector('.plan-card [data-version="psalms-v1"]'));assert.equal(controller.store.entry('psalms-v1',3).reflection,'Saved at Psalm 23');
 });
});

test('database seed exactly mirrors all new bundled versions without modifying published studies or user data',async()=>{
 const sql=await readFile(new URL('../supabase/migrations/20261130214016_devotional_library_and_full_psalms.sql',import.meta.url),'utf8');
 const payload=JSON.parse(sql.split('$devotional_catalog$')[1]);
 assert.deepEqual(payload,planCatalog.filter(p=>p.versionId==='psalms-v2'||p.kind==='Classic devotional'));
 assert.doesNotMatch(sql,/delete from|update public\.reading_plan_(?:runs|progress|sessions)|disable trigger/i);
 assert.equal(payload.reduce((n,p)=>n+p.sessions.length,0),305);
 const manifest=JSON.parse(await readFile(new URL('../docs/devotional-sources.json',import.meta.url),'utf8'));assert.equal(manifest.sources.length,4);for(const source of manifest.sources)assert.match(source.sha256,/^[a-f0-9]{64}$/);
});
