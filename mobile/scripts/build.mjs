import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {mkdir,copyFile,rm} from 'node:fs/promises';
// Resolve against this file so commands never write into the website dist/.
const root=new URL('../',import.meta.url),out=new URL('www/',root);
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
for(const file of ['index.html','shell.css'])await copyFile(new URL('src/'+file,root),new URL(file,out));
await build({entryPoints:[fileURLToPath(new URL('src/shell.js',root))],outfile:fileURLToPath(new URL('shell.js',out)),bundle:true,format:'esm',platform:'browser',target:'es2022'});
console.log('Built the local Capacitor development shell in mobile/www. Reader integration is phase 2.');
