/* =====================================================================
   Socio v8 — REAL audio & video calls (1-to-1) using WebRTC.
   Signalling goes through Supabase Realtime (broadcast). No extra tables needed.
   ===================================================================== */
const ICE=[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302']}];
(function(){const e=window.__ENV||{};if(e.TURN_URL)ICE.push({urls:String(e.TURN_URL).split(',').map(s=>s.trim()),username:e.TURN_USERNAME||'',credential:e.TURN_CREDENTIAL||''})})();

let call=null,incoming=null,callInbox=null;const outSig={};
const meInfo=()=>({id:myId(),username:myName(),name:appData.profile.name||myName(),avatar:/^https?:/.test(appData.profile.avatar||'')?appData.profile.avatar:''});
const newCallId=()=>'c'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);

/* ----- signalling ----- */
function setupCallInbox(){
  if(!sb||!currentUser)return;
  if(callInbox){try{sb.removeChannel(callInbox)}catch(e){}}
  callInbox=sb.channel('calls-'+myId()).on('broadcast',{event:'sig'},({payload})=>onSig(payload)).subscribe();
}
function outChannel(userId){
  if(!outSig[userId]){const ch=sb.channel('calls-'+userId);outSig[userId]=new Promise(res=>ch.subscribe(st=>{if(st==='SUBSCRIBED')res(ch)}))}
  return outSig[userId];
}
async function sendSig(toId,payload){
  const ch=await Promise.race([outChannel(toId),new Promise(r=>setTimeout(()=>r(null),5000))]);
  if(ch)ch.send({type:'broadcast',event:'sig',payload});
}

/* ----- tones ----- */
let actx=null,toneTimer=null;
function beep(f,d){try{actx=actx||new (window.AudioContext||window.webkitAudioContext)();if(actx.state==='suspended')actx.resume();const o=actx.createOscillator(),g=actx.createGain();o.frequency.value=f;g.gain.value=.07;o.connect(g);g.connect(actx.destination);o.start();o.stop(actx.currentTime+d)}catch(e){}}
function startTone(kind){stopTone();const p=()=>{if(kind==='ring'){beep(440,.4);setTimeout(()=>beep(480,.4),450)}else beep(425,.9)};p();toneTimer=setInterval(p,kind==='ring'?2200:3000)}
function stopTone(){clearInterval(toneTimer);toneTimer=null}

/* ----- UI ----- */
function ensureCallUI(){
  if($('call2'))return;
  const d=document.createElement('div');d.id='call2';d.className='call2';
  d.innerHTML='<video id="call-remote" autoplay playsinline></video><div class="call2-info"><img id="call2-av" alt=""><h2 id="call2-name"></h2><p id="call2-status"></p></div><video id="call-local" autoplay muted playsinline></video>'+
   '<div class="call2-actions"><button id="c-mute" title="Mute"><i class="fa-solid fa-microphone"></i></button><button id="c-cam" title="Camera"><i class="fa-solid fa-video"></i></button><button id="c-end" class="end" title="End call"><i class="fa-solid fa-phone-slash"></i></button></div>';
  document.body.appendChild(d);
  $('c-end').onclick=()=>endCall();
  $('c-mute').onclick=()=>{if(!call||!call.local)return;const off=$('c-mute').classList.toggle('off');call.local.getAudioTracks().forEach(t=>t.enabled=!off);$('c-mute').innerHTML=off?'<i class="fa-solid fa-microphone-slash"></i>':'<i class="fa-solid fa-microphone"></i>'};
  $('c-cam').onclick=()=>{if(!call||!call.local)return;const off=$('c-cam').classList.toggle('off');call.local.getVideoTracks().forEach(t=>t.enabled=!off);$('c-cam').innerHTML=off?'<i class="fa-solid fa-video-slash"></i>':'<i class="fa-solid fa-video"></i>'};
  const i=document.createElement('div');i.id='call-in';i.className='call2 call-in';
  i.innerHTML='<div class="call2-info"><img id="cin-av" alt=""><h2 id="cin-name"></h2><p id="cin-kind"></p></div><div class="call2-actions"><button id="cin-no" class="end" title="Decline"><i class="fa-solid fa-phone-slash"></i></button><button id="cin-yes" class="ok" title="Accept"><i class="fa-solid fa-phone"></i></button></div>';
  document.body.appendChild(i);
  $('cin-yes').onclick=acceptIncoming;$('cin-no').onclick=declineIncoming;
}
function setStatus(t){const s=$('call2-status');if(s)s.textContent=t}
function openCallUI(){
  ensureCallUI();const d=$('call2');d.classList.add('open');d.classList.toggle('is-video',call.kind==='video');
  $('call2-av').src=call.peer.avatar||makeAvatar(call.peer.username);$('call2-name').textContent=call.peer.name||('@'+call.peer.username);
  $('c-cam').style.display=call.kind==='video'?'inline-flex':'none';
  $('c-mute').classList.remove('off');$('c-mute').innerHTML='<i class="fa-solid fa-microphone"></i>';$('c-cam').classList.remove('off');$('c-cam').innerHTML='<i class="fa-solid fa-video"></i>';
  const lv=$('call-local');lv.srcObject=null;$('call-remote').srcObject=null;d.classList.remove('has-remote');
}

/* ----- media + peer connection ----- */
async function getMedia(kind){
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)throw new Error('Calls need a secure (https) page and a modern browser.');
  const audio={echoCancellation:true,noiseSuppression:true};
  try{return await navigator.mediaDevices.getUserMedia({audio,video:kind==='video'?{facingMode:'user'}:false})}
  catch(e){
    if(kind==='video'){try{const s=await navigator.mediaDevices.getUserMedia({audio,video:false});toast('Camera not available — joining with audio only');return s}catch(_){}}
    throw new Error(/denied|permission/i.test(e.message||e.name)?'Please allow microphone'+(kind==='video'?' and camera':'')+' access in your browser, then try again.':'Could not access your microphone/camera.');
  }
}
function createPC(){
  const pc=new RTCPeerConnection({iceServers:ICE});call.pc=pc;call.pendingIce=[];
  call.local.getTracks().forEach(t=>pc.addTrack(t,call.local));
  pc.ontrack=e=>{const v=$('call-remote');if(v.srcObject!==e.streams[0])v.srcObject=e.streams[0];v.play().catch(()=>{});
    if(e.streams[0].getVideoTracks().length)$('call2').classList.add('has-remote')};
  pc.onicecandidate=e=>{if(e.candidate&&call)sendSig(call.peer.id,{type:'ice',callId:call.id,candidate:e.candidate.toJSON()})};
  pc.onconnectionstatechange=()=>{
    if(!call||call.pc!==pc)return;const s=pc.connectionState;
    if(s==='connected')onConnected();
    else if(s==='disconnected')setStatus('Reconnecting…');
    else if(s==='failed')finishCall('Connection failed. On some mobile networks a TURN server is needed.',false);
  };
}
function onConnected(){
  if(!call||call.state==='connected')return;
  call.state='connected';call.t0=Date.now();stopTone();clearTimeout(call.noAnswer);
  const tick=()=>{if(!call||call.state!=='connected')return;const s=Math.floor((Date.now()-call.t0)/1000);setStatus('Connected · '+String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0'))};
  tick();call.timer=setInterval(tick,1000);$('call2').classList.add('connected');
}
async function makeOffer(){
  const pc=call.pc,offer=await pc.createOffer();await pc.setLocalDescription(offer);
  sendSig(call.peer.id,{type:'offer',callId:call.id,sdp:pc.localDescription.toJSON()});
}
async function flushIce(){const pc=call.pc;while(call.pendingIce.length){try{await pc.addIceCandidate(call.pendingIce.shift())}catch(e){}}}

/* ----- start / receive / end ----- */
startCall=async function(kind){
  const key=conversationKey();
  if(!key||String(key).startsWith('group:')){toast('Calls work in one-to-one chats. Open a chat with a person first.');return}
  if(call||incoming){toast('You are already in a call.');return}
  const p=await profileByUsername(key);if(!p){toast('No user called @'+key);return}
  if(p.id===myId()){toast('You can\'t call yourself.');return}
  call={id:newCallId(),peer:{id:p.id,username:p.username,name:p.name,avatar:p.avatar_url||''},kind,role:'caller',state:'ringing',pendingIce:[]};
  openCallUI();setStatus('Starting…');
  try{call.local=await getMedia(kind)}catch(e){finishCall(e.message,false,true);return}
  if(!call)return;
  if(kind==='video'&&call.local.getVideoTracks().length){const lv=$('call-local');lv.srcObject=call.local;lv.style.display='block'}else $('call-local').style.display='none';
  createPC();setStatus('Calling… (waiting for @'+p.username+')');startTone('ring');
  sendSig(p.id,{type:'invite',callId:call.id,kind,from:meInfo()});
  call.noAnswer=setTimeout(()=>{if(call&&call.state==='ringing'){sendSig(p.id,{type:'end',callId:call.id});finishCall('No answer',true)}},45000);
};
function showIncoming(inv){
  ensureCallUI();incoming=inv;
  $('cin-av').src=inv.from.avatar||makeAvatar(inv.from.username);$('cin-name').textContent=inv.from.name||('@'+inv.from.username);
  $('cin-kind').textContent='Incoming '+(inv.kind==='video'?'video':'voice')+' call…';
  $('call-in').classList.add('open');startTone('ring');try{navigator.vibrate&&navigator.vibrate([300,200,300,200,300])}catch(e){}
  incoming.timeout=setTimeout(()=>{if(incoming&&incoming.callId===inv.callId){sendSig(inv.from.id,{type:'reject',callId:inv.callId});dismissIncoming();addNotification('message','Missed call from @'+inv.from.username)}},45000);
}
function dismissIncoming(){if(incoming)clearTimeout(incoming.timeout);incoming=null;stopTone();const d=$('call-in');if(d)d.classList.remove('open')}
function declineIncoming(){if(!incoming)return;sendSig(incoming.from.id,{type:'reject',callId:incoming.callId});dismissIncoming()}
async function acceptIncoming(){
  const inv=incoming;if(!inv)return;dismissIncoming();
  call={id:inv.callId,peer:{id:inv.from.id,username:inv.from.username,name:inv.from.name,avatar:inv.from.avatar||''},kind:inv.kind,role:'callee',state:'connecting',pendingIce:[]};
  openCallUI();setStatus('Connecting…');
  try{call.local=await getMedia(inv.kind)}catch(e){sendSig(inv.from.id,{type:'reject',callId:inv.callId});finishCall(e.message,false,true);return}
  if(!call)return;
  if(inv.kind==='video'&&call.local.getVideoTracks().length){const lv=$('call-local');lv.srcObject=call.local;lv.style.display='block'}else $('call-local').style.display='none';
  createPC();sendSig(inv.from.id,{type:'accept',callId:inv.callId});
}
async function onSig(p){
  if(!p||!p.type)return;
  if(p.type==='invite'){
    if(call||incoming){sendSig(p.from.id,{type:'busy',callId:p.callId});return}
    showIncoming(p);return;
  }
  if(incoming&&p.callId===incoming.callId&&p.type==='end'){const n=incoming.from.username;dismissIncoming();addNotification('message','Missed call from @'+n);toast('Missed call from @'+n);return}
  if(!call||p.callId!==call.id)return;
  try{
    switch(p.type){
      case 'accept':if(call.role==='caller'){clearTimeout(call.noAnswer);stopTone();call.state='connecting';setStatus('Connecting…');await makeOffer()}break;
      case 'reject':finishCall('Call declined',true);break;
      case 'busy':finishCall('@'+call.peer.username+' is on another call',true);break;
      case 'offer':await call.pc.setRemoteDescription(p.sdp);await flushIce();{const a=await call.pc.createAnswer();await call.pc.setLocalDescription(a);sendSig(call.peer.id,{type:'answer',callId:call.id,sdp:call.pc.localDescription.toJSON()})}break;
      case 'answer':await call.pc.setRemoteDescription(p.sdp);await flushIce();break;
      case 'ice':if(call.pc.remoteDescription&&call.pc.remoteDescription.type)await call.pc.addIceCandidate(p.candidate).catch(()=>{});else call.pendingIce.push(p.candidate);break;
      case 'end':finishCall('Call ended',false);break;
    }
  }catch(e){console.warn('call signal error',e);finishCall('Call failed',false)}
}
endCall=function(){
  if(incoming){declineIncoming();return}
  if(!call){const d=$('call2');if(d)d.classList.remove('open');return}
  sendSig(call.peer.id,{type:'end',callId:call.id});
  finishCall(call.state==='ringing'?'Cancelled':'Call ended',call.state==='ringing');
};
async function logCall(c,missed,secs){
  if(c.role!=='caller')return;                       // the caller writes one line into the chat for both people
  const label=c.kind==='video'?'video':'voice';
  const body='📞 '+(secs?(label[0].toUpperCase()+label.slice(1)+' call · '+Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0')):'Missed '+label+' call');
  try{const {data}=await sb.from('messages').insert({sender_id:myId(),recipient_id:c.peer.id,kind:'text',body}).select().single();if(data)ingestMessages([data],false)}catch(e){}
}
function finishCall(msg,missed,quick){
  const c=call;if(!c)return;call=null;
  clearTimeout(c.noAnswer);clearInterval(c.timer);stopTone();
  const secs=c.t0?Math.floor((Date.now()-c.t0)/1000):0;
  try{c.pc&&c.pc.close()}catch(e){}
  try{c.local&&c.local.getTracks().forEach(t=>t.stop())}catch(e){}
  const d=$('call2');if(d){d.classList.remove('connected');$('call2-status').textContent=msg;
    setTimeout(()=>{if(!call){d.classList.remove('open','has-remote');$('call-remote').srcObject=null;$('call-local').srcObject=null}},quick?2500:1400)}
  logCall(c,missed,secs);
}
window.addEventListener('beforeunload',()=>{if(call)sendSig(call.peer.id,{type:'end',callId:call.id})});

/* ----- (re)connect the inbox whenever an account logs in or switches ----- */
const _bootAppV8=bootApp;
bootApp=function(user){
  if(call)finishCall('Call ended',false);dismissIncoming();
  _bootAppV8(user);
  if(sb&&user)setTimeout(setupCallInbox,1500);
};
