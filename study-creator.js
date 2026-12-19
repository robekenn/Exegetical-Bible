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
 let stopDrag=null,suppressClickUntil=0;
 function cancelDrag(){stopDrag?.();stopDrag=null;}
 function insertBlock(type,slot=draft.document.sessions[sessionIndex].blocks.length){
  if(busy)throw Error('Wait for the current save before adding a step.');
  collect();const blocks=draft.document.sessions[sessionIndex].blocks;
  if(!creatorTypes.some(([value])=>value===type))throw Error('Choose a step type.');
  if(blocks.length>=30)throw Error('Use up to 30 steps in a session.');
  if(['reflection','discussion'].includes(type)&&blocks.some(b=>b.type===type))throw Error('This session already has that step.');
  slot=Math.max(0,Math.min(slot,blocks.length));blocks.splice(slot,0,creatorBlock(type,uuid));markDirty();editor();
  $('blockLabel'+slot)?.focus({preventScroll:true});status('Step added. Saved on this device.');
 }
 function reorderItem(kind,from,slot){
  collect();const sessions=draft.document.sessions,selected=sessions[sessionIndex],items=kind==='session'?sessions:selected.blocks;
  if(!Number.isInteger(from)||from<0||from>=items.length||!Number.isInteger(slot)||slot<0||slot>items.length)return false;
  const target=slot>from?slot-1:slot;if(target===from)return false;
  items.splice(target,0,items.splice(from,1)[0]);sessionIndex=sessions.indexOf(selected);markDirty();editor();
  root.querySelector(`[data-drag-kind="${kind}"][data-drag-index="${target}"]`)?.focus({preventScroll:true});status(`${kind==='session'?'Session':'Step'} moved to position ${target+1}. Saved on this device.`);return true;
 }
 function bindDrag(){
  root.querySelectorAll('[data-drag-kind]').forEach(handle=>{
   const kind=handle.dataset.dragKind;
   if(kind!=='palette')handle.onkeydown=event=>{
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();if(!draft||!valid(epoch)||busy)return;const from=Number(handle.dataset.dragIndex),forward=['ArrowDown','ArrowRight'].includes(event.key);
    reorderItem(kind,from,from+(forward?2:-1));
   };
   handle.onpointerdown=event=>{
    if(handle.disabled||busy||event.button!==0||event.isPrimary===false||!draft||!valid(epoch))return;
    cancelDrag();collect();const version=epoch,pointer=event.pointerId,from=Number(handle.dataset.dragIndex),type=handle.dataset.type;
    const card=handle.closest('[data-order-kind]');let marker=null,ghost=null,target=null,moved=false,scrollFrame=null,lastPoint=null;
    const label=kind==='palette'?creatorTypes.find(([value])=>value===type)?.[1]:kind==='session'?`Session ${from+1}`:`Step ${from+1}`;
    const origin={x:event.clientX,y:event.clientY};
    const unmark=()=>{marker?.removeAttribute('data-drop-edge');marker=null;};
    const findTarget=(x,y)=>{
     const hit=doc.elementFromPoint?.(x,y);if(!hit||!root?.contains(hit))return null;
     const accept=kind==='session'?'session':'block',list=hit.closest('[data-order-list]');if(list?.dataset.orderList!==accept)return null;
     const over=hit.closest('[data-order-kind]');
     if(over?.dataset.orderKind===accept){
      const rect=over.getBoundingClientRect(),horizontal=accept==='session'&&win.matchMedia?.('(max-width:760px)').matches;
      const after=horizontal?x>rect.left+rect.width/2:y>rect.top+rect.height/2;
      marker=over;marker.dataset.dropEdge=after?'after':'before';return Number(over.dataset.orderIndex)+(after?1:0);
     }
     marker=list;marker.dataset.dropEdge='end';return accept==='session'?draft.document.sessions.length:draft.document.sessions[sessionIndex].blocks.length;
    };
    const move=e=>{
     if(e.pointerId!==pointer)return;if(!valid(version)){cancelDrag();return;}
     if(!moved&&Math.hypot(e.clientX-origin.x,e.clientY-origin.y)<7)return;
     if(e.cancelable)e.preventDefault();
     if(!moved){moved=true;card?.classList.add('is-dragging');ghost=doc.createElement('div');ghost.className='creator-drag-ghost';ghost.textContent=label;ghost.setAttribute('aria-hidden','true');doc.body.append(ghost);status('Choose a new position. Press Escape to cancel.');}
     ghost.style.left=Math.max(4,Math.min(e.clientX+12,win.innerWidth-180))+'px';ghost.style.top=Math.max(4,Math.min(e.clientY+12,win.innerHeight-48))+'px';unmark();target=findTarget(e.clientX,e.clientY);
     lastPoint={x:e.clientX,y:e.clientY};if(scrollFrame===null&&win.requestAnimationFrame)scrollFrame=win.requestAnimationFrame(autoScroll);
    };
    const autoScroll=()=>{
     scrollFrame=null;if(!lastPoint||!valid(version))return;
     const {x,y}=lastPoint,scroll=y<60?-10:y>win.innerHeight-60?10:0;if(scroll)win.scrollBy?.(0,scroll);
     let railScroll=0;
     if(kind==='session'){
      const list=handle.closest('[data-order-list]'),rect=list?.getBoundingClientRect(),horizontal=win.matchMedia?.('(max-width:760px)').matches;
      if(rect){railScroll=horizontal?(x<rect.left+30?-10:x>rect.right-30?10:0):(y<rect.top+30?-10:y>rect.bottom-30?10:0);if(railScroll)list.scrollBy?.(horizontal?{left:railScroll}:{top:railScroll});}
     }
     if(scroll||railScroll){unmark();target=findTarget(x,y);scrollFrame=win.requestAnimationFrame(autoScroll);}
    };
    const up=e=>{
     if(e.pointerId!==pointer)return;if(moved&&valid(version)){unmark();target=findTarget(e.clientX,e.clientY);}const apply=moved&&valid(version)&&target!==null;
     if(moved){suppressClickUntil=Date.now()+300;if(e.cancelable)e.preventDefault();}
     cancelDrag();
     if(apply){try{if(kind==='palette')insertBlock(type,target);else if(!reorderItem(kind,from,target))status('Order unchanged.');}catch(error){toast(error.message);status(error.message);}}
     else if(moved&&active)status('Move cancelled.');
    };
    const abort=e=>{if(e.type==='keydown'&&e.key!=='Escape'||e.type==='pointercancel'&&e.pointerId!==pointer)return;e.preventDefault();cancelDrag();if(active)status('Move cancelled.');};
    stopDrag=()=>{if(scrollFrame!==null)win.cancelAnimationFrame?.(scrollFrame);unmark();ghost?.remove();card?.classList.remove('is-dragging');doc.removeEventListener('pointermove',move);doc.removeEventListener('pointerup',up);doc.removeEventListener('pointercancel',abort);doc.removeEventListener('keydown',abort);try{handle.releasePointerCapture?.(pointer);}catch{}};
    doc.addEventListener('pointermove',move,{passive:false});doc.addEventListener('pointerup',up);doc.addEventListener('pointercancel',abort);doc.addEventListener('keydown',abort);
    try{handle.setPointerCapture?.(pointer);}catch{}
   };
  });
 }
 function frame(content){cancelDrag();root.innerHTML=`<div class="plans-shell creator-shell"><header class="creator-top">${button('← Plans','exit','class="plan-text-button"')}<span id="creatorStatus" role="status"></span></header>${content}</div>`;bind();}
 function bind(){root.querySelectorAll('[data-create]').forEach(el=>el.onclick=event=>{if(event.detail>0&&Date.now()<suppressClickUntil){event.preventDefault();return;}return act(el).catch(error=>{if(active){toast(error.message);status(error.message);if(error.code==='PT409')conflict();}if(el.isConnected)el.disabled=false;});});}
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
 function begin(document=creatorDocument(uuid)){draft={id:uuid(),revision:0,document};sessionIndex=0;tab='sessions';detail=null;dirty=true;persist();editor();}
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
  if(tab==='overview')content=`<div class="creator-details-layout"><section class="creator-detail-card creator-fields" aria-labelledby="creatorBasicsHeading"><header><p class="plan-kicker">THE STUDY</p><h2 id="creatorBasicsHeading">A clear introduction</h2></header>${input('creatorTitle','Study title',d.title,'maxlength="120" placeholder="Give your study a name"')}${area('creatorPurpose','Purpose & introduction',d.description,'maxlength="3000" placeholder="What will people explore together?"')}<div class="creator-columns"><div>${input('creatorAuthor','Human author',d.author,'maxlength="120"')}</div><div>${input('creatorMinutes','Time per session (optional)',d.minutes,'maxlength="80" placeholder="10–15 minutes"')}</div></div></section><section class="creator-detail-card creator-fields creator-authorship" aria-labelledby="creatorAuthorshipHeading"><header><p class="plan-kicker">AUTHORSHIP</p><h2 id="creatorAuthorshipHeading">Credits & permission</h2></header><label for="creatorOrigin">Material</label><select id="creatorOrigin">${[['original','My original writing'],['reused','Reused material'],['mixed','Original and reused material']].map(([value,label])=>`<option value="${value}" ${d.origin===value?'selected':''}>${label}</option>`).join('')}</select>${area('creatorCredits','Credits & attribution',d.credits,'maxlength="10000" placeholder="Credit the author and any sources used"')}<details class="creator-rights" ${d.origin!=='original'||d.sourceUrl||d.permission?'open':''}><summary>Sources & permissions</summary>${input('creatorSource','Source link (optional)',d.sourceUrl,'type="url" placeholder="https://…"')}${area('creatorPermission','License or permission for reused material',d.permission,'maxlength="10000"')}</details><div class="creator-consent"><label class="creator-check"><input id="creatorReuse" type="checkbox" ${d.allowReuse?'checked':''}> Allow copying with attribution</label><label class="creator-check"><input id="creatorRights" type="checkbox" ${d.rights_approved?'checked':''}> I confirm this interpretation is human-authored and I have permission for the text and quotations.</label></div></section></div>`;
  if(tab==='sessions'){
   const session=d.sessions[sessionIndex];
   const grip=(kind,index,label)=>button('<span class="creator-grip-dots" aria-hidden="true"></span>','grip',`class="creator-drag-handle" data-drag-kind="${kind}" data-drag-index="${index}" aria-label="${esc(label)}" aria-describedby="creatorDragHelp"`);
   const menu=(label,items)=>`<details class="creator-card-menu"><summary aria-label="${esc(label)}">•••</summary><div class="creator-actions">${items}</div></details>`;
   const sessionCards=d.sessions.map((s,i)=>`<article class="creator-session-card ${i===sessionIndex?'is-current':''}" data-order-kind="session" data-order-index="${i}">${grip('session',i,`Move session ${i+1}`)}${button(`<span class="creator-session-number">${i+1}</span><span><strong>${esc(s.title||'Untitled session')}</strong><small>${s.blocks.length} ${s.blocks.length===1?'step':'steps'}</small></span>`,'select-session',`class="creator-session-open" data-index="${i}" aria-pressed="${i===sessionIndex}"`)}</article>`).join('');
   const tiles=creatorTypes.map(([type,label])=>{const exists=['reflection','discussion'].includes(type)&&session.blocks.some(b=>b.type===type);return button(`<span class="creator-step-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><path d="${{reading:'M3 5h7l2 2 2-2h7v14h-7l-2 2-2-2H3z M12 7v14',text:'M5 5h14 M12 5v14 M8 19h8',reflection:'M8 8a4 4 0 1 1 6 3.5c-2 1-2 2-2 3 M12 18v1',discussion:'M4 4h16v12H9l-5 4z',practice:'M5 12l4 4L19 6'}[type]}"></path></svg></span><span>${label}</span>`,'add-block',`class="creator-palette-tile" data-type="${type}" data-drag-kind="palette" ${exists?`disabled title="This session already has a ${type==='reflection'?'private reflection':'group discussion'} step"`:''}`);}).join('');
   const cards=session.blocks.map((b,i)=>`<section class="creator-block creator-builder-block" data-block="${i}" data-order-kind="block" data-order-index="${i}"><header><div class="creator-block-identity">${grip('block',i,`Move step ${i+1}`)}<span class="creator-step-number">${i+1}</span><strong>${esc(creatorTypes.find(t=>t[0]===b.type)?.[1]||b.type)}</strong></div>${menu(`Options for step ${i+1}`,button('Move up','block-up',`data-index="${i}" ${i===0?'disabled':''}`)+button('Move down','block-down',`data-index="${i}" ${i===session.blocks.length-1?'disabled':''}`)+button('Remove','remove-block',`data-index="${i}"`))}</header><label for="blockLabel${i}">Step label</label><input id="blockLabel${i}" data-field="label" maxlength="80" value="${esc(b.label)}"><label for="blockText${i}">${b.type==='reading'?'Bible passages':b.type==='reflection'?'Questions · one per line':b.type==='discussion'?'Discussion prompt':'Your text'}</label>${b.type==='reading'?`<input id="blockText${i}" data-field="text" value="${esc(b.text)}" placeholder="John 3:16–18; Psalm 23">`:`<textarea id="blockText${i}" data-field="text" maxlength="100000" placeholder="${b.type==='reflection'?'Add one question per line':b.type==='practice'?'Describe a practice for this session':b.type==='discussion'?'What would you like the group to discuss?':'Write your study content'}">${esc(b.text)}</textarea>`}${b.type==='discussion'?`<label class="creator-check"><input data-field="optional" type="checkbox" ${b.optional?'checked':''}> Offer a skip option</label>`:''}</section>`).join('');
   content=`<p id="creatorDragHelp" class="sr-only">Drag a handle to reorder. With a handle focused, use the arrow keys to move it. Press Escape to cancel a drag. Step tiles can be dragged into a session or added with a click or Enter.</p><div class="creator-workbench"><aside class="creator-session-rail" aria-label="Study sessions"><header><h2>Sessions <span>${d.sessions.length}</span></h2>${button('+ Add','add-session','aria-label="Add session"')}</header><div class="creator-session-items" data-order-list="session">${sessionCards}</div><div class="creator-palette"><h3>Add a step</h3><p>Drag into your session, or tap to add.</p><div class="creator-palette-tiles">${tiles}</div></div></aside><div class="creator-session-canvas"><header class="creator-canvas-heading"><p class="plan-kicker">SESSION ${sessionIndex+1}</p>${menu('Session options',button('Duplicate session','duplicate-session')+button('Move earlier','session-up',sessionIndex===0?'disabled':'')+button('Move later','session-down',sessionIndex===d.sessions.length-1?'disabled':'')+button('Remove session','remove-session',d.sessions.length===1?'disabled':''))}</header><div class="creator-fields creator-session-fields">${input('creatorSessionTitle','Session title',session.title,'maxlength="300" placeholder="Name this session"')}<details class="creator-session-credits"><summary>Session credits</summary>${input('creatorSessionCredits','Credits (optional)',session.credits||'','maxlength="10000"')}</details></div><div class="creator-blocks creator-drop-canvas" data-order-list="block">${cards}<div class="creator-drop-prompt" data-drop-end="block">${session.blocks.length?'Drop a step here':'Add your first step'}<small>Choose a step from the palette.</small></div></div></div></div>`;
  }
  frame(`${button('← My studies','list','class="plan-text-button"')}<h1>${esc(d.title||'New study')}</h1><div class="creator-tabs" role="group" aria-label="Study editor">${[['overview','Details'],['sessions','Build'],['preview','Preview']].map(([value,label])=>button(label,'tab',`data-tab="${value}" aria-pressed="${tab===value}"`)).join('')}</div>${content}<footer class="creator-footer"><div class="creator-actions">${button('Save draft','save')}${tab==='overview'?button('Build sessions →','tab','data-tab="sessions"'):button('Preview →','preview')}</div></footer>`);
  bindDrag();
  root.querySelectorAll('input,textarea,select').forEach(el=>{el.addEventListener('input',()=>{collect();markDirty();if(el.id==='creatorSessionTitle'){const title=root.querySelector('.creator-session-card.is-current strong');if(title)title.textContent=el.value||'Untitled session';}});});
  status(dirty?'Saved on this device · Save to sync':'Saved to your account');
 }
 function prepareDraft(){
  try{return prepareCreatorStudy(draft.document);}catch(error){
   const d=draft.document;
   const field=!d.title?.trim()||d.title.length>120?'creatorTitle':!d.author?.trim()||d.author.length>120?'creatorAuthor':d.description?.trim().length<10||d.description.length>3000?'creatorPurpose':!['original','reused','mixed'].includes(d.origin)?'creatorOrigin':d.credits?.trim().length<5?'creatorCredits':!d.rights_approved?'creatorRights':d.origin!=='original'&&d.permission?.trim().length<5?'creatorPermission':d.sourceUrl&&!/^https:\/\/[^\s]+$/.test(d.sourceUrl)?'creatorSource':null;
   tab=field?'overview':'sessions';const match=error.message.match(/session (\d+)/i);if(!field&&match)sessionIndex=Math.max(0,Math.min(Number(match[1])-1,d.sessions.length-1));editor();
   const target=$(field||'creatorSessionTitle');for(let parent=target?.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;target?.focus({preventScroll:true});throw error;
  }
 }
 function previewDocument(d,{published=false,own=false}={}){
  const tabs=published?'':`<div class="creator-tabs" role="group" aria-label="Study editor">${[['overview','Details'],['sessions','Build'],['preview','Preview']].map(([value,label])=>button(label,'tab',`data-tab="${value}" aria-pressed="${value==='preview'}"`)).join('')}</div>`;
  const sessions=d.sessions.map((s,i)=>`<details class="creator-preview-session" ${i===0?'open':''}><summary><span class="creator-preview-number" aria-hidden="true">${i+1}</span><span><small>SESSION ${i+1}</small><strong>${esc(s.title)}</strong></span><span class="creator-preview-chevron" aria-hidden="true">⌄</span></summary><div class="creator-preview-flow">${s.flow.map((step,j)=>`<section class="creator-preview-step"><span class="creator-preview-step-number" aria-hidden="true">${j+1}</span><div><header><h3>${esc(step.label)}</h3>${step.type==='reflection'?'<span class="creator-privacy-label">Private reflection</span>':step.type==='public-reflection'?'<span class="creator-privacy-label">Group discussion</span>':''}</header>${step.type==='passage'?`<p class="creator-preview-reference">${esc(s.passages[step.passageIndex].bookName||s.passages[step.passageIndex].book)} ${esc(s.passages[step.passageIndex].chapter)}${s.passages[step.passageIndex].verse?':'+esc(s.passages[step.passageIndex].verse)+(s.passages[step.passageIndex].endVerse?'–'+esc(s.passages[step.passageIndex].endVerse):''):''}</p>`:step.type==='reflection'?`<ol>${s.questions.map(q=>`<li>${esc(q)}</li>`).join('')}</ol>`:`<div class="creator-text">${esc(step.content||'')}</div>${step.type==='public-reflection'?'<p class="creator-sharing-note">Shared only if a participant chooses to post.</p>':''}`}</div></section>`).join('')}${s.credits?`<p class="creator-session-attribution">${esc(s.credits)}</p>`:''}</div></details>`).join('');
  frame(`${button('← '+(published?'My studies':'Editor'),published?'list':'editor','class="plan-text-button"')}${tabs}<div class="creator-preview-layout"><header class="creator-preview-intro"><p class="plan-kicker">${published?'PUBLISHED STUDY':'PARTICIPANT PREVIEW'}</p><h1>${esc(d.title)}</h1><p class="creator-preview-description">${esc(d.description)}</p><div class="creator-preview-meta"><span>By ${esc(d.author)}</span><span>${d.sessions.length} ${d.sessions.length===1?'session':'sessions'}</span>${d.minutes?`<span>${esc(d.minutes)}</span>`:''}</div></header><div class="creator-preview"><h2>Study sessions</h2>${sessions}</div><aside class="creator-preview-credits"><h2>Credits & sources</h2><p class="creator-text">${esc(d.credits)}</p>${d.permission?`<p class="creator-text muted">${esc(d.permission)}</p>`:''}${d.sourceUrl?`<a href="${esc(d.sourceUrl)}" target="_blank" rel="noopener noreferrer">Original source ↗</a>`:''}</aside></div>${published?`<footer class="creator-preview-footer"><div class="creator-actions" role="group" aria-label="Published study actions">${button('Start a group','group')}${own||d.allowReuse?button(own?'New revision':'Copy to draft','copy'):''}${own?button('Request public review','submit-review')+button('Withdraw','withdraw'):button('Report study','report')}${listing?.admin?button('Schedule app-wide','official'):''}</div>${own?'<p class="muted">Existing groups keep their pinned version. A revision creates a new version and needs a new public review.</p>':''}${review?`<div class="creator-actions" role="group" aria-label="Review study">${button('Approve catalog','approve')}${button('Reject','reject')}${button('Remove study','remove-study')}</div>`:''}</footer>`:`<aside class="creator-publish creator-preview-publish"><div><h2>Ready to share?</h2><p>Publish for invited groups. Public catalog and app-wide use require admin approval.</p></div>${button('Publish for groups','publish','class="plan-primary"')}</aside>`}`);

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
  if(!active||!root||owner!==account.getUser?.()?.id||!canUse())return;
  const action=el.dataset.create;if(action==='grip')return;el.disabled=true;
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
  if(action==='select-session'){sessionIndex=Number(el.dataset.index);persist();editor();return;}
  if(action==='save'){await save();el.disabled=false;return;}
  if(action==='preview'||action==='tab'&&el.dataset.tab==='preview'){const d=prepareDraft();previewDocument(d);status(dirty?'Device draft · Not published':'Saved draft · Not published');return;}
  if(action==='publish'){
   const d=prepareDraft(),id=epoch;
   if(!win.confirm('Publish this version for your groups? Existing groups will keep their original version.')){el.disabled=false;return;}
   draft.document=d;const saved=await save(d);if(!saved||!valid(id))return;
   const result=await request('creator_publish',{id:draft.id,revision:draft.revision});if(!valid(id))return;
   draft.published_version=result.version_id;dirty=false;persist();await getDetail(result.version_id);return;
  }
  if(action==='tab'){tab=el.dataset.tab;persist();editor();return;}
  const sessions=draft.document.sessions;
  if(action==='add-session'){if(sessions.length>=366)throw Error('Use up to 366 sessions.');sessions.push(creatorSession(uuid));sessionIndex=sessions.length-1;}
  if(action==='duplicate-session'){if(sessions.length>=366)throw Error('Use up to 366 sessions.');const s=structuredClone(sessions[sessionIndex]);s.id=uuid();s.blocks.forEach(b=>b.id='b-'+uuid());sessions.splice(++sessionIndex,0,s);}
  if(action==='session-up'||action==='session-down'){reorderItem('session',sessionIndex,sessionIndex+(action==='session-up'?-1:2));return;}
  if(action==='remove-session'){if(sessions.length===1)throw Error('Keep at least one session.');sessions.splice(sessionIndex,1);sessionIndex=Math.min(sessionIndex,sessions.length-1);}
  const blocks=sessions[sessionIndex].blocks,index=Number(el.dataset.index);
  if(action==='add-block'){insertBlock(el.dataset.type);return;}
  if(action==='remove-block')blocks.splice(index,1);
  if(action==='block-up'||action==='block-down'){reorderItem('block',index,index+(action==='block-up'?-1:2));return;}
  markDirty();editor();
 }
 function dispose(){cancelDrag();collect();if(draft)persist();active=false;epoch++;root=null;}
 const clear=()=>{cancelDrag();active=false;epoch++;root?.replaceChildren();root=null;draft=null;detail=null;listing=null;owner=null;};
 doc.addEventListener('study-auth-changed',clear);doc.addEventListener('beta-access-changed',clear);
 win.addEventListener('beforeunload',event=>{if(active&&dirty){event.preventDefault();event.returnValue='';}});
 doc.addEventListener('beta-before-disable',event=>{if(active&&dirty){event.preventDefault();toast('Save your study draft before turning previews off.');}});
 doc.addEventListener('study-before-signout',event=>{if(active&&dirty&&!win.confirm('This study draft has unsynced edits. Cancel to save it before signing out, or OK to discard this device’s unsynced copy.'))event.preventDefault();});
 return {mount(surface){root=surface;owner=account.getUser?.()?.id;active=true;void list().catch(error=>{if(active)frame(`<h1>My studies</h1><p role="alert">${esc(error.message)}</p>${button('Retry','list')}`);});},dispose};
}
