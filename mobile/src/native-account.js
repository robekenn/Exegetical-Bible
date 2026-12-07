import {Capacitor} from '@capacitor/core';
import {SecureStorage,KeychainAccess} from '@aparajita/capacitor-secure-storage';
import {Browser} from '@capacitor/browser';
import {App} from '@capacitor/app';
import {createClient} from '/vendor/supabase.js';
import {createSessionStorage} from './session-storage.js';
let client=null,storage=null,ended=false;
export async function createNativeClient(url,key){
 if(!Capacitor.isNativePlatform()||!Capacitor.isPluginAvailable('SecureStorage'))return null;
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url))throw Error('Invalid native account configuration');
 if(client)return client;
 try{
 await SecureStorage.setSynchronize(false);
 await SecureStorage.setDefaultKeychainAccess(KeychainAccess.whenUnlockedThisDeviceOnly);
 const sessionKey='sb-'+new URL(url).hostname.split('.')[0]+'-auth-token';
 // iOS Keychain survives uninstall. A non-secret WebView install marker prevents
 // silently restoring a prior installation's account on a fresh install.
 const marker='exegetical-native-install-'+new URL(url).hostname;
 if(localStorage.getItem(marker)!=='1'){for(const suffix of ['', '-code-verifier','-user'])await SecureStorage.removeItem('exegetical-native-'+sessionKey+suffix);localStorage.setItem(marker,'1');}
 storage=createSessionStorage(SecureStorage,sessionKey);
 // Verify availability before constructing a client. Fail closed; never persist in localStorage.
 await storage.getItem(sessionKey);
 client=createClient(url,key,{auth:{storage,storageKey:sessionKey,flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
 await App.addListener('appStateChange',({isActive})=>{if(ended)return;if(isActive)client.auth.startAutoRefresh();else client.auth.stopAutoRefresh();});
 const {isActive}=await App.getState();if(!isActive)client.auth.stopAutoRefresh();
 return client;
 }catch{client?.auth.stopAutoRefresh();client=null;return null;}
}
export async function clearNativeSession(){
 ended=true;client?.auth.stopAutoRefresh();await storage?.clear();
}

export function openNativeAdmin(){return Browser.open({url:'https://exegetical-bible.vercel.app/admin/'});}
