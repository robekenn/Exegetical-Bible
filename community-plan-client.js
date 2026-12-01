export function communityRequest(account,{canUse=()=>true,timeout=12000}={}){
 return async(action,data={})=>{
  const owner=account.getUser?.()?.id,client=account.getClient?.();
  if(!owner||!client)throw Error('Sign in to join a community study.');
  if(!canUse())throw Error('Plans beta previews are unavailable.');
  let timer;const controller=new AbortController();
  const changed=()=>account.getUser?.()?.id!==owner||!canUse();
  async function perform(){
   // Pin the bearer token to this operation's owner. A shared client's automatic
   // token lookup must not send an old account's draft under a newly signed-in user.
   const {data:auth,error}=await client.auth.getSession();
   if(error||auth?.session?.user?.id!==owner||changed()||controller.signal.aborted)throw Error('Your account or preview access changed. Reopen Plans.');
   const query=client.rpc('community_plan',{p_action:action,p_data:data});
   query.setHeader('Authorization','Bearer '+auth.session.access_token);
   const result=await query.abortSignal(controller.signal);
   if(changed())throw Error('Your account or preview access changed. Reopen Plans.');
   if(result.error)throw Object.assign(Error(result.error.message),{code:result.error.code});
   return result.data;
  }
  try{return await Promise.race([perform(),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('The study took too long to respond. Your draft is still on this device. Try again.'));},timeout);})]);}
  finally{clearTimeout(timer);}
 };
}
export function communityDate(value,zone){
 try{return new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short',timeZone:zone}).format(new Date(value));}catch{return 'Date unavailable';}
}
export function communityState(run,now=Date.now()){
 return run.community_state==='archived'?'Archived':Date.parse(run.starts_at)>now?'Upcoming':Date.parse(run.ends_at)<=now?'Finished':'Reading together';
}
export function safeStudyUrl(value){return typeof value==='string'&&/^https:\/\/[^\s]+$/.test(value)?value:null;}
