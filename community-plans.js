import {communityRequest,communityDate,communityState,safeStudyUrl,featuredStudies} from './community-plan-client.js';
import {sessionFlow,withinPassage} from './plan-flow.js';

export function createCommunityPlans({account,esc,toast,openPassage,onRead,onShow,onBack,onReadingChange=()=>{},doc=document,win=window,storage=localStorage,canUse=()=>true}){
 const request=communityRequest(account,{canUse});
 let root=null,active=false,epoch=0,view={type:'catalog',offset:0},overview=null,data=null,flow=[],stage=0,reading=null,owner=account.getUser?.()?.id,posts=[],reports=[],homeTimer=null;
 const $=id=>root?.querySelector('#'+id);
 const button=(label,action,extra='')=>`<button type="button" data-community-action="${action}" ${extra}>${label}</button>`;
 const paragraph=text=>esc(text||'').split(/\n+/).filter(Boolean).map(t=>`<p>${t}</p>`).join('');
 const key=suffix=>`exegetical-user-${owner}-community-${view.run}-${view.day||0}-${suffix}`;
 const read=(suffix,fallback)=>{try{return JSON.parse(storage.getItem(key(suffix)))??fallback;}catch{return fallback;}};
 function write(suffix,value){try{storage.setItem(key(suffix),JSON.stringify(value));}catch{toast('Your browser could not save this draft. Keep this page open until it syncs.');}}
 function forget(suffix){try{storage.removeItem(key(suffix));}catch{}}
 const current=id=>active&&id===epoch&&owner===account.getUser?.()?.id&&canUse();
 const params=()=>({run_id:view.run,day:view.day});
 function frame(content){
  root.innerHTML=`<div class="plans-shell community-studies"><div class="community-study-nav">${button('← Plans','personal','class="plan-text-button"')}<span class="plan-private-label">Study together</span></div>${content}<p id="communityStatus" role="status" class="community-status"></p></div>`;
  root.querySelectorAll('[data-community-action]').forEach(el=>el.onclick=()=>act(el).catch(error=>{if(active){toast(error.message);if($('communityStatus'))$('communityStatus').textContent=error.message;}if(el.isConnected)el.disabled=false;}));
 }
 async function load(){
  const id=++epoch;
  if(view.type==='invitation'){
   frame('<p role="status">Opening invitation…</p>');
   const response=await account.getClient().rpc('plan_invitation',{p_token:view.token});
   if(!active||id!==epoch||owner!==account.getUser?.()?.id)return;
   if(response.error)throw Error(response.error.message);
   const info=response.data;
   frame(`<header class="plans-heading"><div><p class="plan-kicker">YOU’RE INVITED</p><h1>${esc(info.title)}</h1><p>${esc(info.description)}</p></div></header><p>Led by ${esc(info.leader)} · ${Number(info.days)} days</p><p>${info.flexible?'Flexible pace · Every session is available from the start.':`Daily calendar · ${esc(communityDate(info.starts_at,info.timezone))} · ${esc(info.timezone)}`}</p><aside class="community-visibility">Your reflections stay private. Responses you choose to share are visible only to this invited group.</aside>${!owner?button('Sign in or create an account','invite-signin','class="plan-primary"'):!canUse()?'<p>Plans beta access is required to join this group.</p>':button('Join group →','invite-join','class="plan-primary"')}`);return;
  }
  if(!account.getUser?.()?.id){frame('<header class="plans-heading"><h1>Grow together.</h1><p>Sign in to join scheduled studies and reflect with the community.</p></header>');return;}
  if(view.type==='catalog'){stop();onBack();return;
  }else if(view.type==='create-group'){
   frame(`<header class="plans-heading"><div><h1>${view.official?'Schedule app-wide study':'Start with a group'}</h1><p>${esc(view.title||'Your study')}</p></div></header><form id="planGroupForm"><label class="label" for="planGroupPace">Pace</label><select id="planGroupPace">${view.official?'':'<option value="flexible">Flexible — all sessions available from the start</option>'}<option value="calendar">Shared daily calendar</option></select><div id="planGroupSchedule" ${view.official?'':'hidden'}><label class="label" for="planGroupStart">First day and release time</label><input type="datetime-local" id="planGroupStart"><label class="label" for="planGroupZone">Timezone</label><input id="planGroupZone" value="${esc(Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC')}"></div><p class="muted">${view.official?'Everyone with Plans access can join this shared study.':'Only invited participants can read the group discussion.'} Private reflections stay private.</p><button type="submit" class="plan-primary">${view.official?'Schedule study':'Create group'}</button></form>`);
   $('planGroupPace').onchange=()=>{$('planGroupSchedule').hidden=$('planGroupPace').value==='flexible';};
   $('planGroupForm').onsubmit=async event=>{event.preventDefault();const submit=event.currentTarget.querySelector('[type=submit]');submit.disabled=true;
    try{const result=await request(view.official?'creator_official':'group_create',{id:view.requestId,version_id:view.version,flexible:$('planGroupPace').value==='flexible',start_local:$('planGroupStart').value,timezone:$('planGroupZone').value});if(!current(id))return;view={type:'overview',run:result.id};await load();}catch(error){if(current(id)){toast(error.message);$('communityStatus').textContent=error.message;submit.disabled=false;}}
   };return;
  }else if(view.type==='groups'){
   const groups=await request('group_list');if(!current(id))return;
   frame(`<header class="plans-heading"><h1>Your study groups</h1></header><div class="plan-catalog-grid">${groups.map(group=>`<article class="app-study-card"><h2>${esc(group.title)}</h2><p>${group.archived?'Archived':group.flexible?'Flexible pace':'Daily calendar'}</p>${button('Open group →','overview',`data-run="${esc(group.id)}" class="plan-text-button"`)}</article>`).join('')||'<p class="muted">Choose a personal plan and select Start with a group.</p>'}</div>`);
  }else if(view.type==='group-manage'){
   const result=await request('group_manage',params());if(!current(id))return;
   const link=result.token?new URL('/?planInvite='+result.token,win.location.origin).href:'';
   frame(`${button('← Group study','overview','class="plan-text-button"')}<h1>Manage group</h1>${link&&!result.archived?`<label class="label" for="planGroupInvite">Invitation link · expires ${esc(communityDate(result.expires_at))}</label><input id="planGroupInvite" readonly value="${esc(link)}" class="full-input">${button('Copy invitation','group-copy','class="plan-secondary"')}<p class="muted">Copy this link into a message to invite your group.</p>`:'<p class="muted">Invitations are closed.</p>'}<div class="plan-session-actions">${button('New invitation link','group_rotate','class="plan-secondary"')}${result.token?button('Revoke link','group_revoke','class="plan-secondary"'):''}</div><h2>Participants</h2>${result.members.map(member=>`<article class="community-post"><strong>${esc(member.name)}</strong><p class="muted">${esc(member.role)}</p>${member.id!==owner?button('Make leader','group_transfer',`data-user="${esc(member.id)}"`)+button('Remove','group-remove',`data-user="${esc(member.id)}"`):''}</article>`).join('')}<p class="muted">Transfer leadership before leaving. If the last leader deletes their account, the group is archived and other participants keep their reflections.</p>`);
  }else if(view.type==='upcoming'){
   frame('<p role="status">Loading upcoming studies…</p>');
   const result=await featuredStudies(request);if(!current(id))return;
   frame(`<header class="plans-heading"><div><h1>Upcoming studies</h1></div></header><div class="plan-catalog-grid">${result.upcoming.map(run=>`<article class="app-study-card"><p class="plan-kicker">STARTS ${esc(communityDate(run.starts_at,run.timezone))}</p><h2>${esc(run.content.title)}</h2><p>${esc(run.content.description)}</p><div class="plan-metadata"><span>${Number(run.session_count)} days</span><span>${esc(run.timezone)}</span></div>${button('View study →','overview',`data-run="${esc(run.id)}" class="plan-text-button"`)}</article>`).join('')||'<p class="muted">No upcoming studies are scheduled.</p>'}</div>`);
  }else if(view.type==='overview'){
   const result=await request('overview',params());if(!current(id))return;overview=result;
   const total=result.sessions.length,done=result.sessions.filter(s=>s.completed).length;
   frame(`<header class="plans-heading"><div><p class="plan-kicker">${result.invited_group?'INVITED GROUP':'SCHEDULED COMMUNITY STUDY'}</p><h1>${esc(result.content.title)}</h1><p>${esc(result.content.description)}</p></div></header><div class="plan-metadata"><span>By ${esc(result.content.author)}</span><span>${total} days</span><span>${esc(result.content.minutes||'One day at a time')}</span></div><p class="muted">${result.flexible?'Flexible pace · All sessions are available from the start.':`Daily release: ${esc(communityDate(result.run.starts_at,result.run.timezone))} · ${esc(result.run.timezone)}. Each day opens at the same local time, including daylight-saving changes.`}</p><aside class="community-visibility"><strong>Your thoughts, your choice.</strong><p>Private reflections belong only to you. Anything you explicitly share in the discussion is visible to everyone enrolled in this study. Late joiners can catch up on every released day.</p></aside>${result.invited_group&&result.moderator?button('Manage group','group-manage','class="plan-secondary"'):''}${result.joined?`<p>${done} of ${total} days complete</p><progress value="${done}" max="${total}" aria-label="Your community study progress"></progress>`:button('Join this study','join','class="plan-primary"')}${result.run.community_state==='archived'?'<p class="community-visibility">Archived · You can revisit released days. Discussion and progress changes are closed.</p>':''}<section class="community-day-list"><div class="plan-catalog-heading"><h2>The shared calendar</h2>${button('Refresh calendar','overview')}</div>${result.sessions.slice((view.dayPage||0)*30,((view.dayPage||0)+1)*30).map(s=>{const released=s.available??(Date.parse(s.release_at)<=Date.parse(result.now));return `<article><div><strong>Day ${s.number} · ${esc(s.title)}</strong><small>${s.completed?'✓ Complete · ':''}${result.flexible?'Available now':esc(communityDate(s.release_at,result.run.timezone))}</small></div>${button(released?'Open day →':'Not released','day',`data-day="${s.number}" class="plan-secondary" ${!result.joined||!released?'disabled':''}`)}</article>`;}).join('')}<div class="community-pagination">${button('Earlier days','calendar-page',`data-page="${Math.max(0,(view.dayPage||0)-1)}" ${!view.dayPage?'disabled':''}`)}<span>Days ${(view.dayPage||0)*30+1}–${Math.min(total,((view.dayPage||0)+1)*30)}</span>${button('Later days','calendar-page',`data-page="${(view.dayPage||0)+1}" ${((view.dayPage||0)+1)*30>=total?'disabled':''}`)}</div></section><div class="button-row">${result.joined&&result.run.owner_id!==owner?button('Leave study','leave','class="plan-text-button"'):''}${result.creator_study?button('Report study','report-study','class="plan-text-button"'):''}${result.moderator?button('Review reports','reports','class="plan-secondary"')+button('Archive study','archive','class="plan-text-button"'):''}</div><footer class="plan-source">${esc(result.content.credits)}${safeStudyUrl(result.content.sourceUrl)?` <a href="${esc(result.content.sourceUrl)}" target="_blank" rel="noopener noreferrer">Original source ↗</a>`:''}</footer>`);
  }else if(view.type==='day'){
   const result=await request('day',params());if(!current(id))return;data=result;
   const session=result.session;
   flow=session.flow?sessionFlow(session,{publicReflection:true}).map(step=>step.type==='public-reflection'?{...step,type:'discussion'}:step):[...sessionFlow(session),{id:'discussion',type:'discussion',label:'Reflect together'}];
   stage=Math.min(Math.max(0,Number(read('stage',0))||0),flow.length-1);renderStep();if(flow[stage].type==='passage')await openReading();
  }else if(view.type==='reports'){
   const result=await request('reports',{...params(),offset:view.offset||0});if(!current(id))return;reports=result;
   frame(`${button('← Study overview','overview')}<h1>Care for the conversation.</h1><p>Reports are visible to study leaders and admins.</p>${result.slice(0,20).map(r=>`<article class="community-post"><p>${esc(r.reason)}</p><blockquote>${esc(r.body||'Content removed')}</blockquote><small>${esc(communityDate(r.created_at))}</small>${button('Resolve report','resolve-report',`data-id="${r.id}"`)}</article>`).join('')||'<p>No open reports. You’re all caught up.</p>'}<div class="community-pagination">${button('Previous','reports-page',`data-offset="${Math.max(0,(view.offset||0)-20)}" ${(view.offset||0)===0?'disabled':''}`)}${button('Next','reports-page',`data-offset="${(view.offset||0)+20}" ${result.length<=20?'disabled':''}`)}</div>`);
  }
 }
 function renderStep(){
  const s=data.session,step=flow[stage],archived=data.archived;
  let content='';
  if(step.type==='devotional')content=`<article class="plan-devotional">${paragraph(step.content)}</article>`;
  if(step.type==='passage')content=`<section class="plan-reading-card"><div><p class="plan-kicker">READ WITH YOUR USUAL STUDY TOOLS</p><h2>${esc(step.passage.bookName||step.passage.book)} ${step.passage.chapter}</h2></div>${button('Open the passage →','read','class="plan-primary"')}</section>`;
  if(step.type==='reflection'){
   const local=read('private',null),text=local?.text??data.progress?.reflection??'';
   content=`${s.questions.length?`<section class="plan-questions"><h2>Consider</h2><ol>${s.questions.map(q=>`<li>${esc(q)}</li>`).join('')}</ol></section>`:''}${s.practice?`<section class="community-visibility"><h2>Put it into practice</h2>${paragraph(s.practice)}</section>`:''}<section class="plan-reflection"><h2>A space just for you.</h2><p>Private to your account. This is never copied into the discussion.</p><label class="sr-only" for="communityPrivate">Your private reflection</label><textarea id="communityPrivate" maxlength="20000" ${archived?'disabled':''}>${esc(text)}</textarea>${button('Save privately','save-private',`class="plan-primary" ${archived?'disabled':''}`)}${local?'<p class="muted">A draft is saved on this device. Save privately to sync it.</p>':''}</section>`;
  }
  if(step.type==='discussion'){
   const draft=read('public',{text:'',id:null});
   content=`${step.content?`<section class="plan-questions">${paragraph(step.content)}</section>`:''}<aside class="community-visibility"><strong>Shared with everyone enrolled.</strong><p>Only write what you want this study’s participants to read. Your private reflection stays private.</p></aside>${archived?'':`<form id="communityShareForm" class="community-compose"><label for="communityPublic">Share a response</label><textarea id="communityPublic" maxlength="20000" placeholder="What would you like to share with the study?">${esc(draft.text)}</textarea>${data.moderator?'<label class="community-check"><input type="checkbox" id="communityGuidance"> Post as leader guidance</label>':''}<button type="submit" class="plan-primary">Share with this study</button><small id="communityDraftStatus">Unsent writing stays on this device.</small></form>`}<section aria-labelledby="communityDiscussionHeading"><h2 id="communityDiscussionHeading">Reflect together</h2><div id="communityDiscussion" role="status">Opening the conversation…</div></section>`;
  }
  frame(`${button('← Shared calendar','overview','class="plan-text-button"')}<nav class="plan-flow-steps" aria-label="Study day steps">${flow.map((x,i)=>`<span ${i===stage?'aria-current="step"':''}>${i+1}. ${esc(x.label)}</span>`).join('')}</nav><header class="plan-session-heading"><p class="plan-kicker">DAY ${view.day} · ${esc(step.label.toUpperCase())}</p><h1>${esc(s.title)}</h1></header>${content}<p class="plan-source">${esc(s.credits||overview?.content?.credits||'')}</p><div class="plan-session-actions">${stage?button('← Back','back-step','class="plan-secondary"'):''}${step.type!=='passage'?button(stage===flow.length-1?(archived?'Back to calendar':'Finish day ✓'):'Continue →','next-step','class="plan-primary"'):''}${data.progress?.completed&&!archived?button('Mark incomplete','incomplete','class="plan-text-button"'):''}</div>`);
  if($('communityPrivate'))$('communityPrivate').oninput=e=>write('private',{text:e.target.value,baseRevision:read('private',null)?.baseRevision??data.progress?.revision??0});
  if($('communityPublic'))$('communityPublic').oninput=e=>{
   const draft=read('public',{id:null});write('public',{...draft,text:e.target.value});if($('communityDraftStatus'))$('communityDraftStatus').textContent='Draft saved on this device.';
  };
  if($('communityShareForm'))$('communityShareForm').onsubmit=async event=>{
   event.preventDefault();const el=event.currentTarget.querySelector('button'),text=$('communityPublic').value.trim();if(!text)return;
   const draft=read('public',{}),nonce=draft.text===text&&draft.id?draft.id:win.crypto.randomUUID();write('public',{text,id:nonce});el.disabled=true;
   const id=epoch;
   try{await request('post',{...params(),id:nonce,body:text,guidance:!!$('communityGuidance')?.checked});if(!current(id))return;
    if($('communityPublic')?.value.trim()===text){$('communityPublic').value='';forget('public');}
    $('communityDraftStatus').textContent='Shared with this study.';await discussion();
   }catch(error){if(current(id))toast(error.message);}finally{if(el.isConnected)el.disabled=false;}
  };
  if(step.type==='reflection'&&read('private',null)?.baseRevision!==undefined&&read('private',null).baseRevision!==(data.progress?.revision||0))privateConflict();
  if(step.type==='discussion')void discussion().catch(e=>{if($('communityDiscussion'))$('communityDiscussion').textContent=e.message;});
 }
 function privateConflict(){
  let panel=$('communityPrivateConflict');if(!panel){panel=doc.createElement('section');panel.id='communityPrivateConflict';panel.className='plan-conflict-box';$('communityPrivate')?.parentElement.append(panel);}
  panel.innerHTML=`<h3>A newer private reflection is saved.</h3><p>Your draft is still on this device. Review the account copy before choosing.</p><details><summary>View the account copy</summary><div>${paragraph(data.progress?.reflection||'No reflection saved.')}</div></details><div class="button-row">${button('Keep this device’s draft','private-device')}${button('Use the account copy','private-account')}</div>`;bind(panel);
 }
 async function savePrivate(completed=data.progress?.completed||false){
  if(data.archived)return true;
  const local=read('private',null),text=$('communityPrivate')?.value??local?.text??data.progress?.reflection??'';
  if(text===data.progress?.reflection&&completed===data.progress?.completed){forget('private');return true;}
  const revision=local?.baseRevision??data.progress?.revision??0,id=epoch;
  try{
   const result=await request('private_save',{...params(),reflection:text,completed,revision});if(!current(id))return false;
   data.progress=result;
   if(($('communityPrivate')?.value??read('private',null)?.text)===text)forget('private');
   else{const latest=read('private',null);if(latest)write('private',{...latest,baseRevision:result.revision});}
   return true;
  }catch(error){
   if(error.code==='PT409'&&current(id)){
    const remote=await request('day',params());if(current(id)){data.progress=remote.progress;privateConflict();}
   }throw error;
  }
 }
 function postMarkup(post,reply=false,parent=null){
  const removed=!!post.deleted_at,reference=reply?`data-response="${parent}" data-reply="${post.id}"`:`data-response="${post.id}"`;
  return `<article class="community-post ${reply?'community-reply':''}" data-post="${post.id}"><header><strong>${removed?'Removed contribution':esc(post.author)}</strong><small>${post.pinned?'Pinned · ':''}${post.guidance?'Leader guidance · ':''}${esc(communityDate(post.created_at))}${post.edited_at?' · Edited':''}</small></header><div class="community-post-body">${paragraph(post.body)}</div><div class="community-post-actions">${!data.archived&&!removed?`${post.own?button('Edit',reply?'edit-reply':'edit-post',reference):''}${post.own||data.moderator?button(post.own?'Delete':'Remove',reply?'delete-reply':'delete-post',reference):''}${!post.own?button('Report','report',reference):''}${!reply&&data.moderator?button(post.pinned?'Unpin':'Pin guidance','pin',reference):''}${data.moderator&&!post.own?button('Remove participant','remove-member',`data-user="${post.user_id}"`):''}`:''}${!reply?button(`Replies (${post.reply_count||0})`,'replies',reference):''}</div>${reply?'':`<div class="community-thread" id="thread-${post.id}"></div>`}</article>`;
 }
 async function discussion(offset=0){
  const id=epoch,container=$('communityDiscussion');if(!container)return;
  const rows=await request('discussion',{...params(),offset});if(!current(id)||!container.isConnected)return;posts=rows.slice(0,20);
  container.innerHTML=posts.map(p=>postMarkup(p)).join('')||'<p class="community-empty">There’s room for your voice. Be the first to share a response.</p>';
  container.innerHTML+=`<div class="community-pagination">${button('Previous','discussion-page',`data-offset="${Math.max(0,offset-20)}" ${offset===0?'disabled':''}`)}<span>Page ${offset/20+1}</span>${button('Next','discussion-page',`data-offset="${offset+20}" ${rows.length<=20?'disabled':''}`)}</div>`;bind(container);
 }
 function bind(container){container.querySelectorAll('[data-community-action]').forEach(el=>el.onclick=()=>act(el).catch(e=>{if(active)toast(e.message);if(el.isConnected)el.disabled=false;}));}
 async function replies(postId,offset=0){
  const id=epoch,rows=await request('replies',{...params(),response_id:postId,offset});if(!current(id))return;
  const container=$('thread-'+postId);if(!container)return;container._replies=rows.slice(0,20);
  container.innerHTML=rows.slice(0,20).map(r=>postMarkup(r,true,postId)).join('')+`<div class="community-pagination">${button('Previous replies','reply-page',`data-response="${postId}" data-offset="${Math.max(0,offset-20)}" ${offset===0?'disabled':''}`)}${button('More replies','reply-page',`data-response="${postId}" data-offset="${offset+20}" ${rows.length<=20?'disabled':''}`)}</div>`;
  if(!data.archived&&!posts.find(p=>p.id===postId)?.deleted_at){
   const draft=read('reply-'+postId,{text:''});container.innerHTML+=`<form class="community-reply-form"><label for="reply-${postId}">Reply to this response</label><textarea id="reply-${postId}" maxlength="10000">${esc(draft.text)}</textarea><button type="submit" class="plan-secondary">Share reply</button></form>`;
   const form=container.querySelector('form'),textarea=form.querySelector('textarea');textarea.oninput=()=>write('reply-'+postId,{text:textarea.value});
   form.onsubmit=async e=>{e.preventDefault();const text=textarea.value.trim();if(!text)return;const el=form.querySelector('button');el.disabled=true;
    const draft=read('reply-'+postId,{}),nonce=draft.id&&draft.text===text?draft.id:win.crypto.randomUUID();write('reply-'+postId,{text,id:nonce});
    try{await request('reply',{...params(),id:nonce,response_id:postId,body:text});if(!current(id))return;if(textarea.value.trim()===text)forget('reply-'+postId);await replies(postId,offset);}
    catch(error){if(current(id))toast(error.message);}finally{if(el.isConnected)el.disabled=false;}
   };
  }bind(container);
 }
 async function openReading(){
  if(reading)return;
  const step=flow[stage],id=epoch,el=root.querySelector('[data-community-action="read"]');if(el)el.disabled=true;
  try{const result=await openPassage(step.passage);if(!current(id))return;
   if(result===false){if(el?.isConnected)el.disabled=false;return;}
   reading={run:view.run,day:view.day,passage:step.passage,title:data.session.title};onRead();onReadingChange();
  }catch(error){if(current(id)){toast(error.message);if(el?.isConnected)el.disabled=false;}}
 }
 async function act(el){
  const action=el.dataset.communityAction;el.disabled=true;
  if(action==='group-copy'){try{await win.navigator.clipboard.writeText($('planGroupInvite').value);toast('Invitation copied.');}catch{$('planGroupInvite').select();toast('Select and copy the invitation link.');}el.disabled=false;return;}
  if(action==='invite-signin'){account.signIn();return;}
  if(action==='invite-join'){const result=await request('group_join',{token:view.token});storage.removeItem('exegetical-plan-invitation');view={type:'overview',run:result.id};await load();return;}
  if(action==='group-manage'){view={type:'group-manage',run:view.run};await load();return;}
  if(action==='group_rotate'||action==='group_revoke'||action==='group_transfer'||action==='group-remove'){
   if(action==='group_transfer'&&!win.confirm('Transfer leadership to this participant? You will remain a participant and can leave afterward.')){el.disabled=false;return;}
   if(action==='group-remove'&&!win.confirm('Remove this participant? Their contributions will be hidden and the invitation will not let them rejoin.')){el.disabled=false;return;}
   await request(action==='group-remove'?'remove_member':action,{...params(),user_id:el.dataset.user});
   view={type:action==='group_transfer'?'overview':'group-manage',run:view.run};await load();return;
  }
  if(action==='personal'){if(view.type==='invitation')storage.removeItem('exegetical-plan-invitation');stop();onBack();return;}
  if(action==='catalog-filter'){view={type:'catalog',offset:0,filter:el.dataset.filter};await load();return;}
  if(action==='calendar-page'){view.dayPage=Number(el.dataset.page)||0;await load();return;}
  if(action==='catalog'||action==='catalog-page'){reading=null;onReadingChange();view={type:'catalog',offset:Number(el.dataset.offset)||0,filter:action==='catalog-page'?view.filter:'all'};data=null;await load();return;}
  if(action==='upcoming'){view={type:'upcoming'};await load();return;}
  if(action==='overview'){reading=null;onReadingChange();view={type:'overview',run:el.dataset.run||view.run};await load();return;}
  if(action==='join'){await request('join',params());await load();return;}
  if(action==='day'){view={type:'day',run:view.run,day:Number(el.dataset.day)};await load();return;}
  if(action==='leave'){
   if(!win.confirm('Leave this study? Your progress, private reflections, shared responses and replies in this study will be deleted. Replies to your responses are also removed. You can join again and start fresh.')){el.disabled=false;return;}
   await request('leave',params());for(let i=storage.length-1;i>=0;i--){const k=storage.key(i);if(k?.startsWith(`exegetical-user-${owner}-community-${view.run}-`))storage.removeItem(k);}await load();return;
  }
  if(action==='report-study'){const reason=win.prompt('What should an admin review?');if(reason?.trim().length>=5){await request('creator_report',{study_id:overview.creator_study,version_id:overview.creator_version,reason});toast('Study reported.');}return;}
  if(action==='archive'){if(win.confirm('Archive this study? Participants can revisit released days, but enrollment, progress changes and discussion will close.'))await request('archive',params());await load();return;}
  if(action==='reports'||action==='reports-page'){view={type:'reports',run:view.run,offset:Number(el.dataset.offset)||0};await load();return;}
  if(action==='resolve-report'){await request('resolve_report',{...params(),id:el.dataset.id});await load();return;}
  if(action==='read'){await openReading();return;}
  if(action==='private-device'){const local=read('private',{});write('private',{...local,baseRevision:data.progress?.revision||0});await savePrivate();renderStep();return;}
  if(action==='private-account'){forget('private');renderStep();return;}
  if(action==='save-private'){await savePrivate();toast('Reflection saved privately.');el.disabled=false;return;}
  if(action==='incomplete'){await savePrivate(false);toast('Day marked incomplete.');el.disabled=false;return;}
  if(action==='back-step'){stage--;write('stage',stage);renderStep();if(flow[stage].type==='passage')await openReading();return;}
  if(action==='next-step'){
   if(flow[stage].type==='reflection'&&!await savePrivate())return;
   if(stage===flow.length-1){if(!data.archived&&!await savePrivate(true))return;forget('stage');view={type:'overview',run:view.run};await load();return;}
   stage++;write('stage',stage);renderStep();if(flow[stage].type==='passage')await openReading();return;
  }
  if(action==='discussion-page'){await discussion(Number(el.dataset.offset)||0);return;}
  if(action==='replies'||action==='reply-page'){await replies(el.dataset.response,Number(el.dataset.offset)||0);el.disabled=false;return;}
  const post=posts.find(p=>p.id===el.dataset.response),reply=el.dataset.reply?$('thread-'+el.dataset.response)?._replies?.find(r=>r.id===el.dataset.reply):null,row=reply||post;
  if(action==='pin'){await request('pin',{...params(),response_id:post.id,pinned:!post.pinned});await discussion();return;}
  if(action==='remove-member'){if(win.confirm('Remove this participant from the study? Their discussion will be hidden and they cannot rejoin.'))await request('remove_member',{...params(),user_id:el.dataset.user});await discussion();return;}
  if(action==='report'){
   const reason=win.prompt('What should the study leader review? Your report is private to moderators.');if(reason)await request('report',{...params(),response_id:post.id,reply_id:reply?.id,body:reason});el.disabled=false;if(reason)toast('Report sent to the study leaders.');return;
  }
  if(action==='edit-post'||action==='edit-reply'){
   const container=el.closest('[data-post]'),draft=read('edit-'+row.id,null),area=doc.createElement('form');
   area.className='community-reply-form';area.innerHTML=`<label for="edit-${row.id}">Edit your shared contribution</label><textarea id="edit-${row.id}" maxlength="${reply?10000:20000}">${esc(draft?.text??row.body)}</textarea><button type="submit" class="plan-secondary">Save shared changes</button><button type="button" data-cancel-edit>Cancel</button><p role="status"></p>`;
   container.append(area);const textarea=area.querySelector('textarea');textarea.focus();
   textarea.oninput=()=>write('edit-'+row.id,{text:textarea.value,baseRevision:draft?.baseRevision??row.revision});
   area.querySelector('[data-cancel-edit]').onclick=()=>{area.remove();el.disabled=false;};
   area.onsubmit=async event=>{event.preventDefault();const submit=area.querySelector('[type=submit]');submit.disabled=true;const id=epoch,text=textarea.value;
    const pending=read('edit-'+row.id,null);write('edit-'+row.id,{text,baseRevision:pending?.baseRevision??row.revision});
    try{await request(action.replace('-','_'),{...params(),response_id:post.id,reply_id:reply?.id,body:text,revision:pending?.baseRevision??row.revision});if(!current(id))return;forget('edit-'+row.id);if(reply)await replies(post.id);else await discussion();}
    catch(error){if(current(id))area.querySelector('[role=status]').textContent=error.message;}finally{if(submit.isConnected)submit.disabled=false;}
   };return;
  }else if(action==='delete-post'||action==='delete-reply'){
   if(!win.confirm(reply?'Delete this reply? Its text will be removed.':'Delete this response? Its text will be removed; existing replies remain under a removal notice, and the thread closes to new replies.')){el.disabled=false;return;}
   await request(action.replace('-','_'),{...params(),response_id:post.id,reply_id:reply?.id,revision:row.revision});
  }
  if(reply)await replies(post.id);else await discussion();
 }
 async function mountHome(surface){
  const user=account.getUser?.()?.id;
  const valid=()=>surface.isConnected&&account.getUser?.()?.id===user&&canUse();
  if(!user){surface.innerHTML='<p class="muted">Sign in to join the app-wide study.</p>';return;}
  if(!surface.children.length)surface.innerHTML='<p class="muted" role="status">Loading the shared study…</p>';
  try{
   const result=await featuredStudies(request);if(!valid())return;
   const run=result.current;
   surface.innerHTML=`${run?`<button type="button" class="app-study-card app-study-current" data-shared-run="${esc(run.id)}"><span class="app-study-summary"><span class="plan-kicker">READING TOGETHER</span><span class="app-study-title">${esc(run.content.title)}</span><span class="plan-metadata">${Number(run.session_count)} days · ${Number(run.participants)} ${Number(run.participants)===1?'participant':'participants'}</span></span><span class="app-study-arrow" aria-hidden="true">→</span></button>`:'<p class="muted">A new shared study is on its way.</p>'}${result.upcoming.length?'<button type="button" class="plan-text-button app-study-upcoming" data-shared-upcoming>Upcoming studies →</button>':''}${result.joined.length?`<details class="app-study-history"><summary>Your other shared studies</summary>${result.joined.map(run=>`<button type="button" data-shared-run="${esc(run.id)}">${esc(run.content.title)} <span class="muted">${esc(communityState(run))} →</span></button>`).join('')}</details>`:''}`;
   const upcomingButton=surface.querySelector('[data-shared-upcoming]');
   if(upcomingButton)upcomingButton.onclick=()=>{view={type:'upcoming'};onShow();};
   surface.querySelectorAll('[data-shared-run]').forEach(el=>el.onclick=()=>{view={type:'overview',run:el.dataset.sharedRun};onShow();});
   win.clearTimeout(homeTimer);homeTimer=win.setTimeout(()=>{if(valid()&&!surface.closest('[hidden]'))void mountHome(surface);},60000);
  }catch(error){if(valid()){surface.innerHTML=`<p role="status">${esc(error.message)}</p><button type="button" class="plan-secondary">Retry study</button>`;surface.querySelector('button').onclick=()=>mountHome(surface);}}
 }
 function stop(){win.clearTimeout(homeTimer);epoch++;active=false;reading=null;onReadingChange();}
 function clear(){stop();owner=account.getUser?.()?.id;view={type:'catalog',offset:0};data=null;overview=null;if(root)root.replaceChildren();}
 doc.addEventListener('study-before-signout',event=>{
  if(!owner)return;let unsent=false;
  try{for(let i=0;i<storage.length;i++){const k=storage.key(i);if(k?.startsWith(`exegetical-user-${owner}-community-`)&&k!==`exegetical-user-${owner}-community-editor`){const value=JSON.parse(storage.getItem(k));if(value?.text?.trim()){unsent=true;break;}}}}catch{}
  if(unsent&&!win.confirm('You have unsent community-study drafts on this device. Signing out removes this account’s device copies. Cancel to save or share them first.'))event.preventDefault();
 });
 doc.addEventListener('study-auth-changed',clear);doc.addEventListener('beta-access-changed',clear);
 doc.addEventListener('study-before-navigate',event=>{if(!reading||!canUse()||withinPassage(reading.passage,event.detail))return;event.preventDefault();if(event.detail.source==='preferences')return;resume();});
 async function resume(){reading=null;onReadingChange();const id=epoch;
  if(stage===flow.length-1){if(!data.archived&&!await savePrivate(true))return;if(!current(id))return;forget('stage');view={type:'overview',run:view.run};}
  else{stage++;write('stage',stage);}
  onShow();
 }
 return {startOfficial(plan){view={type:'create-group',official:true,version:plan.versionId,title:plan.title,requestId:win.crypto.randomUUID()};onShow();},startGroup(plan){view={type:'create-group',version:plan.versionId,title:plan.title,requestId:win.crypto.randomUUID()};onShow();},groups(){view={type:'groups'};onShow();},invitation(token){view={type:'invitation',token};onShow({invitation:true});},mountHome,mount(surface){root=surface;active=true;owner=account.getUser?.()?.id;void load().catch(error=>{if(active){frame(`<h1>Community studies</h1><p role="alert">${esc(error.message)}</p>${button('Try again','catalog')}`);}});},stop,reading:()=>reading,resume,pause(){reading=null;onReadingChange();}};
}
