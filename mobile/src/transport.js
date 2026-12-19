const sameLocal=(url,base)=>{const local=new URL(base);return url.protocol===local.protocol&&url.host===local.host;};
export const API_ORIGIN='https://exegetical-bible.vercel.app';
// Public reader GETs and explicit bearer-only role checks cross the fixed-origin bridge.
export function createReaderFetch({request,localOrigin,fetchLocal,ResponseClass=Response,accounts=false}){
 return async function(input,init={}){
  const url=new URL(typeof input==='string'?input:input.url||input.href,localOrigin);
  if(!sameLocal(url,localOrigin)||!url.pathname.startsWith('/api/'))return fetchLocal(input,init);
  const adminRead=accounts&&url.pathname==='/api/admin'&&[...url.searchParams].length===1&&['access','beta'].some(k=>url.searchParams.get(k)==='1');
  if(!(['/api/bible','/api/config'].includes(url.pathname)||adminRead)||(init.method||input.method||'GET').toUpperCase()!=='GET')throw Error('This native account operation is not enabled yet. Use the website.');
  const signal=init.signal||input.signal;signal?.throwIfAborted();
  let abort;
  try{
   const headers=new Headers(init.headers||input.headers);
   const authorization=adminRead?headers.get('Authorization'):null;
   const pending=request({... (authorization&&/^Bearer [^\s]+$/.test(authorization)?{headers:{Authorization:authorization}}:{}),url:API_ORIGIN+url.pathname+url.search,method:'GET',responseType:'json',disableRedirects:true,connectTimeout:15000,readTimeout:25000});
   const result=await (signal?Promise.race([pending,new Promise((_,reject)=>{abort=()=>reject(signal.reason||new DOMException('Aborted','AbortError'));signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();})]):pending);
   signal?.throwIfAborted();
   if(result.url&&new URL(result.url).origin!==API_ORIGIN)throw Error('Unexpected reader API redirect.');
   let data=result.data;
   if(typeof data==='string'){try{data=JSON.parse(data);}catch{throw Error('The reader service returned an invalid response. Try again.');}}
   if(url.pathname==='/api/config'){const valid=accounts&&/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(data?.supabaseUrl)&&typeof data?.supabaseKey==='string';data={esvEnabled:data?.esvEnabled===true,supabaseUrl:valid?data.supabaseUrl:null,supabaseKey:valid?data.supabaseKey:null,nativeEmailOnly:!accounts};}
   return new ResponseClass(JSON.stringify(data),{status:result.status,headers:{'Content-Type':'application/json'}});
  }finally{if(abort)signal.removeEventListener('abort',abort);}
 };
}
export function externalDestination(href,localOrigin){
 const url=new URL(href,localOrigin);
 if(!['https:','http:','capacitor:'].includes(url.protocol)||url.username||url.password)return null;
 if(sameLocal(url,localOrigin)){
  if(url.pathname==='/')return null;
  if(!/^\/(terms|privacy|cookies|guidelines|accessibility|about|changelog|feedback|contact|appeal|reset-password)\/$/.test(url.pathname))return null;
  return API_ORIGIN+url.pathname;
 }
 return url.protocol==='https:'?url.href:null;
}
