import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFile} from 'node:fs/promises';
import {createPlanStore} from '../plan-store.js';
import {planCatalog,findPlan,planProgress,readPlanCache} from '../plan-catalog.js';
import {setupPlans} from '../plans.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const memory=()=>{const values=new Map();return {getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};};
function cloud(){
 const runs=[],rows=[];let failed=false,lost=false,lostQuit=false,pause=null,sequence=0;
 function client(getUser){return {
  from(table){const filters=[];return {select(){return this;},eq(k,v){filters.push([k,v]);return this;},then(resolve,reject){const data=(table==='reading_plan_runs'?runs:rows).filter(row=>filters.every(([k,v])=>row[k]===v));return Promise.resolve(failed?{error:{message:'Network unavailable'}}:{data:structuredClone(data)}).then(resolve,reject);}};},
  async rpc(name,args){
   const owner=getUser()?.id,wait=pause;pause=null;if(wait)await wait;
   if(failed)return {error:{message:'Network unavailable'}};
   if(name==='start_personal_reading_plan'){
    let row=runs.find(r=>r.owner_id===owner&&r.version_id===args.p_version_id);
    if(!row){row={id:owner+'-'+args.p_version_id+'-'+(++sequence),version_id:args.p_version_id,owner_id:owner,created_at:new Date().toISOString(),mode:'personal',is_active:true,activity_revision:0};runs.push(row);}
    return {data:[structuredClone(row)]};
   }
   if(name==='quit_personal_reading_plan'){
    const run=runs.find(r=>r.id===args.p_run_id&&r.owner_id===owner);
    if(!run)return {data:true};
    if(run.activity_revision!==args.p_revision)return {error:{code:'PT409',message:'Study changed on another device'}};
    runs.splice(runs.indexOf(run),1);
    for(let i=rows.length-1;i>=0;i--)if(rows[i].run_id===run.id)rows.splice(i,1);
    if(lostQuit){lostQuit=false;return {error:{message:'Quit response lost'}};}
    return {data:true};
   }
   const run=runs.find(r=>r.id===args.p_run_id&&r.owner_id===owner);if(!run)return {error:{message:'This study is unavailable'}};
   if(name==='set_personal_reading_plan_active'){
    if(run.activity_revision!==args.p_revision&&run.is_active!==args.p_active)return {error:{code:'PT409',message:'This plan changed on another device'}};
    if(run.is_active!==args.p_active){run.is_active=args.p_active;run.activity_revision++;if(!args.p_active)for(const entry of rows.filter(r=>r.run_id===run.id)){entry.completed=false;entry.revision++;}}
    if(lostQuit&&!args.p_active){lostQuit=false;return {error:{message:'Quit response lost'}};}
    return {data:[structuredClone(run)]};
   }
   if(!run.is_active&&args.p_completed)return {error:{code:'PT409',message:'Study was quit'}};
   let row=rows.find(r=>r.run_id===run.id&&r.session_number===args.p_session);
   if((row?.revision||0)!==args.p_revision)return {error:{code:'PT409',message:'This session changed on another device'}};
   if(!row){row={run_id:run.id,version_id:run.version_id,user_id:owner,session_number:args.p_session,revision:0};rows.push(row);}
   Object.assign(row,{reflection:args.p_reflection,completed:args.p_completed,revision:row.revision+1,updated_at:new Date().toISOString()});
   if(lost){lost=false;return {error:{message:'Response lost'}};}
   return {data:[structuredClone(row)]};
  }
 };}
 return {client,runs,rows,set failed(v){failed=v;},set lost(v){lost=v;},set lostQuit(v){lostQuit=v;},set pause(v){pause=v;}};
}
function signed(server,id='first',storage=memory()){
 let user={id};const account={getUser:()=>user,getClient:()=>client};const client=server.client(account.getUser);
 const store=createPlanStore({account,storage,delay:60000,online:()=>true});
 return {store,storage,account,setUser:id=>{user=id?{id}:null;}};
}

test('scripture plans retain reference schedules and progress follows actual session completion',()=>{
 assert.deepEqual(planCatalog.filter(p=>!p.retired&&p.kind==='Scripture reading plan').map(p=>p.sessions.length),[16,21,150]);
 for(const plan of planCatalog.filter(p=>p.kind==='Scripture reading plan'))for(const session of plan.sessions){assert.equal(session.devotional,null);assert.deepEqual(session.questions,[]);assert.ok(session.passages[0].chapter>0);}
 const p=planCatalog[0];assert.deepEqual(planProgress(p,{'mark-v1:1':{completed:true}}),{completed:1,total:16,percent:6,next:2,finished:false});
 assert.deepEqual(readPlanCache({format:1,runs:{unknown:{versionId:'unknown',startedAt:new Date().toISOString()}},entries:{}}),{runs:{},entries:{},pending:{},deletions:{}});
});

test('guest reflections and completion survive reload independently of account caches',async()=>{
 const storage=memory(),account={getUser:()=>null};let first=createPlanStore({account,storage,delay:60000});
 await first.load();first.update('mark-v1',1,{reflection:'A private reflection',completed:true});first.dispose();
 first=createPlanStore({account,storage,delay:60000});await first.load();assert.equal(first.entry('mark-v1',1).reflection,'A private reflection');assert.equal(planProgress(planCatalog[0],first.state.entries).next,2);assert.equal(first.status(),'Saved on this device');first.dispose();
});

test('signed-in progress syncs, repeated starts reuse one run and a second device resumes',async()=>{
 const server=cloud(),a=signed(server),b=signed(server);
 try{await a.store.load();a.store.start('mark-v1');a.store.start('mark-v1');a.store.update('mark-v1',1,{reflection:'Saved across devices',completed:true});await a.store.flush();assert.equal(server.runs.length,1);assert.equal(server.rows.length,1);assert.equal(a.store.status(),'Saved to your account');await b.store.load();assert.equal(b.store.entry('mark-v1',1).reflection,'Saved across devices');assert.equal(planProgress(planCatalog[0],b.store.state.entries).next,2);}finally{a.store.dispose();b.store.dispose();}
});

test('offline drafts retain their revision after reload and sync when the network returns',async()=>{
 const server=cloud(),storage=memory();let a=signed(server,'first',storage);
 await a.store.load();a.store.update('mark-v1',1,{reflection:'Original'});await a.store.flush();server.failed=true;
 a.store.update('mark-v1',1,{reflection:'Offline edit'});await a.store.flush();assert.match(a.store.status(),/Network unavailable/);a.store.dispose();a=signed(server,'first',storage);
 try{await a.store.load();assert.equal(a.store.entry('mark-v1',1).reflection,'Offline edit');assert.equal(a.store.state.pending['mark-v1:1'].baseRevision,1);server.failed=false;await a.store.flush();assert.equal(server.rows[0].reflection,'Offline edit');assert.equal(a.store.state.pending['mark-v1:1'],undefined);}finally{a.store.dispose();}
});

test('conflicting device edits stay intact until the reader chooses a copy',async()=>{
 const server=cloud(),a=signed(server),b=signed(server);
 try{
  await a.store.load();a.store.update('mark-v1',1,{reflection:'Original'});await a.store.flush();await b.store.load();
  a.store.update('mark-v1',1,{reflection:'First device edit'});b.store.update('mark-v1',1,{reflection:'Second device edit'});await a.store.flush();await b.store.flush();
  assert.equal(b.store.entry('mark-v1',1).reflection,'Second device edit');assert.equal(b.store.state.conflicts['mark-v1:1'].reflection,'First device edit');
  b.store.resolve('mark-v1',1,'device');await b.store.flush();assert.equal(server.rows[0].reflection,'Second device edit');
  a.store.update('mark-v1',1,{reflection:'Third edit'});await a.store.flush();assert.ok(a.store.state.conflicts['mark-v1:1']);a.store.resolve('mark-v1',1,'account');assert.equal(a.store.entry('mark-v1',1).reflection,'Second device edit');
 }finally{a.store.dispose();b.store.dispose();}
});

test('a lost save response retries idempotently without a false conflict',async()=>{
 const server=cloud(),a=signed(server);
 try{await a.store.load();a.store.update('mark-v1',1,{reflection:'Successfully stored'});server.lost=true;await a.store.flush();assert.match(a.store.status(),/Response lost/);await a.store.flush();assert.equal(server.rows.length,1);assert.equal(server.rows[0].revision,1);assert.equal(Object.keys(a.store.state.pending).length,0);assert.equal(Object.keys(a.store.state.conflicts).length,0);}finally{a.store.dispose();}
});

test('an edit made during an in-flight save is queued against the returned revision',async()=>{
 const server=cloud(),a=signed(server);
 try{await a.store.load();a.store.start('mark-v1');await a.store.flush();a.store.update('mark-v1',1,{reflection:'First'});let release;server.pause=new Promise(r=>{release=r;});const pending=a.store.flush();await tick();a.store.update('mark-v1',1,{reflection:'Latest'});release();await pending;await a.store.flush();assert.equal(server.rows[0].reflection,'Latest');assert.equal(server.rows[0].revision,2);assert.equal(Object.keys(a.store.state.pending).length,0);}finally{a.store.dispose();}
});

test('an old request cannot write another account’s cache or display its reflections',async()=>{
 const server=cloud(),a=signed(server);let release;
 try{await a.store.load();a.store.update('mark-v1',1,{reflection:'First account private'});server.pause=new Promise(r=>{release=r;});const pending=a.store.flush();await tick();a.setUser('second');await a.store.load();release();await pending;assert.equal(a.store.owner,'second');assert.equal(a.store.entry('mark-v1',1).reflection,'');assert.doesNotMatch(a.storage.getItem('exegetical-user-second-plans')||'',/First account private/);a.setUser(null);await a.store.load();assert.equal(a.store.entry('mark-v1',1).reflection,'');}finally{a.store.dispose();}
});

test('guest import is explicit, preserves the guest copy and does not overwrite an account plan',async()=>{
 const server=cloud(),storage=memory(),guest=createPlanStore({account:{getUser:()=>null},storage,delay:60000});await guest.load();guest.update('mark-v1',1,{reflection:'Guest Mark'});guest.update('john-v1',1,{reflection:'Guest John'});guest.dispose();
 const a=signed(server,'first',storage);
 try{await a.store.load();assert.equal(Object.keys(a.store.state.runs).length,0);assert.equal(a.store.guestAvailable(),true);a.store.update('mark-v1',1,{reflection:'Account Mark'});await a.store.flush();assert.equal(a.store.importGuest(),1);await a.store.flush();assert.equal(a.store.entry('mark-v1',1).reflection,'Account Mark');assert.equal(a.store.entry('john-v1',1).reflection,'Guest John');assert.match(storage.getItem('exegetical-plans'),/Guest Mark/);}finally{a.store.dispose();}
});

test('storage failures and oversized reflections are visible and do not claim successful saving',async()=>{
 const store=createPlanStore({account:{getUser:()=>null},storage:{getItem:()=>null,setItem(){throw Error('Quota');}},delay:60000});
 try{await store.load();store.update('mark-v1',1,{reflection:'Keep this safe'});assert.match(store.status(),/Could not save/);assert.throws(()=>store.update('mark-v1',1,{reflection:'x'.repeat(20001)}),/20,000/);assert.equal(store.entry('mark-v1',1).reflection,'Keep this safe');}finally{store.dispose();}
});

const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
async function ui(run,options={}){
 const dom=new JSDOM(html,{url:'https://example.test/'}),w=dom.window,d=w.document;w.scrollTo=()=>{};
 const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let opened=null;const controller=setupPlans({account:{getUser:()=>null},esc:escape,toast:()=>{},getTranslation:()=> 'BSB',openPassage:async ref=>{opened=ref;return true;},doc:d,win:w,storage:w.localStorage,...options});
 try{await run({w,d,controller,opened:()=>opened});}finally{controller.store.dispose();w.close();}
}

test('Plans starts with reading, advances to reflection, and completes one day at a time',async()=>{
 await ui(async({w,d,controller,opened})=>{
  d.getElementById('plansNav').click();assert.equal(d.querySelectorAll('.plan-card').length,8);
  d.querySelector('[data-plan-action="explore"][data-version="mark-v1"]').click();assert.equal(d.querySelectorAll('.plan-session-list li').length,16);
  d.querySelector('.plan-overview-start button').click();await tick();assert.equal(opened().book,'MRK');assert.equal(opened().chapter,1);assert.equal(d.getElementById('plansPage').hidden,true);assert.match(d.getElementById('returnToPlan').textContent,/private reflection/);assert.equal(d.getElementById('planReflection'),null);
  d.getElementById('returnToPlan').click();const editor=d.getElementById('planReflection');editor.focus();editor.value='<script>private reflection</script>';editor.dispatchEvent(new w.Event('input'));assert.equal(d.activeElement,editor);assert.equal(d.querySelector('#plansPage script'),null);
  d.querySelector('[data-plan-action="flow-back"]').click();await tick();assert.equal(d.getElementById('plansPage').hidden,true);d.getElementById('returnToPlan').click();assert.equal(d.getElementById('planReflection').value,'<script>private reflection</script>');
  d.getElementById('planComplete').click();assert.equal(controller.store.entry('mark-v1',1).completed,true);assert.match(d.querySelector('.plan-finished h1').textContent,/Day 1 complete/);assert.equal(opened().chapter,1);
  d.querySelector('[data-plan-action="session"]').click();await tick();assert.equal(opened().chapter,2);d.getElementById('returnToPlan').click();assert.match(d.querySelector('.plan-session-heading h1').textContent,/Mark 2/);d.querySelector('.plan-session-pagination button').click();assert.equal(d.querySelectorAll('.plan-session-list li').length,16);assert.match(d.querySelector('.plan-session-list li small').textContent,/Completed/);
  d.querySelector('.plan-breadcrumb button').click();assert.ok(d.querySelector('.plan-continue'));
 });
});

test('mobile Plans navigation opens a plan, returns to reading, and empty filters stay useful',async()=>{
 await ui(async({d})=>{
  d.getElementById('mobilePlansButton').click();assert.equal(d.getElementById('mobilePlansButton').getAttribute('aria-current'),'page');
  d.querySelector('[data-filter="finished"]').click();assert.match(d.querySelector('.plan-empty').textContent,/finished plans/);
  d.querySelector('.plan-empty button').click();assert.equal(d.querySelectorAll('.plan-card').length,8);
  d.getElementById('mobileReadButton').click();assert.equal(d.getElementById('plansPage').hidden,true);assert.equal(d.querySelector('.workspace').hidden,false);
 });
});

test('account changes clear a hidden reflection and unsynced sign-out can be cancelled',async()=>{
 const dom=new JSDOM(html,{url:'https://example.test/'}),w=dom.window,d=w.document;w.scrollTo=()=>{};w.confirm=()=>false;
 const server=cloud();let user={id:'first'};const account={getUser:()=>user,getClient:()=>client};const client=server.client(account.getUser);
 const controller=setupPlans({account,esc:s=>String(s??''),toast:()=>{},getTranslation:()=> 'BSB',openPassage:async()=>true,doc:d,win:w,storage:w.localStorage});
 try{
  await controller.store.load();controller.store.update('mark-v1',1,{reflection:'Private first-account writing'});
  d.getElementById('plansNav').click();d.querySelector('.plan-continue button').click();await tick();d.getElementById('returnToPlan').click();assert.equal(d.getElementById('planReflection').value,'Private first-account writing');
  assert.equal(d.dispatchEvent(new w.CustomEvent('study-before-signout',{cancelable:true})),false);
  d.getElementById('readNav').click();user={id:'second'};d.dispatchEvent(new w.CustomEvent('study-auth-changed'));assert.doesNotMatch(d.getElementById('plansPage').textContent,/Private first-account/);await tick();
  d.getElementById('plansNav').click();assert.doesNotMatch(d.getElementById('plansPage').textContent,/Private first-account/);assert.equal(controller.store.entry('mark-v1',1).reflection,'');
 }finally{controller.store.dispose();w.close();}
});

test('finishing a plan offers review and sessions can be marked incomplete again',async()=>{
 await ui(async({d,controller})=>{
  for(let number=1;number<=6;number++)controller.store.update('psalms-v1',number,{completed:true});
  d.getElementById('plansNav').click();d.querySelector('.plan-continue button').click();await tick();d.getElementById('returnToPlan').click();assert.match(d.querySelector('.plan-session-heading h1').textContent,/139/);
  d.getElementById('planComplete').click();assert.ok(d.querySelector('.plan-finished'));assert.equal(planProgress(findPlan('psalms-v1'),controller.store.state.entries).finished,true);
  d.querySelector('[data-plan-action="explore"]').click();d.querySelector('.plan-session-list li button').click();await tick();d.getElementById('returnToPlan').click();d.getElementById('planIncomplete').click();assert.equal(planProgress(findPlan('psalms-v1'),controller.store.state.entries).finished,false);
 });
});


test('guest quit removes all study data and starts as an untouched plan after reload',async()=>{
 const storage=memory(),account={getUser:()=>null};let a=createPlanStore({account,storage,delay:60000});
 try{await a.load();a.update('mark-v1',1,{reflection:'Delete this reflection',completed:true});a.quit('mark-v1');assert.equal(a.state.runs['mark-v1'],undefined);assert.equal(a.entry('mark-v1',1).reflection,'');assert.doesNotMatch(storage.getItem('exegetical-plans'),/Delete this reflection/);a.dispose();a=createPlanStore({account,storage,delay:60000});await a.load();a.start('mark-v1');assert.equal(planProgress(planCatalog[0],a.state.entries).next,1);assert.equal(a.entry('mark-v1',1).reflection,'');}finally{a.dispose();}
});
test('account quit deletes the run, completion and reflections and a restart gets a new run',async()=>{
 const server=cloud(),a=signed(server),b=signed(server);
 try{await a.store.load();a.store.update('mark-v1',1,{completed:true,reflection:'Delete all'});await a.store.flush();await b.store.load();const old=server.runs[0].id;a.store.quit('mark-v1');await a.store.flush();assert.equal(server.runs.length,0);assert.equal(server.rows.length,0);await b.store.load();assert.equal(b.store.state.runs['mark-v1'],undefined);assert.equal(b.store.entry('mark-v1',1).reflection,'');a.store.start('mark-v1');await a.store.flush();assert.notEqual(server.runs[0].id,old);assert.equal(a.store.entry('mark-v1',1).reflection,'');}finally{a.store.dispose();b.store.dispose();}
});
test('offline quit persists only a deletion marker and syncs after reload',async()=>{
 const server=cloud(),storage=memory();let a=signed(server,'first',storage);
 try{await a.store.load();a.store.update('mark-v1',1,{completed:true,reflection:'Gone locally'});await a.store.flush();server.failed=true;a.store.quit('mark-v1');await a.store.flush();assert.doesNotMatch(storage.getItem('exegetical-user-first-plans'),/Gone locally/);assert.throws(()=>a.store.start('mark-v1'),/finish quitting/);a.store.dispose();a=signed(server,'first',storage);await a.store.load();assert.equal(a.store.entry('mark-v1',1).reflection,'');server.failed=false;await a.store.load();assert.equal(server.runs.length,0);assert.equal(a.store.hasPending(),false);}finally{a.store.dispose();}
});
test('lost delete responses retry idempotently',async()=>{
 const server=cloud(),a=signed(server);
 try{await a.store.load();a.store.update('mark-v1',1,{reflection:'Gone'});await a.store.flush();server.lostQuit=true;a.store.quit('mark-v1');await a.store.flush();assert.match(a.store.status(),/Quit response lost/);await a.store.flush();assert.equal(a.store.hasPending(),false);assert.equal(server.runs.length,0);assert.equal(server.rows.length,0);}finally{a.store.dispose();}
});
test('quit during an in-flight run creation deletes the returned run',async()=>{
 const server=cloud(),a=signed(server);let release;
 try{await a.store.load();a.store.update('mark-v1',1,{reflection:'Never restore'});server.pause=new Promise(r=>release=r);const request=a.store.flush();await tick();a.store.quit('mark-v1');release();await request;await a.store.flush();assert.equal(server.runs.length,0);assert.equal(server.rows.length,0);assert.equal(a.store.entry('mark-v1',1).reflection,'');}finally{a.store.dispose();}
});
test('quit during an in-flight reflection save never restores the returned reflection',async()=>{
 const server=cloud(),a=signed(server);let release;
 try{await a.store.load();a.store.start('mark-v1');await a.store.flush();a.store.update('mark-v1',1,{reflection:'Do not restore'});server.pause=new Promise(r=>release=r);const request=a.store.flush();await tick();a.store.quit('mark-v1');release();await request;await a.store.flush();assert.equal(a.store.entry('mark-v1',1).reflection,'');assert.equal(server.rows.length,0);assert.equal(server.runs.length,0);}finally{a.store.dispose();}
});
test('a stale device cannot recreate deleted study progress',async()=>{
 const server=cloud(),a=signed(server),b=signed(server);
 try{await a.store.load();a.store.update('mark-v1',1,{reflection:'Old'});await a.store.flush();await b.store.load();a.store.quit('mark-v1');await a.store.flush();b.store.update('mark-v1',1,{reflection:'Stale edit'});await b.store.flush();assert.equal(server.runs.length,0);assert.equal(server.rows.length,0);assert.equal(b.store.state.runs['mark-v1'],undefined);assert.equal(b.store.entry('mark-v1',1).reflection,'');}finally{a.store.dispose();b.store.dispose();}
});
test('a new run on another device does not inherit old pending reflections',async()=>{
 const server=cloud(),a=signed(server),b=signed(server);
 try{await a.store.load();a.store.update('mark-v1',1,{reflection:'Old private note'});await a.store.flush();await b.store.load();b.store.update('mark-v1',1,{reflection:'Stale pending note'});a.store.quit('mark-v1');await a.store.flush();a.store.start('mark-v1');await a.store.flush();await b.store.load();assert.equal(b.store.entry('mark-v1',1).reflection,'');assert.equal(Object.keys(b.store.state.pending).length,0);}finally{a.store.dispose();b.store.dispose();}
});
test('quitting one study does not alter another study or another account',async()=>{
 const server=cloud(),a=signed(server),b=signed(server,'second');
 try{await a.store.load();await b.store.load();a.store.update('mark-v1',1,{reflection:'Delete'});a.store.update('john-v1',1,{reflection:'Keep John'});b.store.update('mark-v1',1,{reflection:'Keep second account'});await a.store.flush();await b.store.flush();a.store.quit('mark-v1');await a.store.flush();assert.equal(a.store.entry('john-v1',1).reflection,'Keep John');await b.store.load();assert.equal(b.store.entry('mark-v1',1).reflection,'Keep second account');}finally{a.store.dispose();b.store.dispose();}
});
test('quit is cancelable and afterward the card has no progress or restart state',async()=>{
 await ui(async({w,d,controller})=>{
  controller.store.update('mark-v1',1,{completed:true,reflection:'Delete this'});d.getElementById('plansNav').click();d.querySelector('.plan-continue button').click();await tick();d.getElementById('returnToPlan').click();d.querySelector('[data-plan-action="quit"]').click();assert.match(d.querySelector('.plan-quit-confirm').textContent,/permanently deletes/);d.querySelector('[data-plan-action="cancel-quit"]').click();assert.equal(d.getElementById('planReflection').value,'');assert.equal(controller.store.entry('mark-v1',1).reflection,'Delete this');d.querySelector('[data-plan-action="quit"]').click();d.querySelector('[data-plan-action="confirm-quit"]').click();
  const card=d.querySelector('.plan-card [data-version="mark-v1"]').closest('.plan-card');assert.equal(card.querySelector('progress'),null);assert.match(card.textContent,/Explore plan/);assert.doesNotMatch(card.textContent,/Resume|Start again|0 of/);assert.equal(d.querySelector('.plans-catalog-foot'),null);assert.equal(controller.store.entry('mark-v1',1).reflection,'');
  card.querySelector('button').click();assert.equal(d.querySelector('.plan-overview-start progress'),null);assert.match(d.querySelector('.plan-overview-start button').textContent,/Start on my own →/);d.querySelector('.plan-overview-start button').click();await tick();d.getElementById('returnToPlan').click();assert.match(d.querySelector('.plan-session-heading').textContent,/Mark 1/);assert.equal(d.getElementById('planReflection').value,'');
 });
});
test('old inactive cache records are discarded along with reflections',()=>{
 const cache=readPlanCache({format:1,runs:{'mark-v1':{versionId:'mark-v1',startedAt:new Date().toISOString(),id:'old-run',active:false,activityRevision:2}},entries:{'mark-v1:1':{versionId:'mark-v1',session:1,completed:false,reflection:'Remove old quit notes',revision:1}}});assert.equal(cache.runs['mark-v1'],undefined);assert.equal(Object.keys(cache.entries).length,0);assert.deepEqual(cache.deletions['mark-v1'],{runId:'old-run',baseRevision:2});
});

test('a changed study revision can be retried without reviving its local content',async()=>{
 const server=cloud(),a=signed(server);
 try{await a.store.load();a.store.update('mark-v1',1,{reflection:'Delete me'});await a.store.flush();server.runs[0].activity_revision++;a.store.quit('mark-v1');await a.store.flush();assert.match(a.store.status(),/changed/);assert.equal(a.store.entry('mark-v1',1).reflection,'');await a.store.flush();assert.equal(server.runs.length,0);assert.equal(a.store.hasPending(),false);}finally{a.store.dispose();}
});
test('an in-flight quit cannot change another account cache',async()=>{
 const server=cloud(),a=signed(server);let release;
 try{await a.store.load();a.store.update('mark-v1',1,{reflection:'First account'});await a.store.flush();a.store.quit('mark-v1');server.pause=new Promise(r=>release=r);const request=a.store.flush();await tick();a.setUser('second');await a.store.load();release();await request;assert.equal(a.store.owner,'second');assert.equal(Object.keys(a.store.state.runs).length,0);assert.equal(a.store.entry('mark-v1',1).reflection,'');assert.doesNotMatch(a.storage.getItem('exegetical-user-second-plans')||'',/First account/);}finally{a.store.dispose();}
});

test('account cursor survives same-device sync, stays isolated and is deleted on quit',async()=>{
 const server=cloud(),storage=memory();let a=signed(server,'first',storage);
 try{await a.store.load();a.store.start('mark-v1');a.store.setCursor('mark-v1',1,'reflection',true);await a.store.flush();a.store.dispose();a=signed(server,'first',storage);await a.store.load();assert.deepEqual(a.store.state.runs['mark-v1'].cursor,{session:1,stepId:'reflection',active:true});a.setUser('second');await a.store.load();assert.equal(a.store.state.runs['mark-v1'],undefined);a.setUser('first');await a.store.load();a.store.quit('mark-v1');await a.store.flush();assert.doesNotMatch(storage.getItem('exegetical-user-first-plans'),/reflection/);}finally{a.store.dispose();}
});

test('Plans combines shared studies and personal plans without a redundant landing page',async()=>{
 await ui(async({d})=>{
  d.getElementById('plansNav').click();
  assert.equal(d.querySelector('[data-plan-action="community"]'),null);
  assert.match(d.querySelector('#appStudyHome').textContent,/Sign in to join/);
  assert.equal(d.querySelectorAll('.plan-card').length,8);
  d.querySelector('[data-filter="started"]').click();
  assert.ok(d.querySelector('#appStudyTitle'));
  assert.match(d.querySelector('#plansPage').textContent,/A fresh beginning/);
 });
});

test('released Plans stay visible and preserve private writing across beta preference changes',async()=>{
 await ui(async({w,d,controller})=>{
  assert.equal(d.getElementById('plansNav').hidden,false);assert.equal(d.getElementById('mobilePlansButton').hidden,false);
  d.getElementById('plansNav').click();d.querySelector('[data-version="mark-v1"]').click();d.querySelector('.plan-overview-start [data-plan-action="session"]').click();await tick();d.getElementById('returnToPlan').click();
  const input=d.getElementById('planReflection');input.value='Released plan writing';input.dispatchEvent(new w.Event('input',{bubbles:true}));
  const disable=new w.CustomEvent('beta-before-disable',{cancelable:true});assert.equal(d.dispatchEvent(disable),true);d.dispatchEvent(new w.CustomEvent('beta-access-changed'));await tick();
  assert.equal(d.getElementById('planReflection'),input);assert.equal(input.value,'Released plan writing');assert.equal(controller.store.entry('mark-v1',1).reflection,input.value);
 });
});
