/* =====================================================================
   Socio v12 — LIVE upgrades
   camera effects (blur / background / filters) · reactions · virtual gifts
   moderators (mute / remove) · record the broadcast and save it as a replay
   Works on top of live.js (direct WebRTC, ~12 viewers).
   ===================================================================== */
(function () {
  'use strict';
  const S = window.Socio; if (!S) return;
  const $ = S.$, esc = S.esc, say = S.say;
  const me = () => String((appData.profile && appData.profile.username) || '').replace(/^@/, '');
  const MAX_MB = 45;                                   // stay under typical storage upload limits

  /* ---------------- camera effects ---------------- */
  const FX = { none: 'None', smooth: 'Smooth skin', glow: 'Skin glow', bright: 'Face brightness', soft: 'Soft lighting', makeup: 'Makeup', whiten: 'Teeth/eye brighten', cartoon: 'Cartoon', anime: 'Anime', old: 'Old-age', baby: 'Baby face', bw: 'Black & white', vintage: 'Vintage', cine: 'Cinematic', golden: 'Golden hour', vhs: 'VHS', glitch: 'Glitch', rainbow: 'Rainbow light', night: 'Night vision' };
  const BG = { none: 'None', blur: 'Blur', sunset: 'Sunset', ocean: 'Ocean', night: 'Night sky', image: 'My image…' };
  const PART = { none: 'None', hearts: 'Floating hearts', roses: 'Falling roses', butterflies: 'Flying butterflies', snow: 'Snowfall', fire: 'Fire particles', sparkles: 'Golden sparkles', fireworks: 'Fireworks', lightning: 'Lightning' };
  const EXTRA_FILTER = { smooth: 'blur(1.2px) brightness(1.06) contrast(.95) saturate(1.1)', glow: 'brightness(1.12) saturate(1.25) contrast(.97) sepia(.12)', bright: 'brightness(1.22) contrast(1.02)', soft: 'brightness(1.08) contrast(.9) saturate(.95) blur(.6px)', makeup: 'saturate(1.45) contrast(1.05) hue-rotate(-6deg) brightness(1.04)', whiten: 'brightness(1.15) contrast(1.08) saturate(.9)', cartoon: 'contrast(1.9) saturate(1.8) brightness(1.05) blur(.4px)', anime: 'saturate(1.7) contrast(1.15) brightness(1.1) hue-rotate(8deg) blur(.8px)', old: 'grayscale(.85) sepia(.35) contrast(1.25) brightness(.92)', baby: 'brightness(1.15) saturate(1.1) contrast(.9) blur(1px)' };
  const FACE = { none: 'None', dog: 'Dog ears & nose 🐶', cat: 'Cat face 🐱', rabbit: 'Rabbit ears 🐰', butterfly: 'Butterfly crown 🦋', halo: 'Angel halo 😇', horns: 'Devil horns 😈', bigeyes: 'Big eyes', smallface: 'Small face', bigmouth: 'Funny big mouth', giantmouth: 'Giant mouth', slim: 'Face slimming', stretch: 'Face stretch', giant: 'Giant head', tiny: 'Tiny head', alien: 'Alien face', swap: 'Face swap', vanish: 'Disappearing face', float: 'Floating head', makeup: 'Makeup', lips: 'Lip colour', eyecolor: 'Eye colour', teeth: 'Teeth whitening', eyebright: 'Eye brightness', tone: 'Skin tone', facebright: 'Face brightness' };
  const VOICE = { none: 'Normal', funny: 'Funny voice', robot: 'Robot voice' };
  const FM = 'https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh@0.4.1633559619/';
  let fmesh = null, fmState = 'idle', faces = [], fmBusy = false;
  function loadFace() {
    if (fmState !== 'idle') return; fmState = 'loading';
    const sc = document.createElement('script'); sc.src = FM + 'face_mesh.js'; sc.crossOrigin = 'anonymous';
    sc.onload = () => { try { fmesh = new window.FaceMesh({ locateFile: f => FM + f }); fmesh.setOptions({ maxNumFaces: 2, refineLandmarks: true, minDetectionConfidence: .5, minTrackingConfidence: .5 }); fmesh.onResults(r => { faces = r.multiFaceLandmarks || []; }); fmState = 'ready'; } catch (e) { fmState = 'failed'; say('Face effects could not start on this device'); } };
    sc.onerror = () => { fmState = 'failed'; say('Face effects need an internet connection to load'); }; document.head.appendChild(sc);
  }
  const state = { face: 'none', voice: 'none', particle: 'none', fx: 'none', beauty: 0, bg: 'none', bgImg: null };
  let seg = null, segState = 'idle', segMask = null, segBusy = false;
  const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747/';

  function loadSeg() {
    if (segState !== 'idle') return; segState = 'loading';
    const s = document.createElement('script'); s.src = MP + 'selfie_segmentation.js'; s.crossOrigin = 'anonymous';
    s.onload = () => { try { seg = new window.SelfieSegmentation({ locateFile: f => MP + f }); seg.setOptions({ modelSelection: 1 }); seg.onResults(r => { segMask = r.segmentationMask; }); segState = 'ready'; } catch (e) { segFail(e); } };
    s.onerror = segFail; document.head.appendChild(s);
  }
  function segFail(e) { console.warn('segmentation', e); segState = 'failed'; if (state.bg !== 'none') { state.bg = 'none'; say('Background effects could not load on this connection.'); } }

  const FILTER = { bw: 'grayscale(1) contrast(1.1)', vintage: 'sepia(.55) contrast(1.1) saturate(1.25) brightness(.95)', cine: 'contrast(1.18) saturate(1.15) brightness(.96)', golden: 'sepia(.3) saturate(1.5) brightness(1.08)', vhs: 'saturate(1.4) contrast(1.1)', night: 'grayscale(1) brightness(1.4) contrast(1.5) sepia(1) hue-rotate(60deg) saturate(3)' };
  const GRAD = { sunset: ['#ff7e5f', '#feb47b', '#6a1b9a'], ocean: ['#0ea5e9', '#2563eb', '#0f172a'], night: ['#0f172a', '#312e81', '#000'] };

  S.setVoice = () => { };
  function voiceTrack(stream) {
    const at = stream.getAudioTracks()[0]; if (!at) return null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext, ac = new AC(); ac.resume && ac.resume();
      const src = ac.createMediaStreamSource(new MediaStream([at])), dest = ac.createMediaStreamDestination();
      const dry = ac.createGain(); src.connect(dry); dry.connect(dest);
      const rm = ac.createGain(); rm.gain.value = 0; const osc = ac.createOscillator(); osc.type = 'square'; osc.frequency.value = 55; osc.connect(rm.gain); osc.start(); const rg = ac.createGain(); rg.gain.value = 0; src.connect(rm); rm.connect(rg); rg.connect(dest);
      const dl = ac.createDelay(.1); dl.delayTime.value = .03; const lfo = ac.createOscillator(); lfo.frequency.value = 7; const lg = ac.createGain(); lg.gain.value = .014; lfo.connect(lg); lg.connect(dl.delayTime); lfo.start(); const fg = ac.createGain(); fg.gain.value = 0; src.connect(dl); dl.connect(fg); fg.connect(dest);
      S.setVoice = k => { state.voice = k; dry.gain.value = k === 'none' ? 1 : 0; rg.gain.value = k === 'robot' ? 1.6 : 0; fg.gain.value = k === 'funny' ? 1 : 0; };
      S.setVoice(state.voice); return dest.stream.getAudioTracks()[0];
    } catch (e) { console.warn('voice effects unavailable', e); return null; }
  }
  S.fxWrap = async function (stream) {
    const vt = stream.getVideoTracks()[0];
    if (!vt || !HTMLCanvasElement.prototype.captureStream) return stream;
    const vid = document.createElement('video'); vid.muted = true; vid.playsInline = true; vid.srcObject = new MediaStream([vt]);
    await vid.play().catch(() => { });
    await new Promise(r => { if (vid.videoWidth) r(); else { vid.onloadedmetadata = () => r(); setTimeout(r, 1500); } });
    const W = vid.videoWidth || 1280, H = vid.videoHeight || 720;
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    const cv = mk(), g = cv.getContext('2d'), bgc = mk(), bg = bgc.getContext('2d'), cp = mk(), cg = cp.getContext('2d');
    const canFilter = 'filter' in g; const t0 = performance.now(); let n = 0;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const sn = mk(), sg = sn.getContext('2d');
    const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185], MOUTH = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];
    function faceFx(lm, idx, t) {
      const p = i => ({ x: lm[i].x * W, y: lm[i].y * H }), mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      const L = p(234), R = p(454), T = p(10), C = p(152), N = p(1), w = Math.hypot(R.x - L.x, R.y - L.y), h = Math.hypot(T.x - C.x, T.y - C.y) || 1, roll = Math.atan2(R.y - L.y, R.x - L.x);
      const cx = (T.x + C.x) / 2, cy = (T.y + C.y) / 2, ux = (T.x - C.x) / h, uy = (T.y - C.y) / h, rx = Math.cos(roll), ry = Math.sin(roll);
      const le = mid(p(33), p(133)), re = mid(p(263), p(362)), mo = mid(p(13), p(14)), open = Math.hypot(p(13).x - p(14).x, p(13).y - p(14).y) > h * .05;
      const at = (b, a, u) => ({ x: b.x + rx * a + ux * u, y: b.y + ry * a + uy * u });
      const oval = (c, sx, sy) => { g.beginPath(); g.ellipse(c.x, c.y, sx, sy, roll, 0, 6.283); };
      const warp = (c, rad, sx, sy, rot) => { g.save(); g.beginPath(); g.arc(c.x, c.y, rad, 0, 6.283); g.clip(); g.translate(c.x, c.y); g.rotate(rot || 0); g.scale(sx, sy); g.rotate(-(rot || 0)); g.translate(-c.x, -c.y); g.drawImage(sn, 0, 0); g.restore(); };
      const poly = (ids, fill, op, a) => { g.save(); g.globalCompositeOperation = op; g.globalAlpha = a; g.fillStyle = fill; g.beginPath(); ids.forEach((i, k) => { const q = p(i); k ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y); }); g.closePath(); g.fill(); g.restore(); };
      const blob = (c, r, col, op, a) => { g.save(); g.globalCompositeOperation = op; g.globalAlpha = a; const gr = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(c.x, c.y, r, 0, 6.283); g.fill(); g.restore(); };
      const ell = (c, rw, rh, rot, fill) => { g.save(); g.translate(c.x, c.y); g.rotate(rot); g.fillStyle = fill; g.beginPath(); g.ellipse(0, 0, rw, rh, 0, 0, 6.283); g.fill(); g.restore(); };
      const tri = (a, b, c, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.closePath(); g.fill(); };
      const bob = Math.sin(t * 3) * h * .02, top = at(T, 0, h * .02), FC = { x: cx, y: cy };
      switch (state.face) {
        case 'dog': ell(at(T, -w * .34, -h * .02), w * .13, w * .24, roll + .35, '#7a4a21'); ell(at(T, w * .34, -h * .02), w * .13, w * .24, roll - .35, '#7a4a21'); ell(N, w * .09, w * .065, roll, '#111'); ell(at(N, -w * .02, w * .02), w * .025, w * .015, roll, 'rgba(255,255,255,.7)'); if (open) ell(at(mo, 0, -h * .1), w * .08, w * .11, roll, '#f472b6'); break;
        case 'cat': tri(at(T, -w * .42, -h * .02), at(T, -w * .12, h * .02), at(T, -w * .3, h * .3), '#555'); tri(at(T, w * .42, -h * .02), at(T, w * .12, h * .02), at(T, w * .3, h * .3), '#555'); tri(at(T, -w * .34, 0), at(T, -w * .2, 0), at(T, -w * .29, h * .17), '#f9a8d4'); tri(at(T, w * .34, 0), at(T, w * .2, 0), at(T, w * .29, h * .17), '#f9a8d4'); tri(at(N, -w * .04, h * .03), at(N, w * .04, h * .03), at(N, 0, -h * .01), '#f472b6'); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2; [-1, 1].forEach(sd => [-.04, 0, .04].forEach(o => { const s0 = at(N, sd * w * .16, o * h), s1 = at(N, sd * w * .5, o * h * 2.5 + h * .02); g.beginPath(); g.moveTo(s0.x, s0.y); g.lineTo(s1.x, s1.y); g.stroke(); })); break;
        case 'rabbit': [-1, 1].forEach(sd => { const c = at(T, sd * w * .2, h * .3); ell(c, w * .09, h * .34, roll + sd * .12, '#fff'); ell(c, w * .045, h * .26, roll + sd * .12, '#f9a8d4'); }); ell(N, w * .045, w * .035, roll, '#f472b6'); break;
        case 'butterfly': for (let k = -3; k <= 3; k++) { const c = at(top, k * w * .14, h * .02 - Math.abs(k) * h * .012 + Math.sin(t * 4 + k) * h * .012); g.save(); g.translate(c.x, c.y); g.rotate(roll + k * .12); g.font = w * .17 + 'px serif'; g.textAlign = 'center'; g.fillText('🦋', 0, 0); g.restore(); } break;
        case 'halo': { const c = at(T, 0, h * .2 + bob); g.save(); g.strokeStyle = '#fde047'; g.lineWidth = w * .045; g.shadowColor = '#facc15'; g.shadowBlur = 25; g.beginPath(); g.ellipse(c.x, c.y, w * .32, w * .08, roll, 0, 6.283); g.stroke(); g.restore(); break; }
        case 'horns': [-1, 1].forEach(sd => tri(at(T, sd * w * .3, -h * .02), at(T, sd * w * .12, h * .04), at(T, sd * w * .38, h * .26), '#dc2626')); break;
        case 'bigeyes': warp(le, w * .11, 1.7, 1.7); warp(re, w * .11, 1.7, 1.7); break;
        case 'bigmouth': warp(mo, w * .2, 1.7, 1.7); break;
        case 'giantmouth': warp(mo, w * .26, 2.4, 2.4); break;
        case 'smallface': warp(FC, w * .75, .8, .8); break;
        case 'tiny': warp(FC, w * .85, .5, .5); break;
        case 'giant': warp(FC, w * .9, 1.6, 1.6); break;
        case 'slim': warp(FC, w * .85, .86, 1, roll); break;
        case 'stretch': warp(FC, w * .85, 1, 1.45, roll); break;
        case 'alien': warp(FC, w * .85, .9, 1.3, roll); g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgba(110,255,120,.6)'; oval(FC, w * .55, h * .62); g.fill(); g.restore(); ell(le, w * .08, w * .12, roll + .35, '#000'); ell(re, w * .08, w * .12, roll - .35, '#000'); break;
        case 'vanish': g.save(); oval(FC, w * .58, h * .62); g.clip(); g.globalAlpha = (Math.sin(t * 1.6) + 1) / 2; g.filter = 'blur(38px)'; g.drawImage(sn, 0, 0); g.restore(); break;
        case 'float': { const d = Math.sin(t * 2) * h * .09 - h * .06; g.save(); oval(FC, w * .58, h * .62); g.clip(); g.filter = 'blur(38px)'; g.drawImage(sn, 0, 0); g.restore(); g.save(); g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 20; oval({ x: cx, y: cy + d }, w * .55, h * .6); g.clip(); g.drawImage(sn, 0, d); g.restore(); break; }
        case 'swap':
          if (faces.length >= 2) { const o = faces[1 - idx], oc = { x: (o[10].x + o[152].x) / 2 * W, y: (o[10].y + o[152].y) / 2 * H }, ow = Math.hypot((o[454].x - o[234].x) * W, (o[454].y - o[234].y) * H), orl = Math.atan2((o[454].y - o[234].y) * H, (o[454].x - o[234].x) * W); g.save(); oval(FC, w * .52, h * .58); g.clip(); g.translate(cx, cy); g.rotate(roll - orl); g.scale(w / ow, w / ow); g.translate(-oc.x, -oc.y); g.drawImage(sn, 0, 0); g.restore(); }
          else warp(FC, w * .6, -1, 1, 0);
          break;
        case 'lips': poly(LIPS, '#e11d48', 'multiply', .65); break;
        case 'makeup': blob(p(50), w * .13, 'rgba(255,90,130,.9)', 'multiply', .55); blob(p(280), w * .13, 'rgba(255,90,130,.9)', 'multiply', .55); blob(at(le, 0, h * .03), w * .11, 'rgba(150,80,220,.9)', 'multiply', .45); blob(at(re, 0, h * .03), w * .11, 'rgba(150,80,220,.9)', 'multiply', .45); poly(LIPS, '#be123c', 'multiply', .55); break;
        case 'eyecolor': if (lm.length > 473) [468, 473].forEach(i => { const c = p(i), r = Math.abs(lm[i + 1].x - lm[i + 3].x) * W / 2 || w * .035; g.save(); g.globalCompositeOperation = 'color'; g.fillStyle = 'hsl(' + ((t * 40) % 360) + ',90%,55%)'; g.beginPath(); g.arc(c.x, c.y, r * 1.05, 0, 6.283); g.fill(); g.restore(); }); break;
        case 'teeth': if (open) poly(MOUTH, '#ffffff', 'soft-light', .9); break;
        case 'eyebright': blob(le, w * .08, 'rgba(255,255,255,1)', 'soft-light', .9); blob(re, w * .08, 'rgba(255,255,255,1)', 'soft-light', .9); break;
        case 'tone': blob(FC, w * .62, 'rgba(255,185,125,1)', 'soft-light', .6); break;
        case 'facebright': blob(FC, w * .65, 'rgba(255,255,255,1)', 'soft-light', .85); break;
      }
    }

    function background(t) {                                // person over chosen background -> bgc
      bg.clearRect(0, 0, W, H); bg.globalCompositeOperation = 'source-over';
      bg.drawImage(segMask, 0, 0, W, H); bg.globalCompositeOperation = 'source-in'; bg.drawImage(vid, 0, 0, W, H);
      bg.globalCompositeOperation = 'destination-over';
      if (state.bg === 'blur') { if (canFilter) bg.filter = 'blur(16px)'; bg.drawImage(vid, 0, 0, W, H); bg.filter = 'none'; }
      else if (state.bg === 'image' && state.bgImg) { const im = state.bgImg, r = Math.max(W / im.width, H / im.height); bg.drawImage(im, (W - im.width * r) / 2, (H - im.height * r) / 2, im.width * r, im.height * r); }
      else if (GRAD[state.bg]) { const gr = bg.createLinearGradient(0, 0, W, H); GRAD[state.bg].forEach((c, i, a) => gr.addColorStop(i / (a.length - 1), c)); bg.fillStyle = gr; bg.fillRect(0, 0, W, H); }
      else { bg.drawImage(vid, 0, 0, W, H); }
      bg.globalCompositeOperation = 'source-over';
    }
    function frame() {
      const t = (performance.now() - t0) / 1000; n++;
      let src = vid;
      if (state.bg !== 'none') {
        loadSeg();
        if (seg && segState === 'ready' && !segBusy && n % 2 === 0) { segBusy = true; seg.send({ image: vid }).catch(() => { }).finally(() => { segBusy = false; }); }
        if (segMask && segState === 'ready') { background(t); src = bgc; }
      }
      let f = FILTER[state.fx] || EXTRA_FILTER[state.fx] || ''; if (state.fx === 'rainbow') f = 'hue-rotate(' + ((t * 60) % 360).toFixed(0) + 'deg) saturate(1.6)';
      const b = state.beauty; if (b > 0) f += ' brightness(' + (1 + b / 700).toFixed(3) + ') contrast(' + (1 - b / 1200).toFixed(3) + ') saturate(' + (1 + b / 800).toFixed(3) + ') blur(' + (b / 110).toFixed(2) + 'px)';
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      if (canFilter) g.filter = f.trim() || 'none'; g.drawImage(src, 0, 0, W, H); if (canFilter) g.filter = 'none';
      switch (state.fx) {
        case 'cine': { g.globalCompositeOperation = 'soft-light'; const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(0,110,140,.5)'); gr.addColorStop(1, 'rgba(255,140,40,.5)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H * .11); g.fillRect(0, H * .89, W, H * .11); break; }
        case 'golden': { g.globalCompositeOperation = 'soft-light'; g.fillStyle = 'rgba(255,170,60,.45)'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'screen'; const gr = g.createRadialGradient(W, 0, 0, W, 0, W * .9); gr.addColorStop(0, 'rgba(255,200,100,.35)'); gr.addColorStop(1, 'rgba(255,200,100,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; break; }
        case 'vhs': { cg.drawImage(cv, 0, 0); g.globalAlpha = .28; g.drawImage(cp, 5, 0); g.globalAlpha = 1; g.fillStyle = 'rgba(0,0,0,.14)'; for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1); const y = (t * 140) % H; g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, y, W, 14); if (n % 17 < 3) { const sy = rnd(0, H - 30); g.drawImage(cp, 0, sy, W, 18, rnd(-14, 14), sy, W, 18); } g.fillStyle = 'rgba(255,255,255,.85)'; g.font = 'bold ' + Math.round(H / 24) + 'px monospace'; g.fillText('PLAY ▶', W * .04, H * .09); break; }
        case 'glitch': { if (Math.sin(t * 5) > .55 || n % 41 < 4) { cg.drawImage(cv, 0, 0); for (let i = 0; i < 4; i++) { const sy = rnd(0, H - 40), sh = rnd(8, 40); g.drawImage(cp, 0, sy, W, sh, rnd(-40, 40), sy, W, sh); } g.globalCompositeOperation = 'screen'; g.globalAlpha = .35; g.fillStyle = '#ff0040'; g.fillRect(0, rnd(0, H), W, rnd(2, 10)); g.fillStyle = '#00ffe0'; g.fillRect(0, rnd(0, H), W, rnd(2, 8)); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; } break; }
        case 'rainbow': { g.globalCompositeOperation = 'soft-light'; const gr = g.createLinearGradient(((t * 200) % (W * 2)) - W, 0, ((t * 200) % (W * 2)) + W, H); ['#f00', '#ff0', '#0f0', '#0ff', '#00f', '#f0f', '#f00'].forEach((c, i, a) => gr.addColorStop(i / (a.length - 1), c)); g.globalAlpha = .55; g.fillStyle = gr; g.fillRect(0, 0, W, H); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; break; }
        case 'night': { const gr = g.createRadialGradient(W / 2, H / 2, H * .25, W / 2, H / 2, H * .85); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.75)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(160,255,160,.35)'; for (let i = 0; i < 160; i++) g.fillRect(rnd(0, W), rnd(0, H), 2, 2); break; }
      }
      g.globalCompositeOperation = 'source-over';
      if (state.face !== 'none') { loadFace(); if (fmesh && fmState === 'ready' && !fmBusy && n % 2 === 0) { fmBusy = true; fmesh.send({ image: vid }).catch(() => { }).finally(() => { fmBusy = false; }); } if (faces.length) { sg.drawImage(cv, 0, 0); faces.forEach((lm, i) => { try { faceFx(lm, i, t); } catch (e) { } }); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.filter = 'none'; } }
      particles(g, t, W, H);
    }
    const P = []; let fwT = 0, boltT = 0;
    function particles(g, t, W, H) {
      const k = state.particle; if (!k || k === 'none') { P.length = 0; return; }
      const emoji = { hearts: ['❤️', '💖', '💗'], roses: ['🌹'], butterflies: ['🦋'], snow: ['❄️', '•'], fire: ['🔥'], sparkles: ['✨', '⭐'] }[k];
      if (emoji && P.length < 70 && Math.random() < .5) { const up = k === 'hearts' || k === 'butterflies' || k === 'fire'; P.push({ x: rnd(0, W), y: up ? H + 30 : -30, vx: rnd(-.6, .6), vy: (up ? -1 : 1) * rnd(1.5, 4), s: rnd(22, 52), e: emoji[Math.floor(Math.random() * emoji.length)], ph: rnd(0, 6) }); }
      if (emoji) { g.textAlign = 'center'; for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; p.x += p.vx + Math.sin(t * 2 + p.ph) * (k === 'butterflies' ? 2.2 : .8); p.y += p.vy; g.font = p.s + 'px serif'; g.fillText(p.e, p.x, p.y); if (p.y < -60 || p.y > H + 60) P.splice(i, 1); } }
      if (k === 'fireworks') { if (t - fwT > .9) { fwT = t; const cx = rnd(W * .15, W * .85), cy = rnd(H * .12, H * .5), col = 'hsl(' + Math.floor(rnd(0, 360)) + ',100%,60%)'; for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283, sp = rnd(2, 6); P.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, col, fw: 1 }); } }
        for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; if (!p.fw) { P.splice(i, 1); continue; } p.x += p.vx; p.y += p.vy; p.vy += .06; p.life -= .017; if (p.life <= 0) { P.splice(i, 1); continue; } g.globalAlpha = p.life; g.fillStyle = p.col; g.beginPath(); g.arc(p.x, p.y, 3, 0, 6.283); g.fill(); } g.globalAlpha = 1; }
      if (k === 'lightning') { if (t - boltT > 2.2 + Math.random()) { boltT = t; } const d = t - boltT; if (d < .18) { g.fillStyle = 'rgba(255,255,255,' + (.35 * (1 - d / .18)).toFixed(2) + ')'; g.fillRect(0, 0, W, H); g.strokeStyle = 'rgba(190,210,255,.95)'; g.lineWidth = 4; g.beginPath(); let x = (boltT * 9973 % 1) * W * .6 + W * .2, y = 0; g.moveTo(x, y); while (y < H * .8) { x += rnd(-40, 40); y += rnd(30, 70); g.lineTo(x, y); } g.stroke(); } }
    }
    frame(); const timer = setInterval(frame, 1000 / 30);
    const out = cv.captureStream(30), ct = out.getVideoTracks()[0];
    const vtrack = voiceTrack(stream); if (vtrack) out.addTrack(vtrack); else stream.getAudioTracks().forEach(a => out.addTrack(a));
    const origStop = ct.stop.bind(ct);
    ct.stop = () => { origStop(); clearInterval(timer); try { vt.stop(); } catch (e) { } vid.srcObject = null; };
    S._fxStream = out; return out;
  };

  /* ---------------- live UI (host + viewer) ---------------- */
  const GIFTS = [['🌹', 'Rose'], ['🎁', 'Gift'], ['👑', 'Crown'], ['🚀', 'Rocket'], ['🦁', 'Lion'], ['💎', 'Diamond']];
  const REACTS = ['❤️', '🔥', '😂', '😮', '👏'];
  let ctxNow = null, role = null, mods = new Set(), mutedUntil = 0, modTimer = null, rec = null;
  const hostName = () => (role === 'view' && ctxNow && ctxNow.host && ctxNow.host.username) || (role === 'host' ? me() : '');
  const sendX = p => { try { ctxNow.ch.send({ type: 'broadcast', event: 'x12', payload: Object.assign({ from: me() }, p) }); } catch (e) { } };
  const screenEl = () => document.querySelector('.live-screen');
  const canModerate = () => role === 'host' || mods.has(me());

  function floatEmoji(e) { const box = $('lv-hearts'); if (!box) return; const h = document.createElement('span'); h.className = 'lv-heart'; h.textContent = e; h.style.left = (55 + Math.random() * 35) + '%'; box.appendChild(h); setTimeout(() => h.remove(), 2200); }
  function showGift(g, name) { const sc = screenEl(); if (!sc) return; const d = document.createElement('div'); d.className = 'lx-gift'; d.innerHTML = g[0] + '<small>' + esc(name) + ' sent ' + esc(g[1]) + '</small>'; sc.appendChild(d); setTimeout(() => d.remove(), 2500); }

  S.liveMuted = () => Date.now() < mutedUntil;
  S.liveX = function (p, r) {
    if (!p || !ctxNow) return;
    const trusted = p.from === hostName() || mods.has(p.from);
    if (p.t === 'react' && REACTS.includes(p.e)) floatEmoji(p.e);
    else if (p.t === 'gift') { const g = GIFTS.find(x => x[0] === p.g); if (!g) return; showGift(g, p.from || 'Someone'); S.liveAddMsg && S.liveAddMsg('', '🎁 @' + p.from + ' sent a ' + g[1], true); if (role === 'host') { ctxNow.gifts = (ctxNow.gifts || 0) + 1; const c = $('lx-gc'); if (c) c.textContent = ctxNow.gifts; } }
    else if (p.t === 'mods' && role === 'view' && p.from === hostName() && Array.isArray(p.list)) mods = new Set(p.list.slice(0, 20).map(String));
    else if (p.t === 'mute' && p.user === me() && trusted) { mutedUntil = Date.now() + Math.min(120, Math.max(1, Number(p.mins) || 5)) * 60000; say('You were muted for ' + (Number(p.mins) || 5) + ' min by @' + p.from); }
    else if (p.t === 'kick' && p.user === me() && trusted && role === 'view') { say('You were removed from this live.'); S.liveLeave && S.liveLeave(); }
  };

  function tray(html) { const sc = screenEl(); const old = sc.querySelector('.lx-tray'); if (old) { old.remove(); if (old.dataset.k === html.slice(0, 40)) return null; } const d = document.createElement('div'); d.className = 'lx-tray'; d.dataset.k = html.slice(0, 40); d.innerHTML = html + '<div class="sx-actions"><button class="btn btn-secondary" data-x>Close</button></div>'; sc.appendChild(d); d.querySelector('[data-x]').onclick = () => d.remove(); return d; }
  function effectsTray() {
    const d = tray('<h4>Effects</h4><div class="lx-chips" id="lx-fx">' + Object.keys(FX).map(k => '<button data-k="' + k + '" class="' + (state.fx === k ? 'on' : '') + '">' + FX[k] + '</button>').join('') + '</div>' +
      '<h4>Face effects</h4><div class=\"lx-chips\" id=\"lx-face\">' + Object.keys(FACE).map(k => '<button data-k=\"' + k + '\" class=\"' + (state.face === k ? 'on' : '') + '\">' + FACE[k] + '</button>').join('') + '</div>' +
      '<h4>Voice</h4><div class=\"lx-chips\" id=\"lx-vo\">' + Object.keys(VOICE).map(k => '<button data-k=\"' + k + '\" class=\"' + (state.voice === k ? 'on' : '') + '\">' + VOICE[k] + '</button>').join('') + '</div>' +
      '<h4>Particles</h4><div class=\"lx-chips\" id=\"lx-pt\">' + Object.keys(PART).map(k => '<button data-k=\"' + k + '\" class=\"' + (state.particle === k ? 'on' : '') + '\">' + PART[k] + '</button>').join('') + '</div>' +
      '<h4>Background</h4><div class="lx-chips" id="lx-bg">' + Object.keys(BG).map(k => '<button data-k="' + k + '" class="' + (state.bg === k ? 'on' : '') + '">' + BG[k] + '</button>').join('') + '</div><input type="file" id="lx-img" accept="image/*" hidden>' +
      '<h4>Beauty (smooth &amp; brighten)</h4><input type="range" id="lx-beauty" min="0" max="100" value="' + state.beauty + '">' +
      '<p class="muted-line" style="color:#aaa;font-size:.72rem">Effects run on your device. Keep this tab open and visible while you stream.</p>'); if (!d) return;
    const mark = (box, k) => box.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
    d.querySelector('#lx-fx').onclick = e => { const k = e.target.dataset && e.target.dataset.k; if (!k) return; state.fx = k; mark(d.querySelector('#lx-fx'), k); };
    d.querySelector('#lx-face').onclick = e => { const k = e.target.dataset && e.target.dataset.k; if (!k) return; state.face = k; mark(d.querySelector('#lx-face'), k); if (k !== 'none') say('Keep your face in view — effects load in a few seconds'); };
    d.querySelector('#lx-vo').onclick = e => { const k = e.target.dataset && e.target.dataset.k; if (!k) return; S.setVoice(k); mark(d.querySelector('#lx-vo'), k); };
    d.querySelector('#lx-pt').onclick = e => { const k = e.target.dataset && e.target.dataset.k; if (!k) return; state.particle = k; mark(d.querySelector('#lx-pt'), k); };
    d.querySelector('#lx-bg').onclick = e => { const k = e.target.dataset && e.target.dataset.k; if (!k) return; if (k === 'image') { d.querySelector('#lx-img').click(); return; } state.bg = k; mark(d.querySelector('#lx-bg'), k); };
    d.querySelector('#lx-img').onchange = e => { const f = e.target.files[0]; if (!f) return; const im = new Image(); im.onload = () => { state.bgImg = im; state.bg = 'image'; mark(d.querySelector('#lx-bg'), 'image'); }; im.src = URL.createObjectURL(f); };
    d.querySelector('#lx-beauty').oninput = e => { state.beauty = Number(e.target.value); };
  }
  function giftTray() { const d = tray('<h4>Send a gift</h4><div class="lx-chips">' + GIFTS.map(g => '<button data-g="' + g[0] + '" style="font-size:1.4rem">' + g[0] + '<small style="font-size:.7rem;display:block">' + g[1] + '</small></button>').join('') + '</div><p class="muted-line" style="color:#aaa;font-size:.72rem">Gifts are free for now.</p>'); if (!d) return; d.onclick = e => { const b = e.target.closest('[data-g]'); if (!b) return; sendX({ t: 'gift', g: b.dataset.g }); const g = GIFTS.find(x => x[0] === b.dataset.g); showGift(g, 'You'); d.remove(); }; }
  function modsTray() { const list = [...mods]; const d = tray('<h4>Moderators</h4><p class="muted-line" style="color:#aaa;font-size:.75rem">Tap a name in the chat to make someone a moderator, mute them or remove them. Moderators can mute and remove viewers.</p>' + (list.map(m => '<p>@' + esc(m) + ' <button class="btn btn-secondary" data-rm="' + esc(m) + '">Remove</button></p>').join('') || '<p style="opacity:.7">No moderators yet.</p>')); if (!d) return; d.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { mods.delete(b.dataset.rm); broadcastMods(); d.remove(); }); }
  const broadcastMods = () => sendX({ t: 'mods', list: [...mods] });

  function personMenu(name) {
    if (!canModerate() || !name || name === me() || name === hostName()) return;
    const sc = screenEl(); const d = tray('<h4>@' + esc(name) + '</h4><div class="lx-chips"><button data-a="m5">Mute 5 min</button><button data-a="m30">Mute 30 min</button><button data-a="kick">Remove from live</button>' + (role === 'host' ? '<button data-a="mod">' + (mods.has(name) ? 'Remove moderator' : 'Make moderator') + '</button>' : '') + '</div>'); if (!d) return;
    d.onclick = e => { const a = e.target.dataset && e.target.dataset.a; if (!a) return; if (a === 'm5' || a === 'm30') { sendX({ t: 'mute', user: name, mins: a === 'm5' ? 5 : 30 }); say('Muted @' + name); } else if (a === 'kick') { sendX({ t: 'kick', user: name }); say('Removed @' + name); } else if (a === 'mod') { mods.has(name) ? mods.delete(name) : mods.add(name); broadcastMods(); say(mods.has(name) ? '@' + name + ' is now a moderator' : 'Moderator removed'); } d.remove(); };
  }

  /* ---------------- recording ---------------- */
  function toggleRec() {
    if (rec && rec.mr.state !== 'inactive') { rec.mr.stop(); return; }
    if (!window.MediaRecorder) { say('Recording isn’t supported in this browser.'); return; }
    const mime = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(m => MediaRecorder.isTypeSupported(m));
    let mr; try { mr = new MediaRecorder(ctxNow.stream, mime ? { mimeType: mime, videoBitsPerSecond: 800000, audioBitsPerSecond: 64000 } : undefined); } catch (e) { say('Could not start recording.'); return; }
    rec = { mr, chunks: [], bytes: 0, mime: mr.mimeType || 'video/webm' };
    mr.ondataavailable = e => { if (e.data && e.data.size) { rec.chunks.push(e.data); rec.bytes += e.data.size; if (rec.bytes > MAX_MB * 1048576 && mr.state !== 'inactive') { say('Recording reached the ' + MAX_MB + ' MB limit and stopped.'); mr.stop(); } } };
    mr.onstop = () => { const b = $('lx-rec'); if (b) b.innerHTML = '<i class="fa-solid fa-circle"></i>'; const r = rec; if (r && !r.saving) finishRec(r, ctxNow ? ctxNow.id : r.liveId); };
    rec.liveId = ctxNow.id; mr.start(1000); const b = $('lx-rec'); if (b) b.innerHTML = '<span class="lx-rec"></span>REC'; say('Recording started');
  }
  function finishRec(r, liveId) {
    if (r.saving || !r.chunks.length) return; r.saving = true;
    const blob = new Blob(r.chunks, { type: r.mime.split(';')[0] }); const url = URL.createObjectURL(blob);
    const sh = S.sheet('Save your broadcast', '<video controls playsinline src="' + url + '" style="width:100%;max-height:260px;border-radius:12px;background:#000"></video><p class="muted-line">' + (blob.size / 1048576).toFixed(1) + ' MB. Save it to your profile as a replay, or download it.</p><div class="sx-actions" style="flex-wrap:wrap"><button class="btn btn-secondary" id="rc-d">Discard</button><button class="btn btn-secondary" id="rc-dl">Download</button><button class="btn" id="rc-up">Save to my profile</button></div>', { cls: 'sx-small' });
    $('rc-d').onclick = () => sh.close();
    $('rc-dl').onclick = () => { const a = document.createElement('a'); a.href = url; a.download = 'socio-live-' + Date.now() + (r.mime.includes('mp4') ? '.mp4' : '.webm'); document.body.appendChild(a); a.click(); a.remove(); };
    $('rc-up').onclick = async () => { $('rc-up').disabled = true; try { const ext = r.mime.includes('mp4') ? 'mp4' : 'webm'; const up = await uploadMedia(new File([blob], 'live.' + ext, { type: blob.type }), 'lives'); const { error } = await sb.from('live_streams').update({ recording_url: up.url }).eq('id', liveId); if (error) throw error; say('Saved — it shows under “Live replays” on your profile'); sh.close(); } catch (e) { say('Could not upload (' + S.err(e) + '). Use Download instead.'); $('rc-up').disabled = false; } };
  }
  S.liveEnd = function (h) {
    clearInterval(modTimer);
    if (rec && rec.mr.state !== 'inactive') { rec.liveId = h.id; rec.mr.stop(); }
    if (h.gifts) say('You received ' + h.gifts + ' gift' + (h.gifts === 1 ? '' : 's') + ' 🎁');
    setTimeout(() => { ctxNow = null; role = null; mods = new Set(); rec = null; }, 1500);
  };

  /* ---------------- buttons ---------------- */
  S.liveUI = function (kind, c) {
    ctxNow = c; role = kind; mods = new Set(); mutedUntil = 0; rec = null; const sc = screenEl(); if (!sc) return;
    const acts = sc.querySelector('.lv-actions'); const msgs = $('lv-msgs');
    if (msgs) msgs.addEventListener('click', e => { const s = e.target.closest('strong'); if (s) personMenu(s.textContent.trim()); });
    const add = (id, html, title, fn, before) => { const b = document.createElement('button'); b.id = id; b.type = 'button'; b.title = title; b.innerHTML = html; b.onclick = fn; if (before) acts.insertBefore(b, before); else acts.appendChild(b); return b; };
    if (kind === 'host') {
      const endBtn = $('lv-end');
      if (S._fxStream && c.stream === S._fxStream) add('lx-fxb', '<i class="fa-solid fa-wand-magic-sparkles"></i>', 'Effects', effectsTray, endBtn);
      add('lx-rec', '<i class="fa-solid fa-circle"></i>', 'Record this live', toggleRec, endBtn);
      add('lx-mod', '<i class="fa-solid fa-user-shield"></i>', 'Moderators', modsTray, endBtn);
      const top = sc.querySelector('.lv-top'); if (top) top.insertAdjacentHTML('beforeend', '<span title="Gifts received">🎁 <span id="lx-gc">0</span></span>');
      modTimer = setInterval(broadcastMods, 10000);
    } else {
      add('lx-gift', '<i class="fa-solid fa-gift"></i>', 'Send a gift', giftTray);
      const rx = document.createElement('div'); rx.className = 'lx-rx'; rx.innerHTML = REACTS.map(e => '<button type="button" data-e="' + e + '">' + e + '</button>').join(''); sc.appendChild(rx);
      rx.onclick = ev => { const b = ev.target.closest('[data-e]'); if (!b) return; sendX({ t: 'react', e: b.dataset.e }); floatEmoji(b.dataset.e); };
    }
  };
})();
