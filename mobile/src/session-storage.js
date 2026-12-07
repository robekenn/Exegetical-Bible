// Serialize secure operations and fence late refresh writes before sign-out clears disk.
// No browser-storage fallback is permitted for session material.
export function createSessionStorage(vault,sessionKey){
 let closed=false,tail=Promise.resolve();
 const allowed=new Set([sessionKey,sessionKey+'-code-verifier',sessionKey+'-user',sessionKey+'-native-oauth']);
 const queue=fn=>{const task=tail.then(fn);tail=task.catch(()=>{});return task;};
 const check=key=>{if(!allowed.has(key))throw Error('Unexpected native session storage key');};
 return {
  getItem(key){check(key);return queue(async()=>{if(closed)return null;const value=await vault.getItem('exegetical-native-'+key);return closed?null:value;});},
  setItem(key,value){check(key);if(closed)return Promise.reject(Error('Native session has ended'));return queue(async()=>{if(closed)throw Error('Native session has ended');await vault.setItem('exegetical-native-'+key,value);});},
  removeItem(key){check(key);return queue(()=>vault.removeItem('exegetical-native-'+key));},
  clear(){closed=true;return queue(async()=>{for(const key of allowed)await vault.removeItem('exegetical-native-'+key);});}
 };
}
