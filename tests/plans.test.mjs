import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFile} from 'node:fs/promises';
import {createPlanStore} from '../plan-store.js';
import {planCatalog,planProgress,readPlanCache} from '../plan-catalog.js';
import {setupPlans} from '../plans.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const memory=()=>{const values=new Map();return {getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};};
function cloud(){
 const runs=[],rows=[];let failed=false,lost=false,lostQuit=false,pause=null;
 function client(getUser){return {
  from(table){const filters=[];return {select(){return this;},eq(k,v){filters.push([k,v]);return this;},then(resolve,reject){const data=(table==='reading_plan_runs'?runs:rows).filter(row=>filters.every(([k,v])=>row[k]===v));return Promise.resolve(failed?{error:{message:'Network unavailable'}}:{data:structuredClone(data)}).then(resolve,reject);}};},
  async rpc(name,args){
   const owner=getUser()?.id,wait=pause;pause=null;if(wait)await wait;
   if(failed)return {error:{message:'Network unavailable'}};
   if(name==='start_personal_reading_plan'){
    let row=runs.find(r=>r.owner_id===owner&&r.version_id===args.p_version_id);
    if(!row){row={id:owner+'-'+args.p_version_id,version_id:args.p_version_id,owner_id:owner,created_at:new Date().toISOString(),mode:'personal',is_active:true,activity_revision:0};runs.push(row);}
    return {data:[structuredClone(row)]};
   }
   const run=runs.find(r=>r.id===args.p_run_id&&r.owner_id===owner);if(!run)return {error:{message:'This study is unavailable'}};
   if(name==='set_personal_reading_plan_active'){
    if(run.activity_revision!==args.p_revision&&run.is_active!==args.p_active)return {error:{code:'40001',message:'This plan changed on another device'}};
    if(run.is_active!==args.p_active){run.is_active=args.p_active;run.activity_revision++;if(!args.p_active)for(const entry of rows.filter(r=>r.run_id===run.id)){entry.completed=false;entry.revision++;}}
    if(lostQuit&&!args.p_active){lostQuit=false;return {error:{message:'Quit response lost'}};}
    return {data:[structuredClone(run)]};
   }
   if(!run.is_active&&args.p_completed)return {error:{code:'40001',message:'Study was quit'}};
   let row=rows.find(r=>r.run_id===run.id&&r.session_number===args.p_session);
   if((row?.revision||0)!==args.p_revision)return {error:{code:'40001',message:'This session changed on another device'}};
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

test('plans contain only reference schedules and progress follows actual session completion',()=>{
 assert.deepEqual(planCatalog.map(p=>p.sessions.length),[16,21,7]);
 for(const plan of planCatalog)for(const session of plan.sessions){assert.equal(session.devotional,null);assert.deepEqual(session.questions,[]);assert.ok(session.passages[0].chapter>0);}
 const p=planCatalog[0];assert.deepEqual(planProgress(p,{'mark-v1:1':{completed:true}}),{completed:1,total:16,percent:6,next:2,finished:false});
 assert.deepEqual(readPlanCache({format:1,runs:{unknown:{versionId:'unknown',startedAt:new Date().toISOString()}},entries:{}}),{runs:{},entries:{},pending:{}});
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
async function ui(run){
 const dom=new JSDOM(html,{url:'https://example.test/'}),w=dom.window,d=w.document;w.scrollTo=()=>{};
 const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let opened=null;const controller=setupPlans({account:{getUser:()=>null},esc:escape,toast:()=>{},getTranslation:()=> 'BSB',openPassage:async ref=>{opened=ref;return true;},doc:d,win:w,storage:w.localStorage});
 try{await run({w,d,controller,opened:()=>opened});}finally{controller.store.dispose();w.close();}
}

test('Plans connects catalog, overview, session list, reader return and completion without losing a draft',async()=>{
 await ui(async({w,d,controller,opened})=>{
  d.getElementById('plansNav').click();assert.equal(d.getElementById('plansPage').hidden,false);assert.equal(d.querySelector('.workspace').hidden,true);assert.equal(d.querySelectorAll('.plan-card').length,3);
  d.querySelector('[data-plan-action="explore"][data-version="mark-v1"]').click();assert.equal(d.querySelectorAll('.plan-session-list li').length,16);
  d.querySelector('.plan-overview-start button').click();assert.match(d.querySelector('h1[tabindex]').textContent,/Mark 1/);
  const editor=d.getElementById('planReflection');editor.focus();editor.value='<script>private reflection</script>';editor.dispatchEvent(new w.Event('input'));assert.equal(d.activeElement,editor);assert.equal(d.querySelector('#plansPage script'),null);
  d.querySelector('[data-plan-action="passage"]').click();await tick();assert.equal(opened().book,'MRK');assert.equal(d.getElementById('plansPage').hidden,true);assert.equal(d.getElementById('planReadingBar').hidden,false);
  d.getElementById('returnToPlan').click();assert.equal(d.getElementById('planReflection').value,'<script>private reflection</script>');
  d.getElementById('planComplete').click();assert.equal(controller.store.entry('mark-v1',1).completed,true);assert.match(d.querySelector('.plan-session-heading h1').textContent,/Mark 2/);
  d.querySelector('.plan-session-pagination [data-plan-action="explore"]').click();assert.equal(d.querySelectorAll('.plan-session-list li').length,16);assert.match(d.querySelector('.plan-session-list li small').textContent,/Completed/);
  d.querySelector('.plan-breadcrumb button').click();assert.ok(d.querySelector('.plan-continue'));
 });
});

test('mobile Plans navigation opens a plan, returns to reading, and empty filters stay useful',async()=>{
 await ui(async({d})=>{
  d.getElementById('mobilePlansButton').click();assert.equal(d.getElementById('mobilePlansButton').getAttribute('aria-current'),'page');
  d.querySelector('[data-filter="finished"]').click();assert.match(d.querySelector('.plan-empty').textContent,/finished plans/);
  d.querySelector('.plan-empty button').click();assert.equal(d.querySelectorAll('.plan-card').length,3);
  d.getElementById('mobileReadButton').click();assert.equal(d.getElementById('plansPage').hidden,true);assert.equal(d.querySelector('.workspace').hidden,false);
 });
});

test('account changes clear a hidden reflection and unsynced sign-out can be cancelled',async()=>{
 const dom=new JSDOM(html,{url:'https://example.test/'}),w=dom.window,d=w.document;w.scrollTo=()=>{};w.confirm=()=>false;
 const server=cloud();let user={id:'first'};const account={getUser:()=>user,getClient:()=>client};const client=server.client(account.getUser);
 const controller=setupPlans({account,esc:s=>String(s??''),toast:()=>{},getTranslation:()=> 'BSB',openPassage:async()=>true,doc:d,win:w,storage:w.localStorage});
 try{
  await controller.store.load();controller.store.update('mark-v1',1,{reflection:'Private first-account writing'});
  d.getElementById('plansNav').click();d.querySelector('.plan-continue button').click();assert.equal(d.getElementById('planReflection').value,'Private first-account writing');
  assert.equal(d.dispatchEvent(new w.CustomEvent('study-before-signout',{cancelable:true})),false);
  d.getElementById('readNav').click();user={id:'second'};d.dispatchEvent(new w.CustomEvent('study-auth-changed'));assert.doesNotMatch(d.getElementById('plansPage').textContent,/Private first-account/);await tick();
  d.getElementById('plansNav').click();assert.doesNotMatch(d.getElementById('plansPage').textContent,/Private first-account/);assert.equal(controller.store.entry('mark-v1',1).reflection,'');
 }finally{controller.store.dispose();w.close();}
});

test('finishing a plan offers review and sessions can be marked incomplete again',async()=>{
 await ui(async({d,controller})=>{
  for(let number=1;number<=6;number++)controller.store.update('psalms-v1',number,{completed:true});
  d.getElementById('plansNav').click();d.querySelector('.plan-continue button').click();assert.match(d.querySelector('.plan-session-heading h1').textContent,/139/);
  d.getElementById('planComplete').click();assert.ok(d.querySelector('.plan-finished'));assert.equal(planProgress(planCatalog[2],controller.store.state.entries).finished,true);
  d.querySelector('[data-plan-action="explore"]').click();d.querySelector('.plan-session-list li button').click();d.getElementById('planIncomplete').click();assert.equal(planProgress(planCatalog[2],controller.store.state.entries).finished,false);
 });
});

test('quitting resets guest completion while retaining reflections across reload',async()=>{
 const storage=memory(),account={getUser:()=>null};let a=createPlanStore({account,storage,delay:60000});
 try{await a.load();a.update('mark-v1',1,{reflection:'Keep this',completed:true});a.quit('mark-v1');assert.equal(a.state.runs['mark-v1'].active,false);assert.equal(a.hasPending(),false);assert.throws(()=>a.update('mark-v1',1,{reflection:'Stale editor'}),/Resume/);a.dispose();a=createPlanStore({account,storage,delay:60000});await a.load();assert.equal(a.state.runs['mark-v1'].active,false);a.start('mark-v1');assert.equal(a.entry('mark-v1',1).reflection,'Keep this');assert.equal(a.entry('mark-v1',1).completed,false);assert.equal(planProgress(planCatalog[0],a.state.entries).next,1);assert.equal(a.state.runs['mark-v1'].active,true);}finally{a.dispose();}
});

test('quit and resume statuses sync across devices without deleting session records',async()=>{
 const server=cloud(),a=signed(server),b=signed(server);
 try{await a.store.load();a.store.update('mark-v1',1,{completed:true,reflection:'Private note'});await a.store.flush();a.store.quit('mark-v1');assert.equal(a.store.hasPending(),true);await a.store.flush();assert.equal(a.store.hasPending(),false);await b.store.load();assert.equal(b.store.state.runs['mark-v1'].active,false);assert.equal(b.store.entry('mark-v1',1).reflection,'Private note');b.store.start('mark-v1');await b.store.flush();await a.store.load();assert.equal(a.store.state.runs['mark-v1'].active,true);assert.equal(server.rows.length,1);assert.equal(a.store.entry('mark-v1',1).completed,false);assert.equal(planProgress(planCatalog[0],a.store.state.entries).next,1);}finally{a.store.dispose();b.store.dispose();}
});

test('offline quit survives reload and syncs after reconnection',async()=>{
 const server=cloud(),storage=memory();let a=signed(server,'first',storage);
 try{await a.store.load();a.store.start('mark-v1');await a.store.flush();server.failed=true;a.store.quit('mark-v1');await a.store.flush();a.store.dispose();a=signed(server,'first',storage);await a.store.load();assert.equal(a.store.state.runs['mark-v1'].active,false);assert.equal(a.store.state.runs['mark-v1'].pendingActivity.active,false);server.failed=false;await a.store.load();assert.equal(server.runs[0].is_active,false);assert.equal(a.store.hasPending(),false);}finally{a.store.dispose();}
});

test('stale lifecycle writes follow the newer account status and preserve drafts',async()=>{
 const server=cloud(),a=signed(server),b=signed(server);
 try{await a.store.load();a.store.start('mark-v1');await a.store.flush();await b.store.load();a.store.quit('mark-v1');await a.store.flush();a.store.start('mark-v1');await a.store.flush();b.store.update('mark-v1',1,{reflection:'Unsynced but preserved'});b.store.quit('mark-v1');await b.store.flush();assert.equal(b.store.state.runs['mark-v1'].active,true);assert.match(b.store.state.error,/another device/);assert.equal(server.rows[0].reflection,'Unsynced but preserved');}finally{a.store.dispose();b.store.dispose();}
});

test('quit during an in-flight start syncs the final inactive state',async()=>{
 const server=cloud(),a=signed(server);let release;
 try{await a.store.load();a.store.start('mark-v1');server.pause=new Promise(r=>{release=r;});const pending=a.store.flush();await tick();a.store.quit('mark-v1');release();await pending;await a.store.flush();assert.equal(server.runs[0].is_active,false);assert.equal(a.store.hasPending(),false);}finally{a.store.dispose();}
});

test('Available studies excludes active plans, quitting is cancelable and clears the reader return',async()=>{
 await ui(async({w,d,controller})=>{
  d.getElementById('plansNav').click();d.querySelector('[data-plan-action="explore"][data-version="mark-v1"]').click();d.querySelector('.plan-overview-start [data-plan-action="session"]').click();
  const editor=d.getElementById('planReflection');editor.value='Saved reflection';editor.dispatchEvent(new w.Event('input'));
  d.querySelector('[data-plan-action="passage"]').click();await tick();d.getElementById('returnToPlan').click();d.querySelector('[data-plan-action="quit"]').click();assert.match(d.querySelector('.plan-quit-confirm').textContent,/reflections will be kept/);
  d.querySelector('[data-plan-action="cancel-quit"]').click();assert.equal(d.getElementById('planReflection').value,'Saved reflection');assert.equal(controller.store.state.runs['mark-v1'].active,true);
  d.querySelector('.plan-breadcrumb button').click();d.querySelector('.plan-breadcrumb button').click();assert.equal(d.querySelectorAll('.plan-card').length,2);assert.equal(d.querySelector('.plan-card [data-version="mark-v1"]'),null);
  d.querySelector('[data-filter="started"]').click();assert.equal(d.querySelectorAll('.plan-card').length,1);d.querySelector('.plan-card-open').click();d.querySelector('[data-plan-action="quit"]').click();d.querySelector('[data-plan-action="confirm-quit"]').click();
  assert.equal(d.getElementById('planReadingBar').hidden,true);assert.equal(d.querySelectorAll('.plan-card').length,3);assert.match(d.querySelector('.plan-card [data-version="mark-v1"]').textContent,/Start again/);assert.equal(controller.store.entry('mark-v1',1).reflection,'Saved reflection');assert.equal(d.querySelector('.plan-continue'),null);
  d.querySelector('.plan-card [data-version="mark-v1"]').click();d.querySelector('.plan-overview-start [data-plan-action="session"]').click();assert.equal(d.getElementById('planReflection').value,'Saved reflection');assert.equal(controller.store.state.runs['mark-v1'].active,true);
 });
});

test('completed plans return to Available studies and remain in Completed',async()=>{
 await ui(async({d,controller})=>{
  for(let n=1;n<=7;n++)controller.store.update('psalms-v1',n,{completed:true});
  d.getElementById('plansNav').click();assert.ok(d.querySelector('.plan-card [data-version="psalms-v1"]'));d.querySelector('[data-filter="finished"]').click();assert.equal(d.querySelectorAll('.plan-card').length,1);d.querySelector('[data-filter="started"]').click();assert.equal(d.querySelectorAll('.plan-card').length,0);
 });
});

test('existing plan edits still require beta access and completed account loading',async()=>{
 let enabled=true;const store=createPlanStore({account:{getUser:()=>null},storage:memory(),delay:60000,canUse:()=>enabled});
 try{await store.load();store.start('mark-v1');enabled=false;assert.throws(()=>store.update('mark-v1',1,{reflection:'Blocked'}),/Beta/);assert.throws(()=>store.quit('mark-v1'),/Beta/);enabled=true;store.state.loading=true;assert.throws(()=>store.update('mark-v1',1,{reflection:'Blocked'}),/loading/);assert.equal(store.entry('mark-v1',1).reflection,'');}finally{store.dispose();}
});

test('restarting waits until an in-flight quit has synced',async()=>{
 const server=cloud(),a=signed(server);let release;
 try{await a.store.load();a.store.start('mark-v1');await a.store.flush();a.store.quit('mark-v1');server.pause=new Promise(r=>{release=r;});const pending=a.store.flush();await tick();assert.throws(()=>a.store.start('mark-v1'),/finish quitting/);release();await pending;a.store.start('mark-v1');await a.store.flush();assert.equal(server.runs[0].is_active,true);assert.equal(a.store.state.runs['mark-v1'].active,true);assert.equal(a.store.hasPending(),false);}finally{a.store.dispose();}
});

test('a quit received while reading clears the return banner and opens a resumable overview',async()=>{
 await ui(async({d,controller})=>{
  d.getElementById('plansNav').click();d.querySelector('[data-plan-action="explore"][data-version="mark-v1"]').click();d.querySelector('.plan-overview-start [data-plan-action="session"]').click();d.querySelector('[data-plan-action="passage"]').click();await tick();
  assert.equal(d.getElementById('planReadingBar').hidden,false);controller.store.quit('mark-v1');assert.equal(d.getElementById('planReadingBar').hidden,true);d.getElementById('plansNav').click();assert.equal(d.getElementById('planReflection'),null);assert.match(d.querySelector('.plan-overview-start button').textContent,/Start.*again/);
 });
});

test('quit resets synced completion and rebases unsynced reflections without losing them',async()=>{
 const server=cloud(),a=signed(server),b=signed(server);
 try{await a.store.load();a.store.update('mark-v1',1,{completed:true,reflection:'Original'});await a.store.flush();a.store.update('mark-v1',1,{reflection:'Unsynced writing'});a.store.quit('mark-v1');await a.store.flush();assert.equal(a.store.entry('mark-v1',1).completed,false);assert.equal(server.rows[0].completed,false);assert.equal(server.rows[0].reflection,'Unsynced writing');assert.equal(a.store.hasPending(),false);await b.store.load();assert.equal(planProgress(planCatalog[0],b.store.state.entries).next,1);}finally{a.store.dispose();b.store.dispose();}
});
test('an offline quit keeps zero progress when reconnecting before the server reset',async()=>{
 const server=cloud(),storage=memory();let a=signed(server,'first',storage);
 try{await a.store.load();a.store.update('mark-v1',1,{completed:true});await a.store.flush();server.failed=true;a.store.quit('mark-v1');a.store.dispose();a=signed(server,'first',storage);await a.store.load();assert.equal(a.store.entry('mark-v1',1).completed,false);server.failed=false;await a.store.load();assert.equal(a.store.entry('mark-v1',1).completed,false);assert.equal(server.rows[0].completed,false);}finally{a.store.dispose();}
});

test('lost quit responses retry once without resetting again or losing reflections',async()=>{
 const server=cloud(),a=signed(server);
 try{await a.store.load();a.store.update('mark-v1',1,{completed:true,reflection:'Kept'});await a.store.flush();server.lostQuit=true;a.store.quit('mark-v1');await a.store.flush();assert.match(a.store.status(),/Quit response lost/);const revision=server.rows[0].revision;await a.store.flush();assert.equal(server.rows[0].revision,revision);assert.equal(a.store.entry('mark-v1',1).completed,false);assert.equal(a.store.entry('mark-v1',1).reflection,'Kept');assert.equal(a.store.hasPending(),false);}finally{a.store.dispose();}
});
test('stale completions from another device cannot silently restore reset progress',async()=>{
 const server=cloud(),a=signed(server),b=signed(server);
 try{await a.store.load();a.store.update('mark-v1',1,{completed:true});await a.store.flush();await b.store.load();a.store.quit('mark-v1');await a.store.flush();b.store.update('mark-v1',1,{completed:true});await b.store.flush();assert.equal(server.rows[0].completed,false);assert.ok(b.store.state.conflicts['mark-v1:1']);await b.store.load();assert.equal(b.store.state.runs['mark-v1'].active,false);}finally{a.store.dispose();b.store.dispose();}
});

test('a rejected stale quit restores newer account completion instead of displaying a local reset',async()=>{
 const server=cloud(),a=signed(server),b=signed(server);
 try{await a.store.load();a.store.update('mark-v1',1,{completed:true});await a.store.flush();await b.store.load();a.store.quit('mark-v1');await a.store.flush();a.store.start('mark-v1');a.store.update('mark-v1',1,{completed:true});await a.store.flush();b.store.quit('mark-v1');await b.store.flush();assert.match(b.store.status(),/another device/);assert.equal(b.store.entry('mark-v1',1).completed,true);assert.equal(server.rows[0].completed,true);}finally{a.store.dispose();b.store.dispose();}
});
