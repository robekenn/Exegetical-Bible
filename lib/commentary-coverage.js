// Count actual notes, rather than an existing but empty chapter response.
const text=value=>typeof value==='string'?value:Array.isArray(value)?value.map(text).join(' '):value?.text??text(value?.content??'');
export function hasChapterCommentary(data){
 return Boolean(text(data?.chapter?.introduction).trim()||data?.chapter?.content?.some(entry=>entry.type==='verse'&&text(entry.content).trim()));
}

export async function chapterCommentaries(catalog,load){
 let incomplete=false;
 const available=await Promise.all(catalog.map(async work=>{
  try{return hasChapterCommentary(await load(work.id))?work:null;}
  catch(error){if(error.status!==404)incomplete=true;return null;}
 }));
 return {commentaries:available.filter(Boolean),incomplete};
}
