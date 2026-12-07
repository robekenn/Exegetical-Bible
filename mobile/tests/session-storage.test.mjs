import test from 'node:test';import assert from 'node:assert/strict';
import {createSessionStorage} from '../src/session-storage.js';
const key='sb-fixture-auth-token';
function vault(){const data=new Map();return {data,async getItem(k){return data.get(k)??null;},async setItem(k,v){data.set(k,v);},async removeItem(k){data.delete(k);}};}
test('secure sessions persist and restore without touching browser storage',async()=>{
 const v=vault(),a=createSessionStorage(v,key);await a.setItem(key,'fixture-session');const b=createSessionStorage(v,key);assert.equal(await b.getItem(key),'fixture-session');assert.equal(v.data.get('exegetical-native-'+key),'fixture-session');await b.clear();assert.equal(await a.getItem(key),null);
 assert.throws(()=>a.getItem('other-account'),/Unexpected/);
});
test('sign-out drains an in-flight write then deletes it and fences late refresh writes',async()=>{
 const v=vault();let finish;v.setItem=async(k,value)=>{await new Promise(r=>finish=r);v.data.set(k,value);};
 const a=createSessionStorage(v,key),write=a.setItem(key,'old-session');await new Promise(r=>setImmediate(r));const clear=a.clear();await assert.rejects(a.setItem(key,'late-session'),/ended/);finish();await write;await clear;assert.equal(v.data.size,0);assert.equal(await a.getItem(key),null);
});
test('secure storage errors stay visible and failed clears are retryable',async()=>{
 const v=vault();v.getItem=async()=>{throw Error('Device locked');};const a=createSessionStorage(v,key);await assert.rejects(a.getItem(key),/locked/);
 let fail=true;v.removeItem=async k=>{if(fail)throw Error('Storage unavailable');v.data.delete(k);};await assert.rejects(a.clear(),/unavailable/);fail=false;await a.clear();assert.equal(await a.getItem(key),null);
});
