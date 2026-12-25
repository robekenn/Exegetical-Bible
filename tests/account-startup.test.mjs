import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import {setupPolish} from '../polish.js';
const tick=()=>new Promise(r=>setImmediate(r));
const session=id=>({user:{id,email:id+'@example.test'},access_token:'fixture'});
const config={supabaseUrl:'https://project.supabase.co',supabaseKey:'fixture'};
async function harness(client,run,{fetcher}={}){
 const dom=new JSDOM('<button id="accountButton"></button><span id="accountStatus"></span><dialog id="modal"><div id="modalBody"></div></dialog>',{url:'https://example.test/'}),w=dom.window,d=w.document;
 d.getElementById('modal').close=function(){this.open=false;};
 const globals={document:d,window:w,location:w.location,navigator:w.navigator,localStorage:w.localStorage,sessionStorage:w.sessionStorage,CustomEvent:w.CustomEvent,setInterval:()=>0,__startupClient:client,fetch:fetcher|| (async()=>({ok:true,json:async()=>({external:{google:false}})}))};
 const previous=new Map(Object.keys(globals).map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 try{
  for(const [k,v]of Object.entries(globals))Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});
  let source=await readFile(new URL('../account.js',import.meta.url),'utf8');
  source=source.replace(/import \{createBrowserClient,parseCookieHeader,serializeCookieHeader\} from '\/vendor\/supabase.js';/,"const createBrowserClient=()=>globalThis.__startupClient,parseCookieHeader=()=>[],serializeCookieHeader=()=>'';");
  source=source.replace(/from '(\.\/[^']+)'/g,(_,path)=>'from '+JSON.stringify(new URL('../'+path.slice(2),import.meta.url).href));
  const {createAccount}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64')+'#'+Math.random());
  const state={notes:{},highlights:{}},cache=new Map(),toasts=[];
  const account=await createAccount({state,initialConfig:config,background:true,requestTimeout:40,esc:String,toast:v=>toasts.push(v),modal:(_,html)=>{d.getElementById('modal').open=true;d.getElementById('modalBody').innerHTML=html;},refresh(){},applyPreferences(){},getPreferences:()=>({}),localRead:(k,fallback)=>cache.get(k)??fallback,localWrite:(k,v)=>cache.set(k,structuredClone(v))});
  await run({account,w,d,state,cache,toasts});
 }finally{w.close();for(const [k,v]of previous)if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k];}
}

test('a hung session restore returns controls immediately, blocks edits, and offers a safe retry',async()=>{
 let resolveLate,attempts=0;
 const client={auth:{getSession:()=>++attempts===1?new Promise(r=>resolveLate=r):Promise.resolve({data:{session:null}}),onAuthStateChange(){}}};
 await harness(client,async({account,d,state,cache})=>{
  assert.equal(account.canEdit(),false);assert.match(account.status(),/Loading account/);
  state.notes['JHN.1.1']={text:'Uncommitted fixture'};account.changed();assert.equal(cache.size,0);state.notes={};
  d.getElementById('accountButton').click();assert.equal(d.getElementById('retryAccountStartup').disabled,true);await account.whenReady;assert.equal(d.getElementById('retryAccountStartup').disabled,false);assert.match(d.getElementById('accountStartupMessage').textContent,/too long/);assert.equal(account.canEdit(),false);assert.match(account.status(),/attention/);
  d.getElementById('accountButton').click();assert.match(d.getElementById('modalBody').textContent,/too long/);
  d.getElementById('retryAccountStartup').click();await tick();assert.equal(account.canEdit(),true);assert.equal(account.getUser(),null);
  resolveLate({data:{session:session('old-account')}});await tick();assert.equal(account.getUser(),null);assert.deepEqual(state.notes,{});
 });
});

test('timed-out note hydration keeps the identified account isolated and does not enable editing',async()=>{
 const client={auth:{getSession:async()=>({data:{session:session('reader')}}),getUser:async()=>({error:null}),onAuthStateChange(){}},from(){return {select(){return this;},eq(){return this;},order(){return this;},range:()=>new Promise(()=>{})};}};
 await harness(client,async({account,state,cache})=>{
  await tick();assert.equal(account.getUser().id,'reader');assert.equal(account.canEdit(),false);
  await account.whenReady;assert.equal(account.canEdit(),false);assert.match(account.status(),/Account not ready/);assert.equal(account.cacheKey('exegetical-notes'),'exegetical-user-reader-exegetical-notes');assert.deepEqual(state.notes,{});assert.equal(cache.has('exegetical-notes'),false);
 });
});

test('a newer auth event wins over a delayed initial session response',async()=>{
 let resolveInitial,authChanged;
 const client={auth:{getSession:()=>new Promise(r=>resolveInitial=r),onAuthStateChange:fn=>authChanged=fn}};
 await harness(client,async({account})=>{
  authChanged('SIGNED_OUT',null);await new Promise(r=>setTimeout(r,5));assert.equal(account.canEdit(),true);
  resolveInitial({data:{session:session('stale')}});await account.whenReady;assert.equal(account.getUser(),null);assert.equal(account.canEdit(),true);
 });
});

test('reader readiness clears a prior slow-loading banner while account initialization is still pending',()=>{
 const dom=new JSDOM('<div id="appLoading"></div><div id="appShell" inert aria-busy="true"></div><p id="startupNotice" hidden></p>'),w=dom.window,d=w.document;let expire;
 w.setTimeout=fn=>{expire=fn;return 1;};w.clearTimeout=()=>{};setupPolish(d,w);expire();assert.equal(d.getElementById('startupNotice').hidden,false);
 d.dispatchEvent(new w.Event('reader-ready'));assert.equal(d.getElementById('startupNotice').hidden,true);assert.equal(d.getElementById('appShell').inert,false);w.close();
});

test('real app startup wires plans and community before waiting for cloud hydration',async()=>{
 const source=await readFile(new URL('../app.js',import.meta.url),'utf8');
 const start=source.slice(source.indexOf('async function start(){'),source.indexOf('start().catch'));
 let finishAccount,complete=false,options;const calls=[];
 const account={config:{},whenReady:new Promise(r=>finishAccount=r),isUser:()=>true};
 const context={state:{translations:[]},startupConfig:config,loadId:3,document:{dispatchEvent:e=>calls.push(e.type)},CustomEvent:class{constructor(type){this.type=type;}},window:{},location:{search:''},URLSearchParams,setupBookSidebar:()=>({}),setupForegroundScroll:()=>({}),setupPassageHighlights:()=>({}),setupStreak:()=>({}),setupMobile(){},setupDesktopPanels(){},init:async()=>{},createAccount:async o=>{options=o;return account;},setupBetaAccess:()=>({enabled:false}),setupMemorization:()=>calls.push('memory'),api(){},reportBibleView(){},setupPlans:()=>calls.push('plans'),trackStudyActivity(){},createCommunity:()=>calls.push('community'),renderStudy(){},esc:String,toast(){},navigate(){},openVerseSearch(){},save(){},renderChapter(){},stored(){},setFavorites(){},exportNotes(){},applyAccountPreferences(){},modal(){}};
 vm.runInNewContext(start+'\nthis.begin=start;',context);const pending=context.begin().then(()=>complete=true);await tick();assert.equal(complete,false);assert.deepEqual(calls,['reader-ready','memory','plans','community']);assert.equal(options.background,true);assert.equal(options.initialConfig,config);finishAccount();await pending;assert.equal(complete,true);
});

test('provider discovery never blocks controls or clears a typed sign-in draft',async()=>{
 let resolveProvider;
 const client={auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange(){}}};
 await harness(client,async({account,d})=>{
  await account.whenReady;account.signIn();d.getElementById('authEmail').value='draft@example.test';
  assert.equal(d.getElementById('googleAuthOptions').hidden,true);
  resolveProvider({ok:true,json:async()=>({external:{google:true}})});await tick();
  assert.equal(d.getElementById('googleAuthOptions').hidden,false);assert.equal(d.getElementById('authEmail').value,'draft@example.test');
 },{fetcher:()=>new Promise(r=>resolveProvider=r)});
});
