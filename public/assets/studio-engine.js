/* =====================================================================
   Socio Studio — ENGINE (no external libraries)
   Everything is drawn on a <canvas>. Videos are exported by recording that
   canvas (+ mixed audio) with MediaRecorder, so editing happens on the
   person's own device and the result is a normal .mp4 / .webm file.
   ===================================================================== */
(function () {
  'use strict';
  const SE = window.SocioStudio = window.SocioStudio || {};

  SE.FILTERS = {
    none: ['Original', ''], vivid: ['Vivid', 'saturate(1.5) contrast(1.1)'], warm: ['Warm', 'sepia(.3) saturate(1.3) hue-rotate(-10deg)'],
    cool: ['Cool', 'hue-rotate(15deg) saturate(1.1) brightness(1.05)'], bw: ['B&W', 'grayscale(1)'], noir: ['Noir', 'grayscale(1) contrast(1.35) brightness(.95)'],
    vintage: ['Vintage', 'sepia(.5) contrast(.9) brightness(1.1)'], fade: ['Fade', 'contrast(.85) brightness(1.1) saturate(.8)'],
    drama: ['Drama', 'contrast(1.4) saturate(1.2) brightness(.9)'], sunset: ['Sunset', 'sepia(.35) saturate(1.6) hue-rotate(-20deg)'], neon: ['Neon', 'saturate(2) contrast(1.2) hue-rotate(25deg)'],
  };
  SE.FONTS = [['Sans', '"Plus Jakarta Sans",Arial,sans-serif'], ['Serif', 'Georgia,"Times New Roman",serif'], ['Mono', '"Courier New",monospace'], ['Impact', 'Impact,"Arial Black",sans-serif'], ['Script', '"Brush Script MT","Segoe Script",cursive'], ['Round', '"Trebuchet MS",Verdana,sans-serif']];
  SE.ANIMS = [['none', 'None'], ['fade', 'Fade in'], ['pop', 'Pop'], ['slide', 'Slide up'], ['type', 'Typewriter'], ['bounce', 'Bounce']];
  SE.TRANSITIONS = [['none', 'None'], ['fade', 'Fade'], ['zoom', 'Zoom'], ['slide', 'Slide'], ['wipe', 'Wipe']];
  SE.FRAMES = [['none', 'None'], ['white', 'White'], ['black', 'Black'], ['gold', 'Gold'], ['polaroid', 'Polaroid'], ['rounded', 'Rounded']];
  SE.ASPECTS = [['orig', 'Original', 0], ['1:1', '1:1', 1], ['4:5', '4:5', 4 / 5], ['9:16', '9:16', 9 / 16], ['16:9', '16:9', 16 / 9]];

  SE.defaultState = function (type, kind) {
    return {
      type, kind, aspect: kind === 'reel' ? 9 / 16 : 0, zoom: 1, panX: 0, panY: 0, rotate: 0, flip: false,
      filter: 'none', brightness: 100, contrast: 100, saturation: 100, blur: 0, focus: false, frame: 'none',
      trimStart: 0, trimEnd: 0, cuts: [], speed: 1, volume: 100, muted: false, music: null, musicVol: 60, musicStart: 0,
      transition: 'none', texts: [], subs: [], strokes: [], cover: 0, cutout: false, cutBg: 'transparent', maxSide: 1080,
    };
  };
  SE.cssFilter = function (st) {
    const p = (SE.FILTERS[st.filter] || SE.FILTERS.none)[1];
    return ((p || '') + ' brightness(' + st.brightness / 100 + ') contrast(' + st.contrast / 100 + ') saturate(' + st.saturation / 100 + ')' + (st.blur && !st.focus ? ' blur(' + st.blur + 'px)' : '')).trim();
  };
  const dims = src => src ? (src.videoWidth ? [src.videoWidth, src.videoHeight] : [src.naturalWidth || src.width || 1, src.naturalHeight || src.height || 1]) : [1, 1];
  SE.srcDims = dims;
  SE.outSize = function (st, sw, sh) {
    const rot = st.rotate % 180 !== 0, rw = rot ? sh : sw, rh = rot ? sw : sh;
    let ar = st.kind === 'reel' ? 9 / 16 : (st.aspect > 0 ? st.aspect : rw / rh);
    const long = st.kind === 'reel' ? 1280 : (st.type === 'image' ? Math.min(st.maxSide || 2560, Math.max(rw, rh)) : Math.min(st.maxSide || 1080, Math.max(rw, rh)));
    let W, H; if (ar >= 1) { W = long; H = Math.round(long / ar); } else { H = long; W = Math.round(long * ar); }
    W -= W % 2; H -= H % 2; return [Math.max(2, W), Math.max(2, H)];
  };

  const wrap = (ctx, text, maxW) => {
    const out = []; String(text).split('\n').forEach(par => { let line = ''; par.split(/\s+/).forEach(w => { const test = line ? line + ' ' + w : w; if (ctx.measureText(test).width > maxW && line) { out.push(line); line = w; } else line = test; }); out.push(line); });
    return out;
  };
  const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); };

  function drawLayer(ctx, W, H, L, t, isVideo) {
    const from = L.from || 0, to = L.to > 0 ? L.to : Infinity;
    if (isVideo && (t < from || t > to)) { L._box = null; return; }
    const age = isVideo ? t - from : 99;
    let alpha = 1, sc = 1, dy = 0, txt = L.text || '';
    switch (L.anim) {
      case 'fade': alpha = Math.min(1, age / 0.6); break;
      case 'pop': { const k = Math.min(1, age / 0.45); sc = k < 1 ? (0.4 + 0.75 * Math.sin(k * Math.PI / 2) - 0.15 * k) : 1; alpha = Math.min(1, age / 0.2); break; }
      case 'slide': { const k = Math.min(1, age / 0.55); dy = (1 - k) * H * 0.08; alpha = k; break; }
      case 'type': { const n = Math.max(0, Math.floor(age * 14)); txt = txt.slice(0, n); break; }
      case 'bounce': dy = -Math.abs(Math.sin(age * 4)) * H * 0.018; break;
    }
    if (!txt) { L._box = null; return; }
    const size = Math.max(8, (L.size || 6) / 100 * H);
    ctx.save();
    ctx.globalAlpha = alpha; ctx.font = (L.italic ? 'italic ' : '') + (L.bold ? '700 ' : '400 ') + size + 'px ' + (SE.FONTS[L.font || 0] || SE.FONTS[0])[1];
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const lines = wrap(ctx, txt, W * 0.86), lh = size * 1.2;
    let bw = 0; lines.forEach(l => { bw = Math.max(bw, ctx.measureText(l).width); });
    const bh = lines.length * lh, cx = (L.x == null ? .5 : L.x) * W, cy = (L.y == null ? .5 : L.y) * H + dy, pad = size * 0.3;
    ctx.translate(cx, cy); ctx.rotate((L.rot || 0) * Math.PI / 180); ctx.scale(sc, sc);
    if (L.bg && L.bg !== 'none') { ctx.fillStyle = L.bg; rr(ctx, -bw / 2 - pad, -bh / 2 - pad / 2, bw + pad * 2, bh + pad, size * 0.25); ctx.fill(); }
    if (L.shadow) { ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = size * 0.2; ctx.shadowOffsetY = size * 0.05; }
    ctx.fillStyle = L.color || '#fff';
    lines.forEach((l, i) => {
      const y = -bh / 2 + lh * i + lh / 2; ctx.fillText(l, 0, y);
      if (L.underline) { const w = ctx.measureText(l).width; ctx.fillRect(-w / 2, y + size * 0.5, w, Math.max(2, size * 0.06)); }
    });
    ctx.restore();
    L._box = { x: cx - bw / 2 - pad, y: cy - bh / 2 - pad, w: bw + pad * 2, h: bh + pad * 2, cx, cy };
  }

  function drawFrame(ctx, W, H, kind) {
    if (!kind || kind === 'none') return;
    ctx.save();
    const m = Math.round(Math.min(W, H) * 0.045);
    if (kind === 'white' || kind === 'black') { ctx.strokeStyle = kind === 'white' ? '#fff' : '#000'; ctx.lineWidth = m * 2; ctx.strokeRect(0, 0, W, H); }
    else if (kind === 'gold') { const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#fde68a'); g.addColorStop(.5, '#b45309'); g.addColorStop(1, '#fde68a'); ctx.strokeStyle = g; ctx.lineWidth = m * 1.6; ctx.strokeRect(0, 0, W, H); ctx.strokeStyle = '#78350f'; ctx.lineWidth = 3; ctx.strokeRect(m * 1.6, m * 1.6, W - m * 3.2, H - m * 3.2); }
    else if (kind === 'polaroid') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, m); ctx.fillRect(0, 0, m, H); ctx.fillRect(W - m, 0, m, H); ctx.fillRect(0, H - m * 3.4, W, m * 3.4); }
    else if (kind === 'rounded') { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.rect(0, 0, W, H); rr(ctx, m, m, W - m * 2, H - m * 2, m * 1.2); ctx.fill('evenodd'); }
    ctx.restore();
  }

  /* draw one frame. src = <video>/<img>/<canvas>. t = seconds on the source timeline. */
  SE.draw = function (ctx, W, H, src, st, t, o) {
    o = o || {}; const isVideo = st.type === 'video';
    if (o.original) st = Object.assign(SE.defaultState(st.type, st.kind), { aspect: st.aspect, rotate: st.rotate, flip: st.flip, zoom: st.zoom, panX: st.panX, panY: st.panY });
    ctx.save(); ctx.clearRect(0, 0, W, H); ctx.fillStyle = (st.cutout && st.cutBg !== 'transparent') ? st.cutBg : '#000'; ctx.fillRect(0, 0, W, H);
    const [sw, sh] = dims(src), rot = st.rotate % 180 !== 0, rw = rot ? sh : sw, rh = rot ? sw : sh;
    const sp = Math.max(0.1, st.speed || 1);
    const tin = isVideo ? Math.min(1, ((t - st.trimStart) / sp) / 0.6) : 1, tout = isVideo && st.trimEnd > 0 ? Math.min(1, ((st.trimEnd - t) / sp) / 0.6) : 1;
    let tz = 1, tx = 0, ta = 1, wipe = 1;
    if (isVideo && st.transition !== 'none') {
      if (st.transition === 'zoom') tz = 1 + 0.18 * (1 - tin) + 0.1 * (1 - tout);
      if (st.transition === 'slide') { tx = (1 - tin) * W * 0.35 - (1 - tout) * W * 0.35; ta = Math.min(tin, tout) * 0.7 + 0.3; }
      if (st.transition === 'wipe') wipe = Math.min(tin, tout);
      if (st.transition === 'fade') ta = Math.min(tin, tout);
    }
    const base = Math.max(W / rw, H / rh) * st.zoom * tz;
    const maxPX = Math.max(0, (rw * base - W) / 2), maxPY = Math.max(0, (rh * base - H) / 2);
    const drawSrc = (flt) => {
      ctx.save();
      if (wipe < 1) { ctx.beginPath(); ctx.rect(0, 0, W * wipe, H); ctx.clip(); }
      ctx.globalAlpha = ta; ctx.translate(W / 2 + st.panX * maxPX + tx, H / 2 + st.panY * maxPY); ctx.rotate(st.rotate * Math.PI / 180); if (st.flip) ctx.scale(-1, 1);
      if ('filter' in ctx) ctx.filter = flt; ctx.drawImage(src, -sw * base / 2, -sh * base / 2, sw * base, sh * base); ctx.restore();
    };
    const flt = o.original ? 'none' : SE.cssFilter(st);
    if (st.focus && st.blur > 0 && !o.original) {
      drawSrc(flt + ' blur(' + st.blur + 'px)');
      ctx.save(); ctx.beginPath(); ctx.ellipse(W / 2, H / 2, W * 0.36, H * 0.3, 0, 0, Math.PI * 2); ctx.clip();
      ctx.save(); ctx.globalAlpha = 1; ctx.restore(); drawSrc(flt); ctx.restore();
    } else drawSrc(flt);
    ctx.filter = 'none';
    if (!o.original) {
      // transition fade-to-black overlay
      if (isVideo && st.transition === 'fade') { /* alpha already applied on the source over black */ }
      // brush strokes
      st.strokes.forEach(s => { if (!s.pts.length) return; ctx.save(); ctx.strokeStyle = s.color; ctx.lineWidth = Math.max(1, s.size / 1000 * W); ctx.lineCap = ctx.lineJoin = 'round'; ctx.beginPath(); s.pts.forEach((p, i) => i ? ctx.lineTo(p[0] * W, p[1] * H) : ctx.moveTo(p[0] * W, p[1] * H)); if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] * W + .1, s.pts[0][1] * H); ctx.stroke(); ctx.restore(); });
      // text + stickers
      st.texts.forEach(L => drawLayer(ctx, W, H, L, t, isVideo));
      // subtitles
      if (isVideo) {
        const sub = st.subs.find(s => t >= s.from && t <= s.to);
        if (sub) { ctx.save(); const size = H * 0.04; ctx.font = '700 ' + size + 'px ' + SE.FONTS[0][1]; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const lines = wrap(ctx, sub.text, W * 0.84), lh = size * 1.25, bh = lines.length * lh;
          const y0 = H - H * 0.1 - bh; let bw = 0; lines.forEach(l => bw = Math.max(bw, ctx.measureText(l).width));
          ctx.fillStyle = 'rgba(0,0,0,.62)'; rr(ctx, W / 2 - bw / 2 - size * .5, y0 - size * .3, bw + size, bh + size * .6, size * .3); ctx.fill(); ctx.fillStyle = '#fff'; lines.forEach((l, i) => ctx.fillText(l, W / 2, y0 + lh * i + lh / 2)); ctx.restore(); }
      }
      drawFrame(ctx, W, H, st.frame);
    }
    ctx.restore();
  };

  /* ---------- simple background removal (plain backgrounds) ---------- */
  SE.removeBackground = function (img, tol) {
    const maxS = 1400, k = Math.min(1, maxS / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h), px = d.data;
    const corner = (cx, cy) => { let r = 0, g = 0, b = 0, n = 0; for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) { const o = ((cy + j) * w + cx + i) * 4; r += px[o]; g += px[o + 1]; b += px[o + 2]; n++; } return [r / n, g / n, b / n]; };
    const cs = [corner(0, 0), corner(w - 6, 0), corner(0, h - 6), corner(w - 6, h - 6)];
    const bg = [0, 1, 2].map(i => cs.reduce((a, c) => a + c[i], 0) / 4);
    const dist = o => Math.sqrt((px[o] - bg[0]) ** 2 + (px[o + 1] - bg[1]) ** 2 + (px[o + 2] - bg[2]) ** 2);
    const seen = new Uint8Array(w * h), stack = [];
    const push = (i) => { if (!seen[i] && dist(i * 4) < tol) { seen[i] = 1; stack.push(i); } };
    for (let i = 0; i < w; i++) { push(i); push((h - 1) * w + i); } for (let j = 0; j < h; j++) { push(j * w); push(j * w + w - 1); }
    while (stack.length) { const i = stack.pop(), xx = i % w, yy = (i / w) | 0; if (xx > 0) push(i - 1); if (xx < w - 1) push(i + 1); if (yy > 0) push(i - w); if (yy < h - 1) push(i + w); }
    for (let i = 0; i < w * h; i++) if (seen[i]) px[i * 4 + 3] = 0;
    // soften the edge by one pixel
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) { const p = j * w + i; if (!seen[p] && (seen[p - 1] || seen[p + 1] || seen[p - w] || seen[p + w])) px[p * 4 + 3] = 150; }
    x.putImageData(d, 0, 0); return c;
  };

  /* ---------- procedural music library (copyright-free: generated on the device) ---------- */
  SE.MUSIC = [
    { id: 'chill', name: 'Chill Pad', bpm: 76, pad: 'sine', arp: 'triangle', bass: true, kick: false, chords: [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]] },
    { id: 'upbeat', name: 'Upbeat Pulse', bpm: 118, pad: 'sawtooth', arp: 'square', bass: true, kick: true, chords: [[60, 64, 67], [67, 71, 74], [57, 60, 64], [65, 69, 72]] },
    { id: 'lofi', name: 'Lo-fi Keys', bpm: 84, pad: 'triangle', arp: 'sine', bass: true, kick: true, chords: [[62, 65, 69], [58, 62, 65], [55, 58, 62], [57, 61, 64]] },
    { id: 'dream', name: 'Dreamy Bells', bpm: 92, pad: 'sine', arp: 'sine', bass: false, kick: false, chords: [[64, 67, 71], [60, 64, 67], [62, 65, 69], [59, 62, 66]] },
    { id: 'drive', name: 'Night Drive', bpm: 104, pad: 'sawtooth', arp: 'sawtooth', bass: true, kick: true, chords: [[57, 60, 64], [60, 64, 67], [55, 59, 62], [59, 62, 66]] },
  ];
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);
  const trackCache = {};
  function note(oc, dest, f, t, d, type, vol) { const o = oc.createOscillator(), g = oc.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g); g.connect(dest); o.start(t); o.stop(t + d + 0.05); }
  function toWav(buf) {
    const ch = buf.getChannelData(0), n = ch.length, sr = buf.sampleRate, ab = new ArrayBuffer(44 + n * 2), v = new DataView(ab);
    const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    ws(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE'); ws(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); ws(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const s = Math.max(-1, Math.min(1, ch[i])); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
    return new Blob([ab], { type: 'audio/wav' });
  }
  SE.makeTrack = async function (id) {
    if (trackCache[id]) return trackCache[id];
    const spec = SE.MUSIC.find(m => m.id === id); if (!spec) throw new Error('Unknown track');
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!OAC) throw new Error('This browser can’t generate music.');
    const sr = 22050, dur = 40, oc = new OAC(1, sr * dur, sr), master = oc.createGain(); master.gain.value = 0.55; master.connect(oc.destination);
    const beat = 60 / spec.bpm, bars = Math.floor(dur / (beat * 4));
    for (let b = 0; b < bars; b++) {
      const ch = spec.chords[b % spec.chords.length], t0 = b * beat * 4;
      ch.forEach(n => note(oc, master, midi(n - 12), t0, beat * 4, spec.pad, 0.05));
      if (spec.bass) for (let i = 0; i < 4; i++) note(oc, master, midi(ch[0] - 24), t0 + i * beat, beat * 0.9, 'triangle', 0.2);
      for (let i = 0; i < 8; i++) note(oc, master, midi(ch[i % ch.length] + (i % 2 ? 12 : 0)), t0 + i * beat / 2, beat * 0.45, spec.arp, 0.05);
      if (spec.kick) for (let i = 0; i < 4; i++) { const t = t0 + i * beat, o = oc.createOscillator(), g = oc.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2); o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.22); }
    }
    const blob = toWav(await oc.startRendering()); return (trackCache[id] = { blob, url: URL.createObjectURL(blob), name: spec.name });
  };

  /* ---------- subtitles ---------- */
  SE.parseSRT = function (txt) {
    const out = [], ts = s => { const m = String(s).trim().match(/(?:(\d+):)?(\d+):(\d+)[.,](\d+)/); return m ? (+m[1] || 0) * 3600 + (+m[2]) * 60 + (+m[3]) + (+('0.' + m[4])) : NaN; };
    String(txt).replace(/\r/g, '').split(/\n\s*\n/).forEach(b => { const ln = b.split('\n').filter(Boolean); const i = ln.findIndex(l => l.includes('-->')); if (i < 0) return; const [a, c] = ln[i].split('-->'); const f = ts(a), t = ts(c); if (isFinite(f) && isFinite(t)) out.push({ from: f, to: t, text: ln.slice(i + 1).join(' ') }); });
    return out;
  };

  /* ---------- export ---------- */
  SE.exportPhoto = function (src, st) {
    const [sw, sh] = dims(src), [W, H] = SE.outSize(st, sw, sh), c = document.createElement('canvas'); c.width = W; c.height = H;
    SE.draw(c.getContext('2d'), W, H, src, st, 0);
    const png = st.cutout && st.cutBg === 'transparent';
    return new Promise(res => c.toBlob(b => res(b), png ? 'image/png' : 'image/jpeg', 0.92));
  };
  SE.frameBlob = function (video, st, at) {
    return new Promise(res => {
      const go = () => { const [sw, sh] = dims(video), [W, H] = SE.outSize(st, sw, sh), c = document.createElement('canvas'); c.width = W; c.height = H; SE.draw(c.getContext('2d'), W, H, video, Object.assign({}, st, { transition: 'none' }), at); c.toBlob(b => res(b), 'image/jpeg', 0.88); };
      if (Math.abs(video.currentTime - at) < 0.05 && video.readyState >= 2) go(); else { video.addEventListener('seeked', go, { once: true }); video.currentTime = at; }
    });
  };
  SE.outDuration = function (st, dur) {
    const a = st.trimStart || 0, b = st.trimEnd > 0 ? Math.min(st.trimEnd, dur) : dur; let cut = 0;
    (st.cuts || []).forEach(k => { const x = Math.max(a, k.a), y = Math.min(b, k.b); if (y > x) cut += y - x; });
    return Math.max(0, (b - a - cut) / (st.speed || 1));
  };
  SE.pickMime = function () {
    const c = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    return c.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
  };
  SE.canExportVideo = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);

  /* export the video by playing it through the canvas while recording. onProgress(0..1) */
  SE.exportVideo = async function (url, st, musicUrl, onProgress, ctl) {
    if (!SE.canExportVideo()) throw new Error('This browser can’t export edited video. Try Chrome, Edge, Firefox or Safari 16+.');
    ctl = ctl || {};
    const v = document.createElement('video'); v.src = url; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('Could not read the video.')); });
    const [sw, sh] = dims(v), [W, H] = SE.outSize(st, sw, sh), c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d');
    const start = st.trimStart || 0, end = st.trimEnd > 0 ? Math.min(st.trimEnd, v.duration) : v.duration, sp = st.speed || 1;
    const AC = window.AudioContext || window.webkitAudioContext; let ac = null, dest = null, music = null;
    const stream = c.captureStream(30);
    if (AC) {
      ac = new AC(); if (ac.state === 'suspended') await ac.resume(); dest = ac.createMediaStreamDestination();
      if (!st.muted && st.volume > 0) { try { const g = ac.createGain(); g.gain.value = st.volume / 100; ac.createMediaElementSource(v).connect(g); g.connect(dest); } catch (e) { } }
      if (musicUrl) { music = new Audio(musicUrl); music.loop = true; try { const g2 = ac.createGain(); g2.gain.value = (st.musicVol || 60) / 100; ac.createMediaElementSource(music).connect(g2); g2.connect(dest); } catch (e) { music = null; } }
      dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
    }
    const mime = SE.pickMime(), chunks = [];
    const rec = new MediaRecorder(stream, Object.assign({ videoBitsPerSecond: st.kind === 'reel' ? 3000000 : 2500000 }, mime ? { mimeType: mime } : {}, ac ? { audioBitsPerSecond: 128000 } : {}));
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise(res => { rec.onstop = res; });
    v.currentTime = start; await new Promise(r => { v.onseeked = r; });
    v.playbackRate = sp; v.muted = !ac;   // with WebAudio the sound goes to the recorder, not the speakers
    let wake = null; try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch (e) { }
    rec.start(250); await v.play(); if (music) { music.currentTime = st.musicStart || 0; music.play().catch(() => { }); }
    let alive = true;
    await new Promise(done => {
      const tick = () => {
        if (!alive) return;
        if (ctl.cancelled || v.ended || v.currentTime >= end - 0.03) { alive = false; done(); return; }
        const cut = (st.cuts || []).find(k => v.currentTime >= k.a && v.currentTime < k.b); if (cut) { v.currentTime = Math.min(cut.b, end); }
        SE.draw(ctx, W, H, v, st, v.currentTime); if (onProgress) onProgress(Math.min(1, (v.currentTime - start) / Math.max(0.1, end - start)));
        if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(tick); else requestAnimationFrame(tick);
      };
      tick(); const watchdog = setInterval(() => { if (!alive) { clearInterval(watchdog); return; } if (v.currentTime >= end - 0.03 || v.ended || ctl.cancelled) { alive = false; clearInterval(watchdog); done(); } }, 400);
    });
    SE.draw(ctx, W, H, v, st, Math.min(end, v.currentTime));
    v.pause(); if (music) music.pause(); await new Promise(r => setTimeout(r, 250)); rec.stop(); await stopped;
    stream.getTracks().forEach(t => t.stop()); if (ac) try { ac.close(); } catch (e) { } try { wake && wake.release(); } catch (e) { }
    if (ctl.cancelled) throw new Error('cancelled');
    const type = (rec.mimeType || mime || 'video/webm').split(';')[0];
    return { blob: new Blob(chunks, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm', width: W, height: H, seconds: SE.outDuration(st, v.duration) };
  };
})();
