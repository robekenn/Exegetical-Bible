import test from 'node:test';import assert from 'node:assert/strict';
import {checkNativeGoogleProvider} from '../src/google-provider.js';
const config={url:'https://fixture.supabase.co',key:'public-key'};
test('Google availability uses a confined native request with only the public key',async()=>{
 const calls=[];const result=await checkNativeGoogleProvider({...config,request:async options=>{calls.push(options);return {status:200,url:options.url,data:JSON.stringify({external:{google:true}})};}});
 assert.equal(result.error,null);assert.deepEqual(calls[0].headers,{apikey:'public-key'});assert.equal(calls[0].url,config.url+'/auth/v1/settings');assert.equal(calls[0].disableRedirects,true);assert.equal(calls[0].method,'GET');assert.equal(calls[0].readTimeout,5000);
});
test('disabled providers, network failures, invalid responses and redirects give safe errors',async()=>{
 for(const response of [{status:200,data:{external:{google:false}}},{status:200,data:'<html>'},{status:403,data:{}},{status:200,data:{external:{google:true}},url:'https://other.supabase.co/auth/v1/settings'},{status:200,data:{}}])assert.ok((await checkNativeGoogleProvider({...config,request:async()=>response})).error);
 const failure=await checkNativeGoogleProvider({...config,request:async()=>{throw Error('private provider details');}});assert.match(failure.error.message,/connection/);assert.doesNotMatch(failure.error.message,/private/);
 let called=false;assert.ok((await checkNativeGoogleProvider({...config,url:'https://evil.test',request:async()=>{called=true;}})).error);assert.equal(called,false);
});
