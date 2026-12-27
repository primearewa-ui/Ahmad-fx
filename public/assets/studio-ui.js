/* =====================================================================
   Socio Studio — UI: Create chooser · Editor · Drafts · Publish
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Socio, SE = window.SocioStudio, $ = S.$, esc = S.esc, say = S.say;
  const fmt = s => { s = Math.max(0, s || 0); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') + '.' + String(Math.floor((s % 1) * 10)); };
  const snap = st => JSON.stringify(st, (k, v) => (k === '_box' ? undefined : v));
  const EMOJI = {
    'Smileys': '😀😃😄😁😆😅😂🤣😊😇🙂😉😍🥰😘😋😎🤩🥳😏😴🤔🤫😮😢😭😡🤯🥺😱🤗🙄', 'Hearts': '❤️🧡💛💚💙💜🖤🤍💖💗💓💞💕💘💝❣️💔🔥✨⭐🌟💫',
    'Fun': '🎉🎊🎈🎁🏆🥇🎯🎮🎧🎤🎬📸🎸🥁🚀🛸💎👑💯✅❌⚡💥', 'Nature': '🌈☀️🌙⭐☁️🌊🔥🌸🌻🌹🍀🌴🌵🍄🐶🐱🦁🐼🦋🐝🐢🐬',
    'Food': '🍕🍔🍟🌮🍣🍜🍩🍪🎂🍫🍿🍉🍓🍒🥑☕🧋🍹🍺', 'Symbols': '➡️⬅️⬆️⬇️🔔📍📌💬🗣️👀🙏👍👏🙌💪🤝✌️🤙',
    'Gestures': '👍👎👌🤌✌️🤞🤟🤘🤙👋🤚✋🖖👏🙌🫶🙏💪💅👀🧠',
    'Faces+': '🥹🥲🤩🥳🥸😎🤓🧐🫡🫠🤯😱🥶🥵😈👿💀☠️🤡👻👽👾🤖🎃',
    'Animals': '🐶🐱🐭🐹🐰🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🙈🐔🐧🦄🐝🦋🐢🐍🐙🦀🐬🐳🦈🐘🦒',
    'Party': '🎉🎊🎈🎁🏆🥇🎯🎮🎲🎵🎶🎤🎧🎸🎬📸💯🚀👑💎🔔🎂🍾🥂',
    'Travel': '🚗🏎️🚕🚌🚲🛵✈️🚁🚀🛸⛵🚢🏠🏖️🏔️🌋🗽🗼🎡🎢🌍🌙☀️🌈',
    'Sports': '⚽🏀🏈⚾🎾🏐🏉🎱🏓🏸🥊🥋⛳🏹🛹🏂🏄🚴🏊🏋️🤸🧘',
    'Weather': '☀️⛅☁️🌧️⛈️❄️☃️🌈🌊🔥💧🌪️🌸🌻🌺🍀🍁🍄🌴🌵✨⭐🌟💫⚡',
  };
  const split = s => (window.Intl && Intl.Segmenter) ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map(x => x.segment) : Array.from(s);

  /* ---------- drafts (this device) ---------- */
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open('socio-studio', 1); r.onupgradeneeded = () => r.result.createObjectStore('drafts', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const dPut = async d => { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('drafts', 'readwrite'); tx.objectStore('drafts').put(d); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); };
  const dAll = async () => { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction('drafts').objectStore('drafts').getAll(); q.onsuccess = () => res((q.result || []).filter(d => d.uid === S.uid()).sort((a, b) => b.updated - a.updated)); q.onerror = () => rej(q.error); }); };
  const dDel = async id => { const db = await idb(); return new Promise(res => { const tx = db.transaction('drafts', 'readwrite'); tx.objectStore('drafts').delete(id); tx.oncomplete = res; tx.onerror = res; }); };

  /* =====================================================================
     CREATE CHOOSER
     ===================================================================== */
  S.openStudio = async function (mode) {
    if (!S.ok()) { say('Log in first.'); return; }
    if (!S.requireNotBanned()) return;
    if (mode === 'drafts') return showDrafts();
    let n = 0; try { n = (await dAll()).length; } catch (e) { }
    const sh = S.sheet('Create', '<div class="cr-grid">' +
      '<button data-k="post-image"><i class="fa-regular fa-image"></i><strong>Photo</strong><small>Edit &amp; share a photo</small></button>' +
      '<button data-k="post-video"><i class="fa-solid fa-video"></i><strong>Video</strong><small>Trim, filters, music…</small></button>' +
      '<button data-k="reel"><i class="fa-solid fa-clapperboard"></i><strong>Reel</strong><small>Vertical 9:16, up to 90 s</small></button>' +
      '<button data-k="live"><i class="fa-solid fa-tower-broadcast"></i><strong>Go Live</strong><small>Stream to your followers</small></button>' +
      '<button data-k="story"><i class="fa-solid fa-circle-plus"></i><strong>Story</strong><small>Disappears after 2 days</small></button>' +
      '<button data-k="drafts"><i class="fa-solid fa-file-pen"></i><strong>Drafts</strong><small>' + n + ' saved on this device</small></button></div>' +
      '<p class="muted-line" style="margin-top:12px">Only post media you have the rights to. See the <a href="#" onclick="Socio.legal(\'terms\');return false">Terms</a>.</p>' +
      '<p class="muted-line" style="margin-top:6px"><a href="#" id="cr-url">Post from a media link instead</a></p>', { cls: 'sx-small' });
    const pick = (accept, kind) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => { const f = i.files && i.files[0]; if (f) { sh.close(); openEditor({ file: f, kind }); } }; i.click(); };
    sh.body.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      const k = b.dataset.k;
      if (k === 'post-image') pick('image/*', 'post'); else if (k === 'post-video') pick('video/*', 'post'); else if (k === 'reel') pick('video/*', 'reel');
      else if (k === 'live') { sh.close(); if (S.goLive) S.goLive(); else say('Live is not available.'); }
      else if (k === 'story') { sh.close(); openStoryComposer(); } else if (k === 'drafts') { sh.close(); showDrafts(); }
    });
    $('cr-url').onclick = async e => { e.preventDefault(); const v = await S.ask({ title: 'Post from a link', fields: [{ id: 'u', label: 'Image or video URL', type: 'url', required: true, max: 800 }], ok: 'Continue' }); if (!v) return; sh.close(); const u = S.safeUrl(v.u); if (!u) { say('That doesn’t look like a web link.'); return; } publishSheet({ urlOnly: u, type: /\.(mp4|webm|ogg|mov|m4v)(\?|$)/i.test(u) ? 'video' : 'image', st: SE.defaultState('image', 'post') }); };
  };
  const _om = openModal;
  openModal = function (id) { if (id === 'create-post-modal') { S.openStudio(); return; } return _om.apply(this, arguments); };

  async function showDrafts() {
    const list = await dAll();
    const sh = S.sheet('Drafts', list.length ? '<div class="dr-list">' + list.map(d => '<div class="hub-card dev dr-row" data-id="' + d.id + '"><img src="' + esc(d.thumb || '/assets/logo.svg') + '" alt=""><div style="flex:1;min-width:0"><strong>' + esc(d.kind === 'reel' ? 'Reel draft' : d.type === 'video' ? 'Video draft' : 'Photo draft') + '</strong><small>Edited ' + esc(S.ago(d.updated)) + (d.meta && d.meta.caption ? ' · ' + esc(d.meta.caption.slice(0, 40)) : '') + '</small></div><button class="btn" data-a="open">Continue</button><button class="btn danger-btn" data-a="del">Delete</button></div>').join('') + '</div>' : '<div class="empty-state">No drafts yet. Tap “Save draft” while editing.</div>', { cls: 'sx-wide' });
    sh.body.querySelectorAll('.dr-row').forEach(r => { const d = list.find(x => x.id === r.dataset.id); r.querySelector('[data-a=open]').onclick = () => { sh.close(); openEditor({ file: d.file, kind: d.kind, draft: d }); }; r.querySelector('[data-a=del]').onclick = async () => { await dDel(d.id); r.remove(); }; });
  }

  /* =====================================================================
     EDITOR
     ===================================================================== */
  function openEditor(o) {
    const file = o.file, draft = o.draft, kind = o.kind || 'post', type = file.type.startsWith('video/') ? 'video' : 'image';
    if (type === 'image' && kind === 'reel') { say('A Reel must be a video.'); return; }
    if (file.size > 400 * 1024 * 1024) { say('That file is very large. Choose one under 400 MB.'); return; }
    const P = { id: draft ? draft.id : 'dr' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), file, type, kind, url: URL.createObjectURL(file), st: draft ? Object.assign(SE.defaultState(type, kind), draft.state) : SE.defaultState(type, kind), hist: [], redo: [], sel: null, tool: type === 'video' ? 'trim' : 'crop', meta: draft ? (draft.meta || {}) : {}, dirty: false, compare: false, customMusic: null, cut: null, coverFile: null, closed: false };
    P.st.cutout = false;
    const root = document.createElement('div'); root.className = 'studio'; root.dataset.sticky = '1';
    root.innerHTML = '<div class="st-top"><button class="st-ic" id="st-close" title="Close"><i class="fa-solid fa-xmark"></i></button><div class="st-ttl">' + (kind === 'reel' ? 'Reel' : type === 'video' ? 'Video' : 'Photo') + ' · Socio Studio</div>' +
      '<button class="st-ic" id="st-undo" title="Undo"><i class="fa-solid fa-rotate-left"></i></button><button class="st-ic" id="st-redo" title="Redo"><i class="fa-solid fa-rotate-right"></i></button>' +
      '<button class="st-ic" id="st-cmp" title="Hold to compare with the original"><i class="fa-solid fa-circle-half-stroke"></i></button><button class="st-ic" id="st-draft" title="Save draft"><i class="fa-regular fa-floppy-disk"></i></button><button class="btn" id="st-next">Next <i class="fa-solid fa-arrow-right"></i></button></div>' +
      '<div class="st-stage"><canvas id="st-cv"></canvas><div class="st-load" id="st-load">Loading…</div></div>' +
      (type === 'video' ? '<div class="st-play"><button class="st-ic" id="st-pp"><i class="fa-solid fa-play"></i></button><input type="range" id="st-seek" min="0" max="1000" value="0"><span id="st-time">0:00.0</span></div>' : '') +
      '<div class="st-tools" id="st-tools"></div><div class="st-panel" id="st-panel"></div>';
    document.body.appendChild(root); document.body.classList.add('studio-open');
    const q = id => root.querySelector('#' + id), cv = q('st-cv'), ctx = cv.getContext('2d');
    let el, raf = 0, cutCanvas = null, audio = null, lastSave = 0;

    const TOOLS = type === 'video'
      ? [['trim', 'fa-scissors', 'Trim'], ['crop', 'fa-crop-simple', 'Crop'], ['filters', 'fa-wand-magic-sparkles', 'Filters'], ['adjust', 'fa-sliders', 'Adjust'], ['speed', 'fa-gauge-high', 'Speed'], ['music', 'fa-music', 'Music'], ['audio', 'fa-volume-high', 'Volume'], ['text', 'fa-font', 'Text'], ['stickers', 'fa-face-smile', 'Stickers'], ['subs', 'fa-closed-captioning', 'Subtitles'], ['trans', 'fa-shuffle', 'Transitions'], ['cover', 'fa-image', 'Cover'], ['tpl', 'fa-table-cells-large', 'Templates']]
      : [['crop', 'fa-crop-simple', 'Crop'], ['filters', 'fa-wand-magic-sparkles', 'Filters'], ['adjust', 'fa-sliders', 'Adjust'], ['fx', 'fa-droplet', 'Effects'], ['text', 'fa-font', 'Text'], ['stickers', 'fa-face-smile', 'Stickers'], ['draw', 'fa-paintbrush', 'Draw'], ['tpl', 'fa-table-cells-large', 'Templates']];
    q('st-tools').innerHTML = TOOLS.map(t => '<button data-t="' + t[0] + '"><i class="fa-solid ' + t[1] + '"></i><span>' + t[2] + '</span></button>').join('');
    q('st-tools').querySelectorAll('button').forEach(b => b.onclick = () => setTool(b.dataset.t));

    /* ----- source ----- */
    const srcEl = () => (P.st.cutout && cutCanvas) ? cutCanvas : el;
    const ready = () => { q('st-load').style.display = 'none'; sizeCanvas(); if (type === 'video') { if (!P.st.trimEnd || P.st.trimEnd > el.duration) P.st.trimEnd = el.duration; el.currentTime = P.st.trimStart || 0; } baseSnap(); setTool(P.tool); loop(); };
    if (type === 'video') { el = document.createElement('video'); el.src = P.url; el.playsInline = true; el.preload = 'auto'; el.loop = false; el.onloadedmetadata = () => { el.onseeked = null; ready(); }; el.onerror = () => { say('Could not open that video. Try an MP4 file.'); closeEditor(true); }; }
    else { el = new Image(); el.onload = ready; el.onerror = () => { say('Could not open that image.'); closeEditor(true); }; el.src = P.url; }
    function sizeCanvas() { const [sw, sh] = SE.srcDims(el), [W, H] = SE.outSize(P.st, sw, sh), k = Math.min(1, 720 / Math.max(W, H)); const w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } }
    function frame() {
      sizeCanvas(); const t = type === 'video' ? el.currentTime : 0;
      SE.draw(ctx, cv.width, cv.height, srcEl(), P.st, t, { original: P.compare });
      if (P.sel && P.tool === 'text') { const L = P.st.texts.find(x => x.id === P.sel); if (L && L._box) { ctx.save(); ctx.strokeStyle = '#fff'; ctx.setLineDash([6, 4]); ctx.lineWidth = 2; ctx.strokeRect(L._box.x, L._box.y, L._box.w, L._box.h); ctx.restore(); } }
    }
    function loop() {
      if (P.closed) return;
      if (type === 'video') {
        const st = P.st, end = st.trimEnd || el.duration;
        const cut = (st.cuts || []).find(k => el.currentTime >= k.a && el.currentTime < k.b); if (cut && !el.paused) el.currentTime = Math.min(cut.b, end);
        if (!el.paused && el.currentTime >= end - 0.03) { el.currentTime = st.trimStart || 0; if (audio) audio.currentTime = st.musicStart || 0; }
        const sk = q('st-seek'); if (sk && document.activeElement !== sk) sk.value = Math.round(el.currentTime / Math.max(0.1, el.duration) * 1000); q('st-time').textContent = fmt(el.currentTime) + ' / ' + fmt(el.duration);
        el.volume = st.muted ? 0 : Math.min(1, st.volume / 100); el.playbackRate = st.speed || 1;
        if (audio) { audio.volume = Math.min(1, (st.musicVol || 60) / 100); }
      }
      frame(); raf = requestAnimationFrame(loop);
      if (P.dirty && Date.now() - lastSave > 7000) autosave();
    }

    /* ----- history ----- */
    function baseSnap() { P.hist = [snap(P.st)]; refreshHist(); }
    function commit() { const s = snap(P.st); if (P.hist[P.hist.length - 1] === s) return; P.hist.push(s); if (P.hist.length > 60) P.hist.shift(); P.redo = []; P.dirty = true; refreshHist(); }
    function applySnap(s) { P.st = Object.assign(SE.defaultState(type, kind), JSON.parse(s)); P.dirty = true; syncMusic(); refreshHist(); renderPanel(); }
    function refreshHist() { q('st-undo').disabled = P.hist.length < 2; q('st-redo').disabled = !P.redo.length; }
    q('st-undo').onclick = () => { if (P.hist.length < 2) return; P.redo.push(P.hist.pop()); applySnap(P.hist[P.hist.length - 1]); };
    q('st-redo').onclick = () => { if (!P.redo.length) return; const s = P.redo.pop(); P.hist.push(s); applySnap(s); };
    const cmp = on => { P.compare = on; q('st-cmp').classList.toggle('on', on); };
    ['pointerdown'].forEach(e => q('st-cmp').addEventListener(e, () => cmp(true))); ['pointerup', 'pointerleave', 'pointercancel'].forEach(e => q('st-cmp').addEventListener(e, () => cmp(false)));

    /* ----- playback ----- */
    if (type === 'video') {
      q('st-pp').onclick = () => { if (el.paused) { if (el.currentTime >= (P.st.trimEnd || el.duration) - 0.05) el.currentTime = P.st.trimStart || 0; el.play().catch(() => { }); if (audio) { audio.currentTime = (P.st.musicStart || 0) + Math.max(0, el.currentTime - (P.st.trimStart || 0)) / (P.st.speed || 1); audio.play().catch(() => { }); } } else { el.pause(); if (audio) audio.pause(); } };
      el.addEventListener('play', () => { q('st-pp').innerHTML = '<i class="fa-solid fa-pause"></i>'; }); el.addEventListener('pause', () => { q('st-pp').innerHTML = '<i class="fa-solid fa-play"></i>'; });
      q('st-seek').oninput = e => { el.currentTime = el.duration * e.target.value / 1000; };
    }
    async function syncMusic() {
      if (audio) { audio.pause(); audio = null; } const m = P.st.music; if (!m) return;
      try { let url; if (m.id === 'custom') url = P.customMusic && P.customMusic.url; else { say('Generating music…'); url = (await SE.makeTrack(m.id)).url; } if (!url) return; audio = new Audio(url); audio.loop = true; audio.volume = Math.min(1, P.st.musicVol / 100); if (type === 'video' && !el.paused) audio.play().catch(() => { }); } catch (e) { say(e.message || 'Could not load the music.'); }
    }
    if (P.st.music && P.st.music.id !== 'custom') syncMusic();

    /* ----- canvas interaction: drag text, pan crop, brush ----- */
    const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    let drag = null;
    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture(e.pointerId); const [x, y] = pt(e);
      if (P.tool === 'draw') { const s = { color: P.brush.color, size: P.brush.size, pts: [[x, y]] }; P.st.strokes.push(s); drag = { m: 'draw', s }; return; }
      const px = x * cv.width, py = y * cv.height;
      const hit = [...P.st.texts].reverse().find(L => L._box && px >= L._box.x && px <= L._box.x + L._box.w && py >= L._box.y && py <= L._box.y + L._box.h);
      if (hit) { P.sel = hit.id; if (P.tool !== 'text') setTool('text'); else renderPanel(); drag = { m: 'text', L: hit, dx: x - (hit.x == null ? .5 : hit.x), dy: y - (hit.y == null ? .5 : hit.y) }; return; }
      if (P.tool === 'crop') drag = { m: 'pan', x, y, px: P.st.panX, py: P.st.panY };
    });
    cv.addEventListener('pointermove', e => {
      if (!drag) return; const [x, y] = pt(e);
      if (drag.m === 'draw') drag.s.pts.push([x, y]); else if (drag.m === 'text') { drag.L.x = Math.min(1, Math.max(0, x - drag.dx)); drag.L.y = Math.min(1, Math.max(0, y - drag.dy)); }
      else if (drag.m === 'pan') { P.st.panX = Math.max(-1, Math.min(1, drag.px - (x - drag.x) * 2.2)); P.st.panY = Math.max(-1, Math.min(1, drag.py - (y - drag.y) * 2.2)); }
    });
    const endDrag = () => { if (drag) { drag = null; commit(); if (P.tool === 'crop') renderPanel(); } };
    cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);

    /* ----- panels ----- */
    const rng = (id, label, min, max, val, step, unit) => '<label class="st-rng"><span>' + label + ' <b id="' + id + '-v">' + val + (unit || '') + '</b></span><input type="range" id="' + id + '" min="' + min + '" max="' + max + '" step="' + (step || 1) + '" value="' + val + '"></label>';
    const chips = (items, cur, attr) => '<div class="st-chips">' + items.map(i => '<button type="button" class="' + (String(i[0]) === String(cur) ? 'on' : '') + '" data-' + attr + '="' + esc(i[0]) + '">' + esc(i[1]) + '</button>').join('') + '</div>';
    const pn = () => q('st-panel');
    function bind(id, key, o2) { o2 = o2 || {}; const r = q(id); if (!r) return; r.oninput = () => { const v = Number(r.value); P.st[key] = v; const l = q(id + '-v'); if (l) l.textContent = (o2.fmt ? o2.fmt(v) : v) + (o2.unit || ''); if (o2.on) o2.on(v); }; r.onchange = () => commit(); }
    function setTool(t) { P.tool = t; q('st-tools').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); cv.style.cursor = t === 'draw' ? 'crosshair' : 'default'; renderPanel(); const on = q('st-tools').querySelector('.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' }); }
    P.brush = { color: '#ff2d55', size: 8 };
    const dur = () => (el && el.duration) || 0;

    function renderPanel() {
      const p = pn(), st = P.st; if (!p) return;
      const T = P.tool;
      if (T === 'trim') {
        p.innerHTML = '<p class="muted-line">Drag the sliders to choose the part of the video to keep.' + (kind === 'reel' ? ' Reels can be up to 90 seconds.' : '') + '</p>' +
          rng('tr-a', 'Start', 0, dur().toFixed(1), (st.trimStart || 0).toFixed(1), 0.1, 's') + rng('tr-b', 'End', 0, dur().toFixed(1), (st.trimEnd || dur()).toFixed(1), 0.1, 's') +
          '<div class="st-row"><button class="btn btn-secondary" id="tr-sa">Start = playhead</button><button class="btn btn-secondary" id="tr-sb">End = playhead</button></div>' +
          '<h4 class="st-h">Cut out a section</h4><div class="st-row"><input id="cu-a" class="form-control" type="number" step="0.1" min="0" placeholder="from (s)"><input id="cu-b" class="form-control" type="number" step="0.1" min="0" placeholder="to (s)"><button class="btn btn-secondary" id="cu-ph">Use playhead</button><button class="btn" id="cu-add">Cut</button></div>' +
          '<div id="cu-list">' + (st.cuts || []).map((k, i) => '<span class="st-tag">' + fmt(k.a) + ' → ' + fmt(k.b) + ' <button data-i="' + i + '">×</button></span>').join('') + '</div><p class="muted-line">Result length: <strong>' + SE.outDuration(st, dur()).toFixed(1) + ' s</strong></p>';
        const a = q('tr-a'), b = q('tr-b');
        a.oninput = () => { st.trimStart = Math.min(Number(a.value), (st.trimEnd || dur()) - 0.3); q('tr-a-v').textContent = st.trimStart.toFixed(1) + 's'; el.currentTime = st.trimStart; }; a.onchange = () => { renderPanel(); commit(); };
        b.oninput = () => { st.trimEnd = Math.max(Number(b.value), (st.trimStart || 0) + 0.3); q('tr-b-v').textContent = st.trimEnd.toFixed(1) + 's'; el.currentTime = Math.max(st.trimStart || 0, st.trimEnd - 0.3); }; b.onchange = () => { renderPanel(); commit(); };
        q('tr-sa').onclick = () => { st.trimStart = Math.min(el.currentTime, (st.trimEnd || dur()) - 0.3); commit(); renderPanel(); };
        q('tr-sb').onclick = () => { st.trimEnd = Math.max(el.currentTime, (st.trimStart || 0) + 0.3); commit(); renderPanel(); };
        q('cu-ph').onclick = () => { if (!q('cu-a').value) q('cu-a').value = el.currentTime.toFixed(1); else q('cu-b').value = el.currentTime.toFixed(1); };
        q('cu-add').onclick = () => { const x = parseFloat(q('cu-a').value), y = parseFloat(q('cu-b').value); if (!(x >= 0) || !(y > x)) { say('Enter a start and a later end for the cut.'); return; } st.cuts = (st.cuts || []).concat([{ a: x, b: Math.min(y, dur()) }]); commit(); renderPanel(); };
        q('cu-list').querySelectorAll('button').forEach(bt => bt.onclick = () => { st.cuts.splice(Number(bt.dataset.i), 1); commit(); renderPanel(); });
      } else if (T === 'crop') {
        p.innerHTML = (kind === 'reel' ? '<p class="muted-line">Reels are 9:16. Drag the picture to choose what stays in frame.</p>' : '<h4 class="st-h">Shape</h4>' + chips(SE.ASPECTS.map(a => [a[2], a[1]]), st.aspect, 'asp')) +
          rng('cr-z', 'Zoom', 1, 3, st.zoom.toFixed(2), 0.01, '×') + rng('cr-x', 'Move left / right', -1, 1, st.panX.toFixed(2), 0.01) + rng('cr-y', 'Move up / down', -1, 1, st.panY.toFixed(2), 0.01) +
          '<div class="st-row"><button class="btn btn-secondary" id="cr-l"><i class="fa-solid fa-rotate-left"></i> Rotate</button><button class="btn btn-secondary" id="cr-r"><i class="fa-solid fa-rotate-right"></i> Rotate</button><button class="btn btn-secondary" id="cr-f"><i class="fa-solid fa-arrows-left-right"></i> Flip</button></div>' +
          (type === 'image' ? '<h4 class="st-h">Resize (longest side)</h4>' + chips([[720, '720 px'], [1080, '1080 px'], [1440, '1440 px'], [2560, 'Large']], st.maxSide, 'ms') : '');
        bind('cr-z', 'zoom', { unit: '×' }); bind('cr-x', 'panX'); bind('cr-y', 'panY');
        p.querySelectorAll('[data-asp]').forEach(b => b.onclick = () => { st.aspect = Number(b.dataset.asp); commit(); renderPanel(); });
        p.querySelectorAll('[data-ms]').forEach(b => b.onclick = () => { st.maxSide = Number(b.dataset.ms); commit(); renderPanel(); });
        q('cr-l').onclick = () => { st.rotate = (st.rotate + 270) % 360; commit(); }; q('cr-r').onclick = () => { st.rotate = (st.rotate + 90) % 360; commit(); }; q('cr-f').onclick = () => { st.flip = !st.flip; commit(); };
      } else if (T === 'filters') {
        p.innerHTML = '<div class="st-filters">' + Object.keys(SE.FILTERS).map(k => '<button type="button" data-f="' + k + '" class="' + (st.filter === k ? 'on' : '') + '"><canvas width="64" height="64"></canvas><span>' + SE.FILTERS[k][0] + '</span></button>').join('') + '</div>';
        p.querySelectorAll('[data-f]').forEach(b => { const c = b.querySelector('canvas'), x = c.getContext('2d'); try { if ('filter' in x) x.filter = SE.FILTERS[b.dataset.f][1] || 'none'; const [sw, sh] = SE.srcDims(el), k = Math.max(64 / sw, 64 / sh); x.drawImage(el, (64 - sw * k) / 2, (64 - sh * k) / 2, sw * k, sh * k); } catch (e) { } b.onclick = () => { st.filter = b.dataset.f; commit(); renderPanel(); }; });
        if (!('filter' in ctx)) p.insertAdjacentHTML('beforeend', '<p class="muted-line">This browser can’t preview filters. Try Chrome, Edge or Firefox.</p>');
      } else if (T === 'adjust') {
        p.innerHTML = rng('ad-b', 'Brightness', 0, 200, st.brightness, 1, '%') + rng('ad-c', 'Contrast', 0, 200, st.contrast, 1, '%') + rng('ad-s', 'Saturation', 0, 200, st.saturation, 1, '%') + '<div class="st-row"><button class="btn btn-secondary" id="ad-r">Reset</button></div>';
        bind('ad-b', 'brightness', { unit: '%' }); bind('ad-c', 'contrast', { unit: '%' }); bind('ad-s', 'saturation', { unit: '%' });
        q('ad-r').onclick = () => { st.brightness = st.contrast = st.saturation = 100; commit(); renderPanel(); };
      } else if (T === 'speed') {
        p.innerHTML = '<h4 class="st-h">Playback speed</h4>' + chips([[0.25, '0.25×'], [0.5, '0.5×'], [1, '1×'], [1.5, '1.5×'], [2, '2×'], [3, '3×']], st.speed, 'sp') + '<p class="muted-line">Result length: <strong>' + SE.outDuration(st, dur()).toFixed(1) + ' s</strong></p>';
        p.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => { st.speed = Number(b.dataset.sp); commit(); renderPanel(); });
      } else if (T === 'music') {
        p.innerHTML = '<h4 class="st-h">Music library</h4><p class="muted-line">Free tracks made on your device — safe to use. Or add your own (you must have the rights).</p><div class="st-music">' +
          SE.MUSIC.map(m => '<div class="st-mrow ' + (st.music && st.music.id === m.id ? 'on' : '') + '"><span><i class="fa-solid fa-music"></i> ' + esc(m.name) + '</span><button data-pv="' + m.id + '" class="btn btn-secondary">Preview</button><button data-use="' + m.id + '" class="btn">' + (st.music && st.music.id === m.id ? 'Selected' : 'Use') + '</button></div>').join('') +
          (P.customMusic ? '<div class="st-mrow ' + (st.music && st.music.id === 'custom' ? 'on' : '') + '"><span><i class="fa-solid fa-file-audio"></i> ' + esc(P.customMusic.name) + '</span><button data-use="custom" class="btn">Use</button></div>' : '') + '</div>' +
          '<div class="st-row"><label class="btn btn-secondary">Browse songs from my device<input type="file" id="mu-file" accept="audio/*" hidden></label><button class="btn btn-secondary" id="mu-lib" type="button"><i class="fa-solid fa-globe"></i> Socio library</button>' + (st.music ? '<button class="btn danger-btn" id="mu-off">Remove music</button>' : '') + '</div>' +
          (st.music ? rng('mu-v', 'Music volume', 0, 100, st.musicVol, 1, '%') + rng('mu-s', 'Start music at', 0, 30, st.musicStart, 1, 's') : '');
        let prev = null; p.querySelectorAll('[data-pv]').forEach(b => b.onclick = async () => { try { if (prev) { prev.pause(); prev = null; } const t = await SE.makeTrack(b.dataset.pv); prev = new Audio(t.url); prev.volume = .7; prev.play(); setTimeout(() => prev && prev.pause(), 8000); } catch (e) { say(e.message); } });
        p.querySelectorAll('[data-use]').forEach(b => b.onclick = async () => { st.music = { id: b.dataset.use, name: b.dataset.use === 'custom' ? P.customMusic.name : SE.MUSIC.find(m => m.id === b.dataset.use).name }; await syncMusic(); commit(); renderPanel(); });
        q('mu-file').onchange = e => { const f = e.target.files[0]; if (!f) return; P.customMusic = { url: URL.createObjectURL(f), blob: f, name: f.name.slice(0, 40) }; st.music = { id: 'custom', name: P.customMusic.name }; syncMusic(); commit(); renderPanel(); };
        const lib = q('mu-lib'); if (lib) lib.onclick = async () => { if (!S.pickMusic) { say('Music library is not available.'); return; } const m = await S.pickMusic(); if (!m) return; P.customMusic = m; st.music = { id: 'custom', name: m.name }; syncMusic(); commit(); renderPanel(); };
        const off = q('mu-off'); if (off) off.onclick = () => { st.music = null; syncMusic(); commit(); renderPanel(); };
        if (st.music) { bind('mu-v', 'musicVol', { unit: '%' }); bind('mu-s', 'musicStart', { unit: 's' }); }
      } else if (T === 'audio') {
        p.innerHTML = rng('au-v', 'Video volume', 0, 100, st.volume, 1, '%') + '<label class="setting-row"><span><strong>Mute original sound</strong></span><input type="checkbox" id="au-m"' + (st.muted ? ' checked' : '') + '></label>';
        bind('au-v', 'volume', { unit: '%' }); q('au-m').onchange = e => { st.muted = e.target.checked; commit(); };
      } else if (T === 'text') textPanel(p);
      else if (T === 'stickers') {
        const cats = Object.keys(EMOJI); P.emo = P.emo || cats[0];
        p.innerHTML = '<div class="st-chips">' + cats.map(c => '<button data-c="' + c + '" class="' + (c === P.emo ? 'on' : '') + '">' + c + '</button>').join('') + '</div><div class="st-emoji">' + split(EMOJI[P.emo]).map(e => '<button data-e="' + e + '">' + e + '</button>').join('') + '</div>' +
          '<div class="st-row"><label class="btn btn-secondary">Add my own sticker (PNG)<input type="file" id="sk-file" accept="image/png,image/webp,image/gif" hidden></label></div><p class="muted-line">Tap an emoji to add it, then drag it on the picture. Select it in the Text tab to resize or rotate.</p>';
        p.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { P.emo = b.dataset.c; renderPanel(); });
        p.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { addLayer({ text: b.dataset.e, size: 14, emoji: true, shadow: false }); say('Added — drag it into place'); });
        q('sk-file').onchange = () => say('Custom image stickers: add the PNG as a Photo post overlay in a later update. Emoji stickers are available now.');
      } else if (T === 'subs') {
        p.innerHTML = '<h4 class="st-h">Add subtitle</h4><input id="sb-t" class="form-control" maxlength="140" placeholder="Subtitle text"><div class="st-row"><input id="sb-a" class="form-control" type="number" step="0.1" min="0" value="' + el.currentTime.toFixed(1) + '"><span>to</span><input id="sb-b" class="form-control" type="number" step="0.1" min="0" value="' + Math.min(dur(), el.currentTime + 2).toFixed(1) + '"><button class="btn" id="sb-add">Add</button></div>' +
          '<details><summary>Import subtitles (SRT)</summary><textarea id="sb-srt" class="form-control" rows="4" placeholder="1\n00:00:01,000 --> 00:00:03,000\nHello!"></textarea><button class="btn btn-secondary" id="sb-imp" style="margin-top:6px">Import</button></details>' +
          '<div id="sb-list">' + st.subs.map((s, i) => '<div class="st-sub"><span>' + fmt(s.from) + '–' + fmt(s.to) + '</span><em>' + esc(s.text) + '</em><button data-i="' + i + '">×</button></div>').join('') + '</div>';
        q('sb-add').onclick = () => { const t = q('sb-t').value.trim(), a = parseFloat(q('sb-a').value), b = parseFloat(q('sb-b').value); if (!t || !(b > a)) { say('Type the text and a valid time range.'); return; } st.subs.push({ from: a, to: b, text: t }); st.subs.sort((x, y) => x.from - y.from); commit(); renderPanel(); };
        q('sb-imp').onclick = () => { const r = SE.parseSRT(q('sb-srt').value); if (!r.length) { say('No subtitles found. Use the SRT format.'); return; } st.subs = st.subs.concat(r).sort((x, y) => x.from - y.from); commit(); renderPanel(); };
        q('sb-list').querySelectorAll('button').forEach(b => b.onclick = () => { st.subs.splice(Number(b.dataset.i), 1); commit(); renderPanel(); });
      } else if (T === 'trans') {
        p.innerHTML = '<h4 class="st-h">Transition at the start and end</h4>' + chips(SE.TRANSITIONS, st.transition, 'tr') + '<p class="muted-line">Plays at the beginning and the end of your clip. Press play to preview.</p>';
        p.querySelectorAll('[data-tr]').forEach(b => b.onclick = () => { st.transition = b.dataset.tr; el.currentTime = st.trimStart || 0; commit(); renderPanel(); });
      } else if (T === 'cover') {
        p.innerHTML = '<p class="muted-line">Pick the frame people see before they play the video.</p>' + rng('cv-t', 'Cover frame', 0, dur().toFixed(1), (st.cover || 0).toFixed(1), 0.1, 's') +
          '<div class="st-row"><button class="btn btn-secondary" id="cv-ph">Use current frame</button><label class="btn btn-secondary">Upload an image<input type="file" id="cv-file" accept="image/*" hidden></label>' + (P.coverFile ? '<button class="btn danger-btn" id="cv-rm">Remove upload</button>' : '') + '</div>' + (P.coverFile ? '<p class="muted-line">Using uploaded image: ' + esc(P.coverFile.name) + '</p>' : '');
        const r = q('cv-t'); r.oninput = () => { st.cover = Number(r.value); q('cv-t-v').textContent = st.cover.toFixed(1) + 's'; if (!el.paused) el.pause(); el.currentTime = st.cover; }; r.onchange = () => commit();
        q('cv-ph').onclick = () => { st.cover = el.currentTime; commit(); renderPanel(); };
        q('cv-file').onchange = e => { P.coverFile = e.target.files[0] || null; renderPanel(); }; const rm = q('cv-rm'); if (rm) rm.onclick = () => { P.coverFile = null; renderPanel(); };
      } else if (T === 'fx') {
        p.innerHTML = rng('fx-b', 'Blur', 0, 20, st.blur, 1, 'px') + '<label class="setting-row"><span><strong>Focus blur</strong><small>Keep the centre sharp, blur the rest</small></span><input type="checkbox" id="fx-f"' + (st.focus ? ' checked' : '') + '></label>' +
          '<h4 class="st-h">Frames</h4>' + chips(SE.FRAMES, st.frame, 'fr') + '<h4 class="st-h">Remove background</h4><p class="muted-line">Works best on plain, evenly coloured backgrounds.</p>' + rng('fx-t', 'Sensitivity', 20, 160, P.tol || 70, 1) +
          '<div class="st-row"><button class="btn" id="fx-rm">' + (st.cutout ? 'Redo' : 'Remove background') + '</button>' + (st.cutout ? '<button class="btn btn-secondary" id="fx-un">Restore</button>' : '') + '</div>' +
          (st.cutout ? '<h4 class="st-h">Behind the cut-out</h4>' + chips([['transparent', 'Transparent'], ['#ffffff', 'White'], ['#000000', 'Black'], ['#fde047', 'Yellow'], ['#38bdf8', 'Blue'], ['#fb7185', 'Pink']], st.cutBg, 'bg') : '');
        bind('fx-b', 'blur', { unit: 'px' }); q('fx-f').onchange = e => { st.focus = e.target.checked; commit(); };
        p.querySelectorAll('[data-fr]').forEach(b => b.onclick = () => { st.frame = b.dataset.fr; commit(); renderPanel(); });
        q('fx-t').oninput = e => { P.tol = Number(e.target.value); q('fx-t-v').textContent = P.tol; };
        q('fx-rm').onclick = () => { say('Removing background…'); setTimeout(() => { try { cutCanvas = SE.removeBackground(el, P.tol || 70); st.cutout = true; commit(); renderPanel(); } catch (e) { say('Could not remove the background.'); } }, 30); };
        const un = q('fx-un'); if (un) un.onclick = () => { st.cutout = false; cutCanvas = null; commit(); renderPanel(); };
        p.querySelectorAll('[data-bg]').forEach(b => b.onclick = () => { st.cutBg = b.dataset.bg; commit(); renderPanel(); });
      } else if (T === 'draw') {
        p.innerHTML = '<p class="muted-line">Draw on the picture with your finger or mouse.</p><div class="st-row"><input type="color" id="dw-c" value="' + P.brush.color + '">' + ['#ff2d55', '#ffffff', '#000000', '#facc15', '#22c55e', '#38bdf8'].map(c => '<button class="st-sw" data-c="' + c + '" style="background:' + c + '"></button>').join('') + '</div>' + rng('dw-s', 'Brush size', 2, 40, P.brush.size, 1) +
          '<div class="st-row"><button class="btn btn-secondary" id="dw-u">Undo stroke</button><button class="btn btn-secondary" id="dw-x">Clear drawing</button></div>';
        q('dw-c').oninput = e => { P.brush.color = e.target.value; }; p.querySelectorAll('.st-sw').forEach(b => b.onclick = () => { P.brush.color = b.dataset.c; q('dw-c').value = b.dataset.c; });
        q('dw-s').oninput = e => { P.brush.size = Number(e.target.value); q('dw-s-v').textContent = P.brush.size; };
        q('dw-u').onclick = () => { st.strokes.pop(); commit(); }; q('dw-x').onclick = () => { st.strokes = []; commit(); };
      } else if (T === 'tpl') {
        const TPL = [
          ['Clean', 'Natural look, soft fade-in', s => { s.filter = 'fade'; s.transition = 'fade'; s.frame = 'none'; s.texts = []; }],
          ['Travel vlog', 'Warm colours + title', s => { s.filter = 'warm'; s.transition = 'zoom'; s.texts = [{ id: 't' + Date.now(), text: 'MY TRIP ✈️', x: .5, y: .14, size: 8, color: '#ffffff', font: 3, bold: true, shadow: true, anim: 'pop', from: 0, to: 3 }]; }],
          ['Throwback', 'Vintage + polaroid frame', s => { s.filter = 'vintage'; if (type === 'image') s.frame = 'polaroid'; s.texts = [{ id: 't' + Date.now(), text: 'throwback', x: .5, y: .88, size: 6, color: '#ffffff', font: 4, shadow: true, anim: 'fade', from: 0, to: 0 }]; }],
          ['Bold drop', 'Drama look + big caption', s => { s.filter = 'drama'; s.transition = 'wipe'; s.texts = [{ id: 't' + Date.now(), text: 'NEW DROP 🔥', x: .5, y: .82, size: 10, color: '#facc15', font: 3, bold: true, bg: 'rgba(0,0,0,.55)', anim: 'slide', from: 0, to: 0 }]; }],
          ['Mono', 'Black & white, minimal', s => { s.filter = 'noir'; s.frame = type === 'image' ? 'white' : 'none'; s.texts = []; }]];
        p.innerHTML = '<div class="st-tpls">' + TPL.map((t, i) => '<button data-i="' + i + '"><strong>' + t[0] + '</strong><small>' + t[1] + '</small></button>').join('') + '</div><p class="muted-line">Templates only change the look — you can still edit everything.</p>';
        p.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { TPL[Number(b.dataset.i)][2](st); P.sel = null; commit(); say('Template applied'); renderPanel(); });
      }
    }
    let lid = 0;
    function addLayer(o2) { const L = Object.assign({ id: 'L' + Date.now() + (lid++), text: 'Your text', x: .5, y: .5, size: 7, color: '#ffffff', font: 0, bold: true, italic: false, underline: false, bg: 'none', shadow: true, rot: 0, anim: 'none', from: 0, to: 0 }, o2); P.st.texts.push(L); P.sel = L.id; commit(); if (P.tool === 'text') renderPanel(); return L; }
    function textPanel(p) {
      const st = P.st, L = st.texts.find(x => x.id === P.sel);
      p.innerHTML = '<div class="st-row"><button class="btn" id="tx-add"><i class="fa-solid fa-plus"></i> Add text</button>' + (L ? '<button class="btn btn-secondary" id="tx-dup">Duplicate</button><button class="btn danger-btn" id="tx-del">Delete</button>' : '') + '</div>' +
        '<div class="st-chips">' + st.texts.map((x, i) => '<button data-s="' + x.id + '" class="' + (x.id === P.sel ? 'on' : '') + '">' + esc((x.text || '').slice(0, 14) || 'Layer ' + (i + 1)) + '</button>').join('') + '</div>' +
        (L ? '<textarea id="tx-t" class="form-control" rows="2" maxlength="200">' + esc(L.text) + '</textarea>' +
          '<div class="st-row"><label>Text <input type="color" id="tx-c" value="' + esc(L.color) + '"></label><label>Background <input type="color" id="tx-bg" value="' + (/^#/.test(L.bg) ? L.bg : '#000000') + '"></label><button class="btn btn-secondary" id="tx-nobg">No background</button><select id="tx-f" class="form-control">' + SE.FONTS.map((f, i) => '<option value="' + i + '"' + (L.font === i ? ' selected' : '') + '>' + f[0] + '</option>').join('') + '</select></div>' +
          '<div class="st-row st-fmt"><button id="tx-b" class="' + (L.bold ? 'on' : '') + '"><b>B</b></button><button id="tx-i" class="' + (L.italic ? 'on' : '') + '"><i>I</i></button><button id="tx-u" class="' + (L.underline ? 'on' : '') + '"><u>U</u></button><button id="tx-sh" class="' + (L.shadow ? 'on' : '') + '">Shadow</button></div>' +
          rng('tx-sz', 'Size', 2, 30, L.size, 0.5) + rng('tx-r', 'Rotate', -180, 180, L.rot || 0, 1, '°') +
          (type === 'video' ? '<h4 class="st-h">Animation</h4>' + chips(SE.ANIMS, L.anim, 'an') + '<div class="st-row"><span>Show from</span><input id="tx-fr" class="form-control" type="number" step="0.1" min="0" value="' + (L.from || 0) + '"><span>to</span><input id="tx-to" class="form-control" type="number" step="0.1" min="0" value="' + (L.to || 0) + '"><button class="btn btn-secondary" id="tx-ph">Start = playhead</button></div><p class="muted-line">“to” = 0 keeps it until the end.</p>' : '') : '<p class="muted-line">Tap “Add text”, then drag the text on the picture. Add as many layers as you like.</p>');
      q('tx-add').onclick = () => { addLayer({}); };
      p.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { P.sel = b.dataset.s; renderPanel(); });
      if (!L) return;
      const set = (k, v) => { L[k] = v; commit(); }; const ch = (id, fn) => { const e = q(id); if (e) e.onchange = e2 => fn(e2.target.value); };
      q('tx-t').oninput = e => { L.text = e.target.value; }; q('tx-t').onchange = () => commit();
      q('tx-c').oninput = e => { L.color = e.target.value; }; q('tx-c').onchange = () => commit();
      q('tx-bg').oninput = e => { L.bg = e.target.value; }; q('tx-bg').onchange = () => commit(); q('tx-nobg').onclick = () => { set('bg', 'none'); };
      ch('tx-f', v => set('font', Number(v)));
      q('tx-b').onclick = () => { set('bold', !L.bold); renderPanel(); }; q('tx-i').onclick = () => { set('italic', !L.italic); renderPanel(); }; q('tx-u').onclick = () => { set('underline', !L.underline); renderPanel(); }; q('tx-sh').onclick = () => { set('shadow', !L.shadow); renderPanel(); };
      const rg = (id, k, u) => { const r = q(id); r.oninput = () => { L[k] = Number(r.value); q(id + '-v').textContent = r.value + (u || ''); }; r.onchange = () => commit(); }; rg('tx-sz', 'size'); rg('tx-r', 'rot', '°');
      q('tx-dup').onclick = () => { const c = Object.assign({}, L, { id: 'L' + Date.now() + (lid++), x: Math.min(.9, (L.x || .5) + .06), y: Math.min(.9, (L.y || .5) + .06) }); delete c._box; st.texts.push(c); P.sel = c.id; commit(); renderPanel(); };
      q('tx-del').onclick = () => { st.texts = st.texts.filter(x => x.id !== L.id); P.sel = null; commit(); renderPanel(); };
      p.querySelectorAll('[data-an]').forEach(b => b.onclick = () => { set('anim', b.dataset.an); el.currentTime = L.from || 0; renderPanel(); });
      if (type === 'video') { q('tx-fr').onchange = e => set('from', Math.max(0, Number(e.target.value))); q('tx-to').onchange = e => set('to', Math.max(0, Number(e.target.value))); q('tx-ph').onclick = () => { set('from', Number(el.currentTime.toFixed(1))); renderPanel(); }; }
    }

    /* ----- draft + close ----- */
    async function thumb() { try { const t = document.createElement('canvas'); t.width = 96; t.height = Math.max(16, Math.round(96 * cv.height / cv.width)); t.getContext('2d').drawImage(cv, 0, 0, t.width, t.height); return t.toDataURL('image/jpeg', .6); } catch (e) { return ''; } }
    async function saveDraft(silent) {
      try { await dPut({ id: P.id, uid: S.uid(), kind, type, updated: Date.now(), state: JSON.parse(snap(P.st)), file, thumb: await thumb(), meta: P.meta }); P.dirty = false; lastSave = Date.now(); if (!silent) say('Draft saved on this device'); } catch (e) { if (!silent) say('Could not save the draft (storage full?).'); }
    }
    function autosave() { lastSave = Date.now(); saveDraft(true); }
    q('st-draft').onclick = () => saveDraft(false);
    function closeEditor(force) {
      const fin = () => { P.closed = true; cancelAnimationFrame(raf); try { el.pause && el.pause(); } catch (e) { } if (audio) audio.pause(); root.remove(); document.body.classList.remove('studio-open'); URL.revokeObjectURL(P.url); };
      if (force || !P.dirty) { fin(); return; }
      const sh = S.sheet('Leave editing?', '<p class="muted-line">Save your work as a draft so you can continue later.</p><div class="sx-actions"><button class="btn danger-btn" id="lv-d">Discard</button><button class="btn" id="lv-s">Save draft</button></div>', { cls: 'sx-small' });
      $('lv-d').onclick = () => { sh.close(); fin(); }; $('lv-s').onclick = async () => { await saveDraft(false); sh.close(); fin(); };
    }
    q('st-close').onclick = () => closeEditor(false);
    q('st-next').onclick = () => {
      if (type === 'video') {
        const outS = SE.outDuration(P.st, dur()); if (kind === 'reel' && outS > 90.5) { say('Reels can be up to 90 seconds. Your edit is ' + Math.round(outS) + ' s — trim it first.'); setTool('trim'); return; }
        if (outS < 0.5) { say('Your edit is too short.'); return; }
        if (!SE.canExportVideo() && !untouched()) { say('This browser can’t export edited video. Use Chrome, Edge, Firefox or Safari 16+.'); return; }
      }
      if (el.pause) el.pause(); if (audio) audio.pause();
      publishSheet({ P, st: P.st, type, kind, file, el, cutCanvas: () => cutCanvas, customMusic: () => P.customMusic, coverFile: () => P.coverFile, saveDraft: async m => { P.meta = m; await saveDraft(false); }, onDone: () => closeEditor(true), untouched, meta: P.meta });
    };
    function untouched() {
      if (type !== 'video') return false; const d = SE.defaultState(type, kind), s = P.st;
      return s.filter === 'none' && s.brightness === 100 && s.contrast === 100 && s.saturation === 100 && !s.texts.length && !s.subs.length && !s.music && s.speed === 1 && s.volume === 100 && !s.muted && s.transition === 'none' && s.rotate === 0 && !s.flip && s.zoom === 1 && s.panX === 0 && s.panY === 0 && s.aspect === d.aspect && !(s.cuts || []).length && (s.trimStart || 0) < 0.05 && Math.abs((s.trimEnd || dur()) - dur()) < 0.1 && s.kind === kind && kind !== 'reel';
    }
    window.addEventListener('beforeunload', e => { if (!P.closed && P.dirty) { e.preventDefault(); e.returnValue = ''; } });
  }

  /* =====================================================================
     PUBLISH
     ===================================================================== */
  const LOCAL_TAGS = { food: ['food', 'foodie', 'yum', 'delicious'], travel: ['travel', 'wanderlust', 'explore', 'adventure'], music: ['music', 'vibes', 'newmusic'], fashion: ['fashion', 'style', 'ootd'], fit: ['fitness', 'workout', 'health'], tech: ['tech', 'innovation', 'gadgets'], love: ['love', 'couplegoals'], fun: ['fun', 'goodtimes', 'mood'] };
  function localTags(text) { const t = String(text || '').toLowerCase(); let out = ['socio', 'creator', 'trending']; Object.keys(LOCAL_TAGS).forEach(k => { if (t.includes(k)) out = LOCAL_TAGS[k].concat(out); }); return [...new Set(out)].slice(0, 8); }
  async function callAI(prompt) {
    const { data } = await sb.auth.getSession(); const tok = data && data.session && data.session.access_token;
    const r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ mode: 'creator', messages: [{ role: 'user', text: prompt }] }) });
    const j = await r.json().catch(() => ({})); if (!r.ok || !j.reply) throw new Error(j.error || 'AI is not available'); return j.reply;
  }

  function publishSheet(c) {
    const meta = c.meta || {}, st = c.st, isVideo = c.type === 'video';
    const sh = S.sheet('New ' + (c.kind === 'reel' ? 'reel' : isVideo ? 'video' : 'post'), '', { full: true, cls: 'sx-pub', sticky: true });
    sh.el.dataset.sticky = '1';
    const b = sh.body;
    b.innerHTML = '<div class="pub-grid"><div class="pub-prev"><canvas id="pb-cv"></canvas></div><div class="pub-form">' +
      '<div class="form-group"><label>Caption</label><textarea id="pb-cap" class="form-control" rows="3" maxlength="2000" placeholder="Write a caption… use #hashtags">' + esc(meta.caption || '') + '</textarea><div class="st-row"><button type="button" class="btn btn-secondary" id="pb-ai"><i class="fa-solid fa-wand-magic-sparkles"></i> AI caption</button><button type="button" class="btn btn-secondary" id="pb-ht">#  AI hashtags</button></div><div id="pb-sugg" class="st-chips"></div></div>' +
      '<div class="form-group"><label>Tag friends</label><input id="pb-tag" class="form-control" placeholder="@friend1, @friend2" value="' + esc(meta.mentions || '') + '"></div>' +
      '<div class="form-group"><label><i class="fa-solid fa-location-dot"></i> Location</label><input id="pb-loc" class="form-control" maxlength="80" placeholder="Add a location" value="' + esc(meta.location || '') + '"></div>' +
      '<div class="form-group"><label><i class="fa-solid fa-link"></i> Website link (shown as a link card)</label><input id="pb-link" class="form-control" type="url" maxlength="500" placeholder="https://…" value="' + esc(meta.link || '') + '"></div>' +
      '<div class="form-group"><label><i class="fa-solid fa-bag-shopping"></i> Product link</label><input id="pb-prod" class="form-control" type="url" maxlength="500" placeholder="https://shop…" value="' + esc(meta.product || '') + '"></div>' +
      '<details class="pub-det"' + (meta.poll ? ' open' : '') + '><summary><i class="fa-solid fa-square-poll-vertical"></i> Add a poll</summary><input id="pb-pq" class="form-control" maxlength="100" placeholder="Poll question" value="' + esc((meta.poll || {}).question || '') + '">' + [0, 1, 2, 3].map(i => '<input class="form-control pb-po" maxlength="50" placeholder="Option ' + (i + 1) + (i > 1 ? ' (optional)' : '') + '" value="' + esc(((meta.poll || {}).options || [])[i] || '') + '">').join('') + '</details>' +
      '<div class="form-group"><label><i class="fa-solid fa-paperclip"></i> Attach more images or videos (up to 4)</label><input id="pb-att" class="form-control" type="file" accept="image/*,video/*" multiple></div>' +
      '<h4 class="st-h">Publishing settings</h4>' +
      '<div class="form-group"><label>Audience</label><select id="pb-aud" class="form-control"><option value="public">Public</option><option value="friends">Friends</option><option value="private">Only me</option></select></div>' +
      '<label class="setting-row"><span><strong>Allow comments</strong></span><input type="checkbox" id="pb-com" checked></label><label class="setting-row"><span><strong>Allow sharing / reposting</strong></span><input type="checkbox" id="pb-shr" checked></label>' +
      '<label class="setting-row"><span><strong>Allow downloads</strong></span><input type="checkbox" id="pb-dl" checked></label><label class="setting-row"><span><strong>Pin to my profile</strong></span><input type="checkbox" id="pb-pin"></label>' +
      (c.urlOnly ? '' : '<label class="setting-row"><span><strong>Also add to my Story</strong><small>Stories stay for 2 days · shown with your profile to your followers and friends</small></span><input type="checkbox" id="pb-story"></label>') +
      '<div class="form-group"><label><i class="fa-regular fa-clock"></i> Schedule (optional)</label><input id="pb-when" class="form-control" type="datetime-local"></div>' +
      '<label class="setting-row"><span><strong>I have the rights to everything in this post</strong><small>Music, images and video — see the <a href="#" onclick="Socio.legal(\'terms\');return false">Terms</a>.</small></span><input type="checkbox" id="pb-rights"></label>' +
      '<div class="sx-actions"><button class="btn btn-secondary" id="pb-back">Back</button>' + (c.saveDraft ? '<button class="btn btn-secondary" id="pb-draft">Save draft</button>' : '') + '<button class="btn" id="pb-go"><i class="fa-solid fa-paper-plane"></i> <span id="pb-lbl">Publish</span></button></div><div id="pb-prog" class="pb-prog" style="display:none"><div class="pb-bar"><span id="pb-fill"></span></div><small id="pb-msg"></small><button class="btn btn-secondary" id="pb-cancel" style="display:none">Cancel</button></div>' +
      '</div></div>';
    // preview
    const pv = $('pb-cv'), px = pv.getContext('2d');
    try { if (c.urlOnly) { pv.replaceWith(Object.assign(document.createElement(isVideo ? 'video' : 'img'), { src: c.urlOnly, controls: isVideo, className: 'pb-media' })); } else { const src = (st.cutout && c.cutCanvas()) ? c.cutCanvas() : c.el, [sw, sh2] = SE.srcDims(src), [W, H] = SE.outSize(st, sw, sh2), k = Math.min(1, 540 / Math.max(W, H)); pv.width = Math.round(W * k); pv.height = Math.round(H * k); if (isVideo) { const t = st.cover || 0; c.el.currentTime = t; c.el.addEventListener('seeked', function f() { c.el.removeEventListener('seeked', f); SE.draw(px, pv.width, pv.height, src, Object.assign({}, st, { transition: 'none' }), t); }); } else SE.draw(px, pv.width, pv.height, src, st, 0); } } catch (e) { }
    $('pb-aud').value = meta.audience || 'public'; if (meta.allow_comments === false) $('pb-com').checked = false; if (meta.allow_sharing === false) $('pb-shr').checked = false; if (meta.allow_download === false) $('pb-dl').checked = false;
    const upd = () => { $('pb-lbl').textContent = $('pb-when').value ? 'Schedule' : 'Publish'; }; $('pb-when').onchange = upd;
    $('pb-back').onclick = () => sh.close();
    const collect = () => {
      const caption = $('pb-cap').value.trim(), tags = [...new Set((caption.match(/#([\p{L}\p{N}_]{2,30})/gu) || []).map(x => x.slice(1).toLowerCase()))].slice(0, 20);
      const q2 = $('pb-pq').value.trim(), opts = [...b.querySelectorAll('.pb-po')].map(i => i.value.trim()).filter(Boolean);
      return { caption, tags, mentions: $('pb-tag').value, location: $('pb-loc').value.trim(), link: $('pb-link').value.trim(), product: $('pb-prod').value.trim(), poll: q2 && opts.length >= 2 ? { question: q2, options: opts } : null, audience: $('pb-aud').value, allow_comments: $('pb-com').checked, allow_sharing: $('pb-shr').checked, allow_download: $('pb-dl').checked };
    };
    const sugg = $('pb-sugg');
    const showSugg = (arr, cap) => { sugg.innerHTML = arr.map(x => '<button type="button" class="st-chip-btn">' + esc(x) + '</button>').join(''); sugg.querySelectorAll('button').forEach(bt => bt.onclick = () => { const ta = $('pb-cap'); ta.value = cap ? bt.textContent : (ta.value + ' ' + bt.textContent).trim(); }); };
    $('pb-ai').onclick = async () => { $('pb-ai').disabled = true; try { const topic = $('pb-cap').value.trim() || (isVideo ? 'a short video' : 'a photo'); const r = await callAI('Write 3 different short social media captions (each under 120 characters, with 1 emoji) for a post about: ' + topic + '. Put each caption on its own line with no numbering.'); showSugg(r.split('\n').map(x => x.replace(/^[\d\-\.\)\s*]+/, '').trim()).filter(Boolean).slice(0, 3), true); } catch (e) { showSugg(['Small moments, big memories ✨', 'Creating something new every day 🚀', 'Good vibes only 💫'], true); say('AI is offline — here are some ideas.'); } $('pb-ai').disabled = false; };
    $('pb-ht').onclick = async () => { $('pb-ht').disabled = true; const cap = $('pb-cap').value; try { const r = await callAI('Give 8 relevant, popular hashtags for this post: "' + cap + '". Reply with only the hashtags separated by spaces.'); showSugg((r.match(/#[\p{L}\p{N}_]+/gu) || []).slice(0, 10), false); } catch (e) { showSugg(localTags(cap).map(x => '#' + x), false); } $('pb-ht').disabled = false; };

    const progress = (p, m) => { $('pb-prog').style.display = 'block'; $('pb-fill').style.width = Math.round(p * 100) + '%'; $('pb-msg').textContent = m || ''; };
    const run = async (draftOnly) => {
      const m = collect();
      if (draftOnly) { await c.saveDraft(m); sh.close(); say('Draft saved'); return; }
      if (!$('pb-rights').checked) { say('Please confirm you have the rights to this content.'); return; }
      if (m.link && !S.safeUrl(m.link)) { say('The website link must start with http:// or https://'); return; }
      if (m.product && !S.safeUrl(m.product)) { say('The product link must start with http:// or https://'); return; }
      const when = $('pb-when').value ? new Date($('pb-when').value) : null; if (when && when.getTime() < Date.now() + 60000) { say('Pick a time in the future.'); return; }
      const names = m.mentions.split(/[\s,]+/).map(x => x.replace(/^@/, '').trim()).filter(Boolean).slice(0, 10), mentions = [];
      for (const n of names) { const p = await profileByUsername(n).catch(() => null); if (!p) { say('No user called @' + n + ' — check the tag.'); return; } mentions.push(p.username); }
      const go = $('pb-go'); go.disabled = true; $('pb-draft') && ($('pb-draft').disabled = true); const ctl = { cancelled: false };
      const cb = $('pb-cancel'); cb.style.display = 'inline-flex'; cb.onclick = () => { ctl.cancelled = true; };
      try {
        let mediaUrl, mediaPath = null, cover = null, mtype = c.type, extra = [];
        if (c.urlOnly) { mediaUrl = c.urlOnly; }
        else {
          let blob, ext;
          if (isVideo) {
            if (c.untouched()) { blob = c.file; ext = (c.file.name.split('.').pop() || 'mp4').toLowerCase(); }
            else { progress(0.02, 'Rendering your video… keep this tab open'); const mu = st.music ? (st.music.id === 'custom' ? (c.customMusic() || {}).url : (await SE.makeTrack(st.music.id)).url) : null; const r = await SE.exportVideo(URL.createObjectURL(c.file), st, mu, p => progress(0.02 + p * 0.6, 'Rendering your video… ' + Math.round(p * 100) + '%'), ctl); blob = r.blob; ext = r.ext; }
            const cf = c.coverFile(); const vtmp = document.createElement('video'); vtmp.src = URL.createObjectURL(c.file); vtmp.muted = true; await new Promise(r => { vtmp.onloadedmetadata = r; });
            cover = cf || await SE.frameBlob(vtmp, st, Math.min(st.cover || 0, vtmp.duration - 0.05));
          } else { progress(0.1, 'Preparing your photo…'); const src = (st.cutout && c.cutCanvas()) ? c.cutCanvas() : c.el; blob = await SE.exportPhoto(src, st); ext = blob.type === 'image/png' ? 'png' : 'jpg'; }
          if (blob.size > 50 * 1024 * 1024) throw new Error('The result is ' + Math.round(blob.size / 1048576) + ' MB — the limit is 50 MB. Trim the video or lower the quality.');
          progress(0.66, 'Uploading…'); const f = new File([blob], 'socio-' + Date.now() + '.' + ext, { type: blob.type || (isVideo ? 'video/' + ext : 'image/' + ext) }); const up = await uploadMedia(f, 'posts'); mediaUrl = up.url; mediaPath = up.path;
          if (cover) { progress(0.8, 'Uploading cover…'); const cf2 = cover instanceof File ? cover : new File([cover], 'cover.jpg', { type: 'image/jpeg' }); try { cover = (await uploadMedia(cf2, 'covers')).url; } catch (e) { cover = null; } }
          const att = [...($('pb-att').files || [])].slice(0, 4); for (let i = 0; i < att.length; i++) { progress(0.85 + i * 0.02, 'Uploading attachment ' + (i + 1) + '…'); if (att[i].size > 50 * 1024 * 1024) continue; const u = await uploadMedia(att[i], 'posts'); extra.push({ url: u.url, type: att[i].type.startsWith('video/') ? 'video' : 'image' }); }
        }
        progress(0.94, 'Publishing…');
        if ($('pb-pin').checked && !when) await sb.from('posts').update({ pinned: false }).eq('user_id', S.uid()).eq('pinned', true);
        const row = { user_id: S.uid(), kind: c.kind, media_type: mtype, media_url: mediaUrl, media_path: mediaPath, caption: m.caption, cover_url: typeof cover === 'string' ? cover : null, status: when ? 'scheduled' : 'published', scheduled_at: when ? when.toISOString() : null, audience: m.audience, allow_comments: m.allow_comments, allow_sharing: m.allow_sharing, allow_download: m.allow_download, pinned: $('pb-pin').checked && !when, link_url: m.link || null, product_url: m.product || null, location: m.location || null, tags: m.tags, mentions, poll: m.poll, extra_media: extra.length ? extra : null };
        const { data, error } = await sb.from('posts').insert(row).select().single(); if (error) throw error;
        const sc = $('pb-story'); if (sc && sc.checked && !when) { try { if (typeof toast === 'function') toast('Sharing your story…'); await sb.from('stories').insert({ user_id: S.uid(), media_type: mtype, media_url: mediaUrl, media_path: null, caption: m.caption.slice(0, 200) }); if (typeof loadMyStories === 'function') loadMyStories(); } catch (e) { } }
        appData.posts.unshift(rowToPost(data)); saveData(); reelSignature = ''; renderUserPosts(); try { loadFeatured(0, false); } catch (e) { }
        if (c.P) { try { await dDel(c.P.id); } catch (e) { } }
        progress(1, 'Done'); sh.close(); if (c.onDone) c.onDone();
        say(when ? 'Scheduled for ' + S.fmtDateTime(when) : (c.kind === 'reel' ? 'Your Reel is live' : 'Your post is live')); if (!when) switchView(c.kind === 'reel' ? 'reels' : 'feed');
      } catch (e) { if (e.message !== 'cancelled') say(S.err(e)); $('pb-go').disabled = false; $('pb-draft') && ($('pb-draft').disabled = false); $('pb-prog').style.display = 'none'; }
    };
    $('pb-go').onclick = () => run(false);
    const d = $('pb-draft'); if (d) d.onclick = () => run(true);
  }
  S.studio = { openEditor };
})();
