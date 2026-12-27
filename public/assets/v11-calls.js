/* =====================================================================
   Socio v11 — CALLS (voice + video), rebuilt.
   Fixes in this version
   - the call screen no longer breaks: the v10 video watermark used to turn the
     full-screen call overlay into a normal box (position:relative)
   - invites are re-sent until the other phone answers "ringing", so a call is
     not lost when the other person's app was still connecting
   - "Tap to enable sound" if the browser blocks autoplay (iPhone / Safari)
   - reconnect with ICE restart on weak networks, wake-lock during a call
   - switch camera, speaker, mute, camera off, picture-in-picture swap
   Signalling still goes through Supabase Realtime. Needs HTTPS.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Socio, $ = id => document.getElementById(id), esc = S.esc;
  const me = () => S.uid();
  const ICE_SERVERS = (() => {
    const base = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
    try { const e = window.__ENV || {}; if (e.TURN_URL) base.push({ urls: String(e.TURN_URL).split(',').map(s => s.trim()).filter(Boolean), username: e.TURN_USERNAME || '', credential: e.TURN_CREDENTIAL || '' }); } catch (x) { }
    return base;
  })();
  const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  let C = null;        // active call
  let INC = null;      // incoming invitation
  let inbox = null;    // my own channel
  const outs = {};     // cached channels to other people
  let tone = null, wake = null;

  /* ---------- tones ---------- */
  let actx = null;
  function beep(f, d) { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = f; g.gain.value = .07; o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + d); } catch (e) { } }
  function startTone(kind) { stopTone(); const p = () => { if (kind === 'ring') { beep(440, .4); setTimeout(() => beep(480, .4), 450); } else beep(425, .9); }; p(); tone = setInterval(p, kind === 'ring' ? 2200 : 3000); }
  function stopTone() { clearInterval(tone); tone = null; }

  /* ---------- signalling ---------- */
  function closeOut(id) { const c = outs[id]; if (c && c.ch) { try { sb.removeChannel(c.ch); } catch (e) { } } delete outs[id]; }
  function outChannel(id) {
    if (outs[id] && outs[id].ready) return Promise.resolve(outs[id].ch);
    if (outs[id] && outs[id].promise) return outs[id].promise;
    const ch = sb.channel('calls-' + id);
    const entry = outs[id] = { ch, ready: false };
    entry.promise = new Promise(res => {
      ch.subscribe(st => {
        if (st === 'SUBSCRIBED') { entry.ready = true; res(ch); }
        else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') { if (outs[id] === entry) delete outs[id]; res(null); }
      });
      setTimeout(() => res(null), 6000);
    });
    return entry.promise;
  }
  async function sig(to, payload) {
    for (let i = 0; i < 2; i++) {
      const ch = await outChannel(to);
      if (ch) { try { const r = await ch.send({ type: 'broadcast', event: 'sig', payload }); if (r === 'ok' || r === undefined) return true; } catch (e) { } }
      closeOut(to);
    }
    return false;
  }
  function setupInbox() {
    if (!S.ok()) return;
    if (inbox) { try { sb.removeChannel(inbox); } catch (e) { } inbox = null; }
    inbox = sb.channel('calls-' + me()).on('broadcast', { event: 'sig' }, ({ payload }) => onSig(payload)).subscribe();
  }
  window.setupCallInbox = setupInbox;   // v8's boot hook calls this by name

  /* ---------- UI ---------- */
  function ui() {
    if ($('sc')) return;
    const d = document.createElement('div'); d.id = 'sc'; d.className = 'sc';
    d.innerHTML =
      '<video id="sc-remote" autoplay playsinline></video>' +
      '<div class="sc-top"><img id="sc-av" alt=""><div><h2 id="sc-name"></h2><p id="sc-status"></p></div></div>' +
      '<button id="sc-sound" type="button" class="sc-sound" style="display:none"><i class="fa-solid fa-volume-high"></i> Tap to turn on sound</button>' +
      '<video id="sc-local" autoplay muted playsinline></video>' +
      '<div class="sc-actions">' +
      '<button id="sc-mute" type="button" title="Mute"><i class="fa-solid fa-microphone"></i></button>' +
      '<button id="sc-cam" type="button" title="Camera"><i class="fa-solid fa-video"></i></button>' +
      '<button id="sc-flip" type="button" title="Switch camera"><i class="fa-solid fa-camera-rotate"></i></button>' +
      '<button id="sc-spk" type="button" title="Speaker"><i class="fa-solid fa-volume-high"></i></button>' +
      '<button id="sc-end" type="button" class="end" title="End call"><i class="fa-solid fa-phone-slash"></i></button></div>';
    document.body.appendChild(d);
    $('sc-end').onclick = () => endCall();
    $('sc-mute').onclick = toggleMute; $('sc-cam').onclick = toggleCam; $('sc-flip').onclick = flipCam; $('sc-spk').onclick = toggleSpeaker;
    $('sc-sound').onclick = () => { const v = $('sc-remote'); v.muted = false; v.play().then(() => { $('sc-sound').style.display = 'none'; }).catch(() => { }); };
    $('sc-local').onclick = () => d.classList.toggle('swap');
    const i = document.createElement('div'); i.id = 'sc-in'; i.className = 'sc sc-incoming';
    i.innerHTML = '<div class="sc-ring"><img id="sci-av" alt=""><h2 id="sci-name"></h2><p id="sci-kind"></p></div>' +
      '<div class="sc-actions big"><button id="sci-no" type="button" class="end" title="Decline"><i class="fa-solid fa-phone-slash"></i></button><button id="sci-yes" type="button" class="ok" title="Accept"><i class="fa-solid fa-phone"></i></button></div>';
    document.body.appendChild(i);
    $('sci-yes').onclick = acceptIncoming; $('sci-no').onclick = declineIncoming;
  }
  const status = t => { const s = $('sc-status'); if (s) s.textContent = t; };
  function openUI() {
    ui(); const d = $('sc'); d.classList.add('open'); d.classList.remove('connected', 'has-remote', 'swap');
    d.classList.toggle('is-video', C.kind === 'video');
    $('sc-av').src = C.peer.avatar || (typeof makeAvatar === 'function' ? makeAvatar(C.peer.username) : '/assets/logo.svg');
    $('sc-name').textContent = C.peer.name || ('@' + C.peer.username);
    $('sc-cam').style.display = $('sc-flip').style.display = C.kind === 'video' ? 'inline-flex' : 'none';
    $('sc-mute').classList.remove('off'); $('sc-mute').innerHTML = '<i class="fa-solid fa-microphone"></i>';
    $('sc-cam').classList.remove('off'); $('sc-cam').innerHTML = '<i class="fa-solid fa-video"></i>';
    $('sc-spk').classList.remove('off'); $('sc-spk').innerHTML = '<i class="fa-solid fa-volume-high"></i>';
    $('sc-remote').srcObject = null; $('sc-local').srcObject = null; $('sc-sound').style.display = 'none';
    document.body.classList.add('in-call');
  }
  function closeUI(delay) {
    setTimeout(() => {
      if (C) return;
      const d = $('sc'); if (d) { d.classList.remove('open', 'connected', 'has-remote', 'swap'); }
      const r = $('sc-remote'); if (r) r.srcObject = null; const l = $('sc-local'); if (l) l.srcObject = null;
      document.body.classList.remove('in-call');
    }, delay || 0);
  }
  function toggleMute() { if (!C || !C.local) return; const off = $('sc-mute').classList.toggle('off'); C.local.getAudioTracks().forEach(t => t.enabled = !off); $('sc-mute').innerHTML = off ? '<i class="fa-solid fa-microphone-slash"></i>' : '<i class="fa-solid fa-microphone"></i>'; }
  function toggleCam() { if (!C || !C.local) return; const off = $('sc-cam').classList.toggle('off'); C.local.getVideoTracks().forEach(t => t.enabled = !off); $('sc-cam').innerHTML = off ? '<i class="fa-solid fa-video-slash"></i>' : '<i class="fa-solid fa-video"></i>'; $('sc-local').style.opacity = off ? '.25' : '1'; }
  function toggleSpeaker() {
    const v = $('sc-remote'); const off = $('sc-spk').classList.toggle('off'); v.muted = off;
    $('sc-spk').innerHTML = off ? '<i class="fa-solid fa-volume-xmark"></i>' : '<i class="fa-solid fa-volume-high"></i>';
  }
  async function flipCam() {
    if (!C || C.kind !== 'video' || !C.local) return;
    try {
      C.facing = C.facing === 'environment' ? 'user' : 'environment';
      const ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: C.facing } }, audio: false });
      const nt = ns.getVideoTracks()[0]; if (!nt) return;
      const sender = C.pc && C.pc.getSenders().find(s => s.track && s.track.kind === 'video');
      if (sender) await sender.replaceTrack(nt);
      C.local.getVideoTracks().forEach(t => { C.local.removeTrack(t); t.stop(); }); C.local.addTrack(nt);
      $('sc-local').srcObject = C.local; $('sc-local').style.transform = C.facing === 'user' ? 'scaleX(-1)' : 'none';
    } catch (e) { S.say('Could not switch camera.'); }
  }
  async function keepAwake() { try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch (e) { } }
  function releaseAwake() { try { if (wake) wake.release(); } catch (e) { } wake = null; }

  /* ---------- media + peer connection ---------- */
  async function getMedia(kind) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Calls need a secure (https) page and a modern browser.');
    const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    try { return await navigator.mediaDevices.getUserMedia({ audio, video: kind === 'video' ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : false }); }
    catch (e) {
      if (kind === 'video') { try { const s = await navigator.mediaDevices.getUserMedia({ audio, video: false }); S.say('Camera not available — joining with sound only'); return s; } catch (_) { } }
      throw new Error(/denied|permission|notallowed/i.test((e.message || '') + (e.name || '')) ? 'Please allow microphone' + (kind === 'video' ? ' and camera' : '') + ' access in your browser, then try again.' : 'Could not access your microphone' + (kind === 'video' ? '/camera' : '') + '.');
    }
  }
  function attachLocal() {
    const l = $('sc-local');
    if (C.kind === 'video' && C.local.getVideoTracks().length) { l.srcObject = C.local; l.style.display = 'block'; l.style.transform = 'scaleX(-1)'; } else l.style.display = 'none';
  }
  function makePC() {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, iceCandidatePoolSize: 4 }); C.pc = pc; C.pending = [];
    C.local.getTracks().forEach(t => pc.addTrack(t, C.local));
    pc.ontrack = e => {
      const v = $('sc-remote'); const stream = e.streams && e.streams[0] ? e.streams[0] : (C.remote = C.remote || new MediaStream(), C.remote.addTrack(e.track), C.remote);
      if (v.srcObject !== stream) v.srcObject = stream;
      const p = v.play(); if (p && p.catch) p.catch(() => { $('sc-sound').style.display = 'inline-flex'; });
      if (stream.getVideoTracks().length) $('sc').classList.add('has-remote');
      e.track.onunmute = () => { if (stream.getVideoTracks().length) $('sc').classList.add('has-remote'); };
    };
    pc.onicecandidate = e => { if (e.candidate && C && C.pc === pc) sig(C.peer.id, { type: 'ice', callId: C.id, candidate: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      if (!C || C.pc !== pc) return; const s = pc.connectionState;
      if (s === 'connected') { connected(); if (C.restartTimer) { clearTimeout(C.restartTimer); C.restartTimer = null; } }
      else if (s === 'disconnected') { status('Reconnecting…'); clearTimeout(C.restartTimer); C.restartTimer = setTimeout(() => restartIce(), 4000); }
      else if (s === 'failed') { restartIce(true); }
    };
    return pc;
  }
  function connected() {
    if (!C) return;
    if (C.state === 'connected') { tickStatus(); return; }
    C.state = 'connected'; C.t0 = Date.now(); stopTone(); clearTimeout(C.noAnswer); clearInterval(C.invite);
    $('sc').classList.add('connected'); keepAwake(); tickStatus(); clearInterval(C.timer); C.timer = setInterval(tickStatus, 1000);
  }
  function tickStatus() { if (!C || C.state !== 'connected') return; const s = Math.floor((Date.now() - C.t0) / 1000); status('Connected · ' + String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')); }
  async function restartIce(hard) {
    if (!C || !C.pc) return;
    if (C.restarts >= 3) { finish('Connection lost. On some mobile networks a TURN server is needed.', false); return; }
    C.restarts = (C.restarts || 0) + 1; status('Reconnecting…');
    if (C.role === 'caller') { try { const offer = await C.pc.createOffer({ iceRestart: true }); await C.pc.setLocalDescription(offer); sig(C.peer.id, { type: 'offer', callId: C.id, sdp: C.pc.localDescription.toJSON() }); } catch (e) { if (hard) finish('Connection failed.', false); } }
    else sig(C.peer.id, { type: 'need-restart', callId: C.id });
  }
  async function makeOffer() { const pc = C.pc, offer = await pc.createOffer(); await pc.setLocalDescription(offer); sig(C.peer.id, { type: 'offer', callId: C.id, sdp: pc.localDescription.toJSON() }); }
  async function flush() { while (C.pending.length) { try { await C.pc.addIceCandidate(C.pending.shift()); } catch (e) { } } }

  /* ---------- caller ---------- */
  startCall = async function (kind) {
    if (!S.requireNotBanned()) return;
    const key = conversationKey();
    if (!key || String(key).startsWith('group:')) { S.say('Calls work in one-to-one chats. Open a chat with a person first.'); return; }
    if (C || INC) { S.say('You are already in a call.'); return; }
    let p; try { p = await profileByUsername(key); } catch (e) { }
    if (!p) { S.say('No user called @' + key); return; }
    if (p.id === me()) { S.say('You can’t call yourself.'); return; }
    if (S.isBlocked && S.isBlocked(p.id)) { S.say('You blocked @' + p.username + '. Unblock them to call.'); return; }
    C = { id: newId(), peer: { id: p.id, username: p.username, name: p.name, avatar: p.avatar_url || '' }, kind, role: 'caller', state: 'ringing', pending: [], restarts: 0 };
    openUI(); status('Starting…');
    try { C.local = await getMedia(kind); } catch (e) { finish(e.message, false, true); return; }
    if (!C) return;
    attachLocal(); status('Calling @' + p.username + '…'); startTone('ring');
    const inv = { type: 'invite', callId: C.id, kind, from: selfInfo() };
    sig(p.id, inv); let n = 0;
    try { window.Socio17 && window.Socio17.pushCall(p.id, 'call', { callId: C.id, video: kind === 'video', name: (selfInfo().name || selfInfo().username) }); } catch (e) { }
    C.invite = setInterval(() => {
      if (!C || C.state !== 'ringing') return; n++;
      if (!C.ringing && n === 3) status('Waiting for @' + p.username + ' to come online…');
      if (n > 24) { clearInterval(C.invite); return; }
      sig(p.id, inv);
    }, 2500);
    C.noAnswer = setTimeout(() => { if (C && C.state === 'ringing') { sig(p.id, { type: 'end', callId: C.id }); finish(C.ringing ? 'No answer' : '@' + p.username + ' is not online right now', true); } }, 60000);
  };
  function selfInfo() {
    let av = ''; try { av = /^https?:/.test(appData.profile.avatar || '') ? appData.profile.avatar : ''; } catch (e) { }
    let un = ''; try { un = myName(); } catch (e) { }
    return { id: me(), username: un, name: (appData.profile && appData.profile.name) || un, avatar: av };
  }

  /* ---------- callee ---------- */
  function showIncoming(inv) {
    ui(); INC = inv;
    $('sci-av').src = inv.from.avatar || '/assets/logo.svg'; $('sci-name').textContent = inv.from.name || ('@' + inv.from.username);
    $('sci-kind').textContent = 'Incoming ' + (inv.kind === 'video' ? 'video' : 'voice') + ' call…';
    $('sc-in').classList.add('open'); startTone('ring'); try { navigator.vibrate && navigator.vibrate([300, 200, 300, 200, 300]); } catch (e) { }
    try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('Socio — incoming call', { body: (inv.from.name || '@' + inv.from.username) + ' is calling you', icon: '/assets/logo.svg' }); } catch (e) { }
    INC.timeout = setTimeout(() => { if (INC && INC.callId === inv.callId) { sig(inv.from.id, { type: 'reject', callId: inv.callId, missed: true }); dismissIncoming(); try { addNotification('message', 'Missed call from @' + inv.from.username); } catch (e) { } } }, 60000);
  }
  function dismissIncoming() { if (INC) clearTimeout(INC.timeout); INC = null; stopTone(); const d = $('sc-in'); if (d) d.classList.remove('open'); }
  function declineIncoming() { if (!INC) return; sig(INC.from.id, { type: 'reject', callId: INC.callId }); dismissIncoming(); }
  async function acceptIncoming() {
    const inv = INC; if (!inv) return; dismissIncoming();
    C = { id: inv.callId, peer: { id: inv.from.id, username: inv.from.username, name: inv.from.name, avatar: inv.from.avatar || '' }, kind: inv.kind, role: 'callee', state: 'connecting', pending: [], restarts: 0 };
    openUI(); status('Connecting…');
    try { C.local = await getMedia(inv.kind); } catch (e) { sig(inv.from.id, { type: 'reject', callId: inv.callId }); finish(e.message, false, true); return; }
    if (!C) return;
    attachLocal(); makePC(); sig(inv.from.id, { type: 'accept', callId: inv.callId });
    C.noAnswer = setTimeout(() => { if (C && C.state !== 'connected') finish('Could not connect.', false); }, 30000);
  }

  /* ---------- incoming signals ---------- */
  const seen = new Set();
  async function onSig(p) {
    if (!p || !p.type) return;
    if (p.type === 'invite') {
      if (C && C.id === p.callId) return; if (INC && INC.callId === p.callId) { sig(p.from.id, { type: 'ringing', callId: p.callId }); return; }
      if (seen.has(p.callId)) return;
      if (window.__socioBanned || (S.isBlocked && S.isBlocked(p.from.id))) { sig(p.from.id, { type: 'reject', callId: p.callId }); return; }
      if (C || INC) { sig(p.from.id, { type: 'busy', callId: p.callId }); return; }
      seen.add(p.callId); showIncoming(p); sig(p.from.id, { type: 'ringing', callId: p.callId }); return;
    }
    if (INC && p.callId === INC.callId && p.type === 'end') {
      const n = INC.from.username; dismissIncoming(); try { addNotification('message', 'Missed call from @' + n); } catch (e) { } S.say('Missed call from @' + n); return;
    }
    if (!C || p.callId !== C.id) return;
    try {
      switch (p.type) {
        case 'ringing': if (C.role === 'caller') { C.ringing = true; status('Ringing @' + C.peer.username + '…'); } break;
        case 'accept': if (C.role === 'caller' && !C.pc) { clearTimeout(C.noAnswer); clearInterval(C.invite); stopTone(); C.state = 'connecting'; status('Connecting…'); makePC(); await makeOffer(); C.noAnswer = setTimeout(() => { if (C && C.state !== 'connected') finish('Could not connect.', false); }, 30000); } break;
        case 'reject': finish(p.missed ? 'No answer' : 'Call declined', true); break;
        case 'busy': finish('@' + C.peer.username + ' is on another call', true); break;
        case 'need-restart': if (C.role === 'caller') restartIce(); break;
        case 'offer': {
          if (!C.pc) return; await C.pc.setRemoteDescription(p.sdp); await flush();
          const a = await C.pc.createAnswer(); await C.pc.setLocalDescription(a); sig(C.peer.id, { type: 'answer', callId: C.id, sdp: C.pc.localDescription.toJSON() }); break;
        }
        case 'answer': if (C.pc && C.pc.signalingState === 'have-local-offer') { await C.pc.setRemoteDescription(p.sdp); await flush(); } break;
        case 'ice': if (C.pc && C.pc.remoteDescription && C.pc.remoteDescription.type) { try { await C.pc.addIceCandidate(p.candidate); } catch (e) { } } else C.pending.push(p.candidate); break;
        case 'end': finish('Call ended', false); break;
      }
    } catch (e) { console.warn('call signal error', e); finish('Call failed', false); }
  }

  /* ---------- end ---------- */
  endCall = function () {
    if (INC) { declineIncoming(); return; }
    if (!C) { closeUI(0); return; }
    sig(C.peer.id, { type: 'end', callId: C.id });
    try { if (C.state === 'ringing' && window.Socio17) window.Socio17.pushCall(C.peer.id, 'cancel', { callId: C.id }); } catch (e) { }
    finish(C.state === 'ringing' ? 'Cancelled' : 'Call ended', C.state === 'ringing');
  };
  async function logCall(c, secs) {
    if (c.role !== 'caller') return;
    const label = c.kind === 'video' ? 'video' : 'voice';
    const body = '📞 ' + (secs ? (label[0].toUpperCase() + label.slice(1) + ' call · ' + Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0')) : 'Missed ' + label + ' call');
    try { const { data } = await sb.from('messages').insert({ sender_id: me(), recipient_id: c.peer.id, kind: 'text', body }).select().single(); if (data && typeof ingestMessages === 'function') ingestMessages([data], false); } catch (e) { }
  }
  function finish(msg, missed, quick) {
    const c = C; if (!c) return; C = null;
    clearTimeout(c.noAnswer); clearTimeout(c.restartTimer); clearInterval(c.timer); clearInterval(c.invite); stopTone(); releaseAwake();
    const secs = c.t0 ? Math.floor((Date.now() - c.t0) / 1000) : 0;
    try { c.pc && c.pc.close(); } catch (e) { }
    try { c.local && c.local.getTracks().forEach(t => t.stop()); } catch (e) { }
    const s = $('sc'); if (s) { s.classList.remove('connected'); status(msg || 'Call ended'); }
    closeUI(quick ? 2500 : 1400);
    logCall(c, secs);
  }
  window.addEventListener('beforeunload', () => { if (C) try { sig(C.peer.id, { type: 'end', callId: C.id }); } catch (e) { } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && C && C.state === 'connected') keepAwake(); });

  /* ---------- hook into login / account switch ---------- */
  const _boot = bootApp;
  bootApp = function (user) {
    if (C) finish('Call ended', false); dismissIncoming();
    return _boot.apply(this, arguments);
  };
  try { if ('Notification' in window && Notification.permission === 'default') document.addEventListener('click', function once() { document.removeEventListener('click', once); try { Notification.requestPermission(); } catch (e) { } }, { once: true }); } catch (e) { }
  S.callActive = () => !!(C || INC);
  S.callIncoming = () => !!INC;
})();
