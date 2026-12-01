import {createCommunityEditor} from '/community-plan-editor.js';
import {activityStatus} from '/activity.js';
import {createBrowserClient,parseCookieHeader,serializeCookieHeader} from '/vendor/supabase.js';
import {persistentCookieOptions} from '/session-options.js';

const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const types={abuse:'User report',bug:'Bug report',feedback:'Feedback',appeal:'Ban appeal',privacy:'Privacy',support:'Support',accessibility:'Accessibility'};
const reviewStatuses=['open','reviewing','resolved','dismissed'];
let activityRequest=null;
let studyEditor=null;
let client,sessionEnded=()=>false,view='reports',page=0,version=0,accountId=null,selectedBan='',search='';
const status=message=>{$('adminStatus').textContent=message;};
const timestamp=value=>esc(new Date(value).toLocaleString());

function lock(message){
 studyEditor?.dispose();
 if($('adminPlansPanel'))$('adminPlansPanel').hidden=true;
 version++;
 $('adminContent').hidden=true;
 activityRequest=null;
 $('activeUserCount').textContent='—';
 $('reportList').replaceChildren();
 $('reportDetail').replaceChildren();
 $('userFilter').reset();
 search='';
 selectedBan='';
 status(message);
}
async function request(query={},body){
 const {data}=await client.auth.getSession();
 const token=sessionEnded()?null:data.session?.access_token;
 if(!token){lock('Sign in on the Bible site, then return here.');throw Error('Sign in required.');}
 const response=await fetch('/api/admin?'+new URLSearchParams(query),{
  method:body?'POST':'GET',
  headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
  body:body?JSON.stringify(body):undefined,cache:'no-store'
 });
 const result=await response.json();
 if(!response.ok){
  if(response.status===401||(!body&&response.status===403))lock(result.error);
  throw Error(result.error);
 }
 return result;
}
async function refreshActivity(){
 if($('adminContent').hidden||document.visibilityState!=='visible'||activityRequest)return;
 const slots=[...document.querySelectorAll('[data-user-activity]')];
 const ids=[...new Set(slots.map(slot=>slot.dataset.userActivity))].slice(0,25);
 const pending=request({view:'activity',ids:ids.join(',')});
 activityRequest=pending;
 try{
  const data=await pending;
  if(activityRequest!==pending)return;
  $('activeUserCount').textContent=data.activeCount;
  const seen=new Map(data.rows.map(row=>[row.user_id,row.last_seen]));
  const now=Date.parse(data.observedAt);
  for(const slot of slots){
   const result=activityStatus(seen.get(slot.dataset.userActivity),now);
   slot.textContent=result?.label||'No activity recorded';
   slot.classList.toggle('is-active',Boolean(result?.active));
  }
 }catch{
  if(activityRequest===pending){
   $('activeUserCount').textContent='—';
   for(const slot of slots){slot.textContent='Activity unavailable';slot.classList.remove('is-active');}
  }
 }finally{
  if(activityRequest===pending)activityRequest=null;
 }
}
const activitySlot=id=>`<small class="activity-label" data-user-activity="${esc(id)}">Checking activity…</small>`;

function showView(next,{ban='',user=''}={}){
 studyEditor?.dispose();$('adminPlansPanel').hidden=true;docRestore();
 view=next;
 page=0;
 selectedBan=ban;
 search=user;
 $('userSearch').value=user;
 document.querySelectorAll('[data-admin-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.adminView===view)));
 $('inboxFilters').hidden=view!=='reports';
 $('userFilter').hidden=view!=='users';
 $('clearBanFilter').hidden=view!=='bans'||!ban;
 return list();
}

async function list(){
 const requestVersion=++version;
 activityRequest=null;
 status('Loading…');
 $('reportList').replaceChildren();
 $('reportDetail').replaceChildren();
 $('previousReports').disabled=true;
 $('nextReports').disabled=true;
 try{
  const query={view,page};
  if(view==='reports')Object.assign(query,{status:$('statusFilter').value,category:$('categoryFilter').value});
  if(view==='users')query.search=search;
  if(view==='bans'&&selectedBan)query.ban=selectedBan;
  const data=await request(query);
  if(requestVersion!==version)return;
  $('adminContent').hidden=false;
  status(view==='users'&&!data.mailConfigured?'Ban notices need email setup before accounts can be banned.':'');
  $('pageLabel').textContent='Page '+(page+1);
  $('previousReports').disabled=page===0;
  $('nextReports').disabled=!(data.hasMore??data.reports?.length===25);
  if(view==='reports'){
   cards(data.reports,row=>types[row.category]||row.category,row=>row.status,row=>row.details.slice(0,130),row=>detail(row.id));
  }else if(view==='users'){
   cards(data.rows,row=>row.display_name||row.username||row.email||row.id,row=>row.role,row=>row.email,
    row=>userDetail(row,data.owner,data.mailConfigured),row=>activitySlot(row.id));
  }else if(view==='bans'){
   cards(data.rows,row=>row.email,row=>row.lifted_at?'Lifted':'Active',row=>'Email: '+row.email_status,
    row=>banDetail(row,data.mailConfigured));
  }else{
   $('reportList').innerHTML=data.rows.map(row=>`<article class="review-event">
    <strong>${esc(row.action)}</strong> · ${timestamp(row.created_at)}
    <p>Actor: ${esc(row.actor)}<br>Target: ${esc(row.target)}</p>
    ${row.reason?`<p>${esc(row.reason)}</p>`:''}
   </article>`).join('')||'<p>No moderation actions yet.</p>';
  }
  void refreshActivity();
 }catch(error){
  if(requestVersion===version)status(error.message);
 }
}

function cards(rows,title,subtitle,description,open,activity=()=>''){
 const root=$('reportList');
 root.innerHTML=rows.map((row,index)=>`<button class="report-card" type="button" data-item="${index}">
  <strong>${esc(title(row))} · ${esc(subtitle(row))}</strong>
  ${activity(row)}
  <small>${timestamp(row.created_at)}</small><p>${esc(description(row))}</p>
 </button>`).join('')||'<p>No items in this view.</p>';
 root.querySelectorAll('[data-item]').forEach(button=>button.onclick=()=>{
  root.querySelectorAll('[aria-current]').forEach(item=>item.removeAttribute('aria-current'));
  button.setAttribute('aria-current','true');
  open(rows[Number(button.dataset.item)]);
 });
}
function bindAction(form,run){
 const actionVersion=version;
 form.onsubmit=async event=>{
  event.preventDefault();
  const button=form.querySelector('button[type="submit"]');
  button.disabled=true;
  try{await run(()=>actionVersion===version);}
  catch(error){if(actionVersion===version)status(error.message);}
  finally{button.disabled=false;}
 };
}
async function detail(id){
 const requestVersion=++version;
 $('reportDetail').innerHTML='<p>Loading submission…</p>';
 try{
  const {report,history,appeal}=await request({id});
  if(requestVersion!==version)return;
  const isAppeal=report.category==='appeal'&&Boolean(report.ban_id);
  const availableStatuses=isAppeal?['open','reviewing']:reviewStatuses;
  $('reportDetail').innerHTML=`<h2>${esc(types[report.category]||report.category)}</h2>
   <p class="muted">${esc(report.id)}</p>
   <p>Reporter: ${esc(report.reporter||'Guest or deleted account')}${report.subject?`<br>Reported user: ${esc(report.subject)}`:''}</p>
   ${report.subject?'<button type="button" id="findReportedUser">Find reported user</button>':''}
   ${report.ban_id?'<button type="button" id="findAppealedBan">View ban</button>':''}
   <h3>Details</h3><pre>${esc(report.details)}</pre>
   ${report.evidence?`<h3>Message evidence</h3>
    <p>Message sender: ${esc(report.evidence.sender||'Unverified')}<br>${report.evidence.group?'Group: '+esc(report.evidence.group):'Message recipient: '+esc(report.evidence.recipient||'Unverified')}</p>
    ${report.evidence.sender!==report.subject||!report.evidence.sender||(!report.evidence.group&&report.evidence.recipient!==report.reporter)?`<p class="error">Message attribution does not match the report or cannot be verified. Review independently before taking action.</p>`:''}
    <pre>${esc(JSON.stringify(report.evidence,null,2))}</pre>`:''}
   ${appeal?'':`<form id="reviewForm">
    <label class="label" for="reviewStatus">Status</label>
    <select id="reviewStatus">${availableStatuses.map(item=>`<option ${item===report.status?'selected':''}>${item}</option>`).join('')}</select>
    <label class="label" for="reviewNote">Internal decision note</label>
    <textarea id="reviewNote" required maxlength="2000"></textarea>
    <button class="primary" type="submit">Save review</button>
   </form>`}
   ${isAppeal?(appeal?`<h3>Appeal ${esc(appeal.decision)}</h3>
    <p>${esc(appeal.reason)}</p><p>Decision email: ${esc(appeal.email_status)}</p>
    ${appeal.email_status==='sent'?'':'<button type="button" id="retryAppealEmail">Retry decision email</button>'}`:
    `<form id="appealDecisionForm">
     <h3>Decide appeal</h3>
     <label class="label" for="appealDecision">Decision</label>
     <select id="appealDecision" required>
      <option value="">Choose a decision</option>
      <option value="accepted">Accept and lift the email block</option>
      <option value="denied">Deny and keep the email block</option>
     </select>
     <label class="label" for="appealReason">Reason to email to the person</label>
     <textarea id="appealReason" required minlength="10" maxlength="2000"></textarea>
     <button type="submit" class="primary">Record decision and email</button>
    </form>`):''}
   <h3>Review history</h3>
   ${history.map(item=>`<article class="review-event"><strong>${esc(item.status)}</strong> · ${timestamp(item.created_at)}<p>${esc(item.note)}</p><small>Admin ID: ${esc(item.actor||'Deleted account')}</small></article>`).join('')||'<p>No reviews yet.</p>'}`;
  if(report.subject)$('findReportedUser').onclick=()=>showView('users',{user:report.subject});
  if(report.ban_id)$('findAppealedBan').onclick=()=>showView('bans',{ban:report.ban_id});
  if($('reviewForm'))bindAction($('reviewForm'),async current=>{
   await request({}, {report_id:id,status:$('reviewStatus').value,note:$('reviewNote').value});
   if(!current())return;
   await list();
   if(view==='reports')await detail(id);
   status('Review saved.');
  });
  if($('appealDecisionForm'))bindAction($('appealDecisionForm'),async current=>{
   const decision=$('appealDecision').value;
   if(!confirm(decision==='accepted'?'Accept this appeal, lift the email block, and notify the person?':'Deny this appeal and notify the person?'))return;
   const result=await request({}, {action:'decide_appeal',target:id,decision,reason:$('appealReason').value});
   if(!current())return;
   await list();
   if(view==='reports')await detail(id);
   status(result.emailStatus==='sent'?'Decision recorded and email sent.':'Decision recorded. Retry the email from this appeal.');
  });
  if($('retryAppealEmail'))$('retryAppealEmail').onclick=async event=>{
   const button=event.currentTarget;
   button.disabled=true;
   try{
    const result=await request({}, {action:'retry_appeal_email',target:id});
    if(requestVersion!==version)return;
    await detail(id);
    status(result.emailStatus==='sent'?'Decision email sent.':'Email delivery is pending or failed.');
   }catch(error){if(requestVersion===version)status(error.message);}
   finally{button.disabled=false;}
  };
 }catch(error){if(requestVersion===version)$('reportDetail').textContent=error.message;}
}
function userDetail(user,owner,mailConfigured){
 const requestVersion=++version;
 const protectedAccount=user.role==='owner'||user.id===accountId;
 const roleAction=user.role==='admin'?'demote':'promote';
 $('reportDetail').innerHTML=`<h2>${esc(user.display_name||user.username||user.email||user.id)}</h2>
  ${activitySlot(user.id)}
  <p>${esc(user.email)} · ${esc(user.role)}</p><p class="muted">${esc(user.id)}</p>
  ${owner&&!protectedAccount?`<button type="button" id="changeRole">${roleAction==='promote'?'Promote to admin':'Remove admin role'}</button>`:''}
  ${!['admin','owner'].includes(user.role)?`<button type="button" id="changeBeta">${user.role==='beta tester'?'Remove beta tester role':'Make beta tester'}</button><p class="muted">Beta testers can preview development features. They do not receive admin access.</p>`:''}
  ${!protectedAccount&&['member','beta tester'].includes(user.role)&&mailConfigured?`
   <form id="banUserForm">
    <h3>Ban and delete account</h3>
    <p>This permanently deletes the account and blocks its email. The reason below will be emailed with an appeal link.</p>
    <label class="label" for="banReason">Reason for the user</label>
    <textarea id="banReason" required minlength="10" maxlength="2000"></textarea>
    <label class="label" for="banConfirmation">Type BAN to confirm</label>
    <input id="banConfirmation" required pattern="BAN" autocomplete="off">
    <button type="submit" class="danger">Ban and delete</button>
   </form>`:''}`;
 if($('changeBeta'))$('changeBeta').onclick=async event=>{
  event.currentTarget.disabled=true;
  try{await request({}, {action:'set_beta',target:user.id,enabled:user.role!=='beta tester'});if(requestVersion===version){await list();status('Beta tester access updated.');}}
  catch(error){if(requestVersion===version){status(error.message);$('changeBeta').disabled=false;}}
 };
 if($('changeRole'))$('changeRole').onclick=async event=>{
  if(!confirm(roleAction==='promote'?'Give this user access to private reports and moderation tools?':'Remove this user’s admin access?'))return;
  event.currentTarget.disabled=true;
  try{
   await request({}, {action:roleAction,target:user.id});
   if(requestVersion===version){await list();status('Role updated.');}
  }catch(error){
   if(requestVersion===version){status(error.message);$('changeRole').disabled=false;}
  }
 };
 if($('banUserForm'))bindAction($('banUserForm'),async current=>{
  const result=await request({}, {action:'ban',target:user.id,reason:$('banReason').value,confirmation:$('banConfirmation').value});
  if(!current())return;
  await showView('bans');
  status(result.emailStatus==='sent'?'Account deleted. Ban notice sent.':'Account deleted. Check the Bans view to retry the notice.');
 });
 activityRequest=null;
 void refreshActivity();
}

function banDetail(ban,mailConfigured){
 const requestVersion=++version;
 $('reportDetail').innerHTML=`<h2>${esc(ban.email)}</h2>
  <p>${ban.lifted_at?'Lifted '+timestamp(ban.lifted_at):'Active ban'}</p>
  <h3>Reason sent to the user</h3><pre>${esc(ban.reason)}</pre>
  <p>Email status: ${esc(ban.email_status)}</p>
  ${!ban.lifted_at&&ban.email_status!=='sent'&&mailConfigured?'<button type="button" id="retryBanEmail">Retry notice</button>':''}
  ${ban.lifted_at?'':`<form id="liftBanForm">
   <h3>Lift email block</h3><p>The person can register again. The deleted account cannot be restored.</p>
   <label class="label" for="liftReason">Internal decision note</label>
   <textarea id="liftReason" required minlength="10" maxlength="2000"></textarea>
   <button type="submit">Lift ban</button>
  </form>`}`;
 if($('retryBanEmail'))$('retryBanEmail').onclick=async event=>{
  const button=event.currentTarget;
  button.disabled=true;
  try{
   const result=await request({}, {action:'retry_email',target:ban.id});
   if(requestVersion===version){await list();status(result.emailStatus==='sent'?'Notice sent.':'Notice has not been sent. Check email setup and try again.');}
  }catch(error){if(requestVersion===version)status(error.message);}
  finally{button.disabled=false;}
 };
 if($('liftBanForm'))bindAction($('liftBanForm'),async current=>{
  await request({}, {action:'lift',target:ban.id,reason:$('liftReason').value});
  if(current()){await list();status('Email block lifted.');}
 });
}

function docRestore(){
 document.querySelector('.admin-grid').hidden=false;
 $('refreshReports').parentElement.hidden=false;
 $('manageCommunityStudies').setAttribute('aria-pressed','false');
}
$('manageCommunityStudies').onclick=()=>{
 version++;activityRequest=null;
 for(const button of document.querySelectorAll('[data-admin-view]'))button.setAttribute('aria-pressed','false');
 $('manageCommunityStudies').setAttribute('aria-pressed','true');
 $('inboxFilters').hidden=true;$('userFilter').hidden=true;
 document.querySelector('.admin-grid').hidden=true;$('refreshReports').parentElement.hidden=true;
 const panel=$('adminPlansPanel');panel.hidden=false;
 studyEditor?.dispose();studyEditor=createCommunityEditor({account:{getUser:()=>accountId&&!sessionEnded()?{id:accountId}:null,getClient:()=>client},esc,status});
 studyEditor.mount(panel);
};

document.querySelectorAll('[data-admin-view]').forEach(button=>button.onclick=()=>showView(button.dataset.adminView));
for(const id of ['statusFilter','categoryFilter'])$(id).onchange=()=>{page=0;list();};
$('userFilter').onsubmit=event=>{event.preventDefault();search=$('userSearch').value.trim();page=0;list();};
$('refreshReports').onclick=list;
$('clearBanFilter').onclick=()=>showView('bans');
$('previousReports').onclick=()=>{page=Math.max(0,page-1);list();};
$('nextReports').onclick=()=>{page++;list();};
try{
 const config=await fetch('/api/config').then(response=>response.json());
 if(!config.supabaseUrl||!config.supabaseKey)throw Error('Accounts unavailable.');
 const fenceKey='sb-'+new URL(config.supabaseUrl).hostname.split('.')[0]+'-auth-token-local-signout';
 const fence=()=>{try{return localStorage.getItem(fenceKey);}catch{return null;}};
 const initialFence=fence();
 sessionEnded=()=>fence()!==initialFence;
 window.addEventListener('storage',event=>{
  if(event.key!==fenceKey||!sessionEnded())return;
  accountId=null;
  lock('Signed out. Sign in on the Bible site to continue.');
  void client.auth.dispose?.();
 });
 client=createBrowserClient(config.supabaseUrl,config.supabaseKey,{
  cookies:{
   getAll:()=>parseCookieHeader(document.cookie),
   setAll:items=>{if(sessionEnded())return;for(const {name,value,options}of items)document.cookie=serializeCookieHeader(name,value,persistentCookieOptions(options,location.protocol==='https:'));}
  }
 });
 client.auth.onAuthStateChange((event,session)=>{
  if(!session||sessionEnded()){accountId=null;lock('Signed out. Sign in on the Bible site to continue.');}
  else if(accountId&&accountId!==session.user.id){accountId=session.user.id;lock('Account changed. Refresh to verify admin access.');}
  else accountId=session.user.id;
 });
 await list();
 window.setInterval(refreshActivity,60_000);
 document.addEventListener('visibilitychange',refreshActivity);
}catch(error){status(error.message);}
