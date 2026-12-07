import {Capacitor,CapacitorHttp} from '@capacitor/core';
import {SecureStorage,KeychainAccess} from '@aparajita/capacitor-secure-storage';
import {Browser} from '@capacitor/browser';
import {App} from '@capacitor/app';
import {createClient} from '/vendor/supabase.js';
import {checkNativeGoogleProvider} from './google-provider.js';
import {createGoogleFlow} from './google-flow.js';
import {createSessionStorage} from './session-storage.js';
let client=null,storage=null,ended=false,google=null,googleNotice=null,noticeHandler=null,providerConfig=null,googleRequestVersion=0;
async function nativeAuthFetch(input,init={}){
 // Support the native WebView baseline without relying on AbortSignal.any.
 const controller=new AbortController(),signal=init.signal;
 const abort=()=>controller.abort(signal.reason);
 if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(()=>controller.abort(),20000);
 try{return await fetch(input,{...init,signal:controller.signal});}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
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
 if(localStorage.getItem(marker)!=='1'){for(const suffix of ['', '-code-verifier','-user','-native-oauth'])await SecureStorage.removeItem('exegetical-native-'+sessionKey+suffix);localStorage.setItem(marker,'1');}
 storage=createSessionStorage(SecureStorage,sessionKey);
 // Verify availability before constructing a client. Fail closed; never persist in localStorage.
 await storage.getItem(sessionKey);
 client=createClient(url,key,{global:{fetch:nativeAuthFetch},auth:{storage,storageKey:sessionKey,flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
 providerConfig={url,key};
 google=createGoogleFlow({auth:{projectUrl:url,signInWithOAuth:options=>client.auth.signInWithOAuth(options),exchangeCodeForSession:code=>client.auth.exchangeCodeForSession(code),updateUser:value=>client.auth.updateUser(value)},storage,sessionKey,open:url=>Browser.open({url}),close:()=>Browser.close()});
 await App.addListener('appUrlOpen',({url})=>{void google.receive(url).then(result=>{if(result.error||result.warning)notifyGoogleError(result.error||result.warning);});});
 await Browser.addListener('browserFinished',()=>{void google.cancel();});
 const launch=await App.getLaunchUrl();if(launch?.url){const result=await google.receive(launch.url);if(result.error||result.warning)notifyGoogleError(result.error||result.warning);}
 await App.addListener('appStateChange',({isActive})=>{if(ended)return;if(isActive)client.auth.startAutoRefresh();else client.auth.stopAutoRefresh();});
 const {isActive}=await App.getState();if(!isActive)client.auth.stopAutoRefresh();
 return client;
 }catch{client?.auth.stopAutoRefresh();client=null;return null;}
}
export async function clearNativeSession(){
 ended=true;googleRequestVersion++;google?.invalidate();client?.auth.stopAutoRefresh();await storage?.clear();
}

export function openNativeAdmin(){return Browser.open({url:'https://exegetical-bible.vercel.app/admin/'});}

function notifyGoogleError(message){const status=typeof document==='undefined'?null:document.getElementById('googleAuthMessage');if(status)status.textContent=message;else if(noticeHandler)noticeHandler(message);else googleNotice=message;}
export function onNativeGoogleNotice(handler){noticeHandler=handler;if(googleNotice){handler(googleNotice);googleNotice=null;}}
export function nativeGoogleAvailable(config){return Boolean(!ended&&client&&google&&providerConfig?.url===config.supabaseUrl&&providerConfig?.key===config.supabaseKey);}
export async function startNativeGoogle(currentClient){
 if(ended||currentClient!==client||!google)return {error:Error('Reopen the app to start Google sign-in.')};
 const version=++googleRequestVersion;
 const available=await checkNativeGoogleProvider({...providerConfig,request:options=>CapacitorHttp.request(options)});
 if(version!==googleRequestVersion)return {error:Error('Google sign-in was cancelled. Please try again.')};
 if(available.error)return available;
 if(ended||currentClient!==client)return {error:Error('Your sign-in session changed. Reopen the app and try again.')};
 return google.start();
}

export function cancelNativeGoogle(){googleRequestVersion++;return google?.cancel();}
