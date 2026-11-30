import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import {sessionFlow,withinPassage} from '../plan-flow.js';
import {planCatalog} from '../plan-catalog.js';
import {setupPlans} from '../plans.js';
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
const memory=()=>{const map=new Map();return {getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)};};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function ui(run,options={}){
 const dom=new JSDOM(html,{url:'https://example.test/',runScripts:'outside-only'}),w=dom.window,d=w.document;w.scrollTo=()=>{};
 const opened=[];let controller;
 try{controller=setupPlans({account:{getUser:()=>null},esc,toast:()=>{},getTranslation:()=> 'BSB',openPassage:async p=>{opened.push(p);return true;},doc:d,win:w,storage:w.localStorage,...options});await run({dom,w,d,controller,opened});}finally{controller?.store.dispose();w.close();}
}
async function start(d){d.getElementById('plansNav').click();d.querySelector('[data-plan-action="explore"][data-version="mark-v1"]').click();d.querySelector('.plan-overview-start button').click();await tick();}
function navigate(d,w,detail){const event=new w.CustomEvent('study-before-navigate',{cancelable:true,detail});return d.dispatchEvent(event);}

test('flow metadata supports ordered authored devotionals, multiple passages and optional public reflection',()=>{
 const item={devotional:'Fixture devotional',passages:[{book:'MRK',chapter:1},{book:'MRK',chapter:2}]};
 assert.deepEqual(sessionFlow(item).map(s=>s.type),['devotional','passage','passage','reflection']);
 const ordered={...item,flow:['devotional','passage','reflection',{type:'public-reflection',optional:true}]};
 assert.deepEqual(sessionFlow(ordered,{publicReflection:true}).map(s=>s.type),['devotional','passage','reflection','public-reflection']);
 assert.equal(sessionFlow(ordered).length,3);
 assert.throws(()=>sessionFlow({...item,flow:['made-up']}),/unsupported/);
 assert.throws(()=>sessionFlow({...item,flow:[{id:'same',type:'reflection'},{id:'same',type:'passage'}]}),/identifiers/);
 assert.throws(()=>sessionFlow({...item,flow:['reflection','reflection']}),/one private/);
 assert.throws(()=>sessionFlow({...item,flow:['public-reflection']}),/not available/);
});
test('passage containment permits study within an assigned chapter and checks verse ranges',()=>{
 assert.equal(withinPassage({book:'MRK',chapter:1},{book:'MRK',chapter:1,verse:30}),true);
 assert.equal(withinPassage({book:'MRK',chapter:1},{book:'MRK',chapter:2}),false);
 assert.equal(withinPassage({book:'MRK',chapter:1,verse:5,endVerse:10},{book:'MRK',chapter:1,verse:6,endVerse:8}),true);
 assert.equal(withinPassage({book:'MRK',chapter:1,verse:5,endVerse:10},{book:'MRK',chapter:1,verse:11}),false);
});
test('leaving the assigned passage advances to reflection without completing the day or opening the target',async()=>{
 await ui(async({d,w,controller,opened})=>{
  await start(d);assert.equal(d.getElementById('plansPage').hidden,true);
  assert.equal(navigate(d,w,{book:'MRK',chapter:1,verse:10}),true);assert.equal(d.getElementById('plansPage').hidden,true);
  assert.equal(navigate(d,w,{book:'MRK',chapter:2}),false);assert.equal(d.getElementById('plansPage').hidden,false);assert.ok(d.getElementById('planReflection'));assert.equal(opened.length,1);assert.equal(controller.store.entry('mark-v1',1).completed,false);
  d.getElementById('planComplete').click();assert.equal(controller.store.entry('mark-v1',1).completed,true);assert.match(d.querySelector('.plan-finished').textContent,/Day 1 complete/);
 });
});
test('preference hydration cannot advance the flow, and Leave study permits normal browsing',async()=>{
 await ui(async({d,w,controller})=>{
  await start(d);assert.equal(navigate(d,w,{book:'JHN',chapter:1,source:'preferences'}),false);assert.equal(d.getElementById('plansPage').hidden,true);assert.equal(d.getElementById('planReflection'),null);
  d.getElementById('planReadingDismiss').click();assert.equal(controller.store.state.runs['mark-v1'].cursor.active,false);assert.equal(navigate(d,w,{book:'JHN',chapter:1}),true);assert.equal(d.getElementById('planReadingBar').hidden,true);
 });
});
test('a failed passage load remains retryable and does not arm navigation interception',async()=>{
 await ui(async({d,w,controller})=>{
  await start(d);assert.equal(d.getElementById('plansPage').hidden,false);assert.match(d.querySelector('[data-plan-action="passage"]').textContent,/Read in/);assert.equal(navigate(d,w,{book:'JHN',chapter:1}),true);assert.equal(controller.store.entry('mark-v1',1).completed,false);assert.equal(d.getElementById('planReadingBar').hidden,true);
 },{openPassage:async()=>false});
});
test('a quit during passage loading cannot be reopened by the old response',async()=>{
 let release;
 await ui(async({d,controller})=>{
  d.getElementById('plansNav').click();d.querySelector('[data-plan-action="explore"][data-version="mark-v1"]').click();d.querySelector('.plan-overview-start button').click();await tick();d.querySelector('[data-plan-action="quit"]').click();d.querySelector('[data-plan-action="confirm-quit"]').click();release(true);await tick();assert.equal(controller.store.state.runs['mark-v1'],undefined);assert.equal(d.getElementById('plansPage').hidden,false);assert.equal(d.getElementById('planReadingBar').hidden,true);
 },{openPassage:()=>new Promise(r=>release=r)});
});
test('reload restores the reading step and a later reload restores private reflection on the same device',async()=>{
 const storage=memory(),getCurrentPassage=()=>({book:'MRK',chapter:1,verse:1});
 await ui(async({d})=>{await start(d);},{storage});
 await ui(async({d,w})=>{await tick();assert.equal(d.getElementById('planReadingBar').hidden,false);navigate(d,w,{book:'MRK',chapter:2});const editor=d.getElementById('planReflection');editor.value='Saved reflection draft';editor.dispatchEvent(new w.Event('input'));},{storage,getCurrentPassage});
 await ui(async({d})=>{await tick();assert.equal(d.getElementById('plansPage').hidden,false);assert.equal(d.getElementById('planReflection').value,'Saved reflection draft');},{storage,getCurrentPassage});
});
test('an explicitly left flow does not reactivate on reload',async()=>{
 const storage=memory();await ui(async({d})=>{await start(d);d.getElementById('planReadingDismiss').click();},{storage});
 await ui(async({d})=>{await tick();assert.equal(d.getElementById('planReadingBar').hidden,true);},{storage,getCurrentPassage:()=>({book:'MRK',chapter:1})});
});
test('authored devotional steps precede reading and are rendered as escaped text',async()=>{
 const plan=planCatalog[0],original=plan.sessions[0];plan.sessions[0]={...original,devotional:'<script>Fixture devotional</script>'};
 try{await ui(async({d,opened})=>{await start(d);assert.equal(opened.length,0);assert.match(d.querySelector('.plan-devotional').textContent,/<script>/);assert.equal(d.querySelector('.plan-devotional script'),null);d.querySelector('[data-plan-action="flow-next"]').click();await tick();assert.equal(opened.length,1);assert.equal(d.getElementById('plansPage').hidden,true);});}finally{plan.sessions[0]=original;}
});
test('future optional public reflection is separate from private writing and can be skipped',async()=>{
 const plan=planCatalog[0],original=plan.sessions[0];plan.sessions[0]={...original,flow:['passage','reflection',{type:'public-reflection',optional:true}]};let context;
 try{await ui(async({d,w,controller})=>{
  await start(d);d.getElementById('returnToPlan').click();const editor=d.getElementById('planReflection');editor.value='Never auto-share this';editor.dispatchEvent(new w.Event('input'));d.getElementById('planComplete').click();assert.ok(d.getElementById('planPublicReflection'));assert.equal(context.reflection,undefined);assert.doesNotMatch(d.getElementById('planPublicReflection').textContent,/Never auto-share/);assert.equal(controller.store.entry('mark-v1',1).completed,false);d.querySelector('[data-plan-action="flow-next"]').click();assert.equal(controller.store.entry('mark-v1',1).completed,true);
 },{publicReflectionRenderer:(root,ctx)=>{context=ctx;root.textContent='Fixture public reflection form';}});}finally{plan.sessions[0]=original;}
});
test('the app navigation entry point intercepts chapter arrows before mutating passage state',async()=>{
 await ui(async({dom,d,w,controller})=>{
  const context=dom.getInternalVMContext();let code=await readFile(new URL('../app.js',import.meta.url),'utf8');code=code.replace(/^import .*;\n/gm,'');vm.runInContext(code.slice(0,code.lastIndexOf('start().catch')),context);
  vm.runInContext(`state.books=[{id:'MRK',name:'Mark',numberOfChapters:16},{id:'JHN',name:'John',numberOfChapters:21}];state.book='MRK';state.chapter=1;var navigationLoads=[];loadChapter=async()=>{navigationLoads.push(state.chapter);state.data={translation:{id:'BSB'},chapter:{content:[]}};};`,context);
  // Replace the fixture's passage opening with the same navigation hook used by the app.
  await start(d);await vm.runInContext(`navigate('MRK',1)`,context);vm.runInContext(`document.getElementById('next').disabled=false;move(1);`,context);await tick();assert.ok(d.getElementById('planReflection'));assert.equal(vm.runInContext('state.chapter',context),1);assert.equal(vm.runInContext('navigationLoads.length',context),1);assert.equal(controller.store.entry('mark-v1',1).completed,false);
 });
});

test('a multi-passage day opens the next assigned reading before reflection',async()=>{
 const plan=planCatalog[0],original=plan.sessions[0];plan.sessions[0]={...original,passages:[original.passages[0],{book:'MRK',bookName:'Mark',chapter:2}]};
 try{await ui(async({d,w,opened})=>{await start(d);assert.equal(navigate(d,w,{book:'JHN',chapter:1}),false);await tick();assert.equal(opened[1].chapter,2);assert.equal(d.getElementById('plansPage').hidden,true);assert.equal(navigate(d,w,{book:'MRK',chapter:2,verse:10}),true);assert.equal(navigate(d,w,{book:'MRK',chapter:3}),false);assert.ok(d.getElementById('planReflection'));});}finally{plan.sessions[0]=original;}
});
test('a finished day does not reopen its reflection on reload',async()=>{
 const storage=memory();await ui(async({d})=>{await start(d);d.getElementById('returnToPlan').click();d.getElementById('planComplete').click();},{storage});
 await ui(async({d})=>{await tick();assert.equal(d.getElementById('plansPage').hidden,true);assert.equal(d.getElementById('planReadingBar').hidden,true);},{storage,getCurrentPassage:()=>({book:'MRK',chapter:1})});
});
