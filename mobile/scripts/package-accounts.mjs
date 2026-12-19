import {readFile,writeFile} from 'node:fs/promises';
export async function packageAccounts(out){
 let source=await readFile(new URL('account.js',out),'utf8');
 const once=(before,after)=>{if(source.split(before).length!==2)throw Error('Shared account source changed; review native packaging: '+before);source=source.replace(before,after);};
 once("createBrowserClient(config.supabaseUrl,config.supabaseKey,","await createNativeClient(config.supabaseUrl,config.supabaseKey,");
 once('function endSession(revoke=false){','async function endSession(revoke=false){');
 once('  locallyEnded=true;\n  const options=',"  locallyEnded=true;\n  try{await clearNativeSession();}catch{locallyEnded=false;toast('Unable to clear secure sign-in. Retry signing out before closing the app.');return;}\n  const options=");
 once('const legacy=localRead(authKey,null);','const legacy=null; // Never import native session material from browser storage.');
 once("adminButton.onclick=()=>location.assign('/admin/');","adminButton.onclick=()=>{void openNativeAdmin().catch(()=>toast('Could not open the admin portal.'));};");
 source="import {createNativeClient,clearNativeSession,openNativeAdmin,cancelNativeGoogle,onNativeGoogleNotice} from '/native-account.js';\n"+source;
 once(' let googleEnabled=false;', ' onNativeGoogleNotice(toast);\n let googleEnabled=false;');
 // Keep the shared form, but disable parallel password submission while the
 // system browser owns the pending sign-in attempt.
 once("    const {error}=await signInWithGoogle(client,location.origin);", "    if(submit.disabled)throw Error('Finish the current email sign-in before continuing with Google.');\n    const passwordControls=[...form.querySelectorAll('input,button')];passwordControls.forEach(el=>el.disabled=true);\n    const authDialog=$('modal');const cancelGoogle=()=>{void cancelNativeGoogle();};authDialog.addEventListener('close',cancelGoogle,{once:true});\n    let googleResult;try{googleResult=await signInWithGoogle(client,location.origin);}finally{authDialog.removeEventListener('close',cancelGoogle);passwordControls.forEach(el=>el.disabled=false); }\n    const {error}=googleResult;\n    if(!error&&googleForm.isConnected){$('modal').close();sessionStorage.removeItem('exegetical-google-consent');toast(googleResult.warning||'Signed in.');}");
 await writeFile(new URL('account.js',out),source);
 let google=await readFile(new URL('google-auth.js',out),'utf8');
 const before="return client.auth.signInWithOAuth({provider:'google',options:{redirectTo:origin+'/auth/callback',scopes:'openid email profile',queryParams:{prompt:'select_account'}}});";
 if(google.split(before).length!==2)throw Error('Review native Google sign-in adapter');
 const availability="export async function googleProviderAvailable(config,request=fetch){\n if(!config.supabaseUrl||!config.supabaseKey)return false;\n try{const r=await request(config.supabaseUrl+'/auth/v1/settings',{headers:{apikey:config.supabaseKey},signal:AbortSignal.timeout(4000)});if(!r.ok)return false;return (await r.json()).external?.google===true;}catch{return false;}\n}";
 if(google.split(availability).length!==2)throw Error('Review native Google provider availability adapter');
 google=google.replace(availability,'export async function googleProviderAvailable(config){return nativeGoogleAvailable(config); }');
 google="import {startNativeGoogle,nativeGoogleAvailable} from '/native-account.js';\n"+google.replace(before,'return startNativeGoogle(client);');
 await writeFile(new URL('google-auth.js',out),google);
}
