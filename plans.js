import {createStudyCreator} from './study-creator.js';
import {createCommunityPlans} from './community-plans.js';
import {planCatalog,findPlan,planProgress,progressKey} from './plan-catalog.js';
import {createPlanStore} from './plan-store.js';
import {sessionFlow,withinPassage} from './plan-flow.js';

export function setupPlans({account,esc,toast,openPassage,getTranslation,doc=document,win=window,storage=localStorage,canPreview=()=>true,getCurrentPassage=()=>null,publicReflectionRenderer=null}){
 const $=id=>doc.getElementById(id),page=$('plansPage'),workspace=doc.querySelector('.workspace');
 let view={type:'catalog'},filter='all',kind='all',reading=null,opening=false,flowRequest=0,restoring=0,stepCleanup=null,transitioning=false;
 const store=createPlanStore({account,storage,canUse:canPreview,onChange:refresh,online:()=>win.navigator.onLine!==false});
 const icon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14v17H5zM8 8h8M8 12h6M8 16h4"/></svg>';
 const community=createCommunityPlans({account,esc,toast,openPassage,doc,win,storage,canUse:canPreview,onRead:showReader,onReadingChange:updateReaderBar,onShow:(extra={})=>open({type:'community',...extra}),onBack:()=>{view={type:'catalog'};render(true);}});
 const creator=createStudyCreator({account,esc,toast,doc,win,storage,canUse:canPreview,onExit:()=>open({type:'catalog'}),onGroup:plan=>community.startGroup(plan),onOfficial:plan=>community.startOfficial(plan)});
 const button=(label,action,extra='')=>`<button type="button" data-plan-action="${action}" ${extra}>${label}</button>`;
 function progress(plan){return planProgress(plan,store.state.entries);}
 function active(plan){return Boolean(store.state.runs[plan.versionId]&&store.state.runs[plan.versionId].active!==false&&!progress(plan).finished);}
 function progressBar(plan){const p=progress(plan);return `<div class="plan-progress-label"><span>${p.completed} of ${p.total} sessions</span><span>${p.percent}%</span></div><progress max="${p.total}" value="${p.completed}" aria-label="${esc(plan.title)} progress">${p.percent}%</progress>`;}
 function statusMarkup(){return '<div id="planSyncNotice" class="plan-sync-notice" role="status"></div>';}
 function sourceMarkup(plan,item=null){const url=item?.sourceUrl||plan.sourceUrl;return `<p class="plan-source">${item?.sourceLabel?esc(item.sourceLabel)+' · ':''}${esc(plan.credits)}${url&&/^https:\/\/ccel\.org\//.test(url)?` <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Read the original source ↗</a>`:''}</p>`;}
 function metadata(plan){return `<span>${plan.sessions.length} sessions</span><span>${esc(plan.minutes)} each</span><span>At your pace</span>`;}
 function card(plan){
  const saved=Boolean(store.state.runs[plan.versionId]),started=saved&&store.state.runs[plan.versionId].active!==false,p=progress(plan);
  return `<article class="plan-card" data-tone="${plan.tone}"><div class="plan-card-cover" aria-hidden="true"><span>${plan.kind==='Classic devotional'?esc(plan.author):'THE BOOK OF'}</span><strong>${esc(plan.bookName)}</strong><i></i><small>${plan.sessions.length} days · ${plan.kind==='Classic devotional'?'Classic devotional':'Scripture reading'}</small></div><div class="plan-card-copy"><p class="plan-kicker">${esc(plan.kind)}</p><h3>${esc(plan.title)}</h3><p>${esc(plan.description)}</p><div class="plan-metadata">${metadata(plan)}</div>${saved?progressBar(plan):''}${button(p.finished?'Revisit plan':started?'Continue reading →':saved?'Start again →':'Explore plan →',started&&!p.finished?'session':'explore',`data-version="${plan.versionId}" data-session="${p.next}" class="plan-card-open"`)}</div></article>`;
 }
 function catalog(){
  const inProgress=planCatalog.filter(active);
  const recent=inProgress.sort((a,b)=>{
   const latest=plan=>Math.max(Date.parse(store.state.runs[plan.versionId].startedAt)||0,...Object.values(store.state.entries).filter(e=>e.versionId===plan.versionId).map(e=>Date.parse(e.updatedAt)||0));
   return latest(b)-latest(a);
  })[0];
  const list=planCatalog.filter(plan=>(kind==='all'||(kind==='devotional')===(plan.kind==='Classic devotional'))&&(filter==='all'&&!plan.retired&&!active(plan)||filter==='started'&&active(plan)||filter==='finished'&&store.state.runs[plan.versionId]&&progress(plan).finished));
  page.innerHTML=`<div class="plans-shell plans-home"><header class="plans-heading"><div><h1>Studies & plans</h1><p>Read together. Grow at your pace.</p></div>${button('← Back to Bible','reader','class="plan-text-button"')}</header><section class="app-study-section" aria-labelledby="appStudyTitle"><div class="plan-section-heading"><h2 id="appStudyTitle">Our shared study</h2><span class="muted">For everyone</span></div><div id="appStudyHome"></div></section>
   ${store.guestAvailable()?`<aside class="plan-device-import"><div><strong>Bring your device progress with you</strong><p>Add plans started while signed out. Plans already in your account stay as they are.</p></div>${button('Add device progress','import','class="plan-secondary"')}</aside>`:''}
   ${recent?`<section class="plan-continue" data-tone="${recent.tone}" aria-label="Continue your study"><div class="plan-continue-icon">${icon}</div><div><p class="plan-kicker">CONTINUE YOUR STUDY</p><h2>${esc(recent.title)}</h2><p>Next: ${esc(recent.sessions[progress(recent).next-1].title)}</p>${progressBar(recent)}</div>${button('Continue →','session',`data-version="${recent.versionId}" data-session="${progress(recent).next}" class="plan-primary"`)}</section>`:''}
   <section aria-labelledby="planCatalogTitle"><div class="plan-catalog-heading"><div><h2 id="planCatalogTitle">Personal plans</h2>${store.owner?`<div class="creator-actions">${button('Your groups','groups')}${button('My studies','creator')}</div>`:''}</div><div class="plan-filters" role="group" aria-label="Filter plans">${[['all','Available'],['started','In progress'],['finished','Completed']].map(([value,label])=>button(label,'filter',`data-filter="${value}" aria-pressed="${filter===value}"`)).join('')}</div></div><div class="plan-kind-filters" role="group" aria-label="Plan type">${[['all','All plans'],['reading','Scripture reading'],['devotional','Devotionals']].map(([value,label])=>button(label,'kind',`data-kind="${value}" aria-pressed="${kind===value}"`)).join('')}</div><div class="plan-catalog-grid">${list.map(card).join('')||`<div class="plan-empty"><h3>${kind!=='all'?'No matching plans here':filter==='finished'?'Your finished plans will be here':filter==='started'?'A fresh beginning':'You’re studying them all'}</h3><p>${filter==='finished'?'Finish a plan to revisit its sessions and your reflections here.':filter==='started'?'Choose a plan from Available studies to start your first session.':'Your active plans are in In progress. Finish or quit one to make it available here again.'}</p>${button(filter==='all'?'View in-progress plans':'Browse available studies','filter',`data-filter="${filter==='all'?'started':'all'}" class="plan-secondary"`)}</div>`}</div></section>
   ${statusMarkup()}</div>`;
  void community.mountHome($('appStudyHome'));
 }
 function overview(plan){
  const start=Math.max(0,Math.min(view.dayPage??0,Math.ceil(plan.sessions.length/30)-1))*30,visible=plan.sessions.slice(start,start+30);
  const p=progress(plan),saved=Boolean(store.state.runs[plan.versionId]),started=saved&&store.state.runs[plan.versionId].active!==false;
  page.innerHTML=`<div class="plans-shell plan-detail"><div class="plan-breadcrumb">${button('← Plans','catalog','class="plan-text-button"')}</div><header class="plan-overview-heading" data-tone="${plan.tone}"><div><p class="plan-kicker">${esc(plan.kind)}</p><h1>${esc(plan.title)}</h1><p>${esc(plan.description)}</p><div class="plan-metadata">${metadata(plan)}</div><p class="plan-author">By ${esc(plan.author)} · Version ${plan.version}</p></div><div class="plan-overview-start">${saved?progressBar(plan):'<p>A little time in Scripture, one session at a time.</p>'}${button(p.finished?'Revisit first session':started?'Continue reading →':saved?'Start this plan again →':'Start on my own →','session',`data-version="${plan.versionId}" data-session="${p.next}" class="plan-primary" ${store.state.loading?'disabled':''}`)}${store.owner?button('Start with a group','start-group',`data-version="${plan.versionId}" class="plan-secondary"`):''}<small>${store.owner?'Your progress and reflections sync to your account.':'Your progress saves in this browser. Sign in anytime to bring it to your account.'}</small>${active(plan)?button('Quit plan','quit',`data-version="${plan.versionId}" class="plan-text-button" ${store.state.loading?'disabled':''}`):''}</div></header>${statusMarkup()}${plan.sessions[0].devotional?`<details class="plan-sample"><summary>Preview the first devotional</summary><h2>${esc(plan.sessions[0].title)}</h2><p class="plan-devotional-byline">By ${esc(plan.author)}</p><div class="plan-devotional">${esc(plan.sessions[0].devotional).split(/\n+/).map(text=>`<p>${text}</p>`).join('')}</div>${sourceMarkup(plan,plan.sessions[0])}</details>`:''}
   <section class="plan-session-list" aria-labelledby="planSessionsTitle"><div class="plan-catalog-heading"><h2 id="planSessionsTitle">${plan.kind==='Classic devotional'?'Your daily readings':'Your path through '+esc(plan.bookName)}</h2><span>${plan.sessions.length} sessions</span></div><ol start="${start+1}">${visible.map(session=>{const row=store.entry(plan.versionId,session.number);return `<li>${button(`<span class="plan-session-number ${row.completed?'is-complete':''}" aria-hidden="true">${row.completed?'✓':session.number}</span><span><strong>${esc(session.title)}</strong><small>${row.completed?'Completed':row.reflection?'Reflection saved':'Ready when you are'}</small></span><span aria-hidden="true">→</span>`,'session',`data-version="${plan.versionId}" data-session="${session.number}" data-fresh="true" aria-label="Session ${session.number}: ${esc(session.title)}${row.completed?', completed':''}"`)}</li>`;}).join('')}</ol>${plan.sessions.length>30?`<nav class="plan-days-pagination" aria-label="Browse study days">${button('← Earlier days','days',`data-page="${start/30-1}" ${start===0?'disabled':''}`)}<span>Days ${start+1}–${Math.min(start+30,plan.sessions.length)} of ${plan.sessions.length}</span>${button('Later days →','days',`data-page="${start/30+1}" ${start+30>=plan.sessions.length?'disabled':''}`)}</nav>`:''}</section>${sourceMarkup(plan)}</div>`;
 }
 function steps(plan,number){return sessionFlow(plan.sessions[number-1],{publicReflection:typeof publicReflectionRenderer==='function'});}
 function trail(flow,index){return `<ol class="plan-flow-steps" aria-label="Day steps">${flow.map((step,i)=>`<li ${i===index?'aria-current="step"':''} class="${i<index?'is-done':''}"><span aria-hidden="true">${i<index?'✓':i+1}</span>${esc(step.label)}${step.optional?' <small>Optional</small>':''}</li>`).join('')}</ol>`;}
 function nextLabel(flow,index){return index+1<flow.length?'Continue to '+flow[index+1].label.toLowerCase()+' →':'Finish day ✓';}
 function session(plan,number){
  const item=plan.sessions[number-1],row=store.entry(plan.versionId,number),flow=steps(plan,number),index=view.step??0,step=flow[index];
  if(!step)throw Error('This study step is unavailable.');
  const heading=step.type==='reflection'?'Reflect on '+item.title:step.type==='devotional'?item.title:step.type==='public-reflection'?'Reflect together':item.title;
  let content='';
  if(step.type==='passage')content=`<section class="plan-reading-card"><div class="plan-reading-icon">${icon}</div><div><p class="plan-kicker">TODAY’S READING</p><h2>${esc(step.passage.bookName||step.passage.book)} ${step.passage.chapter}</h2><p>${opening?'Opening your passage…':'Read in the Bible reader with your usual study tools.'}</p></div>${button(opening?'Opening…':'Read in '+esc(getTranslation())+' →','passage',`class="plan-primary" ${opening?'disabled':''}`)}</section>`;
  if(step.type==='devotional')content=`<section class="plan-devotional">${esc(step.content).split(/\n+/).map(text=>`<p>${text}</p>`).join('')}</section>`;
  if(step.type==='reflection')content=`${item.questions.length?`<section class="plan-questions"><h2>Reflect</h2><ol>${item.questions.map(q=>`<li>${esc(q)}</li>`).join('')}</ol></section>`:''}<section class="plan-reflection" aria-labelledby="planReflectionTitle"><div class="plan-reflection-heading"><div><h2 id="planReflectionTitle">Space to reflect</h2><p>Optional · Private to ${store.owner?'your account':'this browser'}.</p></div><span class="plan-private-label">${icon} Private</span></div><label class="sr-only" for="planReflection">Your private reflection on ${esc(item.title)}</label><textarea id="planReflection" maxlength="20000" placeholder="Write a thought you want to come back to…" ${store.state.loading?'disabled':''}>${esc(row.reflection)}</textarea><div class="plan-reflection-footer"><small>Saved as you write. Only you can see this.</small><span id="planReflectionCount">${row.reflection.length.toLocaleString()} / 20,000</span></div></section><div id="planConflict"></div>`;
  if(step.type==='public-reflection')content='<section id="planPublicReflection" aria-label="Public reflection"></section>';
  page.innerHTML=`<div class="plans-shell plan-session-page" data-flow-step="${esc(step.id)}"><div class="plan-breadcrumb">${button('← '+esc(plan.title),'explore',`data-version="${plan.versionId}" class="plan-text-button"`)}<span>Day ${number} of ${plan.sessions.length}</span></div>${trail(flow,index)}<header class="plan-session-heading"><p class="plan-kicker">${esc(step.label.toUpperCase())}</p><h1>${esc(heading)}</h1><p>${esc(plan.title)} · ${esc(item.title)}</p></header><div class="plan-session-progress">${progressBar(plan)}</div>${content}${step.type==='devotional'?`<p class="plan-devotional-byline">By ${esc(plan.author)} · ${esc(item.sourceLabel||'Original devotional')}</p>${item.referenceNote?`<p class="plan-reference-note">${esc(item.referenceNote)}</p>`:''}`:''}${statusMarkup()}
   <div class="plan-session-actions">${index>0?button('← Back','flow-back','class="plan-secondary"'):''}${step.type!=='passage'&&step.type!=='public-reflection'?button(nextLabel(flow,index),'flow-next',`class="plan-primary" id="planComplete" ${store.state.loading?'disabled':''}`):''}${step.type==='public-reflection'&&step.optional?button('Skip public reflection','flow-next','class="plan-secondary"'):''}${step.type==='reflection'?button('Mark incomplete','incomplete','class="plan-text-button" id="planIncomplete" hidden'):''}${active(plan)?button('Quit plan','quit',`data-version="${plan.versionId}" class="plan-text-button" ${store.state.loading?'disabled':''}`):''}</div><nav class="plan-session-pagination" aria-label="Plan sessions">${button('All days','explore',`data-version="${plan.versionId}"`)}</nav>${sourceMarkup(plan,item)}</div>`;
  if($('planReflection'))$('planReflection').oninput=event=>{store.update(plan.versionId,number,{reflection:event.target.value});$('planReflectionCount').textContent=event.target.value.length.toLocaleString()+' / 20,000';};
  if(step.type==='public-reflection'){
   // Public adapters receive no private reflection. Sharing must be a separate user action.
   const identity={versionId:plan.versionId,session:number,step:index};
   const surface=$('planPublicReflection');
   stepCleanup=publicReflectionRenderer(surface,{plan,session:item,step,onContinue:()=>{if(!page.hidden&&surface.isConnected&&view.type==='session'&&view.versionId===identity.versionId&&view.session===number&&view.step===index)return advanceStep().catch(error=>toast(error.message));}});
  }
  updateSession(plan,number);
 }
 function dayFinished(plan,number){
  page.innerHTML=`<div class="plans-shell plan-finished"><span class="plan-finish-mark" aria-hidden="true">✓</span><p class="plan-kicker">ONE DAY AT A TIME</p><h1>Day ${number} complete.</h1><p>${esc(plan.sessions[number-1].title)} · ${esc(plan.title)}</p>${progressBar(plan)}<div class="plan-session-actions">${number<plan.sessions.length?button('Start day '+(number+1)+' →','session',`data-version="${plan.versionId}" data-session="${number+1}" class="plan-primary"`):''}${button('Back to plans','catalog','class="plan-secondary"')}</div>${statusMarkup()}</div>`;
 }
 function pauseFlow(){
  flowRequest++;opening=false;
  const context=reading||(view.type==='session'?view:null);reading=null;
  if(context&&store.state.runs[context.versionId]?.cursor&&!store.state.loading&&canPreview())store.setCursor(context.versionId,context.session,steps(findPlan(context.versionId),context.session)[context.step??0].id,false);
  updateReaderBar();
 }
 async function enterStep(plan,number,index){
  const flow=steps(plan,number),step=flow[index];if(!step)throw Error('This study step is unavailable.');
  const request=++flowRequest,run=store.state.runs[plan.versionId];
  if(!run||!canPreview())return;
  reading=null;opening=step.type==='passage';view={type:'session',versionId:plan.versionId,session:number,step:index};
  transitioning=true;
  try{for(const other of Object.values(store.state.runs))if(other.cursor?.active&&(other.versionId!==plan.versionId||other.cursor.session!==number))store.setCursor(other.versionId,other.cursor.session,other.cursor.stepId,false);
  store.setCursor(plan.versionId,number,step.id,true);}finally{transitioning=false;}
  open(view);
  if(step.type!=='passage')return;
  try{
   const opened=await openPassage(step.passage);
   if(request!==flowRequest||store.state.runs[plan.versionId]!==run||!canPreview())return;
   opening=false;
   if(opened===false){render();return;}
   reading={versionId:plan.versionId,session:number,step:index,passage:step.passage};showReader();win.scrollTo({top:0,behavior:'instant'});
  }catch(error){if(request===flowRequest){opening=false;render();toast(error.message||'Could not open the passage. Try again.');}}
 }
 async function beginSession(plan,number,fresh=false){
  const flow=steps(plan,number),run=store.start(plan.versionId),cursor=run.cursor;
  const saved=!fresh&&cursor?.session===number?flow.findIndex(step=>step.id===cursor.stepId):-1;
  await enterStep(plan,number,saved<0?0:saved);
 }
 async function advanceStep(){
  const context=reading||(view.type==='session'?view:null);if(!context||opening)return;
  const plan=findPlan(context.versionId),flow=steps(plan,context.session),index=context.step??0;
  if(!store.state.runs[plan.versionId]||!canPreview())return;
  if(index+1<flow.length){await enterStep(plan,context.session,index+1);return;}
  reading=null;flowRequest++;view={type:'day-finished',versionId:plan.versionId,session:context.session};
  transitioning=true;
  try{store.setCursor(plan.versionId,context.session,flow[index].id,false);store.update(plan.versionId,context.session,{completed:true});}finally{transitioning=false;}
  if(progress(plan).finished)view={type:'finished',versionId:plan.versionId};
  open(view);
 }
 async function loadPlans(){
  const request=++restoring,flowVersion=flowRequest;await store.load();
  if(request!==restoring||flowVersion!==flowRequest||!canPreview()||store.state.loading||store.state.error)return;
  const current=getCurrentPassage();if(!current)return;
  try{for(const run of Object.values(store.state.runs)){
   if(!run.cursor?.active)continue;
   const plan=findPlan(run.versionId),flow=steps(plan,run.cursor.session),index=flow.findIndex(s=>s.id===run.cursor.stepId);
   const passage=flow.slice(0,index+1).reverse().find(s=>s.type==='passage')?.passage;
   if(index<0||!passage||!withinPassage(passage,current))continue;
   view={type:'session',versionId:plan.versionId,session:run.cursor.session,step:index};
   if(flow[index].type==='passage'){reading={...view,passage};updateReaderBar();}
   else open(view);
   break;
  }}catch(error){toast(error.message);}
 }
 function quitConfirmation(plan){
  page.innerHTML=`<div class="plans-shell plan-quit-confirm"><p class="plan-kicker">YOUR STUDY, YOUR PACE</p><h1>Quit ${esc(plan.title)}?</h1><p>This removes the plan from In progress and puts it back in Available studies.</p><p>Quitting permanently deletes all your progress and private reflections for this study. You can start fresh later, just like a new study.</p><div class="plan-session-actions">${button('Keep studying','cancel-quit','class="plan-primary"')}${button('Quit plan','confirm-quit',`data-version="${plan.versionId}" class="plan-secondary" ${store.state.loading?'disabled':''}`)}</div>${statusMarkup()}</div>`;
 }
 function finished(plan){
  page.innerHTML=`<div class="plans-shell plan-finished"><span class="plan-finish-mark" aria-hidden="true">✓</span><p class="plan-kicker">A MOMENT TO LOOK BACK</p><h1>You’ve completed ${esc(plan.title)}.</h1><p>${plan.sessions.length} sessions, at your own pace. Your reflections are here whenever you want to return.</p>${progressBar(plan)}<div class="plan-session-actions">${button('Revisit your sessions','explore',`data-version="${plan.versionId}" class="plan-primary"`)}${button('Find another plan','catalog','class="plan-secondary"')}</div>${statusMarkup()}</div>`;
 }
 function bind(){page.querySelectorAll('[data-plan-action]').forEach(el=>el.onclick=()=>act(el));}
 function render(focus=false){
  if(view.type==='creator'){community.stop();creator.mount(page);return;}
  creator.dispose();
  if(view.type==='community'){community.mount(page);return;}
  community.stop();
  if(typeof stepCleanup==='function')stepCleanup();stepCleanup=null;
  if(view.type==='session'&&!store.state.runs[view.versionId])view={type:'overview',versionId:view.versionId};
  const plan=findPlan(view.versionId);
  if(view.type==='session'&&plan)session(plan,view.session);
  else if(view.type==='overview'&&plan)overview(plan);
  else if(view.type==='finished'&&plan)finished(plan);
  else if(view.type==='day-finished'&&plan)dayFinished(plan,view.session);
  else if(view.type==='quit'&&plan)quitConfirmation(plan);
  else catalog();
  bind();updateNotice();
  if(focus){page.querySelector('h1')?.setAttribute('tabindex','-1');page.querySelector('h1')?.focus({preventScroll:true});win.scrollTo({top:0,behavior:'instant'});}
 }
 function updateNotice(){
  const root=$('planSyncNotice');if(!root)return;
  const message=store.status(),retrying=Boolean(store.state.error);
  if(root.dataset.message===message&&root.dataset.retry===String(retrying))return;
  root.dataset.message=message;root.dataset.retry=String(retrying);root.replaceChildren();
  const text=doc.createElement('span');text.textContent=message;root.append(text);
  if(store.state.error){const retry=doc.createElement('button');retry.type='button';retry.textContent='Retry sync';retry.onclick=()=>store.refresh();root.append(retry);}
  root.classList.toggle('needs-attention',Boolean(store.state.error||store.state.storageError||Object.keys(store.state.conflicts).length));
 }
 function updateSession(plan,number){
  const row=store.entry(plan.versionId,number),p=progress(plan);
  const editor=$('planReflection');
  if(editor&&doc.activeElement!==editor&&editor.value!==row.reflection)editor.value=row.reflection;
  if(editor)editor.disabled=store.state.loading;
  const complete=$('planComplete');
  if(complete){complete.disabled=store.state.loading;complete.textContent=nextLabel(steps(plan,number),view.step??0);}
  if($('planIncomplete'))$('planIncomplete').hidden=!row.completed;
  const bar=page.querySelector('.plan-session-progress');if(bar)bar.innerHTML=progressBar(plan);
  const conflict=store.state.conflicts[progressKey(plan.versionId,number)],target=$('planConflict');
  const signature=conflict?`${conflict.revision}:${conflict.updatedAt||''}`:'';
  if(target&&target.dataset.signature!==signature){target.dataset.signature=signature;target.innerHTML=conflict?`<section class="plan-conflict-box"><h3>This session changed on another device</h3><p>Your writing is still here. Review the account copy before deciding which version to keep.</p><details><summary>View account copy</summary><p>${esc(conflict.reflection||'No reflection saved.')}</p><small>${conflict.completed?'Marked complete':'Not marked complete'}</small></details><div class="button-row">${button('Keep this device’s copy','keep-local')}${button('Use account copy','keep-account')}</div></section>`:'';target.querySelectorAll('[data-plan-action]').forEach(el=>el.onclick=()=>act(el));}
  if($('planReflectionCount'))$('planReflectionCount').textContent=row.reflection.length.toLocaleString()+' / 20,000';
  updateNotice();return p;
 }
 function refresh(){
  if(view.type==='community'||view.type==='creator')return;
  updateReaderBar();
  if(transitioning)return;
  if(page.hidden)return;
  if(view.type==='session'&&!store.state.runs[view.versionId]){view={type:'overview',versionId:view.versionId};render(true);}
  else if(view.type==='session'&&page.querySelector('[data-flow-step]'))updateSession(findPlan(view.versionId),view.session);
  else render();
 }
 function markNav(plans){
  doc.querySelector('.skip-link')?.setAttribute('href',plans?'#plansPage':'#reader');
  for(const id of ['readNav','plansNav']){const el=$(id);if(!el)continue;const selected=plans?id==='plansNav':id==='readNav';el.classList.toggle('nav-active',selected);if(selected)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');}
  doc.querySelectorAll('[data-mobile-view]').forEach(el=>{const selected=el.dataset.mobileView===(plans?'plans':'read');el.classList.toggle('active',selected);if(selected)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});
 }
 function open(next=view){
  if(!canPreview()&&!next.invitation)return toast('Beta previews are unavailable.');
  doc.dispatchEvent(new win.CustomEvent('close-mobile-study'));
  workspace.hidden=true;page.hidden=false;view=next;markNav(true);render(true);
 }
 function showReader(){if(view.type==='creator')creator.dispose();page.hidden=true;workspace.hidden=false;markNav(false);updateReaderBar();}
 function updateReaderBar(){
  if(reading&&!store.state.runs[reading.versionId])reading=null;
  const bar=$('planReadingBar');if(!bar)return;
  const shared=community.reading();
  if(shared){bar.hidden=false;$('planReadingLabel').textContent=`${shared.title} · Day ${shared.day}`;$('returnToPlan').textContent='Continue study →';return;}
  bar.hidden=!reading;
  if(reading){const plan=findPlan(reading.versionId),flow=steps(plan,reading.session);$('planReadingLabel').textContent=`${plan.title} · Day ${reading.session} · ${reading.step+1} of ${flow.length}`;$('returnToPlan').textContent=nextLabel(flow,reading.step);}
 }
 async function act(el){
  const action=el.dataset.planAction,versionId=el.dataset.version||view.versionId,plan=findPlan(versionId),number=Number(el.dataset.session||view.session);
  try{
   if(action==='start-group'){pauseFlow();community.startGroup(plan);return;}
   if(action==='creator'){pauseFlow();open({type:'creator'});return;}
   if(action==='groups'){pauseFlow();community.groups();return;}
   if(action==='community'){pauseFlow();open({type:'community'});return;}
   if(action==='quit'){flowRequest++;opening=false;view={type:'quit',versionId,returnTo:{...view}};render(true);return;}
   if(action==='cancel-quit'){view=view.returnTo||{type:'overview',versionId};render(true);return;}
   if(action==='confirm-quit'){
    store.quit(versionId);
    if(reading?.versionId===versionId)reading=null;
    view={type:'catalog'};filter='all';updateReaderBar();render(true);toast('Study quit. Your progress and reflections for this study have been deleted.');return;
   }
   if(action==='reader'){pauseFlow();showReader();$('reader').focus({preventScroll:true});return;}
   if(action==='catalog'){pauseFlow();view={type:'catalog'};render(true);return;}
   if(action==='kind'){kind=el.dataset.kind;render();page.querySelector(`[data-kind="${kind}"]`)?.focus({preventScroll:true});return;}
   if(action==='filter'){filter=el.dataset.filter;if(el.closest('.plan-empty'))kind='all';render();page.querySelector(`[data-filter="${filter}"]`)?.focus({preventScroll:true});return;}
   if(action==='import'){const count=store.importGuest();toast(`${count} device ${count===1?'plan added':'plans added'}. Your device copy is preserved.`);return;}
   if(action==='days'){view={type:'overview',versionId,dayPage:Number(el.dataset.page)};render();page.querySelector('#planSessionsTitle')?.setAttribute('tabindex','-1');page.querySelector('#planSessionsTitle')?.focus();return;}
   if(action==='explore'){pauseFlow();view={type:'overview',versionId,dayPage:Math.floor((progress(plan).next-1)/30)};render(true);return;}
   if(action==='session'){if(!plan?.sessions[number-1])return;el.disabled=true;await beginSession(plan,number,el.dataset.fresh==='true');return;}
   if(action==='passage'){await enterStep(plan,number,view.step??0);return;}
   if(action==='flow-next'){await advanceStep();return;}
   if(action==='flow-back'){await enterStep(plan,number,Math.max(0,(view.step??0)-1));return;}
   if(action==='incomplete'){store.update(versionId,number,{completed:false});return;}
   if(action==='keep-local'||action==='keep-account'){store.resolve(versionId,number,action==='keep-local'?'device':'account');return;}
  }catch(error){toast(error.message);el.disabled=false;}
 }
 $('plansNav').onclick=()=>{if(opening)pauseFlow();open();};
 $('mobilePlansButton').onclick=()=>{if(opening)pauseFlow();open();};
 $('returnToPlan').onclick=()=>community.reading()?community.resume():advanceStep().catch(error=>toast(error.message));
 $('planReadingDismiss').onclick=()=>{community.pause();pauseFlow();};
 $('readNav').addEventListener('click',()=>{if(opening)pauseFlow();showReader();},{capture:true});
 $('mobileReadButton').addEventListener('click',()=>{if(opening)pauseFlow();showReader();},{capture:true});
 $('mobileStudyButton').addEventListener('click',()=>{if(opening)pauseFlow();showReader();},{capture:true});
 doc.addEventListener('study-before-signout',event=>{if(store.hasPending()&&!win.confirm('Your plan progress has not synced yet. Signing out removes this device’s unsynced copy. Cancel to keep it open and retry syncing, or OK to sign out.'))event.preventDefault();});
 doc.addEventListener('beta-before-disable',event=>{if(store.hasPending()){event.preventDefault();store.flush();toast('Wait for your plan changes to sync before turning previews off.');}});
 doc.addEventListener('beta-access-changed',()=>{flowRequest++;opening=false;reading=null;view={type:'catalog'};if(typeof stepCleanup==='function')stepCleanup();stepCleanup=null;page.replaceChildren();if(!canPreview())showReader();loadPlans();});
 doc.addEventListener('study-auth-changed',()=>{flowRequest++;opening=false;reading=null;view={type:'catalog'};if(typeof stepCleanup==='function')stepCleanup();stepCleanup=null;page.replaceChildren();loadPlans();});
 win.addEventListener('online',()=>store.refresh());
 doc.addEventListener('visibilitychange',()=>{if(doc.visibilityState==='visible')store.refresh();});
 win.addEventListener('beforeunload',event=>{if(store.hasPending()){event.preventDefault();event.returnValue='';}});
 doc.addEventListener('study-before-navigate',event=>{
  if(!reading||!page.hidden||!canPreview()||withinPassage(reading.passage,event.detail))return;
  event.preventDefault();
  if(event.detail.source==='preferences')return;
  if($('modal')?.open)$('modal').close();
  advanceStep().catch(error=>toast(error.message));
 });
 const inviteParam=new URL(win.location.href).searchParams.get('planInvite');
 if(inviteParam&&/^[a-f0-9]{64}$/.test(inviteParam))try{storage.setItem('exegetical-plan-invitation',inviteParam);}catch{}
 const pendingInvitation=()=>{try{return storage.getItem('exegetical-plan-invitation');}catch{return inviteParam;}};
 function reopenInvitation(){const token=pendingInvitation();if(token)community.invitation(token);}
 doc.addEventListener('study-auth-changed',reopenInvitation);doc.addEventListener('beta-access-changed',reopenInvitation);
 if(pendingInvitation())reopenInvitation();
 loadPlans();
 return {open,showReader,store};
}
