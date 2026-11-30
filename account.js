import {passwordFitsProvider} from './password-policy.js';
import {googleProviderAvailable,signInWithGoogle} from './google-auth.js';
import {createPreferenceSync,savingStatus,favoriteIds,applyFavoriteChanges,favoriteStorageKey} from './preference-sync.js';
import {accountMenu} from './account-menu.js';
import {clearAccountCache} from './security-model.js';
import {revealAdminButton} from './account-access.js';
import {persistentCookieOptions} from './session-options.js';
import {createBrowserClient,parseCookieHeader,serializeCookieHeader} from '/vendor/supabase.js';
import {applyStudyPayload,studyEntryCopyConflicts,withExistingTags,payloadFor,recordsToState,validatePayload,mergeRemoteStudy} from './sync-model.js';
function bounded(value,ms,message='Your account took too long to respond. Please try again.'){
 let timer;return Promise.race([Promise.resolve(value),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms);})]).finally(()=>clearTimeout(timer));
}
export async function createAccount({state,esc,modal,toast,refresh,applyPreferences,getPreferences,localRead,localWrite,applyFavorites=()=>{},exportBackup=()=>{},initialConfig=null,background=false,requestTimeout=10000}){
 const $=id=>document.getElementById(id);
 const callbackFailed=location.pathname==='/auth/callback'&&(new URLSearchParams(location.hash.slice(1)).has('error')||new URLSearchParams(location.search).has('error'));
 let config=initialConfig;try{config??=await bounded(fetch('/api/config',{signal:AbortSignal.timeout(requestTimeout)}).then(r=>r.json()),requestTimeout);}catch{config={};}
 const authKey=config.supabaseUrl?'sb-'+new URL(config.supabaseUrl).hostname.split('.')[0]+'-auth-token':null;
 let locallyEnded=false,sessionToken;
 const fenceKey=authKey+'-local-signout';
 const fence=()=>{try{return localStorage.getItem(fenceKey);}catch{return null;}};
 const initialFence=fence();
 const sessionEnded=()=>locallyEnded||fence()!==initialFence;
 const authCookie=name=>name===authKey||name.startsWith(authKey+'.')||name.startsWith(authKey+'-');
 let client=config.supabaseUrl&&config.supabaseKey?createBrowserClient(config.supabaseUrl,config.supabaseKey,{cookies:{getAll:()=>parseCookieHeader(document.cookie),setAll:items=>{
  if(sessionEnded())return;
  for(const {name,value,options}of items)document.cookie=serializeCookieHeader(name,value,persistentCookieOptions(options,location.protocol==='https:'));
 }},auth:{flowType:'implicit',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null;
 let googleEnabled=false;
 const providerReady=googleProviderAvailable(config).then(enabled=>{googleEnabled=enabled;const options=$('googleAuthOptions');if(options)options.hidden=!enabled;});
 let user=null,ready=false,epoch=0,running=false,prefTimer,refreshing=false,initializing=Boolean(client),initialError='',authVersion=0,initialTask=null;
 const dirty=new Map(),revisions=new Map(),conflicts=new Set();let syncError='',preferenceSync=null;
 const device={notes:localRead('exegetical-notes',{}),highlights:localRead('exegetical-highlights',{})};
 let favoritesReady=false,favoriteRevision=0;
 let accountFavorites=[];
 const migratedFavoritesKey=favoriteStorageKey+'-migrated';
 const prefix=()=>user?'exegetical-user-'+user.id:'exegetical';
 function indicator(text){$('accountStatus').textContent=text;if($('saveStatus'))$('saveStatus').textContent=user?text:'Saved on this device.';}
 function cache(){if(!user)return;localWrite(prefix()+'-notes',state.notes);localWrite(prefix()+'-highlights',state.highlights);localWrite(prefix()+'-pending',Object.fromEntries(dirty));}
 function saveState(){if(!user&&(initializing||initialError))return {text:initialError?'Account needs attention':'Loading account…',detail:initialError||'You can keep reading while your account connects. Notes will be available after it loads.',attention:Boolean(initialError),saving:initializing};return savingStatus({signedIn:Boolean(user),ready,conflicts:conflicts.size,noteError:syncError,notesPending:dirty.size,preferencesPending:Boolean(preferenceSync?.pending),preferencesError:preferenceSync?.error,online:navigator.onLine!==false});}
 function display(){ if(!user||!$('accountButton').classList.contains('has-account-avatar'))$('accountButton').textContent=user?'My account':initializing?'Connecting…':initialError?'Retry account':'Sign in';$('accountButton').disabled=false;const startupRetry=$('retryAccountStartup');if(startupRetry){startupRetry.disabled=initializing;startupRetry.hidden=ready&&!initializing&&!initialError;startupRetry.textContent=initializing?'Connecting…':'Try again';$('accountStartupMessage').textContent=initialError||(ready?'Your account is ready. Close this window to continue.':'Your account is connecting. You can keep reading while it loads.');}const status=saveState();indicator(!client?'Accounts unavailable':status.text);$('accountStatus').title=status.detail;const panel=document.querySelector('.account-sync');if(panel){panel.classList.toggle('needs-attention',status.attention);panel.querySelector('strong').textContent=status.saving?'Saving changes':status.attention?'Sync needs attention':'All caught up';panel.querySelector('small').textContent=status.detail;panel.querySelector(':scope > span').textContent=status.saving?'↻':status.attention?'!':'✓';}}
 function currentPayloads(){const keys=new Set([...Object.keys(state.notes),...Object.keys(state.highlights)]);return new Map([...keys].map(k=>[k,payloadFor(k,state.notes,state.highlights)]));}
 async function push(){if(!user||!ready||running||!dirty.size)return;running=true;const runEpoch=epoch;const owner=user.id;syncError='';try{for(const [k,payload]of dirty){if(conflicts.has(k))continue;const {data,error}=await client.rpc('save_study_entry',{p_passage:k,p_payload:payload,p_revision:revisions.get(k)||0});if(runEpoch!==epoch||owner!==user?.id)return;if(error){if(error.code==='PT409'||error.code==='40001'){conflicts.add(k);continue;}throw error;}revisions.set(k,Number(data[0].revision));if(dirty.get(k)===payload)dirty.delete(k);cache();} }catch(e){syncError=e.message;toast('Your changes are safe on this device, but have not synced. Open My account to retry.');}finally{running=false;display();if(runEpoch===epoch&&dirty.size&&!syncError&&[...dirty.keys()].some(k=>!conflicts.has(k)))setTimeout(push,250);}}
 function changed(){if(!ready||initializing){toast('Wait for your account to load before editing.');return;}if(!user){device.notes=state.notes;device.highlights=state.highlights;return;}const now=currentPayloads();const previous=lastSnapshot;for(const k of new Set([...now.keys(),...previous.keys()])){const next=now.get(k)||payloadFor(k,{},{});if(JSON.stringify(now.get(k))!==JSON.stringify(previous.get(k)))dirty.set(k,next);}lastSnapshot=now;cache();display();clearTimeout(changeTimer);changeTimer=setTimeout(push,600);}
 let lastSnapshot=new Map(),changeTimer;
 function showFavorites(ids){
  accountFavorites=favoriteIds(ids);
  if(user)localWrite(prefix()+'-favorite-translations',accountFavorites);
  applyFavorites(accountFavorites);
 }
 function readPreferences(owner){
  return bounded(client.from('study_preferences').select('settings').eq('user_id',owner).maybeSingle(),requestTimeout);
 }
 function queuePreferences(favoriteChanges={}){
  if(!user||!ready||!favoritesReady)return;
  const changes={...preferenceSync.pending?.favoriteChanges,...favoriteChanges};
  preferenceSync.queue({...getPreferences(),favoriteChanges:changes});
 }
 function changeFavorite(id,selected){
  if(!user||!favoritesReady){
   toast('Wait for your account to load before changing favorites.');
   return false;
  }
  favoriteRevision++;
  const changes={[id]:selected};
  showFavorites(applyFavoriteChanges(accountFavorites,changes));
  queuePreferences(changes);
  return true;
 }
 async function loadCloud(session,force=false){if(sessionEnded()&&session)return;sessionToken=session?.access_token;const next=session?.user||null;if(!force&&next?.id===user?.id&&ready)return;if(!next&&!user&&ready)return;if(user&&!next){
  if($('modal')?.open)$('modal').close();
  $('modalBody')?.replaceChildren();
 }
 const id=++epoch;clearTimeout(changeTimer);clearTimeout(prefTimer);preferenceSync?.dispose();preferenceSync=null;user=next;document.dispatchEvent(new CustomEvent('study-auth-changed',{detail:{id:user?.id||null}}));ready=false;favoritesReady=false;dirty.clear();revisions.clear();conflicts.clear();syncError='';
 if(!user){showFavorites(localRead(favoriteStorageKey,[]));state.notes=localRead('exegetical-notes',{});state.highlights=localRead('exegetical-highlights',{});ready=true;refresh();display();return;}
 const settingsKey=prefix()+'-pending-preferences';
 preferenceSync=createPreferenceSync({
  initial:localRead(settingsKey,null),
  persist:value=>localWrite(settingsKey,value),
  isCurrent:()=>id===epoch&&Boolean(user),
  onChange:display,
  async send({favoriteChanges,...settings}){
   // Reading activity on another device must not overwrite newer favorites.
   const {data,error}=await readPreferences(next.id);
   if(error)return {error};
   if(id!==epoch)return {};
   settings.favoriteTranslations=applyFavoriteChanges(data?.settings?.favoriteTranslations,favoriteChanges);
   return client.from('study_preferences').upsert({user_id:next.id,settings});
  }
 });
 showFavorites(localRead(prefix()+'-favorite-translations',[]));
 state.notes=localRead(prefix()+'-notes',{});state.highlights=localRead(prefix()+'-highlights',{});refresh();display();
 try{const pending=localRead(prefix()+'-pending',{});for(const [k,p]of Object.entries(pending))if(validatePayload(k,p))dirty.set(k,p);
 const rows=[];for(let offset=0;;offset+=1000){const {data,error}=await bounded(client.from('study_entries').select('*').eq('user_id',next.id).order('passage').range(offset,offset+999),requestTimeout);if(id!==epoch)return;if(error)throw error;rows.push(...data);if(data.length<1000)break;}
 if(id!==epoch)return;for(const r of rows)revisions.set(r.passage,Number(r.revision));const cloud=recordsToState(rows);
 // Pending edits retain their original base revision across reloads, so stale edits conflict safely.
 const savedRevs=localRead(prefix()+'-revisions',{});for(const [k,p]of dirty){revisions.set(k,Number(savedRevs[k]||0));applyStudyPayload(k,p,cloud.notes,cloud.highlights);}
 state.notes=cloud.notes;state.highlights=cloud.highlights;lastSnapshot=currentPayloads();ready=true;cache();refresh();display();
 const {data:prefs,error}=await readPreferences(next.id);
 if(id!==epoch)return;
 if(error)throw error;
 const saved=prefs?.settings||{};
 const pendingPreferences=preferenceSync.pending;
 const legacy=localRead(migratedFavoritesKey,false)?[]:favoriteIds(localRead(favoriteStorageKey,[]));
 const migration=Object.fromEntries(legacy.map(id=>[id,true]));
 const changes={...migration,...pendingPreferences?.favoriteChanges};
 showFavorites(applyFavoriteChanges(saved.favoriteTranslations,changes));
 if(pendingPreferences||prefs)await applyPreferences(pendingPreferences||saved);
 if(id!==epoch)return;
 favoritesReady=true;
 queuePreferences(changes);
 if(legacy.length)localWrite(migratedFavoritesKey,true);
 push();
 }catch(e){if(id!==epoch)return;syncError=e.message;toast('Could not load your account. Your saved device copy is available; open My account to retry.');display();refresh();}}
 function rememberRevisions(){if(user)localWrite(prefix()+'-revisions',Object.fromEntries(revisions));}
 function mutate(){rememberRevisions();changed();}
 function preferencesChanged(){queuePreferences();}

 function endSession(revoke=false){
  const owner=user?.id,token=sessionToken;
  if(!owner||locallyEnded)return;
  if(!document.dispatchEvent(new CustomEvent('study-before-signout',{cancelable:true})))return;
  locallyEnded=true;
  const options=persistentCookieOptions({maxAge:0},location.protocol==='https:');
  for(const {name}of parseCookieHeader(document.cookie)){
   if(authCookie(name))document.cookie=serializeCookieHeader(name,'',options);
  }
  try{
   for(let i=localStorage.length-1;i>=0;i--){
    const key=localStorage.key(i);
    if(key&&key!==fenceKey&&authCookie(key))localStorage.removeItem(key);
   }
   clearAccountCache(localStorage,owner);
   localStorage.setItem(fenceKey,crypto.randomUUID());
  }catch{}
  if(typeof BroadcastChannel==='function'&&authKey){
   const channel=new BroadcastChannel(authKey);
   channel.postMessage({event:'SIGNED_OUT',session:null});
   channel.close();
  }
  void client.auth.dispose?.();
  if($('modal').open)$('modal').close();
  $('modalBody')?.replaceChildren();
  lastSnapshot.clear();
  void loadCloud(null);
  if(!revoke)return;
  if(!token||navigator.onLine===false){
   toast('Signed out on this device. Server session revocation could not be confirmed.');
   return;
  }
  toast('Signed out on this device. Checking server session revocation…');
  let timer;
  const expired=()=>toast('Signed out on this device. Server session revocation could not be confirmed.');
  Promise.race([
   Promise.resolve().then(()=>client.auth.admin.signOut(token,'local')),
   new Promise((_,reject)=>{timer=setTimeout(reject,5000);})
  ]).then(({error})=>error?expired():toast('Signed out. Your account’s saved device copy was cleared.'))
   .catch(expired).finally(()=>clearTimeout(timer));
 }
 function signOut(){
  if(!user)return;
  if(!(dirty.size||syncError||preferenceSync?.pending||preferenceSync?.error||!ready)){
   endSession(true);
   return;
  }
  const owner=user.id;
  modal('Sign out on this device',`<p>Some changes may still be on this device. You can download a backup of your notes and highlights before signing out. Unsynced reading preferences will be discarded.</p><div class="button-row"><button type="button" id="signOutBackup">Export notebook backup</button><button type="button" class="danger" id="signOutDiscard">Discard and sign out</button><button type="button" id="signOutCancel">Keep working</button></div>`);
  $('signOutBackup').onclick=()=>{if(user?.id===owner)exportBackup();};
  $('signOutDiscard').onclick=()=>{if(user?.id===owner)endSession(true);};
  $('signOutCancel').onclick=accountPanel;
 }
 function passwordField(id,creating){
  return `<input id="${id}" name="password" class="full-input" type="password" ${creating?'minlength="12" ':''}autocomplete="${creating?'new-password':'current-password'}" autocapitalize="none" spellcheck="false" required><button type="button" aria-controls="${id}" id="${id}Visibility">Show password</button>`;
 }
 function bindPasswordVisibility(id){
  const input=$(id),button=$(id+'Visibility');
  button.onclick=()=>{
   const show=input.type==='password';
   input.type=show?'text':'password';
   button.textContent=show?'Hide password':'Show password';
  };
 }
 function showAuthMessage(message,text,kind='error'){
  message.dataset.kind=kind;
  message.textContent=text;
  if(kind!=='pending')message.focus();
 }
 function authForm(mode='login',email=''){
  if(sessionEnded()){location.reload();return;}
  if(!client){modal('Accounts unavailable','<p class="muted">Account storage is unavailable right now. You can still read and save notes on this device.</p>');return;}
  const creating=mode==='signup';
  const action=creating?'Create account':'Sign in';
  const consent=id=>`<label class="auth-consent"><input id="${id}" type="checkbox" required><span>I am at least 16, agree to the <a href="/terms/" target="_blank" rel="noopener">Terms</a>, and have read the <a href="/privacy/" target="_blank" rel="noopener">Privacy notice</a>.</span></label>`;
  modal(creating?'Create your account':'Sign in to Exegetical',`
   <div class="auth-flow">
    <p class="auth-intro">${creating?'Keep your notes and highlights in one place, across devices.':'Open your saved notes, highlights, and reading preferences.'}</p>
    <div id="authMessage" class="auth-feedback" role="status" tabindex="-1"></div>
    <form id="authForm">
     <label class="auth-label" for="authEmail">Email address</label>
     <input id="authEmail" name="username" class="full-input" type="email" autocomplete="username" autocapitalize="none" required>
     <div class="auth-label-row">
      <label class="auth-label" for="authPassword">Password</label>
      ${creating?'':'<a id="forgotPassword" href="/reset-password/">Forgot password?</a>'}
     </div>
     <div class="auth-password">${passwordField('authPassword',creating)}</div>
     ${creating?`<p class="auth-hint">Use at least 12 characters.</p>${consent('termsConsent')}`:''}
     <button class="primary auth-submit" id="authSubmit" type="submit">${action}</button>
    </form>
    <div id="googleAuthOptions" ${googleEnabled?'':'hidden'}><div class="auth-divider"><span>or</span></div>
    <details class="auth-google">
     <summary><span aria-hidden="true" class="google-g">G</span> Continue with Google</summary>
     <form id="googleAuthForm">
      ${consent('googleConsent')}
      <div id="googleAuthMessage" class="auth-feedback" role="status" tabindex="-1"></div>
      <button id="googleSignIn" type="submit">Open Google sign-in</button>
     </form>
    </details></div>
    <div class="auth-switch"><span id="authSwitchPrompt">${creating?'Already have an account?':'New to Exegetical?'}</span> <button id="switchAuth" type="button">${creating?'Sign in':'Create an account'}</button></div>
   </div>`);
  const emailInput=$('authEmail'),form=$('authForm'),submit=$('authSubmit'),status=$('authMessage');
  emailInput.value=email;
  $('switchAuth').onclick=()=>authForm(creating?'login':'signup',emailInput.value.trim());
  bindPasswordVisibility('authPassword');
  const googleForm=$('googleAuthForm');
  if(googleForm)googleForm.onsubmit=async event=>{
   event.preventDefault();
   if(!googleEnabled||!googleForm.reportValidity())return;
   const button=$('googleSignIn'),message=$('googleAuthMessage');
   button.disabled=true;
   showAuthMessage(message,'Opening Google…','pending');
   try{
    sessionStorage.setItem('exegetical-google-consent',String(Date.now()));
    const {error}=await signInWithGoogle(client,location.origin);
    if(error)throw error;
   }catch(error){
    sessionStorage.removeItem('exegetical-google-consent');
    if(message.isConnected){showAuthMessage(message,error.message||'Google sign-in could not start. Try again.');button.disabled=false;}
   }
  };
  form.onsubmit=async event=>{
   event.preventDefault();
   const address=emailInput.value.trim(),password=$('authPassword').value;
   if(creating&&!passwordFitsProvider(password,status)){showAuthMessage(status,status.textContent);return;}
   submit.disabled=true;
   showAuthMessage(status,creating?'Creating your account…':'Signing in…','pending');
   try{
    const result=creating
     ?await client.auth.signUp({email:address,password,options:{emailRedirectTo:location.origin+'/auth/callback',data:{terms_version:'2026-11-02',terms_accepted_at:new Date().toISOString()}}})
     :await client.auth.signInWithPassword({email:address,password});
    if(result.error)throw result.error;
    if(result.data.session){
     if(form.isConnected)$('modal').close();
     await loadCloud(result.data.session);
     toast('Signed in.');
    }else if(form.isConnected){
     form.hidden=true;
     form.reset();
     emailInput.value=address;
     document.querySelector('.auth-flow .auth-intro').hidden=true;
     for(const element of document.querySelectorAll('.auth-flow .auth-divider, .auth-google'))element.hidden=true;
     $('authSwitchPrompt').textContent='Already confirmed your email?';
     showAuthMessage(status,`Check your inbox at ${address} for the confirmation link. Open it to confirm your email. If it doesn’t arrive, check your spam folder.`,'success');
    }
   }catch(error){
    if(form.isConnected){
     const messages={
      invalid_credentials:'The email or password is incorrect. Try again or use “Forgot password?”',
      email_not_confirmed:'Confirm your email before signing in. Look for the confirmation link in your inbox or spam folder.'
     };
     showAuthMessage(status,messages[error.code]||error.message||'Something went wrong. Please try again.');
    }
   }finally{
    if(form.isConnected)submit.disabled=false;
   }
  };
 }
 async function resolve(key){
  const id=epoch;
  const {data,error}=await client.from('study_entries').select('*').eq('user_id',user.id).eq('passage',key).maybeSingle();
  if(error||id!==epoch){toast('Could not load the other version. Try again.');return;}
  const local=dirty.get(key),remote=data?.payload;
  if(remote&&!validatePayload(key,remote)){toast('Could not read the saved version.');return;}
  const describe=payload=>`<p class="conflict-note">${esc(payload?.text||'(No note)')}</p>
   ${payload?.tags?.length?`<p>Note tags · ${esc(payload.tags.join(', '))}</p>`:''}
   <p>${payload?.highlighted?'Highlighted':'No highlight'}${payload?.highlight?.tags?.length?` · ${esc(payload.highlight.tags.join(', '))}`:''}</p>`;
  modal('Choose the version to keep',`<p class="muted">${esc(key)} changed on another device. Neither version will be overwritten until you choose.</p>
   <h3>Your device</h3>${describe(local)}
   <h3>Saved account version</h3>${describe(remote)}
   <div class="button-row"><button id="keepLocal">Keep this device’s version</button><button id="keepCloud">Use account version</button></div>`);
  $('keepLocal').onclick=()=>{
   revisions.set(key,Number(data?.revision||0));
   rememberRevisions();
   conflicts.delete(key);
   $('modal').close();
   push();
  };
  $('keepCloud').onclick=()=>{
   dirty.delete(key);
   conflicts.delete(key);
   revisions.set(key,Number(data?.revision||0));
   applyStudyPayload(key,remote||{text:'',highlighted:false},state.notes,state.highlights);
   lastSnapshot=currentPayloads();
   cache();
   refresh();
   display();
   $('modal').close();
  };
 }
 function accountPanel(){if(!user&&(initializing||initialError)){modal('Connect your account',`<div class="modal-copy"><p id="accountStartupMessage" role="status">${esc(initialError||'Your account is connecting. You can keep reading while it loads.')}</p><p>Your saved notes have not been deleted. Editing stays paused until your account is loaded.</p><button type="button" id="retryAccountStartup" class="primary" ${initializing?'disabled':''}>${initializing?'Connecting…':'Try again'}</button></div>`);$('retryAccountStartup').onclick=()=>{$('modal').close();initializeAccount();};return;}if(!user)return authForm();modal('My account',accountMenu({email:user.email,status:saveState().detail,needsAttention:saveState().attention,saving:saveState().saving,avatar:$('accountButton').querySelector('img')?.getAttribute('src')||'',initial:$('accountButton').querySelector('.account-initial')?.textContent||'Y',conflicts:[...conflicts],esc}));const adminButton=$('adminPortal'),owner=user.id;adminButton.onclick=()=>location.assign('/admin/');revealAdminButton(adminButton,client,()=>user?.id===owner&&$('adminPortal')===adminButton);$('editProfile').onclick=()=>document.dispatchEvent(new CustomEvent('open-community',{detail:'profile'}));$('openFriends').onclick=()=>document.dispatchEvent(new CustomEvent('open-community',{detail:'friends'}));$('accountSignOut').onclick=signOut;$('retrySync').onclick=async()=>{$('modal').close();if(!ready){await initializeAccount();}else{syncError='';await push();await preferenceSync?.flush();if(!dirty.size&&!preferenceSync?.pending){const {data}=await client.auth.getSession();loadCloud(data.session,true);}}};$('importDevice').onclick=()=>{if(!ready)return toast('Load your account before importing.');const keys=new Set([...Object.keys(device.notes),...Object.keys(device.highlights)]);if(!keys.size)return toast('No guest notes or highlights to copy.');let overlaps=[...keys].filter(k=>state.notes[k]&&device.notes[k]&&(state.notes[k].text!==device.notes[k].text||JSON.stringify(state.notes[k].tags||[])!==JSON.stringify(device.notes[k].tags||[])));if(overlaps.length&&!confirm(`Replace ${overlaps.length} conflicting account note(s) with guest notes? Export a backup first if you need both versions.`))return;for(const k of keys){if(device.notes[k])state.notes[k]=withExistingTags(device.notes[k],state.notes[k]);if(device.highlights[k]&&(device.highlights[k]!==true||!state.highlights[k]))state.highlights[k]=device.highlights[k];}mutate();refresh();$('modal').close();toast('Guest notes copied; syncing to your account.');};document.querySelectorAll('[data-conflict]').forEach(b=>b.onclick=()=>resolve(b.dataset.conflict));}
 $('accountButton').onclick=accountPanel;
 window.addEventListener('storage',event=>{
  if(event.key!==fenceKey||!sessionEnded()||locallyEnded)return;
  locallyEnded=true;
  void client?.auth.dispose?.();
  if($('modal').open)$('modal').close();
  $('modalBody')?.replaceChildren();
  lastSnapshot.clear();
  void loadCloud(null);
 });
 async function sessionRevoked(token){
  if(!token||navigator.onLine===false)return false;
  try{
   // getUser validates the session with Auth and clears revoked browser sessions.
   const {error}=await bounded(client.auth.getUser(),requestTimeout);
   return error?.name==='AuthSessionMissingError';
  }catch{return false;}
 }
 async function initializeAccount(){
  if(initialTask)return initialTask;
  const version=++authVersion;initializing=true;initialError='';display();
  initialTask=(async()=>{
   try{
    let initial=await bounded(client.auth.getSession(),requestTimeout);
    if(version!==authVersion||sessionEnded())return;
    if(initial.error)throw initial.error;
    if(!initial.data.session){
     const legacy=localRead(authKey,null);
     if(legacy?.access_token&&legacy?.refresh_token){
      const migrated=await bounded(client.auth.setSession({access_token:legacy.access_token,refresh_token:legacy.refresh_token}),requestTimeout);
      if(version!==authVersion||sessionEnded())return;
      if(migrated.error)throw migrated.error;
      localStorage.removeItem(authKey);
      initial=await bounded(client.auth.getSession(),requestTimeout);
      if(initial.error)throw initial.error;
     }
    }
    const session=await sessionRevoked(initial.data.session?.access_token)?null:initial.data.session;
    if(version!==authVersion||sessionEnded())return;
    if(location.pathname==='/auth/callback'&&session){
     const accepted=Number(sessionStorage.getItem('exegetical-google-consent'));
     sessionStorage.removeItem('exegetical-google-consent');
     if(accepted&&Date.now()-accepted>=0&&Date.now()-accepted<3600000&&session.user.identities?.some(i=>i.provider==='google'))await bounded(client.auth.updateUser({data:{terms_version:'2026-11-02',terms_accepted_at:new Date(accepted).toISOString()}}),requestTimeout);
    }
    if(version!==authVersion||sessionEnded())return;
    initializing=false;
    await loadCloud(session,true);
    if(location.pathname==='/auth/callback'&&!session&&callbackFailed){
     authForm();
     showAuthMessage($('authMessage'),'Sign-in could not be completed. If you followed an email confirmation link, it may have expired. You can try signing in or creating your account again.');
     history.replaceState(null,'','/');
    }
   }catch(error){if(version===authVersion){initialError=error.message||'Could not connect your account. Please try again.';syncError=initialError;}}
   finally{if(version===authVersion){initializing=false;display();refresh();}initialTask=null;}
  })();
  return initialTask;
 }
 if(client)client.auth.onAuthStateChange((event,updatedSession)=>{
  if(event==='INITIAL_SESSION')return;
  const version=++authVersion;initializing=false;initialError='';
  setTimeout(()=>{if(version===authVersion&&(!sessionEnded()||!updatedSession))loadCloud(updatedSession);},0);
 });
 const whenReady=client?initializeAccount():Promise.resolve();
 if(!client){ready=true;display();}
 if(!background)await Promise.all([whenReady,providerReady]);
 window.addEventListener('online',push);async function pull(){
 if(refreshing||!user||document.visibilityState!=='visible')return;
 refreshing=true;const id=epoch,owner=user.id,token=sessionToken;
 const revision=favoriteRevision;
 try{
  if(await sessionRevoked(token)){
   if(id===epoch&&token===sessionToken)await loadCloud(null);
   return;
  }
  if(id!==epoch||!ready||dirty.size)return;
  const [entries,preferences]=await Promise.all([
   client.from('study_entries').select('*').eq('user_id',owner).order('passage'),
   favoritesReady&&!preferenceSync?.pending?readPreferences(owner):null
  ]);
  if(id!==epoch)return;
  if(preferences&&!preferences.error&&revision===favoriteRevision&&!preferenceSync?.pending){
   const ids=favoriteIds(preferences.data?.settings?.favoriteTranslations);
   if(JSON.stringify(ids)!==JSON.stringify(accountFavorites))showFavorites(ids);
  }
  if(entries.error)return;
  const updated=mergeRemoteStudy(entries.data,{notes:state.notes,highlights:state.highlights,revisions,pending:dirty,editingKey:document.activeElement?.id==='noteText'?document.activeElement.dataset.noteKey:null});
  if(updated){lastSnapshot=currentPayloads();rememberRevisions();cache();refresh({background:true});}
 }finally{refreshing=false;}
 }window.addEventListener('online',()=>{pull();push();preferenceSync?.flush();display();});window.addEventListener('offline',display);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){push();preferenceSync?.flush();pull();}});setInterval(pull,30000);window.addEventListener('beforeunload',e=>{if(dirty.size||preferenceSync?.pending){e.preventDefault();e.returnValue='';}});
 return {endSession,changed:mutate,preferencesChanged,changeFavorite,getUser:()=>user,getClient:()=>client,signIn:(...args)=>initializing||initialError?accountPanel():authForm(...args),isUser:()=>Boolean(user),canEdit:()=>ready&&!initializing,whenReady,config,status:()=>saveState().text,cacheKey:k=>user?prefix()+'-'+k:k};
}
