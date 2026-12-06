import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const root=new URL('../',import.meta.url);
test('development shell builds without modifying the website and runs without a backend',async()=>{
 const web=new URL('../../dist/index.html',import.meta.url);let before;try{before=await readFile(web);}catch{}
 execFileSync(process.execPath,[fileURLToPath(new URL('scripts/build.mjs',root))]);
 if(before)assert.deepEqual(await readFile(web),before);
 assert.deepEqual((await readdir(new URL('www/',root))).sort(),['index.html','shell.css','shell.js']);
 const fields=new Map(['platform','bridge'].map(id=>[id,{textContent:''}]));
 vm.runInNewContext(await readFile(new URL('www/shell.js',root),'utf8'),{document:{getElementById:id=>fields.get(id)},console});
 assert.equal(fields.get('platform').textContent,'web');assert.match(fields.get('bridge').textContent,/Web preview/);
 const html=await readFile(new URL('www/index.html',root),'utf8');assert.match(html,/connect-src 'none'/);assert.match(html,/viewport-fit=cover/);
});
test('configuration confines native assets locally and disables deployments only for this branch',async()=>{
 const config=JSON.parse(await readFile(new URL('capacitor.config.json',root)));
 assert.equal(config.webDir,'www');assert.equal(config.server,undefined);
 const vercel=JSON.parse(await readFile(new URL('../vercel.json',root)));
 assert.deepEqual(vercel.git.deploymentEnabled,{'feature/capacitor-foundation':false});
});
