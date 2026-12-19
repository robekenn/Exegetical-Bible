import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const root=new URL('../',import.meta.url);
test('native reader packaging preserves website output and retains an isolated bridge diagnostic',async()=>{
 const web=new URL('../../dist/index.html',import.meta.url);let before;try{before=await readFile(web);}catch{}
 execFileSync(process.execPath,[fileURLToPath(new URL('scripts/build.mjs',root))]);
 if(before)assert.deepEqual(await readFile(web),before);
 const files=await readdir(new URL('www/',root));assert.ok(files.includes('native-reader.js'));assert.ok(!files.includes('api'));assert.ok(!files.includes('admin'));assert.ok(!files.includes('reset-password'));
 const fields=new Map(['platform','bridge'].map(id=>[id,{textContent:''}]));
 vm.runInNewContext(await readFile(new URL('www/diagnostics/shell.js',root),'utf8'),{document:{getElementById:id=>fields.get(id)},console});
 assert.equal(fields.get('platform').textContent,'web');assert.match(fields.get('bridge').textContent,/Web preview/);
 const html=await readFile(new URL('www/index.html',root),'utf8');assert.match(html,/form-action 'none'/);assert.match(html,/native-reader.js/);assert.match(html,/viewport-fit=cover/);
});
test('configuration confines native assets locally and disables deployments only for this branch',async()=>{
 const config=JSON.parse(await readFile(new URL('capacitor.config.json',root)));
 assert.equal(config.webDir,'www');assert.equal(config.server,undefined);
 const vercel=JSON.parse(await readFile(new URL('../vercel.json',root)));
 for(const branch of ['feature/capacitor-foundation','feature/capacitor-reader','fix/capacitor-safe-area','feature/capacitor-accounts','feature/capacitor-google-auth','fix/capacitor-google-visibility'])assert.equal(vercel.git.deploymentEnabled[branch],false);assert.equal(vercel.git.deploymentEnabled.main,undefined);
});

test('native account packaging leaves the website client intact and routes native OAuth through the secure browser flow',async()=>{
 const native=await readFile(new URL('www/account.js',root),'utf8'),web=await readFile(new URL('../account.js',root),'utf8');
 assert.match(native,/await createNativeClient\(/);assert.doesNotMatch(native,/const legacy=localRead\(authKey/);assert.match(native,/await clearNativeSession\(\)/);
 assert.match(web,/createBrowserClient\(config.supabaseUrl/);assert.doesNotMatch(web,/native-account.js/);
 const google=await readFile(new URL('www/google-auth.js',root),'utf8');assert.match(google,/return startNativeGoogle\(client\)/);assert.doesNotMatch(google,/redirectTo:origin/);assert.match(google,/return nativeGoogleAvailable\(config\)/);assert.doesNotMatch(google,/AbortSignal.timeout\(4000\)/);
});
