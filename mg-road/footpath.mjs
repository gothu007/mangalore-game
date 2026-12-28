// Kerbs, footpaths, open frontage, compound walls and railings on both sides of MG Road.
import { THREE, rng } from './core.mjs';

// ---------------------------------------------------------------- compound wall layout
// Institutions and grounds that sit behind a boundary wall. Shop fronts and landmark forecourts stay open.
const WALL_AREAS = [
  { area: 'Mangala Stadium', style: 'stadium' },
  { area: 'Karavali Exhibition Grounds', style: 'exhibition' },
];
const WALL_CAMPUS = [{ ids: [103738568, 103738570], style: 'college', extend: 36 }]; // SDM BBM and Law colleges share one campus
const WALL_BUILDINGS = { 491608631: 'laterite', 330376856: 'plaster', 330376861: 'laterite', 380340869: 'plaster', 491608662: 'old' };
const wallCache = new WeakMap();

// Frontage taken by compound walls: [{ side, s0, s1, style, landmark }], sorted by s. Walls stand at |u| 12.5 to 13.
// landmark: true means the landmarks module builds that wall, and this module leaves it alone.
export function WALL_INTERVALS(ctx) {
  if (wallCache.has(ctx)) return wallCache.get(ctx);
  const wanted = [];
  const want = (side, s0, s1, style, landmark = false) => wanted.push({ side, s0, s1, style, landmark });
  for (const w of WALL_AREAS) {
    const area = ctx.data.areas.find(a => a.name === w.area); if (!area) continue;
    const near = area.pts.map(p => ctx.spine.locate(...p)), ss = near.map(p => p.s);
    want(Math.sign(near[0].u), Math.max(Math.min(...ss), 0) + 1, Math.max(...ss) - 2, w.style);
  }
  for (const c of WALL_CAMPUS) {
    const list = ctx.buildings.filter(b => c.ids.includes(b.id)); if (!list.length) continue;
    const end = Math.max(...list.map(b => b.s1));
    want(list[0].side, Math.min(...list.map(b => b.s0)) + 2, end, c.style, true);
    want(list[0].side, end + .6, end + c.extend, c.style);
  }
  for (const b of ctx.buildings) if (WALL_BUILDINGS[b.id] && b.uMin >= 19) want(b.side, b.s0, b.s1, WALL_BUILDINGS[b.id]);

  // Cut out side roads, reserved plots, near buildings and earlier walls, sampling every half metre.
  const out = [];
  for (const w of wanted) {
    const taken = [...out];
    const free = s => !ctx.isOpen(s, w.side, 5)
      && !ctx.buildings.some(b => b.side === w.side && b.uMin < 19 && s > b.s0 - 2.5 && s < b.s1 + 2.5)
      && !ctx.reserved.some(r => r.side === w.side && s > r.s0 - 2.5 && s < r.s1 + 2.5)
      && !taken.some(t => t.side === w.side && s > t.s0 - .5 && s < t.s1 + .5);
    let start = null;
    for (let s = Math.ceil(w.s0 * 2) / 2; s <= w.s1 + .5; s += .5) {
      const ok = s <= w.s1 && free(s);
      if (ok && start === null) start = s;
      if (!ok && start !== null) { const e = s - .5; if (e - start >= 8) out.push({ side: w.side, s0: start, s1: e, style: w.style, landmark: w.landmark }); start = null; }
    }
  }
  out.sort((a, b) => a.s0 - b.s0 || a.side - b.side);
  wallCache.set(ctx, out); return out;
}

// ---------------------------------------------------------------- surface textures
// Every surface here shares one material. Its textures are layers of one array texture, so a chunk needs one draw
// call for flat things and one for upright things. uv.y carries the layer: y = layer * 8 + 1 + v. Alpha holds height.
const N = 768;
const LAYERS = ['interlock', 'interlockBroken', 'square', 'squareBroken', 'concrete', 'laterite', 'kerb', 'parts', 'plaster', 'blocks', 'decor', 'adsA', 'adsB', 'boards', 'metal', 'steel', 'plain', 'forecourt'];
const L = Object.fromEntries(LAYERS.map((n, i) => [n, i]));
// Metres covered by one repeat, [along, across]. For plaster and decor, v runs from 0 (under the coping) to 1 (ground).
const SIZE = {
  interlock: [2.4, 2.4], interlockBroken: [2.4, 2.4], square: [2.4, 2.4], squareBroken: [2.4, 2.4], forecourt: [2.4, 2.4], concrete: [4.8, 4.8], laterite: [3.6, 3.6],
  plaster: [6.4, 1], decor: [6.4, 1], blocks: [4.8, 2], metal: [1.6, 1.6], steel: [1, 1], plain: [1.5, 1.5],
};
const TAU = Math.PI * 2, KANNADA = '"Nirmala UI", "Noto Sans Kannada", Arial, sans-serif', NONE = 'rgba(0,0,0,0)';
const grey = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
const rgb = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;

// Soft blot that wraps round the tile edges.
function blot(c, x, y, r, inner, sy = 1) {
  const outer = inner.replace(/[\d.]+\)$/, '0)');
  for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
    const X = x + ox, Y = y + oy; if (X + r < 0 || X - r > N || Y + r * sy < 0 || Y - r * sy > N) continue;
    c.save(); c.translate(X, Y); c.scale(1, sy);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, inner); g.addColorStop(1, outer);
    c.fillStyle = g; c.fillRect(-r, -r, r * 2, r * 2); c.restore();
  }
}
function crack(c, h, x, y, len, angle, width = 1.6) {
  for (const [k, style, w] of [[c, 'rgba(38,30,24,.75)', width], [h, 'rgba(0,0,0,.8)', width * 1.6]]) {
    const r = rng(x * 7 + y); let a = angle, X = x, Y = y;
    k.strokeStyle = style; k.lineWidth = w; k.beginPath(); k.moveTo(X, Y);
    for (let d = 0; d < len; d += 9) { a += (r() - .5) * .9; X += Math.cos(a) * 9; Y += Math.sin(a) * 9; k.lineTo(X, Y); }
    k.stroke();
  }
}
// Irregular chip shape.
function chip(c, r, x, y, rx, ry) { c.beginPath(); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, q = .55 + r() * .55; c.lineTo(x + Math.cos(a) * rx * q, y + Math.sin(a) * ry * q); } c.closePath(); c.fill(); }
// Text shrunk to fit a width.
function fitText(c, text, x, y, size, width, color, weight = 700) {
  let px = size; c.textAlign = 'center'; c.textBaseline = 'middle';
  do { c.font = `${weight} ${px}px ${KANNADA}`; px -= 2; } while (c.measureText(text).width > width && px > 10);
  c.fillStyle = color; c.fillText(text, x, y);
}
const base = (c, h, color, height = 180) => { c.fillStyle = color; c.fillRect(0, 0, N, N); h.fillStyle = grey(height); h.fillRect(0, 0, N, N); };

// Monsoon stains: black algae under the coping running down in streaks, and red splash with mould along the base.
function stains(c, r, amount = 1) {
  for (let i = 0; i < 150 * amount; i++) {
    const x = r() * N, w = 2 + r() * r() * 34, len = N * (.08 + r() * r() * .7), a = .16 + r() * .34, g = c.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, `rgba(42,40,34,${a})`); g.addColorStop(.5, `rgba(58,54,44,${a * .5})`); g.addColorStop(1, 'rgba(58,54,44,0)');
    c.fillStyle = g; c.fillRect(x, 0, w, len); c.fillRect(x - N, 0, w, len);
  }
  for (let i = 0; i < 46 * amount; i++) blot(c, r() * N, r() * 26, 14 + r() * 44, 'rgba(34,33,28,.5)', .5);
  const g = c.createLinearGradient(0, N, 0, N * .62); g.addColorStop(0, 'rgba(128,78,50,.62)'); g.addColorStop(1, 'rgba(128,78,50,0)'); c.fillStyle = g; c.fillRect(0, N * .62, N, N * .38);
  for (let i = 0; i < 70 * amount; i++) blot(c, r() * N, N - r() * r() * N * .3, 12 + r() * 52, 'rgba(38,36,28,.42)', 1.2);
}

// Zigzag interlocking pavers, 200 x 100 mm.
function paintInterlock(c, h, r, { broken = false, colours = [[150, 146, 138]] } = {}) {
  const px = N / 2.4, bw = px * .2, bh = px * .1, amp = px * .014, gap = 1.3, gaps = new Set();
  base(c, h, '#5c4c3e', 70);
  const zig = (k, x0, x1, y, dir) => { const st = bw / 4, n = Math.round((x1 - x0) / st); for (let i = 0; i <= n; i++) { const X = dir > 0 ? x0 + i * st : x1 - i * st; k.lineTo(X, y + (Math.abs(Math.round(X / st)) % 2 ? amp : -amp)); } };
  if (broken) {
    for (let b = 0; b < 3; b++) { const gx = 2 + r() * 8 | 0, gy = 3 + r() * 16 | 0; for (let i = 0; i < 9; i++) gaps.add((gx + (r() * 2.6 | 0)) + ',' + (gy + (r() * 5 | 0))); }
    for (let i = 0; i < 5000; i++) { c.fillStyle = rgb(120 + r() * 60, 88 + r() * 40, 62 + r() * 30, .5); c.fillRect(r() * N, r() * N, 1 + r() * 3, 1 + r() * 3); }
  }
  for (let row = 0; row < 24; row++) for (let i = -1; i < 12; i++) {
    const col0 = (i + 12) % 12, q = rng(col0 * 31 + row * 977 + 5), x = i * bw + (row % 2 ? bw / 2 : 0), y = row * bh;
    const col = colours[q() * colours.length | 0], v = .86 + q() * .24, sink = q(); if (gaps.has(col0 + ',' + row)) continue;
    for (const k of [c, h]) {
      k.fillStyle = k === c ? rgb(col[0] * v, col[1] * v, col[2] * v) : grey(178 + sink * 45);
      k.beginPath(); zig(k, x + gap, x + bw - gap, y + gap, 1); zig(k, x + gap, x + bw - gap, y + bh - gap, -1); k.closePath(); k.fill();
    }
    if (q() < .07) { c.fillStyle = 'rgba(70,58,48,.5)'; chip(c, q, x + bw * q(), y + bh * q(), 7, 5); }
  }
}
// Pressed cement tiles, 300 mm, with raised squares.
function paintSquare(c, h, r, broken = false) {
  const t = N / 8, q = t / 4; base(c, h, '#57483b', 60);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    const v = .84 + r() * .26, warm = r() < .12, X = i * t, Y = j * t, off = (r() - .5) * 2, body = warm ? [160, 132, 112] : [152, 147, 137];
    if (broken && r() < .1) { c.fillStyle = rgb(128, 92, 66); c.fillRect(X, Y, t, t); for (let k = 0; k < 60; k++) { c.fillStyle = rgb(100 + r() * 80, 75 + r() * 50, 55 + r() * 40); c.fillRect(X + r() * (t - 4), Y + r() * (t - 4), 2 + r() * 4, 2 + r() * 3); } continue; }
    c.fillStyle = rgb(body[0] * v, body[1] * v, body[2] * v); c.fillRect(X + 1.5 + off, Y + 1.5, t - 3, t - 3);
    h.fillStyle = grey(150 + r() * 40); h.fillRect(X + 1.5 + off, Y + 1.5, t - 3, t - 3);
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      c.fillStyle = 'rgba(40,32,26,.28)'; c.fillRect(X + a * q + 2, Y + b * q + 2, q - 1, q - 1);
      c.fillStyle = rgb(body[0] * v * 1.07, body[1] * v * 1.07, body[2] * v * 1.07); c.fillRect(X + a * q + 4 + off, Y + b * q + 4, q - 6, q - 6);
      h.fillStyle = grey(225); h.fillRect(X + a * q + 4, Y + b * q + 4, q - 6, q - 6);
    }
    if (broken && r() < .3) crack(c, h, X + r() * t, Y, t * 1.1, 1.2 + r() * .8, 2.2);
    if (r() < .12) { c.fillStyle = 'rgba(92,72,56,.8)'; chip(c, r, X + (r() < .5 ? 4 : t - 4), Y + (r() < .5 ? 4 : t - 4), 15, 13); }
  }
}
// Hand-painted wall adverts, three rows of 768 x 256. All business names are invented.
function paintAds(c, h, r, list) {
  base(c, h, '#d8d1bd');
  list.forEach((ad, i) => {
    const y = i * 256; c.save(); c.beginPath(); c.rect(0, y, N, 256); c.clip(); c.fillStyle = ad.bg; c.fillRect(0, y, N, 256);
    if (ad.band) { c.fillStyle = ad.band; c.fillRect(0, y + 178, N, 78); }
    fitText(c, ad.kn, N / 2, y + 62, 84, N * .9, ad.fg, 800); fitText(c, ad.en, N / 2, y + 136, 66, N * .9, ad.fg2 || ad.fg, 800); fitText(c, ad.sub, N / 2, y + 214, 42, N * .84, ad.subfg || ad.fg, 800);
    c.fillStyle = 'rgba(186,176,156,.42)'; c.fillRect(0, y, N, 256); // years of sun
    for (let k = 0; k < 420; k++) { c.fillStyle = rgb(206 + r() * 24, 198 + r() * 22, 180 + r() * 22, .2 + r() * .55); chip(c, r, r() * N, y + r() * 256, 1 + r() * r() * 22, 1 + r() * 7); }
    for (let k = 0; k < 60; k++) { const len = 40 + r() * 200, g = c.createLinearGradient(0, y, 0, y + len); g.addColorStop(0, `rgba(40,38,32,${.2 + r() * .3})`); g.addColorStop(1, 'rgba(40,38,32,0)'); c.fillStyle = g; c.fillRect(r() * N, y, 2 + r() * 20, len); }
    const g = c.createLinearGradient(0, y + 256, 0, y + 170); g.addColorStop(0, 'rgba(116,72,48,.65)'); g.addColorStop(1, 'rgba(116,72,48,0)'); c.fillStyle = g; c.fillRect(0, y + 170, N, 86);
    c.restore();
  });
}
const ADS_A = [
  { kn: 'ಶ್ರೀ ದುರ್ಗಾ ಟ್ಯುಟೋರಿಯಲ್ಸ್', en: 'SRI DURGA TUTORIALS', sub: 'SSLC  •  PUC  •  CET  •  NEET', bg: '#d9b03a', fg: '#a3231c', fg2: '#1d2f66', band: '#1d2f66', subfg: '#f1e9d0' },
  { kn: 'ಕರಾವಳಿ ಸಿಮೆಂಟ್', en: 'KARAVALI CEMENT', sub: 'ಬಲವಾದ ಮನೆಗೆ  STRONG HOMES', bg: '#2c5a3f', fg: '#f0e7c8', fg2: '#e6bd3e', band: '#b5392b', subfg: '#f2ead6' },
  { kn: 'ಸ್ವಚ್ಛ ಮಂಗಳೂರು', en: 'CLEAN MANGALURU', sub: 'ಕಸ ಎಸೆಯಬೇಡಿ  DO NOT LITTER', bg: '#dcd8c8', fg: '#28663c', band: '#28663c', subfg: '#efe9d8' },
];
const ADS_B = [
  { kn: 'ತುಳುನಾಡು ಡ್ರೈವಿಂಗ್ ಸ್ಕೂಲ್', en: 'TULUNADU DRIVING SCHOOL', sub: 'CAR  •  SCOOTER  •  LMV  •  HMV', bg: '#dfd9c6', fg: '#ad2a20', fg2: '#23386e', band: '#d8ad34', subfg: '#26252a' },
  { kn: 'ನೇತ್ರಾವತಿ ಪೈಪ್ಸ್', en: 'NETHRAVATHI PIPES', sub: 'PVC  •  UPVC  •  TANKS', bg: '#2d5488', fg: '#f2ecd6', fg2: '#f0c840', subfg: '#f2ecd6' },
  { kn: 'ಜಾಹೀರಾತು ಅಂಟಿಸಬಾರದು', en: 'STICK NO BILLS', sub: 'ಇಲ್ಲಿ ವಾಹನ ನಿಲ್ಲಿಸಬಾರದು  NO PARKING', bg: '#d8d1bd', fg: '#26262a', fg2: '#a3231c', subfg: '#26262a' },
];
const BOARDS = [['ಮಂಗಳಾ ಕ್ರೀಡಾಂಗಣ', 'MANGALA STADIUM', '#24476e', '#f1eee4'], ['ಕರಾವಳಿ ಉತ್ಸವ ಮೈದಾನ', 'KARAVALI UTSAV GROUNDS', '#7a2a22', '#f3ead2']];

// One painter per layer: (colour canvas, height canvas, random).
const PAINT = {
  interlock: (c, h, r) => paintInterlock(c, h, r),
  interlockBroken: (c, h, r) => paintInterlock(c, h, r, { broken: true }),
  forecourt: (c, h, r) => paintInterlock(c, h, r, { colours: [[138, 90, 74], [138, 90, 74], [138, 130, 119], [138, 130, 119], [150, 130, 94]] }),
  square: (c, h, r) => paintSquare(c, h, r),
  squareBroken: (c, h, r) => paintSquare(c, h, r, true),
  adsA: (c, h, r) => paintAds(c, h, r, ADS_A),
  adsB: (c, h, r) => paintAds(c, h, r, ADS_B),
  concrete(c, h, r) {
    base(c, h, '#8b857a');
    for (let i = 0; i < 90; i++) blot(c, r() * N, r() * N, 30 + r() * 120, r() < .5 ? 'rgba(70,62,54,.14)' : 'rgba(205,198,184,.16)');
    c.fillStyle = 'rgba(158,152,140,.5)'; c.fillRect(N * .56, N * .1, N * .2, N * .27); // later cement patch
    for (let i = 0; i < 9; i++) blot(c, r() * N, r() * N, 8 + r() * 26, 'rgba(28,24,22,.4)');
    for (let i = 0; i < 14; i++) blot(c, r() * N, r() * N, 30 + r() * 70, 'rgba(142,84,52,.26)');
    for (const p of [0, N / 2]) for (const k of [c, h]) { k.fillStyle = k === c ? 'rgba(48,38,30,.8)' : grey(20); k.fillRect(p, 0, 4, N); k.fillRect(0, p, N, 4); }
    for (let i = 0; i < 9; i++) crack(c, h, r() * N, r() * N, 90 + r() * 260, r() * TAU);
  },
  laterite(c, h, r) {
    base(c, h, '#7d624e', 110);
    for (let i = 0; i < 130; i++) { const q = r(); blot(c, r() * N, r() * N, 20 + r() * 110, q < .4 ? 'rgba(108,70,48,.26)' : q < .8 ? 'rgba(170,138,108,.24)' : 'rgba(116,104,88,.3)'); blot(h, r() * N, r() * N, 20 + r() * 70, grey(q * 255, .3)); }
    for (let i = 0; i < 2600; i++) {
      const x = r() * N, y = r() * N, s = .8 + r() * r() * 6, v = r(); c.fillStyle = 'rgba(48,26,16,.4)'; c.fillRect(x, y + s * .5, s * 1.3, s * .7);
      c.fillStyle = v < .6 ? rgb(126 + v * 62, 88 + v * 48, 64 + v * 40) : rgb(150 + r() * 40, 140 + r() * 34, 124 + r() * 30);
      c.beginPath(); c.ellipse(x, y, s, s * .7, r() * 3, 0, TAU); c.fill(); h.fillStyle = grey(190, .8); h.beginPath(); h.ellipse(x, y, s, s * .7, 0, 0, TAU); h.fill();
    }
    for (let i = 0; i < 160; i++) { const x = r() * N, y = r() * N, a = r() * TAU; c.strokeStyle = r() < .5 ? 'rgba(104,98,48,.6)' : 'rgba(168,140,88,.55)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); c.stroke(); }
  },
  // Four rows of kerb, 4.8 m each: three painted, one bare. In a row: back of the top at 0, arris at 88, base at 192.
  kerb(c, h, r) {
    base(c, h, '#98928a', 190);
    for (let row = 0; row < 4; row++) {
      const y = row * 192, wear = [70, 150, 280, 0][row], e = () => (r() - .5) * 5; c.save(); c.beginPath(); c.rect(0, y, N, 192); c.clip();
      if (row < 3) for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? rgb(38 + r() * 14, 37 + r() * 12, 37 + r() * 10) : rgb(190 + r() * 20, 146 + r() * 16, 44 + r() * 18); c.beginPath(); c.moveTo(i * 96 + e(), y); c.lineTo(i * 96 + 96 + e(), y); c.lineTo(i * 96 + 96 + e(), y + 192); c.lineTo(i * 96 + e(), y + 192); c.fill(); }
      for (let i = 0; i < wear; i++) { const yy = y + (r() < .6 ? 88 + (r() - .5) * 34 : r() * 190), s = 2 + r() * r() * (row === 2 ? 26 : 16); c.fillStyle = rgb(140 + r() * 26, 133 + r() * 24, 122 + r() * 22, .92); chip(c, r, r() * N, yy, s * 1.7, s); }
      for (let i = 0; i < 26; i++) { const g = c.createLinearGradient(0, y + 192, 0, y + 100); g.addColorStop(0, 'rgba(120,76,50,.55)'); g.addColorStop(1, 'rgba(120,76,50,0)'); c.fillStyle = g; c.fillRect(r() * N, y + 100, 14 + r() * 60, 92); }
      for (let i = 0; i < 40; i++) blot(c, r() * N, y + r() * 86, 10 + r() * 34, 'rgba(122,92,68,.32)', .6);
      for (let i = 0; i < 4; i++) for (const k of [c, h]) { k.fillStyle = k === c ? 'rgba(24,20,17,.85)' : grey(10); k.fillRect(i * 192, y, 3.5, 192); }
      for (let i = 0; i < 5; i++) { const x = (r() * 4 | 0) * 192, yy = y + 88; c.fillStyle = rgb(128, 120, 108); chip(c, r, x + (r() < .5 ? 6 : -6), yy, 16, 20); h.fillStyle = grey(90); chip(h, r, x, yy, 16, 20); }
      c.restore();
    }
  },
  // Atlas of drain slabs and covers. Rows 0 and 1: four full-width slabs (384 x 192). Row 2: four half slabs. Row 3: round cover, square cover.
  parts(c, h, r) {
    base(c, h, '#8f897e', 170);
    for (let i = 0; i < 160; i++) blot(c, r() * N, r() * N, 10 + r() * 46, r() < .5 ? 'rgba(58,50,43,.2)' : 'rgba(190,182,168,.22)');
    for (let i = 0; i < 30; i++) blot(c, r() * N, r() * N, 10 + r() * 40, 'rgba(136,82,52,.3)');
    const slot = (x, y, w, hh) => { c.fillStyle = 'rgba(190,184,170,.5)'; c.fillRect(x - 2, y - 2, w + 4, hh + 4); c.fillStyle = '#17130f'; c.fillRect(x, y, w, hh); h.fillStyle = grey(0); h.fillRect(x, y, w, hh); };
    const ring = (x, y) => { for (const k of [c, h]) { k.fillStyle = k === c ? '#1b1612' : grey(0); k.beginPath(); k.ellipse(x, y, 9, 6, 0, 0, TAU); k.fill(); } c.strokeStyle = '#6b3d22'; c.lineWidth = 3; c.beginPath(); c.moveTo(x - 9, y); c.lineTo(x + 9, y); c.stroke(); };
    const edge = (x, y, w, hh) => { for (const k of [c, h]) { k.strokeStyle = k === c ? 'rgba(40,32,26,.55)' : grey(90); k.lineWidth = 5; k.strokeRect(x + 2, y + 2, w - 4, hh - 4); } };
    const corner = (x, y, w, hh) => { c.fillStyle = '#5c4a3c'; chip(c, r, x, y, w, hh); h.fillStyle = grey(40); chip(h, r, x, y, w, hh); };
    for (const [x, y, kind] of [[0, 0, 0], [384, 0, 1], [0, 192, 2], [384, 192, 3]]) {
      edge(x, y, 384, 192);
      if (kind === 0) for (let i = 0; i < 3; i++) slot(x + 60 + i * 100, y + 86, 66, 17);
      if (kind === 1) { ring(x + 60, y + 96); ring(x + 324, y + 96); }
      if (kind === 2) { slot(x + 24, y + 60, 15, 72); slot(x + 345, y + 60, 15, 72); crack(c, h, x + 180, y + 4, 180, 1.5, 3); }
      if (kind === 3) { ring(x + 60, y + 96); corner(x + 360, y + 168, 34, 28); crack(c, h, x + 240, y + 10, 140, .9, 2.4); }
    }
    for (let i = 0; i < 4; i++) {
      const x = i * 192, y = 384; edge(x, y, 192, 192);
      if (i === 0) for (let k = 0; k < 3; k++) slot(x + 36 + k * 52, y + 46, 15, 100);
      if (i === 1) { ring(x + 96, y + 40); ring(x + 96, y + 152); }
      if (i === 2) { slot(x + 40, y + 88, 112, 16); crack(c, h, x + 20, y + 20, 140, .7, 2.6); }
      if (i === 3) { corner(x + 155, y + 32, 36, 32); ring(x + 50, y + 120); }
    }
    const y = 576; edge(0, y, 192, 192); edge(192, y, 192, 192);
    c.fillStyle = '#3e3833'; c.beginPath(); c.arc(96, y + 96, 80, 0, TAU); c.fill(); h.fillStyle = grey(120); h.beginPath(); h.arc(96, y + 96, 80, 0, TAU); h.fill();
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) if (Math.hypot(i, j) < 5) { c.fillStyle = '#5a5048'; c.fillRect(91 + i * 14, y + 91 + j * 14, 9, 9); h.fillStyle = grey(220); h.fillRect(91 + i * 14, y + 91 + j * 14, 9, 9); }
    c.strokeStyle = '#1d1916'; c.lineWidth = 4; c.beginPath(); c.arc(96, y + 96, 82, 0, TAU); c.stroke();
    c.fillStyle = '#4c3d33'; c.fillRect(212, y + 20, 152, 152); for (let i = 0; i < 9; i++) { c.fillStyle = '#64513f'; c.fillRect(220, y + 28 + i * 16, 136, 7); h.fillStyle = grey(225); h.fillRect(220, y + 28 + i * 16, 136, 7); } c.strokeRect(212, y + 20, 152, 152);
  },
  // Rendered wall, neutral so that the vertex colour paints it.
  plaster(c, h, r) {
    base(c, h, '#e2ddd1');
    for (let i = 0; i < 90; i++) blot(c, r() * N, r() * N, 30 + r() * 110, r() < .5 ? 'rgba(150,140,122,.16)' : 'rgba(250,246,236,.18)');
    stains(c, r, 1);
    for (let i = 0; i < 7; i++) { const x = r() * N, y = N * (.35 + r() * .6), a = 12 + r() * 34, b = 16 + r() * 50; c.fillStyle = '#8d7a68'; chip(c, r, x, y, a, b); h.fillStyle = grey(110); chip(h, r, x, y, a, b); }
    for (let i = 0; i < 7; i++) crack(c, h, r() * N, r() * N * .5, 120 + r() * 300, 1.2 + r() * .8, 1.5);
  },
  // Exposed laterite blocks with thick mortar.
  blocks(c, h, r) {
    base(c, h, '#8b8274', 120); const bw = N / 12, bh = N / 10;
    for (let j = 0; j < 10; j++) for (let i = -1; i < 12; i++) {
      const q = rng(((i + 12) % 12) * 71 + j * 389 + 11), x = i * bw + (j % 2 ? bw / 2 : 0), y = j * bh, v = .74 + q() * .42;
      c.fillStyle = rgb(146 * v, 84 * v, 56 * v); c.fillRect(x + 1.5, y + 3 + q() * 2, bw - 3, bh - 6 - q() * 2); h.fillStyle = grey(190 + q() * 50); h.fillRect(x + 1.5, y + 3, bw - 3, bh - 6);
      for (let k = 0; k < 34; k++) { const a = x + 3 + q() * (bw - 8), b = y + 7 + q() * (bh - 15), s = 1 + q() * 3.4; c.fillStyle = q() < .6 ? 'rgba(62,30,20,.7)' : 'rgba(198,136,92,.6)'; c.fillRect(a, b, s * .7, s * 1.7); h.fillStyle = grey(60, .8); h.fillRect(a, b, s * .7, s * 1.7); }
    }
    stains(c, r, .8);
  },
  // Old ochre institutional wall with a white stencilled border and black mould.
  decor(c, h, r) {
    base(c, h, '#bda479');
    for (let i = 0; i < 90; i++) blot(c, r() * N, r() * N, 30 + r() * 100, r() < .5 ? 'rgba(120,88,48,.2)' : 'rgba(228,200,148,.22)');
    c.strokeStyle = 'rgba(240,234,216,.82)'; c.lineWidth = 3;
    for (const y of [N * .16, N * .55]) { c.strokeRect(-10, y, N + 20, 46); for (let i = 0; i < 24; i++) { const x = i * 32 + 16; c.beginPath(); c.arc(x, y + 23, 11, Math.PI, 0); c.stroke(); c.beginPath(); c.moveTo(x - 8, y + 34); c.lineTo(x, y + 13); c.lineTo(x + 8, y + 34); c.stroke(); } }
    for (let i = 0; i < 60; i++) { c.fillStyle = rgb(188, 152, 98, .8); chip(c, r, r() * N, r() * N, 4 + r() * 14, 4 + r() * 12); }
    stains(c, r, 1.3);
    for (let i = 0; i < 40; i++) blot(c, r() * N, N - r() * r() * N * .5, 16 + r() * 60, 'rgba(26,25,20,.5)', 1.3);
  },
  boards(c, h, r) {
    base(c, h, '#777777');
    BOARDS.forEach(([kn, en, bg, fg], i) => {
      const y = i * 256; c.fillStyle = bg; c.fillRect(0, y, N, 256); c.strokeStyle = fg; c.lineWidth = 5; c.strokeRect(14, y + 14, N - 28, 228);
      fitText(c, kn, N / 2, y + 84, 92, N * .88, fg); fitText(c, en, N / 2, y + 182, 66, N * .88, fg);
      for (let k = 0; k < 14; k++) { c.fillStyle = 'rgba(60,54,46,.12)'; c.fillRect(r() * N, y, 3 + r() * 24, 60 + r() * 190); }
    });
  },
  metal(c, h, r) {
    base(c, h, '#dcdad6'); for (let i = 0; i < 60; i++) blot(c, r() * N, r() * N, 20 + r() * 90, 'rgba(120,112,104,.2)');
    for (let i = 0; i < 90; i++) { const x = r() * N, y = r() * N; c.fillStyle = 'rgba(122,66,34,.75)'; chip(c, r, x, y, 2 + r() * 9, 2 + r() * 7); c.fillStyle = 'rgba(122,66,34,.2)'; c.fillRect(x - 2, y, 4, 30 + r() * 60); }
  },
  steel(c, h, r) { base(c, h, '#d2d2ce'); for (let i = 0; i < 40; i++) blot(c, r() * N, r() * N, 20 + r() * 90, 'rgba(150,118,84,.3)'); },
  plain(c, h, r) { base(c, h, '#e6e6e6'); for (let i = 0; i < 120; i++) blot(c, r() * N, r() * N, 14 + r() * 60, r() < .5 ? 'rgba(90,90,90,.2)' : 'rgba(255,255,255,.3)'); },
};

function layerTexture() {
  const canvas = () => { const e = document.createElement('canvas'); e.width = e.height = N; return e.getContext('2d', { willReadFrequently: true }); };
  const c = canvas(), h = canvas(), data = new Uint8ClampedArray(N * N * 4 * LAYERS.length), g = rng(99), noise = Float32Array.from({ length: 65536 }, () => g() + g() - 1);
  const grain = { concrete: 16, laterite: 20, kerb: 13, blocks: 16, adsA: 8, adsB: 8, boards: 4, metal: 5, steel: 4 };
  LAYERS.forEach((name, i) => {
    const r = rng(i * 13 + 21), amp = grain[name] ?? 11; PAINT[name](c, h, r);
    const a = c.getImageData(0, 0, N, N).data, b = h.getImageData(0, 0, N, N).data; let o = i * N * N * 4;
    for (let y = 0, j = 0; y < N; y++) { const p = r() * 65536 | 0; for (let x = 0; x < N; x++, j += 4, o += 4) { const v = noise[(p + x) & 65535] * amp; data[o] = a[j] + v; data[o + 1] = a[j + 1] + v; data[o + 2] = a[j + 2] + v; data[o + 3] = b[j] + v * 1.2; } }
  });
  const t = new THREE.DataArrayTexture(new Uint8Array(data.buffer), N, N, LAYERS.length);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

function streetMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: .93, vertexColors: true, side: THREE.DoubleSide }), layers = { value: layerTexture() };
  m.defines.USE_UV = ''; m.customProgramCacheKey = () => 'mg-footpath';
  m.onBeforeCompile = s => {
    s.uniforms.layers = layers;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot; varying float vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position; vUp = normal.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler2DArray; uniform sampler2DArray layers; varying vec3 vSpot; varying float vUp;
      float cell(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float drift(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(cell(i), cell(i + vec2(1, 0)), f.x), mix(cell(i + vec2(0, 1)), cell(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
      float layer = floor(vUv.y / 8.); vec3 tc = vec3(vUv, layer); vec4 tx = texture(layers, tc); diffuseColor.rgb *= tx.rgb;
      bool isSteel = layer == ${L.steel}.;
      if (vUp > .6) { // world-space wear hides the texture repeat: tone drift, then settled laterite dust
        float a = drift(vSpot.xz * .23), b = drift(vSpot.xz * 1.1 + 40.), d = drift(vSpot.xz * 4.7);
        diffuseColor.rgb *= .8 + .3 * a + .12 * b;
        float dust = smoothstep(.5, .95, a * .45 + b * .4 + d * .22);
        if (layer != ${L.laterite}. && layer != ${L.plain}. && !isSteel) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .165, .095) * (.8 + .4 * d), dust * .5);
      } else if (!isSteel) diffuseColor.rgb *= .86 + .28 * drift(vec2(vSpot.x + vSpot.z, vSpot.y * 1.4) * .6);`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        if (vUp > .99) normal = normalize(vNormal); // ground and grass are lit from above on both faces`)
      .replace('#include <normal_fragment_maps>', `{ // bump from the height stored in alpha, 12 mm full scale
        vec2 dH = vec2(texture(layers, tc + vec3(dFdx(vUv), 0.)).a, texture(layers, tc + vec3(dFdy(vUv), 0.)).a) - tx.a;
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection;
        if (!isSteel) normal = normalize(abs(det) * normal - sign(det) * .012 * (dH.x * r1 + dH.y * r2)); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = isSteel ? .3 : roughness;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = isSteel ? .95 : 0.;');
  };
  return m;
}

// ---------------------------------------------------------------- geometry batching
const WHITE = [1, 1, 1], UP = [0, 1, 0];
const tone = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
const times = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const uvOf = (layer, x, y) => [x, L[layer] * 8 + 1 + y];
const DAB = [uvOf('plain', .1, .1), uvOf('plain', .2, .1), uvOf('plain', .15, .3)]; // any small patch of plain colour

class Batch {
  constructor(ctx, material) { this.ctx = ctx; this.material = material; this.sets = new Map(); }
  set(s, cast) { const key = Math.floor(s / 80) + '|' + cast; if (!this.sets.has(key)) this.sets.set(key, { s, cast, p: [], n: [], t: [], c: [] }); return this.sets.get(key); }
  // Convex polygon as a fan. ref says which way it faces; up = true forces a straight-up normal. cols is one colour or one per point.
  face(s, pts, uvs, cols, ref, { cast = false, up = false } = {}) {
    const [a, b, c] = pts, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const flip = nx * ref[0] + ny * ref[1] + nz * ref[2] < 0; if (flip) { nx = -nx; ny = -ny; nz = -nz; } if (up) { nx = nz = 0; ny = 1; }
    const o = this.set(s, cast), one = typeof cols[0] === 'number';
    for (let i = 1; i < pts.length - 1; i++) for (const k of flip ? [0, i + 1, i] : [0, i, i + 1]) { o.p.push(...pts[k]); o.n.push(nx, ny, nz); o.t.push(...uvs[k]); o.c.push(...(one ? cols : cols[k])); }
  }
  // Round bar between two points.
  tube(s, p, q, radius, col, sides = 6) {
    const t = q.map((v, i) => v - p[i]), l = Math.hypot(...t); t.forEach((v, i) => { t[i] = v / l; });
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], raw = cross(t, Math.abs(t[1]) > .9 ? [1, 0, 0] : UP), rl = Math.hypot(...raw), a = raw.map(v => v / rl), b = cross(t, a);
    const rim = k => { const c = k / sides * TAU; return a.map((v, i) => (v * Math.cos(c) + b[i] * Math.sin(c)) * radius); }, add = (v, w) => v.map((x, i) => x + w[i]);
    for (let i = 0; i < sides; i++) { const v0 = rim(i), v1 = rim(i + 1); this.face(s, [add(p, v0), add(p, v1), add(q, v1), add(q, v0)], [uvOf('steel', 0, 0), uvOf('steel', .1, 0), uvOf('steel', .1, l), uvOf('steel', 0, l)], col, add(v0, v1), { cast: true }); }
  }
  flush() {
    for (const o of this.sets.values()) {
      const g = new THREE.BufferGeometry();
      for (const [name, list, size] of [['position', o.p, 3], ['normal', o.n, 3], ['uv', o.t, 2], ['color', o.c, 3]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size));
      this.ctx.add(g, this.material, o.s, { cast: o.cast });
    }
    this.sets.clear();
  }
}

// ---------------------------------------------------------------- layout
const KERB = 8.6, WALK = 1.4, FRONT = 13.2; // kerb line, kerb plus footpath width, outer edge of the frontage strip
const RAILS = [{ side: 1, s0: 14, s1: 45, corner: true }, { side: 1, s0: 1114, s1: 1136 }, { side: -1, s0: 1086, s1: 1112 }];
// Entrances of plots that the landmark modules build: the kerb drops here.
const LANDMARK_GATES = [{ side: 1, s: 365.5, half: 3.2 }, { side: -1, s: 555, half: 4.6 }, { side: 1, s: 829, half: 4 }, { side: 1, s: 1647.5, half: 3.2 }];
// Frontage surfaces known from the photos. Everything else varies by stretch.
const FRONTS = [
  { side: 1, s0: 14, s1: 74, kind: 'verge' }, { side: 1, s0: 74, s1: 132, kind: 'laterite' }, { side: -1, s0: 14, s1: 42, kind: 'concrete' }, { side: -1, s0: 42, s1: 94, kind: 'forecourt' },
  { side: -1, s0: 410, s1: 470, kind: 'forecourt' }, { side: -1, s0: 493, s1: 608, kind: 'interlock' }, { side: -1, s0: 970, s1: 1105, kind: 'interlock' }, { side: 1, s0: 1040, s1: 1082, kind: 'concrete' }, { side: -1, s0: 1311, s1: 1349, kind: 'concrete' },
];
const STYLE = {
  stadium: { layer: 'plaster', h: 1.85, tints: ['#e8e2cf', '#dfe4e2', '#e9dcc0'], ads: .42, cope: '#b9b2a4', gate: '#2f4f74', board: 0 },
  exhibition: { layer: 'plaster', h: 1.6, tints: ['#bd7463', '#b86f58'], ads: .18, cope: '#c9bfae', gate: '#26282b', board: 1, grille: true },
  college: { layer: 'decor', h: 1.9, tints: ['#ffffff', '#f4ead8'], ads: .1, cope: '#a39a88', gate: '#5b241f', drape: true },
  plaster: { layer: 'plaster', h: 1.55, tints: ['#e6d8b0', '#d5dccb'], ads: .2, cope: '#c0b8a8', gate: '#24262a' },
  laterite: { layer: 'blocks', h: 1.7, tints: ['#ffffff', '#f1e2d6'], ads: .12, cope: '#9d958a', gate: '#39543f', drape: true },
  old: { layer: 'plaster', h: 1.45, tints: ['#cfc8b6', '#d8c9a6'], ads: .25, cope: '#9d9586', gate: '#6a6d6e' },
};

export function build(ctx) {
  const { spine } = ctx, batch = new Batch(ctx, streetMaterial()), allWalls = WALL_INTERVALS(ctx), gates = [];
  for (const w of allWalls) {
    if (w.landmark) continue; const len = w.s1 - w.s0, n = len > 90 ? 2 : len > 20 ? 1 : 0, r = rng(w.s0 * 3 + 7);
    for (let i = 0; i < n; i++) gates.push({ side: w.side, s: w.s0 + len * ((i + .5) / n + (r() - .5) * .14), half: w.style === 'plaster' ? 2 : 2.5, open: r() < .3 });
  }
  for (const side of [-1, 1]) buildSide(ctx, batch, side, allWalls.filter(w => w.side === side), gates.filter(g => g.side === side));
  batch.flush();

  function buildSide(ctx, batch, side, walls, gates) {
    const R = rng(side > 0 ? 71 : 37), mouths = findMouths(side);
    // Bends points near a mouth so that the kerb return follows a skewed side road.
    const warp = (s, u) => {
      if (u > KERB) for (const m of mouths) { const d = s < m.a ? m.a - s : s > m.b ? s - m.b : 0; if (m.k && d < m.r0) return s + m.k * (u - KERB) * (1 - d / m.r0); }
      return s;
    };
    const W = (s, u, y) => { const f = spine.frame(warp(s, u)); return [f.x + f.nx * u * side, y, f.z + f.nz * u * side]; };
    const outward = s => { const f = spine.frame(s); return [f.nx * side, 0, f.nz * side]; }, roadward = s => times(outward(s), -1);

    // Box in road axes: base centre (s, u, y). skip leaves out faces: b(ottom) t(op) r(oad side) o(uter) n(orth) s(outh).
    const box = (s, u, y, along, across, high, layer, col, { cast = true, skip = 'b', tilt = 0, roll = 0, yaw = 0, topCol = col } = {}) => {
      const f = spine.frame(s), cy = Math.cos(yaw), sy = Math.sin(yaw), size = SIZE[layer], a = along / 2, o = across / 2, fullHeight = layer === 'plaster' || layer === 'decor';
      const point = (p, q, h) => { const A = p * cy - q * sy, U = u + p * sy + q * cy; return [f.x + f.tx * A + f.nx * U * side, y + h + p * tilt + q * roll, f.z + f.tz * A + f.nz * U * side]; };
      const facing = (p, q) => { const A = p * cy - q * sy, O = (p * sy + q * cy) * side; return [f.tx * A + f.nx * O, 0, f.tz * A + f.nz * O]; };
      const v1 = fullHeight ? .96 : high / size[1], v0 = layer === 'concrete' ? .06 : 0, x0 = layer === 'concrete' ? .06 + Math.abs(Math.sin(s * 91)) * .3 : s / size[0];
      for (const [key, p, q, len, ref] of [['r', [-a, -o], [a, -o], along, [0, -1]], ['o', [-a, o], [a, o], along, [0, 1]], ['n', [a, -o], [a, o], across, [1, 0]], ['s', [-a, -o], [-a, o], across, [-1, 0]]]) {
        if (skip.includes(key)) continue; const x1 = x0 + len / size[0];
        batch.face(s, [point(...p, high), point(...q, high), point(...q, 0), point(...p, 0)], [uvOf(layer, x0, v0), uvOf(layer, x1, v0), uvOf(layer, x1, v0 + v1), uvOf(layer, x0, v0 + v1)], col, facing(...ref), { cast });
      }
      if (!skip.includes('t')) { const x1 = across / size[0], y1 = fullHeight ? .03 : along / size[1]; batch.face(s, [point(-a, -o, high), point(-a, o, high), point(a, o, high), point(a, -o, high)], [uvOf(layer, .13, .13), uvOf(layer, .13 + x1, .13), uvOf(layer, .13 + x1, .13 + y1), uvOf(layer, .13, .13 + y1)], topCol, UP, { cast }); }
    };
    // Tuft of grass blades.
    const tuft = (s, u, y, size, dry) => {
      const [bx, , bz] = W(s, u, 0), n = 5 + (R() * 3 | 0);
      for (let i = 0; i < n; i++) {
        const a = R() * TAU, off = R() * .06 * size, h = size * (.12 + R() * .2), lean = h * (.3 + R() * .7), w = .004 + size * .005, k = .7 + R() * .5, col = dry ? [.34 * k, .25 * k, .1 * k] : [.12 * k, .2 * k, .045 * k], cx = Math.cos(a), cz = Math.sin(a), x = bx + cx * off, z = bz + cz * off, root = times(col, .5);
        batch.face(s, [[x - cz * w, y - .01, z + cx * w], [x + cz * w, y - .01, z - cx * w], [x + cx * lean, y + h, z + cz * lean]], DAB, [root, root, col], UP, { up: true });
      }
    };
    const kit = { ctx, batch, side, R, W, box, tuft, walls, gates, outward, roadward };
    for (let i = 1; i < mouths.length; i++) buildBlock(kit, mouths[i - 1], mouths[i], i);
    buildWalls(kit);
  }

  // Side-road mouths with corner radius (r0 south, r1 north), how far the kerb runs up the side road, and the road's skew k.
  function findMouths(side) {
    const west = side < 0, list = [{ a: -99, b: 14, r0: 0, r1: west ? 1.4 : 6, leg1: west ? 10.05 : 19, k: 0 }, { a: spine.length - 14, b: spine.length + 99, r0: 5, leg0: 16, k: 0 }];
    for (const j of ctx.junctions) if (j.side === side) {
      const f = spine.frame(j.s), along = j.dx * f.tx + j.dz * f.tz, out = (j.dx * f.nx + j.dz * f.nz) * side, r = j.width > 12 ? 5 : j.width > 8 ? 4 : 3;
      list.push({ a: j.s - j.width / 2, b: j.s + j.width / 2, r0: r, r1: r, leg0: FRONT, leg1: FRONT, k: Math.max(-.6, Math.min(.6, along / Math.max(out, .2))) });
    }
    return list.sort((p, q) => p.a - q.a);
  }
}

// ---------------------------------------------------------------- one block between two side roads
function buildBlock(kit, before, after, index) {
  const { ctx, batch, side, R, W, box, tuft, walls, gates } = kit, e0 = before.b, e1 = after.a, r0 = before.r1, r1 = after.r0;
  if (e1 - e0 < r0 + r1 + 3) return;
  const S0 = e0 + r0, S1 = e1 - r1;

  // Kerb line: leg up the side road, corner arc, straight, corner arc, leg. (ns, nu) points from the road to the footpath.
  const path = [], put = (s, u, ns, nu) => { const q = path.at(-1); path.push({ s, u, ns, nu, d: q ? q.d + Math.hypot(s - q.s, u - q.u) : 0 }); };
  const legs = (r, end) => Math.max(1, Math.round((end - KERB - r) / 1.2)), arcs = r => Math.max(4, Math.round(r * 1.571 / .8));
  for (let n = legs(r0, before.leg1), i = n; i > 0; i--) put(e0, KERB + r0 + Math.max(.1, before.leg1 - KERB - r0) * i / n, 1, 0);
  for (let n = arcs(r0), i = 0; i < n; i++) { const a = i / n * Math.PI / 2; put(S0 - r0 * Math.cos(a), KERB + r0 - r0 * Math.sin(a), Math.cos(a), Math.sin(a)); }
  const steps = Math.round((S1 - S0) / 1.2), first = path.length, last = first + steps;
  for (let i = 0; i <= steps; i++) put(S0 + (S1 - S0) * i / steps, KERB, 0, 1);
  for (let n = arcs(r1), i = 1; i <= n; i++) { const a = i / n * Math.PI / 2; put(S1 + r1 * Math.sin(a), KERB + r1 - r1 * Math.cos(a), -Math.sin(a), Math.cos(a)); }
  for (let n = legs(r1, after.leg0), i = 1; i <= n; i++) put(e1, KERB + r1 + Math.max(.1, after.leg0 - KERB - r1) * i / n, -1, 0);
  const pt = (q, off, y) => W(q.s + q.ns * off, q.u + q.nu * off, y), mix = (a, b, t) => ({ s: a.s + (b.s - a.s) * t, u: a.u + (b.u - a.u) * t, ns: a.ns + (b.ns - a.ns) * t, nu: a.nu + (b.nu - a.nu) * t });

  // Dropped kerbs at gates, landmark entrances and a scatter of shop entrances.
  const drops = [...gates, ...LANDMARK_GATES.filter(g => g.side === side)].filter(g => g.s > S0 && g.s < S1).map(g => ({ s: g.s, half: g.half }));
  const railed = s => RAILS.some(q => q.side === side && s > q.s0 - 3 && s < q.s1 + 3), wallAt = s => walls.find(w => s >= w.s0 && s < w.s1);
  for (let s = S0 + 8 + R() * 14; s < S1 - 6; s += 22 + R() * 34) if (!drops.some(d => Math.abs(d.s - s) < 9) && !railed(s) && !wallAt(s)) drops.push({ s, half: 1.4 + R() * 1.2 });
  const kerbTop = s => { let y = .16; for (const d of drops) y = Math.min(y, .045 + .115 * Math.max(0, Math.min(1, (Math.abs(s - d.s) - d.half) / .9))); return y; };

  // Paving, drain slabs and kerb condition change every 14 to 46 m.
  const total = path.at(-1).d, stretches = [];
  for (let d = 0; d < total;) {
    const k = R(), end = d + 14 + R() * 32;
    stretches.push({ end, kind: k < .42 ? 'interlock' : k < .72 ? 'square' : 'slab', drain: R() < .5, row: R() < .2 ? 3 : R() * 3 | 0, tint: times(tone(['#ffffff', '#f3ece0', '#e9e6e2', '#f4e3d2'][R() * 4 | 0]), .88 + R() * .2) }); d = end;
  }
  const settle = i => (Math.sin(i * 12.9898 + side * 3 + index * 5) * 43758.5453 % 1) * .011; // -11 to 11 mm

  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], mid = (a.d + b.d) / 2, st = stretches.find(q => mid < q.end) || stretches.at(-1), s = (a.s + b.s) / 2, straight = i > first && i <= last;
    const ya = straight ? kerbTop(a.s) : .16, yb = straight ? kerbTop(b.s) : .16, p0 = pt(a, 0, 0), p1 = pt(a, 1, 0), road = [p0[0] - p1[0], 0, p0[2] - p1[2]];
    // Kerbstone: face, worn arris and top. Neighbouring stones sit slightly out of line.
    const ua = a.d / 4.8, ub = b.d / 4.8, row = st.row * .25, shift = settle(i) * .9, lift = settle(i + 9) * .5, shade = times(WHITE, .95 + settle(i + 50) * 8);
    const strip = (o0, h0, v0, o1, h1, v1, ref, up = false) => batch.face(s, [pt(a, o0 + shift, h0(ya)), pt(b, o0 + shift, h0(yb)), pt(b, o1 + shift, h1(yb)), pt(a, o1 + shift, h1(ya))], [uvOf('kerb', ua, row + v0), uvOf('kerb', ub, row + v0), uvOf('kerb', ub, row + v1), uvOf('kerb', ua, row + v1)], shade, ref, { up });
    strip(0, () => -.03, .247, .012, y => y - .025 + lift, .135, road);
    strip(.012, y => y - .025 + lift, .135, .04, y => y + lift, .112, [road[0], 1, road[2]]);
    strip(.04, y => y + lift, .112, .215, y => y + lift, .004, UP, true);

    // Paving, dirtier near both edges
    const slab = st.kind === 'slab', drain = slab || st.drain, paved = slab ? .2 : drain ? .78 : WALK, tile = Math.floor(mid / 2.4);
    const broken = !slab && Math.abs(Math.sin(tile * 78.233 + side * 9 + index) * 43758.5453 % 1) < .17, layer = st.kind + (broken ? 'Broken' : ''), dirty = [st.tint[0] * .86, st.tint[1] * .78, st.tint[2] * .7];
    const pave = (o0, y0, y1, o1, y2, y3, c0, c1) => batch.face(s, [pt(a, o0, y0), pt(b, o0, y1), pt(b, o1, y3), pt(a, o1, y2)], [uvOf(layer, a.d / 2.4, o0 / 2.4), uvOf(layer, b.d / 2.4, o0 / 2.4), uvOf(layer, b.d / 2.4, o1 / 2.4), uvOf(layer, a.d / 2.4, o1 / 2.4)], [c0, c0, c1, c1], UP, { up: true });
    if (!slab) {
      const m = Math.min(.72, paved), ja = .155 + settle(i + 200), jb = .155 + settle(i + 201);
      pave(.2, ya - .004, yb - .004, m, ja, jb, dirty, st.tint);
      pave(m, ja, jb, paved, .157, .157, st.tint, drain ? st.tint : dirty);
    }
    if (drain) { // loose cover slabs over a dark channel
      batch.face(s, [pt(a, paved, .025), pt(b, paved, .025), pt(b, WALK, .025), pt(a, WALK, .025)], [...DAB, DAB[0]], [.02, .016, .012], UP, { up: true });
      const n = Math.max(1, Math.round((b.d - a.d) / .6)), ks = (b.s - a.s) / (b.d - a.d), ku = (b.u - a.u) / (b.d - a.d);
      for (let k = 0; k < n; k++) {
        const q = mix(a, b, (k + .5) / n), half = (b.d - a.d) / n / 2 * (straight ? .975 : 1) - (R() < .1 ? .03 : 0), pick = R(), c = times(WHITE, .78 + R() * .34), y = .163 + R() * .016, t1 = (R() - .5) * .022, t2 = (R() - .5) * .016;
        if (R() < .022) continue; // missing slab
        const sink = slab && straight ? kerbTop(q.s) - .16 : 0, corner = (along, off, h) => W(q.s + ks * along + q.ns * off, q.u + ku * along + q.nu * off, h), inner = paved + (slab ? .018 : .01), outer = WALK - .012;
        const top = [corner(-half, inner, y + t1 + sink), corner(half, inner, y - t1 + sink), corner(half, outer, y - t1 + t2), corner(-half, outer, y + t1 + t2)];
        const [cu, cv, cw] = slab ? [pick < .3 || (pick >= .62 && pick < .84) ? 0 : .5, pick < .62 ? 0 : .25, .5] : [(pick * 4 | 0) * .25, .5, .25];
        batch.face(s, top, [uvOf('parts', cu + .004, cv + .004), uvOf('parts', cu + .004, cv + .246), uvOf('parts', cu + cw - .004, cv + .246), uvOf('parts', cu + cw - .004, cv + .004)], c, UP, { up: true });
        const cx = (top[0][0] + top[2][0]) / 2, cz = (top[0][2] + top[2][2]) / 2, low = p => [p[0], .06, p[2]];
        for (const [p, z] of [[0, 1], [1, 2], [3, 0]]) batch.face(s, [top[p], top[z], low(top[z]), low(top[p])], [...DAB, DAB[0]], times([.4, .37, .33], c[0] * .6), [(top[p][0] + top[z][0]) / 2 - cx, 0, (top[p][2] + top[z][2]) / 2 - cz]);
      }
    }
    // Step down from the footpath to the frontage
    batch.face(s, [pt(a, WALK, .158), pt(b, WALK, .158), pt(b, WALK, .06), pt(a, WALK, .06)], [uvOf('concrete', ua, .1), uvOf('concrete', ub, .1), uvOf('concrete', ub, .12), uvOf('concrete', ua, .12)], [.6, .55, .5], times(road, -1));

    if (!straight) continue;
    if (!drain && kerbTop(s) > .15 && R() < .035) { const k = R() < .5 ? 0 : .25; batch.face(s, [[-.3, -.3], [.3, -.3], [.3, .3], [-.3, .3]].map(([x, o]) => W(s + x, KERB + .95 + o, .172)), [uvOf('parts', k + .004, .754), uvOf('parts', k + .246, .754), uvOf('parts', k + .246, .996), uvOf('parts', k + .004, .996)], times(WHITE, .9), UP, { up: true }); }
    if (broken && R() < .8) for (let n = 1 + R() * 4 | 0; n > 0; n--) box(s + (R() - .5) * 1.4, KERB + .4 + R() * .85, .15, .1 + R() * .1, .07 + R() * .05, .055, 'concrete', times(WHITE, .7 + R() * .4), { cast: false, yaw: R() * 6, tilt: (R() - .5) * .5 });
    if (R() < .3) { const back = R() < .75; tuft(s + R() * .6, KERB + (back ? WALK + .02 : .23), back ? .1 : .15, .5 + R() * .7, R() < .35); }
  }
  buildFrontage(kit, { e0, e1, r0, r1, S0, S1, wallAt });
  buildRailings(kit, { path, first, S0, S1, pt, mix });
}

// Open strip between the footpath and the plots, cut into stretches of different surfaces.
function buildFrontage({ batch, side, R, W, box, tuft, walls, gates }, { e0, e1, r0, r1, S0, S1, wallAt }) {
  const known = s => FRONTS.find(q => q.side === side && s >= q.s0 && s < q.s1), cuts = new Set([e0 + WALK, e1 - WALK]), inside = s => s > S0 + 1 && s < S1 - 1;
  for (const q of [...FRONTS.filter(f => f.side === side), ...walls]) for (const s of [q.s0, q.s1]) if (inside(s)) cuts.add(s);
  for (const g of gates) if (inside(g.s)) { cuts.add(g.s - g.half - .5); cuts.add(g.s + g.half + .5); }
  for (let s = S0 + 10 + R() * 18; s < S1 - 6; s += 9 + R() * 22) if (!known(s) && !wallAt(s)) cuts.add(s);
  const edges = [...cuts].sort((p, q) => p - q);
  // Inner edge follows the back of the footpath round the corners.
  const innerU = s => { for (const [e, r, sign] of [[e0, r0, 1], [e1, r1, -1]]) { const d = (s - e) * sign; if (d < r && r > WALK) return KERB + r - Math.sqrt(Math.max(0, (r - WALK) ** 2 - (r - d) ** 2)); } return KERB + WALK; };
  let previous = '';
  for (let i = 1; i < edges.length; i++) {
    const a = edges[i - 1], b = edges[i], mid = (a + b) / 2, wall = wallAt(mid), gate = gates.some(g => Math.abs(g.s - mid) < g.half + .4), len = b - a; if (len < .05) continue;
    let kind = gate ? 'concrete' : known(mid)?.kind || (wall ? (wall.style === 'plaster' ? 'concrete' : 'laterite') : '');
    while (!kind) { const q = R(), k = q < .42 ? 'concrete' : q < .58 ? 'interlock' : q < .74 ? 'forecourt' : 'laterite'; if (k !== previous) kind = k; }
    previous = kind;
    const layer = kind === 'verge' ? 'laterite' : kind, size = SIZE[layer], soft = layer === 'laterite', tint = times(tone(['#ffffff', '#f2ebdf', '#e6e3df', '#f3dfcc'][R() * 4 | 0]), .84 + R() * .24), y = .1 + (soft ? 0 : (R() - .5) * .01), far = times(tint, wall ? .62 : .92);
    const stops = [a], bump = s => soft ? Math.sin(s * 1.7) * .012 + Math.sin(s * .63 + 2) * .012 : 0;
    if (a < S0) for (const q of [.15, .4, .9, 1.6]) if (e0 + WALK + q < Math.min(b, S0)) stops.push(e0 + WALK + q);
    for (let s = Math.max(a, S0) + 2.4; s < Math.min(b, S1) - .6; s += 2.4) stops.push(s);
    if (b > S1) for (const q of [1.6, .9, .4, .15]) if (e1 - WALK - q > Math.max(a, S1)) stops.push(e1 - WALK - q);
    stops.push(b);
    for (let k = 1; k < stops.length; k++) {
      const p = stops[k - 1], q = stops[k], ip = Math.min(FRONT, innerU(p)), iq = Math.min(FRONT, innerU(q)), mp = Math.max(11.7, ip), mq = Math.max(11.7, iq);
      const quad = (lay, u0, u1, u2, u3, y0, y1, y2, y3, c0, c1) => { const z = SIZE[lay]; batch.face((p + q) / 2, [W(p, u0, y0), W(q, u1, y1), W(q, u2, y2), W(p, u3, y3)], [uvOf(lay, p / z[0], (u0 - 8) / z[1]), uvOf(lay, q / z[0], (u1 - 8) / z[1]), uvOf(lay, q / z[0], (u2 - 8) / z[1]), uvOf(lay, p / z[0], (u3 - 8) / z[1])], [c0, c0, c1, c1], UP, { up: true }); };
      quad(layer, ip, iq, mq + .001, mp + .001, y, y, y + bump(q), y + bump(p), times(tint, .9), tint);
      quad(layer, mp, mq, FRONT + .001, FRONT + .001, y + bump(p), y + bump(q), y, y, tint, far);
      quad('laterite', FRONT, FRONT, FRONT + 1.6, FRONT + 1.6, y, y, -.07, -.07, far, times(WHITE, .7)); // earth slope down to the open ground
    }
    // Weeds and loose stones
    const weeds = kind === 'verge' ? len * 6 : wall && !gate ? len * 1.3 : soft ? len * .9 : len * .12;
    for (let k = 0; k < weeds; k++) {
      const s = a + R() * len, u = kind === 'verge' ? 10.1 + R() * 3 : wall ? 12.56 - R() * R() * .8 : R() < .5 ? 10.1 + R() * .3 : 10.3 + R() * 2.6, size1 = .6 + R() * (wall || kind === 'verge' ? 1.5 : .6), dry = R() < .4;
      if (s > S0 && s < S1) tuft(s, u, .1, size1, dry);
    }
    if (soft) for (let k = 0; k < len * .35; k++) { const q = .05 + R() * .12; box(a + R() * len, 10.2 + R() * 2.2, .08, q * 1.4, q, q * .7, R() < .6 ? 'blocks' : 'concrete', times(WHITE, .8 + R() * .4), { cast: false, yaw: R() * 6, tilt: (R() - .5) * .6 }); }
  }
}

// Stainless steel railings: posts with a top and a middle rail, just behind the kerb.
function buildRailings({ ctx, batch, side, R }, { path, first, S0, S1, pt, mix }) {
  const at = (d, off, y) => { let i = 1; while (i < path.length - 1 && path[i].d < d) i++; const a = path[i - 1], b = path[i]; return pt(mix(a, b, (d - a.d) / (b.d - a.d)), off, y); };
  for (const rail of RAILS) {
    if (rail.side !== side || rail.s1 < S0 || rail.s0 > S1) continue;
    const start = path[first].d, d0 = rail.corner ? .6 : start + Math.max(0, rail.s0 - S0), d1 = start + Math.min(S1 - S0, rail.s1 - S0), n = Math.round((d1 - d0) / 1.8), steel = [.95, .93, .9], top = rail.corner ? [1, .74, .5] : steel;
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const d = d0 + (d1 - d0) * i / n, s = rail.s0 + (rail.s1 - rail.s0) * i / n, lean = (R() - .5) * (R() < .12 ? .16 : .02), now = [at(d, .36, .15), at(d, .36 + lean * .5, .68), at(d, .36 + lean, 1.17)];
      batch.tube(s, now[0], now[2], .027, steel, 7);
      if (prev) {
        batch.tube(s, prev[2], now[2], .031, top, 7); batch.tube(s, prev[1], now[1], .022, steel);
        const [a, , ] = prev, [b] = now, l = Math.hypot(b[0] - a[0], b[2] - a[2]), nx = -(b[2] - a[2]) / l * .06, nz = (b[0] - a[0]) / l * .06;
        ctx.colliders.push({ pts: [[a[0] + nx, a[2] + nz], [b[0] + nx, b[2] + nz], [b[0] - nx, b[2] - nz], [a[0] - nx, a[2] - nz]] });
      }
      prev = now;
    }
  }
}

// ---------------------------------------------------------------- compound walls and gates
function buildWalls({ ctx, batch, side, R, W, box, walls, gates, outward, roadward }) {
  const collide = (a, b, u0 = 12.55, u1 = 12.88) => { const n = Math.max(1, Math.ceil((b - a) / 8)); for (let i = 0; i < n; i++) { const p = a + (b - a) * i / n, q = a + (b - a) * (i + 1) / n; ctx.colliders.push({ pts: [[p, u0], [q, u0], [q, u1], [p, u1]].map(([s, u]) => { const v = W(s, u, 0); return [v[0], v[2]]; }) }); } };
  const y = .06; let adNo = side > 0 ? 3 : 0;
  for (const w of walls) {
    if (w.landmark) continue;
    const st = STYLE[w.style], cope = tone(st.cope), mine = gates.filter(g => g.s > w.s0 && g.s < w.s1), runs = []; let from = w.s0;
    for (const g of mine) { runs.push([from, g.s - g.half - .45]); from = g.s + g.half + .45; } runs.push([from, w.s1]);

    runs.forEach(([a, b], part) => {
      if (b - a < 1) return; collide(a, b);
      const n = Math.max(1, Math.round((b - a) / 3.3)), bay = (b - a) / n, grille = st.grille && part % 2 === 0; let high = st.h, tint = tone(st.tints[R() * st.tints.length | 0]);
      const pier = (s, top, layer) => { box(s, 12.71, y, .3, .3, top, layer, times(tint, .95), { skip: 'bt' }); box(s, 12.71, y + top, .4, .4, .07, 'concrete', times(cope, .9)); };
      for (let i = 0; i < n; i++) {
        if (R() < .22) high = st.h + (R() - .5) * .22; if (R() < .18) tint = times(tone(st.tints[R() * st.tints.length | 0]), .88 + R() * .2);
        const s0 = a + i * bay, s = s0 + bay / 2, h = grille ? .62 : high, ad = !grille && R() < st.ads, rendered = w.style === 'laterite' && !ad && R() < .16, own = rendered ? 'plaster' : st.layer, u0 = R(), size = SIZE[own];
        for (const back of [false, true]) {
          const U = back ? 12.81 : 12.63, isAd = ad && !back, layer = isAd ? (adNo % 6 < 3 ? 'adsA' : 'adsB') : own, row = adNo % 3 / 3, v0 = isAd ? row + .003 : 0, v1 = isAd ? row + .33 : own === 'blocks' ? h / 2 : .985;
          const x = q => { const k = side < 0 ? q : 1 - q; return isAd ? k * .996 + .002 : u0 + k * bay / size[0]; }; // reads left to right from the road
          batch.face(s, [W(s0, U, y + h), W(s0 + bay, U, y + h), W(s0 + bay, U, y), W(s0, U, y)], [uvOf(layer, x(0), v0), uvOf(layer, x(1), v0), uvOf(layer, x(1), v1), uvOf(layer, x(0), v1)], isAd || rendered ? times(WHITE, .92) : tint, back ? outward(s) : roadward(s), { cast: true });
        }
        if (ad) adNo++;
        box(s, 12.72, y + h, bay, .3, .07, 'concrete', times(cope, .8 + R() * .25), { roll: -.12, skip: 'ns', topCol: times(cope, .7 + R() * .3) });
        pier(s0, h + (grille ? 1.28 : .1), own);
        if (grille) {
          const black = tone('#2b2d30'), bars = Math.round((bay - .3) / .15);
          for (const q of [.12, 1.12]) box(s, 12.72, y + h + .07 + q, bay - .3, .035, .035, 'metal', black, { skip: 'ns' });
          for (let k = 0; k < bars; k++) box(s0 + .15 + (bay - .3) * (k + .5) / bars, 12.72, y + h + .07, .018, .018, 1.24, 'metal', black, { skip: 'bt' });
        }
        if (st.drape && R() < .5) for (let k = 0; k < 26; k++) { // creeper and dry fern hanging over the coping
          const q = s0 + R() * bay * .9, len = .12 + R() * .42, col = times(R() < .55 ? [.24, .15, .06] : [.07, .14, .03], .6 + R() * .6), top = y + h + .1;
          batch.face(s, [W(q, 12.55 - R() * .05, top), W(q + .05 + R() * .09, 12.55, top), W(q + R() * .1, 12.5 - R() * .1, top - len)], DAB, col, roadward(s));
        }
      }
      pier(b, grille ? 1.9 : high + .1, st.layer);
    });

    for (const g of mine) {
      const ph = st.h + .55, paint = tone(st.gate), leaf = g.half - .06, bars = Math.round(leaf / .14);
      for (const e of [-1, 1]) {
        const ps = g.s + e * (g.half + .22), hinge = g.s + e * g.half, swing = g.open ? 1.35 : .01 + R() * .04;
        box(ps, 12.71, y, .46, .46, ph, st.layer, tone(st.tints[0]), { skip: 'bt' }); box(ps, 12.71, y + ph, .62, .62, .1, 'concrete', cope); box(ps, 12.71, y + ph + .1, .3, .3, .12, 'concrete', times(cope, .9));
        // A piece of the leaf, l metres from the hinge. The leaf swings inward when the gate stands open.
        const piece = (l, y1, along, high, thick) => box(hinge - e * l * Math.cos(swing), 12.75 + l * Math.sin(swing), y1, along, thick, high, 'metal', paint, { yaw: -e * swing });
        for (const q of [.18, 1.05, 1.72]) piece(leaf / 2, q, leaf, .05, .04);
        for (const l of [.03, leaf - .03]) piece(l, .16, .055, 1.66, .045);
        piece(leaf / 2, .23, leaf - .06, .82, .008);
        for (let k = 1; k < bars; k++) piece(leaf * k / bars, 1.1, .02, .62, .02);
        collide(ps - .23, ps + .23); if (!g.open) collide(Math.min(hinge, g.s), Math.max(hinge, g.s), 12.7, 12.8);
      }
      if (st.board !== undefined && g === mine[0]) { // name board on posts beside the gate
        const c = g.s + g.half + 2.6, U = 12.42, low = st.h + .28, v = st.board / 3, x = q => (side < 0 ? q : 1 - q) * .996 + .002;
        batch.face(c, [W(c - 1.6, U, low + 1.05), W(c + 1.6, U, low + 1.05), W(c + 1.6, U, low), W(c - 1.6, U, low)], [uvOf('boards', x(0), v + .003), uvOf('boards', x(1), v + .003), uvOf('boards', x(1), v + .33), uvOf('boards', x(0), v + .33)], WHITE, roadward(c), { cast: true });
        box(c, U + .035, low, 3.2, .05, 1.05, 'metal', [.4, .4, .4], { skip: 'r' });
        for (const q of [-1.2, 1.2]) box(c + q, U + .09, .08, .06, .06, low + .9, 'metal', [.3, .3, .32], { skip: 'bt' });
      }
    }
  }
}
