/* Socio v9: shared Supabase messaging, groups and stories.
   Requires the Supabase Auth session and the SQL migration shipped with this project. */
(function(){
  'use strict';
  const v9State={channels:[],loading:false,storyLoading:false};
  const cleanU=x=>String(x||'').trim().replace(/^@/,'').toLowerCase();
  const uid=()=>currentUser&&currentUser.id;
  const requireSession=()=>{if(!sb||!uid()){toast('Please sign in to use shared messaging.');return false}return true};
  const dbError=e=>{console.error('Socio v9:',e);toast((e&&e.message)||'Could not sync with Supabase. Check your SQL setup and permissions.')};
  const SYSDEL='🚫 This message was deleted';
  const senderName=id=>{const p=(typeof profById!=='undefined'&&profById[id])||(NOVA_PEOPLE||[]).find(x=>x.id===id);return p?p.username:''};
  const asDM=row=>{const mine=row.sender_id===uid(),gone=!!row.deleted_all;return {id:'db-'+row.id,dbId:row.id,type:(!gone&&row.kind==='file')?'file':'text',text:gone?SYSDEL:(row.body||''),name:row.file_name||'',mime:row.file_mime||'',data:gone?'':(row.file_url||''),created:new Date(row.created_at).getTime(),from:mine?'me':'received',replyTo:row.reply_to||undefined,deletedAll:gone,hidden:mine?!!row.hidden_for_sender:!!row.hidden_for_recipient}};
  const asGroup=row=>{const gone=!!row.deleted_all;return {id:'g-'+row.id,dbId:row.id,group:true,type:(!gone&&row.kind==='file')?'file':'text',text:gone?SYSDEL:(row.body||''),name:row.file_name||'',mime:row.file_mime||'',data:gone?'':(row.file_url||''),created:new Date(row.created_at).getTime(),from:row.sender_id===uid()?'me':'received',senderUsername:senderName(row.sender_id),deletedAll:gone,hidden:(appData.hiddenGroupMsgs||[]).includes(row.id)}};
  function setConversation(key,items){appData.conversations=appData.conversations||{};appData.conversations[key]=items; if(key===conversationKey())restoreMessages();renderChatList(document.getElementById('chat-search')?.value||'')}
  async function ensureProfile(){
    if(!requireSession())return null;
    const un=usernameOf(currentUser);
    const meta=currentUser.user_metadata||{};
    const row={id:uid(),username:un,name:appData.profile.name||meta.name||un,bio:appData.profile.bio||'',updated_at:new Date().toISOString()};
    const {data,error}=await sb.from('profiles').upsert(row,{onConflict:'id'}).select().single();
    if(error)throw error;return data;
  }
  async function findUsers(names){
    const wanted=[...new Set(names.map(cleanU).filter(x=>x&&x!==cleanU(usernameOf(currentUser))))];
    if(!wanted.length)return [];
    const {data,error}=await sb.from('profiles').select('id,username,name,avatar_url').in('username',wanted);
    if(error)throw error;
    const found=new Set((data||[]).map(x=>cleanU(x.username)));
    const missing=wanted.filter(x=>!found.has(x));
    if(missing.length)throw new Error('User not found: @'+missing.join(', @')+'. Ask them to sign in once first.');
    return data||[];
  }
  async function loadGroups(){
    if(!requireSession())return;
    const {data:members,error}=await sb.from('group_members').select('group_id').eq('user_id',uid());
    if(error)throw error;
    const ids=[...new Set((members||[]).map(x=>x.group_id))];
    if(!ids.length){appData.groups=[];renderChatList();return}
    const {data:groups,error:ge}=await sb.from('chat_groups').select('id,name,avatar_url,owner_id,created_at').in('id',ids);
    if(ge)throw ge;
    appData.groups=(groups||[]).map(g=>{const prev=(appData.groups||[]).find(x=>x.id===g.id)||{};return {id:g.id,name:g.name,avatar:g.avatar_url||'',ownerId:g.owner_id,owner:g.owner_id,remote:true,members:prev.members||[],created:new Date(g.created_at).getTime()}});
    renderChatList();
  }
  async function loadDirectMessages(){
    if(!requireSession())return;
    const {data,error}=await sb.from('messages').select('*').or('sender_id.eq.'+uid()+',recipient_id.eq.'+uid()).order('created_at',{ascending:true}).limit(1000);
    if(error)throw error;
    const map={};
    (data||[]).forEach(r=>{const other=r.sender_id===uid()?r.recipient_id:r.sender_id;{const m=asDM(r);if(!m.hidden)(map[other]||(map[other]=[])).push(m)}});
    for(const [id,items] of Object.entries(map)){
      const p=(NOVA_PEOPLE||[]).find(x=>x.id===id);
      const key=p?p.username:(id);
      appData.conversations[key]=items;
      appData.__dmIds=appData.__dmIds||{};appData.__dmIds[key]=id;
    }
    renderChatList(document.getElementById('chat-search')?.value||'');
    if(conversationKey()&&!conversationKey().startsWith('group:'))await loadOneDM(conversationKey());
  }
  async function loadOneDM(key){
    const clean=cleanU(key);
    let peer=(NOVA_PEOPLE||[]).find(p=>cleanU(p.username)===clean);
    if(!peer){
      const {data,error}=await sb.from('profiles').select('id,username,name,avatar_url').eq('username',clean).maybeSingle();
      if(error)throw error;peer=data;
    }
    if(!peer){appData.conversations[key]=[];restoreMessages();return}
    appData.__dmIds=appData.__dmIds||{};appData.__dmIds[key]=peer.id;
    const {data,error}=await sb.from('messages').select('*').or('and(sender_id.eq.'+uid()+',recipient_id.eq.'+peer.id+'),and(sender_id.eq.'+peer.id+',recipient_id.eq.'+uid()+')').order('created_at',{ascending:true}).limit(500);
    if(error)throw error;
    setConversation(key,(data||[]).map(asDM).filter(m=>!m.hidden));
  }
  async function loadGroupMessages(key){
    const id=key.slice(6);
    const {data,error}=await sb.from('group_messages').select('*').eq('group_id',id).order('created_at',{ascending:true}).limit(500);
    if(error)throw error;try{await fetchProfiles((data||[]).map(r=>r.sender_id))}catch(e){}setConversation(key,(data||[]).map(asGroup).filter(m=>!m.hidden));
  }
  async function refreshActive(){
    if(!uid()||!conversationKey())return;
    try{if(conversationKey().startsWith('group:'))await loadGroupMessages(conversationKey());else await loadOneDM(conversationKey())}catch(e){dbError(e)}
  }
  function subscribeRealtime(){
    v9State.channels.forEach(c=>{try{sb.removeChannel(c)}catch(e){}});
    v9State.channels=[];
    if(!requireSession())return;
    const ch=sb.channel('nova-v9-'+uid())
      .on('postgres_changes',{event:'*',schema:'public',table:'messages'},()=>loadDirectMessages().catch(dbError))
      .on('postgres_changes',{event:'*',schema:'public',table:'group_messages'},()=>{if(conversationKey().startsWith('group:'))refreshActive();else loadGroups().catch(dbError)})
      .on('postgres_changes',{event:'*',schema:'public',table:'group_members'},()=>{loadGroups().catch(dbError);refreshActive()})
      .subscribe();
    v9State.channels.push(ch);
  }
  async function initialize(){
    if(!requireSession()||v9State.loading)return;
    v9State.loading=true;
    try{await ensureProfile();await loadDirectory(true);await loadGroups();await loadDirectMessages();await loadStories();subscribeRealtime()}
    catch(e){dbError(e)}finally{v9State.loading=false}
  }
  const oldBoot=bootApp;
  bootApp=function(user){oldBoot(user);if(user)setTimeout(initialize,500)};
  const oldOpen=openConversation;
  openConversation=function(key){oldOpen(key);if(!uid()||!key)return;setTimeout(()=>{(key.startsWith('group:')?loadGroupMessages(key):loadOneDM(key)).catch(dbError)},0)};
  sendMessage=async function(){
    const input=document.getElementById('dm-input'),body=input?.value.trim(),key=conversationKey();
    if(!body||!key)return;
    if(!requireSession())return;
    try{
      if(key.startsWith('group:')){
        const {error}=await sb.from('group_messages').insert({group_id:key.slice(6),sender_id:uid(),kind:'text',body});
        if(error)throw error;
      }else{
        let peerId=appData.__dmIds&&appData.__dmIds[key];
        if(!peerId){const p=await findUsers([key]);peerId=p[0].id;appData.__dmIds=appData.__dmIds||{};appData.__dmIds[key]=peerId}
        const payload={sender_id:uid(),recipient_id:peerId,kind:'text',body};
        if(replyState)payload.reply_to={name:replyState.name,text:replyState.text};
        const {error}=await sb.from('messages').insert(payload);if(error)throw error;
      }
      input.value='';cancelReply();await refreshActive();
    }catch(e){dbError(e)}
  };
  saveGroup=async function(e){
    e.preventDefault();if(!requireSession())return;
    const name=document.getElementById('group-name').value.trim();
    if(!name)return;
    try{
      await ensureProfile();
      const names=document.getElementById('group-members').value.split(',').map(cleanU).filter(Boolean);
      const people=await findUsers(names);
      const {data:g,error}=await sb.from('chat_groups').insert({name,owner_id:uid()}).select().single();
      if(error)throw error;
      const rows=people.map(p=>({group_id:g.id,user_id:p.id}));
      if(rows.length){const {error:me}=await sb.from('group_members').upsert(rows,{onConflict:'group_id,user_id',ignoreDuplicates:true});if(me)throw me}
      await loadGroups();appData.activeConversation='group:'+g.id;closeModal('group-modal');document.getElementById('group-name').value='';document.getElementById('group-members').value='';await loadGroupMessages('group:'+g.id);toast('Group created and members added');
    }catch(err){dbError(err)}
  };
  addGroupMembers=async function(){
    if(!requireSession())return;
    const key=conversationKey();if(!key.startsWith('group:'))return;
    try{
      const people=await findUsers(document.getElementById('group-add-members').value.split(','));
      const rows=people.map(p=>({group_id:key.slice(6),user_id:p.id}));
      if(rows.length){const {error}=await sb.from('group_members').upsert(rows,{onConflict:'group_id,user_id',ignoreDuplicates:true});if(error)throw error}
      document.getElementById('group-add-members').value='';closeModal('group-member-modal');await loadGroups();toast('Members added. They will now see this group.');
    }catch(e){dbError(e)}
  };
  async function loadStories(){
    if(!requireSession()||v9State.storyLoading)return;
    v9State.storyLoading=true;
    try{
      const {data,error}=await sb.from('stories').select('id,user_id,media_type,media_url,media_path,caption,created_at,expires_at').gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false}).limit(100);
      if(error)throw error;
      const profiles=[...new Set((data||[]).map(x=>x.user_id))];
      let people=[];
      if(profiles.length){const r=await sb.from('profiles').select('id,username,name,avatar_url').in('id',profiles);if(r.error)throw r.error;people=r.data||[]}
      const byId=Object.fromEntries(people.map(p=>[p.id,p]));
      appData.stories=(data||[]).map(st=>{const p=byId[st.user_id]||{};return {id:st.id,media:st.media_url,media_path:st.media_path,type:st.media_type,caption:st.caption,created:new Date(st.created_at).getTime(),ownerUsername:'@'+(p.username||'user'),ownerName:p.name||p.username,ownerAvatar:p.avatar_url||makeAvatar(p.username),comments:[]}})
      renderStories();
    }catch(e){console.warn('Stories load failed',e);dbError(e)}finally{v9State.storyLoading=false}
  }
  renderStories=function(){
    const strip=document.getElementById('stories-strip');if(!strip)return;
    strip.querySelectorAll('.user-story').forEach(e=>e.remove());
    const groups=new Map();
    (appData.stories||[]).filter(st=>Date.now()-st.created<172800000).forEach(st=>{
      const owner=st.ownerUsername||appData.profile.username||'@user';
      if(!groups.has(owner))groups.set(owner,[]);groups.get(owner).push(st);
    });
    for(const [owner,items] of groups){
      const mine=cleanU(owner)===cleanU(appData.profile.username);
      const first=items[0],b=document.createElement('button');b.className='story user-story';
      b.onclick=()=>viewStory(owner,first.media,first.caption,first.type,first.id);
      const ring=document.createElement('div');ring.className='story-ring';
      const img=document.createElement('img');img.src=mine?appData.profile.avatar:(first.ownerAvatar||makeAvatar(owner));img.alt=owner;ring.append(img);
      const label=document.createElement('span');label.className='story-name';label.textContent=mine?'Your story':owner;
      b.append(ring,label);strip.appendChild(b);
    }
  };
  deleteCurrentStory=async function(){
    if(!currentStoryId||!requireSession())return;
    if(!confirm('Delete this story?'))return;
    const st=(appData.stories||[]).find(x=>String(x.id)===String(currentStoryId));
    if(!st||cleanU(st.ownerUsername)!==cleanU(appData.profile.username)){toast('You can only delete your own story.');return}
    try{
      const {error}=await sb.from('stories').delete().eq('id',currentStoryId).eq('user_id',uid());if(error)throw error;
      if(st.media_path)await sb.storage.from('novasocial-media').remove([st.media_path]).catch(()=>{});
      appData.stories=appData.stories.filter(x=>String(x.id)!==String(currentStoryId));renderStories();closeStory();toast('Story deleted');
    }catch(e){dbError(e)}
  };
  publishStory=async function(e){
    e.preventDefault();if(!requireSession())return;
    const file=document.getElementById('story-file').files?.[0];if(!file)return;
    const type=file.type.startsWith('video/')?'video':file.type.startsWith('image/')?'image':'';
    if(!type){toast('Choose an image or video');return}
    if(file.size>40*1024*1024){toast('Story file must be under 40 MB');return}
    try{
      await ensureProfile();
      let upFile=file;if(type==='image'&&window.novaWatermarkImage){try{upFile=await window.novaWatermarkImage(file)}catch(e){}}
      const ext=(upFile.name.split('.').pop()|| (type==='video'?'mp4':'jpg')).replace(/[^a-z0-9]/gi,'').toLowerCase();
      const path=uid()+'/stories/'+Date.now()+'-'+Math.random().toString(36).slice(2)+'.'+ext;
      const {error:upErr}=await sb.storage.from('novasocial-media').upload(path,upFile,{contentType:upFile.type,upsert:false});
      if(upErr)throw upErr;
      const {data:pub}=sb.storage.from('novasocial-media').getPublicUrl(path);
      const {error}=await sb.from('stories').insert({user_id:uid(),media_type:type,media_url:pub.publicUrl,media_path:path,caption:document.getElementById('story-caption').value.trim()});
      if(error)throw error;
      document.getElementById('story-file').value='';document.getElementById('story-caption').value='';closeModal('story-compose-modal');await loadStories();toast('Story published for other users');
    }catch(err){dbError(err)}
  };
  const oldSwitch=switchView;
  switchView=function(v,u){oldSwitch(v,u);if(v==='messages'&&uid()){loadGroups().then(refreshActive).catch(dbError)}if(v==='feed'&&uid())loadStories().catch(dbError)};
  window.NovaSocialV9={initialize,loadGroups,loadDirectMessages,loadStories,refreshActive};
})();
