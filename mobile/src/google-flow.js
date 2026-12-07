export const GOOGLE_CALLBACK='app.exegetical.bible://auth/callback';
export const GOOGLE_REDIRECT_ALLOWLIST=GOOGLE_CALLBACK+'?attempt=*';
const MAX_AGE=10*60*1000;
function randomAttempt(){
 const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
export function parseGoogleCallback(raw){
 try{
  const u=new URL(raw);
  if(u.protocol!=='app.exegetical.bible:'||u.hostname!=='auth'||u.pathname!=='/callback'||u.port||u.username||u.password)return null;
  const allowed=new Set(['attempt','code','error','error_code','error_description']);
  for(const key of u.searchParams.keys())if(!allowed.has(key)||u.searchParams.getAll(key).length!==1)return null;
  let providerError=u.searchParams.has('error');
  if(u.hash){
   const fragment=new URLSearchParams(u.hash.slice(1));
   for(const key of fragment.keys())if(!['error','error_code','error_description'].includes(key)||fragment.getAll(key).length!==1)return null;
   if(!fragment.has('error')||providerError||u.searchParams.has('code'))return null;
   providerError=true;
  }
  const attempt=u.searchParams.get('attempt');if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(attempt||''))return null;
  const code=u.searchParams.get('code'),error=providerError;
  if(error&&code||!error&&(!code||code.length>4096))return null;
  return {attempt,code,error};
 }catch{return null;}
}
// All persisted state and the SDK verifier use the same secure storage adapter.
// Callback query strings and provider error text must never be logged/displayed.
export function createGoogleFlow({auth,storage,sessionKey,open,close,now=Date.now,uuid=randomAttempt,schedule=setTimeout,unschedule=clearTimeout}){
 const key=sessionKey+'-native-oauth',verifier=sessionKey+'-code-verifier';
 let active=null,processing=false,starting=false,timer=null,epoch=0;
 const stopTimer=()=>{if(timer!==null)unschedule(timer);timer=null;};
 const result=message=>({error:message?Error(message):null});
 async function clean(){await storage.removeItem(key);if(storage.clearPkce)await storage.clearPkce();else await storage.removeItem(verifier);}
 function finish(value){stopTimer();const pending=active;active=null;pending?.resolve(value);}
 async function cancel(message='Google sign-in was cancelled. Please try again.'){
  if(processing||!active&&!starting)return;
  epoch++;stopTimer();
  try{await clean();finish(result(message));}catch{finish(result('Could not clear the sign-in attempt. Restart the app before trying again.'));}
 }
 async function start(){
  if(starting||processing||active)return result('Google sign-in is already in progress.');
  starting=true;const id=++epoch;let attempt,stage='secure storage';
  let resolve;const completed=new Promise(r=>resolve=r);active={resolve};
  try{
   stage='device security';attempt=uuid();stage='secure storage';active.attempt=attempt;
   await clean();
   if(id!==epoch)throw Error();
   await storage.setItem(key,JSON.stringify({attempt,createdAt:now(),acceptedAt:now()}));
   if(id!==epoch)throw Error();
   stage='PKCE setup';
   const response=await auth.signInWithOAuth({provider:'google',options:{redirectTo:GOOGLE_CALLBACK+'?attempt='+attempt,skipBrowserRedirect:true,scopes:'openid email profile',queryParams:{prompt:'select_account'}}});
   if(response.error||id!==epoch)throw Error();
   stage='authorization URL';
   const u=new URL(response.data?.url);
   const project=new URL(auth.projectUrl);
   if(u.origin!==project.origin||u.pathname!=='/auth/v1/authorize'||u.username||u.password||u.searchParams.get('provider')!=='google')throw Error();
   // OAuth returns only after Supabase has stored the device's PKCE verifier.
   stage='PKCE verification';
   if(!await storage.getItem(verifier))throw Error();
   if(id!==epoch)throw Error();
   timer=schedule(()=>{void cancel('Google sign-in expired. Please try again.');},MAX_AGE);
   stage='system browser';await open(u.href);
  }catch{if(id===epoch)await cancel('Google sign-in could not start ('+stage+'). Sync and rebuild the app, then try again.');else await clean().catch(()=>{});}
  finally{starting=false;}
  return completed;
 }
 async function receive(raw){
  const callback=parseGoogleCallback(raw);if(!callback||processing)return {handled:false};
  // Lock before the first await: App may deliver launch and warm links together.
  processing=true;let consumed=false,outcome={handled:false},completion=null;
  const id=epoch;
  try{
   const pending=JSON.parse(await storage.getItem(key));
   if(!pending||pending.attempt!==callback.attempt||id!==epoch)return outcome;
   consumed=true;stopTimer();
   if(typeof pending.createdAt!=='number'||now()<pending.createdAt||now()-pending.createdAt>MAX_AGE)throw Error('expired');
   if(callback.error)throw Error('cancelled');
   if(!await storage.getItem(verifier)||id!==epoch)throw Error();
   // Consume before exchange; do not accept tokens supplied in a return URL.
   await storage.removeItem(key);
   const response=await auth.exchangeCodeForSession(callback.code);
   if(response.error||!response.data?.session||id!==epoch)throw Error();
   const accepted=pending.acceptedAt;let warning;
   if(typeof accepted==='number'&&accepted<=now()&&now()-accepted<=MAX_AGE){
    // The shared form required consent. A metadata outage must not pretend the
    // already-established SDK session failed; keep the successful account visible.
    try{
     const saved=await auth.updateUser({data:{terms_version:'2026-11-02',terms_accepted_at:new Date(accepted).toISOString()}});
     if(saved.error)throw Error();
    }catch{warning='Signed in. Your consent could not sync; check your profile when connected.';}
   }
   if(id!==epoch)throw Error();
   completion={...result(),warning};outcome={handled:true,warning};
  }catch(error){
   if(consumed){
    const message=error.message==='expired'?'Google sign-in expired. Please try again.':error.message==='cancelled'?'Google sign-in was cancelled. Please try again.':'Google sign-in could not be completed. Please try again.';
    completion=result(message);outcome={handled:true,error:message};
   }
  }finally{
   if(consumed){await clean().catch(()=>{});await close().catch(()=>{});}
   processing=false;
   if(completion&&id===epoch)finish(completion);
  }
  return outcome;
 }
 // Sign-out invalidates state even during an exchange. Secure storage fencing
 // in clearNativeSession prevents late SDK writes from restoring the session.
 function invalidate(){epoch++;finish(result('Your sign-in session changed. Please try again.'));}
 return {start,receive,cancel,invalidate};
}
