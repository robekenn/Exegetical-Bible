import {communityRequest,communityDate,safeStudyUrl} from './community-plan-client.js';
import {blankStudy,blankStudyDay,formatPlanPassages,prepareStudy,validateStudy} from './plan-editor-model.js';

export function createCommunityEditor({account,esc,status,doc=document,win=window,storage=localStorage}){
 const request=communityRequest(account);
 let root=null,active=false,epoch=0,owner=null,draft=null,schedule=null,busy=false,dayPage=0;
 const $=id=>root?.querySelector('#'+id);
 const localKey=()=>`exegetical-user-${owner}-community-editor`;
 const button=(text,action,extra='')=>`<button type="button" data-editor-action="${action}" ${extra}>${text}</button>`;
 const field=(id,label,value='',extra='')=>`<label for="${id}">${label}</label><input id="${id}" value="${esc(value)}" ${extra}>`;
 const text=(id,label,value='',extra='')=>`<label for="${id}">${label}</label><textarea id="${id}" ${extra}>${esc(value)}</textarea>`;
 const isCurrent=id=>active&&id===epoch&&owner===account.getUser?.()?.id;
 function persist(){try{storage.setItem(localKey(),JSON.stringify({draft,schedule}));}catch{status('Draft could not be saved on this device. Save it to your account before leaving.');}}
 function restore(){try{return JSON.parse(storage.getItem(localKey()));}catch{return null;}}
 function newDraft(document=blankStudy()){
  dayPage=0;draft={id:win.crypto.randomUUID(),revision:0,document,published_run:null};
  schedule={timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',start_local:''};persist();editor();
 }
 function frame(content){root.innerHTML=`<div class="community-editor">${content}<p id="editorStatus" role="status"></p></div>`;bind();}
 function bind(){root.querySelectorAll('[data-editor-action]').forEach(el=>el.onclick=()=>act(el).catch(error=>{if(active){status(error.message);if($('editorStatus'))$('editorStatus').textContent=error.message;}el.disabled=false;}));}
 async function list(){
  const id=++epoch;frame('<h2>Community studies</h2><p role="status">Loading drafts…</p>');
  const result=await request('admin_list');if(!isCurrent(id))return;
  const saved=restore();
  frame(`<header><p class="plan-kicker">PREPARE SOMETHING TO SHARE</p><h1>Community studies</h1><p>Write and preview a study before choosing when to read it together. Only human-authored, approved content belongs here.</p></header><div class="button-row">${button('Create a study','new','class="primary"')}${saved?.draft?button('Recover this device’s draft','recover'):''}</div><section><h2>Begin with an existing study</h2><label for="communitySource">Approved source</label><select id="communitySource">${result.sources.map(s=>`<option value="${esc(s.id)}">${esc(s.title||s.id)}</option>`).join('')}</select>${button('Use as a new draft','source')}</section><section><h2>Saved drafts and published studies</h2>${result.drafts.map(d=>`<article class="community-study-card"><h3>${esc(d.title||'Untitled study')}</h3><p>${d.published_run?'Published · content frozen':'Draft'} · ${esc(communityDate(d.updated_at))}</p>${button(d.published_run?'View published definition':'Continue editing','draft',`data-id="${d.id}"`)}</article>`).join('')||'<p>No saved drafts yet. Start with a blank page or an approved study.</p>'}</section>`);
 }
 function collect(){
  if(!draft||!$('studyTitle'))return;
  const d=draft.document;
  for(const [name,id]of Object.entries({title:'studyTitle',description:'studyDescription',author:'studyAuthor',minutes:'studyMinutes',credits:'studyCredits',sourceUrl:'studySource'}))d[name]=$(id).value;
  d.rights_approved=$('studyRights').checked;
  root.querySelectorAll('[data-editor-day]').forEach(container=>{
   const s=d.sessions[Number(container.dataset.editorDay)];
   for(const name of ['title','passageText','devotional','practice','credits'])s[name]=container.querySelector(`[data-day-field="${name}"]`).value;
   s.questions=container.querySelector('[data-day-field="questions"]').value.split('\n').map(x=>x.trim()).filter(Boolean);
  });
  schedule={timezone:$('studyTimezone').value,start_local:$('studyStart').value};persist();
 }
 function editor(){
  epoch++;const d=draft.document,frozen=!!draft.published_run;
  frame(`${button('← All study drafts','list')}<header><p class="plan-kicker">${frozen?'PUBLISHED DEFINITION':'DRAFT WORKSPACE'}</p><h1>${esc(d.title||'Give your study a beginning.')}</h1><p>${frozen?'This definition is frozen to protect participants’ progress and discussion. Create a new draft to revise it.':'Changes stay on this device as you write. Save your draft to continue on another device.'}</p></header><fieldset ${frozen?'disabled':''}><legend>About the study</legend>${field('studyTitle','Study title',d.title,'maxlength="120"')}${text('studyDescription','Purpose and introduction',d.description,'maxlength="3000"')}<div class="editor-columns"><div>${field('studyAuthor','Human author',d.author,'maxlength="120"')}</div><div>${field('studyMinutes','Daily commitment',d.minutes,'maxlength="80" placeholder="For example, 10–15 minutes"')}</div></div>${text('studyCredits','Source credits and reuse permission',d.credits,'maxlength="10000"')}${field('studySource','Original source link (optional)',d.sourceUrl,'type="url" placeholder="https://…"')}<label class="editor-rights"><input id="studyRights" type="checkbox" ${d.rights_approved?'checked':''}><span>I reviewed this human-authored content and its Scripture quotations, attribution and permission for publication.</span></label></fieldset><h2>The daily rhythm</h2><p>Each day follows Devotional → Passage(s) → Private reflection → Optional shared response. Leave the devotional blank for a Scripture reading day.</p><div id="editorDays">${d.sessions.map((s,i)=>({s,i})).slice(dayPage*5,(dayPage+1)*5).map(({s,i})=>`<fieldset class="editor-day" data-editor-day="${i}" ${frozen?'disabled':''}><legend>Day ${i+1}</legend><div class="editor-day-toolbar"><h3>${esc(s.title||'A new day')}</h3><div>${button('↑','up',`data-index="${i}" aria-label="Move day ${i+1} earlier" ${i===0?'disabled':''}`)}${button('↓','down',`data-index="${i}" aria-label="Move day ${i+1} later" ${i===d.sessions.length-1?'disabled':''}`)}${button('Remove','remove',`data-index="${i}"`)}</div></div><label for="dayTitle${i}">Day title</label><input id="dayTitle${i}" data-day-field="title" value="${esc(s.title)}" maxlength="300"><label for="dayPassages${i}">Bible passages</label><input id="dayPassages${i}" data-day-field="passageText" value="${esc(s.passageText??formatPlanPassages(s.passages))}" placeholder="John 3:16–18; Psalm 23"><small>Separate passages with semicolons. Use one chapter per passage.</small>${['devotional','questions','practice','credits'].map(name=>`<label for="day${name}${i}">${{devotional:'Human-authored devotional (optional)',questions:'Reflection questions (one per line)',practice:'Practice (optional)',credits:'Day-specific credits (optional)'}[name]}</label><textarea id="day${name}${i}" data-day-field="${name}" maxlength="${name==='devotional'?100000:10000}">${esc(name==='questions'?(s.questions||[]).join('\n'):s[name]||'')}</textarea>`).join('')}</fieldset>`).join('')}</div><div class="community-pagination">${button('Previous days','day-page',`data-page="${Math.max(0,dayPage-1)}" ${dayPage===0?'disabled':''}`)}<span>Days ${dayPage*5+1}–${Math.min(d.sessions.length,(dayPage+1)*5)} of ${d.sessions.length}</span>${button('Next days','day-page',`data-page="${dayPage+1}" ${(dayPage+1)*5>=d.sessions.length?'disabled':''}`)}</div>${frozen?'':button('+ Add a day','add')}<fieldset ${frozen?'disabled':''}><legend>The shared calendar</legend><div class="editor-columns"><div>${field('studyStart','First release date and time',schedule.start_local,'type="datetime-local"')}</div><div>${field('studyTimezone','Study timezone (IANA name)',schedule.timezone,'placeholder="America/Los_Angeles" list="studyTimezones"')}<datalist id="studyTimezones"><option>America/Los_Angeles</option><option>America/New_York</option><option>Europe/London</option><option>UTC</option></datalist></div></div><p>One day releases at this local time each day. Late joining is allowed; future days stay locked. Publishing does not send email invitations.</p></fieldset><div class="editor-actions">${frozen?'':button('Save draft','save','class="primary"')}${button('Preview the study','preview')}${!frozen?button('Review & schedule','schedule'):''}${frozen?button('Copy to a new draft','copy'):''}</div><div id="editorPreview" class="editor-preview" hidden></div>`);
  if(!frozen)root.querySelectorAll('input,textarea').forEach(el=>el.addEventListener('input',()=>{collect();if($('editorStatus'))$('editorStatus').textContent='Draft saved on this device.';}));
 }
 async function save(){
  if(busy)throw Error('Wait for the current save to finish.');collect();busy=true;
  const id=epoch,document=structuredClone({...draft.document,schedule}),requestId=draft.id;
  try{const result=await request('admin_draft_save',{id:requestId,document,revision:draft.revision});if(!isCurrent(id)||draft.id!==requestId)return;draft.revision=result.revision;persist();const message=JSON.stringify({...draft.document,schedule})===JSON.stringify(document)?'Study draft saved to your account.':'Earlier changes synced. Your newer edits are still saved on this device.';status(message);if($('editorStatus'))$('editorStatus').textContent=message;return result;}
  finally{busy=false;}
 }
 function preview(scheduleReview=false){
  collect();const d=prepareStudy(draft.document);if(scheduleReview)validateStudy(d);
  const surface=$('editorPreview');surface.hidden=false;
  surface.innerHTML=`<p class="plan-kicker">PARTICIPANT PREVIEW</p><h2>${esc(d.title||'Untitled study')}</h2><p>${esc(d.description)}</p><p>By ${esc(d.author)} · ${d.sessions.length} days · ${esc(d.minutes)}</p>${d.sessions.map((s,i)=>`<article class="editor-day"><p class="plan-kicker">DAY ${i+1}</p><h3>${esc(s.title)}</h3><p>${esc(formatPlanPassages(s.passages))}</p>${s.devotional?`<p>${esc(s.devotional)}</p>`:''}${s.questions.length?`<ol>${s.questions.map(q=>`<li>${esc(q)}</li>`).join('')}</ol>`:''}${s.practice?`<p>${esc(s.practice)}</p>`:''}<p class="muted">${esc(s.credits||d.credits)}</p></article>`).join('')}<p>${esc(d.credits)}</p>${safeStudyUrl(d.sourceUrl)?`<a href="${esc(d.sourceUrl)}" target="_blank" rel="noopener noreferrer">Original source ↗</a>`:''}${scheduleReview?`<aside class="community-visibility"><h3>Ready to read together?</h3><p>First release: ${esc(schedule.start_local)} · ${esc(schedule.timezone)}. Check the timezone carefully. Published content and session order cannot be edited in place.</p>${button('Publish scheduled study','publish','class="primary"')}</aside>`:''}`;
  bind();surface.scrollIntoView?.({behavior:'smooth',block:'start'});
 }
 async function act(el){
  const action=el.dataset.editorAction;el.disabled=true;
  if(action==='list'){collect();await list();return;}
  if(action==='new'){newDraft();return;}
  if(action==='recover'){const saved=restore();draft=saved.draft;schedule=saved.schedule;editor();return;}
  if(action==='source'){const id=epoch;const document=await request('admin_source',{version_id:$('communitySource').value});if(isCurrent(id))newDraft(document);return;}
  if(action==='draft'){const id=epoch,result=await request('admin_draft_get',{id:el.dataset.id});if(!isCurrent(id))return;draft=result;dayPage=0;schedule=result.document.schedule||{timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',start_local:''};persist();editor();return;}
  collect();
  if(action==='copy'){newDraft({...structuredClone(draft.document),rights_approved:false});return;}
  if(action==='day-page'){dayPage=Number(el.dataset.page)||0;editor();return;}
  if(action==='add'){if(draft.document.sessions.length>=366)throw Error('A study supports up to 366 days.');draft.document.sessions.push(blankStudyDay());dayPage=Math.floor((draft.document.sessions.length-1)/5);persist();editor();return;}
  if(action==='up'||action==='down'){const i=Number(el.dataset.index),j=i+(action==='up'?-1:1),a=draft.document.sessions;[a[i],a[j]]=[a[j],a[i]];persist();editor();return;}
  if(action==='remove'){if(draft.document.sessions.length===1)throw Error('Keep at least one study day.');if(win.confirm('Remove this day from the draft?'))draft.document.sessions.splice(Number(el.dataset.index),1);dayPage=Math.min(dayPage,Math.floor((draft.document.sessions.length-1)/5));persist();editor();return;}
  if(action==='save'){await save();el.disabled=false;return;}
  if(action==='preview'||action==='schedule'){preview(action==='schedule');el.disabled=false;return;}
  if(action==='publish'){
   const prepared=prepareStudy(draft.document);validateStudy(prepared);
   if(!schedule.start_local)throw Error('Choose the first release date and time.');
   if(!win.confirm(`Publish “${prepared.title}” with ${prepared.sessions.length} days, starting ${schedule.start_local} in ${schedule.timezone}? Enrolled beta participants will read this version.`)){el.disabled=false;return;}
   const id=epoch,target=draft.id,plannedSchedule=structuredClone(schedule),locked=[...root.querySelectorAll('input,textarea,select,button')].map(node=>[node,node.disabled]);
   for(const [node]of locked)node.disabled=true;
   try{
    draft.document=prepared;await save();if(!isCurrent(id)||draft.id!==target)return;
    const result=await request('admin_publish',{id:draft.id,revision:draft.revision,...plannedSchedule});if(!isCurrent(id))return;
    draft.published_run=result.id;persist();status('Community study published. It is now available in Plans → Community studies.');editor();
   }finally{for(const [node,disabled]of locked)if(node.isConnected)node.disabled=disabled;}

  }
 }
 return {mount(surface){root=surface;active=true;owner=account.getUser?.()?.id;void list().catch(e=>{if(active)frame(`<h2>Community studies</h2><p role="alert">${esc(e.message)}</p>${button('Try again','list')}`);});},dispose(){active=false;epoch++;root?.replaceChildren();draft=null;owner=null;}};
}
