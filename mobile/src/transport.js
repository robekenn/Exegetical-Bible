const sameLocal=(url,base)=>{const local=new URL(base);return url.protocol===local.protocol&&url.host===local.host;};
export const API_ORIGIN='https://exegetical-bible.vercel.app';
// Only public reader GETs cross the bridge. No account tokens, cookies or arbitrary hosts.
export function createReaderFetch({request,localOrigin,fetchLocal,ResponseClass=Response}){
 return async function(input,init={}){
  const url=new URL(typeof input==='string'?input:input.url||input.href,localOrigin);
  if(!sameLocal(url,localOrigin)||!url.pathname.startsWith('/api/'))return fetchLocal(input,init);
  if(!['/api/bible','/api/config'].includes(url.pathname)||(init.method||input.method||'GET').toUpperCase()!=='GET')throw Error('Native accounts and submissions are not enabled in this preview.');
  const signal=init.signal||input.signal;signal?.throwIfAborted();
  let abort;
  try{
   const pending=request({url:API_ORIGIN+url.pathname+url.search,method:'GET',responseType:'json',disableRedirects:true,connectTimeout:15000,readTimeout:25000});
   const result=await (signal?Promise.race([pending,new Promise((_,reject)=>{abort=()=>reject(signal.reason||new DOMException('Aborted','AbortError'));signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();})]):pending);
   signal?.throwIfAborted();
   if(result.url&&new URL(result.url).origin!==API_ORIGIN)throw Error('Unexpected reader API redirect.');
   let data=result.data;
   if(typeof data==='string'){try{data=JSON.parse(data);}catch{throw Error('The reader service returned an invalid response. Try again.');}}
   if(url.pathname==='/api/config')data={esvEnabled:data?.esvEnabled===true,supabaseUrl:null,supabaseKey:null};
   return new ResponseClass(JSON.stringify(data),{status:result.status,headers:{'Content-Type':'application/json'}});
  }finally{if(abort)signal.removeEventListener('abort',abort);}
 };
}
export function externalDestination(href,localOrigin){
 const url=new URL(href,localOrigin);
 if(!['https:','http:','capacitor:'].includes(url.protocol)||url.username||url.password)return null;
 if(sameLocal(url,localOrigin)){
  if(url.pathname==='/')return null;
  if(!/^\/(terms|privacy|cookies|guidelines|accessibility|about|changelog|feedback|contact|appeal)\/$/.test(url.pathname))return null;
  return API_ORIGIN+url.pathname;
 }
 return url.protocol==='https:'?url.href:null;
}
