/* =====================================================================
   Socio v7 — realtime chat, cloud groups, delete options, media viewer,
   followers lists, shared feed, story player + viewers, streaks.
   Loaded after v6.js. Re-run supabase-complete.sql once for the v7 tables.
   ===================================================================== */
const SYS_DELETED='🚫 This message was deleted';

/* ---------- media viewer (tap a chat image / video to open it) ---------- */
function ensureLightbox(){
  if($('lb'))return;
  const d=document.createElement('div');d.id='lb';d.className='lb';
  d.innerHTML='<button class="lb-x" aria-label="Close"><i class="fa-solid fa-xmark"></i></button><div class="lb-media"></div><a class="lb-dl" target="_blank" rel="noopener" download><i class="fa-solid fa-download"></i> Save</a>';
  d.addEventListener('click',e=>{if(e.target===d||e.target.closest('.lb-x'))closeLightbox()});
  document.body.appendChild(d);
}
function openLightbox(url,type,name){
  ensureLightbox();const lb=$('lb'),box=lb.querySelector('.lb-media');box.innerHTML='';
  const el=document.createElement(type==='video'?'video':'img');el.src=url;
  if(type==='video'){el.controls=true;el.autoplay=true;el.playsInline=true}
  box.appendChild(el);const a=lb.querySelector('.lb-dl');a.href=url;a.setAttribute('download',name||'file');
  lb.classList.add('open');
}
function closeLightbox(){const lb=$('lb');if(!lb)return;lb.classList.remove('open');lb.querySelector('.lb-media').innerHTML=''}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeLightbox()});

/* ---------- chat rendering: clickable media, sender names in groups ---------- */
const _restoreV7=restoreMessages;
restoreMessages=function(){
  _restoreV7();
  const box=$('dm-messages-container');if(!box)return;
  box.querySelectorAll('.msg-bubble img').forEach(img=>{
    if(img.classList.contains('msg-avatar'))return;
    img.style.cursor='zoom-in';img.onclick=()=>openLightbox(img.src,'image',img.alt);
  });
  box.querySelectorAll('.msg-bubble video').forEach(v=>{
    v.controls=false;v.preload='metadata';v.style.cursor='pointer';
    if(!v.parentElement.classList.contains('chat-vid')){const w=document.createElement('div');w.className='chat-vid';v.replaceWith(w);w.appendChild(v);w.insertAdjacentHTML('beforeend','<i class="fa-solid fa-circle-play"></i>')}
    v.parentElement.onclick=()=>openLightbox(v.src,'video');
  });
  box.querySelectorAll('.msg-bubble a[download]').forEach(a=>{a.target='_blank';a.rel='noopener'});
  const key=conversationKey();
  if(String(key).startsWith('group:')){
    const msgs=getConversation(key),rows=box.querySelectorAll('.msg-row');
    if(rows.length===msgs.length)msgs.forEach((m,i)=>{
      if(m.from!=='received'||!m.senderUsername)return;
      const p=profByName[m.senderUsername.toLowerCase()];
      const av=rows[i].querySelector('.msg-avatar');if(av&&p){av.src=avatarOf(p);av.title='@'+m.senderUsername;av.style.cursor='pointer';av.onclick=()=>openProfile(m.senderUsername)}
      const main=rows[i].querySelector('.msg-main');if(main&&!main.querySelector('.msg-sender')){const n=document.createElement('small');n.className='msg-sender';n.textContent='@'+m.senderUsername;main.insertBefore(n,main.firstChild)}
    });
  }
};

/* ---------- direct messages: flags, updates, realtime ---------- */
toLocalMsg=function(r,mine){
  const gone=!!r.deleted_all;
  return {id:'db-'+r.id,dbId:r.id,type:(!gone&&r.kind==='file')?'file':'text',text:gone?SYS_DELETED:(r.body||''),name:r.file_name,mime:r.file_mime,data:gone?'':r.file_url,
    created:Date.parse(r.created_at),from:mine?'me':'received',replyTo:r.reply_to||undefined,deletedAll:gone,
    hidden:mine?!!r.hidden_for_sender:!!r.hidden_for_recipient};
};
ingestMessages=async function(rows,notify){
  if(!rows||!rows.length)return;const me=myId();
  await fetchProfiles(rows.map(r=>r.sender_id===me?r.recipient_id:r.sender_id));
  let touched=false,fresh=null;
  rows.forEach(r=>{
    lastMsgId=Math.max(lastMsgId,r.id);
    const mine=r.sender_id===me,other=profById[mine?r.recipient_id:r.sender_id];if(!other)return;
    const list=(appData.conversations[other.username]=appData.conversations[other.username]||[]);
    const idx=list.findIndex(m=>m.dbId===r.id),msg=toLocalMsg(r,mine);
    if(msg.hidden){if(idx>=0){list.splice(idx,1);touched=true}return}
    if(idx>=0){const old=list[idx];if(old.text!==msg.text||old.deletedAll!==msg.deletedAll){list[idx]=msg;touched=true}return}
    list.push(msg);touched=true;
    if(notify&&!mine&&!msg.deletedAll)fresh={u:other.username,t:msg.type==='file'?'📎 '+(msg.name||'Attachment'):msg.text};
  });
  if(!touched)return;
  Object.values(appData.conversations).forEach(l=>l.sort((a,b)=>a.created-b.created));
  saveData();renderChatList($('chat-search')?.value||'');
  if($('view-messages').classList.contains('active'))restoreMessages();
  if(fresh){addNotification('message','New message from @'+fresh.u);if(!($('view-messages').classList.contains('active')&&conversationKey()===fresh.u))toast('@'+fresh.u+': '+fresh.t.slice(0,60))}
};

/* typing indicator (live, between two people) */
let typChan=null,lastTypeSent=0,typHide=null;
async function setupTyping(key){
  if(typChan){try{sb.removeChannel(typChan)}catch(e){}typChan=null}
  if(!sb||!key||String(key).startsWith('group:'))return;
  const p=await profileByUsername(key);if(!p||key!==conversationKey())return;
  typChan=sb.channel('typing-'+[myId(),p.id].sort().join('-'),{config:{broadcast:{self:false}}}).on('broadcast',{event:'typing'},()=>{
    let el=$('typing-ind');if(!el){el=document.createElement('small');el.id='typing-ind';el.className='typing-ind';$('dm-active-title').insertAdjacentElement('afterend',el)}
    el.textContent='typing…';clearTimeout(typHide);typHide=setTimeout(()=>{el.textContent=''},2500)}).subscribe();
}
document.addEventListener('input',e=>{if(e.target&&e.target.id==='dm-input'&&typChan&&Date.now()-lastTypeSent>1500){lastTypeSent=Date.now();typChan.send({type:'broadcast',event:'typing',payload:{}})}});
const _openConvV7=openConversation;
openConversation=function(key){_openConvV7(key);setupTyping(key)};

/* ---------- delete dialog: for me / for the person / for everyone ---------- */
function ensureDelModal(){
  if($('del-modal'))return;
  const m=document.createElement('div');m.id='del-modal';m.className='modal-overlay';
  m.innerHTML='<div class="modal-body" style="max-width:360px"><div class="modal-header"><h3>Delete message</h3><button class="post-delete-btn" onclick="closeModal(\'del-modal\')" aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div><div id="del-options" class="del-options"></div></div>';
  m.addEventListener('click',e=>{if(e.target===m)closeModal('del-modal')});document.body.appendChild(m);
}
deleteMessage=function(id){
  const key=conversationKey(),m=getConversation(key).find(x=>x.id===id);if(!m)return;
  ensureDelModal();const box=$('del-options');box.innerHTML='';
  const mine=m.from==='me',isGroup=String(key).startsWith('group:'),cloud=!!m.dbId&&!m.deletedAll;
  const add=(label,sub,mode,danger)=>{const b=document.createElement('button');b.className='del-opt'+(danger?' danger':'');b.innerHTML='<strong></strong><small></small>';b.querySelector('strong').textContent=label;b.querySelector('small').textContent=sub;b.onclick=()=>{closeModal('del-modal');doDelete(m,key,mode)};box.appendChild(b)};
  add('Delete for me','Removes it only from your chat','me');
  if(mine&&cloud&&!isGroup)add('Delete for '+convInfo(key).name,'They won\'t see it, you still do','them');
  if(mine&&cloud)add('Delete for everyone','Everyone sees "This message was deleted"','all',true);
  openModal('del-modal');
};
async function doDelete(m,key,mode){
  try{
    if(m.dbId){
      if(m.group){if(mode==='all'){const {error}=await sb.rpc('delete_group_message',{mid:m.dbId});if(error)throw error}else{appData.hiddenGroupMsgs=[...(appData.hiddenGroupMsgs||[]),m.dbId]}}
      else{let {error}=await sb.rpc('delete_message',{mid:m.dbId,mode});if(error&&mode==='all'){const u=await sb.from('messages').update({deleted_all:true,body:''}).eq('id',m.dbId);error=u.error}if(error)throw error}
    }
    const list=getConversation(key);
    if(mode==='all'&&m.dbId){m.type='text';m.text=SYS_DELETED;m.deletedAll=true;m.data=''}
    else if(mode==='them'){/* you keep your copy */}
    else appData.conversations[key]=list.filter(x=>x.id!==m.id);
    if(replyState&&replyState.id===m.id)cancelReply();
    saveData();restoreMessages();renderChatList($('chat-search')?.value||'');toast('Message deleted');
  }catch(e){toast(dbErr(e))}
}

/* ---------- CLOUD GROUPS ---------- */
let liveReady=false;
async function resolveUsernames(list){
  const names=[...new Set(list.map(x=>String(x).trim().replace(/^@/,'')).filter(Boolean))];
  if(!names.length)return {ids:[],missing:[]};
  const {data}=await sb.from('profiles').select(PROF_COLS).in('username',names);(data||[]).forEach(cacheProf);
  const found=new Set((data||[]).map(p=>p.username.toLowerCase()));
  return {ids:(data||[]).map(p=>p.id).filter(i=>i!==myId()),missing:names.filter(n=>!found.has(n.toLowerCase()))};
}
async function loadGroups(notify){
  if(!sb||!myId())return;
  // Only load groups the current user belongs to. The old unfiltered query exposed
  // every group's name in every inbox and could make group lists look duplicated.
  const {data:mine,error:memberError}=await sb.from('group_members').select('group_id').eq('user_id',myId());
  if(memberError){console.warn('group memberships:',memberError.message);return}
  const ids=[...new Set((mine||[]).map(x=>x.group_id).filter(Boolean))];
  if(!ids.length){appData.groups=(appData.groups||[]).filter(g=>!g.remote);saveData();renderFriends();renderChatList($('chat-search')?.value||'');return}
  const {data:rawGroups,error}=await sb.from('chat_groups').select('*').in('id',ids);
  if(error){console.warn('groups:',error.message);return}
  const byId=new Map((rawGroups||[]).map(g=>[g.id,g]));
  const gs=[...byId.values()];
  const {data:ms}=ids.length?await sb.from('group_members').select('group_id,user_id').in('group_id',ids):{data:[]};
  await fetchProfiles([...(ms||[]).map(m=>m.user_id),...(gs||[]).map(g=>g.owner_id)]);
  const remote=(gs||[]).map(g=>({id:g.id,name:g.name,avatar:g.avatar_url||'',owner:g.owner_id,remote:true,created:Date.parse(g.created_at),
    members:(ms||[]).filter(m=>m.group_id===g.id).map(m=>profById[m.user_id]&&profById[m.user_id].username).filter(Boolean)}));
  const before=new Set((appData.groups||[]).filter(g=>g.remote).map(g=>g.id));
  {const seen=new Set(remote.map(g=>g.id));appData.groups=[...remote,...(appData.groups||[]).filter(g=>!g.remote&&!seen.has(g.id))];}
  saveData();renderFriends();renderChatList($('chat-search')?.value||'');
  if(notify)remote.filter(g=>!before.has(g.id)&&g.owner!==myId()).forEach(g=>{toast('You were added to the group "'+g.name+'"');addNotification('message','You were added to the group "'+g.name+'".')});
}
function groupMsgLocal(r){
  const mine=r.sender_id===myId(),p=profById[r.sender_id],gone=!!r.deleted_all;
  return {id:'g-'+r.id,dbId:r.id,group:true,type:(!gone&&r.kind==='file')?'file':'text',text:gone?SYS_DELETED:(r.body||''),name:r.file_name,mime:r.file_mime,data:gone?'':r.file_url,
    created:Date.parse(r.created_at),from:mine?'me':'received',senderUsername:p?p.username:'',deletedAll:gone};
}
let lastGroupMsgId=0;
async function ingestGroupMsgs(rows,notify){
  if(!rows||!rows.length)return;
  await fetchProfiles(rows.map(r=>r.sender_id));
  if(!(appData.groups||[]).some(g=>rows.some(r=>r.group_id===g.id)))await loadGroups(false);
  const hid=new Set(appData.hiddenGroupMsgs||[]);let touched=false,fresh=null;
  rows.forEach(r=>{
    lastGroupMsgId=Math.max(lastGroupMsgId,r.id);if(hid.has(r.id))return;
    const g=(appData.groups||[]).find(x=>x.id===r.group_id);if(!g)return;
    const key='group:'+g.id,list=(appData.conversations[key]=appData.conversations[key]||[]);
    const idx=list.findIndex(m=>m.dbId===r.id&&m.group),msg=groupMsgLocal(r);
    if(idx>=0){if(list[idx].text!==msg.text){list[idx]=msg;touched=true}return}
    list.push(msg);touched=true;
    if(notify&&msg.from==='received'&&!msg.deletedAll)fresh={g:g.name,u:msg.senderUsername,t:msg.type==='file'?'📎 Attachment':msg.text,key};
  });
  if(!touched)return;
  Object.values(appData.conversations).forEach(l=>l.sort((a,b)=>a.created-b.created));
  saveData();renderChatList($('chat-search')?.value||'');
  if($('view-messages').classList.contains('active'))restoreMessages();
  if(fresh&&!($('view-messages').classList.contains('active')&&conversationKey()===fresh.key))toast(fresh.g+' · @'+fresh.u+': '+fresh.t.slice(0,50));
}
async function loadGroupMessages(){
  const {data,error}=await sb.from('group_messages').select('*').order('id',{ascending:false}).limit(500);
  if(error){console.warn('group msgs:',error.message);return}
  await ingestGroupMsgs((data||[]).reverse(),false);
}
function remoteGroupOf(key){const g=(appData.groups||[]).find(x=>'group:'+x.id===key);return g&&g.remote?g:null}
const _saveGroupV6=saveGroup;
saveGroup=async function(e){
  e.preventDefault();
  const name=$('group-name').value.trim();if(!name)return;
  const existing=editingGroupId&&(appData.groups||[]).find(x=>x.id===editingGroupId);
  if(existing&&!existing.remote)return _saveGroupV6(e);
  const f=$('group-photo').files?.[0];
  try{
    let avatar=null;
    if(f){if(f.size>5*1024*1024){toast('Choose a group photo under 5 MB');return}avatar=(await uploadMedia(f,'groups')).url}
    const {ids,missing}=await resolveUsernames($('group-members').value.split(','));
    let gid;
    if(existing){
      if(existing.owner!==myId()){toast('Only the group owner can edit this group.');return}
      const patch={name};if(avatar)patch.avatar_url=avatar;
      const {error}=await sb.from('chat_groups').update(patch).eq('id',existing.id);if(error)throw error;gid=existing.id;
    }else{
      const {data,error}=await sb.from('chat_groups').insert({name,avatar_url:avatar,owner_id:myId()}).select().single();if(error)throw error;gid=data.id;
    }
    if(ids.length){const {error}=await sb.from('group_members').upsert(ids.map(u=>({group_id:gid,user_id:u})),{onConflict:'group_id,user_id',ignoreDuplicates:true});if(error)throw error}
    await loadGroups(false);
    appData.activeConversation='group:'+gid;saveData();openConversation('group:'+gid);
    closeModal('group-modal');editingGroupId=null;
    toast((existing?'Group updated':'Group created')+(missing.length?' · not found: '+missing.map(x=>'@'+x).join(', '):''));
  }catch(err){toast(dbErr(err))}
};
const _addGroupMembersV6=addGroupMembers;
addGroupMembers=async function(){
  const g=remoteGroupOf(conversationKey());if(!g)return _addGroupMembersV6();
  if(g.owner!==myId()){toast('Only the group owner can add people.');return}
  const {ids,missing}=await resolveUsernames($('group-add-members').value.split(','));
  if(ids.length){const {error}=await sb.from('group_members').upsert(ids.map(u=>({group_id:g.id,user_id:u})),{onConflict:'group_id,user_id',ignoreDuplicates:true});if(error){toast(dbErr(error));return}}
  await loadGroups(false);closeModal('group-member-modal');
  toast(ids.length?'People added — they can see the group now':(missing.length?'Not found: '+missing.map(x=>'@'+x).join(', '):'Nobody to add'));
};
const _sendMessageV7=sendMessage;
sendMessage=async function(){
  const key=conversationKey(),g=remoteGroupOf(key);
  if(!g)return _sendMessageV7();
  const input=$('dm-input'),text=input.value.trim();if(!text)return;
  const {data,error}=await sb.from('group_messages').insert({group_id:g.id,sender_id:myId(),kind:'text',body:text}).select().single();
  if(error){toast(dbErr(error));return}
  input.value='';cancelReply();lastGroupMsgId=Math.max(lastGroupMsgId,data.id);
  getConversation(key).push(groupMsgLocal(data));saveData();restoreMessages();renderChatList();
  if(chatAIEnabled(key))setTimeout(()=>sendLocalChatAIReply(text),300);
};
const _sendAttachmentV7=sendAttachment;
sendAttachment=async function(input){
  const key=conversationKey(),g=remoteGroupOf(key);
  if(!g)return _sendAttachmentV7(input);
  const file=input.files?.[0];if(!file)return;
  if(file.size>20*1024*1024){toast('Attachments can be up to 20 MB.');input.value='';return}
  try{
    toast('Sending…');const up=await uploadMedia(file,'chat');
    const {data,error}=await sb.from('group_messages').insert({group_id:g.id,sender_id:myId(),kind:'file',file_url:up.url,file_name:file.name,file_mime:file.type||'application/octet-stream'}).select().single();
    if(error)throw error;
    lastGroupMsgId=Math.max(lastGroupMsgId,data.id);getConversation(key).push(groupMsgLocal(data));saveData();restoreMessages();renderChatList();
  }catch(e){toast(dbErr(e))}
  input.value='';
};

/* ---------- LIVE: realtime channels + polling safety net ---------- */
let liveChan=null,livePoll=null,pollTick=0,feedTimer=null;
function soonFeed(){clearTimeout(feedTimer);feedTimer=setTimeout(()=>{loadNetworkFeed()},1200)}
async function onFollowChange(){
  const before=new Set(appData.followers||[]);
  await loadFollows();
  (appData.followers||[]).filter(u=>!before.has(u)).forEach(u=>{if(liveReady){toast('@'+u+' started following you');addNotification('follow','@'+u+' started following you.')}});
  if($('view-friends').classList.contains('active'))renderFriends();
}
startMessaging=function(){
  clearInterval(livePoll);liveReady=false;
  if(liveChan){try{sb.removeChannel(liveChan)}catch(e){}liveChan=null}
  const me=myId(),pg=(table,event,filter,fn)=>[ 'postgres_changes',Object.assign({event,schema:'public',table},filter?{filter}:{}),fn];
  try{
    let ch=sb.channel('live-'+me);
    [pg('messages','INSERT','recipient_id=eq.'+me,pl=>ingestMessages([pl.new],true)),
     pg('messages','UPDATE','recipient_id=eq.'+me,pl=>ingestMessages([pl.new],false)),
     pg('messages','UPDATE','sender_id=eq.'+me,pl=>ingestMessages([pl.new],false)),
     pg('follows','*','following_id=eq.'+me,onFollowChange),
     pg('group_members','INSERT','user_id=eq.'+me,()=>loadGroups(true)),
     pg('group_messages','INSERT',null,pl=>ingestGroupMsgs([pl.new],true)),
     pg('group_messages','UPDATE',null,pl=>ingestGroupMsgs([pl.new],false)),
     pg('posts','INSERT',null,soonFeed),pg('stories','INSERT',null,soonFeed)
    ].forEach(([t,o,f])=>{ch=ch.on(t,o,f)});
    liveChan=ch.subscribe();
  }catch(e){console.warn('realtime:',e)}
  setTimeout(()=>{liveReady=true},3000);
  livePoll=setInterval(async()=>{
    if(document.hidden||!currentUser)return;pollTick++;
    const {data}=await sb.from('messages').select('*').order('id',{ascending:false}).limit(100);ingestMessages((data||[]).reverse(),true);
    const g=await sb.from('group_messages').select('*').order('id',{ascending:false}).limit(150);ingestGroupMsgs((g.data||[]).reverse(),true);
    if(pollTick%3===0){onFollowChange();loadGroups(true)}
    if(pollTick%5===0)loadNetworkFeed();
  },6000);
};

/* ---------- followers / following lists (tap the numbers on any profile) ---------- */
function ensureFlModal(){
  if($('fl-modal'))return;
  const m=document.createElement('div');m.id='fl-modal';m.className='modal-overlay';
  m.innerHTML='<div class="modal-body" style="max-width:440px"><div class="modal-header"><h3 id="fl-title">Friends</h3><button class="post-delete-btn" onclick="closeModal(\'fl-modal\')" aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div><div id="fl-list" style="max-height:60vh;overflow:auto"></div></div>';
  m.addEventListener('click',e=>{if(e.target===m)closeModal('fl-modal')});document.body.appendChild(m);
}
async function showFriendsOf(userId,kind,username){
  ensureFlModal();$('fl-title').textContent='@'+username+' · '+(kind==='followers'?'Followers':'Following');
  const box=$('fl-list');box.innerHTML='<p class="muted-line">Loading…</p>';openModal('fl-modal');
  const q=kind==='followers'?sb.from('follows').select('follower_id').eq('following_id',userId):sb.from('follows').select('following_id').eq('follower_id',userId);
  const {data,error}=await q;if(error){box.innerHTML='<p class="muted-line">'+safeText(dbErr(error))+'</p>';return}
  const ids=(data||[]).map(r=>r.follower_id||r.following_id);
  const list=await fetchProfiles(ids);box.innerHTML='';
  if(!list.length){box.innerHTML='<p class="muted-line">Nobody here yet.</p>';return}
  list.forEach(p=>{
    const mine=p.id===myId(),f=(appData.following||[]).some(u=>u.toLowerCase()===p.username.toLowerCase());
    const row=document.createElement('div');row.className='person-row';
    row.innerHTML='<img class="avatar" style="cursor:pointer" alt=""><div class="person-info"><strong></strong><small></small></div><div class="person-actions"></div>';
    const img=row.querySelector('img');img.src=avatarOf(p);img.onclick=()=>{closeModal('fl-modal');openProfile(p.username)};
    row.querySelector('strong').textContent=p.name||p.username;row.querySelector('small').textContent='@'+p.username;
    if(!mine){const b=document.createElement('button');b.className='btn btn-secondary follow-toggle';b.dataset.user=p.username;b.textContent=f?'Following':'Follow';
      b.onclick=async()=>{await toggleFollow(p.username,b);b.textContent=(appData.following||[]).some(u=>u.toLowerCase()===p.username.toLowerCase())?'Following':'Follow'};row.querySelector('.person-actions').appendChild(b)}
    box.appendChild(row);
  });
}
const _showUserProfileV7=showUserProfile;
showUserProfile=async function(u,push){
  await _showUserProfileV7(u,push);
  const p=profByName[String(u||'').replace(/^@/,'').toLowerCase()];
  const spans=document.querySelectorAll('#view-userprofile .profile-stats span');
  if(p&&spans.length>=3&&$('view-userprofile').classList.contains('active')){
    [[1,'followers'],[2,'following']].forEach(([i,k])=>{spans[i].style.cursor='pointer';spans[i].title='See list';spans[i].onclick=()=>showFriendsOf(p.id,k,p.username)});
  }
};
// own profile numbers also open real lists
window.showFollowList=function(which){showFriendsOf(myId(),which,myName())};
const _switchViewV7=switchView;
switchView=function(viewId,u){
  _switchViewV7(viewId,u);
  if(viewId==='friends'&&sb&&currentUser){loadFollows();loadGroups(false)}
  if(viewId==='streaks')loadStreaks();
  if(viewId==='feed')loadNetworkFeed();
};

/* ---------- shared home feed: posts + stories from everyone you're allowed to see ---------- */
let netPosts=[];
loadNetworkFeed=async function(){
  if(!sb||!currentUser)return;const me=myId(),feed=$('feed-posts');if(!feed)return;
  let box=$('network-feed');if(!box){box=document.createElement('div');box.id='network-feed';feed.parentNode.insertBefore(box,feed)}
  const [pr,sr]=await Promise.all([
    sb.from('posts').select('*').neq('user_id',me).order('created_at',{ascending:false}).limit(40),
    sb.from('stories').select('*').neq('user_id',me).gt('expires_at',new Date().toISOString()).order('created_at',{ascending:true})]);
  if(pr.error){console.warn('feed:',pr.error.message);return}
  netPosts=pr.data||[];const stories=sr.data||[];
  await fetchProfiles([...netPosts.map(p=>p.user_id),...stories.map(s=>s.user_id)]);
  /* stories strip: one ring per person, friends first */
  const strip=$('stories-strip');strip.querySelectorAll('.net-story').forEach(x=>x.remove());
  const groups={};stories.forEach(s=>{(groups[s.user_id]=groups[s.user_id]||[]).push(s)});
  const fol=new Set((appData.following||[]).map(u=>u.toLowerCase()));
  Object.keys(groups).sort((a,b)=>(fol.has((profById[b]||{}).username?.toLowerCase())-fol.has((profById[a]||{}).username?.toLowerCase()))).forEach(uid=>{
    const p=profById[uid];if(!p)return;
    const b=document.createElement('button');b.className='story net-story';b.innerHTML='<div class="story-ring"><img alt=""></div><span class="story-name"></span>';
    b.querySelector('img').src=avatarOf(p);b.querySelector('.story-name').textContent=p.username;
    b.onclick=()=>openStories(groups[uid].map(s=>({id:s.id,url:s.media_url,type:s.media_type,caption:s.caption,created:Date.parse(s.created_at)})),0,{id:uid,username:p.username,avatar:avatarOf(p),mine:false});
    strip.appendChild(b)});
  /* likes + comment counts */
  const ids=netPosts.map(p=>p.id);let likes=[],cmts=[];
  if(ids.length){const [l,c]=await Promise.all([sb.from('post_likes').select('post_id,user_id').in('post_id',ids),sb.from('post_comments').select('post_id').in('post_id',ids)]);likes=l.data||[];cmts=c.data||[]}
  box.innerHTML='';
  if(!netPosts.length)box.innerHTML='<div class="card empty-state"><i class="fa-regular fa-image" style="font-size:2rem;margin-bottom:8px"></i><p>No posts from other people yet. When someone posts, it appears here instantly.</p></div>';
  netPosts.forEach(po=>{
    const p=profById[po.user_id];if(!p)return;
    let n=likes.filter(l=>l.post_id===po.id).length,liked=likes.some(l=>l.post_id===po.id&&l.user_id===me),cc=cmts.filter(c=>c.post_id===po.id).length;
    const card=document.createElement('article');card.className='post-card card';
    card.innerHTML='<div class="post-header"><div class="post-user"><img class="avatar" style="cursor:pointer" alt=""><div><strong style="cursor:pointer"></strong><div class="net-time" style="font-size:.75rem;color:var(--text-muted)"></div></div></div></div><div class="post-media-container"></div><div class="post-actions"><i class="fa-heart"></i><span class="lk-n"></span><i class="fa-regular fa-comment" style="margin-left:14px"></i><span class="cm-n"></span></div><p class="post-caption" style="margin-top:6px"></p><div class="net-comments" style="display:none"></div>';
    const av=card.querySelector('.avatar');av.src=avatarOf(p);av.onclick=()=>openProfile(p.username);
    const nm=card.querySelector('strong');nm.textContent='@'+p.username;nm.onclick=()=>openProfile(p.username);
    card.querySelector('.net-time').textContent=timeAgo(Date.parse(po.created_at));
    if(po.video_code)card.querySelector('.post-user div').appendChild(idTag(po.video_code));
    const mh=card.querySelector('.post-media-container'),el=document.createElement(po.media_type==='video'?'video':'img');el.className='post-media';el.src=po.media_url;
    if(po.media_type==='video'){el.controls=true;el.playsInline=true;el.preload='metadata'}else{el.style.cursor='zoom-in';el.onclick=()=>openLightbox(po.media_url,'image')}
    mh.appendChild(el);card.querySelector('.post-caption').textContent=po.caption||'';
    const heart=card.querySelector('.post-actions .fa-heart'),ln=card.querySelector('.lk-n'),cn=card.querySelector('.cm-n');
    const paint=()=>{heart.className=(liked?'fa-solid':'fa-regular')+' fa-heart'+(liked?' liked':'');ln.textContent=' '+n;cn.textContent=' '+cc};paint();
    heart.onclick=async()=>{liked=!liked;n+=liked?1:-1;paint();
      const {error}=liked?await sb.from('post_likes').insert({post_id:po.id,user_id:me}):await sb.from('post_likes').delete().eq('post_id',po.id).eq('user_id',me);
      if(error){liked=!liked;n+=liked?1:-1;paint();toast(dbErr(error))}};
    const cbox=card.querySelector('.net-comments');
    const loadC=async()=>{const {data}=await sb.from('post_comments').select('*').eq('post_id',po.id).order('id',{ascending:true}).limit(50);
      const ps=await fetchProfiles((data||[]).map(c=>c.user_id));cc=(data||[]).length;paint();
      cbox.innerHTML='<div class="nc-list"></div><form class="cmt-form"><input class="form-control" maxlength="500" placeholder="Add a comment..."><button class="btn" type="submit">Post</button></form>';
      const lst=cbox.querySelector('.nc-list');
      (data||[]).forEach(c=>{const r=document.createElement('div');r.className='comment-row';const s=document.createElement('strong');s.textContent='@'+((profById[c.user_id]||{}).username||'user')+' ';r.append(s,document.createTextNode(c.body));
        if(c.user_id===me||po.user_id===me){const d=document.createElement('button');d.className='small-action';d.innerHTML='<i class="fa-solid fa-trash"></i>';d.onclick=async()=>{await sb.from('post_comments').delete().eq('id',c.id);loadC()};r.appendChild(d)}lst.appendChild(r)});
      cbox.querySelector('form').onsubmit=async ev=>{ev.preventDefault();const inp=ev.target.querySelector('input'),t=inp.value.trim();if(!t)return;
        const {error}=await sb.from('post_comments').insert({post_id:po.id,user_id:me,body:t});if(error){toast(dbErr(error));return}inp.value='';loadC()}};
    card.querySelector('.fa-comment').onclick=()=>{const open=cbox.style.display==='none';cbox.style.display=open?'block':'none';if(open)loadC()};
    card.dataset.pid=po.id;card._bump=(a,b)=>{n=Math.max(0,n+a);cc=Math.max(0,cc+b);paint()};card._reload=loadC;
    box.appendChild(card);
  });
  reelSignature='';
};
const _reelListV7=reelList;
reelList=function(){
  const others=(netPosts||[]).filter(p=>p.media_type==='video'&&profById[p.user_id]).map(p=>({title:p.caption||'Video',user:profById[p.user_id].username,src:p.media_url,avatar:avatarOf(profById[p.user_id]),mine:false,key:'n:'+p.id,created:Date.parse(p.created_at)}));
  return [..._reelListV7(),...others].sort((a,b)=>(b.created||0)-(a.created||0));
};
const viewedOnce=new Set();
document.addEventListener('play',ev=>{
  const v=ev.target,card=v&&v.closest&&v.closest('.reel-card'),key=card&&card.dataset.key;
  if(key&&key.startsWith('n:')&&!viewedOnce.has(key)){viewedOnce.add(key);sb.rpc('record_video_view',{v:key.slice(2)}).then(()=>{},()=>{})}
},true);
const _ensureReelsV7=ensureReels;
ensureReels=function(){const sig=netPosts.map(p=>p.id).join(',');if(window.__netSig!==sig){window.__netSig=sig;reelSignature=''}_ensureReelsV7()};
// feed videos from other people count as a view when played
document.addEventListener('play',ev=>{const v=ev.target;if(v&&v.closest&&v.closest('#network-feed')){const po=netPosts.find(p=>p.media_url===v.src);if(po&&!viewedOnce.has('n:'+po.id)){viewedOnce.add('n:'+po.id);sb.rpc('record_video_view',{v:po.id}).then(()=>{},()=>{})}}},true);

/* ---------- STORY PLAYER (glass / transparent) — no comments, owner sees viewers ---------- */
let sv={list:[],i:0,owner:null,elapsed:0,dur:5000,paused:false,raf:0,last:0,sheet:false};
function ensureSV(){
  if($('sv2'))return;
  const d=document.createElement('div');d.id='sv2';d.className='sv2';
  d.innerHTML='<div class="sv-card"><div class="sv-bars"></div><div class="sv-head"><img class="sv-av" alt=""><div class="sv-who"><b></b><small></small></div><button class="sv-btn sv-del" title="Delete story"><i class="fa-solid fa-trash"></i></button><button class="sv-btn sv-x" title="Close"><i class="fa-solid fa-xmark"></i></button></div><div class="sv-media"></div><div class="sv-tap sv-prev"></div><div class="sv-tap sv-next"></div><div class="sv-cap"></div><div class="sv-foot"><button class="sv-views"><i class="fa-regular fa-eye"></i> <span>0</span> viewers</button></div><div class="sv-sheet"><div class="sv-sheet-head"><strong>Viewed by</strong><button class="sv-btn sv-sheet-x"><i class="fa-solid fa-xmark"></i></button></div><div class="sv-sheet-list"></div></div></div>';
  document.body.appendChild(d);
  d.addEventListener('click',e=>{if(e.target===d)closeStory()});
  d.querySelector('.sv-x').onclick=closeStory;
  d.querySelector('.sv-prev').onclick=()=>stepStory(-1);d.querySelector('.sv-next').onclick=()=>stepStory(1);
  ['mousedown','touchstart'].forEach(ev=>d.querySelector('.sv-card').addEventListener(ev,e=>{if(e.target.closest('.sv-tap,.sv-media'))sv.paused=true},{passive:true}));
  ['mouseup','touchend','mouseleave'].forEach(ev=>d.querySelector('.sv-card').addEventListener(ev,()=>{if(!sv.sheet)sv.paused=false}));
  d.querySelector('.sv-views').onclick=openViewers;
  d.querySelector('.sv-sheet-x').onclick=()=>{d.querySelector('.sv-sheet').classList.remove('open');sv.sheet=false;sv.paused=false};
  d.querySelector('.sv-del').onclick=deleteStoryNow;
  document.addEventListener('keydown',e=>{if(!d.classList.contains('open'))return;if(e.key==='ArrowRight')stepStory(1);if(e.key==='ArrowLeft')stepStory(-1)});
}
function openStories(list,idx,owner){
  if(!list||!list.length)return;ensureSV();
  sv={list,i:idx||0,owner,elapsed:0,dur:5000,paused:false,raf:0,last:0,sheet:false};
  const d=$('sv2');d.classList.add('open');d.querySelector('.sv-sheet').classList.remove('open');
  d.querySelector('.sv-av').src=owner.avatar||makeAvatar(owner.username);
  d.querySelector('.sv-who b').textContent='@'+owner.username;
  d.querySelector('.sv-del').style.display=owner.mine?'inline-flex':'none';
  d.querySelector('.sv-views').style.display=owner.mine?'inline-flex':'none';
  const bars=d.querySelector('.sv-bars');bars.innerHTML=list.map(()=>'<i><b></b></i>').join('');
  showStoryAt(sv.i);cancelAnimationFrame(sv.raf);sv.last=performance.now();sv.raf=requestAnimationFrame(storyTick);
}
function showStoryAt(i){
  const d=$('sv2'),s=sv.list[i];if(!s){closeStory();return}
  sv.i=i;sv.elapsed=0;sv.dur=5000;
  const m=d.querySelector('.sv-media');m.innerHTML='';
  const el=document.createElement(s.type==='video'?'video':'img');el.src=s.url;
  if(s.type==='video'){el.playsInline=true;el.autoplay=true;el.muted=false;el.onloadedmetadata=()=>{sv.dur=(el.duration||8)*1000};el.onended=()=>stepStory(1);el.play().catch(()=>{el.muted=true;el.play().catch(()=>{})})}
  m.appendChild(el);
  d.querySelector('.sv-cap').textContent=s.caption||'';d.querySelector('.sv-cap').style.display=s.caption?'block':'none';
  d.querySelector('.sv-who small').textContent=timeAgo(s.created);
  d.querySelectorAll('.sv-bars i').forEach((b,j)=>{b.firstChild.style.width=j<i?'100%':'0%'});
  if(!sv.owner.mine&&s.id)sb.rpc('record_story_view',{s:s.id}).then(()=>{},()=>{});
  if(sv.owner.mine&&s.id)sb.from('story_views').select('*',{count:'exact',head:true}).eq('story_id',s.id).then(({count})=>{d.querySelector('.sv-views span').textContent=count||0});
}
function storyTick(now){
  const d=$('sv2');if(!d||!d.classList.contains('open'))return;
  const dt=now-sv.last;sv.last=now;
  const vid=d.querySelector('.sv-media video'),s=sv.list[sv.i];
  if(vid){if(sv.paused&&!vid.paused)vid.pause();if(!sv.paused&&vid.paused&&!vid.ended)vid.play().catch(()=>{});sv.elapsed=vid.currentTime*1000;sv.dur=(vid.duration||8)*1000}
  else if(!sv.paused){sv.elapsed+=dt;if(sv.elapsed>=sv.dur){stepStory(1);sv.raf=requestAnimationFrame(storyTick);return}}
  const bar=d.querySelectorAll('.sv-bars i')[sv.i];if(bar&&s)bar.firstChild.style.width=Math.min(100,sv.elapsed/sv.dur*100)+'%';
  sv.raf=requestAnimationFrame(storyTick);
}
function stepStory(dir){const n=sv.i+dir;if(n<0){showStoryAt(0);return}if(n>=sv.list.length){closeStory();return}showStoryAt(n)}
closeStory=function(){const d=$('sv2');if(!d)return;cancelAnimationFrame(sv.raf);d.classList.remove('open');d.querySelector('.sv-media').innerHTML='';sv.sheet=false};
async function openViewers(){
  const d=$('sv2'),s=sv.list[sv.i];if(!s||!s.id)return;sv.sheet=true;sv.paused=true;
  const sheet=d.querySelector('.sv-sheet'),list=d.querySelector('.sv-sheet-list');sheet.classList.add('open');list.innerHTML='<p class="muted-line">Loading…</p>';
  const {data,error}=await sb.from('story_views').select('viewer_id,created_at').eq('story_id',s.id).order('created_at',{ascending:false});
  if(error){list.innerHTML='<p class="muted-line">'+safeText(dbErr(error))+'</p>';return}
  const ps=await fetchProfiles((data||[]).map(v=>v.viewer_id));list.innerHTML='';d.querySelector('.sv-views span').textContent=(data||[]).length;
  if(!(data||[]).length){list.innerHTML='<p class="muted-line">No viewers yet.</p>';return}
  (data||[]).forEach(v=>{const p=profById[v.viewer_id];if(!p)return;const r=document.createElement('div');r.className='sv-viewer';r.innerHTML='<img alt=""><div><b></b><small></small></div>';
    r.querySelector('img').src=avatarOf(p);r.querySelector('b').textContent=p.name||p.username;r.querySelector('small').textContent='@'+p.username+' · '+timeAgo(Date.parse(v.created_at));
    r.onclick=()=>{closeStory();openProfile(p.username)};list.appendChild(r)});
}
function deleteStoryNow(){
  const s=sv.list[sv.i];if(!s)return;sv.paused=true;
  confirmBox('Delete this story?','It will be removed for everyone.','Delete',async()=>{
    if(s.id){const {error}=await sb.from('stories').delete().eq('id',s.id);if(error){toast(dbErr(error));sv.paused=false;return}}
    appData.stories=(appData.stories||[]).filter(x=>x.dbId!==s.id);saveData();renderStories();
    sv.list.splice(sv.i,1);toast('Story deleted');
    if(!sv.list.length){closeStory();return}
    $('sv2').querySelector('.sv-bars').innerHTML=sv.list.map(()=>'<i><b></b></i>').join('');showStoryAt(Math.min(sv.i,sv.list.length-1));sv.paused=false;
  });
}
viewStory=function(name,media,caption,type,storyId){
  const me={id:myId(),username:myName(),avatar:/^https?:/.test(appData.profile.avatar||'')?appData.profile.avatar:(appData.profile.avatar||makeAvatar(myName())),mine:true};
  const mine=(appData.stories||[]).filter(s=>s.remote).slice().sort((a,b)=>a.created-b.created);
  if(storyId!=null){const idx=mine.findIndex(s=>String(s.id)===String(storyId));
    if(idx>=0){openStories(mine.map(s=>({id:s.dbId,url:s.media,type:s.type,caption:s.caption,created:s.created})),idx,me);return}}
  openStories([{id:null,url:media,type:type||'image',caption:caption||'',created:Date.now()}],0,{username:String(name||'').replace(/^@/,''),avatar:'',mine:false});
};
// other people's profile page: open all their stories in the new player
const _sup2=showUserProfile;
showUserProfile=async function(u,push){
  await _sup2(u,push);
  const p=profByName[String(u||'').replace(/^@/,'').toLowerCase()];const sb2=document.querySelector('#view-userprofile .up-stories');
  if(!p||!sb2)return;
  const {data}=await sb.from('stories').select('*').eq('user_id',p.id).gt('expires_at',new Date().toISOString()).order('created_at',{ascending:true});
  const list=(data||[]).map(s=>({id:s.id,url:s.media_url,type:s.media_type,caption:s.caption,created:Date.parse(s.created_at)}));
  sb2.querySelectorAll('.story').forEach(b=>{b.onclick=()=>openStories(list,0,{id:p.id,username:p.username,avatar:avatarOf(p),mine:false})});
};

/* ---------- STREAKS (post / reel / story every day) ---------- */
const STREAK_STEPS=[3,7,14,30,60,100,365];
const dayKey=d=>{d=new Date(d);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
function calcStreak(daySet,now){
  const one=86400000,today=new Date(now||Date.now());today.setHours(12,0,0,0);
  let cur=0,t=today.getTime();
  if(!daySet.has(dayKey(t)))t-=one;                     // today not posted yet: streak is still alive until midnight
  while(daySet.has(dayKey(t))){cur++;t-=one}
  const days=[...daySet].sort();let best=0,run=0,prev=null;
  days.forEach(k=>{const dt=new Date(k+'T12:00:00').getTime();run=(prev!==null&&Math.round((dt-prev)/one)===1)?run+1:1;prev=dt;best=Math.max(best,run)});
  return {cur,best,total:days.length,doneToday:daySet.has(dayKey(today.getTime()))};
}
function streakEmoji(n){return n>=100?'💎':n>=30?'👑':n>=7?'⚡':n>=3?'🔥':'✨'}
function emojiRain(list,count,spread){
  if(document.body.classList.contains('reduce-motion'))return;
  let box=$('emoji-rain');if(!box){box=document.createElement('div');box.id='emoji-rain';document.body.appendChild(box)}
  for(let i=0;i<count;i++)setTimeout(()=>{
    const s=document.createElement('span');s.className='rain-e';s.textContent=list[Math.floor(Math.random()*list.length)];
    s.style.left=(Math.random()*100)+'vw';s.style.fontSize=(18+Math.random()*26)+'px';s.style.animationDuration=(2.4+Math.random()*2.4)+'s';
    s.style.setProperty('--sway',(Math.random()*80-40)+'px');box.appendChild(s);setTimeout(()=>s.remove(),5200)},i*(spread||90));
}
let streakTimer=null;
async function loadStreaks(){
  const pane=$('view-streaks');pane.innerHTML='<div class="card empty-state">Loading streaks…</div>';
  const [a,b]=await Promise.all([sb.from('posts').select('created_at').eq('user_id',myId()).limit(3000),sb.from('stories').select('created_at').eq('user_id',myId()).limit(3000)]);
  const days=new Set([...(a.data||[]),...(b.data||[])].map(r=>dayKey(r.created_at)));
  const st=calcStreak(days),next=STREAK_STEPS.find(x=>x>st.cur)||st.cur+100,prevM=[0,...STREAK_STEPS].filter(x=>x<=st.cur).pop();
  const em=streakEmoji(st.cur),week=[];
  for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);week.push({k:dayKey(d),l:d.toLocaleDateString([],{weekday:'short'}).slice(0,3),today:i===0})}
  pane.innerHTML='<div class="topbar"><h2>Streaks</h2></div>'+
   '<div class="card streak-hero"><div class="flame '+(st.cur?'lit':'')+'">'+(st.cur?em:userEmoji())+'</div><div class="streak-num">'+st.cur+'</div><div class="streak-lbl">day'+(st.cur===1?'':'s')+' streak</div>'+
   '<p class="muted-line" style="margin-top:8px">'+(st.cur===0?'Post a photo, reel or story today to start your streak! 🔥':(st.doneToday?'You\'re on fire — today is done! Come back tomorrow to keep it going.':'Post or add a story <b>today</b> to keep your streak alive!'))+'</p>'+
   '<div class="streak-week">'+week.map(w=>'<div class="sw-day'+(days.has(w.k)?' on':'')+(w.today?' today':'')+'"><span>'+w.l+'</span><b>'+(days.has(w.k)?'🔥':'·')+'</b></div>').join('')+'</div>'+
   '<div class="req-row" style="margin-top:18px;text-align:left"><div class="req-top"><span>Next milestone '+streakEmoji(next)+'</span><span>'+st.cur+' / '+next+' days</span></div><div class="req-bar"><i style="width:'+Math.min(100,(st.cur-prevM)/(next-prevM)*100)+'%"></i></div></div></div>'+
   '<div class="dash-grid"><div class="dash-tile"><i class="fa-solid fa-fire"></i><strong>'+st.cur+'</strong><span>Current streak</span></div><div class="dash-tile"><i class="fa-solid fa-trophy"></i><strong>'+st.best+'</strong><span>Best streak</span></div><div class="dash-tile"><i class="fa-solid fa-calendar-check"></i><strong>'+st.total+'</strong><span>Active days</span></div></div>'+
   '<div class="card"><h3>How streaks work</h3><p class="muted-line" style="margin-top:6px">Post a photo, video, reel or story at least once every day. Miss a whole day and your streak goes back to 0. Milestones: 3 🔥 · 7 ⚡ · 30 👑 · 100 💎.</p><button class="btn" style="margin-top:12px" onclick="openModal(\'create-post-modal\')"><i class="fa-solid fa-plus"></i> Post now</button></div>';
  emojiRain([em,'🔥','✨'],st.cur?26:6,120);
  clearInterval(streakTimer);
  streakTimer=setInterval(()=>{if(!$('view-streaks').classList.contains('active')){clearInterval(streakTimer);return}emojiRain(st.cur?[em,'🔥','✨','⭐']:[userEmoji(),'💤'],1)},650);
}
(function addStreaksUI(){
  NovaRouter.paths.streaks='/streaks';RESERVED.push('streaks');
  const nav=document.querySelector('.nav-links');
  if(nav&&!nav.querySelector('[data-streaks]')){const a=document.createElement('a');a.className='nav-item';a.dataset.streaks='1';a.setAttribute('onclick',"switchView('streaks')");a.innerHTML='<i class="fa-solid fa-fire"></i> Streaks';
    const saved=[...nav.children].find(x=>(x.getAttribute('onclick')||'').includes("'saved'"));nav.insertBefore(a,saved?saved.nextSibling:null)}
  const mc=document.querySelector('.main-content');if(mc&&!$('view-streaks')){const p=document.createElement('div');p.id='view-streaks';p.className='view-pane';mc.appendChild(p)}
})();
// celebrate when a post / story is published
['publishPost','publishStory'].forEach(fn=>{
  const orig=window[fn];
  window[fn]=async function(e){const bp=(appData.posts||[]).length,bs=(appData.stories||[]).length;await orig(e);
    if((appData.posts||[]).length>bp||(appData.stories||[]).length>bs){emojiRain(['🔥','✨','🎉','⭐'],22,70);toast('🔥 Streak updated! Open Streaks to see it.')}};
});

/* ---------- boot: load cloud groups, group messages and the shared feed ---------- */
const _bootAppV7=bootApp;
bootApp=function(user){
  lastGroupMsgId=0;sv.list=[];closeStory();closeLightbox();
  _bootAppV7(user);
  if(!sb||!user)return;
  setTimeout(async()=>{try{await loadGroups(false);await loadGroupMessages();loadNetworkFeed()}catch(e){console.warn('v7 boot:',e)}},1800);
};
