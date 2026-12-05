import {parsePlanPassages} from './plan-editor-model.js';
const types=new Set(['reading','text','reflection','discussion','practice']);
export const creatorTypes=[['reading','Bible reading'],['text','Authored text'],['reflection','Private reflection'],['discussion','Group discussion'],['practice','Practice']];
export function creatorBlock(type='reading',uuid=()=>crypto.randomUUID()){
 return {id:'b-'+uuid(),type,label:creatorTypes.find(t=>t[0]===type)?.[1]||'Reading',text:'',optional:type==='discussion'};
}
export function creatorSession(uuid=()=>crypto.randomUUID()){return {id:uuid(),title:'',credits:'',blocks:[creatorBlock('reading',uuid),creatorBlock('reflection',uuid)]};}
export function creatorDocument(uuid=()=>crypto.randomUUID()){return {title:'',description:'',author:'',minutes:'',credits:'',sourceUrl:'',origin:'original',permission:'',allowReuse:false,rights_approved:false,sessions:[creatorSession(uuid)]};}
export function prepareCreatorStudy(document){
 const d=structuredClone(document);
 if(!d.title?.trim()||d.title.length>120||!d.author?.trim()||d.author.length>120||d.description?.trim().length<10||d.description.length>3000)throw Error('Add a title, purpose and human author.');
 if(!['original','reused','mixed'].includes(d.origin)||d.credits?.trim().length<5||!d.rights_approved)throw Error('Add credits and confirm authorship and permission.');
 if(d.origin!=='original'&&d.permission?.trim().length<5)throw Error('Describe the permission or license for reused material.');
 if(d.sourceUrl&&!/^https:\/\/[^\s]+$/.test(d.sourceUrl))throw Error('Source links must use HTTPS.');
 if(!Array.isArray(d.sessions)||!d.sessions.length||d.sessions.length>366)throw Error('Use 1–366 sessions.');
 d.sessions=d.sessions.map((session,index)=>{
  if(!session.title?.trim()||session.title.length>300)throw Error(`Add a title for session ${index+1}.`);
  if(!Array.isArray(session.blocks)||!session.blocks.length||session.blocks.length>30)throw Error(`Session ${index+1} needs 1–30 blocks.`);
  const passages=[],flow=[],questions=[],ids=new Set();let reflections=0,discussions=0;
  for(const block of session.blocks){
   if(!types.has(block.type)||!/^b-[a-zA-Z0-9_-]{1,65}$/.test(block.id)||ids.has(block.id)||!block.label?.trim()||block.label.length>80)throw Error(`Check the blocks in session ${index+1}.`);
   ids.add(block.id);
   if(typeof block.text!=='string'||block.text.length>100000)throw Error('Block text is too long.');
   if(block.type==='reading'){
    for(const [i,p]of parsePlanPassages(block.text).entries()){const passageIndex=passages.length;passages.push(p);flow.push({id:block.id+'-'+i,type:'passage',passageIndex,label:block.label});}
   }else if(block.type==='reflection'){
    if(++reflections>1)throw Error('Use one private reflection block per session. Add all its questions there.');
    questions.push(...block.text.split('\n').map(x=>x.trim()).filter(Boolean));flow.push({id:block.id,type:'reflection',label:block.label,optional:!!block.optional});
   }else if(block.type==='discussion'){
    if(++discussions>1)throw Error('Use one group discussion block per session.');
    flow.push({id:block.id,type:'public-reflection',label:block.label,content:block.text,optional:!!block.optional});
   }else{
    if(!block.text.trim())throw Error(`Add text to “${block.label}”.`);
    flow.push({id:block.id,type:'devotional',customKind:block.type,label:block.label,content:block.text,optional:!!block.optional});
   }
  }
  if(passages.length>20||flow.length>40||questions.some(q=>q.length>2000)||JSON.stringify(questions).length>20000)throw Error('Shorten this session’s passages, steps or questions.');
  return {...session,passages,flow,questions,devotional:null,practice:null};
 });
 return d;
}
// Published sessions are the source of truth. Copying restores editable blocks,
// never a live link to a group's progress or reflections.
export function editableCreatorStudy(result,uuid=()=>crypto.randomUUID()){
 const d={...creatorDocument(uuid),...result.content,rights_approved:false};
 d.sessions=result.sessions.map(session=>({id:uuid(),title:session.title,credits:session.credits||'',blocks:(session.flow||[]).map(step=>{
  const type=step.type==='passage'?'reading':step.type==='reflection'?'reflection':step.type==='public-reflection'?'discussion':step.customKind||'text';
  const b=creatorBlock(type,uuid);b.label=step.label;b.optional=!!step.optional;
  if(type==='reading'){const p=session.passages[step.passageIndex??0];b.text=`${p.bookName||p.book} ${p.chapter}${p.verse?':'+p.verse+(p.endVerse?'–'+p.endVerse:''):''}`;}
  else b.text=type==='reflection'?(session.questions||[]).join('\n'):step.content||session.devotional||'';
  return b;
 })}));return d;
}
