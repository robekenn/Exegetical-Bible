import {test} from 'node:test';import assert from 'node:assert/strict';import {JSDOM} from 'jsdom';import {createCommunity} from '../community.js';
test('community pages preserve actions, mark privacy navigation correctly and render clear empty states',async()=>{
 const dom=new JSDOM('<button id="communityButton"></button><dialog id="modal"></dialog><div id="modalBody"></div>',{url:'https://example.test/'});Object.assign(globalThis,{document:dom.window.document,location:dom.window.location});
 const query=()=>({select(){return this;},eq(){return this;},order(){return this;},limit(){return this;},maybeSingle:async()=>({data:null}),then(resolve){return Promise.resolve({data:[]}).then(resolve);}});
 const c=createCommunity({account:{getUser:()=>({id:'test-user'}),getClient:()=>({from:query,rpc:async()=>({data:[]})})},state:{},esc:s=>String(s),modal:(title,html)=>{document.getElementById('modal').open=true;document.getElementById('modalBody').innerHTML=html;},toast:()=>{}});
 await c.open('privacy');assert.equal(document.querySelector('[aria-current="page"]').dataset.community,'privacy');for(const id of ['exportAccount','privacyRequest','deleteAccount'])assert.ok(document.getElementById(id));assert.ok(document.getElementById('deleteAccount').closest('.danger-zone'));
 await c.open('friends');assert.ok(document.getElementById('findFriend'));assert.equal(document.querySelectorAll('.community-empty').length,2);
 await c.open('messages');await new Promise(r=>setImmediate(r));assert.match(document.getElementById('studyChatList').textContent,/Add a friend to start a conversation/);assert.ok(document.getElementById('newStudyGroup'));
 await c.open('profile');assert.equal(document.getElementById('profileForm').querySelectorAll('.community-card').length,4);assert.equal(document.getElementById('username').placeholder,'Choose a username');dom.window.close();
});

test('a deletion confirmation cannot submit after the authenticated session changes',async()=>{
 const dom=new JSDOM('<button id="communityButton"></button><dialog id="modal"></dialog><div id="modalBody"></div>',{url:'https://example.test/'});
 const original=global.fetch;
 let owner={id:'first-account',email:'first@example.test'},resolveSession,requests=0;
 Object.assign(globalThis,{document:dom.window.document,location:dom.window.location});
 const query=()=>({select(){return this;},eq(){return this;},order(){return this;},maybeSingle:async()=>({data:null}),then(resolve){return Promise.resolve({data:[]}).then(resolve);}});
 const client={from:query,rpc:async()=>({data:[]}),auth:{getSession:()=>new Promise(resolve=>{resolveSession=resolve;})}};
 try{
  global.fetch=async()=>{requests++;throw Error('Deletion must not be sent');};
  const community=createCommunity({account:{getUser:()=>owner,getClient:()=>client},state:{},esc:String,toast(){},modal(title,html){
   document.getElementById('modal').open=true;
   document.getElementById('modalBody').innerHTML=html;
  }});
  await community.open('privacy');
  document.getElementById('deleteAccount').click();
  assert.match(document.getElementById('modalBody').textContent,/first@example.test/);
  document.getElementById('deleteConfirmation').value='DELETE';
  const submitted=document.getElementById('deleteAccountForm').onsubmit({preventDefault(){}});
  owner={id:'second-account',email:'second@example.test'};
  resolveSession({data:{session:{user:owner,access_token:'second-token'}}});
  await submitted;
  assert.equal(requests,0);
  assert.match(document.getElementById('deletionStatus').textContent,/Account or confirmation changed/);
 }finally{global.fetch=original;dom.window.close();}
});

test('member profile switches one shelf between doing and created and lets owners control plan visibility',async()=>{
 const dom=new JSDOM('<button id="communityButton"></button><dialog id="modal"></dialog><div id="modalBody"></div>',{url:'https://example.test/'});
 Object.assign(globalThis,{document:dom.window.document,location:dom.window.location});
 const person={id:'owner',username:'reader',display_name:'Reader',bio:'<Private-looking markup>',interests:'Gospels'},writes=[];
 const client={from(table){return {update(fields){Object.assign(person,fields);return this;},select(){return this;},eq(){return this;},order(){return this;},maybeSingle:async()=>({data:person}),single:async()=>({data:person}),insert(row){writes.push(row);return Promise.resolve({data:[]});},then(resolve){return Promise.resolve({data:[]}).then(resolve);}};},rpc:async name=>({data:name==='profile_plan_shelf'?{doing:[{run_id:'run',title:'Mark',description:'Read Mark',session_count:16,visible:false}],created:[{title:'My published study',session_count:7}]}:[]})};
 const c=createCommunity({account:{getUser:()=>({id:'owner'}),getClient:()=>client},state:{},esc:s=>String(s??'').replaceAll('<','&lt;').replaceAll('>','&gt;'),toast:()=>{},modal:(title,html)=>{document.getElementById('modal').open=true;document.getElementById('modalBody').innerHTML=html;}});
 const tick=()=>new Promise(r=>setImmediate(r));
 try{
  await c.open('profile');await tick();
  assert.equal(document.getElementById('profileForm'),null);assert.ok(document.getElementById('editMemberProfile'));assert.ok(document.querySelector('.community-space > .community-nav'));
  document.getElementById('editMemberProfile').click();await tick();assert.ok(document.getElementById('profileForm'));
  document.getElementById('previewMemberProfile').click();await tick();
  const shelf=document.getElementById('profilePlanShelf');assert.match(shelf.textContent,/Mark/);assert.equal(document.querySelector('private-looking'),null);
  const sharing=shelf.querySelector('input');assert.equal(sharing.checked,false);sharing.checked=true;sharing.dispatchEvent(new dom.window.Event('change'));await tick();assert.deepEqual(writes,[{user_id:'owner',run_id:'run'}]);
  document.querySelector('[data-profile-shelf="created"]').click();assert.equal(document.getElementById('profilePlanShelf'),shelf);assert.match(shelf.textContent,/My published study/);assert.equal(shelf.querySelector('input'),null);
  document.querySelector('[data-profile-shelf="doing"]').click();assert.equal(shelf.querySelector('input').checked,true);
  document.getElementById('editMemberProfile').click();await tick();
  document.getElementById('displayName').value='Updated reader';await document.getElementById('profileForm').onsubmit({preventDefault(){}});
  assert.equal(document.getElementById('profileForm'),null);assert.match(document.querySelector('.member-profile-header').textContent,/Updated reader/);
 }finally{dom.window.close();}
});
