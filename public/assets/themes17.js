/* Socio v17 — 80 normal + 50 legendary generated themes.
   Deterministic (seeded) so every user gets the same palette for the same theme. */
(function () {
  'use strict';
  function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hsl(h, s, l) {
    h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
    const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    const x = v => Math.round(v * 255).toString(16).padStart(2, '0');
    return '#' + x(f(0)) + x(f(8)) + x(f(4));
  }
  const A = ['Violet', 'Coral', 'Amber', 'Jade', 'Indigo', 'Rose', 'Teal', 'Scarlet', 'Lilac', 'Mint', 'Copper', 'Azure', 'Plum', 'Lime', 'Peach', 'Slate', 'Ruby', 'Cyan', 'Honey', 'Orchid', 'Cherry', 'Sky', 'Moss', 'Berry', 'Ivory', 'Storm', 'Dusk', 'Dawn', 'Frost', 'Ember'];
  const B = ['Wave', 'Bloom', 'Haze', 'Glow', 'Drift', 'Pulse', 'Mist', 'Spark', 'Tide', 'Shade', 'Rush', 'Veil', 'Lagoon', 'Meadow', 'Canyon', 'Breeze', 'Prism', 'Horizon', 'Velvet', 'Garden', 'Fade', 'Echo', 'Cloud', 'Flare', 'Reef', 'Grove', 'Cove', 'Peak', 'Field', 'Night'];
  const LA = ['Royal', 'Mythic', 'Eternal', 'Celestial', 'Imperial', 'Solar', 'Lunar', 'Phantom', 'Divine', 'Radiant', 'Obsidian', 'Sovereign', 'Infinite', 'Astral', 'Titan', 'Noble', 'Regal', 'Cosmic', 'Primal', 'Crowned'];
  const LB = ['Dragon', 'Phoenix', 'Nebula', 'Crown', 'Aurora', 'Galaxy', 'Empire', 'Comet', 'Eclipse', 'Throne', 'Storm', 'Zenith', 'Oracle', 'Legend', 'Dynasty', 'Inferno', 'Voyager', 'Sapphire', 'Monarch', 'Valkyrie'];
  const HUE = { Violet: 270, Coral: 12, Amber: 38, Jade: 155, Indigo: 242, Rose: 340, Teal: 175, Scarlet: 355, Lilac: 285, Mint: 150, Copper: 22, Azure: 208, Plum: 300, Lime: 90, Peach: 25, Slate: 215, Ruby: 348, Cyan: 186, Honey: 45, Orchid: 310, Cherry: 350, Sky: 200, Moss: 110, Berry: 320, Ivory: 50, Storm: 225, Dusk: 265, Dawn: 18, Frost: 195, Ember: 15 };
  const used = new Set();
  function slugOf(name) { let s = name.toLowerCase().replace(/[^a-z]/g, ''); while (used.has(s)) s += 'x'; used.add(s); return s; }
  function make(count, seed, leg) {
    const r = rng(seed), out = [], seen = new Set();
    let guard = 0;
    while (out.length < count && guard++ < 5000) {
      const a = (leg ? LA : A)[Math.floor(r() * (leg ? LA : A).length)], b = (leg ? LB : B)[Math.floor(r() * (leg ? LB : B).length)];
      const name = a + ' ' + b; if (seen.has(name)) continue; seen.add(name);
      const h = leg ? Math.floor(r() * 360) : ((HUE[a] || 0) + Math.floor(r() * 14) - 7);
      const spread = leg ? 40 + Math.floor(r() * 140) : 25 + Math.floor(r() * 80);
      const sat = leg ? 88 + Math.floor(r() * 12) : 62 + Math.floor(r() * 28);
      const lit = leg ? 58 + Math.floor(r() * 10) : 56 + Math.floor(r() * 12);
      const pa = hsl(h, sat, lit), pb = hsl(h + spread, sat, leg ? lit + 4 : lit - 2);
      const pbg = hsl(h + 10, leg ? 70 : 38, leg ? 4 : 7);
      out.push({ slug: slugOf((leg ? 'legend ' : '') + name), name, pa, pb, pbg, ptext: '#ffffff', leg: !!leg });
    }
    return out;
  }
  window.SOCIO_THEMES = { normal: make(80, 20260101, false), legendary: make(50, 20260202, true) };
})();
