import test from 'node:test';import assert from 'node:assert/strict';
import {createReaderFetch,externalDestination,API_ORIGIN} from '../src/transport.js';
for(const localOrigin of ['capacitor://localhost','https://localhost'])test('public transport is fixed-origin and strips native auth config: '+localOrigin,async()=>{
 const calls=[];const f=createReaderFetch({localOrigin,fetchLocal:async()=>new Response('local'),request:async options=>{calls.push(options);return {status:200,url:options.url,data:{esvEnabled:true,supabaseUrl:'private-test',supabaseKey:'key'}};}});
 const response=await f('/api/config');assert.deepEqual(await response.json(),{esvEnabled:true,supabaseUrl:null,supabaseKey:null});
 await f('/api/bible?path=BSB%2FJHN%2F1.json',{headers:{Authorization:'secret'}});assert.ok(calls[1].url.startsWith(API_ORIGIN+'/api/bible?'));assert.equal(calls[1].headers,undefined);assert.equal(calls[1].disableRedirects,true);
 await assert.rejects(f('/api/account',{method:'POST'}),/not enabled/);await assert.rejects(f('/api/bible',{method:'POST'}),/not enabled/);
 assert.equal(await(await f('/reader-entry.js')).text(),'local');
 assert.equal(externalDestination('/privacy/',localOrigin),API_ORIGIN+'/privacy/');assert.equal(externalDestination('#reader',localOrigin),null);assert.equal(externalDestination('javascript:alert(1)',localOrigin),null);assert.equal(externalDestination('https://evil.test@trusted.test',localOrigin),null);
});
test('abort suppresses late bridge data and redirects/invalid bodies fail closed',async()=>{
 let done;const c=new AbortController();const f=createReaderFetch({localOrigin:'capacitor://localhost',fetchLocal:()=>{},request:()=>new Promise(r=>done=r)});const pending=f('/api/bible',{signal:c.signal});c.abort();await assert.rejects(pending,{name:'AbortError'});done({status:200,data:{text:'late'}});
 for(const result of [{status:200,url:'https://evil.test',data:{}},{status:200,data:'<html>error</html>'}]){const fetcher=createReaderFetch({localOrigin:'https://localhost',request:async()=>result});await assert.rejects(fetcher('/api/bible'));}
});
