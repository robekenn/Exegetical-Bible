import {devotionalPlans} from './devotional-plans.js';
// Historical public-domain devotional text is imported verbatim, never generated.
const bookPlan=(id,title,book,bookName,count,description,minutes,tone)=>({
 id,versionId:id+'-v1',version:1,title,bookName,description,minutes,tone,
 author:'Exegetical Bible',kind:'Scripture reading plan',
 credits:'Original passage schedule for Exegetical Bible. Scripture opens in your selected translation.',
 sessions:Array.from({length:count},(_,i)=>({number:i+1,title:`${bookName} ${i+1}`,passages:[{book,bookName,chapter:i+1}],devotional:null,questions:[],practice:null}))
});
export const planCatalog=[
 bookPlan('mark','Read through Mark','MRK','Mark',16,'One chapter at a time, from the beginning of Mark to the end. A manageable place to build a reading rhythm.','5–10 min','olive'),
 bookPlan('john','Read through John','JHN','John',21,'Make room for a chapter of John each session, with space to keep your own reflections along the way.','8–12 min','clay'),
 {...bookPlan('psalms','Read through Psalms','PSA','Psalms',150,'All 150 psalms, one chapter a day. Begin with Psalm 1 and follow the whole book through Psalm 150.','5–15 min','gold'),versionId:'psalms-v2',version:2,sessions:bookPlan('psalms','','PSA','Psalm',150,'','','gold').sessions},
 ...devotionalPlans,
 // Published versions stay available to existing readers; no progress is reinterpreted.
 {...bookPlan('psalms','A week in Psalms','PSA','Psalms',7,'Your original seven-psalm study. The full 150-day plan is available as Read through Psalms.','2–5 min','gold'),retired:true,sessions:[1,8,23,46,51,103,139].map((chapter,i)=>({number:i+1,title:`Psalm ${chapter}`,passages:[{book:'PSA',bookName:'Psalm',chapter}],devotional:null,questions:[],practice:null}))}
];
export function findPlan(versionId){return planCatalog.find(plan=>plan.versionId===versionId);}
export function progressKey(versionId,session){return `${versionId}:${session}`;}
export function planProgress(plan,entries){
 const completed=plan.sessions.filter(session=>entries[progressKey(plan.versionId,session.number)]?.completed).length;
 return {completed,total:plan.sessions.length,percent:Math.round(completed/plan.sessions.length*100),next:plan.sessions.find(session=>!entries[progressKey(plan.versionId,session.number)]?.completed)?.number||1,finished:completed===plan.sessions.length};
}
export function validPlanEntry(value){
 const plan=findPlan(value?.versionId);
 return Boolean(plan&&Number.isInteger(value.session)&&plan.sessions.some(s=>s.number===value.session)&&typeof value.completed==='boolean'&&typeof value.reflection==='string'&&value.reflection.length<=20000&&Number.isSafeInteger(value.revision)&&value.revision>=0);
}
export function readPlanCache(raw){
 const clean={runs:{},entries:{},pending:{},deletions:{}};
 if(!raw||raw.format!==1)return clean;
 for(const [versionId,pending]of Object.entries(raw.deletions||{}))if(findPlan(versionId)&&(pending.runId===null||typeof pending.runId==='string')&&Number.isSafeInteger(pending.baseRevision)&&pending.baseRevision>=0)clean.deletions[versionId]={runId:pending.runId,baseRevision:pending.baseRevision};
 for(const [key,run] of Object.entries(raw.runs||{})){
  if(findPlan(key)&&run?.versionId===key&&typeof run.startedAt==='string'&&Number.isFinite(Date.parse(run.startedAt))){
   if(run.active===false){if(typeof run.id==='string')clean.deletions[key]={runId:run.id,baseRevision:run.activityRevision||0};continue;}
   if(clean.deletions[key])continue;
   clean.runs[key]={versionId:key,startedAt:run.startedAt,id:typeof run.id==='string'?run.id:null,active:run.active!==false,activityRevision:Number.isSafeInteger(run.activityRevision)&&run.activityRevision>=0?run.activityRevision:0};
   if(findPlan(key).sessions.some(s=>s.number===run.cursor?.session)&&typeof run.cursor?.stepId==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(run.cursor.stepId))clean.runs[key].cursor={session:run.cursor.session,stepId:run.cursor.stepId,active:run.cursor.active===true};
  }
 }
 for(const [key,entry] of Object.entries(raw.entries||{})){
  if(validPlanEntry(entry)&&key===progressKey(entry.versionId,entry.session)&&clean.runs[entry.versionId])clean.entries[key]={...entry,completed:clean.runs[entry.versionId].active===false?false:entry.completed};
 }
 for(const [key,pending] of Object.entries(raw.pending||{})){
  if(clean.entries[key]&&Number.isSafeInteger(pending?.baseRevision)&&pending.baseRevision>=0)clean.pending[key]={baseRevision:pending.baseRevision,entry:{...clean.entries[key]}};
 }
 return clean;
}
