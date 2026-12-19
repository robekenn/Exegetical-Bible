import {build} from 'esbuild';
import {packageAccounts} from './package-accounts.mjs';
import {fileURLToPath} from 'node:url';
import {mkdir,copyFile,rm,readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const root=new URL('../',import.meta.url),repo=new URL('../',root),out=new URL('www/',root);
execFileSync(process.execPath,[fileURLToPath(new URL('scripts/build.mjs',repo))],{cwd:fileURLToPath(repo),stdio:'inherit'});
await rm(out,{recursive:true,force:true});
await mkdir(out,{recursive:true});
// Curated frontend-only manifest prevents stale dist files or server assets entering the app.
const assets=JSON.parse(await readFile(new URL('reader-assets.json',root),'utf8'));
for(const asset of assets){
 if(!/^(?:vendor\/)?[a-zA-Z0-9.-]+$/.test(asset)||asset.startsWith('.')||!(/\.(html|css|js)$/.test(asset)))throw Error('Invalid native reader asset');
 const dest=new URL(asset,out);await mkdir(new URL('./',dest),{recursive:true});await copyFile(new URL('dist/'+asset,repo),dest);
}
// Administrative/auth documents are hosted flows, not native account entry points.
for(const path of ['admin','reset-password'])await rm(new URL(path+'/',out),{recursive:true,force:true});
let html=await readFile(new URL('index.html',out),'utf8');
const csp="default-src 'self'; script-src 'self' https://pkg.api.bible; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://fums.api.bible; connect-src 'self' https://fums.api.bible https://*.supabase.co wss://*.supabase.co; object-src 'none'; base-uri 'self'; form-action 'none'; frame-src 'none'";
html=html.replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="'+csp+'">').replace('initial-scale=1','initial-scale=1, viewport-fit=cover').replace('src="/reader-entry.js"','src="/native-reader.js"').replace('</head>','<link rel="stylesheet" href="/native.css"></head>');
await writeFile(new URL('index.html',out),html);await copyFile(new URL('src/native.css',root),new URL('native.css',out));
await packageAccounts(out);
await build({entryPoints:[fileURLToPath(new URL('src/native-account.js',root))],outfile:fileURLToPath(new URL('native-account.js',out)),external:['/vendor/supabase.js'],bundle:true,format:'esm',platform:'browser',target:'es2022'});
await build({entryPoints:[fileURLToPath(new URL('src/reader.js',root))],outfile:fileURLToPath(new URL('native-reader.js',out)),external:['/reader-entry.js'],bundle:true,format:'esm',platform:'browser',target:'es2022'});
// Keep the original bridge diagnostic available for troubleshooting.
await mkdir(new URL('diagnostics/',out));for(const file of ['index.html','shell.css'])await copyFile(new URL('src/'+file,root),new URL('diagnostics/'+file,out));
await build({entryPoints:[fileURLToPath(new URL('src/shell.js',root))],outfile:fileURLToPath(new URL('diagnostics/shell.js',out)),bundle:true,format:'esm',platform:'browser',target:'es2022'});
console.log('Built the bundled native reader with secure email and Google accounts in mobile/www. Website source unchanged.');
