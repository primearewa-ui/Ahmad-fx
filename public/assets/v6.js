/* =====================================================================
   Socio v6 — profile URLs (/username), cloud posts/stories/follows/messages,
   creator dashboard, payout eligibility, /admin, video IDs, chat AI.
   Loaded after app.js. Needs supabase-complete.sql to be run once.
   ===================================================================== */
const SB_BUCKET='media', MAX_UPLOAD=50*1024*1024;
MEDIA_LIMITS.video=MAX_UPLOAD; MEDIA_LIMITS.image=MAX_UPLOAD;
const profById={}, profByName={};
const PROF_COLS='id,username,name,bio,avatar_url,category,location,is_private,created_at,is_bot,verified';
function cacheProf(p){if(p&&p.id){profById[p.id]=p;if(p.username)profByName[p.username.toLowerCase()]=p}return p}
function avatarOf(p){return (p&&p.avatar_url)||makeAvatar((p&&(p.name||p.username))||'?')}
async function fetchProfiles(ids){
  const need=[...new Set(ids)].filter(i=>i&&!profById[i]);
  if(need.length){const {data}=await sb.from('profiles').select(PROF_COLS).in('id',need);(data||[]).forEach(cacheProf)}
  return ids.map(i=>profById[i]).filter(Boolean);
}
async function profileByUsername(u){
  u=String(u||'').replace(/^@/,'');if(!u)return null;
  const hit=profByName[u.toLowerCase()];if(hit)return hit;
  let {data}=await sb.from('profiles').select(PROF_COLS).eq('username',u).maybeSingle();
  if(!data)({data}=await sb.from('profiles').select(PROF_COLS).eq('username',u.toLowerCase()).maybeSingle());
  return cacheProf(data);
}
const myId=()=>currentUser&&currentUser.id;
const myName=()=>String(appData.profile.username||'').replace(/^@/,'');
function fmtDate(t){return new Date(t).toLocaleDateString([], {year:'numeric',month:'short',day:'numeric'})}
async function uploadMedia(file,folder){
  const ext=(file.name&&file.name.includes('.')?file.name.split('.').pop():(file.type.split('/')[1]||'bin')).toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,5)||'bin';
  const path=myId()+'/'+folder+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,8)+'.'+ext;
  const {error}=await sb.storage.from(SB_BUCKET).upload(path,file,{contentType:file.type||undefined,upsert:false});
  if(error)throw error;
  return {path,url:sb.storage.from(SB_BUCKET).getPublicUrl(path).data.publicUrl};
}
const SETUP_HINT='Run supabase-complete.sql in Supabase → SQL Editor first.';
function dbErr(e){const m=(e&&e.message)||'Something went wrong';return /relation|does not exist|schema cache|bucket/i.test(m)?SETUP_HINT:m}

/* ---------- ROUTER: /username, /video/CODE, /dashboard, /admin ---------- */
const RESERVED=['reels','watch','messages','explore','saved','notifications','profile','friends','settings','post','video','dashboard','admin','assets','api','join','app'];
NovaRouter.paths.dashboard='/dashboard';
const _routerRead=NovaRouter.read.bind(NovaRouter);
NovaRouter.write=function(view,custom){
  let path=custom||this.paths[view]||'/';
  if(view==='profile'&&currentUser&&myName())path='/'+myName();
  if(location.pathname!==path)history.pushState({view},'',path);
};
NovaRouter.read=function(){
  const path=decodeURI(location.pathname).replace(/\/+$/,'')||'/';
  const parts=path.split('/').filter(Boolean);
  const known=Object.values(this.paths).includes(path);
  if(!currentUser&&(parts.length&&!known))return;               // wait for login, boot re-runs the router
  if(parts[0]==='video'&&parts[1]){openVideoByCode(parts[1]);return}
  if(parts.length===1&&!RESERVED.includes(parts[0].toLowerCase())){showUserProfile(parts[0],false);return}
  _routerRead();
};
function openProfile(u){showUserProfile(u,true)}
const _switchViewV6=switchView;
switchView=function(viewId,upd){
  _switchViewV6(viewId,upd);
  if(viewId==='dashboard')loadDashboard();
};

/* ---------- other people's profile page ---------- */
async function showUserProfile(username,push){
  const pane=$('view-userprofile');
  username=String(username||'').replace(/^@/,'');
  if(username.toLowerCase()===myName().toLowerCase()){
    switchView('profile',false);if(push)NovaRouter.write('profile');addMyProfileExtras();return;
  }
  document.querySelectorAll('.view-pane').forEach(el=>el.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(el=>el.classList.remove('active'));
  pane.classList.add('active');
  pane.innerHTML='<div class="card empty-state">Loading @'+safeText(username)+'…</div>';
  if(push)history.pushState({},'','/'+username);
  let p;try{p=await profileByUsername(username)}catch(e){pane.innerHTML='<div class="card empty-state">'+safeText(dbErr(e))+'</div>';return}
  if(!p){pane.innerHTML='<div class="card empty-state"><i class="fa-solid fa-user-slash" style="font-size:2rem;margin-bottom:8px"></i><p>No user called @'+safeText(username)+'.</p><button class="btn" style="margin-top:12px" onclick="switchView(\'feed\')">Back home</button></div>';return}
  sb.rpc('record_profile_view',{p:p.id}).then(()=>{},()=>{});
  const [{data:counts},{data:posts},{data:stories}]=await Promise.all([
    sb.rpc('profile_counts',{p:p.id}),
    sb.from('posts').select('*').eq('user_id',p.id).order('created_at',{ascending:false}).limit(60),
    sb.from('stories').select('*').eq('user_id',p.id).gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false})]);
  const c=counts||{posts:0,reels:0,followers:0,following:0};
  const following=(appData.following||[]).some(u=>u.toLowerCase()===p.username.toLowerCase());
  const friend=following||(appData.followers||[]).some(u=>u.toLowerCase()===p.username.toLowerCase());
  const hidden=p.is_private&&!friend&&!(posts&&posts.length)&&!(stories&&stories.length);
  pane.innerHTML='<div class="card"><div class="profile-cover"></div><div class="profile-main"><img class="avatar" style="width:100px;height:100px" src="'+safeText(avatarOf(p))+'" alt="">'+
   '<div><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px"><h2>@'+safeText(p.username)+'</h2>'+
   '<button class="btn follow-toggle" id="up-follow" data-user="'+safeText(p.username)+'">'+(following?'Following':'Follow')+'</button>'+
   '<button class="btn btn-secondary" onclick="messageFriend(\''+safeText(p.username)+'\')"><i class="fa-solid fa-paper-plane"></i> Message</button></div>'+
   '<p style="font-weight:700">'+safeText(p.name||'')+(p.is_private?' <i class="fa-solid fa-lock" title="Private account"></i>':'')+'</p>'+
   '<p style="color:var(--text-muted);margin-top:4px">'+safeText(p.bio||'')+'</p>'+
   '<div style="display:flex;gap:15px;margin-top:10px;font-size:.85rem;color:var(--primary);flex-wrap:wrap">'+(p.category?'<span><i class="fa-solid fa-briefcase"></i> '+safeText(p.category)+'</span>':'')+(p.location?'<span><i class="fa-solid fa-location-dot"></i> '+safeText(p.location)+'</span>':'')+'</div>'+
   '<div class="profile-stats"><span><strong>'+(c.posts+c.reels)+'</strong> posts</span><span><strong>'+c.followers+'</strong> followers</span><span><strong>'+c.following+'</strong> following</span></div></div></div>'+
   '<div id="up-stories"></div>'+
   (hidden?'<div class="empty-state"><i class="fa-solid fa-lock" style="font-size:2rem;margin-bottom:8px"></i><p>This account is private. Follow @'+safeText(p.username)+' to see their posts and stories.</p></div>':'<h3 style="margin:18px 0 10px">Posts</h3><div class="profile-grid" id="up-grid"></div>')+'</div>';
  $('up-follow').onclick=async()=>{await toggleFollow(p.username,$('up-follow'));showUserProfile(p.username,false)};
  const sBox=$('up-stories');
  if(stories&&stories.length){
    sBox.innerHTML='<div class="up-stories"></div>';
    stories.forEach(st=>{const b=document.createElement('button');b.className='story';b.innerHTML='<div class="story-ring"><img alt=""></div><span class="story-name">'+timeAgo(Date.parse(st.created_at))+'</span>';
      b.querySelector('img').src=avatarOf(p);b.onclick=()=>viewStory('@'+p.username,st.media_url,st.caption,st.media_type,null);sBox.firstChild.appendChild(b)});
  }
  const grid=$('up-grid');
  if(grid){
    if(!posts||!posts.length)grid.innerHTML='<div class="empty-state" style="grid-column:1/-1">No posts yet.</div>';
    (posts||[]).forEach(po=>{const t=document.createElement('div');t.className='up-thumb';
      t.innerHTML=(po.media_type==='video'?'<video muted playsinline preload="metadata" src="'+safeText(po.media_url)+'#t=0.1"></video><span class="vid-id">▶ '+safeText(po.video_code||'')+'</span>':'<img loading="lazy" alt="" src="'+safeText(po.media_url)+'">');
      t.onclick=()=>openPostModal(po,p);grid.appendChild(t)});
  }
}
function openPostModal(po,owner){
  $('pv-title').textContent='@'+(owner?owner.username:'');
  const m=$('pv-media');m.innerHTML='';
  const el=document.createElement(po.media_type==='video'?'video':'img');el.src=po.media_url;
  el.style.cssText='width:100%;max-height:60vh;border-radius:12px;object-fit:contain;background:#000';
  if(po.media_type==='video'){el.controls=true;el.playsInline=true;el.autoplay=true;if(owner&&owner.id!==myId())sb.rpc('record_video_view',{v:po.id}).then(()=>{},()=>{})}
  m.appendChild(el);
  $('pv-caption').textContent=po.caption||'';
  const meta=$('pv-meta');meta.innerHTML=fmtDate(po.created_at)+' · '+(po.kind==='reel'?'Reel':'Post');
  if(po.video_code){const b=document.createElement('button');b.className='btn btn-secondary';b.style.cssText='margin-left:10px;padding:4px 10px;font-size:.78rem';b.textContent='Video ID: '+po.video_code+' · copy link';
    b.onclick=()=>copyTextFallback(location.origin+'/video/'+po.video_code);meta.appendChild(b)}
  openModal('post-view-modal');
}
async function openVideoByCode(code){
  const {data:po}=await sb.from('posts').select('*').eq('video_code',String(code).toUpperCase()).maybeSingle();
  if(!po){toast('Video '+code+' was not found, or it is private.');switchView('feed',false);return}
  const [owner]=await fetchProfiles([po.user_id]);
  showUserProfile(owner.username,false).then(()=>openPostModal(po,owner));
}

/* ---------- profile sync (adds avatar upload, category, location) ---------- */
let lastAvatarSig='',syncing=null;
syncMyProfileRow=function(user){
  user=user||currentUser;if(!sb||!user)return Promise.resolve();
  if(syncing)return syncing;
  syncing=(async()=>{try{
    const m=user.user_metadata||{},pr=appData.profile||{};
    let un=String(pr.username||'').replace(/^@/,'')||usernameOf(user);
    const base={id:user.id,name:pr.name||m.name||un,bio:pr.bio||'',category:pr.category||'',location:pr.location||'',updated_at:new Date().toISOString()};
    const av=pr.avatar||'';
    if(/^data:image\/(?!svg)/.test(av)){
      const sig=av.length+':'+av.slice(-40);
      if(sig!==lastAvatarSig){const blob=await (await fetch(av)).blob();const up=await uploadMedia(new File([blob],'avatar.'+(blob.type.split('/')[1]||'png'),{type:blob.type}),'avatar');base.avatar_url=up.url;lastAvatarSig=sig;appData.profile.avatar=up.url;saveData();renderProfile()}
    }else if(/^https?:/.test(av))base.avatar_url=av;
    else{const g=m.avatar_url||m.picture;if(/^https?:/.test(g))base.avatar_url=g}
    let {error}=await sb.from('profiles').upsert({...base,username:un},{onConflict:'id'});
    if(error&&error.code==='23505'){un=un+Math.floor(100+Math.random()*900);({error}=await sb.from('profiles').upsert({...base,username:un},{onConflict:'id'}));if(!error){appData.profile.username='@'+un;saveData()}}
    if(error)throw error;
  }catch(e){console.warn('Profile sync failed:',e);if(/relation|does not exist|schema cache|profiles/i.test((e&&e.message)||''))directoryError=SETUP_HINT}
  finally{syncing=null}})();
  return syncing;
};
document.addEventListener('change',e=>{if(e.target&&e.target.id==='profile-photo-input')setTimeout(()=>syncMyProfileRow(currentUser),400)});
const _removePhotoV6=removeProfilePhoto;
removeProfilePhoto=function(){_removePhotoV6();setTimeout(()=>{if(sb&&currentUser)sb.from('profiles').update({avatar_url:null}).eq('id',myId()).then(()=>{lastAvatarSig=''})},300)};

/* ---------- privacy toggle -> database ---------- */
const _saveSettingsV6=saveSettings;
saveSettings=function(){
  _saveSettingsV6();
  if(sb&&currentUser){const priv=!!(appData.settings||{}).privateProfile;
    sb.from('profiles').update({is_private:priv}).eq('id',myId()).then(({error})=>{
      const s=$('settings-status');if(s)s.textContent=error?dbErr(error):(priv?'Private account ON — only your friends (people you follow and your followers) can see your posts and stories.':'Settings saved.')})}
};

/* ---------- follows (cloud) ---------- */
async function loadFollows(){
  const me=myId();
  const [a,b]=await Promise.all([sb.from('follows').select('following_id').eq('follower_id',me),sb.from('follows').select('follower_id').eq('following_id',me)]);
  const fIds=(a.data||[]).map(r=>r.following_id),rIds=(b.data||[]).map(r=>r.follower_id);
  await fetchProfiles([...fIds,...rIds]);
  appData.following=fIds.map(i=>profById[i]&&profById[i].username).filter(Boolean);
  appData.followers=rIds.map(i=>profById[i]&&profById[i].username).filter(Boolean);
  saveData();syncFollowButtons();renderFriends();
}
toggleFollow=async function(username,btn){
  if(!sb||!currentUser)return;
  const p=await profileByUsername(username);if(!p){toast('User not found');return}
  const was=(appData.following||[]).some(u=>u.toLowerCase()===p.username.toLowerCase());
  const q=was?sb.from('follows').delete().eq('follower_id',myId()).eq('following_id',p.id):sb.from('follows').insert({follower_id:myId(),following_id:p.id});
  const {error}=await q;if(error){toast(dbErr(error));return}
  appData.following=appData.following||[];
  if(was)appData.following=appData.following.filter(u=>u.toLowerCase()!==p.username.toLowerCase());else{appData.following.push(p.username);addNotification('follow','You started following @'+p.username+'.')}
  saveData();syncFollowButtons();renderFriends();loadNetworkFeed();
  toast(was?'Unfollowed @'+p.username:'You are now following @'+p.username);
};
const _renderFriendsV6=renderFriends;
renderFriends=function(){
  _renderFriendsV6();
  const fb=$('followers-list');
  if(fb&&(appData.followers||[]).length)fb.innerHTML=appData.followers.map(u=>personRowHTML(u,'Follows you',true)).join('');
  const rows=document.querySelectorAll('#groups-list .group-row');
  (appData.groups||[]).forEach((g,i)=>{const row=rows[i];if(!row)return;const info=row.querySelector('.person-info');if(!info||info.querySelector('.grp-members'))return;
    const d=document.createElement('div');d.className='grp-members';
    d.innerHTML=(g.members||[]).map(u=>'<a href="#" onclick="openProfile(\''+safeText(u)+'\');return false">@'+safeText(u)+'</a>').join(' ');info.appendChild(d)});
};
const _syncFollowV6=syncFollowButtons;
syncFollowButtons=function(){_syncFollowV6();const fl=$('profile-followers');if(fl)fl.textContent=(appData.followers||[]).length};

/* ---------- my posts & stories (cloud) ---------- */
function rowToPost(r){return {id:Number(r.seq),dbId:r.id,media:r.media_url,mediaPath:r.media_path,type:r.media_type,kind:r.kind,caption:r.caption||'',created:Date.parse(r.created_at),authorUsername:appData.profile.username,likes:0,liked:false,comments:[],videoCode:r.video_code,remote:true}}
async function loadMyPosts(){
  const {data,error}=await sb.from('posts').select('*').eq('user_id',myId()).is('deleted_at',null).order('created_at',{ascending:false});
  if(error){console.warn(error);return}
  appData.posts=[...(appData.posts||[]).filter(p=>!p.remote),...(data||[]).map(rowToPost)].sort((a,b)=>b.created-a.created);
  saveData();reelSignature='';renderUserPosts();loadFeatured(0,false);
}
async function loadMyStories(){
  const {data}=await sb.from('stories').select('*').eq('user_id',myId()).gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false});
  appData.stories=[...(appData.stories||[]).filter(s=>!s.remote),...(data||[]).map(r=>({id:Number(r.seq),dbId:r.id,mediaPath:r.media_path,media:r.media_url,type:r.media_type,caption:r.caption||'',created:Date.parse(r.created_at),ownerUsername:appData.profile.username,comments:[],remote:true}))];
  saveData();renderStories();
}
publishPost=async function(e){
  e.preventDefault();
  const url=$('post-url').value.trim();let type,mediaUrl=url,path=null;
  if(pendingPostFile)type=pendingPostType;
  else if(url)type=/\.(mp4|webm|ogg|mov|m4v)(\?|$)/i.test(url)?'video':'image';
  else{toast('Choose a photo/video or paste a media URL');return}
  if(postMode==='reel'&&type!=='video'){toast('A Reel must be a video.');return}
  if(pendingPostFile&&pendingPostFile.size>MAX_UPLOAD){toast('Max file size is 50 MB.');return}
  const submit=e.target.querySelector('button[type=submit]');if(submit)submit.disabled=true;
  try{
    if(pendingPostFile){toast('Uploading… please wait');const up=await uploadMedia(pendingPostFile,'posts');mediaUrl=up.url;path=up.path}
    const {data,error}=await sb.from('posts').insert({user_id:myId(),kind:postMode,media_type:type,media_url:mediaUrl,media_path:path,caption:$('post-caption-input').value.trim()}).select().single();
    if(error)throw error;
    appData.posts.unshift(rowToPost(data));saveData();
    const wasReel=postMode==='reel';
    renderUserPosts();loadFeatured(0,false);closeModal('create-post-modal');
    $('post-url').value='';$('post-caption-input').value='';clearPostPreview();setPostMode('post');reelSignature='';
    toast(wasReel?'Your Reel is live':'Your post is live'+(data.video_code?' · Video ID '+data.video_code:''));
    switchView(wasReel?'reels':'feed');
  }catch(err){toast(dbErr(err))}
  finally{if(submit)submit.disabled=false}
};
publishStory=async function(e){
  e.preventDefault();
  const file=$('story-file').files?.[0];if(!file)return;
  const isVideo=file.type.startsWith('video/');
  if(!isVideo&&!file.type.startsWith('image/')){toast('Choose a photo or a video');return}
  if(file.size>MAX_UPLOAD){toast('Max file size is 50 MB.');return}
  try{
    toast('Uploading story…');const up=await uploadMedia(file,'stories');
    const {data,error}=await sb.from('stories').insert({user_id:myId(),media_type:isVideo?'video':'image',media_url:up.url,media_path:up.path,caption:$('story-caption').value.trim()}).select().single();
    if(error)throw error;
    appData.stories.unshift({id:Number(data.seq),dbId:data.id,mediaPath:data.media_path,media:data.media_url,type:data.media_type,caption:data.caption,created:Date.parse(data.created_at),ownerUsername:appData.profile.username,comments:[],remote:true});
    saveData();renderStories();closeModal('story-compose-modal');$('story-file').value='';$('story-caption').value='';
    viewStory(appData.profile.username,data.media_url,data.caption,data.media_type,Number(data.seq));
  }catch(err){toast(dbErr(err))}
};
deletePost=function(id){
  confirmBox('Delete this post?','This cannot be undone.','Delete',async()=>{
    const po=appData.posts.find(p=>p.id===id);
    if(po&&po.remote){const {error}=await sb.from('posts').delete().eq('id',po.dbId);if(error){toast(dbErr(error));return}if(po.mediaPath)sb.storage.from(SB_BUCKET).remove([po.mediaPath])}
    else if(po&&po.mediaId){mediaDel(po.mediaId).catch(()=>{});delete mediaURLs[po.mediaId]}
    appData.posts=appData.posts.filter(p=>p.id!==id);appData.savedIds=(appData.savedIds||[]).filter(x=>x!==id);
    saveData();reelSignature='';renderUserPosts();renderSavedPosts();loadFeatured(0,false);toast('Post deleted');
  });
};
const _delStoryV6=deleteCurrentStory;
deleteCurrentStory=function(){
  const st=(appData.stories||[]).find(s=>String(s.id)===String(currentStoryId));
  _delStoryV6();
  if(st&&st.remote&&!(appData.stories||[]).some(s=>s.id===st.id)){sb.from('stories').delete().eq('id',st.dbId).then(()=>{});if(st.mediaPath)sb.storage.from(SB_BUCKET).remove([st.mediaPath])}
};

/* ---------- video IDs on feed cards and reels ---------- */
function idTag(code){const s=document.createElement('span');s.className='vid-id';s.title='Video ID — click to copy link';s.textContent='ID: '+code;s.onclick=ev=>{ev.stopPropagation();copyTextFallback(location.origin+'/video/'+code)};return s}
const _renderUserPostsV6=renderUserPosts;
renderUserPosts=function(){
  _renderUserPostsV6.apply(this,arguments);
  document.querySelectorAll('#feed-posts .user-post').forEach(card=>{
    const po=appData.posts.find(p=>String(p.id)===card.dataset.postId);
    const host=card.querySelector('.post-user div');
    if(po&&po.videoCode&&host&&!host.querySelector('.vid-id'))host.appendChild(idTag(po.videoCode));
  });
};
const _renderReelsV6=renderReels;
renderReels=function(){
  _renderReelsV6();
  document.querySelectorAll('#reels-container .reel-card').forEach(card=>{
    const po=appData.posts.find(p=>'p:'+p.id===card.dataset.key);
    const ov=card.querySelector('.reel-overlay');
    if(po&&po.videoCode&&ov&&!ov.querySelector('.vid-id'))ov.appendChild(idTag(po.videoCode));
  });
};

/* ---------- friends' posts + stories on the home feed ---------- */
async function loadNetworkFeed(){
  if(!sb||!currentUser)return;
  const feed=$('feed-posts');if(!feed)return;
  let box=$('network-feed');
  if(!box){box=document.createElement('div');box.id='network-feed';feed.parentNode.insertBefore(box,feed)}
  const ids=(appData.following||[]).map(u=>profByName[u.toLowerCase()]&&profByName[u.toLowerCase()].id).filter(Boolean);
  if(!ids.length){box.innerHTML='';const s=document.querySelector('#stories-strip .net-story');document.querySelectorAll('#stories-strip .net-story').forEach(x=>x.remove());return}
  const [{data:posts},{data:stories}]=await Promise.all([
    sb.from('posts').select('*').in('user_id',ids).order('created_at',{ascending:false}).limit(20),
    sb.from('stories').select('*').in('user_id',ids).gt('expires_at',new Date().toISOString()).order('created_at',{ascending:false})]);
  const strip=$('stories-strip');strip.querySelectorAll('.net-story').forEach(x=>x.remove());
  const seen=new Set();
  (stories||[]).forEach(st=>{if(seen.has(st.user_id))return;seen.add(st.user_id);const p=profById[st.user_id];if(!p)return;
    const b=document.createElement('button');b.className='story net-story';b.innerHTML='<div class="story-ring"><img alt=""></div><span class="story-name"></span>';
    b.querySelector('img').src=avatarOf(p);b.querySelector('.story-name').textContent=p.username;b.onclick=()=>viewStory('@'+p.username,st.media_url,st.caption,st.media_type,null);strip.appendChild(b)});
  box.innerHTML='';
  (posts||[]).forEach(po=>{const p=profById[po.user_id];if(!p)return;
    const card=document.createElement('article');card.className='post-card card';
    card.innerHTML='<div class="post-header"><div class="post-user"><img class="avatar" style="cursor:pointer" alt=""><div><strong style="cursor:pointer"></strong><div style="font-size:.75rem;color:var(--text-muted)">'+timeAgo(Date.parse(po.created_at))+'</div></div></div></div><div class="post-media-container"></div><p class="post-caption" style="margin-top:8px"></p>';
    const av=card.querySelector('img');av.src=avatarOf(p);av.onclick=()=>openProfile(p.username);
    const nm=card.querySelector('strong');nm.textContent='@'+p.username;nm.onclick=()=>openProfile(p.username);
    const mh=card.querySelector('.post-media-container');
    const el=document.createElement(po.media_type==='video'?'video':'img');el.className='post-media';el.src=po.media_url;
    if(po.media_type==='video'){el.controls=true;el.playsInline=true;el.preload='metadata';el.addEventListener('play',()=>sb.rpc('record_video_view',{v:po.id}).then(()=>{},()=>{}),{once:true})}
    mh.appendChild(el);
    card.querySelector('.post-caption').textContent=po.caption||'';
    if(po.video_code)card.querySelector('.post-user div').appendChild(idTag(po.video_code));
    box.appendChild(card)});
}

/* ---------- direct messages (cloud) ---------- */
let lastMsgId=0,dmChannel=null,dmPoll=null;
const hiddenIds=()=>new Set(appData.hiddenDbMsgs=appData.hiddenDbMsgs||[]);
function toLocalMsg(r,mine){return {id:'db-'+r.id,dbId:r.id,type:r.kind==='file'?'file':'text',text:r.body||'',name:r.file_name,mime:r.file_mime,data:r.file_url,created:Date.parse(r.created_at),from:mine?'me':'received',replyTo:r.reply_to||undefined}}
async function ingestMessages(rows,notify){
  if(!rows.length)return;const me=myId();
  await fetchProfiles(rows.map(r=>r.sender_id===me?r.recipient_id:r.sender_id));
  const hid=hiddenIds();let touched=false,fresh=null;
  rows.forEach(r=>{
    lastMsgId=Math.max(lastMsgId,r.id);if(hid.has(r.id))return;
    const mine=r.sender_id===me,other=profById[mine?r.recipient_id:r.sender_id];if(!other)return;
    const list=(appData.conversations[other.username]=appData.conversations[other.username]||[]);
    if(list.some(m=>m.dbId===r.id))return;
    list.push(toLocalMsg(r,mine));touched=true;
    if(notify&&!mine)fresh=other.username;
  });
  if(!touched)return;
  Object.values(appData.conversations).forEach(l=>l.sort((a,b)=>a.created-b.created));
  saveData();renderChatList($('chat-search')?.value||'');
  if(document.getElementById('view-messages').classList.contains('active'))restoreMessages();
  if(fresh){addNotification('message','New message from @'+fresh);toast('New message from @'+fresh)}
}
async function loadMessages(){
  const {data,error}=await sb.from('messages').select('*').order('id',{ascending:false}).limit(500);
  if(error){console.warn('messages:',error.message);return}
  await ingestMessages((data||[]).reverse(),false);
}
function startMessaging(){
  clearInterval(dmPoll);if(dmChannel){try{sb.removeChannel(dmChannel)}catch(e){}}
  try{dmChannel=sb.channel('dm-'+myId()).on('postgres_changes',{event:'INSERT',schema:'public',table:'messages',filter:'recipient_id=eq.'+myId()},pl=>ingestMessages([pl.new],true)).subscribe()}catch(e){}
  dmPoll=setInterval(async()=>{if(document.hidden||!currentUser)return;
    const {data}=await sb.from('messages').select('*').gt('id',lastMsgId).order('id',{ascending:true}).limit(100);ingestMessages(data||[],true)},8000);
}
async function dmTarget(){
  const key=conversationKey();
  if(!key){toast('Pick a person from the list first, or open someone\'s profile and tap Message.');return null}
  const p=await profileByUsername(key);
  if(!p){toast('No user called @'+key+'.');return null}
  if(p.id===myId()){toast('You can\'t message yourself.');return null}
  return p;
}
const _sendMessageV6=sendMessage;
sendMessage=async function(){
  const key=conversationKey();
  if(String(key).startsWith('group:'))return _sendMessageV6();
  const input=$('dm-input'),text=input.value.trim();if(!text)return;
  const p=await dmTarget();if(!p)return;
  const reply=replyState?{name:replyState.name,text:replyState.text}:null;
  const {data,error}=await sb.from('messages').insert({sender_id:myId(),recipient_id:p.id,kind:'text',body:text,reply_to:reply}).select().single();
  if(error){toast(dbErr(error));return}
  input.value='';cancelReply();
  lastMsgId=Math.max(lastMsgId,data.id);
  getConversation(key).push(toLocalMsg(data,true));saveData();restoreMessages();renderChatList($('chat-search')?.value||'');
  if(chatAIEnabled(key))setTimeout(()=>sendLocalChatAIReply(text),300);
};
const _sendAttachmentV6=sendAttachment;
sendAttachment=async function(input){
  const key=conversationKey();
  if(String(key).startsWith('group:'))return _sendAttachmentV6(input);
  const file=input.files?.[0];if(!file)return;
  if(file.size>20*1024*1024){toast('Attachments can be up to 20 MB.');input.value='';return}
  const p=await dmTarget();if(!p){input.value='';return}
  try{
    toast('Sending…');const up=await uploadMedia(file,'chat');
    const {data,error}=await sb.from('messages').insert({sender_id:myId(),recipient_id:p.id,kind:'file',file_url:up.url,file_name:file.name,file_mime:file.type||'application/octet-stream'}).select().single();
    if(error)throw error;
    lastMsgId=Math.max(lastMsgId,data.id);getConversation(key).push(toLocalMsg(data,true));saveData();restoreMessages();renderChatList();toast('Attachment sent');
  }catch(e){toast(dbErr(e))}
  input.value='';
};
deleteMessage=function(id){
  confirmBox('Delete message?','It will be removed from this chat on this device'+'. Messages you sent are removed for everyone.','Delete',async()=>{
    const m=getConversation().find(x=>x.id===id);
    if(m&&m.dbId){appData.hiddenDbMsgs=[...(appData.hiddenDbMsgs||[]),m.dbId];if(m.from==='me')sb.from('messages').delete().eq('id',m.dbId).then(()=>{})}
    appData.conversations[conversationKey()]=getConversation().filter(x=>x.id!==id);
    if(replyState&&replyState.id===id)cancelReply();
    saveData();restoreMessages();renderChatList($('chat-search')?.value||'');toast('Message deleted');
  });
};
// tap the chat header avatar to open that person's profile
document.addEventListener('click',e=>{if(e.target&&e.target.id==='dm-active-avatar'){const k=conversationKey();if(k&&!String(k).startsWith('group:'))openProfile(k)}});

/* ---------- chat AI (auto reply through the server — key never reaches the browser) ---------- */
async function aiReply(history){
  const {data:{session}}=await sb.auth.getSession();
  const r=await fetch('/api/ai',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+((session&&session.access_token)||'')},body:JSON.stringify({messages:history})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok||!j.reply)throw new Error(j.error||'AI is unavailable');
  return j.reply;
}
sendLocalChatAIReply=async function(userText){
  const key=conversationKey();if(!chatAIEnabled(key))return;
  const hist=getConversation(key).filter(m=>m.type==='text'&&m.text).slice(-12).map(m=>({role:m.from==='me'?'user':'model',text:m.text}));
  if(!hist.length)hist.push({role:'user',text:userText});
  let text;try{text='🤖 '+await aiReply(hist)}catch(e){text='🤖 AI auto-reply is unavailable right now ('+(e.message||'error')+').'}
  getConversation(key).push({id:'ai-'+Date.now(),type:'text',text,created:Date.now(),from:'received',automated:true});
  saveData();if(conversationKey()===key)restoreMessages();renderChatList();
};
suggestCaption=async function(){
  const f=$('post-caption-input');if(!f)return;toast('Thinking…');
  try{f.value=await aiReply([{role:'user',text:'Write one short, catchy social media caption with 2-3 hashtags'+(f.value?' based on: '+f.value:'')+'. Output only the caption.'}]);f.focus()}
  catch(e){const ideas=['Small moments, big memories. ✨ #Socio','A new day, a fresh idea. 💫 #CreatorLife'];f.value=ideas[Math.floor(Math.random()*ideas.length)]}
};

/* ---------- own profile: Dashboard button + privacy badge ---------- */
function addMyProfileExtras(){
  const row=document.querySelector('#view-profile h2')?.parentElement;
  if(row&&!$('prof-dash-btn')){const b=document.createElement('button');b.id='prof-dash-btn';b.className='btn btn-secondary';b.innerHTML='<i class="fa-solid fa-chart-line"></i> Dashboard';b.onclick=()=>switchView('dashboard');row.appendChild(b)}
}

/* ---------- CREATOR DASHBOARD ---------- */
const num=n=>Number(n||0).toLocaleString();
async function loadDashboard(){
  const pane=$('view-dashboard');pane.innerHTML='<div class="card empty-state">Loading dashboard…</div>';
  const {data,error}=await sb.rpc('creator_dashboard');
  if(error){pane.innerHTML='<div class="card empty-state">'+safeText(dbErr(error))+'</div>';return}
  const s=data.stats,r=data.rules;
  const tile=(ic,l,v,sub)=>'<div class="dash-tile"><i class="fa-solid '+ic+'"></i><strong>'+num(v)+'</strong><span>'+l+'</span>'+(sub?'<small>'+sub+'</small>':'')+'</div>';
  const req=[['Posts',s.posts,r.min_posts],['Stories',s.stories,r.min_stories],['Reels',s.reels,r.min_reels],['Followers',s.followers,r.min_followers]];
  let html='<div class="topbar"><h2>Creator dashboard</h2><button class="btn btn-secondary" onclick="loadDashboard()"><i class="fa-solid fa-rotate"></i> Refresh</button></div>'+
   '<div class="dash-grid">'+tile('fa-eye','Profile views',s.profile_views,num(s.profile_views_7d)+' in last 7 days')+tile('fa-circle-play','Video watchers',s.video_views)+tile('fa-image','Posts',s.posts)+tile('fa-clapperboard','Reels',s.reels)+tile('fa-circle-notch','Stories posted',s.stories)+tile('fa-user-group','Followers',s.followers)+tile('fa-user-plus','Following',s.following)+'</div>'+
   '<div class="card"><h3>Get paid</h3><p class="muted-line" style="margin:6px 0 14px">'+(data.eligible?'🎉 You are eligible! Add your account details below.':'Reach every target below to become eligible.')+'</p>'+
   req.map(([n,c,t])=>'<div class="req-row"><div class="req-top"><span>'+n+'</span><span>'+num(Math.min(c,t))+' / '+num(t)+(c>=t?' ✅':'')+'</span></div><div class="req-bar"><i style="width:'+Math.min(100,c/t*100)+'%"></i></div></div>').join('')+
   '<div id="payout-box" style="margin-top:16px"></div></div>'+
   '<div class="card"><h3>Who viewed your profile</h3><div id="dash-viewers" style="margin-top:10px"></div></div>'+
   '<div class="card"><h3>Your videos</h3><p class="muted-line">Every video has its own ID. Tap an ID to copy its link.</p><div id="dash-videos" style="margin-top:10px"></div></div>';
  pane.innerHTML=html;
  const vb=$('dash-viewers');
  vb.innerHTML=data.viewers.length?data.viewers.map(v=>'<div class="person-row"><img class="avatar" style="cursor:pointer" onclick="openProfile(\''+safeText(v.username)+'\')" src="'+safeText(v.avatar||makeAvatar(v.name||v.username))+'" alt=""><div class="person-info"><strong>'+safeText(v.name||v.username)+'</strong><small>@'+safeText(v.username)+' · '+timeAgo(Date.parse(v.at))+'</small></div></div>').join(''):'<p class="muted-line">Nobody has viewed your profile yet.</p>';
  const vd=$('dash-videos');
  vd.innerHTML=data.videos.length?data.videos.map(v=>'<details class="dash-video"><summary><span class="vid-id" onclick="event.preventDefault();copyTextFallback(location.origin+\'/video/'+safeText(v.code)+'\')">ID: '+safeText(v.code)+'</span> <span>'+safeText(v.caption||(v.kind==='reel'?'Reel':'Video'))+'</span> <b>👁 '+num(v.views)+'</b></summary><div class="muted-line">'+fmtDate(v.created)+' · '+(v.kind==='reel'?'Reel':'Post')+'<br>'+(v.watchers.length?'Watched by: '+v.watchers.map(w=>'<a href="#" onclick="openProfile(\''+safeText(w.username)+'\');return false">@'+safeText(w.username)+'</a>').join(', '):'No watchers yet.')+'</div></details>').join(''):'<p class="muted-line">No videos yet. Upload a video or Reel to see its ID and watchers here.</p>';
  renderPayoutBox(data.eligible);
}
async function renderPayoutBox(eligible){
  const box=$('payout-box');if(!box)return;
  if(!eligible){box.innerHTML='<div class="payout-locked"><i class="fa-solid fa-lock"></i> Payout details unlock when you reach all targets.</div>';return}
  const {data}=await sb.from('payout_accounts').select('*').eq('user_id',myId()).maybeSingle();
  box.innerHTML='<h4>Payout account</h4><form id="payout-form" class="payout-form"><div class="form-group"><label>Account number</label><input id="pa-num" class="form-control" inputmode="numeric" maxlength="20" required placeholder="0123456789"></div><div class="form-group"><label>Account name</label><input id="pa-name" class="form-control" maxlength="100" required></div><div class="form-group"><label>Bank name</label><input id="pa-bank" class="form-control" maxlength="100" required></div><button class="btn" type="submit"><i class="fa-solid fa-floppy-disk"></i> Save account details</button><p id="pa-msg" class="muted-line" style="margin-top:8px"></p></form>';
  if(data){$('pa-num').value=data.account_number;$('pa-name').value=data.account_name;$('pa-bank').value=data.bank_name;$('pa-msg').textContent='Saved '+fmtDate(data.updated_at)+'.'}
  $('payout-form').onsubmit=async ev=>{ev.preventDefault();
    const row={user_id:myId(),account_number:$('pa-num').value.replace(/\s/g,''),account_name:$('pa-name').value.trim(),bank_name:$('pa-bank').value.trim(),updated_at:new Date().toISOString()};
    if(!/^[0-9]{6,20}$/.test(row.account_number)){$('pa-msg').textContent='Account number must be 6–20 digits.';return}
    const {error}=await sb.from('payout_accounts').upsert(row,{onConflict:'user_id'});
    $('pa-msg').textContent=error?dbErr(error):'Saved ✅';if(!error)toast('Payout details saved')};
}

/* ---------- boot ---------- */
(function(){try{if(!localStorage.getItem('nova-theme-v6')){localStorage.setItem('nova-theme-v6','1');localStorage.setItem('nova-theme','rainbow');setTheme('rainbow')}}catch(e){}})();
const _bootAppV6=bootApp;
bootApp=function(user){
  _bootAppV6(user);
  if(!sb||!user)return;
  (async()=>{
    try{
      await syncMyProfileRow(user);
      const {data:mp}=await sb.from('profiles').select('is_private').eq('id',user.id).maybeSingle();
      if(mp){appData.settings=appData.settings||{};appData.settings.privateProfile=!!mp.is_private;saveData();loadSettings()}
      await loadFollows();await Promise.all([loadMyPosts(),loadMyStories()]);
      await loadMessages();startMessaging();loadNetworkFeed();addMyProfileExtras();
    }catch(e){console.warn('v6 boot:',e)}
    NovaRouter.read();
  })();
};

/* =====================================================================
   MULTIPLE ACCOUNTS — add accounts on this device and switch between them.
   Each account's login session is kept in this browser (like Instagram/Gmail).
   ===================================================================== */
const ACC_KEY='nova-accounts',MAX_ACCOUNTS=5;
let addingAccount=false,addingFromId=null,switching=false;
function getAccounts(){try{return JSON.parse(localStorage.getItem(ACC_KEY)||'[]')}catch(e){return []}}
function setAccounts(a){try{localStorage.setItem(ACC_KEY,JSON.stringify(a))}catch(e){}}
function upsertAccount(session,extra){
  if(!session||!session.user)return;
  const u=session.user,list=getAccounts(),i=list.findIndex(a=>a.id===u.id),prev=i>=0?list[i]:{};
  const entry={...prev,id:u.id,email:u.email||prev.email||'',username:prev.username||usernameOf(u),avatar:prev.avatar||'',access_token:session.access_token,refresh_token:session.refresh_token,...(extra||{})};
  if(i>=0)list[i]=entry;else list.push(entry);
  setAccounts(list);
}
if(sb)sb.auth.onAuthStateChange((ev,session)=>{if(session&&session.user)upsertAccount(session)});

function ensureAccountsModal(){
  if($('accounts-modal'))return;
  const m=document.createElement('div');m.id='accounts-modal';m.className='modal-overlay';
  m.innerHTML='<div class="modal-body" style="max-width:430px"><div class="modal-header"><h3>Accounts</h3><button class="post-delete-btn" onclick="closeModal(\'accounts-modal\')" aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div><div id="accounts-list"></div><button class="btn" style="width:100%;justify-content:center;margin-top:14px" onclick="addAccount()"><i class="fa-solid fa-user-plus"></i> Add account</button><p class="muted-line" style="margin-top:10px">Accounts stay signed in on this device only. Don\'t use this on a shared computer — remove accounts you don\'t want kept here.</p></div>';
  m.addEventListener('click',e=>{if(e.target===m)closeModal('accounts-modal')});
  document.body.appendChild(m);
}
function openAccounts(){ensureAccountsModal();renderAccounts();openModal('accounts-modal')}
function renderAccounts(){
  const box=$('accounts-list');if(!box)return;
  const list=getAccounts().sort((a,b)=>(b.id===myId())-(a.id===myId()));
  box.innerHTML='';
  list.forEach(a=>{
    const cur=a.id===myId(),row=document.createElement('div');row.className='person-row acct-row';
    row.innerHTML='<img class="avatar" alt=""><div class="person-info"><strong></strong><small></small></div><div class="person-actions"></div>';
    row.querySelector('img').src=(cur&&/^https?:/.test(appData.profile.avatar||'')?appData.profile.avatar:a.avatar)||makeAvatar(a.username);
    row.querySelector('strong').textContent='@'+a.username;row.querySelector('small').textContent=a.email||'';
    const act=row.querySelector('.person-actions');
    if(cur){act.innerHTML='<span class="badge">Active</span>'}
    else{
      const sw=document.createElement('button');sw.className='btn';sw.textContent='Switch';sw.onclick=()=>switchAccount(a.id);
      const rm=document.createElement('button');rm.className='btn btn-secondary';rm.title='Remove from this device';rm.innerHTML='<i class="fa-solid fa-xmark"></i>';
      rm.onclick=()=>confirmBox('Remove @'+a.username+'?','This only forgets the account on this device. You can add it again any time.','Remove',()=>{setAccounts(getAccounts().filter(x=>x.id!==a.id));renderAccounts()});
      act.append(sw,rm);
    }
    box.appendChild(row);
  });
  if(!list.length)box.innerHTML='<p class="muted-line">No accounts saved yet.</p>';
}
async function switchAccount(id){
  const t=getAccounts().find(a=>a.id===id);if(!t||id===myId())return;
  try{const {data:{session}}=await sb.auth.getSession();upsertAccount(session)}catch(e){}   // keep the current account's newest tokens
  closeModal('accounts-modal');toast('Switching to @'+t.username+'…');
  switching=true;
  const {error}=await sb.auth.setSession({access_token:t.access_token,refresh_token:t.refresh_token});
  if(error){switching=false;setAccounts(getAccounts().filter(a=>a.id!==id));toast('That login expired. Tap "Add account" and sign in to @'+t.username+' again.');return}
  history.replaceState(null,'','/');
  setTimeout(()=>{switching=false},4000);
}
function addAccount(){
  if(getAccounts().length>=MAX_ACCOUNTS){toast('You can keep up to '+MAX_ACCOUNTS+' accounts. Remove one first.');return}
  addingAccount=true;addingFromId=myId();closeModal('accounts-modal');
  showAuth('login');
  let c=$('auth-cancel');
  if(!c){c=document.createElement('button');c.id='auth-cancel';c.type='button';c.className='btn btn-secondary';c.style.cssText='width:100%;justify-content:center;margin-top:12px';c.textContent='Cancel — back to @'+myName();
    c.onclick=()=>{addingAccount=false;c.style.display='none';hideAuth()};$('auth-links').insertAdjacentElement('afterend',c)}
  c.textContent='Cancel — back to @'+myName();c.style.display='block';
}
// logging in with the account you're already using while "adding" just closes the screen
const _authSubmitV6=authSubmit;
authSubmit=async function(e){
  await _authSubmitV6(e);
  if(addingAccount)setTimeout(()=>{
    if(addingAccount&&currentUser&&currentUser.id===addingFromId&&$('auth-screen').style.display!=='none'&&!$('auth-msg').textContent){
      addingAccount=false;hideAuth();toast('That account is already added.')}},700);
};
// logout: only ends THIS device's session, then moves to another saved account if there is one
logout=function(){
  confirmBox('Log out of @'+myName()+'?','You will be switched to another saved account if you have one.','Log out',async()=>{
    const rest=getAccounts().filter(a=>a.id!==myId());setAccounts(rest);
    try{await sb.auth.signOut({scope:'local'})}catch(e){}
    if(rest[0]){try{await sb.auth.setSession({access_token:rest[0].access_token,refresh_token:rest[0].refresh_token})}catch(e){}}
    location.href='/';
  });
};
// clean per-user screens on every boot; skip the welcome splash when just switching
const _bootAppAcc=bootApp;
bootApp=function(user){
  lastMsgId=0;
  ['dm-messages-container','dm-list','network-feed','view-userprofile','view-dashboard','view-admin'].forEach(id=>{const el=$(id);if(el)el.innerHTML=''});
  document.querySelectorAll('#stories-strip .net-story').forEach(x=>x.remove());
  _bootAppAcc(user);
  addingAccount=false;const c=$('auth-cancel');if(c)c.style.display='none';
  if(switching){enterApp();const w=$('welcome-screen');if(w)w.style.display='none';switching=false}
  if(sb&&user)setTimeout(async()=>{try{const {data:{session}}=await sb.auth.getSession();
    upsertAccount(session,{username:myName()||usernameOf(user),avatar:/^https?:/.test(appData.profile.avatar||'')?appData.profile.avatar:''})}catch(e){}},2500);
};
