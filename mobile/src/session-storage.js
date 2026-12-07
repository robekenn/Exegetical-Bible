// Serialize secure operations and fence late refresh writes before sign-out clears disk.
// No browser-storage fallback is permitted for session material.
export function createSessionStorage(vault,sessionKey){
 let closed=false,tail=Promise.resolve();
 const prefix='exegetical-native-',index=sessionKey+'-flows-code-verifier';
 const allowed=new Set([sessionKey,sessionKey+'-code-verifier',sessionKey+'-user',sessionKey+'-native-oauth',index]);
 const slots=new Set();
 const slotKey=key=>key.startsWith(sessionKey+'-flow-')&&/^[a-f0-9]{32}-code-verifier$/.test(key.slice((sessionKey+'-flow-').length));
 const queue=fn=>{const task=tail.then(fn);tail=task.catch(()=>{});return task;};
 const check=key=>{if(!allowed.has(key)&&!slotKey(key))throw Error('Unexpected native session storage key');if(slotKey(key))slots.add(key);};
 async function clearPkce(){
  // SDK flow slots are indexed, but a failed index write may leave an orphan.
  // Enumerate only this account's strict slot names so cold cleanup removes it.
  let ids;try{ids=JSON.parse(await vault.getItem(prefix+index)||'[]');}catch(error){if(!(error instanceof SyntaxError))throw error;}
  if(Array.isArray(ids))for(const id of ids)if(typeof id==='string'&&/^[a-f0-9]{32}$/.test(id))slots.add(sessionKey+'-flow-'+id+'-code-verifier');
  if(vault.keys)for(const key of await vault.keys())if(key.startsWith(prefix)&&slotKey(key.slice(prefix.length)))slots.add(key.slice(prefix.length));
  for(const key of slots)await vault.removeItem(prefix+key);
  await vault.removeItem(prefix+index);await vault.removeItem(prefix+sessionKey+'-code-verifier');slots.clear();
 }
 return {
  getItem(key){check(key);return queue(async()=>{if(closed)return null;const value=await vault.getItem(prefix+key);return closed?null:value;});},
  setItem(key,value){check(key);if(closed)return Promise.reject(Error('Native session has ended'));return queue(async()=>{if(closed)throw Error('Native session has ended');await vault.setItem(prefix+key,value);});},
  removeItem(key){check(key);return queue(()=>vault.removeItem(prefix+key));},
  clearPkce(){return queue(clearPkce);},
  clear(){closed=true;return queue(async()=>{for(const key of [sessionKey,sessionKey+'-user',sessionKey+'-native-oauth'])await vault.removeItem(prefix+key);await clearPkce();});}
 };
}
