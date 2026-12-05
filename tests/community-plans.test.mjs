import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {communityRequest,communityState,safeStudyUrl,featuredStudies} from '../community-plan-client.js';
import {createCommunityPlans} from '../community-plans.js';
import {createCommunityEditor} from '../community-plan-editor.js';
import {parsePlanPassages,blankStudy,prepareStudy,validateStudy} from '../plan-editor-model.js';
const tick=()=>new Promise(r=>setImmediate(r));
const builder=value=>Object.assign(Promise.resolve(value),{setHeader(){return this;},abortSignal(){return this;}});
const fixtureSession=user=>({data:{session:{user,access_token:'fixture-token'}}});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
test('study editor parses real books, ranges and multiple chapters without accepting bad references',()=>{
 assert.deepEqual(parsePlanPassages('John 3:16–18; Psalm 23'),[{book:'JHN',bookName:'John',chapter:3,verse:16,endVerse:18},{book:'PSA',bookName:'Psalms',chapter:23}]);
 for(const input of ['Unknown 1','Mark 17','John 3:18-16','John 3:0','John 0','John 3, 4'])assert.throws(()=>parsePlanPassages(input));
 const d=blankStudy();assert.throws(()=>validateStudy(d));
 Object.assign(d,{title:'Fixture',description:'Reference-only test fixture.',author:'Human fixture',credits:'Original test schedule',rights_approved:true});
 d.sessions[0].title='First reading';d.sessions[0].passageText='MRK 1';assert.equal(validateStudy(d),true);assert.equal(prepareStudy(d).sessions[0].passages[0].book,'MRK');
});
test('request identities and deadlines prevent late account results from reaching a new reader',async()=>{
 let user={id:'first'},finish;
 const client={auth:{getSession:async()=>fixtureSession(user)},rpc:()=>{const p=new Promise(r=>finish=r);return Object.assign(p,{setHeader(){return this;},abortSignal(){return this;}});}};
 const account={getUser:()=>user,getClient:()=>client};
 const request=communityRequest(account,{timeout:20});const pending=request('catalog');await tick();user={id:'second'};finish({data:{private:'fixture'}});await assert.rejects(pending,/changed/);
 await assert.rejects(request('catalog'),/too long/);
 user=null;await assert.rejects(request('catalog'),/Sign in/);
 assert.equal(safeStudyUrl('javascript:alert(1)'),null);assert.equal(communityState({starts_at:'2030-01-01'}),'Upcoming');
});
function harness(){
 const dom=new JSDOM('<main id="surface"></main>',{url:'https://example.test'}),w=dom.window,root=w.document.getElementById('surface');
 let user={id:'first'},joined=false,progress=null,posts=[],lost=false,upcoming=[];const calls=[];
 const run={id:'run',owner_id:'leader',starts_at:'2026-01-01T09:00:00Z',timezone:'UTC',community_state:'published',ends_at:'2026-12-02T09:00:00Z'};
 const content={title:'Fixture schedule',author:'Human fixture',description:'A test reference-only schedule.',credits:'Original test schedule.'};
 const session={session_number:1,title:'First day',passages:[{book:'MRK',chapter:1}],questions:[],devotional:null};
 const client={auth:{getSession:async()=>fixtureSession(user)},rpc:null};
 const rpc=async(name,{p_action:a,p_data:d})=>{
  calls.push([a,d]);
  if(a==='catalog')return {data:{rows:d.filter==='upcoming'?upcoming:[{...run,content,session_count:1,participants:1,joined}],now:'2026-12-01T12:00:00Z'}};
  if(a==='group_create'||a==='creator_official')return {data:{id:'run'}};
  if(a==='overview')return {data:{run,content,joined,moderator:false,now:'2026-12-01T12:00:00Z',sessions:[{number:1,title:'First day',release_at:run.starts_at,completed:progress?.completed}]}};
  if(a==='join'){joined=true;return {data:{ok:true}};}
  if(a==='day')return {data:{session,progress,archived:false,moderator:false}};
  if(a==='private_save'){if((progress?.revision||0)!==d.revision)return {error:{code:'PT409',message:'Another device saved a reflection'}};progress={reflection:d.reflection,revision:(progress?.revision||0)+1,completed:d.completed};return {data:progress};}
  if(a==='discussion')return {data:posts};
  if(a==='post'){if(lost){lost=false;return {error:{message:'Connection lost'}};}posts=[{id:d.id,body:d.body,author:'First reader',own:true,revision:1,created_at:run.starts_at}];return {data:posts[0]};}
  return {data:[]};
 };client.rpc=(...args)=>builder(rpc(...args));
 const account={getUser:()=>user,getClient:()=>client};let reading=false;
 const controller=createCommunityPlans({account,esc,toast:()=>{},openPassage:async()=>true,onRead:()=>{reading=true;},onShow:()=>controller.mount(root),onBack:()=>{},doc:w.document,win:w,storage:w.localStorage});
 const click=async action=>{root.querySelector(`[data-community-action="${action}"]`).click();await tick();};
 return {dom,w,root,calls,controller,click,setFlow(flow){session.flow=flow;},setUpcoming(rows){upcoming=rows;},get progress(){return progress;},externalReflection(){progress={reflection:'Another device’s reflection',revision:1,completed:false};},get reading(){return reading;},setUser(next){user=next;w.document.dispatchEvent(new w.Event('study-auth-changed'));},lose(){lost=true;}};
}
test('community day flow keeps private writing separate and retains a stable share ID after failure',async()=>{
 const h=harness();try{
  h.controller.mountHome(h.root);await tick();h.root.querySelector('[data-shared-run]').click();await tick();assert.match(h.root.textContent,/everyone enrolled/);await h.click('join');await h.click('day');
  await h.click('read');assert.equal(h.reading,true);h.controller.resume();await tick();
  const privateBox=h.root.querySelector('#communityPrivate');privateBox.value='Private writing';privateBox.dispatchEvent(new h.w.Event('input'));
  await h.click('next-step');assert.equal(h.progress.reflection,'Private writing');assert.equal(h.root.querySelector('#communityPublic').value,'');
  const publicBox=h.root.querySelector('#communityPublic');publicBox.value='Shared writing';publicBox.dispatchEvent(new h.w.Event('input'));
  h.lose();h.root.querySelector('form').dispatchEvent(new h.w.Event('submit',{cancelable:true}));await tick();
  assert.equal(publicBox.value,'Shared writing');h.root.querySelector('form').dispatchEvent(new h.w.Event('submit',{cancelable:true}));await tick();
  const writes=h.calls.filter(([a])=>a==='post');assert.equal(writes.length,2);assert.equal(writes[0][1].id,writes[1][1].id);assert.equal(writes[1][1].body,'Shared writing');
  assert.equal(publicBox.value,'');assert.ok(!h.root.textContent.includes('Private writing'));await h.click('next-step');assert.equal(h.progress.completed,true);
 }finally{h.dom.window.close();}
});
test('unsent community drafts restore to the same owner and clear from the screen on account change',async()=>{
 const h=harness();try{
  h.controller.mountHome(h.root);await tick();h.root.querySelector('[data-shared-run]').click();await tick();await h.click('join');await h.click('day');await h.click('read');h.controller.resume();await tick();
  const box=h.root.querySelector('#communityPrivate');box.value='<private fixture>';box.dispatchEvent(new h.w.Event('input'));
  h.controller.mount(h.root);await tick();assert.equal(h.root.querySelector('#communityPrivate').value,'<private fixture>');
  h.setUser({id:'second'});assert.equal(h.root.textContent,'');h.controller.mount(h.root);await tick();assert.ok(!h.root.textContent.includes('<private fixture>'));
 }finally{h.dom.window.close();}
});
test('admin editor recovers local drafts, reorders days and escapes participant previews',async()=>{
 const dom=new JSDOM('<section id="editor"></section>',{url:'https://example.test'}),w=dom.window,root=w.document.getElementById('editor');
 const account={getUser:()=>({id:'admin'}),getClient:()=>({auth:{getSession:async()=>fixtureSession({id:'admin'})},rpc:()=>builder({data:{drafts:[],sources:[]}})})};
 const editor=createCommunityEditor({account,esc,status:()=>{},doc:w.document,win:w,storage:w.localStorage});
 try{
  editor.mount(root);await tick();root.querySelector('[data-editor-action="new"]').click();await tick();
  const title=root.querySelector('#studyTitle');title.value='<img src=x onerror=alert(1)>';title.dispatchEvent(new w.Event('input'));
  root.querySelector('[data-day-field="title"]').value='First';root.querySelector('[data-day-field="passageText"]').value='Mark 1';
  root.querySelector('[data-editor-action="add"]').click();await tick();
  const second=root.querySelector('[data-editor-day="1"]');second.querySelector('[data-day-field="title"]').value='Second';second.querySelector('[data-day-field="passageText"]').value='Mark 2';second.querySelector('[data-editor-action="up"]').click();await tick();
  assert.equal(root.querySelector('[data-day-field="title"]').value,'Second');root.querySelector('[data-editor-action="preview"]').click();await tick();
  assert.equal(root.querySelector('#editorPreview img'),null);assert.ok(root.querySelector('#editorPreview').textContent.includes('<img src=x onerror=alert(1)>'));
  assert.ok(w.localStorage.getItem('exegetical-user-admin-community-editor').includes('Second'));
 }finally{editor.dispose();dom.window.close();}
});

test('a stale private draft survives reload and needs an explicit conflict choice',async()=>{
 const h=harness();try{
  h.controller.mountHome(h.root);await tick();h.root.querySelector('[data-shared-run]').click();await tick();await h.click('join');await h.click('day');await h.click('read');h.controller.resume();await tick();
  const box=h.root.querySelector('#communityPrivate');box.value='This device’s draft';box.dispatchEvent(new h.w.Event('input'));h.externalReflection();
  h.controller.mount(h.root);await tick();assert.equal(h.root.querySelector('#communityPrivate').value,'This device’s draft');assert.ok(h.root.querySelector('#communityPrivateConflict'));
  assert.equal(h.progress.reflection,'Another device’s reflection');await h.click('private-device');assert.equal(h.progress.reflection,'This device’s draft');assert.equal(h.progress.revision,2);
 }finally{h.dom.window.close();}
});

test('community operations pin the initiating account token before the shared client can change users',async()=>{
 let user={id:'first'},header,finish;
 const query=Object.assign(new Promise(resolve=>{finish=resolve;}),{setHeader(name,value){header=[name,value];return this;},abortSignal(){return this;}});
 const client={auth:{getSession:async()=>({data:{session:{user:{id:'first'},access_token:'first-token'}}})},rpc:()=>query};
 const request=communityRequest({getUser:()=>user,getClient:()=>client});const pending=request('post',{body:'First account draft'});await tick();
 assert.deepEqual(header,['Authorization','Bearer first-token']);user={id:'second'};finish({data:{ok:true}});await assert.rejects(pending,/changed/);
});

test('featured studies uses server boundaries, one current study and the earliest future schedule across pages',async()=>{
 const now='2026-12-04T12:00:00Z',calls=[];
 const run=(id,start,end='2026-12-10T00:00:00Z',state='published')=>({id,starts_at:start,ends_at:end,community_state:state});
 const ended=run('ended','2026-12-01T00:00:00Z',now),live=run('live',now),older=run('older','2026-12-03T00:00:00Z');
 const future=Array.from({length:23},(_,i)=>run('future-'+i,new Date(Date.parse(now)+(24-i)*86400000).toISOString()));
 const request=async(_,data)=>{calls.push(data);const rows=data.filter==='current'?[ended,older,live,run('archived',now,undefined,'archived')]:data.filter==='upcoming'?future:[ended,live,future[22]];return {rows:rows.slice(data.offset,data.offset+21),now,admin:true};};
 const result=await featuredStudies(request);
 assert.equal(result.current.id,'live');assert.equal(result.next.id,'future-22');assert.equal(result.upcoming.length,23);assert.equal(result.upcoming[22].id,'future-0');assert.equal(result.admin,true);
 assert.deepEqual(result.joined.map(r=>r.id),['ended']);assert.ok(calls.some(c=>c.filter==='upcoming'&&c.offset===20));
 const empty=await featuredStudies(async()=>({rows:[],now}));assert.equal(empty.current,undefined);assert.equal(empty.next,undefined);
});

test('featured study opens its calendar and returns directly to Plans',async()=>{
 const h=harness();try{
  await h.controller.mountHome(h.root);
  assert.equal(h.root.querySelectorAll('.app-study-card:not(.is-next)').length,1);
  h.root.querySelector('[data-shared-run]').click();await tick();
  assert.ok(h.root.querySelector('[data-community-action="join"]'));
  assert.equal(h.root.querySelector('[data-community-action="catalog"]'),null);
  await h.click('personal');assert.equal(h.reading,false);
 }finally{h.dom.window.close();}
});

test('home keeps the current study compact and only links upcoming studies when scheduled',async()=>{
 const h=harness();try{
  await h.controller.mountHome(h.root);
  assert.equal(h.root.querySelector('[data-shared-upcoming]'),null);
  assert.doesNotMatch(h.root.textContent,/UP NEXT|will appear here/);
  assert.equal(h.root.querySelector('.app-study-current').tagName,'BUTTON');
  assert.doesNotMatch(h.root.querySelector('.app-study-current').textContent,/A test reference-only schedule/);
  assert.match(h.root.querySelector('.app-study-current').textContent,/1 participant/);
  h.root.querySelector('.app-study-current').click();await tick();
  assert.match(h.root.textContent,/A test reference-only schedule/);
  const make=(id,date,title)=>({id,starts_at:date,ends_at:'2027-02-01T00:00:00Z',community_state:'published',timezone:'UTC',session_count:7,participants:0,content:{title,description:'Upcoming fixture'}});
  h.setUpcoming([make('later','2027-01-01T00:00:00Z','Later study'),make('soon','2026-12-20T00:00:00Z','<Soon study>')]);
  await h.controller.mountHome(h.root);
  assert.ok(h.root.querySelector('[data-shared-upcoming]'));
  assert.doesNotMatch(h.root.textContent,/Later study|<Soon study>/);
  h.root.querySelector('[data-shared-upcoming]').click();await tick();
  assert.match(h.root.querySelector('h1').textContent,/Upcoming studies/);
  assert.deepEqual([...h.root.querySelectorAll('.app-study-card h2')].map(el=>el.textContent),['<Soon study>','Later study']);
  assert.equal(h.root.querySelector('soon'),null);
  await h.click('overview');assert.equal(h.calls.filter(([action])=>action==='overview').at(-1)[1].run_id,'soon');
  h.setUpcoming([]);await h.controller.mountHome(h.root);assert.equal(h.root.querySelector('[data-shared-upcoming]'),null);
 }finally{h.dom.window.close();}
});

test('invited group creation uses a stable request and opens independent group controls',async()=>{
 const h=harness();try{
  h.controller.startGroup({versionId:'mark-v1',title:'Mark'});await tick();
  const form=h.root.querySelector('#planGroupForm');assert.ok(form);assert.equal(h.root.querySelector('#planGroupSchedule').hidden,true);
  h.root.querySelector('#planGroupPace').value='calendar';h.root.querySelector('#planGroupPace').dispatchEvent(new h.w.Event('change'));
  assert.equal(h.root.querySelector('#planGroupSchedule').hidden,false);
  h.root.querySelector('#planGroupPace').value='flexible';
  await form.onsubmit({preventDefault(){},currentTarget:form});
  const create=h.calls.find(([action])=>action==='group_create');assert.equal(create[1].version_id,'mark-v1');assert.equal(create[1].flexible,true);assert.match(create[1].id,/^[a-f0-9-]{36}$/);
 }finally{h.dom.window.close();}
});

test('invitation landing explains the audience and signed-out users sign in before joining',async()=>{
 const dom=new JSDOM('<main id="surface"></main>',{url:'https://example.test'}),w=dom.window,root=w.document.getElementById('surface');let signedIn=false,joined=0;
 const token='a'.repeat(64),client={rpc:async(name,args)=>{if(name==='plan_invitation'){assert.equal(args.p_token,token);return {data:{title:'Invited Mark',leader:'Human leader',days:16,flexible:true}};}joined++;return {data:{}};}};
 const controller=createCommunityPlans({account:{getUser:()=>null,getClient:()=>client,signIn(){signedIn=true;}},esc,toast(){},openPassage:async()=>true,onRead(){},onShow:()=>controller.mount(root),onBack(){},doc:w.document,win:w,storage:w.localStorage,canUse:()=>false});
 try{controller.invitation(token);await tick();assert.match(root.textContent,/Every session is available from the start/);assert.match(root.textContent,/visible only to this invited group/);assert.equal(root.querySelector('[data-community-action="invite-join"]'),null);root.querySelector('[data-community-action="invite-signin"]').click();assert.equal(signedIn,true);assert.equal(joined,0);}finally{w.close();}
});

test('custom group steps honor authored order, repeated text and discussion prompts',async()=>{
 const h=harness();try{
  h.setFlow([{id:'opening',type:'devotional',label:'Opening',content:'Opening fixture.'},{id:'practice',type:'devotional',label:'Practice',content:'Practice fixture.'},{id:'reflection',type:'reflection',label:'Write privately'},{id:'discuss',type:'public-reflection',label:'Discuss',content:'<img src=x> Fixture prompt.',optional:true}]);
  h.controller.startGroup({versionId:'custom-v1',title:'Custom fixture'});await tick();h.root.querySelector('form').dispatchEvent(new h.w.Event('submit',{cancelable:true}));await tick();await h.click('join');await h.click('day');
  assert.match(h.root.textContent,/Opening fixture/);assert.doesNotMatch(h.root.textContent,/Practice fixture/);await h.click('next-step');assert.match(h.root.textContent,/Practice fixture/);await h.click('next-step');assert.ok(h.root.querySelector('#communityPrivate'));await h.click('next-step');assert.match(h.root.textContent,/<img src=x> Fixture prompt/);assert.equal(h.root.querySelector('img'),null);await h.click('next-step');assert.equal(h.progress.completed,true);
 }finally{h.dom.window.close();}
});
test('official creator scheduling uses the public action and a fixed calendar pace',async()=>{
 const h=harness();try{h.controller.startOfficial({versionId:'custom-v1',title:'Fixture official study'});await tick();assert.equal(h.root.querySelector('#planGroupPace').value,'calendar');assert.equal(h.root.querySelector('#planGroupSchedule').hidden,false);assert.equal(h.root.querySelectorAll('#planGroupPace option').length,1);h.root.querySelector('#planGroupStart').value='2030-01-02T09:00';h.root.querySelector('form').dispatchEvent(new h.w.Event('submit',{cancelable:true}));await tick();assert.equal(h.calls.find(([a])=>a==='creator_official')[1].flexible,false);}finally{h.dom.window.close();}
});

test('reading-only custom sessions finish when returning from their final passage',async()=>{
 const h=harness();try{h.setFlow([{id:'reading',type:'passage',label:'Read',passageIndex:0}]);h.controller.startGroup({versionId:'custom-v1',title:'Fixture reading'});await tick();h.root.querySelector('form').dispatchEvent(new h.w.Event('submit',{cancelable:true}));await tick();await h.click('join');await h.click('day');assert.equal(h.reading,true);await h.controller.resume();await tick();assert.equal(h.progress.completed,true);assert.match(h.root.textContent,/shared calendar/);}finally{h.dom.window.close();}
});
