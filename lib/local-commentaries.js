import {readFile} from 'node:fs/promises';

const root=new URL('../data/commentaries/',import.meta.url);
export const localCommentaries=JSON.parse(await readFile(new URL('catalog.json',root),'utf8')).commentaries;
const ids=new Set(localCommentaries.map(work=>work.id));

export async function localCommentary(path){
 const match=/^c\/([a-z0-9-]+)\/([A-Z0-9]{3})\/([1-9][0-9]{0,2})\.json$/.exec(path);
 if(!match||!ids.has(match[1]))return null;
 try{return JSON.parse(await readFile(new URL(`${match[1]}/${match[2]}/${match[3]}.json`,root),'utf8'));}
 catch(error){
  if(error.code==='ENOENT')throw Object.assign(Error('This resource does not cover this passage.'),{status:404});
  throw error;
 }
}
