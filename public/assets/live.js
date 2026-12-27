/* =====================================================================
   Socio — LIVE
   The host streams camera + microphone straight to each viewer (WebRTC).
   This works well for small audiences (up to 12 viewers at once). For
   hundreds of viewers you would add a streaming server (LiveKit, Agora…).
   Chat and hearts travel over Supabase Realtime.
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Socio, $ = S.$, esc = S.esc, say = S.say;
  const MAX_VIEWERS = 12;
  const LIVE_MAX_MS = 60 * 60 * 1000;   // a live lasts at most 1 hour, then it is gone
  const ice = () => { try { return ICE.slice(); } catch (e) { return [{ urls: 'stun:stun.l.google.com:19302' }]; } };
  let H = null;   // my broadcast
  let V = null;   // a stream I am watching
  const myName_ = () => String((appData.profile && appData.profile.username) || '').replace(/^@/, '');

  function screen(html, cls) {
    const d = document.createElement('div'); d.className = 'live-screen ' + (cls || ''); d.dataset.sticky = '1'; d.innerHTML = html; document.body.appendChild(d); document.body.classList.add('in-call'); return d;
  }
  function chatHTML() { return '<div class="lv-chat"><div class="lv-msgs" id="lv-msgs"></div><form class="lv-form" id="lv-form"><input id="lv-in" maxlength="200" placeholder="Say something…" autocomplete="off"><button type="submit" class="btn">Send</button></form></div>'; }
  function addMsg(name, text, sys) { const b = $('lv-msgs'); if (!b) return; const p = document.createElement('p'); if (sys) p.className = 'sys'; p.innerHTML = (name ? '<strong>' + esc(name) + '</strong> ' : '') + esc(text); b.appendChild(p); while (b.children.length > 80) b.firstChild.remove(); b.scrollTop = b.scrollHeight; }
  function heart(el) { const h = document.createElement('span'); h.className = 'lv-heart'; h.textContent = ['❤️', '💖', '🔥', '😍', '👏'][Math.floor(Math.random() * 5)]; h.style.left = (60 + Math.random() * 30) + '%'; el.appendChild(h); setTimeout(() => h.remove(), 2200); }

  /* ================= HOST ================= */
  S.goLive = async function () {
    if (!S.ok() || !S.requireNotBanned()) return;
    if (H || V) { say('You are already in a live.'); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { say('Live needs a secure (https) page and a modern browser.'); return; }
    const v = await S.ask({ title: 'Go Live', text: 'Your followers will be notified. Everyone who watches must follow the <a href="#" onclick="Socio.legal(\'guidelines\');return false">Community Guidelines</a>.', fields: [{ id: 't', label: 'Title (optional)', max: 80, placeholder: 'What’s your live about?' }, { id: 'lim', label: 'Watchers limit (1–' + MAX_VIEWERS + ')', type: 'number', value: String(MAX_VIEWERS), max: 3 }], ok: 'Start live' });
    if (!v) return;
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } }); } catch (e) { say('Allow camera and microphone access to go live.'); return; }
    if (S.fxWrap) { try { stream = await S.fxWrap(stream); } catch (e) { console.warn('effects unavailable', e); } }
    const { data: row, error } = await sb.from('live_streams').insert({ host_id: S.uid(), title: v.t || '' }).select().single();
    if (error) { stream.getTracks().forEach(t => t.stop()); say(S.err(error)); return; }
    H = { id: row.id, stream, peers: new Map(), facing: 'user', startedAt: Date.now(), max: Math.max(1, Math.min(MAX_VIEWERS, parseInt(v.lim, 10) || MAX_VIEWERS)) };
    H.timer = setTimeout(() => { if (H && H.id === row.id) { say('Your live reached the 1 hour limit and ended.'); endHost(); } }, LIVE_MAX_MS);
    const d = H.el = screen('<video id="lv-vid" autoplay muted playsinline></video><div class="lv-top"><span class="lv-badge">LIVE</span><span id="lv-count"><i class="fa-solid fa-eye"></i> 0</span><span class="lv-title">' + esc(v.t || '') + '</span></div><div class="lv-hearts" id="lv-hearts"></div>' + chatHTML() +
      '<div class="lv-actions"><button id="lv-mute" title="Mute"><i class="fa-solid fa-microphone"></i></button><button id="lv-cam" title="Camera"><i class="fa-solid fa-video"></i></button><button id="lv-flip" title="Switch camera"><i class="fa-solid fa-camera-rotate"></i></button><button id="lv-end" class="end">End</button></div>', 'live-host');
    $('lv-vid').srcObject = stream;
    H.ch = sb.channel('socio-live-' + row.id, { config: { broadcast: { self: false }, presence: { key: S.uid() } } });
    H.ch.on('broadcast', { event: 'join' }, ({ payload }) => hostJoin(payload))
      .on('broadcast', { event: 'answer' }, async ({ payload }) => { if (payload.to !== S.uid()) return; const p = H && H.peers.get(payload.from); if (p) { try { await p.setRemoteDescription(payload.sdp); (p._q || []).splice(0).forEach(c => p.addIceCandidate(c).catch(() => { })); } catch (e) { } } })
      .on('broadcast', { event: 'ice' }, ({ payload }) => { if (payload.to !== S.uid()) return; const p = H && H.peers.get(payload.from); if (!p) return; if (p.remoteDescription) p.addIceCandidate(payload.cand).catch(() => { }); else (p._q = p._q || []).push(payload.cand); })
      .on('broadcast', { event: 'chat' }, ({ payload }) => { addMsg(payload.name, payload.text); })
      .on('broadcast', { event: 'heart' }, () => heart($('lv-hearts')))
      .on('broadcast', { event: 'x12' }, ({ payload }) => { S.liveX && S.liveX(payload, 'host'); })
      .on('presence', { event: 'sync' }, () => { const n = Math.max(0, Object.keys(H.ch.presenceState()).length - 1); const c = $('lv-count'); if (c) c.innerHTML = '<i class="fa-solid fa-eye"></i> ' + n; })
      .subscribe(async st => { if (st === 'SUBSCRIBED') { try { await H.ch.track({ host: true }); } catch (e) { } } });
    $('lv-form').onsubmit = e => { e.preventDefault(); const t = $('lv-in').value.trim(); if (!t) return; H.ch.send({ type: 'broadcast', event: 'chat', payload: { name: myName_(), text: t } }); addMsg(myName_(), t); $('lv-in').value = ''; };
    $('lv-mute').onclick = () => { const off = $('lv-mute').classList.toggle('off'); stream.getAudioTracks().forEach(t => t.enabled = !off); $('lv-mute').innerHTML = off ? '<i class="fa-solid fa-microphone-slash"></i>' : '<i class="fa-solid fa-microphone"></i>'; };
    $('lv-cam').onclick = () => { const off = $('lv-cam').classList.toggle('off'); stream.getVideoTracks().forEach(t => t.enabled = !off); $('lv-cam').innerHTML = off ? '<i class="fa-solid fa-video-slash"></i>' : '<i class="fa-solid fa-video"></i>'; };
    $('lv-flip').onclick = async () => { try { H.facing = H.facing === 'user' ? 'environment' : 'user'; const ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: H.facing } }, audio: false }); const nt = ns.getVideoTracks()[0]; H.peers.forEach(p => { const s = p.getSenders().find(x => x.track && x.track.kind === 'video'); if (s) s.replaceTrack(nt); }); stream.getVideoTracks().forEach(t => { stream.removeTrack(t); t.stop(); }); stream.addTrack(nt); $('lv-vid').srcObject = stream; } catch (e) { say('Could not switch camera.'); } };
    $('lv-end').onclick = () => confirmBox('End your live?', 'Viewers will be disconnected.', 'End live', endHost);
    addMsg('', 'You are live. Be kind and follow the Community Guidelines.', true);
    if (S.liveUI) { try { S.liveUI('host', H); } catch (e) { console.warn(e); } }
  };
  async function hostJoin(p) {
    if (!H || !p || !p.from) return;
    if (H.peers.size >= (H.max || MAX_VIEWERS) && !H.peers.has(p.from)) { H.ch.send({ type: 'broadcast', event: 'full', payload: { to: p.from } }); return; }
    if (S.blocks && S.blocks.block.has(p.from)) return;
    if (H.peers.has(p.from)) { try { H.peers.get(p.from).close(); } catch (e) { } }
    const pc = new RTCPeerConnection({ iceServers: ice() }); H.peers.set(p.from, pc);
    H.stream.getTracks().forEach(t => pc.addTrack(t, H.stream));
    pc.onicecandidate = e => { if (e.candidate) H.ch.send({ type: 'broadcast', event: 'ice', payload: { to: p.from, from: S.uid(), cand: e.candidate.toJSON() } }); };
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) { H && H.peers.get(p.from) === pc && H.peers.delete(p.from); } };
    const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
    H.ch.send({ type: 'broadcast', event: 'offer', payload: { to: p.from, from: S.uid(), sdp: pc.localDescription.toJSON() } });
    if (p.name) addMsg('', '@' + p.name + ' joined', true);
  }
  async function endHost() {
    const h = H; if (!h) return; H = null; clearTimeout(h.timer);
    const mins = Math.max(1, Math.round((Date.now() - (h.startedAt || Date.now())) / 60000));
    if (S.liveEnd) { try { S.liveEnd(h); } catch (e) { console.warn(e); } }
    try { h.ch.send({ type: 'broadcast', event: 'end', payload: {} }); } catch (e) { }
    setTimeout(() => { try { sb.removeChannel(h.ch); } catch (e) { } }, 400);
    h.peers.forEach(p => { try { p.close(); } catch (e) { } }); h.stream.getTracks().forEach(t => t.stop()); h.el.remove(); document.body.classList.remove('in-call');
    await sb.from('live_streams').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', h.id); say('Live finished · ' + mins + ' min'); loadStrip();
  }
  window.addEventListener('pagehide', () => {
    if (!H) return; try { const e = window.__ENV || {}, s = JSON.parse(localStorage.getItem('sb-' + (new URL(e.SUPABASE_URL).hostname.split('.')[0]) + '-auth-token') || 'null'); const tok = s && (s.access_token || (s.currentSession && s.currentSession.access_token));
      if (tok) fetch(e.SUPABASE_URL + '/rest/v1/live_streams?id=eq.' + H.id, { method: 'PATCH', keepalive: true, headers: { apikey: e.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'ended', ended_at: new Date().toISOString() }) }); } catch (x) { }
  });

  /* ================= VIEWER ================= */
  S.watchLive = async function (row) {
    if (!S.ok()) return; if (H || V) { say('Finish your current live or call first.'); return; }
    if (S.callActive && S.callActive()) { say('Finish your call first.'); return; }
    try { await fetchProfiles([row.host_id]); } catch (e) { }
    const host = (profById || {})[row.host_id] || { username: 'user' };
    V = { id: row.id, host, pc: null };
    const d = V.el = screen('<video id="lv-vid" autoplay playsinline></video><div class="lv-top"><span class="lv-badge">LIVE</span><strong>@' + esc(host.username) + '</strong><span class="lv-title">' + esc(row.title || '') + '</span><button id="lv-more" class="lv-x" title="More"><i class="fa-solid fa-ellipsis"></i></button><button id="lv-leave" class="lv-x" title="Leave"><i class="fa-solid fa-xmark"></i></button></div><div class="lv-wait" id="lv-wait">Connecting…</div><button id="lv-snd" class="sc-sound" style="display:none"><i class="fa-solid fa-volume-high"></i> Tap for sound</button><div class="lv-hearts" id="lv-hearts"></div>' + chatHTML() +
      '<div class="lv-actions"><button id="lv-like" title="Send a heart"><i class="fa-solid fa-heart"></i></button></div>', 'live-view');
    $('lv-leave').onclick = leaveView; $('lv-more').onclick = () => S.openMenu({ title: 'Live', type: 'live', postId: row.id, userId: row.host_id, username: host.username });
    $('lv-snd').onclick = () => { const v = $('lv-vid'); v.muted = false; v.play().then(() => { $('lv-snd').style.display = 'none'; }); };
    V.ch = sb.channel('socio-live-' + row.id, { config: { broadcast: { self: false }, presence: { key: S.uid() } } });
    V.ch.on('broadcast', { event: 'offer' }, async ({ payload }) => {
      if (payload.to !== S.uid() || !V) return; clearTimeout(V.wait);
      const pc = V.pc = new RTCPeerConnection({ iceServers: ice() }); V.q = [];
      pc.ontrack = e => { const v = $('lv-vid'); if (v.srcObject !== e.streams[0]) v.srcObject = e.streams[0]; const w = $('lv-wait'); if (w) w.style.display = 'none'; const pr = v.play(); if (pr && pr.catch) pr.catch(() => { v.muted = true; v.play().catch(() => { }); $('lv-snd').style.display = 'inline-flex'; }); };
      pc.onicecandidate = e => { if (e.candidate) V.ch.send({ type: 'broadcast', event: 'ice', payload: { to: row.host_id, from: S.uid(), cand: e.candidate.toJSON() } }); };
      pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') { const w = $('lv-wait'); if (w) { w.style.display = 'block'; w.textContent = 'Connection lost.'; } } };
      await pc.setRemoteDescription(payload.sdp); V.q.splice(0).forEach(c => pc.addIceCandidate(c).catch(() => { }));
      const a = await pc.createAnswer(); await pc.setLocalDescription(a); V.ch.send({ type: 'broadcast', event: 'answer', payload: { to: row.host_id, from: S.uid(), sdp: pc.localDescription.toJSON() } });
    }).on('broadcast', { event: 'ice' }, ({ payload }) => { if (payload.to !== S.uid() || !V) return; if (V.pc && V.pc.remoteDescription) V.pc.addIceCandidate(payload.cand).catch(() => { }); else V.q && V.q.push(payload.cand); })
      .on('broadcast', { event: 'full' }, ({ payload }) => { if (payload.to === S.uid()) { say('This live is full right now.'); leaveView(); } })
      .on('broadcast', { event: 'chat' }, ({ payload }) => addMsg(payload.name, payload.text))
      .on('broadcast', { event: 'heart' }, () => heart($('lv-hearts')))
      .on('broadcast', { event: 'x12' }, ({ payload }) => { S.liveX && S.liveX(payload, 'view'); })
      .on('broadcast', { event: 'end' }, () => { say('@' + host.username + ' ended the live'); leaveView(); })
      .subscribe(async st => {
        if (st !== 'SUBSCRIBED') return; try { await V.ch.track({ v: 1 }); } catch (e) { }
        V.ch.send({ type: 'broadcast', event: 'join', payload: { from: S.uid(), name: myName_() } });
        V.wait = setTimeout(() => { const w = $('lv-wait'); if (w && w.style.display !== 'none') w.textContent = 'The host isn’t responding. They may have left.'; }, 12000);
      });
    $('lv-form').onsubmit = e => { e.preventDefault(); if (!S.requireNotBanned()) return; if (S.liveMuted && S.liveMuted()) { say('You are muted in this live.'); return; } const t = $('lv-in').value.trim(); if (!t) return; V.ch.send({ type: 'broadcast', event: 'chat', payload: { name: myName_(), text: t } }); addMsg(myName_(), t); $('lv-in').value = ''; };
    $('lv-like').onclick = () => { V.ch.send({ type: 'broadcast', event: 'heart', payload: {} }); heart($('lv-hearts')); };
    if (S.liveUI) { try { S.liveUI('view', V); } catch (e) { console.warn(e); } }
  };
  function leaveView() {
    const v = V; if (!v) return; V = null; clearTimeout(v.wait);
    try { v.pc && v.pc.close(); } catch (e) { } try { sb.removeChannel(v.ch); } catch (e) { } v.el.remove(); document.body.classList.remove('in-call');
  }

  /* ================= "LIVE NOW" strip + notifications ================= */
  async function loadStrip() {
    if (!S.ok()) return;
    const feed = document.querySelector('#view-feed .topbar'); if (!feed) return;
    let box = $('live-strip'); if (!box) { box = document.createElement('div'); box.id = 'live-strip'; box.className = 'live-strip'; feed.after(box); }
    const since = new Date(Date.now() - 3600 * 1000).toISOString();
    try { sb.from('live_streams').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('host_id', S.uid()).eq('status', 'live').lt('started_at', since).then(() => { }); } catch (e) { }
    const { data, error } = await sb.from('live_streams').select('*').eq('status', 'live').gt('started_at', since).order('started_at', { ascending: false }).limit(20);
    if (error) { box.innerHTML = ''; return; }
    const rows = (data || []).filter(r => r.host_id !== S.uid() && !(S.blocks && (S.blocks.block.has(r.host_id) || S.blocks.mute.has(r.host_id))));
    try { await fetchProfiles(rows.map(r => r.host_id)); } catch (e) { }
    box.innerHTML = rows.length ? '<strong class="live-h"><span class="lv-badge">LIVE</span> now</strong>' + rows.map(r => { const p = (profById || {})[r.host_id] || {}; return '<button class="live-chip" data-id="' + r.id + '"><img src="' + esc(typeof avatarOf === 'function' ? avatarOf(p) : '/assets/logo.svg') + '" alt=""><span>@' + esc(p.username || 'user') + '</span></button>'; }).join('') : '';
    box.querySelectorAll('.live-chip').forEach(b => b.onclick = () => S.watchLive(rows.find(r => r.id === b.dataset.id)));
  }

  /* ================= LIVE & EXPLORE page (replaces "Watch") ================= */
  let hubTab = 'now', exTag = '', hubTimer = null;
  async function renderHub() {
    const pane = $('view-live'); if (!pane) return;
    pane.innerHTML = '<div class="topbar"><h2><i class="fa-solid fa-tower-broadcast"></i> Live &amp; Explore</h2><button class="btn" id="lh-go"><i class="fa-solid fa-circle-dot"></i> Go Live</button></div>' +
      '<div class="sx-tabs">' + [['now', '🔴 Live now'], ['explore', 'Explore'], ['trending', 'Trending']].map(t => '<button data-t="' + t[0] + '" class="' + (t[0] === hubTab ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div><div id="lh-body"></div>';
    $('lh-go').onclick = () => S.goLive();
    pane.querySelectorAll('.sx-tabs button').forEach(b => b.onclick = () => { hubTab = b.dataset.t; if (hubTab !== 'explore') exTag = ''; renderHub(); });
    const body = $('lh-body'); body.innerHTML = '<p class="muted-line">Loading…</p>';
    try { await ({ now: hubNow, explore: hubExplore, trending: hubTrending })[hubTab](body); } catch (e) { body.innerHTML = '<div class="empty-state">' + esc(S.err(e)) + '</div>'; }
    clearInterval(hubTimer); if (hubTab === 'now') hubTimer = setInterval(() => { const p2 = $('view-live'); if (!p2 || !p2.classList.contains('active') || hubTab !== 'now') { clearInterval(hubTimer); return; } hubNow($('lh-body')); }, 15000);
  }
  async function hubNow(body) {
    if (!body) return;
    const since = new Date(Date.now() - 3600 * 1000).toISOString();
    try { sb.from('live_streams').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('host_id', S.uid()).eq('status', 'live').lt('started_at', since).then(() => { }); } catch (e) { }
    const { data, error } = await sb.from('live_streams').select('*').eq('status', 'live').gt('started_at', since).order('started_at', { ascending: false }).limit(40); if (error) throw error;
    const rows = (data || []).filter(r => !(S.blocks && (S.blocks.block.has(r.host_id) || S.blocks.mute.has(r.host_id))));
    try { await fetchProfiles(rows.map(r => r.host_id)); } catch (e) { }
    body.innerHTML = rows.length ? '<div class="lh-grid">' + rows.map(r => { const p = (profById || {})[r.host_id] || {}; return '<div class="lh-card"><img src="' + esc(typeof avatarOf === 'function' ? avatarOf(p) : '/assets/logo.svg') + '" alt=""><span class="lv-badge">LIVE</span><strong>@' + esc(p.username || 'user') + '</strong><small>' + esc(r.title || 'Live now') + '</small><small>' + esc(S.ago(r.started_at)) + '</small><button class="btn" data-id="' + r.id + '">' + (r.host_id === S.uid() ? 'Your live' : 'Watch') + '</button></div>'; }).join('') + '</div>' : '<div class="empty-state"><i class="fa-solid fa-tower-broadcast" style="font-size:2rem;margin-bottom:8px"></i><p>Nobody is live right now.</p><p class="muted-line">Be the first — tap <strong>Go Live</strong>.</p></div>';
    body.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { const r = rows.find(x => x.id === b.dataset.id); if (r.host_id !== S.uid()) S.watchLive(r); });
  }
  async function hubExplore(body) {
    let q = sb.from('posts').select('*').eq('audience', 'public').eq('status', 'published').is('deleted_at', null).order('created_at', { ascending: false }).limit(60);
    if (exTag) q = q.contains('tags', [exTag]);
    const { data, error } = await q; if (error) throw error;
    const rows = (data || []).filter(p => !(S.blocks && (S.blocks.block.has(p.user_id) || S.blocks.mute.has(p.user_id))) && (!p.scheduled_at || Date.parse(p.scheduled_at) <= Date.now()));
    try { await fetchProfiles(rows.map(r => r.user_id)); } catch (e) { }
    body.innerHTML = (exTag ? '<p class="muted-line">Showing <strong>#' + esc(exTag) + '</strong> <button class="btn btn-secondary" id="ex-clear">Clear</button></p>' : '') +
      (rows.length ? '<div class="ex-grid">' + rows.map(p => { const o = (profById || {})[p.user_id] || {}; const dsv = S.pref('datasaver', false); return '<button class="ex-tile" data-id="' + p.id + '">' + (p.media_type === 'video' ? '<video src="' + esc(p.media_url) + '" muted playsinline preload="' + (dsv ? 'none' : 'metadata') + '"' + (p.cover_url ? ' poster="' + esc(p.cover_url) + '"' : '') + '></video><i class="fa-solid fa-play ex-play"></i>' : '<img loading="lazy" src="' + esc(p.media_url) + '" alt="">') + '<span class="ex-u">@' + esc(o.username || 'user') + '</span></button>'; }).join('') + '</div>' : '<div class="empty-state">No public posts yet.</div>');
    const c = $('ex-clear'); if (c) c.onclick = () => { exTag = ''; renderHub(); };
    body.querySelectorAll('.ex-tile').forEach(b => b.onclick = () => openExplore(rows.find(x => x.id === b.dataset.id)));
  }
  function openExplore(p) {
    const o = (profById || {})[p.user_id] || {}, un = o.username || 'user';
    const sh = S.sheet('@' + un, '<div class="ex-view">' + (p.media_type === 'video' ? '<video src="' + esc(p.media_url) + '" controls autoplay playsinline' + (p.cover_url ? ' poster="' + esc(p.cover_url) + '"' : '') + '></video>' : '<img src="' + esc(p.media_url) + '" alt="">') + '</div>' +
      (p.caption ? '<p style="margin:10px 0">' + esc(p.caption) + '</p>' : '') + ((p.tags || []).length ? '<p class="px-tags">' + p.tags.map(t => '<a href="#" data-tag="' + esc(t) + '">#' + esc(t) + '</a>').join(' ') + '</p>' : '') +
      '<div class="sx-actions" style="justify-content:flex-start"><button class="btn" data-a="p">View profile</button><button class="btn btn-secondary" data-a="m">⋯ More</button></div>', { cls: 'sx-wide' });
    sh.body.querySelectorAll('[data-tag]').forEach(a => a.onclick = e => { e.preventDefault(); sh.close(); exTag = a.dataset.tag; hubTab = 'explore'; renderHub(); });
    sh.body.querySelector('[data-a=p]').onclick = () => { sh.close(); openProfile(un); };
    sh.body.querySelector('[data-a=m]').onclick = () => S.openMenu({ title: 'Post options', type: p.kind === 'reel' ? 'reel' : p.media_type === 'video' ? 'video' : 'post', postId: p.id, userId: p.user_id, username: un, media: p.media_url, allowDownload: p.allow_download !== false, copy: location.origin + '/' + un });
    if (p.media_type === 'video') sb.rpc('record_video_view', { v: p.id }).then(() => { }, () => { });
  }
  async function hubTrending(body) {
    const { data, error } = await sb.from('posts').select('tags').eq('audience', 'public').eq('status', 'published').is('deleted_at', null).order('created_at', { ascending: false }).limit(300); if (error) throw error;
    const n = {}; (data || []).forEach(p => (p.tags || []).forEach(t => { n[t] = (n[t] || 0) + 1; }));
    const top = Object.keys(n).sort((a, b) => n[b] - n[a]).slice(0, 30);
    body.innerHTML = top.length ? '<div class="st-chips tr-chips">' + top.map(t => '<button data-t="' + esc(t) + '">#' + esc(t) + ' <small>' + n[t] + '</small></button>').join('') + '</div>' : '<div class="empty-state">No hashtags yet. Add #hashtags to your posts.</div>';
    body.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { exTag = b.dataset.t; hubTab = 'explore'; renderHub(); });
  }
  const _sw = switchView; switchView = function (v) { const r = _sw.apply(this, arguments); if (v === 'feed') setTimeout(loadStrip, 200); if (v === 'live') renderHub(); return r; };
  const _after = S.afterBoot;
  S.afterBoot = function () {
    if (_after) _after(); loadStrip();
    try {
      sb.channel('socio-live-list-' + S.uid()).on('postgres_changes', { event: '*', schema: 'public', table: 'live_streams' }, async pl => {
        loadStrip(); const r = pl.new; if (pl.eventType !== 'INSERT' || !r || r.host_id === S.uid()) return;
        if (S.us.notif && S.us.notif.live === false) return; if (S.blocks && (S.blocks.block.has(r.host_id) || S.blocks.mute.has(r.host_id))) return;
        const following = (appData.following || []); try { await fetchProfiles([r.host_id]); } catch (e) { } const p = (profById || {})[r.host_id]; if (!p || !following.some(u => u.toLowerCase() === p.username.toLowerCase())) return;
        if (!S.inQuiet()) say('🔴 @' + p.username + ' is live now — tap the LIVE chip on Home to watch'); try { addNotification('live', '@' + p.username + ' is live now'); } catch (e) { }
      }).subscribe();
    } catch (e) { }
  };
  S.liveActive = () => !!(H || V);
  S.liveCtx = () => ({ H, V });
  S.liveAddMsg = addMsg;
  S.liveLeave = leaveView;
})();
