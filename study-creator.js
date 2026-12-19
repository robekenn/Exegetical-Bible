import {communityRequest} from './community-plan-client.js';
import {creatorTypes,creatorBlock,creatorSession,creatorDocument,prepareCreatorStudy,editableCreatorStudy} from './creator-model.js';

export function createStudyCreator({account,esc,toast,onExit,onGroup,onOfficial,canUse=()=>true,doc=document,win=window,storage=localStorage}){
 const request=communityRequest(account,{canUse});let root,active=false,epoch=0,owner,draft=null,sessionIndex=0,tab='overview',dirty=false,busy=false,listing=null,detail=null,review=false;
 const $=id=>root?.querySelector('#'+id),uuid=()=>win.crypto.randomUUID();
 const key=()=>`exegetical-user-${owner}-community-creator`;
 const valid=id=>active&&id===epoch&&owner===account.getUser?.()?.id&&canUse();
 const button=(label,action,extra='')=>`<button type="button" data-create="${action}" ${extra}>${label}</button>`;
 const input=(id,label,value='',extra='')=>`<label for="${id}">${label}</label><input id="${id}" value="${esc(value)}" ${extra}>`;
 const area=(id,label,value='',extra='')=>`<label for="${id}">${label}</label><textarea id="${id}" ${extra}>${esc(value)}</textarea>`;
 function status(text){if($('creatorStatus'))$('creatorStatus').textContent=text;}
 function persist(){if(!draft)return;try{storage.setItem(key(),JSON.stringify({draft,dirty,sessionIndex,tab}));}catch{status('Device storage is unavailable. Save your draft to your account before leaving.');}}
 function remembered(){try{return JSON.parse(storage.getItem(key()));}catch{return null;}}
 function frame(content){root.innerHTML=`<div class="plans-shell creator-shell"><header class="creator-top">${button('← Plans','exit','class="plan-text-button"')}<span id="creatorStatus" role="status"></span></header>${content}</div>`;bind();}
 function bind(){root.querySelectorAll('[data-create]').forEach(el=>el.onclick=()=>act(el).catch(error=>{if(active){toast(error.message);status(error.message);if(error.code==='PT409')conflict();}if(el.isConnected)el.disabled=false;}));}
 function markDirty(){dirty=true;persist();status('Saved on this device · Save to sync');}
 function collect(){
  if(!draft||!$('creatorTitle')&&!$('creatorSessionTitle'))return;
  const d=draft.document;
  if($('creatorTitle')){
   for(const [field,id]of Object.entries({title:'creatorTitle',description:'creatorPurpose',author:'creatorAuthor',minutes:'creatorMinutes',credits:'creatorCredits',sourceUrl:'creatorSource',permission:'creatorPermission',origin:'creatorOrigin'}))d[field]=$(id).value;
   d.allowReuse=$('creatorReuse').checked;d.rights_approved=$('creatorRights').checked;
  }
  if($('creatorSessionTitle')){
   const session=d.sessions[sessionIndex];session.title=$('creatorSessionTitle').value;session.credits=$('creatorSessionCredits').value;
   root.querySelectorAll('[data-block]').forEach(row=>{const block=session.blocks[Number(row.dataset.block)];block.label=row.querySelector('[data-field="label"]').value;block.text=row.querySelector('[data-field="text"]').value;block.optional=!!row.querySelector('[data-field="optional"]')?.checked;});
  }
 }
 function begin(document=creatorDocument(uuid)){draft={id:uuid(),revision:0,document};sessionIndex=0;tab='overview';detail=null;dirty=true;persist();editor();}
 async function list(){
  const id=++epoch;frame('<h1>My studies</h1><p role="status">Loading studies…</p>');const result=await request('creator_list');if(!valid(id))return;listing=result;
  const saved=remembered();draft=null;detail=null;
  const drafts=listing.drafts.filter(d=>!d.published_version);
  const section=(id,title,items,empty,extra='')=>`<section class="creator-library-section ${extra}" aria-labelledby="${id}"><header><h2 id="${id}">${title}</h2><span class="creator-library-count">${items.length}</span></header><div class="creator-list">${items.join('')||`<div class="creator-library-empty"><span aria-hidden="true">—</span><p>${empty}</p></div>`}</div></section>`;
  const draftCards=drafts.map(d=>`<article><div><h3>${esc(d.title||'Untitled study')}</h3><small>Private draft</small></div>${button('Edit →','draft',`data-id="${esc(d.id)}"`)}</article>`);
  const publishedCards=listing.studies.map(s=>`<article><div><h3>${esc(s.title)}</h3><small>Version ${esc(s.version)} · ${esc(s.review_status==='private'?'Group-only':s.review_status)}</small>${s.review_note?`<p class="muted">${esc(s.review_note)}</p>`:''}</div>${button('Open →','detail',`data-version="${esc(s.version_id)}"`)}</article>`);
  const catalogCards=listing.catalog.map(s=>`<article><div><h3>${esc(s.title)}</h3><small>By ${esc(s.author)}</small></div>${button('Explore →','detail',`data-version="${esc(s.version_id)}"`)}</article>`);
  frame(`<div class="creator-library"><header class="creator-library-heading"><h1>My studies</h1><div class="creator-actions creator-library-actions" role="group" aria-label="Study actions">${button('<span aria-hidden="true">+</span> Create study','new')}${saved?.draft?button('Recover device draft','recover'):''}${listing.admin?button('Review submissions','queue'):''}</div></header><div class="creator-library-grid">${section('creatorDraftsTitle','Drafts',draftCards,'No drafts yet.')}${section('creatorPublishedTitle','Published for groups',publishedCards,'No published studies yet.')}<section class="creator-library-section creator-library-catalog" aria-labelledby="creatorCatalogTitle"><header><div><h2 id="creatorCatalogTitle">Creator studies</h2><p>Reviewed for the public catalog.</p></div><span class="creator-library-count">${catalogCards.length}</span></header><div class="creator-list">${catalogCards.join('')||'<div class="creator-library-empty"><span aria-hidden="true">—</span><p>No creator studies yet.</p></div>'}</div></section></div></div>`);
 }
 function editor(){
  epoch++;detail=null;const d=draft.document;
  let content='';
  if(tab==='overview')content=`<div class="creator-fields">${input('creatorTitle','Study title',d.title,'maxlength="120"')}${area('creatorPurpose','Purpose & introduction',d.description,'maxlength="3000"')}<div class="creator-columns"><div>${input('creatorAuthor','Human author',d.author,'maxlength="120"')}</div><div>${input('creatorMinutes','Time per session (optional)',d.minutes,'maxlength="80" placeholder="10–15 minutes"')}</div></div><details class="creator-rights" open><summary>Authorship & permission</summary><label for="creatorOrigin">Material</label><select id="creatorOrigin">${[['original','My original writing'],['reused','Reused material'],['mixed','Original and reused material']].map(([value,label])=>`<option value="${value}" ${d.origin===value?'selected':''}>${label}</option>`).join('')}</select>${area('creatorCredits','Credits & attribution',d.credits,'maxlength="10000"')}${input('creatorSource','Source link (optional)',d.sourceUrl,'type="url" placeholder="https://…"')}${area('creatorPermission','License or permission for reused material',d.permission,'maxlength="10000"')}<label class="creator-check"><input id="creatorReuse" type="checkbox" ${d.allowReuse?'checked':''}> Allow copying with attribution</label><label class="creator-check"><input id="creatorRights" type="checkbox" ${d.rights_approved?'checked':''}> I confirm this interpretation is human-authored and I have permission for the text and quotations.</label></details></div>`;
  if(tab==='sessions'){
   const session=d.sessions[sessionIndex];
   content=`<div class="creator-session-picker">${button('←','previous',`aria-label="Previous session" ${sessionIndex===0?'disabled':''}`)}<label class="sr-only" for="creatorSessionPick">Choose session</label><select id="creatorSessionPick">${d.sessions.map((s,i)=>`<option value="${i}" ${i===sessionIndex?'selected':''}>${i+1}. ${esc(s.title||'Untitled session')}</option>`).join('')}</select>${button('→','next',`aria-label="Next session" ${sessionIndex===d.sessions.length-1?'disabled':''}`)}</div><div class="creator-actions">${button('Add session','add-session')}${button('Duplicate','duplicate-session')}${button('Move earlier','session-up',sessionIndex===0?'disabled':'')}${button('Move later','session-down',sessionIndex===d.sessions.length-1?'disabled':'')}${button('Remove','remove-session',d.sessions.length===1?'disabled':'')}</div><div class="creator-fields">${input('creatorSessionTitle','Session title',session.title,'maxlength="300"')}${input('creatorSessionCredits','Session credits (optional)',session.credits||'','maxlength="10000"')}</div><div class="creator-blocks">${session.blocks.map((b,i)=>`<section class="creator-block" data-block="${i}"><header><strong>${esc(creatorTypes.find(t=>t[0]===b.type)?.[1]||b.type)}</strong><div class="creator-actions">${button('↑','block-up',`data-index="${i}" aria-label="Move block ${i+1} earlier" ${i===0?'disabled':''}`)}${button('↓','block-down',`data-index="${i}" aria-label="Move block ${i+1} later" ${i===session.blocks.length-1?'disabled':''}`)}${button('Remove','remove-block',`data-index="${i}"`)}</div></header><label for="blockLabel${i}">Step label</label><input id="blockLabel${i}" data-field="label" maxlength="80" value="${esc(b.label)}"><label for="blockText${i}">${b.type==='reading'?'Passages · separate with semicolons':b.type==='reflection'?'Questions · one per line':b.type==='discussion'?'Discussion prompt (optional)':'Human-authored text'}</label>${b.type==='reading'?`<input id="blockText${i}" data-field="text" value="${esc(b.text)}" placeholder="John 3:16–18; Psalm 23">`:`<textarea id="blockText${i}" data-field="text" maxlength="100000">${esc(b.text)}</textarea>`}${b.type==='discussion'?`<label class="creator-check"><input data-field="optional" type="checkbox" ${b.optional?'checked':''}> Offer a skip option</label>`:''}</section>`).join('')}</div><div class="creator-add"><label class="sr-only" for="creatorBlockType">Block type</label><select id="creatorBlockType">${creatorTypes.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select>${button('+ Add block','add-block')}</div>`;
  }
  frame(`${button('← My studies','list','class="plan-text-button"')}<h1>${esc(d.title||'New study')}</h1><div class="creator-tabs" role="group" aria-label="Study editor">${[['overview','Overview'],['sessions','Sessions'],['preview','Preview']].map(([value,label])=>button(label,'tab',`data-tab="${value}" aria-pressed="${tab===value}"`)).join('')}</div>${content}<footer class="creator-footer"><div class="creator-actions">${button('Save draft','save')}${button('Preview →','preview')}</div></footer>`);
  if($('creatorSessionPick'))$('creatorSessionPick').onchange=event=>{collect();sessionIndex=Number(event.target.value);persist();editor();};
  root.querySelectorAll('input,textarea,select').forEach(el=>{if(el.id==='creatorSessionPick'||el.id==='creatorBlockType')return;el.addEventListener('input',()=>{collect();markDirty();});});
  status(dirty?'Saved on this device · Save to sync':'Saved to your account');
 }
 function previewDocument(d,{published=false,own=false}={}){
  frame(`${button('← '+(published?'My studies':'Editor'),published?'list':'editor','class="plan-text-button"')}<header><p class="plan-kicker">${published?'PUBLISHED STUDY':'PARTICIPANT PREVIEW'}</p><h1>${esc(d.title)}</h1><p>${esc(d.description)}</p><p class="muted">By ${esc(d.author)} · ${d.sessions.length} sessions${d.minutes?' · '+esc(d.minutes):''}</p></header><div class="creator-preview">${d.sessions.map((s,i)=>`<details ${i===0?'open':''}><summary>${i+1}. ${esc(s.title)}</summary>${s.flow.map(step=>`<section><h3>${esc(step.label)}</h3>${step.type==='passage'?`<p>${esc(s.passages[step.passageIndex].bookName||s.passages[step.passageIndex].book)} ${s.passages[step.passageIndex].chapter}${s.passages[step.passageIndex].verse?':'+s.passages[step.passageIndex].verse+(s.passages[step.passageIndex].endVerse?'–'+s.passages[step.passageIndex].endVerse:''):''}</p>`:step.type==='reflection'?`<ol>${s.questions.map(q=>`<li>${esc(q)}</li>`).join('')}</ol><p class="muted">Private reflection</p>`:`<div class="creator-text">${esc(step.content||'')}</div>${step.type==='public-reflection'?'<p class="muted">Shared only if a participant chooses to post.</p>':''}`}</section>`).join('')}${s.credits?`<p class="muted">${esc(s.credits)}</p>`:''}</details>`).join('')}</div><p class="creator-text muted">${esc(d.credits)}</p>${d.permission?`<p class="creator-text muted">${esc(d.permission)}</p>`:''}${d.sourceUrl?`<p><a href="${esc(d.sourceUrl)}" target="_blank" rel="noopener noreferrer">Original source ↗</a></p>`:''}${published?`<div class="creator-actions">${button('Start a group','group')}${own||d.allowReuse?button(own?'New revision':'Copy to draft','copy'):''}${own?button('Request public review','submit-review')+button('Withdraw','withdraw'):button('Report study','report')}${listing?.admin?button('Schedule app-wide','official'):''}</div>${own?'<p class="muted">Existing groups keep their pinned version. A revision creates a new version and needs a new public review.</p>':''}${review?`<div class="creator-actions">${button('Approve catalog','approve')}${button('Reject','reject')}${button('Remove study','remove-study')}</div>`:''}`:`<aside class="creator-publish"><p>Publish for your invited groups. Public catalog and app-wide use require admin approval.</p>${button('Publish for groups','publish','class="plan-primary"')}</aside>`}`);
 }
 async function save(document=null){
  if(busy)throw Error('Wait for the current save to finish.');collect();busy=true;
  const id=epoch,which=draft.id,value=structuredClone(document||draft.document),revision=draft.revision;
  try{const result=await request('creator_save',{id:which,document:value,revision});if(!valid(id)||draft.id!==which)return false;
   draft.revision=result.revision;
   dirty=JSON.stringify(value)!==JSON.stringify(draft.document);persist();status(dirty?'Earlier edits synced · Newer edits remain on this device':'Saved to your account');return result;
  }finally{busy=false;}
 }
 function conflict(){if(!draft||!root)return;const area=doc.createElement('aside');area.className='creator-conflict';area.innerHTML='<p>Your device draft is safe. Load the account copy before choosing which edits to keep.</p>'+button('Compare saved copy','compare');root.append(area);bind();}
 async function getDetail(version,forReview=false){const id=++epoch;review=forReview;const result=await request('creator_detail',{version_id:version});if(!valid(id))return;detail=result;previewDocument({...detail.content,sessions:detail.sessions},{published:true,own:detail.own});}
 async function act(el){
  const action=el.dataset.create;el.disabled=true;
  if(action==='exit'){collect();persist();dispose();onExit();return;}
  if(action==='list'){collect();persist();await list();return;}
  if(action==='new'){begin();return;}
  if(action==='recover'){const saved=remembered();if(!saved?.draft)throw Error('No device draft is available.');draft=saved.draft;if(draft.published_version){await getDetail(draft.published_version);return;}dirty=!!saved.dirty;sessionIndex=saved.sessionIndex||0;tab=saved.tab==='sessions'?'sessions':'overview';editor();return;}
  if(action==='draft'){const id=++epoch;const result=await request('creator_draft',{id:el.dataset.id});if(!valid(id))return;draft=result;sessionIndex=0;tab='overview';dirty=false;persist();editor();return;}
  if(action==='detail'){await getDetail(el.dataset.version);return;}
  if(action==='group'){onGroup({versionId:detail.version_id,title:detail.content.title});return;}
  if(action==='official'){onOfficial({versionId:detail.version_id,title:detail.content.title});return;}
  if(action==='copy'){
   const id=epoch;const source=await request('creator_fork',{version_id:detail.version_id});if(!valid(id))return;
   const document=editableCreatorStudy(source,uuid);const result=await request('creator_copy',{id:uuid(),version_id:detail.version_id,document});if(!valid(id))return;
   draft=result;sessionIndex=0;tab='overview';dirty=false;persist();editor();return;
  }
  if(action==='submit-review'){await request('creator_submit',{study_id:detail.study_id});toast('Submitted for public review.');await list();return;}
  if(action==='withdraw'){if(!win.confirm('Withdraw this study? Groups using its versions will be archived. Their private reflections will be preserved.')){el.disabled=false;return;}await request('creator_withdraw',{study_id:detail.study_id});await list();return;}
  if(action==='report'){const reason=win.prompt('What should an admin review?');if(reason?.trim().length>=5){await request('creator_report',{study_id:detail.study_id,version_id:detail.version_id,reason});toast('Study reported.');}el.disabled=false;return;}
  if(action==='queue'){
   const id=++epoch,result=await request('creator_queue');if(!valid(id))return;
   frame(`${button('← My studies','list')}<h1>Review creator studies</h1><h2>Submissions</h2>${result.submissions.map(s=>`<article class="creator-review-row"><h3>${esc(s.title)}</h3>${button('Review →','review-detail',`data-version="${esc(s.version_id)}"`)}</article>`).join('')||'<p>No pending submissions.</p>'}<h2>Reports</h2>${result.reports.map(r=>`<article><p>${esc(r.reason)}</p>${button('Review study','reported-detail',`data-study="${esc(r.study_id)}"`)}</article>`).join('')||'<p>No open reports.</p>'}`);return;
  }
  if(action==='reported-detail'){const id=epoch;const version=await request('creator_review_version',{study_id:el.dataset.study});if(valid(id))await getDetail(version.version_id,true);return;}
  if(action==='review-detail'){await getDetail(el.dataset.version,true);return;}
  if(['approve','reject','remove-study'].includes(action)){
   const reason=action==='approve'?'Approved for public catalog and app-wide use':win.prompt('Review note (required)');if(!reason?.trim()){el.disabled=false;return;}
   await request('creator_review',{study_id:detail.study_id,version_id:detail.version_id,decision:action==='approve'?'approved':action==='reject'?'rejected':'removed',reason});await list();return;
  }
  if(action==='compare'){
   const id=epoch,result=await request('creator_draft',{id:draft.id});if(!valid(id))return;
   const panel=doc.createElement('section');panel.className='creator-conflict';panel.innerHTML=`<h2>Account copy</h2><pre>${esc(JSON.stringify(result.document,null,2))}</pre><div class="creator-actions">${button('Use account copy','use-cloud')}${button('Keep my edits','keep-device')}</div>`;root.append(panel);root._creatorRemote=result;bind();return;
  }
  if(action==='use-cloud'){draft=root._creatorRemote;dirty=false;persist();editor();return;}
  if(action==='keep-device'){draft.revision=root._creatorRemote.revision;dirty=true;persist();await save();editor();return;}
  if(action==='editor'){tab='sessions';editor();return;}
  collect();
  if(action==='save'){await save();el.disabled=false;return;}
  if(action==='preview'||action==='tab'&&el.dataset.tab==='preview'){const d=prepareCreatorStudy(draft.document);previewDocument(d);status(dirty?'Device draft · Not published':'Saved draft · Not published');return;}
  if(action==='publish'){
   const d=prepareCreatorStudy(draft.document),id=epoch;
   if(!win.confirm('Publish this version for your groups? Existing groups will keep their original version.')){el.disabled=false;return;}
   draft.document=d;const saved=await save(d);if(!saved||!valid(id))return;
   const result=await request('creator_publish',{id:draft.id,revision:draft.revision});if(!valid(id))return;
   draft.published_version=result.version_id;dirty=false;persist();await getDetail(result.version_id);return;
  }
  if(action==='tab'){tab=el.dataset.tab;persist();editor();return;}
  const sessions=draft.document.sessions;
  if(action==='previous'||action==='next'){sessionIndex+=action==='previous'?-1:1;persist();editor();return;}
  if(action==='add-session'){if(sessions.length>=366)throw Error('Use up to 366 sessions.');sessions.push(creatorSession(uuid));sessionIndex=sessions.length-1;}
  if(action==='duplicate-session'){if(sessions.length>=366)throw Error('Use up to 366 sessions.');const s=structuredClone(sessions[sessionIndex]);s.id=uuid();s.blocks.forEach(b=>b.id='b-'+uuid());sessions.splice(++sessionIndex,0,s);}
  if(action==='session-up'||action==='session-down'){const target=sessionIndex+(action==='session-up'?-1:1);[sessions[sessionIndex],sessions[target]]=[sessions[target],sessions[sessionIndex]];sessionIndex=target;}
  if(action==='remove-session'){if(sessions.length===1)throw Error('Keep at least one session.');sessions.splice(sessionIndex,1);sessionIndex=Math.min(sessionIndex,sessions.length-1);}
  const blocks=sessions[sessionIndex].blocks,index=Number(el.dataset.index);
  if(action==='add-block'){if(blocks.length>=30)throw Error('Use up to 30 blocks in a session.');blocks.push(creatorBlock($('creatorBlockType').value,uuid));}
  if(action==='remove-block')blocks.splice(index,1);
  if(action==='block-up'||action==='block-down'){const target=index+(action==='block-up'?-1:1);[blocks[index],blocks[target]]=[blocks[target],blocks[index]];}
  markDirty();editor();
 }
 function dispose(){collect();if(draft)persist();active=false;epoch++;root=null;}
 const clear=()=>{active=false;epoch++;root?.replaceChildren();root=null;draft=null;detail=null;listing=null;owner=null;};
 doc.addEventListener('study-auth-changed',clear);doc.addEventListener('beta-access-changed',clear);
 win.addEventListener('beforeunload',event=>{if(active&&dirty){event.preventDefault();event.returnValue='';}});
 doc.addEventListener('beta-before-disable',event=>{if(active&&dirty){event.preventDefault();toast('Save your study draft before turning previews off.');}});
 doc.addEventListener('study-before-signout',event=>{if(active&&dirty&&!win.confirm('This study draft has unsynced edits. Cancel to save it before signing out, or OK to discard this device’s unsynced copy.'))event.preventDefault();});
 return {mount(surface){root=surface;owner=account.getUser?.()?.id;active=true;void list().catch(error=>{if(active)frame(`<h1>My studies</h1><p role="alert">${esc(error.message)}</p>${button('Retry','list')}`);});},dispose};
}
