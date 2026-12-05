import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {creatorBlock,creatorDocument,prepareCreatorStudy,editableCreatorStudy} from '../creator-model.js';
import {createStudyCreator} from '../study-creator.js';
import {sessionFlow} from '../plan-flow.js';
const tick=()=>new Promise(r=>setImmediate(r));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let serial=0;const uuid=()=>String(++serial);
function documentFixture(){const d=creatorDocument(uuid);Object.assign(d,{title:'Fixture study',description:'Plain test fixture for the creator.',author:'Human fixture',credits:'Original fixture content.',rights_approved:true});d.sessions[0].title='Fixture session';d.sessions[0].blocks[0].text='John 3:16–18; Psalm 23';d.sessions[0].blocks[1].text='Fixture question?';return d;}
test('custom study blocks keep arbitrary ordering, readings, repeated text and practice',()=>{
 const d=documentFixture(),session=d.sessions[0];const text=creatorBlock('text',uuid),practice=creatorBlock('practice',uuid),discussion=creatorBlock('discussion',uuid);text.text='Fixture text.';practice.text='Fixture practice.';discussion.text='Fixture discussion?';
 session.blocks=[text,session.blocks[0],practice,discussion,session.blocks[1],{...text,id:'b-other',text:'Second text.'}];
 const ready=prepareCreatorStudy(d);assert.deepEqual(sessionFlow(ready.sessions[0],{publicReflection:true}).map(s=>s.type),['devotional','passage','passage','devotional','public-reflection','reflection','devotional']);
 assert.equal(ready.sessions[0].flow[3].customKind,'practice');assert.equal(ready.sessions[0].flow[4].optional,true);assert.equal(d.sessions[0].passages,undefined);
 const copy=editableCreatorStudy({content:ready,sessions:ready.sessions},uuid);assert.equal(copy.rights_approved,false);assert.equal(copy.sessions[0].blocks[2].text,'Psalms 23');assert.equal(prepareCreatorStudy({...copy,rights_approved:true}).sessions[0].flow.at(-1).content,'Second text.');
});
test('text-only sessions work and malformed references, rights and ambiguous private fields fail clearly',()=>{
 const d=documentFixture(),b=creatorBlock('text',uuid);b.text='Test text-only session.';d.sessions[0].blocks=[b];assert.equal(prepareCreatorStudy(d).sessions[0].passages.length,0);
 const changes=[x=>x.sessions[0].blocks[0].text='',x=>x.rights_approved=false,x=>x.sourceUrl='javascript:alert(1)',x=>{x.origin='reused';x.permission='';},x=>{const b=creatorBlock('reading',uuid);b.text='Mark 17';x.sessions[0].blocks=[b];},x=>{x.sessions[0].blocks=[creatorBlock('reflection',uuid),creatorBlock('reflection',uuid)];}];
 for(const change of changes){const x=structuredClone(d);change(x);assert.throws(()=>prepareCreatorStudy(x));}
});
function harness(){
 const dom=new JSDOM('<main id="surface"></main>',{url:'https://example.test'}),w=dom.window,root=w.document.querySelector('main');w.confirm=()=>true;w.prompt=()=> 'Fixture report.';
 let user={id:'first'},drafts=new Map(),versions=new Map(),conflict=false,pending=null;const calls=[],messages=[];
 const client={auth:{getSession:async()=>({data:{session:{user,access_token:'fixture'}}})},rpc(name,{p_action:a,p_data:d}){
  calls.push([a,structuredClone(d)]);const perform=async()=>{
   if(a==='creator_list')return {data:{admin:false,drafts:[...drafts.values()].map(x=>({...x,title:x.document.title})),studies:[],catalog:[]}};
   if(a==='creator_save'){
    if(pending)await pending;
    if(conflict){conflict=false;return {error:{message:'Another device changed this draft',code:'PT409'}};}
    const row={id:d.id,document:d.document,revision:(drafts.get(d.id)?.revision||0)+1};drafts.set(d.id,structuredClone(row));return {data:row};
   }
   if(a==='creator_draft')return {data:structuredClone(drafts.get(d.id))};
   if(a==='creator_publish'){const row=drafts.get(d.id),version_id='custom-v1';versions.set(version_id,{version_id,study_id:'custom',own:true,content:row.document,sessions:row.document.sessions});return {data:{version_id}};}
   if(a==='creator_detail')return {data:structuredClone(versions.get(d.version_id))};
   return {data:{}};
  };
  const p=perform();return Object.assign(p,{setHeader(){return this;},abortSignal(){return this;}});
 }};
 const account={getUser:()=>user,getClient:()=>client};const controller=createStudyCreator({account,esc,toast:m=>messages.push(m),onExit:()=>{},onGroup:()=>{},onOfficial:()=>{},doc:w.document,win:w,storage:w.localStorage});
 const click=async(a,extra='')=>{const el=root.querySelector(`[data-create="${a}"]${extra}`);assert.ok(el,'missing '+a);el.click();await tick();};
 const field=(id,value)=>{const el=root.querySelector('#'+id);assert.ok(el,'missing '+id);if(el.type==='checkbox')el.checked=value;else el.value=value;el.dispatchEvent(new w.Event('input'));};
 return {dom,w,root,controller,calls,messages,click,field,drafts,async mount(){controller.mount(root);await tick();},conflict(){conflict=true;},hold(p){pending=p;},switch(){user={id:'second'};w.document.dispatchEvent(new w.Event('study-auth-changed'));},recover(d){w.localStorage.setItem('exegetical-user-first-community-creator',JSON.stringify({draft:{id:w.crypto.randomUUID(),revision:0,document:d},dirty:true,tab:'overview',sessionIndex:0}));},close(){controller.dispose();w.close();}};
}
test('creator edits, duplicates and reorders sessions, previews safely, saves and publishes version',async()=>{
 const h=harness();try{
  await h.mount();await h.click('new');h.field('creatorTitle','<img src=x onerror=alert(1)>');h.field('creatorPurpose','Fixture purpose.');h.field('creatorAuthor','Human fixture');h.field('creatorCredits','Original fixture.');h.field('creatorRights',true);
  await h.click('tab','[data-tab="sessions"]');h.field('creatorSessionTitle','Fixture day');h.field('blockText0','John 3:16');h.field('blockText1','Fixture question?');await h.click('duplicate-session');await h.click('session-up');
  await h.click('preview');assert.equal(h.root.querySelectorAll('.creator-preview details').length,2);assert.equal(h.root.querySelector('img'),null);assert.match(h.root.textContent,/<img src=x/);
  await h.click('publish');assert.match(h.root.textContent,/PUBLISHED STUDY/);assert.ok(h.calls.some(([a])=>a==='creator_publish'));const saved=h.calls.filter(([a])=>a==='creator_save').at(-1)[1];assert.equal(saved.document.sessions.length,2);assert.equal(saved.document.sessions[0].flow[0].type,'passage');assert.notEqual(saved.document.sessions[0].blocks[0].id,saved.document.sessions[1].blocks[0].id);
 }finally{h.close();}
});
test('device recovery survives navigation and account changes do not render an old save',async()=>{
 const h=harness();try{
  h.recover(documentFixture());await h.mount();await h.click('recover');h.field('creatorTitle','Unsynced fixture');await h.click('list');await h.click('recover');assert.equal(h.root.querySelector('#creatorTitle').value,'Unsynced fixture');
  let resolve;h.hold(new Promise(r=>resolve=r));h.root.querySelector('[data-create="save"]').click();await tick();h.w.localStorage.removeItem('exegetical-user-first-community-creator');h.switch();assert.equal(h.w.localStorage.getItem('exegetical-user-first-community-creator'),null);assert.equal(h.root.textContent.includes('Unsynced fixture'),false);resolve();await tick();assert.equal(h.root.textContent.includes('Unsynced fixture'),false);
  await h.mount();assert.equal(h.root.querySelector('[data-create="recover"]'),null);
 }finally{h.close();}
});
test('draft conflicts preserve local writing and support deliberate resolution against account copy',async()=>{
 const h=harness();try{
  h.recover(documentFixture());await h.mount();await h.click('recover');await h.click('save');const row=[...h.drafts.values()][0];row.document.title='Other device';row.revision=2;h.field('creatorTitle','My unsynced title');h.conflict();await h.click('save');assert.match(h.root.textContent,/device draft is safe/);assert.equal(h.root.querySelector('#creatorTitle').value,'My unsynced title');await h.click('compare');assert.match(h.root.querySelector('pre').textContent,/Other device/);await h.click('keep-device');assert.equal(h.drafts.get(row.id).document.title,'My unsynced title');assert.equal(h.calls.filter(([a])=>a==='creator_save').at(-1)[1].revision,2);
 }finally{h.close();}
});
