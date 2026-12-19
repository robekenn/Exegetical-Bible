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
function harness({listing={}}={}){
 const dom=new JSDOM('<main id="surface"></main>',{url:'https://example.test'}),w=dom.window,root=w.document.querySelector('main');w.confirm=()=>true;w.prompt=()=> 'Fixture report.';
 let user={id:'first'},drafts=new Map(),versions=new Map(),conflict=false,pending=null;const calls=[],messages=[];
 const client={auth:{getSession:async()=>({data:{session:{user,access_token:'fixture'}}})},rpc(name,{p_action:a,p_data:d}){
  calls.push([a,structuredClone(d)]);const perform=async()=>{
   if(a==='creator_list')return {data:{admin:false,drafts:[...drafts.values()].map(x=>({...x,title:x.document.title})),studies:[],catalog:[],...listing}};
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
  await h.mount();await h.click('new');await h.click('tab','[data-tab="overview"]');h.field('creatorTitle','<img src=x onerror=alert(1)>');h.field('creatorPurpose','Fixture purpose.');h.field('creatorAuthor','Human fixture');h.field('creatorCredits','Original fixture.');h.field('creatorRights',true);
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

test('study library separates private drafts from published versions and escapes displayed content',async()=>{
 const h=harness({listing:{studies:[{title:'Published <img src=x>',version:'1',review_status:'private',version_id:'published-v1',review_note:'<script>fixture</script>'}],catalog:[{title:'Creator <svg>',author:'Author <img>',version_id:'catalog-v1'}]}});
 try{
  const document=documentFixture();document.title='<img src=x onerror=alert(1)>';h.drafts.set('private-draft',{id:'private-draft',revision:1,document});h.drafts.set('published-draft',{id:'published-draft',revision:1,document,published_version:'published-v1'});
  await h.mount();const sections=[...h.root.querySelectorAll('.creator-library-section')];assert.equal(sections.length,3);assert.deepEqual(sections.map(s=>s.querySelector('.creator-library-count').textContent),['1','1','1']);
  assert.equal(h.root.querySelectorAll('[data-create="draft"]').length,1);assert.equal(h.root.querySelector('[data-create="draft"]').dataset.id,'private-draft');
  assert.equal(h.root.querySelectorAll('.creator-library img,.creator-library svg,.creator-library script').length,0);assert.match(h.root.textContent,/Author <img>/);assert.match(h.root.textContent,/Group-only/);
  assert.equal(h.root.querySelector('[data-version="published-v1"]').dataset.create,'detail');assert.equal(h.root.querySelector('[data-version="catalog-v1"]').dataset.create,'detail');
  await h.click('draft');assert.equal(h.root.querySelector('#creatorTitle').value,document.title);
 }finally{h.close();}
});
test('empty study library keeps optional admin and recovery actions in one accessible group',async()=>{
 const h=harness({listing:{admin:true}});try{
  h.recover(documentFixture());await h.mount();const actions=h.root.querySelector('[role="group"][aria-label="Study actions"]');
  assert.deepEqual([...actions.querySelectorAll('button')].map(b=>b.dataset.create),['new','recover','queue']);assert.equal(h.root.querySelectorAll('.creator-library-empty').length,3);
  assert.deepEqual([...h.root.querySelectorAll('.creator-library-count')].map(el=>el.textContent),['0','0','0']);
  await h.click('recover');assert.equal(h.root.querySelector('#creatorTitle').value,'Fixture study');
 }finally{h.close();}
});

function pointer(h,target,type,x,y,pointerType='mouse'){
 const event=new h.w.MouseEvent(type,{bubbles:true,cancelable:true,button:0,clientX:x,clientY:y});
 Object.defineProperties(event,{pointerId:{value:1},pointerType:{value:pointerType},isPrimary:{value:true}});target.dispatchEvent(event);
}
function beginDrag(h,source,target,{after=true,touch=false,horizontal=false}={}){
 const handle=h.root.querySelector(source),over=h.root.querySelector(target);assert.ok(handle,'drag source');assert.ok(over,'drag target');
 over.getBoundingClientRect=()=>({left:0,top:100,width:200,height:100,right:200,bottom:200});h.w.document.elementFromPoint=()=>over;
 if(horizontal)h.w.matchMedia=()=>({matches:true});const x=horizontal&&after?180:30,y=horizontal?150:after?180:110;
 pointer(h,handle,'pointerdown',20,80,touch?'touch':'mouse');pointer(h,h.w.document,'pointermove',x,y,touch?'touch':'mouse');
 return ()=>pointer(h,h.w.document,'pointerup',x,y,touch?'touch':'mouse');
}
const savedDocument=h=>JSON.parse(h.w.localStorage.getItem('exegetical-user-first-community-creator')).draft.document;

test('pointer reordering retains typed step content and persists the new preview order',async()=>{
 const h=harness();try{
  h.recover(documentFixture());await h.mount();await h.click('recover');await h.click('tab','[data-tab="sessions"]');
  h.field('blockText0','John 3:16');h.field('blockText1','A private question?');
  beginDrag(h,'[data-drag-kind="block"][data-drag-index="0"]','[data-order-kind="block"][data-order-index="1"]')();
  assert.deepEqual(savedDocument(h).sessions[0].blocks.map(b=>b.type),['reflection','reading']);assert.equal(h.root.querySelector('#blockText0').value,'A private question?');assert.equal(h.root.querySelector('#blockText1').value,'John 3:16');
  await h.click('preview');assert.ok(h.root.textContent.indexOf('Private reflection')<h.root.textContent.indexOf('Bible reading'));
 }finally{h.close();}
});
test('palette tiles drag into a chosen position, tap to append, and prevent duplicate reflection steps',async()=>{
 const h=harness();try{
  h.recover(documentFixture());await h.mount();await h.click('recover');await h.click('tab','[data-tab="sessions"]');
  assert.equal(h.root.querySelector('[data-type="reflection"]').disabled,true);
  beginDrag(h,'[data-type="text"]','[data-order-kind="block"][data-order-index="1"]',{after:false,touch:true})();
  assert.deepEqual(savedDocument(h).sessions[0].blocks.map(b=>b.type),['reading','text','reflection']);
  h.field('blockText1','<img src=x onerror=alert(1)>');await h.click('add-block','[data-type="practice"]');assert.equal(savedDocument(h).sessions[0].blocks.at(-1).type,'practice');assert.equal(h.root.querySelector('img'),null);
  await h.click('save');assert.equal(h.calls.filter(([a])=>a==='creator_save').at(-1)[1].document.sessions[0].blocks[1].text,'<img src=x onerror=alert(1)>');
 }finally{h.close();}
});
test('session cards reorder by touch or keyboard while retaining the selected session and focus',async()=>{
 const h=harness();try{
  await h.mount();await h.click('new');await h.click('tab','[data-tab="sessions"]');h.field('creatorSessionTitle','First');await h.click('add-session');h.field('creatorSessionTitle','Second');
  beginDrag(h,'[data-drag-kind="session"][data-drag-index="1"]','[data-order-kind="session"][data-order-index="0"]',{after:false,touch:true,horizontal:true})();
  assert.deepEqual(savedDocument(h).sessions.map(s=>s.title),['Second','First']);assert.equal(h.root.querySelector('#creatorSessionTitle').value,'Second');assert.equal(h.root.querySelector('[data-create="select-session"][aria-pressed="true"]').dataset.index,'0');
  const handle=h.root.querySelector('[data-drag-kind="session"][data-drag-index="0"]');handle.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
  assert.deepEqual(savedDocument(h).sessions.map(s=>s.title),['First','Second']);assert.equal(h.root.querySelector('#creatorSessionTitle').value,'Second');assert.equal(h.w.document.activeElement.dataset.dragIndex,'1');
  await h.click('select-session','[data-index="0"]');assert.equal(h.root.querySelector('#creatorSessionTitle').value,'First');
 }finally{h.close();}
});
test('escape, pointer cancellation and account changes cancel an in-progress drag without changing the draft',async()=>{
 for(const cancel of ['escape','pointer','account']){
  const h=harness();try{
   h.recover(documentFixture());await h.mount();await h.click('recover');await h.click('tab','[data-tab="sessions"]');const before=JSON.stringify(savedDocument(h));
   const drop=beginDrag(h,'[data-drag-kind="block"][data-drag-index="0"]','[data-order-kind="block"][data-order-index="1"]');assert.ok(h.w.document.querySelector('.creator-drag-ghost'));
   if(cancel==='escape')h.w.document.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));else if(cancel==='pointer')pointer(h,h.w.document,'pointercancel',30,180,'touch');else h.switch();
   drop();assert.equal(h.w.document.querySelector('.creator-drag-ghost'),null);assert.equal(JSON.stringify(savedDocument(h)),before);assert.equal(h.root.querySelector('[data-drop-edge]'),null);
  }finally{h.close();}
 }
});
test('dragging a palette step into a full session fails without losing existing steps',async()=>{
 const h=harness();try{
  const d=documentFixture();d.sessions[0].blocks=Array.from({length:30},()=>({...creatorBlock('text',uuid),text:'Fixture text'}));h.recover(d);await h.mount();await h.click('recover');await h.click('tab','[data-tab="sessions"]');
  const before=JSON.stringify(savedDocument(h));beginDrag(h,'[data-type="text"]','[data-drop-end="block"]')();assert.equal(JSON.stringify(savedDocument(h)),before);assert.match(h.messages.at(-1),/30 steps/);
 }finally{h.close();}
});

test('new studies open on the canvas and Preview directs missing details to their fields',async()=>{
 const h=harness();try{
  await h.mount();await h.click('new');assert.ok(h.root.querySelector('.creator-workbench'));assert.equal(h.root.querySelector('[data-tab="sessions"]').getAttribute('aria-pressed'),'true');
  await h.click('preview');assert.ok(h.root.querySelector('#creatorTitle'));assert.equal(h.w.document.activeElement.id,'creatorTitle');
  h.field('creatorTitle','Fixture title');h.field('creatorAuthor','Human fixture');h.field('creatorPurpose','Fixture purpose text');h.field('creatorCredits','Original fixture content.');h.field('creatorRights',true);
  await h.click('tab','[data-tab="sessions"]');await h.click('preview');assert.ok(h.root.querySelector('.creator-workbench'));assert.equal(h.w.document.activeElement.id,'creatorSessionTitle');assert.match(h.messages.at(-1),/session 1/);
 }finally{h.close();}
});

test('keyboard step moves preserve focus and content, and a post-drag click cannot add a second step',async()=>{
 const h=harness();try{
  h.recover(documentFixture());await h.mount();await h.click('recover');await h.click('tab','[data-tab="sessions"]');
  h.root.querySelector('[data-drag-kind="block"][data-drag-index="1"]').dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'ArrowUp',bubbles:true,cancelable:true}));
  assert.deepEqual(savedDocument(h).sessions[0].blocks.map(b=>b.type),['reflection','reading']);assert.equal(h.w.document.activeElement.dataset.dragIndex,'0');
  beginDrag(h,'[data-type="text"]','[data-drop-end="block"]')();const length=savedDocument(h).sessions[0].blocks.length;
  h.root.querySelector('[data-type="text"]').dispatchEvent(new h.w.MouseEvent('click',{detail:1,bubbles:true,cancelable:true}));assert.equal(savedDocument(h).sessions[0].blocks.length,length);
 }finally{h.close();}
});
test('cancelling a drag stops the pending autoscroll frame',async()=>{
 const h=harness();try{
  h.recover(documentFixture());await h.mount();await h.click('recover');await h.click('tab','[data-tab="sessions"]');
  let scheduled=0,cancelled=null;h.w.requestAnimationFrame=()=>++scheduled;h.w.cancelAnimationFrame=id=>cancelled=id;
  beginDrag(h,'[data-drag-kind="block"][data-drag-index="0"]','[data-order-kind="block"][data-order-index="1"]');
  h.w.document.dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));assert.equal(cancelled,scheduled);assert.equal(h.w.document.querySelector('.creator-drag-ghost'),null);
 }finally{h.close();}
});

test('Details retains collapsed source fields and opens them when validation needs attention',async()=>{
 const h=harness();try{
  const d=documentFixture();d.sourceUrl='http://example.test/source';d.permission='Permission fixture.';h.recover(d);await h.mount();await h.click('recover');
  assert.equal(h.root.querySelectorAll('.creator-detail-card').length,2);const sources=h.root.querySelector('.creator-rights');sources.open=false;
  await h.click('tab','[data-tab="preview"]');assert.equal(h.root.querySelector('.creator-rights').open,true);assert.equal(h.w.document.activeElement.id,'creatorSource');
  h.field('creatorSource','https://example.test/source');await h.click('save');const saved=h.calls.filter(([a])=>a==='creator_save').at(-1)[1].document;assert.equal(saved.permission,d.permission);assert.equal(saved.sourceUrl,'https://example.test/source');
  await h.click('tab','[data-tab="sessions"]');await h.click('tab','[data-tab="overview"]');assert.equal(h.root.querySelector('#creatorPermission').value,d.permission);
 }finally{h.close();}
});

test('participant preview preserves step order, privacy, attribution and tab navigation',async()=>{
 const h=harness();try{
  const d=documentFixture(),discussion=creatorBlock('discussion',uuid);discussion.text='Discussion <img src=x>?';d.sessions[0].blocks.push(discussion);d.sourceUrl='https://example.test/source';d.permission='Permission <script>fixture</script>';d.sessions[0].credits='Session attribution';h.recover(d);await h.mount();await h.click('recover');await h.click('tab','[data-tab="preview"]');
  assert.equal(h.root.querySelector('[data-tab="preview"]').getAttribute('aria-pressed'),'true');assert.equal(h.root.querySelectorAll('.creator-preview-session').length,1);
  assert.deepEqual([...h.root.querySelectorAll('.creator-preview-step h3')].map(el=>el.textContent),['Bible reading','Bible reading','Private reflection','Group discussion']);
  assert.match(h.root.querySelector('.creator-preview').textContent,/Private reflection/);assert.match(h.root.querySelector('.creator-preview').textContent,/Shared only if a participant chooses to post/);assert.match(h.root.querySelector('.creator-preview').textContent,/Session attribution/);
  const credits=h.root.querySelector('.creator-preview-credits');assert.match(credits.textContent,/Permission <script>fixture/);assert.equal(credits.querySelector('a').href,d.sourceUrl);assert.equal(h.root.querySelector('script,img'),null);
  await h.click('tab','[data-tab="overview"]');assert.equal(h.root.querySelector('#creatorTitle').value,d.title);await h.click('tab','[data-tab="preview"]');await h.click('publish');
  assert.equal(h.root.querySelector('.creator-tabs'),null);assert.ok(h.root.querySelector('[data-create="group"]'));assert.ok(h.root.querySelector('[data-create="copy"]'));assert.ok(h.root.querySelector('[data-create="submit-review"]'));assert.ok(h.root.querySelector('[data-create="withdraw"]'));assert.equal(h.root.querySelector('[data-create="report"]'),null);
 }finally{h.close();}
});

test('released study drafts remain editable when beta preferences change',async()=>{
 const h=harness();try{
  h.recover(documentFixture());await h.mount();await h.click('recover');h.field('creatorTitle','Public release draft');const input=h.root.querySelector('#creatorTitle');
  assert.equal(h.w.document.dispatchEvent(new h.w.CustomEvent('beta-before-disable',{cancelable:true})),true);h.w.document.dispatchEvent(new h.w.CustomEvent('beta-access-changed'));
  assert.equal(h.root.querySelector('#creatorTitle'),input);await h.click('save');assert.equal(h.calls.filter(([a])=>a==='creator_save').at(-1)[1].document.title,'Public release draft');
 }finally{h.close();}
});
