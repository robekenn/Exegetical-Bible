import test from 'node:test';
import assert from 'node:assert/strict';
import {createSessionStorage} from '../src/session-storage.js';
import {createGoogleFlow,parseGoogleCallback,GOOGLE_CALLBACK} from '../src/google-flow.js';
const attempt='12345678-1234-4234-8234-123456789abc',key='sb-test-auth-token';
const callback=GOOGLE_CALLBACK+'?attempt='+attempt+'&code=one-use-code';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const values=new Map(),calls=[];let clock=1000;
 const storage={async getItem(k){return values.get(k)??null;},async setItem(k,v){values.set(k,v);},async removeItem(k){values.delete(k);}};
 const auth={projectUrl:'https://test.supabase.co',async signInWithOAuth(options){calls.push(['oauth',options]);await storage.setItem(key+'-code-verifier','secret-verifier');return {data:{url:'https://test.supabase.co/auth/v1/authorize?provider=google'},error:null};},async exchangeCodeForSession(code){calls.push(['exchange',code]);return {data:{session:{user:{id:'test'}}}};},async updateUser(value){calls.push(['update',value]);return {};}};
 const options={auth,storage,sessionKey:key,uuid:()=>attempt,now:()=>clock,open:async url=>{calls.push(['open',url]);},close:async()=>{calls.push(['close']);},schedule:fn=>{options.timeout=fn;return 1;},unschedule:()=>{}};
 const flow=createGoogleFlow(options);return {flow,options,values,calls,auth,storage,setClock:value=>clock=value};
}
async function begun(f){const completed=f.flow.start();await tick();assert.equal(f.calls.filter(c=>c[0]==='open').length,1);return {completed};}
test('native Google uses trusted system browser URL, PKCE and recorded consent',async()=>{
 const f=fixture(),{completed}=await begun(f);
 const request=f.calls[0][1];assert.equal(request.options.skipBrowserRedirect,true);assert.equal(request.options.redirectTo,GOOGLE_CALLBACK+'?attempt='+attempt);
 assert.equal((await f.flow.receive(callback)).handled,true);assert.equal((await completed).error,null);assert.equal(f.values.size,0);
 assert.deepEqual(f.calls.find(c=>c[0]==='exchange'),['exchange','one-use-code']);assert.ok(f.calls.find(c=>c[0]==='update')[1].data.terms_accepted_at);
 assert.equal((await f.flow.receive(callback)).handled,false);
});
test('return URL parser rejects implicit tokens, untrusted destinations and ambiguous queries',()=>{
 assert.ok(parseGoogleCallback(callback));assert.equal(parseGoogleCallback(callback.replace('&code=one-use-code','#error=access_denied&error_description=PRIVATE')).error,true);
 for(const raw of [callback.replace('app.exegetical.bible:','https:'),callback.replace('auth/callback','other/callback'),callback.replace('/callback?','/callback/extra?'),callback.replace('://auth','://user@auth'),callback.replace('://auth','://auth:42'),callback+'&code=duplicate',callback+'&access_token=secret',callback+'#access_token=secret',callback.replace(attempt,'------------------------------------'),callback+'&error=denied',callback.replace('&code=one-use-code',''),callback+'&redirect_to=https://evil.example'])assert.equal(parseGoogleCallback(raw),null,raw);
});
test('callbacks without pending state or with another attempt cannot exchange',async()=>{
 const f=fixture();assert.equal((await f.flow.receive(callback)).handled,false);const {completed}=await begun(f);
 assert.equal((await f.flow.receive(callback.replace(attempt,'22345678-1234-4234-8234-123456789abc'))).handled,false);
 await f.flow.cancel();assert.ok((await completed).error);assert.equal(f.calls.some(c=>c[0]==='exchange'),false);assert.equal(f.values.size,0);
});
test('concurrent warm/launch delivery is exchanged once and a cold app can resume',async()=>{
 const f=fixture(),{completed}=await begun(f);
 const outcomes=await Promise.all([f.flow.receive(callback),f.flow.receive(callback)]);assert.equal(outcomes.filter(r=>r.handled).length,1);assert.equal(f.calls.filter(c=>c[0]==='exchange').length,1);await completed;
 const cold=fixture();cold.values.set(key+'-native-oauth',JSON.stringify({attempt,createdAt:900,acceptedAt:900}));cold.values.set(key+'-code-verifier','secret');assert.equal((await cold.flow.receive(callback)).handled,true);assert.equal(cold.calls.filter(c=>c[0]==='exchange').length,1);
});
test('expired or future-dated attempts and provider errors fail safely',async()=>{
 for(const time of [1000+600001,500]){
  const f=fixture(),{completed}=await begun(f);f.setClock(time);assert.match((await f.flow.receive(callback)).error,/expired/);assert.ok((await completed).error);assert.equal(f.values.size,0);assert.equal(f.calls.some(c=>c[0]==='exchange'),false);
 }
 const f=fixture(),{completed}=await begun(f);assert.match((await f.flow.receive(callback.replace('code=one-use-code','error=access_denied&error_description=PRIVATE'))).error,/cancelled/);assert.doesNotMatch((await completed).error.message,/PRIVATE/);
});
test('browser failure, untrusted authorize URL and missing verifier do not open Google',async()=>{
 for(const mode of ['url','verifier','network']){
  const f=fixture();f.auth.signInWithOAuth=async()=>{if(mode==='network')throw Error('secret');if(mode==='url')f.values.set(key+'-code-verifier','secret');return {data:{url:mode==='url'?'https://evil.example/auth/v1/authorize?provider=google':'https://test.supabase.co/auth/v1/authorize?provider=google'}};};
  assert.ok((await f.flow.start()).error);assert.equal(f.calls.some(c=>c[0]==='open'),false);assert.equal(f.values.size,0);
 }
 const f=fixture();f.options.open=async()=>{throw Error();};const flow=createGoogleFlow(f.options);assert.ok((await flow.start()).error);assert.equal(f.values.size,0);
});
test('parallel starts are rejected and timeout/cancellation allow retry',async()=>{
 const f=fixture(),{completed}=await begun(f);assert.match((await f.flow.start()).error.message,/already/);await f.options.timeout();await tick();assert.match((await completed).error.message,/expired/);assert.equal(f.values.size,0);
 const next=f.flow.start();await tick();await f.flow.cancel();assert.ok((await next).error);
});
test('cancellation during SDK setup removes a verifier written late',async()=>{
 const f=fixture();let resume;f.auth.signInWithOAuth=()=>new Promise(resolve=>{resume=async()=>{await f.storage.setItem(key+'-code-verifier','late');resolve({data:{url:'https://test.supabase.co/auth/v1/authorize?provider=google'}});};});
 const completed=f.flow.start();await tick();await f.flow.cancel();await resume();await tick();assert.ok((await completed).error);assert.equal(f.values.size,0);assert.equal(f.calls.some(c=>c[0]==='open'),false);
});
test('sign-out during exchange invalidates success and ignores late callbacks',async()=>{
 const f=fixture(),{completed}=await begun(f);let resolve;
 f.auth.exchangeCodeForSession=()=>new Promise(r=>resolve=r);const delivered=f.flow.receive(callback);await tick();f.flow.invalidate();await f.storage.removeItem(key);await f.storage.removeItem(key+'-code-verifier');resolve({data:{session:{}}});await delivered;
 assert.ok((await completed).error);assert.equal(f.calls.some(c=>c[0]==='update'),false);assert.equal(f.values.size,0);
});
test('consent metadata outage reports a warning while preserving successful sign-in',async()=>{
 const f=fixture(),{completed}=await begun(f);f.auth.updateUser=async()=>({error:Error('outage')});const delivered=await f.flow.receive(callback);assert.equal(delivered.error,undefined);assert.match(delivered.warning,/consent/);assert.equal((await completed).error,null);
});
test('real Supabase SDK through the secure adapter stores PKCE in the expected vault key and exchanges the returned code',async()=>{
 const {createClient}=await import('@supabase/supabase-js');
 const f=fixture();const requests=[],vault=new Map();
 f.storage=createSessionStorage({async getItem(k){return vault.get(k)??null;},async setItem(k,v){vault.set(k,v);},async removeItem(k){vault.delete(k);},async keys(){return [...vault.keys()];}},key);f.options.storage=f.storage;
 const client=createClient('https://test.supabase.co','public-fixture',{auth:{storage:f.storage,storageKey:key,flowType:'pkce',persistSession:true,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:async(url,init)=>{
  requests.push([url,JSON.parse(init.body)]);
  return new Response(JSON.stringify({access_token:'fixture-token',refresh_token:'fixture-refresh',expires_in:3600,token_type:'bearer',user:{id:'fixture-user'}}),{status:200,headers:{'Content-Type':'application/json'}});
 }}});
 const flow=createGoogleFlow({...f.options,auth:{projectUrl:'https://test.supabase.co',signInWithOAuth:value=>client.auth.signInWithOAuth(value),exchangeCodeForSession:code=>client.auth.exchangeCodeForSession(code),updateUser:async()=>({})}});
 const completed=flow.start();await tick();await tick();
 const authorize=new URL(f.calls.find(c=>c[0]==='open')[1]);assert.equal(authorize.searchParams.get('code_challenge_method'),'s256');assert.ok(authorize.searchParams.get('code_challenge'));
 const verifier=JSON.parse(await f.storage.getItem(key+'-code-verifier'));assert.ok(verifier);
 assert.equal((await flow.receive(callback)).handled,true);assert.equal((await completed).error,null);
 assert.equal(requests.length,1);assert.match(requests[0][0],/\/auth\/v1\/token\?grant_type=pkce$/);assert.equal(requests[0][1].auth_code,'one-use-code');assert.equal(requests[0][1].code_verifier,verifier);
 assert.equal(JSON.parse(await f.storage.getItem(key)).user.id,'fixture-user');client.auth.stopAutoRefresh();
 assert.equal([...vault.keys()].filter(k=>k.includes('code-verifier')).length,0);
 const cancelled=flow.start();await tick();await tick();await flow.cancel();assert.ok((await cancelled).error);assert.equal([...vault.keys()].filter(k=>k.includes('code-verifier')).length,0);await f.storage.clear();assert.equal(vault.size,0);
});

test('startup errors identify safe stages without exposing SDK or browser error details',async()=>{
 const f=fixture();f.auth.signInWithOAuth=async()=>{throw Error('private SDK details');};assert.match((await f.flow.start()).error.message,/PKCE setup/);
 const browser=fixture();browser.options.open=async()=>{throw Error('private callback URL');};const message=(await createGoogleFlow(browser.options).start()).error.message;assert.match(message,/system browser/);assert.doesNotMatch(message,/private/);
});
