// Ordered presentation metadata. Study text must come from approved human-authored content.
const labels={devotional:'Devotional',passage:'Reading',reflection:'Private reflection','public-reflection':'Public reflection'};
export function sessionFlow(session,{publicReflection=false}={}){
 if(!session)throw Error('This study day is unavailable.');
 const passages=Array.isArray(session.passages)?session.passages:[];
 const defaults=[...(session.devotional?[{id:'devotional',type:'devotional'}]:[]),...passages.map((_,i)=>({id:'passage-'+(i+1),type:'passage',passageIndex:i})),{id:'reflection',type:'reflection'}];
 const source=session.flow??defaults;
 if(!Array.isArray(source)||!source.length||source.length>40)throw Error('This study’s steps are unavailable.');
 const ids=new Set();let reflections=0;
 return source.flatMap((value,index)=>{
  const step=typeof value==='string'?{type:value}:value;
  if(!step||!Object.hasOwn(labels,step.type))throw Error('This study contains an unsupported step.');
  const id=step.id??step.type+'-'+(index+1);
  if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||ids.has(id))throw Error('This study contains invalid step identifiers.');
  ids.add(id);
  if(step.label!==undefined&&(typeof step.label!=='string'||!step.label.trim()||step.label.length>80))throw Error('This study contains an invalid step label.');
  if(step.type==='public-reflection'&&!publicReflection){if(step.optional===true)return [];throw Error('Public reflection is not available for this study.');}
  if(step.type==='reflection'&&++reflections>1)throw Error('A day can contain one private reflection step.');
  const result={...step,id,label:step.label||labels[step.type],optional:step.optional===true};
  if(step.type==='passage'){
   result.passage=passages[step.passageIndex??0];
   if(!result.passage||typeof result.passage.book!=='string'||!Number.isInteger(result.passage.chapter)||result.passage.chapter<1)throw Error('This study’s passage is unavailable.');
  }
  if(step.type==='devotional'){
   result.content=step.content??session.devotional;
   if(typeof result.content!=='string'||!result.content.trim())throw Error('This study’s devotional is unavailable.');
  }
  return [result];
 });
}
export function withinPassage(passage,target){
 if(target.book!==passage.book||Number(target.chapter)!==Number(passage.chapter))return false;
 const first=passage.verse??passage.first,last=passage.endVerse??passage.last??first;
 if(first===undefined||target.verse===undefined)return true;
 return Number(target.verse)>=first&&Number(target.endVerse??target.verse)<=last;
}
