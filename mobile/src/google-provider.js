// Only public provider settings are requested; never forward a session or cookies.
export async function checkNativeGoogleProvider({url,key,request}){
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)||typeof key!=='string'||!key)return {error:Error('Google sign-in configuration is unavailable. Rebuild the app and try again.')};
 try{
  const endpoint=url+'/auth/v1/settings';
  const response=await request({url:endpoint,method:'GET',headers:{apikey:key},responseType:'json',disableRedirects:true,connectTimeout:5000,readTimeout:5000});
  if(response.status!==200||response.url&&response.url!==endpoint)throw Error();
  const data=typeof response.data==='string'?JSON.parse(response.data):response.data;
  if(typeof data?.external?.google!=='boolean')throw Error();
  return data.external.google?{error:null}:{error:Error('Google sign-in is unavailable right now. Try again later or sign in with email.')};
 }catch{return {error:Error('Could not check Google sign-in. Check your connection and try again.')};}
}
