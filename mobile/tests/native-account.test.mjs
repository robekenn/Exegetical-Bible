import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';
async function fixture(available=true){
 const data=new Map(),calls=[],handlers={};const client={auth:{startAutoRefresh(){calls.push('start');},stopAutoRefresh(){calls.push('stop');}}};
 const h={CapacitorHttp:{async request(){throw Error('Offline');}},Capacitor:{isNativePlatform:()=>true,isPluginAvailable:()=>available},SecureStorage:{async setSynchronize(value){calls.push(['sync',value]);},async setDefaultKeychainAccess(value){calls.push(['access',value]);},async getItem(k){return data.get(k)??null;},async setItem(k,v){data.set(k,v);},async removeItem(k){data.delete(k);}},App:{async addListener(name,fn){handlers[name]=fn;},async getLaunchUrl(){return undefined;},async getState(){return {isActive:true};}},createClient(url,key,options){h.options=options;return client;},Browser:{async addListener(name,fn){handlers[name]=fn;},async close(){},async open(value){calls.push(value);}}};
 const sources={'@capacitor/core':'export const Capacitor=__nativeHarness.Capacitor,CapacitorHttp=__nativeHarness.CapacitorHttp;','@aparajita/capacitor-secure-storage':'export const SecureStorage=__nativeHarness.SecureStorage,KeychainAccess={whenUnlockedThisDeviceOnly:1};','@capacitor/app':'export const App=__nativeHarness.App;','@capacitor/browser':'export const Browser=__nativeHarness.Browser;','/vendor/supabase.js':'export const createClient=__nativeHarness.createClient;'};
 const result=await build({entryPoints:[new URL('../src/native-account.js',import.meta.url).pathname],bundle:true,write:false,format:'cjs',platform:'node',plugins:[{name:'native-fixtures',setup(b){b.onResolve({filter:/.*/},args=>sources[args.path]?{path:args.path,namespace:'fixture'}:null);b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:sources[args.path]}));}}]});
 const module={exports:{}};new Function('module','exports','__nativeHarness','localStorage',result.outputFiles[0].text)(module,module.exports,h,{getItem:()=>null,setItem(){}});return {api:module.exports,h,calls,data,handlers,client};
}
test('native client uses secure PKCE storage, lifecycle refresh and explicit secure sign-out',async()=>{
 const f=await fixture();assert.equal(await f.api.createNativeClient('https://fixture.supabase.co','public'),f.client);const a=f.h.options.auth;
 assert.equal(a.flowType,'pkce');assert.equal(a.detectSessionInUrl,false);assert.deepEqual(f.calls.slice(0,2),[['sync',false],['access',1]]);
 await a.storage.setItem(a.storageKey,'fixture-token');f.handlers.appStateChange({isActive:false});assert.equal(f.calls.at(-1),'stop');f.handlers.appStateChange({isActive:true});assert.equal(f.calls.at(-1),'start');
 await f.api.clearNativeSession();assert.equal(f.data.size,0);const length=f.calls.length;f.handlers.appStateChange({isActive:true});assert.equal(f.calls.length,length);await assert.rejects(a.storage.setItem(a.storageKey,'late'));
});
test('missing or locked native secure storage never falls back to a browser session',async()=>{
 const absent=await fixture(false);assert.equal(await absent.api.createNativeClient('https://fixture.supabase.co','public'),null);assert.equal(absent.h.options,undefined);
 const locked=await fixture();locked.h.SecureStorage.getItem=async()=>{throw Error('Locked');};assert.equal(await locked.api.createNativeClient('https://fixture.supabase.co','public'),null);assert.equal(locked.h.options,undefined);
});

test('native Google stays visible without a WebView provider probe and reports retryable failures on click',async()=>{
 const f=await fixture();const config={supabaseUrl:'https://fixture.supabase.co',supabaseKey:'public'};
 assert.equal(f.api.nativeGoogleAvailable(config),false);
 await f.api.createNativeClient(config.supabaseUrl,config.supabaseKey);
 assert.equal(f.api.nativeGoogleAvailable(config),true);
 assert.equal(f.api.nativeGoogleAvailable({...config,supabaseUrl:'https://other.supabase.co'}),false);
 assert.match((await f.api.startNativeGoogle(f.client)).error.message,/connection/);
 assert.equal(f.api.nativeGoogleAvailable(config),true);
 f.h.CapacitorHttp.request=async()=>({status:200,data:{external:{google:false}}});
 assert.match((await f.api.startNativeGoogle(f.client)).error.message,/unavailable/);
 await f.api.clearNativeSession();assert.equal(f.api.nativeGoogleAvailable(config),false);
});

test('closing the form during the native provider check prevents a late browser launch',async()=>{
 const f=await fixture();await f.api.createNativeClient('https://fixture.supabase.co','public');let finish;
 f.h.CapacitorHttp.request=()=>new Promise(resolve=>finish=resolve);
 const pending=f.api.startNativeGoogle(f.client);await f.api.cancelNativeGoogle();
 finish({status:200,data:{external:{google:true}}});assert.match((await pending).error.message,/cancelled/);assert.equal(f.calls.some(value=>value?.url),false);
});
