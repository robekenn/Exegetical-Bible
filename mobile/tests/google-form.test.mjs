import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,copyFile,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';import vm from 'node:vm';
import {build} from 'esbuild';import {JSDOM} from 'jsdom';import {packageAccounts} from '../scripts/package-accounts.mjs';
const repo=fileURLToPath(new URL('../../',import.meta.url));
test('packaged sign-in form shows Google even if WebView networking fails and restores controls after retryable errors',async()=>{
 const temporary=await mkdtemp(join(tmpdir(),'native-google-form-'));let window;
 try{
  const out=pathToFileURL(temporary+'/');
  for(const path of ['account.js','google-auth.js'])await copyFile(join(repo,path),join(temporary,path));
  await packageAccounts(out);
  const account=await readFile(new URL('account.js',out),'utf8'),google=await readFile(new URL('google-auth.js',out),'utf8');
  const bundle=await build({stdin:{contents:account,resolveDir:repo,sourcefile:'account.js'},bundle:true,write:false,format:'cjs',platform:'browser',plugins:[{name:'native-form-fixture',setup(b){
   b.onResolve({filter:/^\/native-account\.js$/},()=>({path:'native',namespace:'fixture'}));
   b.onResolve({filter:/^\/vendor\/supabase\.js$/},()=>({path:'sdk',namespace:'fixture'}));
   b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:args.path==='native'?"export const createNativeClient=async()=>__client,clearNativeSession=async()=>{},openNativeAdmin=()=>{},cancelNativeGoogle=()=>{},onNativeGoogleNotice=()=>{},nativeGoogleAvailable=()=>true,startNativeGoogle=async()=>{__clicked();return {error:Error('Could not check Google sign-in. Check your connection and try again.')};};":"export const createBrowserClient=()=>{throw Error('Website SDK must not run');},parseCookieHeader=()=>[],serializeCookieHeader=()=>'';"}));
   b.onLoad({filter:/\/google-auth\.js$/},()=>({contents:google,resolveDir:repo}));
  }}]});
  const dom=new JSDOM('<button id="accountButton"></button><span id="accountStatus"></span><dialog id="modal"><div id="modalBody"></div></dialog>',{url:'https://localhost/'});window=dom.window;const d=window.document;
  const module={exports:{}};let clicked=0,requests=0;
  const context={module,exports:module.exports,__client:{auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange(){}}},__clicked:()=>clicked++,document:d,window,location:window.location,navigator:window.navigator,localStorage:window.localStorage,sessionStorage:window.sessionStorage,CustomEvent:window.CustomEvent,setTimeout,clearTimeout,setInterval:()=>0,URL,URLSearchParams,AbortSignal,fetch:async()=>{requests++;throw Error('WebView network failed');}};
  vm.runInNewContext(bundle.outputFiles[0].text,context);
  const api=await module.exports.createAccount({initialConfig:{supabaseUrl:'https://fixture.supabase.co',supabaseKey:'public'},background:true,state:{notes:{},highlights:{}},esc:String,toast(){},modal:(_,html)=>{d.getElementById('modalBody').innerHTML=html;},refresh(){},applyPreferences(){},getPreferences:()=>({}),localRead:(_,fallback)=>fallback,localWrite(){}});
  await api.whenReady;api.signIn();
  assert.equal(d.getElementById('googleAuthOptions').hidden,false);assert.equal(requests,0);
  d.getElementById('authEmail').value='draft@example.test';d.getElementById('googleConsent').checked=true;
  await d.getElementById('googleAuthForm').onsubmit({preventDefault(){}});
  assert.equal(clicked,1);assert.match(d.getElementById('googleAuthMessage').textContent,/connection/);assert.equal(d.getElementById('googleSignIn').disabled,false);assert.equal(d.getElementById('authSubmit').disabled,false);assert.equal(d.getElementById('authEmail').value,'draft@example.test');assert.equal(d.getElementById('googleAuthOptions').hidden,false);
 }finally{window?.close();await rm(temporary,{recursive:true,force:true});}
});
