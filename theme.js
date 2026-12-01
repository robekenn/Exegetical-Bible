// Seasonal appearance is device-local and never delays account or passage loading.
(() => {
 const key='exegetical-christmas-theme';
 let preferred=true,timer;
 try{const saved=JSON.parse(localStorage.getItem(key));if(typeof saved==='boolean')preferred=saved;}catch{}
 function inSeason(now){
  const year=now.getFullYear();
  const first=new Date(year,10,1);
  const thanksgiving=1+(4-first.getDay()+7)%7+21;
  return now>=new Date(year,10,thanksgiving+1)&&now<new Date(year,11,26);
 }
 function refresh(){
  const now=new Date(),active=inSeason(now);
  document.body.dataset.christmasSeason=String(active);
  document.body.classList.toggle('christmas',active&&preferred);
  const setting=document.getElementById('christmasSetting');
  if(setting)setting.hidden=!active;
  const toggle=document.getElementById('christmasTheme');
  if(toggle)toggle.checked=preferred;
  clearTimeout(timer);
  // Check again at local midnight, including tabs left open over either boundary.
  timer=setTimeout(refresh,Math.max(1000,new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)-now));
 }
 document.addEventListener('christmas-theme-change',event=>{
  if(!inSeason(new Date())||typeof event.detail!=='boolean')return;
  preferred=event.detail;
  try{localStorage.setItem(key,JSON.stringify(preferred));}catch{}
  refresh();
 });
 window.addEventListener('storage',event=>{
  if(event.key!==key&&event.key!==null)return;
  try{const saved=JSON.parse(localStorage.getItem(key));preferred=typeof saved==='boolean'?saved:true;}catch{preferred=true;}
  refresh();
 });
 window.addEventListener('focus',refresh);
 window.addEventListener('pageshow',refresh);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 refresh();
})();

(() => {
 const syncAccount=document.currentScript.hasAttribute('data-sync-account');
 const displayKey='exegetical-display-dark';
 const guestKey='exegetical-dark';
 const read=key=>{
  try{return JSON.parse(localStorage.getItem(key));}catch{return null;}
 };
 function show(dark){
  document.body.classList.toggle('dark',dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#1d2924':'#284e43');
 }

 // Set the cached theme before the page content or loading screen paints.
 show((read(displayKey)??read(guestKey))===true);
 const hasSessionCookie=document.cookie.split(';').some(cookie=>/^sb-[\w-]+-auth-token(?:\.\d+)?=/.test(cookie.trim()));
 if(!syncAccount||!hasSessionCookie)return;

 async function sync(){
  const response=await fetch('/api/config');
  if(!response.ok)return;
  const {supabaseUrl,supabaseKey}=await response.json();
  if(!supabaseUrl||!supabaseKey)return;
  const [{createBrowserClient,parseCookieHeader,serializeCookieHeader},{persistentCookieOptions}]=await Promise.all([
   import('/vendor/supabase.js'),import('/session-options.js')
  ]);
  const client=createBrowserClient(supabaseUrl,supabaseKey,{
   auth:{detectSessionInUrl:false},
   cookies:{
    getAll:()=>parseCookieHeader(document.cookie),
    setAll:items=>{
     for(const {name,value,options}of items){
      document.cookie=serializeCookieHeader(name,value,persistentCookieOptions(options,location.protocol==='https:'));
     }
    }
   }
  });
  const {data:{session}}=await client.auth.getSession();
  if(!session)return;
  const id=session.user.id;
  const {data,error}=await client.from('study_preferences').select('settings').eq('user_id',id).maybeSingle();
  if(error)return;
  const {data:{session:current}}=await client.auth.getSession();
  if(current?.user.id!==id)return;
  const pending=read('exegetical-user-'+id+'-pending-preferences');
  const dark=pending?.dark??data?.settings?.dark;
  if(typeof dark!=='boolean')return;
  show(dark);
  try{localStorage.setItem(displayKey,JSON.stringify(dark));}catch{}
 }
 sync().catch(()=>{}); // The device theme still works offline.
})();
