
    let NOVA_KEY='novasocial.v2';
    let pendingAvatarData='', pendingPostData='', pendingPostType='', toastTimer;
    let appData={profile:{avatar:'',name:'Your Name',username:'@username',bio:'',category:'',location:''},posts:[],stories:[],messages:[],savedIds:[],following:[],notifications:[],friends:[],groups:[],conversations:{},activeConversation:'',settings:{},chatAI:{}};
    function loadData(){try{const saved=JSON.parse(localStorage.getItem(NOVA_KEY)||'null');if(saved){appData={...appData,...saved,profile:{...appData.profile,...(saved.profile||{})}}}}catch(e){console.warn('Could not load saved Socio data',e)};appData.posts=(appData.posts||[]).map(p=>({...p,comments:p.comments||[],liked:!!p.liked}));appData.savedIds=appData.savedIds||[];appData.following=appData.following||[];appData.conversations=appData.conversations||{};appData.groups=appData.groups||[];appData.activeConversation=appData.activeConversation||'';appData.notifications=appData.notifications||[];appData.chatAI=appData.chatAI||{};
      const seededNames=['sarah.j','future_coder','cybercreator','creatorhub','nova_artist'];
      appData.following=(appData.following||[]).filter(u=>!seededNames.includes(String(u).replace(/^@/,'')));
      appData.friends=(appData.friends||[]).filter(f=>!seededNames.includes(String(f.username||'').replace(/^@/,'')));
      seededNames.forEach(k=>{delete appData.conversations[k]});
      Object.keys(appData.conversations).forEach(k=>{appData.conversations[k]=(appData.conversations[k]||[]).filter(m=>!['sample-welcome'].includes(String(m.id)))});
      if(seededNames.includes(String(appData.activeConversation||'').replace(/^@/,'')))appData.activeConversation='';
      renderProfile();renderUserPosts();renderStories();renderNotifications();renderSavedPosts();syncFollowButtons();renderChatList();restoreMessages();renderPeople();renderFriends();loadSettings();}
    function saveData(){try{localStorage.setItem(NOVA_KEY,JSON.stringify(appData));return true}catch(e){toast('Browser storage is full. Try a smaller photo/video.');return false}}
    function enterApp(){
      if(welcomeLaunchTimer){clearInterval(welcomeLaunchTimer);welcomeLaunchTimer=null;}
      const welcome=document.getElementById('welcome-screen');
      if(welcome)welcome.style.display='none';
      initChart();
    }
    let welcomeLaunchTimer=null;
    function startWelcomeLaunch(){ enterApp(); }
    function shareMyProfile(){
      const p=appData.profile||{};
      const link=location.href.split('#')[0]+'#novasocial-profile='+encodeURIComponent(JSON.stringify({name:p.name,username:p.username,bio:p.bio,category:p.category,location:p.location}));
      const shareData={title:(p.name||'Socio')+' on Socio',text:'Connect with '+(p.name||'me')+' ('+(p.username||'')+') on Socio. '+(p.bio||''),url:link};
      if(navigator.share){navigator.share(shareData).catch(()=>copyTextFallback(link));}
      else copyTextFallback(link);
    }
    function copyProfileDetails(){
      const p=appData.profile||{};
      const details=[p.name,p.username,p.bio,p.category,p.location].filter(Boolean).join('\n');
      copyTextFallback(details);
    }
    function copyTextFallback(value){
      if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(value).then(()=>toast('Copied to clipboard')).catch(()=>toast(value));}
      else{const t=document.createElement('textarea');t.value=value;document.body.appendChild(t);t.select();try{document.execCommand('copy');toast('Copied to clipboard')}catch(e){toast(value)}t.remove();}
    }
    function openNovaAI(){openModal('nova-ai-modal');setTimeout(()=>document.getElementById('nova-ai-input')?.focus(),80);}
    function askNovaQuick(prompt){const input=document.getElementById('nova-ai-input');if(input)input.value=prompt;const form=document.querySelector('.nova-ai-input');if(form)askNovaAI({preventDefault(){},target:form});}
    function novaLocalAnswer(q){
      const text=q.toLowerCase();
      if(/hashtag|tag/.test(text))return 'Here are some starter tags: #Socio #CreateAndShare #Community #DigitalCreator #Inspiration #Trending. Add a few tags that genuinely match your post.';
      if(/caption|write|improve|rewrite/.test(text))return 'Try this caption: “A little progress every day adds up to something amazing. ✨ What are you working on today?”\n\nTip: make it personal by adding one detail about the photo or video.';
      if(/idea|brainstorm|content/.test(text))return '5 post ideas:\n1. Share a behind-the-scenes moment.\n2. Show a before-and-after.\n3. Post a useful tip you learned this week.\n4. Ask your followers a fun question.\n5. Share a goal and your progress so far.';
      if(/reply|comment/.test(text))return 'Friendly reply: “Thank you so much! I really appreciate your support 🙌 What kind of content would you like to see next?”';
      if(/bio|profile/.test(text))return 'Bio template: “Creator | Sharing my interests, projects and everyday moments ✨ Follow along and let’s connect.” Make sure it reflects your real interests.';
      if(/translate/.test(text))return 'I can help polish wording, but this offline helper does not have a full translation engine. Paste the text and tell me the target language for a basic wording suggestion.';
      return 'I can help with post ideas, captions, hashtags, profile bios and friendly replies. Try asking: “Give me 5 post ideas” or “Suggest hashtags for a gaming post”.';
    }
    function askNovaAI(e){
      e.preventDefault();const input=document.getElementById('nova-ai-input');const q=(input?.value||'').trim();if(!q)return;
      const box=document.getElementById('nova-ai-chat');const user=document.createElement('div');user.className='nova-ai-message user';user.textContent=q;box.appendChild(user);
      const reply=document.createElement('div');reply.className='nova-ai-message';reply.textContent=novaLocalAnswer(q);box.appendChild(reply);input.value='';box.scrollTop=box.scrollHeight;
    }
    function suggestCaption(){
      const field=document.getElementById('post-caption-input');if(!field)return;
      const ideas=['Small moments, big memories. ✨ #Socio','Creating, learning and sharing a little more every day. 🚀 #MyJourney','A new day, a fresh idea, and another reason to create. 💫 #CreatorLife'];
      field.value=ideas[Math.floor(Math.random()*ideas.length)];field.focus();toast('Caption suggestion added — edit it to make it yours');
    }

    function switchView(viewId, updateUrl=true){
  document.querySelectorAll('.view-pane').forEach(el=>el.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(el=>el.classList.remove('active'));
  const pane=document.getElementById('view-'+viewId);
  if(pane)pane.classList.add('active');
  const nav=[...document.querySelectorAll('.nav-item')].find(a=>(a.getAttribute('onclick')||'').includes("'"+viewId+"'"));
  if(nav)nav.classList.add('active');
  if(viewId==='messages'){renderChatList(document.getElementById('chat-search')?.value||'');openConversation(conversationKey())}
  if(viewId==='profile')renderUserPosts();
  if(viewId==='saved')renderSavedPosts();
  if(viewId==='notifications')renderNotifications();
  if(viewId==='explore')syncFollowButtons();
  if(viewId==='friends'){renderPeople(document.getElementById('people-search')?.value||'');renderFriends()}
  if(viewId==='settings')loadSettings();
  if(updateUrl && window.NovaRouter) window.NovaRouter.write(viewId);
}
    function setTheme(theme){const allowed=['cyberpunk','pastel','gold','dark','ocean','forest','glass','rainbow','sunshine','sakura','aurora','mono','paper'];if(!allowed.includes(theme))theme='rainbow';document.body.setAttribute('data-theme',theme);document.body.classList.toggle('theme-glass',theme==='glass');document.querySelectorAll('.theme-choice').forEach(b=>b.classList.toggle('selected',b.getAttribute('onclick')?.includes("'"+theme+"'")));try{localStorage.setItem('nova-theme',theme)}catch(e){};const range=document.getElementById('glass-opacity');if(range)setTransparency(range.value);const color=appData.settings?.messageHeaderColor||'#172033';document.documentElement.style.setProperty('--message-header',color);const ci=document.getElementById('message-header-color');if(ci)ci.value=color;const cn=document.getElementById('message-header-color-name');if(cn)cn.value=color; }
    function openModal(id){const el=document.getElementById(id);if(el)el.classList.add('active')}
    function closeModal(id){const el=document.getElementById(id);if(el)el.classList.remove('active')}
    function toast(message){const el=document.getElementById('toast-message');el.textContent=message;el.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.style.display='none',2600)}
    function safeText(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
    function findPostForElement(el){const card=el?.closest('.post-card');const id=Number(card?.dataset.postId);return appData.posts.find(p=>p.id===id)}
    function addNotification(type,text){appData.notifications=appData.notifications||[];appData.notifications.unshift({id:Date.now()+Math.random(),type,text,created:Date.now(),read:false});appData.notifications=appData.notifications.slice(0,100);saveData();renderNotifications()}
    function toggleLike(iconEl){if(!iconEl)return;const post=findPostForElement(iconEl);if(!post){const was=iconEl.classList.contains('liked');iconEl.classList.toggle('fa-solid',!was);iconEl.classList.toggle('fa-regular',was);iconEl.classList.toggle('liked',!was);return}post.liked=!post.liked;post.likes=Math.max(0,(post.likes||0)+(post.liked?1:-1));iconEl.classList.toggle('liked',post.liked);iconEl.classList.toggle('fa-solid',post.liked);iconEl.classList.toggle('fa-regular',!post.liked);const count=iconEl.closest('.post-card').querySelector('.likes-count');if(count)count.innerHTML='<strong>'+post.likes.toLocaleString()+' likes</strong>';saveData();if(post.liked)addNotification('heart','You liked your post.');}
    function triggerDoubleTapLike(container){const heart=container.querySelector('.double-tap-heart');if(heart){heart.classList.add('animate');setTimeout(()=>heart.classList.remove('animate'),800)}const icon=container.closest('.post-card')?.querySelector('.post-actions .fa-heart');if(icon&&!icon.classList.contains('liked'))toggleLike(icon)}
    function toggleSave(icon){if(!icon)return;const post=findPostForElement(icon);if(!post){const saved=icon.classList.toggle('saved');icon.classList.toggle('fa-solid',saved);icon.classList.toggle('fa-regular',!saved);toast(saved?'Post saved':'Post removed from saved');return}appData.savedIds=appData.savedIds||[];const idx=appData.savedIds.indexOf(post.id);if(idx>=0){appData.savedIds.splice(idx,1);icon.classList.remove('saved','fa-solid');icon.classList.add('fa-regular');toast('Removed from saved posts')}else{appData.savedIds.push(post.id);icon.classList.add('saved','fa-solid');icon.classList.remove('fa-regular');toast('Post saved to your collection')}saveData();renderSavedPosts()}
    function sharePost(icon){const card=icon.closest('.post-card');const caption=card?.querySelector('.post-caption')?.innerText||'Check out this post on Socio!';if(navigator.share){navigator.share({title:'Socio post',text:caption}).catch(()=>{})}else if(navigator.clipboard){navigator.clipboard.writeText(caption).then(()=>toast('Post caption copied to clipboard')).catch(()=>toast(caption))}else toast(caption)}
    function focusComment(icon){const card=icon.closest('.post-card');if(!card)return;const opening=!card.classList.contains('comments-open');card.classList.toggle('comments-open',opening);if(opening){const form=card.querySelector('.comment-form input');if(form){form.focus({preventScroll:true});form.scrollIntoView({behavior:'smooth',block:'nearest'})}}else toast('Comments closed')}
    function addComment(e,form){e.preventDefault();const input=form.querySelector('input');const value=input.value.trim();if(!value)return;const post=findPostForElement(form);if(!post){const list=form.closest('.post-card').querySelector('.post-comment-list');const row=document.createElement('div');row.className='comment-row';row.textContent=(appData.profile.username||'@you')+' '+value;list.appendChild(row);input.value='';return}post.comments=post.comments||[];post.comments.push({user:appData.profile.username||'@you',text:value,created:Date.now()});saveData();const list=form.closest('.post-card').querySelector('.post-comment-list');renderComments(post,list);input.value='';addNotification('comment','You commented on your post.')}
    function previewAvatarFile(input){const f=input.files?.[0];if(!f)return;if(!f.type.startsWith('image/')){toast('Choose an image file');return}if(f.size>2*1024*1024){toast('Please choose a profile picture under 2 MB');input.value='';return}const r=new FileReader();r.onload=()=>{pendingAvatarData=r.result;document.getElementById('edit-avatar').value='';const preview=document.getElementById('avatar-preview');if(preview)preview.innerHTML='<img src="'+r.result+'" alt="Profile preview" style="width:84px;height:84px;object-fit:cover;border-radius:50%;border:3px solid var(--primary)">';toast('Picture ready — save profile to apply')};r.readAsDataURL(f)}
    function saveProfile(e){e.preventDefault();const url='';appData.profile={avatar:pendingAvatarData||appData.profile.avatar,name:document.getElementById('edit-name').value.trim()||'Nova User',username:document.getElementById('edit-username').value.trim().replace(/^@?/, '@'),bio:document.getElementById('edit-bio').value.trim(),category:document.getElementById('edit-category').value.trim(),location:document.getElementById('edit-location').value.trim()};pendingAvatarData='';saveData();renderProfile();closeModal('edit-profile-modal');toast('Profile saved on this device')}
    function renderProfile(){const p=appData.profile;const img=document.getElementById('prof-display-img');if(img)img.src=p.avatar;const fields={'prof-display-name':p.name,'prof-display-username':p.username,'prof-display-bio':p.bio};Object.entries(fields).forEach(([id,v])=>{const el=document.getElementById(id);if(el)el.textContent=v||''});const cat=document.getElementById('prof-display-category');if(cat)cat.innerHTML='<i class="fa-solid fa-briefcase"></i> '+safeText(p.category||'Creator');const loc=document.getElementById('prof-display-location');if(loc)loc.innerHTML='<i class="fa-solid fa-location-dot"></i> '+safeText(p.location||'');const av=document.getElementById('edit-avatar');if(av)av.value='';[['edit-name',p.name],['edit-username',p.username],['edit-bio',p.bio],['edit-category',p.category],['edit-location',p.location]].forEach(([id,v])=>{const el=document.getElementById(id);if(el)el.value=v||''});const count=document.getElementById('profile-post-count');if(count)count.textContent=appData.posts.length}
    function previewPostFile(input){const f=input.files?.[0];if(!f)return;if(!f.type.startsWith('image/')&&!f.type.startsWith('video/')){toast('Choose an image or video');return}if(f.size>8*1024*1024){toast('Please choose a file under 8 MB for browser storage');input.value='';return}const reader=new FileReader();reader.onload=()=>{pendingPostData=reader.result;pendingPostType=f.type.startsWith('video/')?'video':'image';const prev=document.getElementById('post-preview');prev.innerHTML=pendingPostType==='video'?'<video controls style="width:100%;max-height:220px;border-radius:12px"></video>':'<img style="width:100%;max-height:220px;object-fit:contain;border-radius:12px">';prev.firstElementChild.src=pendingPostData};reader.readAsDataURL(f)}
    function publishPost(e){e.preventDefault();const url=document.getElementById('post-url').value.trim();const media=pendingPostData||url;if(!media){toast('Choose a photo/video or paste a media URL');return}const type=pendingPostType||( /\.(mp4|webm|ogg)(\?|$)/i.test(url)?'video':'image');appData.posts.unshift({id:Date.now(),media,type,caption:document.getElementById('post-caption-input').value.trim(),created:Date.now(),authorUsername:appData.profile.username||'@username',likes:0,liked:false,comments:[]});if(saveData()){renderUserPosts();loadFeatured(0,false);closeModal('create-post-modal');document.getElementById('post-file').value='';document.getElementById('post-url').value='';document.getElementById('post-caption-input').value='';document.getElementById('post-preview').innerHTML='';pendingPostData='';pendingPostType='';toast('Your post is live on this device');switchView('feed')}}
    function renderComments(post,list){if(!list)return;list.innerHTML='';(post.comments||[]).slice(-20).forEach(c=>{const row=document.createElement('div');row.className='comment-row';const strong=document.createElement('strong');strong.textContent=(c.user||'@user')+' ';row.append(strong,document.createTextNode(c.text||''));list.appendChild(row)})}
    function renderUserPosts(){const feed=document.getElementById('feed-posts');const grid=document.getElementById('profile-grid');if(!feed)return;feed.querySelectorAll('.user-post').forEach(el=>el.remove());if(grid)grid.innerHTML='';appData.posts.forEach(post=>{const card=document.createElement('article');card.className='post-card card user-post';card.dataset.postId=String(post.id);const media=post.type==='video'?`<video class="post-media" controls playsinline src="${post.media}"></video>`:`<img class="post-media" src="${post.media}" alt="Post by ${safeText(appData.profile.username)}">`;const liked=!!post.liked,saved=(appData.savedIds||[]).includes(post.id);card.innerHTML=`<div class="post-header"><div class="post-user"><img class="avatar" src="${appData.profile.avatar}" alt="Profile picture"><div><strong>${safeText(appData.profile.username)}</strong><div style="font-size:.75rem;color:var(--text-muted)">${new Date(post.created||Date.now()).toLocaleString()} · Socio</div></div></div><button class="small-action" title="Delete post" onclick="deletePost(${post.id})"><i class="fa-solid fa-trash"></i></button></div><div class="post-media-container" ondblclick="triggerDoubleTapLike(this)">${media}<i class="fa-solid fa-heart double-tap-heart"></i></div><div class="post-actions"><i class="${liked?'fa-solid':'fa-regular'} fa-heart ${liked?'liked':''}" onclick="toggleLike(this)" title="Like"></i><i class="fa-regular fa-comment" onclick="focusComment(this)" title="Comment"></i><i class="fa-regular fa-paper-plane" onclick="sharePost(this)" title="Share"></i><i class="${saved?'fa-solid':'fa-regular'} fa-bookmark ${saved?'saved':''}" onclick="toggleSave(this)" title="Save" style="margin-left:auto"></i></div><p class="likes-count" data-count="${post.likes||0}"><strong>${(post.likes||0).toLocaleString()} likes</strong></p><p class="post-caption" style="margin-top:6px"><strong>${safeText(appData.profile.username)}</strong> ${safeText(post.caption||'')}</p><div class="post-comment-list"></div><form class="comment-form" onsubmit="addComment(event,this)"><input class="form-control" placeholder="Add a comment..." maxlength="500"><button class="small-action" type="submit">Post</button></form>`;feed.insertBefore(card,feed.firstChild);renderComments(post,card.querySelector('.post-comment-list'));if(grid){const thumb=document.createElement(post.type==='video'?'video':'img');thumb.src=post.media;if(post.type==='video'){thumb.muted=true;thumb.playsInline=true}thumb.title=post.caption||'Your post';grid.appendChild(thumb)}});if(grid&&!appData.posts.length)grid.innerHTML='<div class="empty-state" style="grid-column:1/-1">Your published posts will appear here.</div>';const count=document.getElementById('profile-post-count');if(count)count.textContent=appData.posts.length;const followCount=document.getElementById('profile-following');if(followCount)followCount.textContent=(appData.following||[]).length;const impressions=document.getElementById('dash-impressions');if(impressions)impressions.textContent=appData.posts.reduce((n,p)=>n+(p.likes||0)+(p.comments||[]).length,0).toLocaleString();const visits=document.getElementById('dash-visits');if(visits)visits.textContent=(appData.posts.length*7).toLocaleString();const followers=document.getElementById('dash-followers');if(followers)followers.textContent=(appData.following||[]).length}
    function deletePost(id){if(!confirm('Delete this post?'))return;const _dp=appData.posts.find(p=>p.id===id);if(_dp&&_dp.mediaId){mediaDel(_dp.mediaId).catch(()=>{});delete mediaURLs[_dp.mediaId]}appData.posts=appData.posts.filter(p=>p.id!==id);appData.savedIds=(appData.savedIds||[]).filter(pid=>pid!==id);saveData();renderUserPosts();renderSavedPosts();toast('Post deleted')}
    function openStoryComposer(){openModal('story-compose-modal')}
    function publishStory(e){e.preventDefault();const file=document.getElementById('story-file').files?.[0];if(!file)return;if(file.size>8*1024*1024){toast('Please choose a story under 8 MB');return}const reader=new FileReader();reader.onload=()=>{appData.stories.unshift({id:Date.now(),media:reader.result,type:file.type.startsWith('video/')?'video':'image',caption:document.getElementById('story-caption').value.trim(),created:Date.now(),ownerUsername:appData.profile.username||'@username',comments:[]});appData.stories=appData.stories.filter(st=>Date.now()-st.created<24*60*60*1000);if(saveData()){renderStories();closeModal('story-compose-modal');document.getElementById('story-file').value='';document.getElementById('story-caption').value='';viewStory(appData.profile.username,appData.stories[0].media,appData.stories[0].caption,appData.stories[0].type)}};reader.readAsDataURL(file)}
    function renderStories(){const strip=document.getElementById('stories-strip');if(!strip)return;strip.querySelectorAll('.user-story').forEach(e=>e.remove());appData.stories=appData.stories.filter(st=>Date.now()-st.created<24*60*60*1000);appData.stories.forEach(st=>{const b=document.createElement('button');b.className='story user-story';b.onclick=()=>viewStory(appData.profile.username,st.media,st.caption,st.type,st.id);const ring=document.createElement('div');ring.className='story-ring';const img=document.createElement('img');img.src=appData.profile.avatar;img.alt='Your story';ring.append(img);const label=document.createElement('span');label.className='story-name';label.textContent='Your story';b.append(ring,label);strip.appendChild(b)})}
    let currentStoryId=null;function viewStory(name,media,caption='',type='image',storyId=null){const viewer=document.getElementById('story-viewer');const holder=document.getElementById('story-viewer-media');holder.innerHTML='';currentStoryId=storyId;const el=document.createElement(type==='video'?'video':'img');el.src=media;if(type==='video'){el.controls=true;el.autoplay=true;el.playsInline=true}else el.alt=name+' story';holder.appendChild(el);document.getElementById('story-viewer-caption').textContent=name+(caption?' · '+caption:'');const del=document.getElementById('delete-current-story');if(del)del.style.display=storyId?'inline-flex':'none';viewer.classList.add('active')}
    function closeStory(){const v=document.getElementById('story-viewer');v.classList.remove('active');document.getElementById('story-viewer-media').innerHTML='';currentStoryId=null}
    function deleteCurrentStory(){if(!currentStoryId)return;if(!confirm('Delete this story?'))return;const _ds=(appData.stories||[]).find(st=>st.id===currentStoryId);if(_ds&&_ds.mediaId){mediaDel(_ds.mediaId).catch(()=>{});delete mediaURLs[_ds.mediaId]}appData.stories=(appData.stories||[]).filter(st=>st.id!==currentStoryId);saveData();renderStories();closeStory();toast('Story deleted')}
    function searchContent(query){const q=query.toLowerCase().trim();document.querySelectorAll('#feed-posts .post-card').forEach(card=>{card.style.display=!q||card.innerText.toLowerCase().includes(q)?'':'none'});if(q&&![...document.querySelectorAll('#feed-posts .post-card')].some(card=>card.style.display!=='none'))toast('No matching posts in your current feed')}
    function showNotifications(){switchView('notifications');renderNotifications();}
    function toggleReelLike(btn){const icon=btn.querySelector('i');const liked=icon.classList.contains('fa-solid');icon.classList.toggle('fa-solid',!liked);icon.classList.toggle('fa-regular',liked);icon.style.color=liked?'':'var(--secondary)';if(!liked)addNotification('heart','You liked a Reel.');}
    function commentOnReel(btn){const comment=prompt('Write a comment on this Reel:');if(comment&&comment.trim()){const reel=btn.closest('.reel-card');let list=reel.querySelector('.reel-comments');if(!list){list=document.createElement('div');list.className='reel-comments';list.style.cssText='position:relative;z-index:4;color:#fff;background:#0009;border-radius:10px;padding:8px;margin:8px 0;font-size:.85rem';reel.querySelector('.reel-overlay').appendChild(list)}const row=document.createElement('div');row.textContent=(appData.profile.username||'@you')+': '+comment.trim();list.appendChild(row);addNotification('comment','You commented on a Reel.')}}
    function shareReel(btn){const text='Check out this Reel on Socio!';if(navigator.share)navigator.share({title:'Socio Reel',text}).catch(()=>{});else if(navigator.clipboard)navigator.clipboard.writeText(text).then(()=>toast('Reel share text copied')).catch(()=>toast(text));else toast(text)}
    function toggleReelAudio(btn){const video=btn.closest('.reel-card').querySelector('video');video.muted=!video.muted;btn.innerHTML=video.muted?'<i class="fa-solid fa-volume-xmark"></i>':'<i class="fa-solid fa-volume-high"></i>'}
    function conversationKey(){return appData.activeConversation||''}
    function getConversation(key=conversationKey()){appData.conversations=appData.conversations||{};if(!key)return [];if(!appData.conversations[key])appData.conversations[key]=[];return appData.conversations[key]}
    function sendMessage(){const input=document.getElementById('dm-input');if(!input)return;const text=input.value.trim();if(!text)return;getConversation().push({id:Date.now(),type:'text',text,created:Date.now(),from:'me'});input.value='';if(!saveData())return;restoreMessages();renderChatList(document.getElementById('chat-search')?.value||'');if(chatAIEnabled(conversationKey()))setTimeout(()=>sendLocalChatAIReply(text),450)}
    function sendAttachment(input){const file=input.files?.[0];if(!file)return;if(file.size>2*1024*1024){toast('Please use an attachment smaller than 2 MB for browser storage.');input.value='';return}const reader=new FileReader();reader.onload=()=>{getConversation().push({id:Date.now(),type:'file',name:file.name,mime:file.type||'application/octet-stream',data:reader.result,size:file.size,created:Date.now(),from:'me'});if(saveData()){restoreMessages();renderChatList(document.getElementById('chat-search')?.value||'');toast('Attachment added to this chat')}input.value=''};reader.onerror=()=>toast('Could not read this attachment. Try another file.');reader.readAsDataURL(file)}
    function restoreMessages(){
      const box=document.getElementById('dm-messages-container');if(!box)return;
      const key=conversationKey();const msgs=getConversation(key);box.innerHTML='';
      msgs.forEach(m=>{
        const b=document.createElement('div');b.className='msg-bubble '+(m.from==='me'?'sent':'received');
        if(m.type==='file'){
          if((m.mime||'').startsWith('image/')){const img=document.createElement('img');img.src=m.data;img.alt=m.name||'Image attachment';img.style.cssText='max-width:220px;max-height:220px;display:block;border-radius:10px';b.appendChild(img)}
          else if((m.mime||'').startsWith('video/')){const v=document.createElement('video');v.src=m.data;v.controls=true;v.style.cssText='max-width:230px;max-height:220px;display:block';b.appendChild(v)}
          const a=document.createElement('a');a.href=m.data;a.download=m.name||'attachment';a.textContent='📎 '+(m.name||'Download attachment');a.style.color='inherit';b.appendChild(a);
        }else b.textContent=m.text||'';
        const time=document.createElement('small');time.className='message-time';time.textContent=new Date(m.created||Date.now()).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});b.appendChild(time);box.appendChild(b);
      });
      box.scrollTop=box.scrollHeight;
      const input=document.getElementById('dm-input');if(input)input.placeholder='Message '+key+'...';
      updateChatTools();
    }
    const NOVA_PEOPLE=[];
    function getFriends(){return appData.friends=appData.friends||[]}
    function renderPeople(query='',boxId='people-results'){
      const box=document.getElementById(boxId);if(!box)return;
      const q=String(query||'').trim().replace(/^@/,'').toLowerCase();
      const people=NOVA_PEOPLE.filter(p=>!q||(p.username+' '+p.name+' '+p.bio).toLowerCase().includes(q));
      box.innerHTML='';
      if(!people.length){
        const msg=typeof directoryError!=='undefined'&&directoryError?directoryError:(NOVA_PEOPLE.length?'No people match "'+safeText(q)+'".':'No other users have joined yet. Ask a friend to sign up and they will appear here.');
        box.innerHTML='<p class="muted-line">'+msg+'</p>';return;
      }
      people.forEach(p=>{const row=document.createElement('div');row.className='person-row';row.innerHTML='<img class="avatar" style="cursor:pointer" onclick="openProfile(\''+p.username+'\')" src="'+safeText(p.avatar)+'" alt=""><div class="person-info"><strong>'+safeText(p.name)+'</strong><small>@'+safeText(p.username)+(p.bio?' · '+safeText(p.bio):'')+'</small></div><div class="person-actions"><button class="btn btn-secondary follow-toggle" data-user="'+safeText(p.username)+'" onclick="toggleFollow(\''+p.username+'\',this)">'+((appData.following||[]).includes(p.username)?'Unfollow':'Follow')+'</button><button class="btn" onclick="messageFriend(\''+p.username+'\')"><i class="fa-solid fa-paper-plane"></i> Message</button></div>';box.appendChild(row)})
    }
    function sendFriendRequest(username){return;getFriends();if(appData.friends.some(f=>f.username===username)){toast('Already added or request pending');return}appData.friends.push({username,status:'pending',created:Date.now()});saveData();renderFriends();toast('Friend request saved on this device only')}
    function renderFriends(){const followingBox=document.getElementById('following-list'),followersBox=document.getElementById('followers-list'),groupsBox=document.getElementById('groups-list');const followed=(appData.following||[]);if(followingBox)followingBox.innerHTML=followed.length?followed.map(u=>personRowHTML(u,'Following',true)).join(''):'<p class="muted-line">You are not following anyone yet. Search above to find creators.</p>';if(followersBox)followersBox.innerHTML='<p class="muted-line">No followers to show yet.</p>';if(groupsBox){const groups=appData.groups||[];groupsBox.innerHTML=groups.length?groups.map(g=>'<div class="group-row">'+(g.avatar?'<img class="avatar" src="'+g.avatar+'" alt="">':'<div class="notification-icon"><i class="fa-solid fa-people-group"></i></div>')+'<div class="person-info"><strong>'+safeText(g.name||'New group')+'</strong><small>'+((g.members||[]).length)+' member(s)</small></div><button class="btn btn-secondary" onclick="openGroup(\''+g.id+'\')">Open</button></div>').join(''):'<p class="muted-line">No groups yet. Create one to organize a conversation.</p>'}}
    function personRowHTML(username,label,canMessage){const p=NOVA_PEOPLE.find(x=>x.username===username)||{name:username,avatar:makeAvatar(username),bio:''};return '<div class="person-row"><img class="avatar" style="cursor:pointer" onclick="openProfile(\''+username+'\')" src="'+p.avatar+'" alt=""><div class="person-info"><strong>'+safeText(p.name)+'</strong><small>@'+safeText(username)+' · '+label+'</small></div><div class="person-actions">'+(canMessage?'<button class="btn" onclick="messageFriend(\''+username+'\')">Message</button>':'')+'</div></div>'}
    function showFollowList(which){switchView('friends');renderFriends();const box=document.getElementById(which==='following'?'following-list':'followers-list');if(box)box.scrollIntoView({behavior:'smooth',block:'center'});if(which==='following'){const search=document.getElementById('people-search');if(search)search.placeholder='Search creators to follow or message...'}}
    function messageFriend(username){switchView('messages');appData.activeConversation=username;openConversation(username);renderChatList(document.getElementById('chat-search')?.value||'');const input=document.getElementById('dm-input');if(input)input.focus();saveData()}

    function chatAIEnabled(key){return !!(appData.chatAI&&appData.chatAI[key])}
    function updateChatTools(){
      const key=conversationKey(),group=(appData.groups||[]).find(g=>'group:'+g.id===key);
      const ai=document.getElementById('chat-ai-toggle'),edit=document.getElementById('group-edit-button'),add=document.getElementById('group-add-bottom');
      if(ai){ai.textContent='AI: '+(chatAIEnabled(key)?'ON':'OFF');ai.style.background=chatAIEnabled(key)?'var(--primary)':'#ffffff20';ai.style.color=chatAIEnabled(key)?'#06111d':'white'}
      if(edit)edit.style.display=group?'inline-flex':'none';if(add)add.style.display=group?'inline-flex':'none';
    }
    function toggleChatAI(){const key=conversationKey();appData.chatAI=appData.chatAI||{};appData.chatAI[key]=!appData.chatAI[key];saveData();updateChatTools();toast('Chat AI '+(appData.chatAI[key]?'turned ON for this chat':'turned OFF for this chat'))}
    function sendLocalChatAIReply(userText){
      if(!chatAIEnabled(conversationKey()))return;
      const t=userText.toLowerCase();let reply='I saw your message: “'+userText+'”. What would you like to talk about?';
      if(/hello|hi|hey/.test(t))reply='Hey! 👋 Thanks for messaging. How are you doing today?';
      else if(/how are you/.test(t))reply="I'm doing well, thanks for asking! How can I help you today?";
      else if(/help|question/.test(t))reply='Of course. Tell me a little more and I will do my best to help.';
      getConversation().push({id:Date.now()+1,type:'text',text:reply,created:Date.now(),from:'received',automated:true});saveData();restoreMessages();renderChatList();
    }
    function profilePhotoMenu(){
      const choice=prompt('Profile photo options:\n1 = Change photo\n2 = Delete photo\nCancel = Keep current photo');
      if(choice==='1')document.getElementById('profile-photo-input').click();
      else if(choice==='2'){appData.profile.avatar='';saveData();renderProfile();toast('Profile photo removed')}
    }
    document.addEventListener('change',e=>{
      if(e.target&&e.target.id==='profile-photo-input'){const f=e.target.files?.[0];if(!f)return;if(f.size>2*1024*1024){toast('Choose a profile photo smaller than 2 MB');return}const r=new FileReader();r.onload=()=>{appData.profile.avatar=r.result;saveData();renderProfile();toast('Profile photo updated')};r.readAsDataURL(f)}
    });
    let editingGroupId=null;
    function createGroup(){editingGroupId=null;document.getElementById('group-modal-title').textContent='Create a group';document.getElementById('group-save-button').textContent='Create group';document.getElementById('group-name').value='';document.getElementById('group-members').value='';document.getElementById('group-photo').value='';openModal('group-modal')}
    function editActiveGroup(){
      const g=(appData.groups||[]).find(x=>'group:'+x.id===conversationKey());if(!g)return;editingGroupId=g.id;
      document.getElementById('group-modal-title').textContent='Edit group';document.getElementById('group-save-button').textContent='Save changes';
      document.getElementById('group-name').value=g.name||'';document.getElementById('group-members').value=(g.members||[]).join(', ');document.getElementById('group-photo').value='';openModal('group-modal');
    }
    function saveGroup(e){
      e.preventDefault();const name=document.getElementById('group-name').value.trim();if(!name)return;
      const members=document.getElementById('group-members').value.split(',').map(x=>x.trim().replace(/^@/,'')).filter(Boolean);
      const f=document.getElementById('group-photo').files?.[0];
      const finish=photo=>{
        if(editingGroupId){const g=appData.groups.find(x=>x.id===editingGroupId);if(!g)return;g.name=name;g.members=[...new Set([...(g.members||[]),...members])];if(photo)g.avatar=photo;toast('Group updated')}
        else{const id=String(Date.now());appData.groups.unshift({id,name,avatar:photo||'',members:[...new Set([(appData.profile.username||'').replace(/^@/,''),...members])],created:Date.now()});appData.activeConversation='group:'+id;toast('Group created')}
        saveData();renderFriends();renderChatList();if(conversationKey().startsWith('group:'))openConversation(conversationKey());closeModal('group-modal');editingGroupId=null;
      };
      if(f){if(f.size>1.5*1024*1024){toast('Choose a group photo smaller than 1.5 MB');return}const reader=new FileReader();reader.onload=()=>finish(reader.result);reader.readAsDataURL(f)}else finish('');
    }
    function openAddGroupMembers(){openModal('group-member-modal');document.getElementById('group-add-members').value=''}
    function addGroupMembers(){const g=(appData.groups||[]).find(x=>'group:'+x.id===conversationKey());if(!g)return;const names=document.getElementById('group-add-members').value.split(',').map(x=>x.trim().replace(/^@/,'')).filter(Boolean);g.members=[...new Set([...(g.members||[]),...names])];saveData();renderFriends();closeModal('group-member-modal');toast('Group members updated')}

    function openGroup(id){const g=(appData.groups||[]).find(x=>x.id===id);if(!g)return;switchView('messages');appData.activeConversation='group:'+g.id;openConversation(appData.activeConversation);renderChatList(document.getElementById('chat-search')?.value||'')}
    function saveSettings(){const keys={auth:'setting-auth',signup:'setting-signup',privateProfile:'setting-private',notifications:'setting-notifications',reducedMotion:'setting-reduced-motion'};appData.settings=appData.settings||{};Object.entries(keys).forEach(([k,id])=>{const el=document.getElementById(id);if(el)appData.settings[k]=el.checked});document.body.classList.toggle('reduce-motion',!!appData.settings.reducedMotion);saveData();const status=document.getElementById('settings-status');if(status)status.textContent='Settings saved on this device. Sign-in enforcement requires server-side authentication.';if(appData.settings.auth&&!appData.settings.signup)toast('Sign-in required; new signups are disabled on this device')}
    function loadSettings(){const st=appData.settings||{};const keys={auth:'setting-auth',signup:'setting-signup',privateProfile:'setting-private',notifications:'setting-notifications',reducedMotion:'setting-reduced-motion'};Object.entries(keys).forEach(([k,id])=>{const el=document.getElementById(id);if(el)el.checked=st[k]===undefined?(k==='signup'||k==='notifications'):!!st[k]});document.body.classList.toggle('reduce-motion',!!st.reducedMotion);const range=document.getElementById('glass-opacity');if(range)range.value=st.transparency||72;setTransparency(range?.value||72);setMessageHeaderColor(st.messageHeaderColor||'#172033')}
    function setMessageHeaderColor(value){if(!/^#[0-9a-f]{6}$/i.test(value))return;document.documentElement.style.setProperty('--message-header',value);const name=document.getElementById('message-header-color-name');if(name)name.value=value;appData.settings=appData.settings||{};appData.settings.messageHeaderColor=value;saveData()}
    function setTransparency(value){const v=Math.max(25,Math.min(95,Number(value)||72));document.documentElement.style.setProperty('--glass-alpha',v/100);document.body.style.setProperty('--glass-alpha',v/100);const label=document.getElementById('glass-opacity-label');if(label)label.textContent=v+'% opacity';appData.settings=appData.settings||{};appData.settings.transparency=v;try{localStorage.setItem('nova-transparency',String(v))}catch(e){}document.querySelectorAll('body[data-theme="glass"] .card,body[data-theme="glass"] .sidebar,body[data-theme="glass"] .dm-inbox,body[data-theme="glass"] .dm-window,body[data-theme="glass"] .modal-body').forEach(el=>el.style.background='rgba(255,255,255,'+(v/100*.42)+')');document.body.classList.toggle('theme-glass',document.body.dataset.theme==='glass')}
    function resetNovaSettings(){if(!confirm('Reset appearance and privacy settings? Your posts and profile will remain.'))return;appData.settings={};saveData();setTheme('rainbow');loadSettings();toast('Settings reset')}
    function exportNovaData(){const blob=new Blob([JSON.stringify(appData,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='novasocial-data.json';a.click();URL.revokeObjectURL(url);toast('Your data export was created')}
    function initChart(){const ctx=document.getElementById('analyticsChart');if(!ctx||!window.Chart||ctx.dataset.ready)return;ctx.dataset.ready='1';new Chart(ctx,{type:'line',data:{labels:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],datasets:[{label:'Engagement Rate',data:[12,19,15,25,22,30,45],borderColor:'#06b6d4',backgroundColor:'rgba(6,182,212,.12)',fill:true,tension:.4}]},options:{responsive:true,plugins:{legend:{labels:{color:getComputedStyle(document.body).getPropertyValue('--text')}}},scales:{x:{ticks:{color:'#9ca3af'}},y:{ticks:{color:'#9ca3af'}}}}})}
    document.addEventListener('keydown',e=>{if(e.key==='Escape'){document.querySelectorAll('.modal-overlay.active').forEach(el=>el.classList.remove('active'));closeStory()}if(e.key==='Enter'&&e.target.id==='dm-input'){e.preventDefault();sendMessage()}});
    document.querySelectorAll('.modal-overlay').forEach(overlay=>overlay.addEventListener('click',e=>{if(e.target===overlay)overlay.classList.remove('active')}));
    try{const theme=localStorage.getItem('nova-theme');if(theme)setTheme(theme)}catch(e){}
  


/* ===== Socio v3 upgrade ===== */
const SAMPLE_VIDEOS=[];

/* ---------- helpers ---------- */
function makeAvatar(label){
  const s=String(label||'?');const t=safeText((s.replace(/^@/,'').trim()[0]||'?').toUpperCase());
  let h=0;for(const c of s)h=(h*31+c.charCodeAt(0))%360;
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="hsl('+h+',60%,45%)"/><text x="50" y="50" dy=".35em" text-anchor="middle" font-family="Arial" font-size="46" font-weight="700" fill="#fff">'+t+'</text></svg>';
  return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
}
function myAvatar(){return appData.profile.avatar||makeAvatar(appData.profile.name)}
function timeAgo(ts){const s=Math.floor((Date.now()-ts)/1000);if(s<60)return 'Just now';if(s<3600)return Math.floor(s/60)+' min ago';if(s<86400)return Math.floor(s/3600)+' h ago';return new Date(ts).toLocaleDateString()}
function confirmBox(title,text,okLabel,cb){
  document.getElementById('confirm-title').textContent=title;
  document.getElementById('confirm-text').textContent=text;
  const ok=document.getElementById('confirm-ok');ok.textContent=okLabel||'OK';
  ok.onclick=()=>{closeModal('confirm-modal');cb&&cb()};
  openModal('confirm-modal');
}

/* ---------- welcome screen ---------- */
function startWelcomeLaunch(){
  const w=document.getElementById('welcome-screen');if(!w)return;
  w.style.display='flex';w.classList.remove('leaving');
  let n=6;const cd=document.getElementById('welcome-countdown');
  if(cd)cd.textContent='Opening automatically in '+n+' seconds…';
  clearInterval(welcomeLaunchTimer);
  welcomeLaunchTimer=setInterval(()=>{n--;if(n<=0){enterApp();return}if(cd)cd.textContent='Opening automatically in '+n+' second'+(n>1?'s':'')+'…'},1000);
}
function enterApp(){
  clearInterval(welcomeLaunchTimer);welcomeLaunchTimer=null;
  const w=document.getElementById('welcome-screen');
  if(w&&w.style.display!=='none'){w.classList.add('leaving');setTimeout(()=>{w.style.display='none';w.classList.remove('leaving')},450)}
  try{initChart()}catch(e){}
}

/* ---------- follow ---------- */
function toggleFollow(username,btn){
  appData.following=appData.following||[];
  const i=appData.following.indexOf(username);
  if(i>=0){appData.following.splice(i,1);toast('Unfollowed @'+username);saveData()}
  else{appData.following.push(username);toast('You are now following @'+username);addNotification('follow','You started following @'+username+'.')}
  saveData();syncFollowButtons();renderFriends();
}
function syncFollowButtons(){
  const following=appData.following||[];
  document.querySelectorAll('.follow-toggle').forEach(b=>{
    const f=following.includes(b.dataset.user);
    b.textContent=f?'Following':'Follow';
    b.classList.toggle('following',f);
    b.setAttribute('aria-pressed',f?'true':'false');
  });
  const fg=document.getElementById('profile-following');if(fg)fg.textContent=following.length;
  const fl=document.getElementById('profile-followers');if(fl)fl.textContent=(appData.followers||[]).length;
}

/* ---------- notifications & saved ---------- */
function renderNotifications(){
  const list=appData.notifications||[];
  const bell=document.querySelector('.icon-btn[title="Notifications"]');
  if(bell)bell.dataset.unread=String(Math.min(99,list.filter(n=>!n.read).length));
  const box=document.getElementById('notifications-list');if(!box)return;
  if(!list.length){box.innerHTML='<div class="empty-state"><i class="fa-regular fa-bell" style="font-size:2rem;margin-bottom:8px"></i><p>No notifications yet. Likes, comments and follows show up here.</p></div>';return}
  const icons={heart:'fa-heart',comment:'fa-comment',follow:'fa-user-plus',message:'fa-paper-plane'};
  box.innerHTML=list.map(n=>'<div class="notification-item"><div class="notification-icon"><i class="fa-solid '+(icons[n.type]||'fa-bell')+'"></i></div><div><div>'+safeText(n.text)+'</div><span class="notification-time">'+timeAgo(n.created)+'</span></div></div>').join('');
}
function clearNotifications(){appData.notifications=[];saveData();renderNotifications();toast('Notifications cleared')}
function markNotificationsRead(){(appData.notifications||[]).forEach(n=>n.read=true);saveData();renderNotifications()}
function renderSavedPosts(){
  const box=document.getElementById('saved-posts-container');if(!box)return;
  const posts=(appData.savedIds||[]).map(id=>(appData.posts||[]).find(p=>p.id===id)).filter(Boolean);
  box.innerHTML='';
  if(!posts.length){box.innerHTML='<div class="card empty-state"><i class="fa-regular fa-bookmark" style="font-size:2rem;margin-bottom:8px"></i><p>Nothing saved yet. Tap the bookmark on a post to keep it here.</p></div>';return}
  posts.forEach(p=>{
    const row=document.createElement('div');row.className='saved-post-card';
    const m=document.createElement(p.type==='video'?'video':'img');m.src=p.media;if(p.type==='video')m.muted=true;
    const info=document.createElement('div');info.style.flex='1';info.style.minWidth='0';
    const cap=document.createElement('div');cap.textContent=p.caption||'(no caption)';cap.style.overflowWrap='anywhere';
    const meta=document.createElement('small');meta.style.color='var(--text-muted)';meta.textContent=new Date(p.created||Date.now()).toLocaleDateString();
    info.append(cap,meta);
    const rm=document.createElement('button');rm.className='btn btn-secondary';rm.textContent='Remove';
    rm.onclick=()=>{appData.savedIds=appData.savedIds.filter(i=>i!==p.id);saveData();renderSavedPosts();renderUserPosts();toast('Removed from saved posts')};
    row.append(m,info,rm);box.appendChild(row);
  });
}

/* ---------- conversations / messages ---------- */
let replyState=null;
function convInfo(key){
  if(String(key).startsWith('group:')){
    const g=(appData.groups||[]).find(x=>'group:'+x.id===key);
    return {key,name:g?g.name:'Group',avatar:(g&&g.avatar)||makeAvatar(g?g.name:'G'),group:true};
  }
  const clean=String(key||'').replace(/^@/,'');
  return {key,name:clean?'@'+clean:'Select a conversation',username:clean,avatar:makeAvatar(clean||'N')};
}
function lastMsg(key){const m=(appData.conversations||{})[key]||[];return m[m.length-1]}
function chatPreview(m){if(!m)return 'Tap to start chatting';return (m.from==='me'?'You: ':'')+(m.type==='file'?'📎 '+(m.name||'Attachment'):m.type==='post_context'?'📷 Shared a post':(m.text||''))}
function renderChatList(query=''){
  const box=document.getElementById('dm-list');if(!box)return;
  const q=String(query||'').trim().replace(/^@/,'').toLowerCase();
  const keys=new Set();

  (appData.groups||[]).forEach(g=>keys.add('group:'+g.id));
  Object.keys(appData.conversations||{}).forEach(k=>keys.add(k));
  let items=[...keys].map(k=>{
    const info=convInfo(k),last=lastMsg(k);
    const hit=q&&(appData.conversations[k]||[]).some(m=>m.type!=='file'&&(m.text||'').toLowerCase().includes(q));
    return {info,last,t:last?(last.created||0):0,hit};
  });
  if(q)items=items.filter(i=>(i.info.name+' '+(i.info.username||'')).toLowerCase().includes(q)||i.hit);
  items.sort((a,b)=>b.t-a.t);
  box.innerHTML='';
  items.forEach(i=>{
    const row=document.createElement('div');row.className='dm-item'+(i.info.key===conversationKey()?' active':'');
    const img=document.createElement('img');img.className='avatar';img.src=i.info.avatar;img.alt='';
    const d=document.createElement('div');
    const s=document.createElement('strong');s.textContent=i.info.name;
    const sm=document.createElement('small');sm.textContent=i.hit&&!i.last?'':chatPreview(i.last);
    d.append(s,sm);row.append(img,d);
    if(i.last){const tm=document.createElement('span');tm.className='dm-time';tm.textContent=new Date(i.last.created||Date.now()).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});row.append(tm)}
    row.onclick=()=>openConversation(i.info.key);
    box.appendChild(row);
  });
  const clean=q.replace(/[^a-z0-9_.]/g,'');
  if(q&&clean&&!items.some(i=>i.info.username===clean)){
    const row=document.createElement('div');row.className='dm-item dm-start';
    row.innerHTML='<i class="fa-solid fa-user-plus" style="font-size:1.3rem;width:42px;text-align:center"></i><div><strong></strong><small>Start a new chat</small></div>';
    row.querySelector('strong').textContent='@'+clean;
    row.onclick=()=>{const s=document.getElementById('chat-search');if(s)s.value='';openConversation(clean)};
    box.appendChild(row);
  }
  if(!items.length&&!q)box.innerHTML='<div class="empty-state">No chats yet.</div>';
}
function openConversation(key){
  if(!key)return;
  appData.activeConversation=key;cancelReply();saveData();
  renderChatList(document.getElementById('chat-search')?.value||'');
  restoreMessages();
}
function restoreMessages(){
  const box=document.getElementById('dm-messages-container');if(!box)return;
  const key=conversationKey(),info=convInfo(key);
  const hAv=document.getElementById('dm-active-avatar'),hT=document.getElementById('dm-active-title');
  if(hAv)hAv.src=info.avatar;if(hT)hT.textContent=info.name;
  const msgs=getConversation(key);
  box.innerHTML='';
  if(!msgs.length){box.innerHTML='<div class="empty-state" style="margin:auto">Say hi to '+safeText(info.name)+' 👋</div>'}
  msgs.forEach(m=>{
    const mine=m.from==='me';
    const row=document.createElement('div');row.className='msg-row '+(mine?'sent':'received');
    const av=document.createElement('img');av.className='msg-avatar';av.src=mine?myAvatar():info.avatar;av.alt='';av.title=mine?'You':info.name;
    const main=document.createElement('div');main.className='msg-main';
    const b=document.createElement('div');b.className='msg-bubble '+(mine?'sent':'received');
    if(m.replyTo){
      const q=document.createElement('div');q.className='msg-quote';
      const qs=document.createElement('strong');qs.textContent=m.replyTo.name||'';
      q.append(qs,document.createTextNode(m.replyTo.text||''));b.appendChild(q);
    }
    if(m.type==='post_context'){
      const label=document.createElement('strong');label.textContent='Post shared in chat';label.style.display='block';label.style.marginBottom='6px';b.appendChild(label);
      const linkedPost=(appData.posts||[]).find(p=>String(p.id)===String(m.postId));
      const mediaSrc=m.media||(linkedPost&&linkedPost.media)||'';
      const mediaType=m.mediaType||(linkedPost&&linkedPost.type)||'image';
      if(mediaSrc){const media=document.createElement(mediaType==='video'?'video':'img');media.src=mediaSrc;media.alt='Shared post';media.style.cssText='max-width:230px;max-height:220px;display:block;border-radius:10px;margin-bottom:7px';if(mediaType==='video'){media.controls=true;media.playsInline=true}b.appendChild(media)}
      const caption=document.createElement('div');caption.textContent=m.caption||(linkedPost&&linkedPost.caption)||'Shared a post';b.appendChild(caption);
      const note=document.createElement('small');note.textContent='From '+(m.authorUsername||'the post author');note.style.display='block';b.appendChild(note);
    }else if(m.type==='file'){
      if((m.mime||'').startsWith('image/')){const img=document.createElement('img');img.src=m.data;img.alt=m.name||'Image';img.style.cssText='max-width:220px;max-height:220px;display:block;border-radius:10px';b.appendChild(img)}
      else if((m.mime||'').startsWith('video/')){const v=document.createElement('video');v.src=m.data;v.controls=true;v.style.cssText='max-width:230px;max-height:220px;display:block';b.appendChild(v)}
      const a=document.createElement('a');a.href=m.data;a.download=m.name||'attachment';a.textContent='📎 '+(m.name||'Download attachment');a.style.color='inherit';b.appendChild(a);
    }else{const t=document.createElement('span');t.textContent=m.text||'';b.appendChild(t)}
    const time=document.createElement('small');time.className='message-time';time.textContent=new Date(m.created||Date.now()).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});b.appendChild(time);
    const act=document.createElement('div');act.className='msg-actions';
    const rb=document.createElement('button');rb.innerHTML='<i class="fa-solid fa-reply"></i> Reply';rb.onclick=()=>setReply(m.id);
    const db=document.createElement('button');db.className='del';db.innerHTML='<i class="fa-solid fa-trash"></i> Delete';db.onclick=()=>deleteMessage(m.id);
    act.append(rb,db);main.append(b,act);row.append(av,main);box.appendChild(row);
  });
  box.scrollTop=box.scrollHeight;
  const input=document.getElementById('dm-input');if(input)input.placeholder='Message '+info.name+'...';
  updateChatTools();
}
function setReply(id){
  const m=getConversation().find(x=>x.id===id);if(!m)return;
  replyState={id:m.id,name:m.from==='me'?'You':convInfo(conversationKey()).name,text:m.type==='file'?'📎 '+(m.name||'Attachment'):(m.text||'')};
  document.getElementById('reply-name').textContent='Replying to '+replyState.name;
  document.getElementById('reply-text').textContent=replyState.text;
  document.getElementById('reply-bar').classList.add('active');
  document.getElementById('dm-input')?.focus();
}
function cancelReply(){replyState=null;document.getElementById('reply-bar')?.classList.remove('active')}
function deleteMessage(id){
  confirmBox('Delete message?','This message will be removed from this chat on this device.','Delete',()=>{
    appData.conversations[conversationKey()]=getConversation().filter(m=>m.id!==id);
    if(replyState&&replyState.id===id)cancelReply();
    saveData();restoreMessages();renderChatList(document.getElementById('chat-search')?.value||'');toast('Message deleted');
  });
}
function sendMessage(){
  const input=document.getElementById('dm-input');if(!input)return;
  const text=input.value.trim();if(!text)return;
  const msg={id:Date.now(),type:'text',text,created:Date.now(),from:'me'};
  if(replyState)msg.replyTo={name:replyState.name,text:replyState.text};
  getConversation().push(msg);input.value='';cancelReply();
  if(!saveData())return;
  restoreMessages();renderChatList(document.getElementById('chat-search')?.value||'');
  if(chatAIEnabled(conversationKey()))setTimeout(()=>sendLocalChatAIReply(text),450);
}
function sendAttachment(input){
  const file=input.files?.[0];if(!file)return;
  if(file.size>2*1024*1024){toast('Please use an attachment smaller than 2 MB.');input.value='';return}
  const reader=new FileReader();
  reader.onload=()=>{
    const msg={id:Date.now(),type:'file',name:file.name,mime:file.type||'application/octet-stream',data:reader.result,size:file.size,created:Date.now(),from:'me'};
    if(replyState)msg.replyTo={name:replyState.name,text:replyState.text};
    getConversation().push(msg);cancelReply();
    if(saveData()){restoreMessages();renderChatList(document.getElementById('chat-search')?.value||'');toast('Attachment sent')}
    input.value='';
  };
  reader.onerror=()=>toast('Could not read this attachment.');
  reader.readAsDataURL(file);
}

/* ---------- calls ---------- */
let callStream=null,callTimer=null,callConnectTimer=null,callActive=false;
async function startCall(kind){
  const info=convInfo(conversationKey());
  document.getElementById('call-kind-title').textContent=kind==='video'?'Video call':'Audio call';
  document.getElementById('call-avatar').src=info.avatar;
  document.getElementById('call-contact-name').textContent=info.name;
  const status=document.getElementById('call-status'),prev=document.getElementById('call-preview');
  status.textContent='Calling…';prev.style.display='none';
  callActive=true;openModal('call-modal');
  if(kind==='video'&&navigator.mediaDevices?.getUserMedia){
    try{callStream=await navigator.mediaDevices.getUserMedia({video:true,audio:true});prev.srcObject=callStream;prev.style.display='block'}
    catch(e){status.textContent='Calling… (camera not available)'}
  }
  callConnectTimer=setTimeout(()=>{
    if(!callActive)return;let sec=0;
    status.textContent='Connected · 00:00';
    callTimer=setInterval(()=>{sec++;status.textContent='Connected · '+String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')},1000);
  },2500);
}
function cleanupCall(){
  callActive=false;clearTimeout(callConnectTimer);clearInterval(callTimer);
  if(callStream){callStream.getTracks().forEach(t=>t.stop());callStream=null}
  const prev=document.getElementById('call-preview');if(prev){prev.srcObject=null;prev.style.display='none'}
}
function endCall(){const was=callActive;cleanupCall();closeModal('call-modal');if(was)toast('Call ended')}
function toggleCallMute(btn){
  const on=btn.classList.toggle('off');btn.style.background=on?'#6b7280':'';
  btn.innerHTML=on?'<i class="fa-solid fa-microphone-slash"></i>':'<i class="fa-solid fa-microphone"></i>';
  callStream?.getAudioTracks().forEach(t=>t.enabled=!on);
}
function toggleCallVideo(btn){
  const on=btn.classList.toggle('off');btn.style.background=on?'#6b7280':'';
  btn.innerHTML=on?'<i class="fa-solid fa-video-slash"></i>':'<i class="fa-solid fa-video"></i>';
  callStream?.getVideoTracks().forEach(t=>t.enabled=!on);
}
new MutationObserver(()=>{const m=document.getElementById('call-modal');if(m&&!m.classList.contains('active'))cleanupCall()}).observe(document.getElementById('call-modal'),{attributes:true,attributeFilter:['class']});

/* ---------- profile photo menu (in-page) ---------- */
function profilePhotoMenu(){
  document.getElementById('photo-menu-preview').src=myAvatar();
  openModal('photo-menu-modal');
}
function chooseNewProfilePhoto(){
  const inp=document.getElementById('profile-photo-input');inp.value='';inp.click();closeModal('photo-menu-modal');
}
function removeProfilePhoto(){
  confirmBox('Delete profile photo?','Your photo will be replaced with a default avatar.','Delete',()=>{
    appData.profile.avatar=makeAvatar(appData.profile.name);saveData();renderProfile();renderUserPosts();closeModal('photo-menu-modal');toast('Profile photo deleted');
  });
}

/* ---------- opacity / theme ---------- */
let opSaveTimer;
function setTransparency(value){
  const v=Math.max(20,Math.min(100,Number(value)||100));
  document.documentElement.style.setProperty('--ui-op',v+'%');
  const label=document.getElementById('glass-opacity-label');if(label)label.textContent=v+'% opacity';
  const range=document.getElementById('glass-opacity');if(range&&Number(range.value)!==v)range.value=v;
  appData.settings=appData.settings||{};appData.settings.transparency=v;
  clearTimeout(opSaveTimer);opSaveTimer=setTimeout(saveData,400);
}
function setTheme(theme){
  const allowed=['cyberpunk','pastel','gold','dark','ocean','forest','glass','rainbow','sunshine','sakura','aurora','mono','paper'];
  if(!allowed.includes(theme))theme='rainbow';
  document.body.setAttribute('data-theme',theme);document.body.classList.remove('theme-glass');
  document.querySelectorAll('.theme-choice').forEach(b=>b.classList.toggle('selected',(b.getAttribute('onclick')||'').includes("'"+theme+"'")));
  try{localStorage.setItem('nova-theme',theme)}catch(e){}
  const color=appData.settings?.messageHeaderColor||'#172033';
  document.documentElement.style.setProperty('--message-header',color);
  const ci=document.getElementById('message-header-color');if(ci)ci.value=color;
}
function loadSettings(){
  const st=appData.settings||{};
  const keys={auth:'setting-auth',signup:'setting-signup',privateProfile:'setting-private',notifications:'setting-notifications',reducedMotion:'setting-reduced-motion'};
  Object.entries(keys).forEach(([k,id])=>{const el=document.getElementById(id);if(el)el.checked=st[k]===undefined?(k==='signup'||k==='notifications'):!!st[k]});
  document.body.classList.toggle('reduce-motion',!!st.reducedMotion);
  const range=document.getElementById('glass-opacity');const v=st.transparency||100;if(range)range.value=v;
  setTransparency(v);setMessageHeaderColor(st.messageHeaderColor||'#172033');
  setTheme(document.body.getAttribute('data-theme'));
}

/* ---------- reels ---------- */
let reelObserver=null,reelSignature='';
function reelList(){
  const mine=(appData.posts||[]).filter(p=>p.type==='video').map(p=>({title:p.caption||'My reel',user:(appData.profile.username||'@you').replace(/^@/,''),src:p.media,avatar:myAvatar(),mine:true}));
  const others=SAMPLE_VIDEOS.map(v=>({...v,avatar:(NOVA_PEOPLE.find(p=>p.username===v.user)||{}).avatar||makeAvatar(v.user)}));
  return [...mine,...others];
}
function ensureReels(){
  const sig=(appData.posts||[]).filter(p=>p.type==='video').map(p=>p.id).join(',');
  const c=document.getElementById('reels-container');
  if(c&&(!c.children.length||sig!==reelSignature)){reelSignature=sig;renderReels()}
}
function renderReels(){
  const c=document.getElementById('reels-container');if(!c)return;c.innerHTML='';
  const reels=reelList();
  if(!reels.length){c.innerHTML='<div class="empty-state">No videos yet. Upload a video to Watch or publish a video post to see it here.</div>';return}
  reels.forEach(r=>{
    const card=document.createElement('div');card.className='reel-card';
    const v=document.createElement('video');v.className='reel-video';v.loop=true;v.muted=true;v.playsInline=true;v.preload='metadata';v.src=r.src;
    v.addEventListener('click',()=>toggleReelPlay(card));
    v.addEventListener('play',()=>card.classList.remove('paused'));
    v.addEventListener('pause',()=>{if(card.dataset.userPaused)card.classList.add('paused')});
    const ind=document.createElement('div');ind.className='reel-play-indicator';ind.innerHTML='<i class="fa-solid fa-play"></i>';
    const prog=document.createElement('div');prog.className='reel-progress';const bar=document.createElement('span');prog.appendChild(bar);
    v.addEventListener('timeupdate',()=>{bar.style.width=(v.duration?v.currentTime/v.duration*100:0)+'%'});
    prog.addEventListener('click',e=>{const rc=prog.getBoundingClientRect();if(v.duration)v.currentTime=v.duration*(e.clientX-rc.left)/rc.width});
    const side=document.createElement('div');side.className='reel-side-actions';
    side.innerHTML='<div class="reel-action-btn" onclick="toggleReelLike(this)"><i class="fa-regular fa-heart"></i></div><div class="reel-action-btn" onclick="commentOnReel(this)"><i class="fa-regular fa-comment"></i></div><div class="reel-action-btn" onclick="shareReel(this)"><i class="fa-regular fa-paper-plane"></i></div><div class="reel-action-btn" onclick="toggleReelAudio(this)"><i class="fa-solid fa-volume-xmark"></i></div>';
    const ov=document.createElement('div');ov.className='reel-overlay';
    const head=document.createElement('div');head.style.cssText='display:flex;align-items:center;gap:10px;margin-bottom:8px';
    const av=document.createElement('img');av.className='avatar';av.src=r.avatar;av.style.cssText='width:32px;height:32px';av.alt='';
    const nm=document.createElement('strong');nm.textContent='@'+r.user;head.append(av,nm);
    if(!r.mine){const fb=document.createElement('button');fb.className='btn btn-secondary follow-toggle';fb.dataset.user=r.user;fb.style.cssText='padding:4px 10px;font-size:.75rem';fb.textContent='Follow';fb.onclick=()=>toggleFollow(r.user,fb);head.appendChild(fb)}
    const cap=document.createElement('p');cap.textContent=r.title;
    ov.append(head,cap);
    card.append(v,ind,prog,side,ov);c.appendChild(card);
  });
  syncFollowButtons();setupReelObserver();
}
function setupReelObserver(){
  const c=document.getElementById('reels-container');if(!c)return;
  if(reelObserver)reelObserver.disconnect();
  reelObserver=new IntersectionObserver(entries=>{
    entries.forEach(en=>{
      const v=en.target.querySelector('video');
      if(en.isIntersecting&&en.intersectionRatio>=.6){
        if(!en.target.dataset.userPaused&&document.getElementById('view-reels').classList.contains('active'))v.play().catch(()=>{});
      }else v.pause();
    });
  },{root:c,threshold:[0,.6,1]});
  c.querySelectorAll('.reel-card').forEach(card=>reelObserver.observe(card));
}
function currentReelCard(){const c=document.getElementById('reels-container');if(!c||!c.clientHeight)return null;return c.children[Math.round(c.scrollTop/c.clientHeight)]||null}
function toggleReelPlay(card){
  card=card||currentReelCard();if(!card)return;const v=card.querySelector('video');
  if(v.paused){delete card.dataset.userPaused;card.classList.remove('paused');v.play().catch(()=>{})}
  else{card.dataset.userPaused='1';v.pause();card.classList.add('paused')}
}
function reelStep(dir){const c=document.getElementById('reels-container');if(c)c.scrollBy({top:dir*c.clientHeight,behavior:'smooth'})}
function playCurrentReel(){const card=currentReelCard();if(card&&!card.dataset.userPaused)card.querySelector('video').play().catch(()=>{})}
function pauseAllReels(){document.querySelectorAll('#reels-container video').forEach(v=>v.pause())}

/* ---------- watch / video player ---------- */
function watchEls(){return {stage:document.getElementById('watch-stage'),video:document.getElementById('watch-player'),embed:document.getElementById('watch-embed'),title:document.getElementById('watch-title')}}
function playInWatch(src,title,sub){
  const w=watchEls();w.embed.src='about:blank';w.stage.classList.remove('has-embed');
  w.video.src=src;w.video.loop=document.getElementById('watch-loop').checked;w.video.playbackRate=Number(document.getElementById('watch-speed').value)||1;
  w.stage.classList.add('has-video');w.video.play().catch(()=>{});
  w.title.textContent=title||'Now playing';document.getElementById('watch-sub').textContent=sub||'';
  document.querySelectorAll('.watch-row').forEach(r=>r.classList.toggle('active',r.dataset.src===src));
}
function playEmbed(url,title){
  const w=watchEls();w.video.pause();w.video.removeAttribute('src');w.video.load();w.stage.classList.remove('has-video');
  w.embed.src=url;w.stage.classList.add('has-embed');w.title.textContent=title||'Now playing';document.getElementById('watch-sub').textContent='Embedded video';
}
function watchFromFile(input){
  const f=input.files?.[0];if(!f)return;
  if(!f.type.startsWith('video/')&&!f.type.startsWith('audio/')){toast('Please choose a video or audio file');input.value='';return}
  playInWatch(URL.createObjectURL(f),f.name,'From your device');input.value='';
}
function watchFromUrl(){
  const url=document.getElementById('watch-url').value.trim();if(!url){toast('Paste a video link first');return}
  const yt=url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  if(yt){playEmbed('https://www.youtube.com/embed/'+yt[1]+'?autoplay=1&rel=0','YouTube video');return}
  if(!/^https?:\/\//i.test(url)){toast('Enter a full link starting with https://');return}
  playInWatch(url,url.split('/').pop().split('?')[0]||'Video','From link');
}
function setWatchSpeed(v){watchEls().video.playbackRate=Number(v)||1}
function setWatchLoop(on){watchEls().video.loop=!!on}
function watchSkip(sec){const v=watchEls().video;if(v.src)v.currentTime=Math.max(0,v.currentTime+sec)}
function watchPip(){const v=watchEls().video;if(!v.src)return;if(document.pictureInPictureElement)document.exitPictureInPicture();else if(v.requestPictureInPicture)v.requestPictureInPicture().catch(()=>toast('Picture-in-picture is not available'));else toast('Picture-in-picture is not supported here')}
function watchFullscreen(){const s=watchEls().stage;if(document.fullscreenElement)document.exitFullscreen();else if(s.requestFullscreen)s.requestFullscreen()}
function pauseWatch(){const v=document.getElementById('watch-player');if(v)v.pause();const e=document.getElementById('watch-embed');if(e&&e.src&&e.src!=='about:blank'&&!document.getElementById('view-watch').classList.contains('active')){e.src='about:blank';document.getElementById('watch-stage').classList.remove('has-embed')}}
function renderWatchList(){
  const box=document.getElementById('watch-list');if(!box)return;box.innerHTML='';
  const mine=(appData.posts||[]).filter(p=>p.type==='video').map(p=>({title:p.caption||'My video',sub:'Your post',src:p.media}));
  const items=[...mine,...SAMPLE_VIDEOS.map(v=>({title:v.title,sub:'@'+v.user,src:v.src}))];
  items.forEach(it=>{
    const row=document.createElement('div');row.className='watch-row';row.dataset.src=it.src;
    row.innerHTML='<i class="fa-solid fa-circle-play"></i><div><strong></strong><small></small></div>';
    row.querySelector('strong').textContent=it.title;row.querySelector('small').textContent=it.sub;
    row.onclick=()=>playInWatch(it.src,it.title,it.sub);box.appendChild(row);
  });
}
(function(){
  const v=document.getElementById('watch-player');
  v.addEventListener('error',()=>{if(v.getAttribute('src'))toast('Could not play this video. Check the link or try another file.')});
})();

/* ---------- navigation hook ---------- */
const _origSwitchView=switchView;
switchView=function(viewId){
  _origSwitchView(viewId);
  if(viewId==='reels'){ensureReels();resetReelsToTop();setTimeout(()=>{resetReelsToTop();playCurrentReel()},150)}else pauseAllReels();
  if(viewId==='watch')renderWatchList();else pauseWatch();
  if(viewId==='notifications')markNotificationsRead();
};
document.addEventListener('keydown',e=>{
  if(!document.getElementById('view-reels').classList.contains('active'))return;
  if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
  if(e.key==='ArrowDown'){e.preventDefault();reelStep(1)}
  else if(e.key==='ArrowUp'){e.preventDefault();reelStep(-1)}
  else if(e.key===' '||e.key==='k'){e.preventDefault();toggleReelPlay()}
});

/* ---------- start ---------- */

  


/* ===== v4: engagement (likes / comments / views), Watch library, comments ===== */
function fmtNum(n){n=Number(n)||0;if(n>=1e6)return (n/1e6).toFixed(1).replace(/\.0$/,'')+'M';if(n>=1e4)return Math.round(n/1e3)+'K';if(n>=1e3)return (n/1e3).toFixed(1).replace(/\.0$/,'')+'K';return String(n)}
function engBase(key){
  return {likes:0,views:0};
}
function eng(key){appData.engagement=appData.engagement||{};const e=appData.engagement[key]||(appData.engagement[key]={liked:false,views:0,comments:[]});e.comments=e.comments||[];return e}
function engLikes(key){return engBase(key).likes+(eng(key).liked?1:0)}
function engViews(key){return engBase(key).views+(eng(key).views||0)}
let engSaveTimer;function saveSoon(){clearTimeout(engSaveTimer);engSaveTimer=setTimeout(saveData,300)}
function addCommentTo(key,text){
  eng(key).comments.push({id:Date.now()+Math.random(),user:appData.profile.username||'@you',text,created:Date.now(),likes:0,liked:false});
  saveData();addNotification('comment','You commented on a video.');
}
function renderCommentsFor(key,box,onChange){
  box.innerHTML='';const list=eng(key).comments;
  if(!list.length){box.innerHTML='<div class="empty-state">No comments yet. Be the first to comment!</div>';return}
  list.slice().reverse().forEach(c=>{
    const row=document.createElement('div');row.className='cmt-row';
    const av=document.createElement('img');av.className='msg-avatar';av.src=myAvatar();av.alt='';
    const body=document.createElement('div');body.className='cmt-body';
    const head=document.createElement('div');
    const u=document.createElement('strong');u.textContent=c.user||'@you';
    const t=document.createElement('small');t.textContent=' · '+timeAgo(c.created);
    head.append(u,t);
    const txt=document.createElement('div');txt.className='cmt-text';txt.textContent=c.text;
    const act=document.createElement('div');act.className='cmt-actions';
    const lk=document.createElement('button');lk.innerHTML='<i class="'+(c.liked?'fa-solid':'fa-regular')+' fa-heart" style="'+(c.liked?'color:var(--secondary)':'')+'"></i> '+(c.likes||0);
    lk.onclick=()=>{c.liked=!c.liked;c.likes=Math.max(0,(c.likes||0)+(c.liked?1:-1));saveSoon();renderCommentsFor(key,box,onChange)};
    const del=document.createElement('button');del.innerHTML='<i class="fa-solid fa-trash"></i> Delete';
    del.onclick=()=>{eng(key).comments=eng(key).comments.filter(x=>x.id!==c.id);saveData();renderCommentsFor(key,box,onChange);onChange&&onChange();toast('Comment deleted')};
    act.append(lk,del);body.append(head,txt,act);row.append(av,body);box.appendChild(row);
  });
}

/* ---------- feed posts: comment count + likes for the sample post ---------- */
function ensureCountLabel(card,n){
  if(!card)return;
  let l=card.querySelector('.comment-count');
  if(!l){l=document.createElement('p');l.className='comment-count';l.onclick=()=>card.classList.toggle('comments-open');
    const lc=card.querySelector('.likes-count');if(!lc)return;lc.insertAdjacentElement('afterend',l)}
  l.textContent=n?('View '+(n===1?'1 comment':'all '+n+' comments')):'No comments yet — be the first';
}
const _origRenderComments=renderComments;
renderComments=function(post,list){_origRenderComments(post,list);ensureCountLabel(list&&list.closest('.post-card'),(post.comments||[]).length)};
function syncStaticPost(card,key){
  const e=eng(key);
  const heart=card.querySelector('.post-actions .fa-heart');
  if(heart){heart.classList.toggle('liked',e.liked);heart.classList.toggle('fa-solid',e.liked);heart.classList.toggle('fa-regular',!e.liked)}
  const lc=card.querySelector('.likes-count');if(lc)lc.innerHTML='<strong>'+engLikes(key).toLocaleString()+' likes</strong>';
  const list=card.querySelector('.post-comment-list');
  if(list){list.innerHTML='';e.comments.forEach(c=>{const row=document.createElement('div');row.className='comment-row';const s=document.createElement('strong');s.textContent=(c.user||'@you')+' ';row.append(s,document.createTextNode(c.text||''));list.appendChild(row)})}
  ensureCountLabel(card,e.comments.length);
}
function initStaticPosts(){document.querySelectorAll('.post-card[data-eng-key]').forEach(c=>syncStaticPost(c,c.dataset.engKey))}
const _origToggleLike=toggleLike;
toggleLike=function(icon){
  const card=icon&&icon.closest&&icon.closest('.post-card');const key=card&&card.dataset.engKey;
  if(!key)return _origToggleLike(icon);
  const e=eng(key);e.liked=!e.liked;saveData();syncStaticPost(card,key);
  if(e.liked)addNotification('heart','You liked a post.');
};
const _origAddComment=addComment;
addComment=function(e,form){
  const card=form.closest('.post-card');const key=card&&card.dataset.engKey;
  if(!key)return _origAddComment(e,form);
  e.preventDefault();const input=form.querySelector('input');const v=input.value.trim();if(!v)return;
  eng(key).comments.push({id:Date.now()+Math.random(),user:appData.profile.username||'@you',text:v,created:Date.now()});
  saveData();input.value='';syncStaticPost(card,key);addNotification('comment','You commented on a post.');
};

/* ---------- Watch library (saved in IndexedDB so uploads stay in Watch) ---------- */
let watchLibrary=[],watchCurrent=null;
function idbOpen(){return new Promise((res,rej)=>{if(!window.indexedDB){rej(new Error('no idb'));return}const r=indexedDB.open(MEDIA_DB(),2);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains('videos'))d.createObjectStore('videos',{keyPath:'id'});if(!d.objectStoreNames.contains('media'))d.createObjectStore('media',{keyPath:'id'})};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
async function idbPut(rec){const db=await idbOpen();return new Promise((res,rej)=>{const tx=db.transaction('videos','readwrite');tx.objectStore('videos').put(rec);tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error)})}
async function idbAll(){const db=await idbOpen();return new Promise((res,rej)=>{const r=db.transaction('videos').objectStore('videos').getAll();r.onsuccess=()=>res(r.result||[]);r.onerror=()=>rej(r.error)})}
async function idbDel(id){const db=await idbOpen();return new Promise((res,rej)=>{const tx=db.transaction('videos','readwrite');tx.objectStore('videos').delete(id);tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error)})}
async function loadWatchLibrary(){
  try{
    const recs=await idbAll();
    watchLibrary=recs.sort((a,b)=>b.created-a.created).map(r=>({id:r.id,key:'u:'+r.id,title:r.name,src:URL.createObjectURL(r.blob),size:r.size,created:r.created,type:r.type}));
  }catch(e){watchLibrary=watchLibrary||[]}
  reelSignature='';renderWatchList();
}
function fmtSize(b){return b>=1048576?(b/1048576).toFixed(1)+' MB':Math.max(1,Math.round(b/1024))+' KB'}
async function watchFromFile(input){
  const files=[...(input.files||[])];if(!files.length)return;
  let first=null;
  for(const f of files){
    if(!f.type.startsWith('video/')&&!f.type.startsWith('audio/')){toast('"'+f.name+'" is not a video or audio file');continue}
    const id=Date.now()+'-'+Math.random().toString(36).slice(2,7);
    const item={id,key:'u:'+id,title:f.name,src:URL.createObjectURL(f),size:f.size,created:Date.now(),type:f.type};
    watchLibrary.unshift(item);reelSignature='';
    try{await idbPut({id,name:f.name,type:f.type,size:f.size,created:item.created,blob:f});navigator.storage?.persist?.()}
    catch(e){toast('Playing now, but this browser could not save "'+f.name+'" for later')}
    if(!first)first=item;
  }
  input.value='';
  if(first){playInWatch(first.src,first.title,'Your upload',first.key);toast(files.length>1?'Videos saved to your Watch library':'Saved to your Watch library')}
  renderWatchList();
}
function playInWatch(src,title,sub,key){
  const w=watchEls();w.embed.src='about:blank';w.stage.classList.remove('has-embed');
  w.video.src=src;w.video.loop=document.getElementById('watch-loop').checked;w.video.playbackRate=Number(document.getElementById('watch-speed').value)||1;
  w.stage.classList.add('has-video');w.video.play().catch(()=>{});
  w.title.textContent=title||'Now playing';document.getElementById('watch-sub').textContent=sub||'';
  watchCurrent=key?{key,title}:null;
  if(key){eng(key).views=(eng(key).views||0)+1;saveSoon()}
  document.querySelectorAll('.watch-row').forEach(r=>r.classList.toggle('active',r.dataset.key===key));
  renderWatchEngage();
}
function playEmbed(url,title,key){
  const w=watchEls();w.video.pause();w.video.removeAttribute('src');w.video.load();w.stage.classList.remove('has-video');
  w.embed.src=url;w.stage.classList.add('has-embed');w.title.textContent=title||'Now playing';document.getElementById('watch-sub').textContent='Embedded video';
  watchCurrent=key?{key,title}:null;if(key){eng(key).views=(eng(key).views||0)+1;saveSoon()}
  document.querySelectorAll('.watch-row').forEach(r=>r.classList.remove('active'));
  renderWatchEngage();
}
function watchFromUrl(){
  const url=document.getElementById('watch-url').value.trim();if(!url){toast('Paste a video link first');return}
  const yt=url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/);
  if(yt){playEmbed('https://www.youtube.com/embed/'+yt[1]+'?autoplay=1&rel=0','YouTube video','yt:'+yt[1]);return}
  if(!/^https?:\/\//i.test(url)){toast('Enter a full link starting with https://');return}
  playInWatch(url,url.split('/').pop().split('?')[0]||'Video','From link','url:'+url);
}
function renderWatchEngage(){
  const bar=document.getElementById('watch-engage'),card=document.getElementById('watch-comments-card');
  const has=!!watchCurrent;
  if(bar)bar.style.display=has?'flex':'none';if(card)card.style.display=has?'block':'none';
  if(!has)return;
  const k=watchCurrent.key,e=eng(k);
  const heart=document.querySelector('#watch-like i');
  if(heart){heart.className=(e.liked?'fa-solid':'fa-regular')+' fa-heart';heart.style.color=e.liked?'var(--secondary)':''}
  document.getElementById('watch-like-count').textContent=fmtNum(engLikes(k));
  document.getElementById('watch-comment-count').textContent=fmtNum(e.comments.length);
  document.getElementById('watch-view-count').textContent=fmtNum(engViews(k));
  document.getElementById('watch-comments-title').textContent='Comments ('+e.comments.length+')';
  renderCommentsFor(k,document.getElementById('watch-comment-list'),()=>{renderWatchEngage();renderWatchList()});
}
function watchLike(){
  if(!watchCurrent)return;const e=eng(watchCurrent.key);e.liked=!e.liked;saveData();
  if(e.liked)addNotification('heart','You liked "'+watchCurrent.title+'".');
  renderWatchEngage();renderWatchList();
}
function addWatchComment(ev){
  ev.preventDefault();if(!watchCurrent)return;
  const input=document.getElementById('watch-comment-input');const v=input.value.trim();if(!v)return;
  addCommentTo(watchCurrent.key,v);input.value='';renderWatchEngage();renderWatchList();
}
function watchShare(){
  if(!watchCurrent)return;const text='Watch "'+watchCurrent.title+'" on Socio';
  if(navigator.share)navigator.share({title:'Socio',text}).catch(()=>{});else copyTextFallback(text);
}
function watchRow(it,sub,deletable){
  const row=document.createElement('div');row.className='watch-row';row.dataset.key=it.key;
  if(watchCurrent&&watchCurrent.key===it.key)row.classList.add('active');
  const e=eng(it.key);
  row.innerHTML='<i class="fa-solid fa-circle-play"></i><div style="flex:1;min-width:0"><strong></strong><small class="wr-sub"></small><small class="wr-stats"></small></div>';
  row.querySelector('strong').textContent=it.title;
  row.querySelector('.wr-sub').textContent=sub;
  row.querySelector('.wr-stats').textContent='♥ '+fmtNum(engLikes(it.key))+'   💬 '+e.comments.length+'   👁 '+fmtNum(engViews(it.key));
  row.onclick=()=>playInWatch(it.src,it.title,sub,it.key);
  if(deletable){
    const d=document.createElement('button');d.className='post-delete-btn';d.title='Delete from Watch';d.innerHTML='<i class="fa-solid fa-trash"></i>';
    d.onclick=ev=>{ev.stopPropagation();confirmBox('Delete this video?','"'+it.title+'" will be removed from your Watch library on this device.','Delete',async()=>{
      try{await idbDel(it.id)}catch(err){}
      watchLibrary=watchLibrary.filter(v=>v.id!==it.id);delete appData.engagement?.[it.key];saveData();reelSignature='';
      if(watchCurrent&&watchCurrent.key===it.key){watchEls().video.pause();watchEls().video.removeAttribute('src');watchEls().video.load();watchEls().stage.classList.remove('has-video');watchCurrent=null;document.getElementById('watch-title').textContent='Nothing playing';document.getElementById('watch-sub').textContent='';renderWatchEngage()}
      renderWatchList();toast('Video deleted');
    })};
    row.appendChild(d);
  }
  return row;
}
function renderWatchList(){
  const box=document.getElementById('watch-list');if(!box)return;box.innerHTML='';
  const group=title=>{const h=document.createElement('div');h.className='watch-group';h.textContent=title;box.appendChild(h)};
  group('Your uploads');
  if(!watchLibrary.length){const p=document.createElement('p');p.className='muted-line';p.style.marginBottom='10px';p.textContent='Videos you upload here are saved in your Watch library and stay here next time you open the app.';box.appendChild(p)}
  watchLibrary.forEach(it=>box.appendChild(watchRow(it,'Your upload · '+fmtSize(it.size||0),true)));
  const mine=(appData.posts||[]).filter(p=>p.type==='video').map(p=>({key:'p:'+p.id,title:p.caption||'My video post',src:p.media}));
  if(mine.length){group('Your video posts');mine.forEach(it=>box.appendChild(watchRow(it,'Your post',false)))}

}

/* ---------- Reels with likes + comments ---------- */
function reelList(){
  const me=(appData.profile.username||'@you').replace(/^@/,'');
  const up=watchLibrary.filter(v=>(v.type||'').startsWith('video/')).map(v=>({title:v.title,user:me,src:v.src,avatar:myAvatar(),mine:true,key:v.key,created:v.created||0}));
  const mine=(appData.posts||[]).filter(p=>p.type==='video'&&p.media).map(p=>({title:p.caption||'My reel',user:me,src:p.media,avatar:myAvatar(),mine:true,key:'p:'+p.id,created:p.created||0}));
  const others=SAMPLE_VIDEOS.map(v=>({...v,key:'v:'+v.src,avatar:(NOVA_PEOPLE.find(p=>p.username===v.user)||{}).avatar||makeAvatar(v.user)}));
  return [...up,...mine].sort((a,b)=>(b.created||0)-(a.created||0));
}
function ensureReels(){
  const sig=(appData.posts||[]).filter(p=>p.type==='video').map(p=>p.id).join(',')+'|'+watchLibrary.map(v=>v.id).join(',');
  const c=document.getElementById('reels-container');
  if(c&&(!c.children.length||sig!==reelSignature)){reelSignature=sig;renderReels()}
}
function reelAct(icon,fn,count,color){return '<div class="reel-act"><div class="reel-action-btn" onclick="'+fn+'(this)"><i class="'+icon+'"'+(color?' style="color:var(--secondary)"':'')+'></i></div>'+(count===null?'':'<span class="reel-count">'+count+'</span>')+'</div>'}
function renderReels(){
  const c=document.getElementById('reels-container');if(!c)return;c.innerHTML='';
  const reels=reelList();
  if(!reels.length){c.innerHTML='<div class="empty-state">No videos yet. Upload a video to Watch or publish a video post to see it here.</div>';return}
  reels.forEach(r=>{
    const e=eng(r.key);
    const card=document.createElement('div');card.className='reel-card';card.dataset.key=r.key;
    const v=document.createElement('video');v.className='reel-video';v.loop=true;v.muted=true;v.playsInline=true;v.preload='metadata';v.src=r.src;
    v.addEventListener('click',()=>toggleReelPlay(card));
    v.addEventListener('play',()=>card.classList.remove('paused'));
    v.addEventListener('pause',()=>{if(card.dataset.userPaused)card.classList.add('paused')});
    const ind=document.createElement('div');ind.className='reel-play-indicator';ind.innerHTML='<i class="fa-solid fa-play"></i>';
    const prog=document.createElement('div');prog.className='reel-progress';const bar=document.createElement('span');prog.appendChild(bar);
    v.addEventListener('timeupdate',()=>{bar.style.width=(v.duration?v.currentTime/v.duration*100:0)+'%'});
    prog.addEventListener('click',ev=>{const rc=prog.getBoundingClientRect();if(v.duration)v.currentTime=v.duration*(ev.clientX-rc.left)/rc.width});
    const side=document.createElement('div');side.className='reel-side-actions';
    side.innerHTML=reelAct((e.liked?'fa-solid':'fa-regular')+' fa-heart','toggleReelLike',fmtNum(engLikes(r.key)),e.liked)+reelAct('fa-regular fa-comment','commentOnReel',fmtNum(e.comments.length))+reelAct('fa-regular fa-paper-plane','shareReel',null)+reelAct('fa-solid fa-volume-xmark','toggleReelAudio',null);
    const ov=document.createElement('div');ov.className='reel-overlay';
    const head=document.createElement('div');head.style.cssText='display:flex;align-items:center;gap:10px;margin-bottom:8px';
    const av=document.createElement('img');av.className='avatar';av.src=r.avatar;av.style.cssText='width:32px;height:32px';av.alt='';
    const nm=document.createElement('strong');nm.textContent='@'+r.user;head.append(av,nm);
    if(!r.mine){const fb=document.createElement('button');fb.className='btn btn-secondary follow-toggle';fb.dataset.user=r.user;fb.style.cssText='padding:4px 10px;font-size:.75rem';fb.textContent='Follow';fb.onclick=()=>toggleFollow(r.user,fb);head.appendChild(fb)}
    const cap=document.createElement('p');cap.textContent=r.title;
    ov.append(head,cap);
    const sheet=document.createElement('div');sheet.className='reel-sheet';
    sheet.innerHTML='<div class="reel-sheet-head"><strong class="reel-sheet-title">Comments</strong><button class="small-action" type="button" aria-label="Close comments"><i class="fa-solid fa-xmark"></i></button></div><div class="reel-sheet-list"></div><form class="cmt-form"><input class="form-control" placeholder="Add a comment..." maxlength="500" aria-label="Add a comment"><button class="btn" type="submit">Post</button></form>';
    sheet.querySelector('.small-action').onclick=()=>sheet.classList.remove('open');
    sheet.querySelector('form').onsubmit=ev=>{ev.preventDefault();const inp=sheet.querySelector('input');const t=inp.value.trim();if(!t)return;addCommentTo(r.key,t);inp.value='';refreshReelSheet(card)};
    card.append(v,ind,prog,side,ov,sheet);c.appendChild(card);
  });
  syncFollowButtons();setupReelObserver();
}
function refreshReelSheet(card){
  const key=card.dataset.key,e=eng(key);
  card.querySelector('.reel-sheet-title').textContent='Comments ('+e.comments.length+')';
  renderCommentsFor(key,card.querySelector('.reel-sheet-list'),()=>refreshReelSheet(card));
  const cc=card.querySelectorAll('.reel-count')[1];if(cc)cc.textContent=fmtNum(e.comments.length);
}
function toggleReelLike(btn){
  const card=btn.closest('.reel-card');const key=card.dataset.key;const e=eng(key);e.liked=!e.liked;
  const icon=btn.querySelector('i');icon.className=(e.liked?'fa-solid':'fa-regular')+' fa-heart';icon.style.color=e.liked?'var(--secondary)':'';
  const cnt=btn.parentElement.querySelector('.reel-count');if(cnt)cnt.textContent=fmtNum(engLikes(key));
  if(e.liked)addNotification('heart','You liked a Reel.');else saveSoon();
}
function commentOnReel(btn){
  const card=btn.closest('.reel-card');const sheet=card.querySelector('.reel-sheet');
  const open=!sheet.classList.contains('open');sheet.classList.toggle('open',open);
  if(open){refreshReelSheet(card);setTimeout(()=>sheet.querySelector('input').focus({preventScroll:true}),250)}
}


  


/* ===== v5: Supabase auth, per-user data, feed video player ===== */
const ENV=window.__ENV||{};
const SB_LIB=!!window.supabase;
const SB_READY=!!(ENV.SUPABASE_URL&&ENV.SUPABASE_ANON_KEY&&SB_LIB);
let recoveryMode=/type=recovery/.test(location.hash);
const AUTH_URL_ERROR=(()=>{try{const q=new URLSearchParams(location.search),h=new URLSearchParams(location.hash.replace(/^#/,''));return q.get('error_description')||h.get('error_description')||q.get('error')||h.get('error')||''}catch(e){return ''}})();
const AUTH_URL_PENDING=/access_token=|refresh_token=|[?&]code=/.test(location.href);
const sb=SB_READY?window.supabase.createClient(ENV.SUPABASE_URL,ENV.SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null;
let currentUser=null,booted=false,authMode='login';
const DEFAULT_APP_JSON=JSON.stringify(appData);
function MEDIA_DB(){return 'novasocial-media-'+(currentUser?currentUser.id:'guest')}
function usernameOf(u){const m=(u&&u.user_metadata)||{};return String(m.username||((u&&u.email)||'user').split('@')[0]).replace(/^@/,'')}
function redirectUrl(){return location.origin+'/'}

/* ---------- auth screen ---------- */
function $(id){return document.getElementById(id)}
function setAuthMsg(text,kind){const m=$('auth-msg');m.textContent=text||'';m.className='auth-msg'+(kind?' '+kind:'')}
function showAuth(mode){
  const w=$('welcome-screen');if(w)w.style.display='none';
  $('auth-screen').style.display='flex';authTab(mode||'login');
}
function hideAuth(){$('auth-screen').style.display='none'}
function setReq(id,on){const el=$(id);if(el)el.required=!!on}
function authTab(mode){
  authMode=mode;setAuthMsg('');
  const T={login:['Welcome back','Log in'],signup:['Create your account','Sign up'],forgot:['Reset your password','Send reset link'],recovery:['Choose a new password','Update password']};
  $('auth-title').textContent=T[mode][0];$('auth-submit').textContent=T[mode][1];
  $('tab-login').classList.toggle('active',mode==='login');$('tab-signup').classList.toggle('active',mode==='signup');
  $('auth-tabs').style.display=(mode==='login'||mode==='signup')?'flex':'none';
  $('auth-username-group').style.display=mode==='signup'?'block':'none';
  $('auth-email-group').style.display=mode==='recovery'?'none':'block';
  $('auth-pass-group').style.display=(mode==='forgot')?'none':'block';
  $('auth-pass2-group').style.display=(mode==='signup'||mode==='recovery')?'block':'none';
  $('auth-pass-label').textContent=mode==='recovery'?'New password':'Password';
  setReq('auth-username',mode==='signup');setReq('auth-email',mode!=='recovery');setReq('auth-password',mode!=='forgot');setReq('auth-password2',mode==='signup'||mode==='recovery');
  $('auth-password').autocomplete=mode==='login'?'current-password':'new-password';
  const links=$('auth-links');
  if(mode==='login')links.innerHTML='<a href="#" onclick="authTab(\'forgot\');return false">Forgot password?</a><a href="#" onclick="sendMagicLink();return false">Email me a login link</a>';
  else if(mode==='signup')links.innerHTML='<a href="#" onclick="authTab(\'login\');return false">Already have an account? Log in</a>';
  else if(mode==='forgot')links.innerHTML='<a href="#" onclick="authTab(\'login\');return false">← Back to log in</a>';
  else links.innerHTML='';
  const social=(mode==='login'||mode==='signup');
  $('auth-social').style.display=social?'block':'none';
  const warn=$('auth-env-warning');
  if(!SB_READY){
    warn.style.display='block';
    warn.textContent=ENV.SUPABASE_URL&&!SB_LIB?'Could not load the Supabase library. Check your internet connection and reload.':'Supabase is not configured. Add your Supabase project URL and anon/publishable key to the deployment environment before signing in.';
    const demo=$('auth-demo');if(demo)demo.style.display='none';
  }else{warn.style.display='none';const demo=$('auth-demo');if(demo)demo.style.display='none'}
}
function togglePass(btn){const i=$('auth-password');const show=i.type==='password';i.type=show?'text':'password';btn.textContent=show?'Hide':'Show'}
function friendlyError(err){
  const m=(err&&err.message)||'Something went wrong. Please try again.';
  if(/invalid login credentials/i.test(m))return 'Wrong email or password.';
  if(/email not confirmed/i.test(m))return 'Please confirm your email first — check your inbox.';
  if(/already registered|already been registered/i.test(m))return 'This email is already registered. Try logging in.';
  if(/rate limit|too many/i.test(m))return 'Too many attempts. Please wait a minute and try again.';
  if(/password should be at least/i.test(m))return 'Password must be at least 6 characters.';
  if(/same password/i.test(m))return 'Choose a different password from your old one.';
  if(/provider is not enabled|unsupported provider/i.test(m))return 'That sign-in method is not enabled in your Supabase project yet.';
  return m;
}
async function authSubmit(e){
  e.preventDefault();if(!sb){setAuthMsg('Supabase is not configured.','error');return}
  const btn=$('auth-submit');const label=btn.textContent;
  const email=$('auth-email').value.trim(),pw=$('auth-password').value,pw2=$('auth-password2').value;
  setAuthMsg('');btn.disabled=true;btn.textContent='Please wait…';
  try{
    if(authMode==='login'){
      const {error}=await sb.auth.signInWithPassword({email,password:pw});
      if(error)throw error;
    }else if(authMode==='signup'){
      const username=$('auth-username').value.trim().replace(/^@/,'');
      if(!/^[A-Za-z0-9_.]{3,30}$/.test(username))throw new Error('Username must be 3–30 characters: letters, numbers, _ or .');
      if(pw.length<6)throw new Error('Password must be at least 6 characters.');
      if(pw!==pw2)throw new Error('Passwords do not match.');
      const {data,error}=await sb.auth.signUp({email,password:pw,options:{data:{username,name:username},emailRedirectTo:redirectUrl()}});
      if(error)throw error;
      if(data.user&&Array.isArray(data.user.identities)&&data.user.identities.length===0)throw new Error('This email is already registered. Try logging in.');
      if(!data.session){authTab('login');setAuthMsg('Account created! Check your email to confirm it, then log in.','ok')}
    }else if(authMode==='forgot'){
      const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:redirectUrl()});
      if(error)throw error;
      setAuthMsg('If an account exists for that email, a reset link is on its way.','ok');
    }else if(authMode==='recovery'){
      if(pw.length<6)throw new Error('Password must be at least 6 characters.');
      if(pw!==pw2)throw new Error('Passwords do not match.');
      const {data,error}=await sb.auth.updateUser({password:pw});
      if(error)throw error;
      recoveryMode=false;history.replaceState(null,'',location.pathname);
      toast('Password updated');booted=true;bootApp(data.user);
    }
  }catch(err){setAuthMsg(friendlyError(err),'error')}
  finally{btn.disabled=false;if(btn.textContent==='Please wait…')btn.textContent=label}
}
async function sendMagicLink(){
  if(!sb){setAuthMsg('Supabase is not configured.','error');return}
  const email=$('auth-email').value.trim();
  if(!email){setAuthMsg('Type your email above first, then tap "Email me a login link".','error');return}
  setAuthMsg('Sending…');
  const {error}=await sb.auth.signInWithOtp({email,options:{emailRedirectTo:redirectUrl()}});
  if(error)setAuthMsg(friendlyError(error),'error');else setAuthMsg('Check your email for a one-tap login link.','ok');
}
async function oauth(provider){
  if(!sb){setAuthMsg('Supabase is not configured.','error');return}
  const {error}=await sb.auth.signInWithOAuth({provider,options:{redirectTo:redirectUrl()}});
  if(error)setAuthMsg(friendlyError(error),'error');
}
function enterDemo(){showAuth('login');setAuthMsg('Demo access is disabled. Please sign in or create an account.','error')}
async function logout(){
  confirmBox('Log out?','You will need to log in again to use Socio.','Log out',async()=>{
    try{if(sb)await sb.auth.signOut()}catch(e){}
    location.href=location.pathname;
  });
}
async function changePasswordEmail(){
  if(!sb||!currentUser?.email){toast('Log in first');return}
  const {error}=await sb.auth.resetPasswordForEmail(currentUser.email,{redirectTo:redirectUrl()});
  toast(error?friendlyError(error):'Password reset link sent to '+currentUser.email);
}

/* ---------- boot after login ---------- */
function bootApp(user){
  currentUser=user||null;
  NOVA_KEY='novasocial.v2'+(user?'.'+user.id:'');
  appData=JSON.parse(DEFAULT_APP_JSON);
  watchLibrary=[];watchCurrent=null;reelSignature='';
  const rc=$('reels-container');if(rc)rc.innerHTML='';
  loadData();
  if(user){
    const m=user.user_metadata||{},un=usernameOf(user);
    appData.profile.username='@'+un;
    appData.profile.name=m.name||un;
    if(m.bio!==undefined)appData.profile.bio=m.bio;
    if(m.category)appData.profile.category=m.category;
    if(m.location!==undefined)appData.profile.location=m.location;
    saveData();renderProfile();
  }
  initStaticPosts();loadWatchLibrary();hydrateMedia();renderAccount();loadFeatured(0,false);
  hideAuth();
  const name='@'+usernameOf(user);
  const wu=$('welcome-user');if(wu)wu.textContent=name;
  const fg=$('feed-greeting');if(fg)fg.innerHTML=user?'Welcome to <strong>Socio</strong>, <strong>'+safeText(name)+'</strong> 👋':'Welcome to <strong>Socio</strong> 👋';
  startWelcomeLaunch();
}
function renderAccount(){
  const el=$('account-info');if(!el)return;
  el.textContent=currentUser?('Signed in as '+(currentUser.email||'')+' ('+'@'+usernameOf(currentUser)+')'):'Not signed in';
  const lo=$('sidebar-logout');if(lo)lo.innerHTML='<i class="fa-solid fa-right-from-bracket"></i> '+(currentUser?'Log out':'Sign in');
}
const _origSaveProfile=saveProfile;
saveProfile=function(e){
  _origSaveProfile(e);
  if(sb&&currentUser){const p=appData.profile;sb.auth.updateUser({data:{username:(p.username||'').replace(/^@/,''),name:p.name,bio:p.bio,category:p.category,location:p.location}}).catch(()=>{})}
};

/* ---------- home feed video player ---------- */
function fmtTime(s){if(!isFinite(s))return '0:00';return Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')}
const FP_SPEEDS=[1,1.5,2,0.5];
let feedObserver=null;
function attachPlayer(video,host,opts={}){
  video.removeAttribute('controls');video.playsInline=true;video.dataset.fp='1';
  if(opts.autoplay)video.muted=true;
  const ui=document.createElement('div');ui.className='fp-ui';
  ui.innerHTML='<button type="button" class="fp-big" aria-label="Play"><i class="fa-solid fa-play"></i></button><div class="fp-bar"><button type="button" class="fp-play" aria-label="Play or pause"><i class="fa-solid fa-play"></i></button><span class="fp-time">0:00 / 0:00</span><input class="fp-seek" type="range" min="0" max="1000" value="0" aria-label="Seek"><button type="button" class="fp-mute" aria-label="Mute"><i class="fa-solid fa-volume-xmark"></i></button><button type="button" class="fp-speed" aria-label="Speed">1x</button><button type="button" class="fp-full" aria-label="Fullscreen"><i class="fa-solid fa-expand"></i></button></div>';
  host.appendChild(ui);
  const big=ui.querySelector('.fp-big'),play=ui.querySelector('.fp-play'),time=ui.querySelector('.fp-time'),seek=ui.querySelector('.fp-seek'),mute=ui.querySelector('.fp-mute'),speed=ui.querySelector('.fp-speed'),full=ui.querySelector('.fp-full');
  let dragging=false,si=0;
  const toggle=()=>{if(video.paused){delete video.dataset.userPaused;video.play().catch(()=>{})}else{video.dataset.userPaused='1';video.pause()}};
  const sync=()=>{const p=video.paused;big.style.opacity=p?'1':'0';big.firstElementChild.className='fa-solid '+(p?'fa-play':'fa-pause');play.firstElementChild.className='fa-solid '+(p?'fa-play':'fa-pause');mute.firstElementChild.className='fa-solid '+(video.muted?'fa-volume-xmark':'fa-volume-high')};
  video.addEventListener('click',toggle);big.addEventListener('click',e=>{e.stopPropagation();toggle()});play.addEventListener('click',e=>{e.stopPropagation();toggle()});
  video.addEventListener('play',sync);video.addEventListener('pause',sync);video.addEventListener('volumechange',sync);
  video.addEventListener('timeupdate',()=>{if(!dragging&&video.duration)seek.value=Math.round(video.currentTime/video.duration*1000);time.textContent=fmtTime(video.currentTime)+' / '+fmtTime(video.duration)});
  video.addEventListener('loadedmetadata',()=>{time.textContent='0:00 / '+fmtTime(video.duration)});
  seek.addEventListener('input',()=>{dragging=true;if(video.duration)video.currentTime=video.duration*seek.value/1000});
  seek.addEventListener('change',()=>{dragging=false});
  mute.addEventListener('click',e=>{e.stopPropagation();video.muted=!video.muted});
  speed.addEventListener('click',e=>{e.stopPropagation();si=(si+1)%FP_SPEEDS.length;video.playbackRate=FP_SPEEDS[si];speed.textContent=FP_SPEEDS[si]+'x'});
  full.addEventListener('click',e=>{e.stopPropagation();if(document.fullscreenElement)document.exitFullscreen();else if(host.requestFullscreen)host.requestFullscreen();else if(video.webkitEnterFullscreen)video.webkitEnterFullscreen()});
  ui.querySelector('.fp-bar').addEventListener('click',e=>e.stopPropagation());ui.querySelector('.fp-bar').addEventListener('dblclick',e=>e.stopPropagation());
  if(opts.autoplay){
    if(!feedObserver)feedObserver=new IntersectionObserver(entries=>entries.forEach(en=>{
      const v=en.target;
      if(en.isIntersecting&&en.intersectionRatio>=.6){if(!v.dataset.userPaused&&document.getElementById('view-feed').classList.contains('active'))v.play().catch(()=>{})}
      else v.pause();
    }),{threshold:[0,.6,1]});
    feedObserver.observe(video);
  }
  sync();
}
function upgradeFeedVideos(){
  document.querySelectorAll('#feed-posts .user-post video.post-media:not([data-fp])').forEach(v=>{
    const host=v.closest('.post-media-container');if(host)attachPlayer(v,host,{autoplay:true});
  });
}
function pauseFeedVideos(){document.querySelectorAll('#feed-posts video,#featured-player video').forEach(v=>v.pause())}
const _origRenderUserPosts=renderUserPosts;
renderUserPosts=function(){_origRenderUserPosts.apply(this,arguments);upgradeFeedVideos()};

/* featured video player at the top of the home feed */
let featuredIdx=0;
function featuredList(){
  const mine=(appData.posts||[]).filter(p=>p.type==='video').map(p=>({title:p.caption||'My video',sub:'Your post',src:p.media,key:'p:'+p.id}));
  const up=(watchLibrary||[]).filter(v=>(v.type||'').startsWith('video/')).map(v=>({title:v.title,sub:'Your upload',src:v.src,key:v.key}));
  return [...up,...mine];
}
function loadFeatured(i,play){
  const list=featuredList();
  const v=document.querySelector('#featured-player video');
  if(!list.length){if(v){v.pause();v.removeAttribute('src');v.load()}const label=document.getElementById('fp-title');if(label)label.textContent='Your video posts will appear here. Upload a video to get started.';return}
  featuredIdx=(i+list.length)%list.length;const it=list[featuredIdx];
  if(!v)return;
  v.src=it.src;v.load();
  document.getElementById('fp-title').textContent=it.title+' · '+it.sub+'  ('+(featuredIdx+1)+'/'+list.length+')';
  if(play)v.play().catch(()=>{});
}
function buildFeaturedPlayer(){
  const feed=document.getElementById('feed-posts');if(!feed||document.getElementById('featured-player'))return;
  const card=document.createElement('div');card.className='card featured-player';card.id='featured-player';
  card.innerHTML='<div class="section-heading"><h3><i class="fa-solid fa-circle-play" style="color:var(--primary)"></i> Video player</h3><div style="display:flex;gap:4px"><button class="small-action" id="fp-prev" title="Previous video" aria-label="Previous video"><i class="fa-solid fa-backward-step"></i></button><button class="small-action" id="fp-next" title="Next video" aria-label="Next video"><i class="fa-solid fa-forward-step"></i></button><button class="small-action" id="fp-open" title="Open in Watch" aria-label="Open in Watch"><i class="fa-solid fa-up-right-from-square"></i></button></div></div><div class="post-media-container"><video class="post-media" preload="metadata"></video></div><p id="fp-title" class="muted-line" style="margin-top:8px"></p>';
  feed.parentNode.insertBefore(card,feed);
  const v=card.querySelector('video'),host=card.querySelector('.post-media-container');
  attachPlayer(v,host,{autoplay:false});
  v.addEventListener('ended',()=>loadFeatured(featuredIdx+1,true));
  card.querySelector('#fp-prev').onclick=()=>loadFeatured(featuredIdx-1,true);
  card.querySelector('#fp-next').onclick=()=>loadFeatured(featuredIdx+1,true);
  card.querySelector('#fp-open').onclick=()=>{const it=featuredList()[featuredIdx];v.pause();switchView('watch');playInWatch(it.src,it.title,it.sub,it.key)};
  loadFeatured(0,false);
}
const _origSwitchView2=switchView;
switchView=function(viewId){_origSwitchView2(viewId);if(viewId!=='feed')pauseFeedVideos()};

/* ---------- start ---------- */
try{const t=localStorage.getItem('nova-theme');if(t)setTheme(t)}catch(e){}
buildFeaturedPlayer();
function cleanAuthUrl(){try{if(/access_token=|refresh_token=|[?&]code=|error=/.test(location.href)){const p=(location.pathname==='/'||!location.pathname)?'/':location.pathname;history.replaceState(null,'',p)}}catch(e){}}
function safeBoot(user){
  booted=true;
  try{bootApp(user)}
  catch(err){
    console.error('Socio boot error:',err);
    try{hideAuth()}catch(e){}
    try{toast('Signed in, but something failed while loading your data.')}catch(e){}
  }
  cleanAuthUrl();
}
if(!SB_READY){showAuth('login')}
else{
  sb.auth.onAuthStateChange((event,session)=>{
    if(event==='PASSWORD_RECOVERY'){recoveryMode=true;showAuth('recovery');return}
    if(event==='SIGNED_OUT'){booted=false;currentUser=null;showAuth('login');return}
    if(session&&session.user){
      if(recoveryMode){showAuth('recovery');return}
      if(!booted||!currentUser||currentUser.id!==session.user.id){safeBoot(session.user)}else currentUser=session.user;
    }else if(event==='INITIAL_SESSION'){
      if(AUTH_URL_ERROR){showAuth('login');setAuthMsg(decodeURIComponent(AUTH_URL_ERROR.replace(/\+/g,' ')),'error');cleanAuthUrl();return}
      if(AUTH_URL_PENDING&&!booted){
        // Returned from Google/GitHub: give Supabase a moment to finish creating the session before showing login.
        setTimeout(async()=>{
          try{const {data}=await sb.auth.getSession();if(data&&data.session&&!booted){safeBoot(data.session.user);return}}catch(e){}
          if(!booted){showAuth('login');setAuthMsg('Sign-in did not complete. Check that this site address is listed under Supabase → Authentication → URL Configuration → Redirect URLs.','error')}
        },1500);
        return;
      }
      showAuth('login');
    }
  });
  setTimeout(()=>{if(!booted&&!recoveryMode&&$('auth-screen').style.display==='none')showAuth('login')},6000);
}

  

/* ===== Clean URL routing: /reels, /post and /post/:id ===== */
window.NovaRouter = {
  paths:{feed:'/',reels:'/reels',watch:'/watch',messages:'/messages',explore:'/explore',saved:'/saved',notifications:'/notifications',profile:'/profile',friends:'/friends',settings:'/settings'},
  write(view){
    const path=this.paths[view]||'/';
    if(location.pathname!==path)history.pushState({view},'',path);
  },
  read(){
    const path=decodeURI(location.pathname).replace(/\/+$/,'')||'/';
    if(path==='/post'||path.startsWith('/post/')){
      switchView('feed',false);
      const id=path.split('/')[2];
      if(id){
        let attempts=0;
        const seek=()=>{
          const card=document.querySelector('[data-post-id="'+CSS.escape(id)+'"]');
          if(card){card.scrollIntoView({behavior:'smooth',block:'center'});card.classList.add('route-highlight');setTimeout(()=>card.classList.remove('route-highlight'),1800);}
          else if(++attempts<20)setTimeout(seek,250);
        };
        requestAnimationFrame(seek);
      }
      return;
    }
    const view=Object.keys(this.paths).find(k=>this.paths[k]===path)||'feed';
    switchView(view,false);
  }
};
window.addEventListener('popstate',()=>window.NovaRouter.read());
document.addEventListener('click',e=>{
  const card=e.target.closest('.post-card[data-post-id]');
  if(!card || e.target.closest('button,a,input,textarea,video,.post-actions,.comment-form')) return;
  // Double click/tap interactions remain available; permalink is also available via the post's share action.
});
document.addEventListener('DOMContentLoaded',()=>{
  const style=document.createElement('style');
  style.textContent='.route-highlight{outline:2px solid var(--primary);outline-offset:5px;transition:outline .2s}';
  document.head.appendChild(style);
  window.NovaRouter.read();
});


/* ===== Demo removal + story replies + post-to-DM context ===== */
function focusComment(icon){
  const card=icon&&icon.closest('.post-card');if(!card)return;
  const post=findPostForElement(icon);
  if(!post){toast('This post is not available.');return}
  const author=String(post.authorUsername||appData.profile.username||'').replace(/^@/,'');
  if(!author){toast('The post author is unavailable.');return}
  const key=author;
  const msg={id:'post-'+Date.now()+'-'+Math.random().toString(36).slice(2),type:'post_context',
    text:'Shared a post',caption:post.caption||'',mediaType:post.type||'image',
    postId:post.id,authorUsername:'@'+author,created:Date.now(),from:'me'};
  appData.activeConversation=key;
  getConversation(key).push(msg);
  saveData();
  switchView('messages');
  openConversation(key);
  renderChatList(document.getElementById('chat-search')?.value||'');
  toast('Post attached to a private chat with @'+author);
}
function replyToStory(e){
  e.preventDefault();
  const input=document.getElementById('story-reply-input');const value=(input?.value||'').trim();
  if(!value||!currentStoryId)return;
  const story=(appData.stories||[]).find(s=>String(s.id)===String(currentStoryId));
  if(!story){toast('Story not found.');return}
  story.comments=story.comments||[];
  story.comments.push({id:Date.now()+Math.random(),user:appData.profile.username||'@you',text:value,created:Date.now()});
  if(saveData()){input.value='';renderStoryReplies(story);addNotification('comment','You replied to your story.')}
}
function renderStoryReplies(story){
  const list=document.getElementById('story-reply-list');if(!list)return;
  list.innerHTML='';
  (story?.comments||[]).slice(-12).forEach(c=>{
    const row=document.createElement('div');row.className='story-reply-item';
    const who=document.createElement('strong');who.textContent=c.user||'@user';
    const msg=document.createElement('span');msg.textContent=' '+(c.text||'');
    row.append(who,msg);list.appendChild(row);
  });
  if(!story?.comments?.length){const empty=document.createElement('div');empty.className='story-reply-empty';empty.textContent='No replies yet.';list.appendChild(empty)}
}
const _viewStoryNoDemo=viewStory;
viewStory=function(name,media,caption='',type='image',storyId=null){
  _viewStoryNoDemo(name,media,caption,type,storyId);
  const panel=document.getElementById('story-reply-panel');
  const story=(appData.stories||[]).find(s=>String(s.id)===String(storyId));
  if(panel){panel.style.display=story?'block':'none';renderStoryReplies(story)}
  const inp=document.getElementById('story-reply-input');if(inp)inp.value='';
};
/* Keep old saved local data usable while removing the bundled demo accounts. */
function removeSeededDemoContent(){
  const names=new Set(['sarah.j','future_coder','cybercreator','creatorhub','nova_artist']);
  NOVA_PEOPLE.length=0;SAMPLE_VIDEOS.length=0;
  appData.following=(appData.following||[]).filter(u=>!names.has(String(u).replace(/^@/,'')));
  appData.friends=(appData.friends||[]).filter(f=>!names.has(String(f.username||'').replace(/^@/,'')));
  Object.keys(appData.conversations||{}).forEach(k=>{
    if(names.has(String(k).replace(/^@/,'')))delete appData.conversations[k];
    else appData.conversations[k]=(appData.conversations[k]||[]).filter(m=>String(m.id)!=='sample-welcome');
  });
  if(names.has(String(appData.activeConversation||'').replace(/^@/,'')))appData.activeConversation='';
}
const _bootAppNoSeed=bootApp;
bootApp=function(user){
  _bootAppNoSeed(user);
  removeSeededDemoContent();
  renderStories();renderPeople();renderFriends();renderChatList();
  const welcome=document.getElementById('feed-greeting');
  if(welcome&&user)welcome.innerHTML='Welcome to <strong>Socio</strong>, <strong>@'+safeText(usernameOf(user))+'</strong> 👋';
};


/* ===== Shared user directory (Supabase "profiles" table) ===== */
let directoryLoadedAt=0,directoryError='';
const DIR_SETUP_MSG='The user directory is not set up yet. In Supabase open SQL Editor and run the file supabase-profiles.sql from your project, then reload.';
async function syncMyProfileRow(user){
  if(!sb||!(user||currentUser))return;user=user||currentUser;
  try{
    const m=user.user_metadata||{},pr=(appData&&appData.profile)||{};
    let un=String(pr.username||'').replace(/^@/,'')||usernameOf(user);
    const base={id:user.id,name:pr.name||m.name||m.full_name||un,bio:pr.bio||'',updated_at:new Date().toISOString()};
    const av=m.avatar_url||m.picture;if(av&&/^https?:/.test(av))base.avatar_url=av;
    let {error}=await sb.from('profiles').upsert({...base,username:un},{onConflict:'id'});
    if(error&&error.code==='23505'){un=un+Math.floor(100+Math.random()*900);({error}=await sb.from('profiles').upsert({...base,username:un},{onConflict:'id'}))}
    if(error)throw error;
  }catch(e){console.warn('Profile sync failed:',e);if(/relation|does not exist|schema cache|profiles/i.test((e&&e.message)||''))directoryError=DIR_SETUP_MSG}
}
async function loadDirectory(force){
  if(!sb||!currentUser)return;
  if(!force&&Date.now()-directoryLoadedAt<15000)return;
  directoryLoadedAt=Date.now();
  try{
    const {data,error}=await sb.from('profiles').select('id,username,name,bio,avatar_url').order('created_at',{ascending:false}).limit(500);
    if(error)throw error;
    directoryError='';
    NOVA_PEOPLE.length=0;
    (data||[]).filter(p=>p.id!==currentUser.id&&p.username&&/^[A-Za-z0-9_.+\-]+$/.test(p.username)).forEach(p=>NOVA_PEOPLE.push({id:p.id,username:p.username,name:p.name||p.username,bio:p.bio||'',avatar:p.avatar_url||makeAvatar(p.name||p.username)}));
  }catch(e){
    console.warn('Directory load failed:',e);
    directoryError=/relation|does not exist|schema cache|profiles/i.test((e&&e.message)||'')?DIR_SETUP_MSG:'Could not load users: '+((e&&e.message)||'unknown error');
  }
  renderDirectoryViews();
}
function renderDirectoryViews(){
  const ps=document.getElementById('people-search');
  renderPeople(ps?ps.value:'','people-results');
  const es=document.getElementById('explore-people-search');
  renderPeople(es?es.value:'','explore-people');
  const gs=document.getElementById('global-search');
  if(gs&&gs.value)renderGlobalPeople(gs.value);
  renderMemberPicker('group-members','group-member-picker');
  renderMemberPicker('group-add-members','group-add-picker');
  try{renderFriends()}catch(e){}
}
function renderMemberPicker(inputId,pickerId){
  const box=document.getElementById(pickerId),inp=document.getElementById(inputId);if(!box||!inp)return;
  const chosen=new Set(inp.value.split(',').map(x=>x.trim().replace(/^@/,'')).filter(Boolean));
  box.innerHTML='';
  if(!NOVA_PEOPLE.length){box.innerHTML='<small class="muted-line">'+(directoryError||'No other users yet.')+'</small>';return}
  NOVA_PEOPLE.forEach(p=>{
    const b=document.createElement('button');b.type='button';b.className='member-chip'+(chosen.has(p.username)?' selected':'');
    b.innerHTML='<img class="avatar" src="'+safeText(p.avatar)+'" alt=""><span>@'+safeText(p.username)+'</span>';
    b.onclick=()=>{
      const cur=new Set(inp.value.split(',').map(x=>x.trim().replace(/^@/,'')).filter(Boolean));
      if(cur.has(p.username))cur.delete(p.username);else cur.add(p.username);
      inp.value=[...cur].map(u=>'@'+u).join(', ');renderMemberPicker(inputId,pickerId);
    };
    box.appendChild(b);
  });
}
function renderGlobalPeople(query){
  const q=String(query||'').trim();
  let card=document.getElementById('global-people-card');
  if(!card){
    const anchor=document.getElementById('featured-player')||document.getElementById('feed-posts');if(!anchor)return;
    card=document.createElement('div');card.id='global-people-card';card.className='card';card.style.display='none';
    card.innerHTML='<div class="section-heading"><h3><i class="fa-solid fa-user-group" style="color:var(--primary)"></i> People</h3></div><div id="global-people-results"></div>';
    anchor.parentNode.insertBefore(card,anchor);
  }
  if(!q){card.style.display='none';return}
  card.style.display='block';
  renderPeople(q,'global-people-results');
}
const _searchContentDir=searchContent;
searchContent=function(q){_searchContentDir(q);renderGlobalPeople(q);if(q&&!NOVA_PEOPLE.length)loadDirectory()};
const _openModalDir=openModal;
openModal=function(id){
  _openModalDir(id);
  if(id==='group-modal'){loadDirectory();renderMemberPicker('group-members','group-member-picker')}
  if(id==='group-member-modal'){loadDirectory();setTimeout(()=>renderMemberPicker('group-add-members','group-add-picker'),0)}
};
const _switchViewDir=switchView;
switchView=function(viewId,u){_switchViewDir(viewId,u);if(viewId==='friends'||viewId==='explore'||viewId==='feed')loadDirectory()};
const _bootAppDir=bootApp;
bootApp=function(user){_bootAppDir(user);syncMyProfileRow(user).then(()=>loadDirectory(true))};
const _saveProfileDir=saveProfile;
saveProfile=function(e){_saveProfileDir(e);setTimeout(()=>syncMyProfileRow(currentUser).then(()=>loadDirectory(true)),700)};


/* =====================================================================
   v5.2 — media lives in IndexedDB (fixes "Try a smaller photo/video"),
   Reels are video-only, and Reels always open from the first reel.
   ===================================================================== */
const MEDIA_LIMITS={image:25*1024*1024,video:300*1024*1024};
const mediaURLs={};
let postMode='post',pendingPostFile=null,pendingPostObjURL='';

function newMediaId(){return 'm-'+Date.now()+'-'+Math.random().toString(36).slice(2,8)}
async function mediaPut(id,blob){const db=await idbOpen();return new Promise((res,rej)=>{const tx=db.transaction('media','readwrite');tx.objectStore('media').put({id,blob,type:blob.type,created:Date.now()});tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error)})}
async function mediaGet(id){const db=await idbOpen();return new Promise((res,rej)=>{const r=db.transaction('media').objectStore('media').get(id);r.onsuccess=()=>res(r.result||null);r.onerror=()=>rej(r.error)})}
async function mediaDel(id){const db=await idbOpen();return new Promise((res,rej)=>{const tx=db.transaction('media','readwrite');tx.objectStore('media').delete(id);tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error)})}
async function mediaURL(id){if(mediaURLs[id])return mediaURLs[id];const rec=await mediaGet(id);if(!rec||!rec.blob)return '';return mediaURLs[id]=URL.createObjectURL(rec.blob)}

// Only small references go in localStorage; the heavy file stays in IndexedDB.
function saveData(){
  try{
    const copy={...appData,
      posts:(appData.posts||[]).map(p=>p.mediaId?{...p,media:''}:p),
      stories:(appData.stories||[]).map(st=>st.mediaId?{...st,media:''}:st)};
    localStorage.setItem(NOVA_KEY,JSON.stringify(copy));return true;
  }catch(e){toast('Browser storage is full. Delete some old chat attachments or posts and try again.');return false}
}

async function hydrateMedia(){
  let changed=false;
  for(const list of [appData.posts||[],appData.stories||[]]){
    for(const it of list){if(it.mediaId&&!it.media){try{const u=await mediaURL(it.mediaId);if(u){it.media=u;changed=true}}catch(e){}}}
  }
  if(changed){
    reelSignature='';renderUserPosts();renderStories();renderSavedPosts();
    if(document.getElementById('view-reels')?.classList.contains('active')){ensureReels();resetReelsToTop()}
  }
}

/* ----- Create post: "Post" or "Reel (video only)" ----- */
function clearPostPreview(){
  pendingPostFile=null;pendingPostType='';pendingPostData='';
  if(pendingPostObjURL){URL.revokeObjectURL(pendingPostObjURL);pendingPostObjURL=''}
  const prev=document.getElementById('post-preview');if(prev)prev.innerHTML='';
  const inp=document.getElementById('post-file');if(inp)inp.value='';
}
function setPostMode(mode){
  postMode=mode==='reel'?'reel':'post';
  const inp=document.getElementById('post-file');
  if(inp)inp.accept=postMode==='reel'?'video/*':'image/*,video/*';
  const bp=document.getElementById('mode-post'),br=document.getElementById('mode-reel');
  if(bp)bp.className='btn'+(postMode==='post'?'':' btn-secondary');
  if(br)br.className='btn'+(postMode==='reel'?'':' btn-secondary');
  const lab=document.getElementById('post-file-label');
  if(lab)lab.textContent=postMode==='reel'?'Choose a video for your Reel':'Choose a photo or video';
  const btn=document.getElementById('post-submit-label');
  if(btn)btn.textContent=postMode==='reel'?'Publish Reel':'Publish Post';
  if(postMode==='reel'&&pendingPostType==='image'){clearPostPreview();toast('Reels must be a video, so your photo was removed')}
}
function previewPostFile(input){
  const f=input.files?.[0];if(!f)return;
  const isVideo=f.type.startsWith('video/'),isImage=f.type.startsWith('image/');
  if(!isVideo&&!isImage){toast('Choose a photo or a video');input.value='';return}
  if(postMode==='reel'&&!isVideo){toast('A Reel must be a video. Photos can only be shared as a normal post.');input.value='';return}
  const limit=isVideo?MEDIA_LIMITS.video:MEDIA_LIMITS.image;
  if(f.size>limit){toast('That file is too big. The limit is '+fmtSize(limit)+' for '+(isVideo?'videos':'photos')+'.');input.value='';return}
  clearPostPreview();
  pendingPostFile=f;pendingPostType=isVideo?'video':'image';
  pendingPostObjURL=URL.createObjectURL(f);
  document.getElementById('post-url').value='';
  const prev=document.getElementById('post-preview');
  prev.innerHTML=isVideo?'<video controls playsinline style="width:100%;max-height:220px;border-radius:12px"></video>':'<img alt="Preview" style="width:100%;max-height:220px;object-fit:contain;border-radius:12px">';
  prev.firstElementChild.src=pendingPostObjURL;
}
async function publishPost(e){
  e.preventDefault();
  const url=document.getElementById('post-url').value.trim();
  let type,media='',mediaId='';
  if(pendingPostFile){type=pendingPostType}
  else if(url){type=/\.(mp4|webm|ogg|mov|m4v)(\?|$)/i.test(url)?'video':'image';media=url}
  else{toast('Choose a photo/video or paste a media URL');return}
  if(postMode==='reel'&&type!=='video'){toast('A Reel must be a video. Choose a video file or paste a .mp4 / .webm link.');return}
  const submit=e.target.querySelector('button[type=submit]');if(submit)submit.disabled=true;
  try{
    if(pendingPostFile){
      mediaId=newMediaId();await mediaPut(mediaId,pendingPostFile);
      media=URL.createObjectURL(pendingPostFile);mediaURLs[mediaId]=media;
    }
  }catch(err){
    toast('This browser could not store that file. Free up some space and try again.');
    if(submit)submit.disabled=false;return;
  }
  const post={id:Date.now(),media,mediaId,type,kind:postMode,caption:document.getElementById('post-caption-input').value.trim(),created:Date.now(),authorUsername:appData.profile.username||'@username',likes:0,liked:false,comments:[]};
  appData.posts.unshift(post);
  if(!saveData()){appData.posts.shift();if(mediaId){mediaDel(mediaId).catch(()=>{});delete mediaURLs[mediaId]}if(submit)submit.disabled=false;return}
  const wasReel=postMode==='reel';
  renderUserPosts();loadFeatured(0,false);closeModal('create-post-modal');
  document.getElementById('post-url').value='';document.getElementById('post-caption-input').value='';
  clearPostPreview();setPostMode('post');reelSignature='';
  if(submit)submit.disabled=false;
  toast(wasReel?'Your Reel is live':'Your post is live on this device');
  switchView(wasReel?'reels':'feed');
}

/* ----- Stories also use IndexedDB now ----- */
async function publishStory(e){
  e.preventDefault();
  const file=document.getElementById('story-file').files?.[0];if(!file)return;
  const isVideo=file.type.startsWith('video/');
  if(!isVideo&&!file.type.startsWith('image/')){toast('Choose a photo or a video');return}
  const limit=isVideo?MEDIA_LIMITS.video:MEDIA_LIMITS.image;
  if(file.size>limit){toast('That story is too big. The limit is '+fmtSize(limit)+'.');return}
  const mediaId=newMediaId();
  try{await mediaPut(mediaId,file)}catch(err){toast('This browser could not store that story. Free up some space and try again.');return}
  const media=URL.createObjectURL(file);mediaURLs[mediaId]=media;
  appData.stories.unshift({id:Date.now(),media,mediaId,type:isVideo?'video':'image',caption:document.getElementById('story-caption').value.trim(),created:Date.now(),ownerUsername:appData.profile.username||'@username',comments:[]});
  const DAY=24*60*60*1000;
  appData.stories.filter(st=>Date.now()-st.created>=DAY&&st.mediaId).forEach(st=>{mediaDel(st.mediaId).catch(()=>{});delete mediaURLs[st.mediaId]});
  appData.stories=appData.stories.filter(st=>Date.now()-st.created<DAY);
  if(saveData()){
    renderStories();closeModal('story-compose-modal');
    document.getElementById('story-file').value='';document.getElementById('story-caption').value='';
    viewStory(appData.profile.username,appData.stories[0].media,appData.stories[0].caption,appData.stories[0].type);
  }
}

/* ----- Reels always start at the first reel ----- */
function resetReelsToTop(){
  const c=document.getElementById('reels-container');if(!c)return;
  const prev=c.style.scrollBehavior;c.style.scrollBehavior='auto';c.scrollTop=0;c.style.scrollBehavior=prev;
  c.querySelectorAll('.reel-card').forEach(card=>{delete card.dataset.userPaused;card.classList.remove('paused')});
}
