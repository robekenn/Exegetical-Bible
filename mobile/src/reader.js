import {Capacitor,CapacitorHttp} from '@capacitor/core';
import {Browser} from '@capacitor/browser';
import {App} from '@capacitor/app';
import {createReaderFetch,externalDestination} from './transport.js';
if(!Capacitor.isNativePlatform()){
 document.body.replaceChildren();const p=document.createElement('p');p.textContent='This build uses the native HTTP bridge. Run it in Xcode or Android Studio; use the normal website for browser testing.';document.body.append(p);
}else{
 const localOrigin=location.protocol+'//'+location.host;
 window.fetch=createReaderFetch({request:options=>CapacitorHttp.request(options),localOrigin,accounts:true,fetchLocal:window.fetch.bind(window)});
 document.documentElement.classList.add('native-reader');
 document.addEventListener('click',event=>{
  if(event.target.closest?.('#deleteAccount')){event.preventDefault();event.stopImmediatePropagation();alert('Account deletion is available on the website. Sign in there and open Account → Privacy to delete your account.');void Browser.open({url:'https://exegetical-bible.vercel.app/'}).catch(()=>alert('Could not open the website.'));return;}
  if(event.target.closest?.('#switchAuth')){event.preventDefault();event.stopImmediatePropagation();void Browser.open({url:'https://exegetical-bible.vercel.app/'}).catch(()=>alert('Could not open the website. Please try again.'));return;}
  const link=event.target.closest?.('a[href]');if(!link)return;
  const href=link.getAttribute('href');if(href.startsWith('#')||link.hasAttribute('download')||href.startsWith('blob:'))return;
  let destination;try{destination=externalDestination(href,localOrigin);}catch{event.preventDefault();return;}
  if(destination){event.preventDefault();event.stopImmediatePropagation();void Browser.open({url:destination}).catch(()=>alert('Could not open this link. Please try again.'));}
  else if(new URL(href,localOrigin).protocol!==location.protocol||new URL(href,localOrigin).host!==location.host){event.preventDefault();event.stopImmediatePropagation();}
 },true);
 await App.addListener('backButton',()=>{
  const dialog=document.querySelector('dialog[open]');if(dialog){dialog.close();return;}
  if(document.body.classList.contains('mobile-study-open')){document.dispatchEvent(new CustomEvent('close-mobile-study'));return;}
  // Do not exit or navigate away automatically with unsaved local writing.
  document.getElementById('mobileReadButton')?.click();
 });
 await import('/reader-entry.js');
}
