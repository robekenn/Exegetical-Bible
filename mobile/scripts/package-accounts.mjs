import {readFile,writeFile} from 'node:fs/promises';
export async function packageAccounts(out){
 let source=await readFile(new URL('account.js',out),'utf8');
 const once=(before,after)=>{if(source.split(before).length!==2)throw Error('Shared account source changed; review native packaging: '+before);source=source.replace(before,after);};
 once("createBrowserClient(config.supabaseUrl,config.supabaseKey,","await createNativeClient(config.supabaseUrl,config.supabaseKey,");
 once('function endSession(revoke=false){','async function endSession(revoke=false){');
 once('  locallyEnded=true;\n  const options=',"  locallyEnded=true;\n  try{await clearNativeSession();}catch{locallyEnded=false;toast('Unable to clear secure sign-in. Retry signing out before closing the app.');return;}\n  const options=");
 once('const legacy=localRead(authKey,null);','const legacy=null; // Never import native session material from browser storage.');
 once("adminButton.onclick=()=>location.assign('/admin/');","adminButton.onclick=()=>{void openNativeAdmin().catch(()=>toast('Could not open the admin portal.'));};");
 source="import {createNativeClient,clearNativeSession,openNativeAdmin} from '/native-account.js';\n"+source;
 await writeFile(new URL('account.js',out),source);
 let google=await readFile(new URL('google-auth.js',out),'utf8');
 const signature='export async function googleProviderAvailable(config,request=fetch){';
 if(google.split(signature).length!==2)throw Error('Review native Google availability adapter');
 google=google.replace(signature,signature+'\n if(config.nativeEmailOnly)return false;');await writeFile(new URL('google-auth.js',out),google);
}
