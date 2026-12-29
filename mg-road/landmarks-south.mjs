// PVS Circle and the blocks just north of it, modelled one by one on their mapped footprints.
// Everything is written into a few shared material buffers, so the whole group costs about twenty draw calls.
import { THREE, rng, canvasTexture, litSheet } from './core.mjs';

const NEAR = 40, FAR = 175; // s values of the two batches: the circle itself, and the hotel group
const PLASTER = 'plaster', PAINT = 'paint', TRIM = 'trim', GLASS = 'glass', SIGN = 'sign', LATTICE = 'lattice', TOWER = 'tower', LATERITE = 'laterite';
const CREAM = '#e2d3b0', BROWN = '#4a2a1c', STEEL = '#8d9194', DARK = '#1b1c1e', CONCRETE = '#b4aea2', WHITE = '#e9e7df';

// ---------- geometry writer ----------
const colours = new Map();
function rgb(hex) { if (!colours.has(hex)) { const c = new THREE.Color(hex); colours.set(hex, [c.r, c.g, c.b]); } return colours.get(hex); }

class Writer {
  constructor() { this.parts = new Map(); this.batch = NEAR; }
  part(material) {
    const key = material + '|' + this.batch;
    if (!this.parts.has(key)) this.parts.set(key, { material, s: this.batch, position: [], normal: [], uv: [], color: [] });
    return this.parts.get(key);
  }
  // Corners anticlockwise as seen from the visible side. uv defaults are in metres.
  tri(material, a, b, c, hex, ua, ub, uc) {
    const P = this.part(material), [r, g, bl] = rgb(hex);
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = c[0] - a[0], fy = c[1] - a[1], fz = c[2] - a[2];
    let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; nx /= l; ny /= l; nz /= l;
    P.position.push(...a, ...b, ...c); P.uv.push(...ua, ...ub, ...uc);
    for (let i = 0; i < 3; i++) { P.normal.push(nx, ny, nz); P.color.push(r, g, bl); }
  }
  quad(material, a, b, c, d, hex, uv) { this.tri(material, a, b, c, hex, uv[0], uv[1], uv[2]); this.tri(material, a, c, d, hex, uv[0], uv[2], uv[3]); }
  // Straight bar between two points.
  bar(material, p, q, t, hex) {
    const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), len = d.length(); d.normalize();
    const side = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > .9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(t / 2), up = new THREE.Vector3().crossVectors(side, d).normalize().multiplyScalar(t / 2);
    const corner = (o, i, j) => [o[0] + side.x * i + up.x * j, o[1] + side.y * i + up.y * j, o[2] + side.z * i + up.z * j], ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) { const [i, j] = ring[k], [m, n] = ring[(k + 1) % 4]; this.quad(material, corner(p, m, n), corner(p, i, j), corner(q, i, j), corner(q, m, n), hex, [[t, 0], [0, 0], [0, len], [t, len]]); }
  }
  cylinder(material, x, z, y0, y1, r, sides, hex, top = true) {
    for (let i = 0; i < sides; i++) {
      const a = i / sides * Math.PI * 2, b = (i + 1) / sides * Math.PI * 2, p = [x + Math.sin(a) * r, z + Math.cos(a) * r], q = [x + Math.sin(b) * r, z + Math.cos(b) * r];
      this.quad(material, [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], hex, [[a * r, y0], [b * r, y0], [b * r, y1], [a * r, y1]]);
      if (top) this.tri(material, [x, y1, z], [p[0], y1, p[1]], [q[0], y1, q[1]], hex, [x, z], p, q);
    }
  }
  flat(material, pts, y, hex) {
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(...p)), [])) {
      const [p, q, r] = [pts[a], pts[b], pts[c]], up = (q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]) > 0;
      const [m, n] = up ? [q, r] : [r, q]; this.tri(material, [p[0], y, p[1]], [m[0], y, m[1]], [n[0], y, n[1]], hex, p, m, n);
    }
  }
}

// ---------- wall frames: a runs to the viewer's right, o points outwards ----------
function frame(p, q) {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]), dx = (q[0] - p[0]) / len, dz = (q[1] - p[1]) / len;
  return { ox: p[0], oz: p[1], dx, dz, nx: -dz, nz: dx, len };
}
function at(F, a, y, o = 0) {
  if (!F.top) return [F.ox + F.dx * a + F.nx * o, y, F.oz + F.dz * a + F.nz * o];
  const v = (y - F.y0) / (F.y1 - F.y0), t = a / F.len, mix = (m, n, k) => m + (n - m) * k; // leaning wall
  return [0, 1].map(i => mix(mix(F.p[i], F.q[i], t), mix(F.top[0][i], F.top[1][i], t), v)).reduce((r, c, i) => { r[i * 2] = c + (i ? F.nz : F.nx) * o; return r; }, [0, y, 0]);
}
const outward = pts => pts.reduce((n, p, i) => { const q = pts[(i + 1) % pts.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? [...pts].reverse() : pts;
const edges = pts => pts.map((p, i) => frame(p, pts[(i + 1) % pts.length]));
function inset(pts, d) {
  const E = edges(pts);
  return pts.map((p, i) => {
    const a = E[(i + pts.length - 1) % pts.length], b = E[i], k = 1 + a.nx * b.nx + a.nz * b.nz;
    return [p[0] - (a.nx + b.nx) / k * d, p[1] - (a.nz + b.nz) / k * d];
  });
}

let W; // the active Writer
let distant = false; // true for buildings seen from far away: window bars lose their side faces
function rect(material, F, a0, a1, y0, y1, o, hex, uv) {
  W.quad(material, at(F, a0, y0, o), at(F, a1, y0, o), at(F, a1, y1, o), at(F, a0, y1, o), hex, uv ? [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]] : [[a0, y0], [a1, y0], [a1, y1], [a0, y1]]);
}
function box(material, F, a0, a1, y0, y1, o0, o1, hex, { top = true, bottom = true, sides = true, back = false } = {}) {
  rect(material, F, a0, a1, y0, y1, o1, hex);
  const Q = (p, q, r, s, uv) => W.quad(material, p, q, r, s, hex, uv);
  if (sides) {
    Q(at(F, a0, y0, o0), at(F, a0, y0, o1), at(F, a0, y1, o1), at(F, a0, y1, o0), [[o0, y0], [o1, y0], [o1, y1], [o0, y1]]);
    Q(at(F, a1, y0, o1), at(F, a1, y0, o0), at(F, a1, y1, o0), at(F, a1, y1, o1), [[o1, y0], [o0, y0], [o0, y1], [o1, y1]]);
  }
  if (top) Q(at(F, a0, y1, o1), at(F, a1, y1, o1), at(F, a1, y1, o0), at(F, a0, y1, o0), [[a0, o1], [a1, o1], [a1, o0], [a0, o0]]);
  if (bottom) Q(at(F, a0, y0, o0), at(F, a1, y0, o0), at(F, a1, y0, o1), at(F, a0, y0, o1), [[a0, o0], [a1, o0], [a1, o1], [a0, o1]]);
  if (back) Q(at(F, a1, y0, o0), at(F, a0, y0, o0), at(F, a0, y1, o0), at(F, a1, y1, o0), [[a1, y0], [a0, y0], [a0, y1], [a1, y1]]);
}
// Wall surface with rectangular holes.
function wall(F, y0, y1, holes, hex, { a0 = 0, a1 = F.len, o = 0, material = PLASTER } = {}) {
  const ys = [...new Set([y0, y1, ...holes.flatMap(h => [h.y0, h.y1])])].filter(y => y >= y0 && y <= y1).sort((a, b) => a - b);
  for (let i = 1; i < ys.length; i++) {
    const mid = (ys[i - 1] + ys[i]) / 2; let a = a0;
    for (const h of holes.filter(h => h.y0 < mid && h.y1 > mid).sort((m, n) => m.a0 - n.a0)) { if (h.a0 > a) rect(material, F, a, h.a0, ys[i - 1], ys[i], o, hex); a = Math.max(a, h.a1); }
    if (a < a1) rect(material, F, a, a1, ys[i - 1], ys[i], o, hex);
  }
}
function reveal(F, h, depth, hex, o = 0) {
  const { a0, a1, y0, y1 } = h, i = o - depth, Q = (p, q, r, s, w) => W.quad(PLASTER, p, q, r, s, hex, [[0, y0], [w, y0], [w, y1], [0, y1]]);
  Q(at(F, a0, y0, o), at(F, a0, y0, i), at(F, a0, y1, i), at(F, a0, y1, o), depth); Q(at(F, a1, y0, i), at(F, a1, y0, o), at(F, a1, y1, o), at(F, a1, y1, i), depth);
  Q(at(F, a0, y0, o), at(F, a1, y0, o), at(F, a1, y0, i), at(F, a0, y0, i), a1 - a0); Q(at(F, a0, y1, i), at(F, a1, y1, i), at(F, a1, y1, o), at(F, a0, y1, o), a1 - a0);
}
const PANES = ['#1c2529', '#232c2e', '#161c20', '#2c3534', '#1a2228', '#39403c', '#56574f'];
let random = rng(77);
const pick = list => list[Math.floor(random() * list.length)];
// Recessed window: frame bars, panes with varied tones (some with curtains), sill and optional sunshade.
function windowAt(F, h, { hex = CREAM, frameHex = BROWN, depth = .2, o = 0, panes = 2, transom = 0, bar = .06, shade = 0, sill = true, tones = PANES } = {}) {
  const { a0, a1, y0, y1 } = h, i = o - depth; reveal(F, h, depth, hex, o);
  const step = (a1 - a0) / panes;
  for (let k = 0; k < panes; k++) rect(GLASS, F, a0 + step * k, a0 + step * (k + 1), y0, y1, i, pick(tones));
  for (let k = 0; k <= panes; k++) { const c = Math.min(a1 - bar / 2, Math.max(a0 + bar / 2, a0 + step * k)); if (distant) rect(TRIM, F, c - bar / 2, c + bar / 2, y0, y1, i + .05, frameHex); else box(TRIM, F, c - bar / 2, c + bar / 2, y0, y1, i, i + .05, frameHex, { top: false, bottom: false }); }
  for (const y of [y0 + bar / 2, y1 - bar / 2, ...(transom ? [y0 + (y1 - y0) * transom] : [])]) rect(TRIM, F, a0, a1, y - bar / 2, y + bar / 2, i + .055, frameHex);
  if (sill && !distant) box(PLASTER, F, a0 - .08, a1 + .08, y0 - .08, y0, o, o + .09, hex, { bottom: false });
  if (shade) box(PLASTER, F, a0 - .2, a1 + .2, y1 + .1, y1 + .18, o, o + shade, hex);
}
const windowed = (F, y0, y1, holes, hex, opt = {}) => { wall(F, y0, y1, holes, hex, opt); for (const h of holes) if (!h.open) windowAt(F, h, { hex, ...opt, ...h.opt }); };
// Evenly spaced openings between a0 and a1.
const row = (a0, a1, count, width, y0, y1, extra = {}) => Array.from({ length: count }, (_, i) => { const c = a0 + (a1 - a0) * (i + .5) / count; return { a0: c - width / 2, a1: c + width / 2, y0, y1, ...extra }; });
const parapet = (pts, y, h, hex, t = .18, out = 0) => { for (const F of edges(pts)) box(PLASTER, F, -out, F.len + out, y, y + h, -t, out, hex, { back: true }); };

// ---------- small fittings ----------
function airConditioner(F, a, y, o = 0) {
  box(PAINT, F, a - .42, a + .42, y, y + .58, o + .1, o + .42, pick(['#d8d5c9', '#c9c6ba', '#e0ddd3']));
  rect(PAINT, F, a - .33, a + .15, y + .06, y + .52, o + .425, '#55585a'); rect(PAINT, F, a - .27, a + .09, y + .12, y + .46, o + .43, '#2f3234');
  for (const k of [-.3, .3]) box(PAINT, F, a + k - .02, a + k + .02, y - .05, y, o, o + .42, '#4c4a46');
}
function tank(x, z, y, r = .62, h = 1.35, hex = '#17181a') {
  W.cylinder(PAINT, x, z, y, y + h, r, 12, hex); W.cylinder(PAINT, x, z, y + h, y + h + .16, r * .45, 8, hex);
  for (const k of [.35, .7]) W.cylinder(PAINT, x, z, y + h * k, y + h * k + .06, r + .03, 12, hex, false);
}
function mast(x, z, y, h) { W.bar(PAINT, [x, y, z], [x, y + h, z], .06, STEEL); for (const k of [.6, .75, .9]) W.bar(PAINT, [x - .5, y + h * k, z], [x + .5, y + h * k, z], .03, STEEL); }
function dish(x, y, z, yaw) {
  const g = new THREE.SphereGeometry(.62, 12, 5, 0, Math.PI * 2, 0, .85); g.translate(0, -.62, 0); g.rotateX(-.9 + Math.PI); g.rotateY(yaw); g.translate(x, y + .7, z);
  const n = g.toNonIndexed(), p = n.attributes.position, v = i => [p.getX(i), p.getY(i), p.getZ(i)], z0 = [0, 0];
  for (let i = 0; i < p.count; i += 3) { W.tri(PAINT, v(i), v(i + 1), v(i + 2), '#d9d9d4', z0, z0, z0); W.tri(PAINT, v(i), v(i + 2), v(i + 1), '#c9c9c2', z0, z0, z0); }
  W.bar(PAINT, [x, y, z], [x, y + .7, z], .07, STEEL);
}
function railing(p, q, height = .95) { // stainless handrail that follows the slope between two floor points
  const up = (v, h) => [v[0], v[1] + h, v[2]], mix = t => p.map((c, i) => c + (q[i] - c) * t), n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[2] - p[2]) / 1.1));
  for (let i = 0; i <= n; i++) W.bar(PAINT, mix(i / n), up(mix(i / n), height), .05, '#b9bdc0');
  for (const h of [height, height * .66, height * .33]) W.bar(PAINT, up(p, h), up(q, h), h === height ? .06 : .03, '#c3c7ca');
}

// ---------- signs: photographs and drawn lettering in one atlas ----------
const SANS = '"Nirmala UI", "Noto Sans Kannada", Arial, sans-serif';
function text(c, str, x, y, max, px, fill, { font = SANS, weight = 700, align = 'center', style = '' } = {}) {
  do { c.font = `${style} ${weight} ${px}px ${font}`; px -= 1; } while (c.measureText(str).width > max && px > 7);
  c.fillStyle = fill; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(str, x, y);
}
const board = (bg, lines) => (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); for (const [str, y, size, fill, opt] of lines) text(c, str, w / 2, h * y, w * .92, h * size, fill, opt); };
const letters = lines => (c, w, h) => { for (const [str, x, y, size, fill, opt] of lines) text(c, str, w * x, h * y, w * (opt?.max || .96), h * size, fill, opt); };
// What shows through a shop front: 0 stacked boxes on lit shelves, 1 hanging clothes, 2 counter with posters.
function interior(kind) {
  return (c, w, h) => {
    const r = rng(31 + kind * 7), tones = [['#a34a3a', '#d2b465', '#4d7f9c', '#8fa268', '#d6d1c2', '#6d5a7a', '#c07a48'], ['#7f2436', '#d9a441', '#2c6470', '#c8c1b2', '#3b3f63', '#9b5b7a', '#5d7a45'], ['#dfe4e4', '#3f77a8', '#c23a34', '#e3c14c', '#4b8a6c']][kind];
    const wash = c.createLinearGradient(0, 0, 0, h); wash.addColorStop(0, '#a9a594'); wash.addColorStop(.35, '#7d786a'); wash.addColorStop(1, '#3e3a34'); c.fillStyle = wash; c.fillRect(0, 0, w, h);
    const tone = () => tones[Math.floor(r() * tones.length)];
    if (kind === 0) for (let y = 14; y < h - 20; y += 44) { for (let x = 4; x < w - 10;) { const bw = 12 + r() * 30, bh = 14 + r() * 24; c.fillStyle = tone(); c.fillRect(x, y + 38 - bh, bw, bh); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(x + 3, y + 42 - bh, bw - 7, 4); x += bw + 1 + r() * 7; } c.fillStyle = '#b8b3a4'; c.fillRect(0, y + 38, w, 4); }
    if (kind === 1) for (const y of [18, 108]) { c.fillStyle = '#c9c9c4'; c.fillRect(0, y, w, 3); for (let x = 8; x < w - 8; x += 9 + r() * 5) { const l = 52 + r() * 26; c.fillStyle = tone(); c.beginPath(); c.moveTo(x, y + 3); c.lineTo(x + 9, y + 12); c.lineTo(x + 8, y + l); c.lineTo(x - 7, y + l); c.lineTo(x - 7, y + 12); c.fill(); } }
    if (kind === 2) { for (let x = 10; x < w - 60; x += 78) { const q = 46 + r() * 34; c.fillStyle = tone(); c.fillRect(x, 24, 58, q); c.fillStyle = 'rgba(255,255,255,.7)'; c.fillRect(x + 8, 34, 42, 5); c.fillRect(x + 8, 44, 28, 4); } c.fillStyle = '#d8d6cc'; c.fillRect(0, h * .62, w, 6); c.fillStyle = '#8c6a48'; c.fillRect(0, h * .65, w, h * .35); c.fillStyle = 'rgba(190,215,225,.4)'; for (let x = 8; x < w; x += 66) c.fillRect(x, h * .69, 58, h * .2); }
    c.fillStyle = 'rgba(245,245,230,.75)'; for (const x of [w * .22, w * .68]) c.fillRect(x, 5, 60, 4); // tube lights
    const shade = c.createLinearGradient(0, 0, 0, h); shade.addColorStop(0, 'rgba(0,0,0,.35)'); shade.addColorStop(.4, 'rgba(0,0,0,.12)'); shade.addColorStop(1, 'rgba(0,0,0,.5)'); c.fillStyle = shade; c.fillRect(0, 0, w, h);
  };
}
function eyewear(c, w, h) { // spectacles on glass shelves in front of a pale panel
  const r = rng(12), g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#9fc9d8'); g.addColorStop(.55, '#dfeaec'); g.addColorStop(1, '#6f9fb4'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (let y = 40; y < h; y += 46) { c.fillStyle = 'rgba(60,90,105,.6)'; c.fillRect(w * .42, y + 14, w * .55, 3); for (let x = w * .46; x < w * .92; x += 46) { c.strokeStyle = r() > .5 ? '#23262b' : '#7a3b2c'; c.lineWidth = 3; for (const k of [0, 18]) { c.beginPath(); c.ellipse(x + k, y + 5, 8, 6, 0, 0, 7); c.stroke(); } } }
  text(c, 'EYE TEST', w * .21, h * .3, w * .34, 34, '#1b4a63'); text(c, 'ಕಣ್ಣಿನ ಪರೀಕ್ಷೆ', w * .21, h * .5, w * .34, 28, '#1b4a63');
}
const GOLD = '#a57f35', DISPLAY = 'Georgia, "Nirmala UI", serif';
const SMALL_BOARDS = [
  ['#f3f1ea', [['ಶ್ರೀ ದುರ್ಗಾ ಕ್ಲಿನಿಕ್', .28, .28, '#a3231f'], ['DENTAL & SKIN CLINIC', .7, .3, '#17407a']]],
  ['#1b3f7d', [['COMPUTER EDUCATION', .34, .3, '#fff'], ['ಕಂಪ್ಯೂಟರ್ ತರಬೇತಿ', .74, .26, '#ffe27a']]],
  ['#b3222a', [['LIFE INSURANCE', .34, .32, '#fff'], ['ADVISORS · 2nd FLOOR', .74, .22, '#ffe9c9']]],
  ['#f5d44a', [['ಜೆರಾಕ್ಸ್', .28, .32, '#8c1919'], ['XEROX · LAMINATION', .72, .3, '#1a2a66']]],
  ['#0f6b52', [['TRAVELS & TOURS', .36, .32, '#fff'], ['ಬಸ್ ಟಿಕೆಟ್', .76, .28, '#f4e18a']]],
  ['#ecebe6', [['CHARTERED ACCOUNTANTS', .34, .26, '#222'], ['ಲೆಕ್ಕ ಪರಿಶೋಧಕರು', .72, .26, '#444']]],
  ['#27282c', [['TAILORS & DRAPERS', .5, .34, '#e6d3a0', { font: DISPLAY }]]],
  ['#ffffff', [['ಮಂಗಳೂರು ಮೆಡಿಕಲ್ಸ್', .3, .28, '#167a45'], ['CHEMIST & DRUGGIST', .7, .28, '#c02626']]],
  ['#3a1d52', [['BEAUTY PARLOUR', .36, .3, '#f3d9ea'], ['ಬ್ಯೂಟಿ ಪಾರ್ಲರ್', .75, .28, '#e6a9cf']]],
  ['#e4632a', [['JUICE & ICE CREAM', .36, .3, '#fff'], ['ತಂಪು ಪಾನೀಯ', .75, .28, '#fff3b8']]],
  ['#174a5c', [['STATIONERY MART', .34, .3, '#fff'], ['ಪುಸ್ತಕ ಮಳಿಗೆ', .74, .28, '#ffd98a']]],
  ['#dcd6c4', [['ಗೋಲ್ಡ್ ಲೋನ್', .3, .32, '#8a1a1a'], ['GOLD LOAN · 1st FLOOR', .72, .26, '#5a3b10']]],
  ['#e9e4d8', [['ENGLISH ACADEMY', .32, .3, '#7b1f4b'], ['IELTS · SPOKEN ENGLISH', .72, .24, '#333']]],
];
function signList() {
  const list = [
    ['davinci', 1024, 420, 'banner-davinci'], ['logic', 768, 300, 'banner-logicmind'], ['lv', 512, 960, 'hoarding-lv'], ['samsung', 768, 160, 'sign-samsung'], ['titan', 768, 256, 'sign-titan'],
    // The photograph cuts the hoarding off at the right, so the missing end is drawn on.
    ['canara', 1420, 760, (c, w, h, image) => {
      c.drawImage(image, 0, 0, 1024, h); const strip = c.createLinearGradient(0, 0, 0, h); strip.addColorStop(0, '#0f7fbd'); strip.addColorStop(.5, '#0a7dc4'); strip.addColorStop(1, '#0c76b8'); c.fillStyle = strip; c.fillRect(1020, 0, w - 1020, h);
      c.fillStyle = '#d6ecf5'; c.fillRect(1020, 216, w - 1020, 8);
      text(c, 'a Bank', 1024, 98, 380, 108, '#eef6fa', { font: 'Georgia, serif', weight: 400, align: 'left' });
      text(c, 'en', 1024, 440, 200, 104, '#f2ecc0', { font: 'Georgia, serif', style: 'italic', align: 'left' });
      text(c, 'Loans', 1240, 640, 300, 74, '#eef6fa', { font: 'Georgia, serif' });
    }, 'hoarding-canara'],
    ['tasvaBig', 960, 300, letters([['ತಸ್ವಾ', .5, .52, .72, GOLD, { font: DISPLAY }]])],
    ['tasva', 512, 96, board('#cdbb93', [['TASVA', .54, .68, '#8f6a28', { font: DISPLAY, weight: 400 }]])],
    ['mobile', 640, 112, board('#eef2f4', [['ಮೊಬೈಲ್ ಪಾಯಿಂಟ್', .3, .4, '#1d57a5'], ['MOBILES · ACCESSORIES · SERVICE', .75, .3, '#c02626']])],
    ['print', 640, 128, (c, w, h) => { board('#f2cf3a', [['ಶ್ರೀ ಗಣೇಶ್ ಪ್ರಿಂಟರ್ಸ್', .26, .34, '#b01d1d'], ['XEROX · PROJECT BINDING · FLEX PRINTING', .62, .26, '#20307c']])(c, w, h); c.fillStyle = '#b01d1d'; c.fillRect(0, h * .82, w, h * .18); }],
    ['laptop', 640, 112, board('#25282d', [['LAPTOP SALES & SERVICE', .38, .42, '#e9ecef'], ['ಲ್ಯಾಪ್‌ಟಾಪ್ ಮಾರಾಟ ಮತ್ತು ಸೇವೆ', .78, .28, '#9fc1da']])],
    ['fabric', 512, 256, (c, w, h) => { c.fillStyle = '#5d1822'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(205,160,80,.75)'; c.lineWidth = 2; for (let y = 0; y < h + 32; y += 32) for (let x = (y / 32 % 2) * 24; x < w + 48; x += 48) for (const r of [6, 13]) { c.beginPath(); c.ellipse(x, y, r, r * 1.4, 0, 0, 7); c.stroke(); } c.fillStyle = 'rgba(30,10,10,.7)'; c.fillRect(0, h * .72, w, h * .28); text(c, 'WEDDING COLLECTION', w / 2, h * .86, w * .8, 34, '#e3c98d', { font: DISPLAY, weight: 400 }); }],
    ['manasa', 880, 88, letters([['MANASA TOWERS', .3, .52, .74, '#b3201f', { font: 'Rockwell, Georgia, serif', max: .57 }], ['ಮಾನಸ ಟವರ್ಸ್', .81, .5, .6, '#b3201f', { max: .34 }]])],
    ['deepa', 900, 196, (c, w, h) => { text(c, 'HOTEL', 6, h * .2, 300, h * .34, '#a51c1c', { align: 'left', font: '"Arial Narrow", Arial, sans-serif' }); text(c, 'DEEPA COMFORTS', w / 2, h * .7, w * .98, h * .56, '#a51c1c', { font: '"Arial Narrow", Arial, sans-serif' }); }],
    ['pvs', 800, 152, letters([['PVS GROUP', .5, .52, .92, '#7d2426', { font: 'Rockwell, Georgia, serif' }]])],
    ['years', 800, 104, letters([['Over 110 Glorious Years', .5, .5, .8, '#28648f', { font: '"Segoe Script", "Comic Sans MS", cursive' }]])],
    ['pvsName', 512, 96, board('#7f2b30', [['PVS BUILDING', .52, .6, '#f2e6cf', { font: DISPLAY }]])],
    ['crackers', 1200, 170, (c, w, h) => { board('#2f9aa0', [])(c, w, h); text(c, 'ಪಟಾಕಿ ಅಂಗಡಿ', w * .24, h * .5, w * .42, h * .6, '#f4f0c8'); text(c, "CRACKERS SHOP", w * .72, h * .4, w * .48, h * .5, '#f5f7f4'); text(c, 'WHOLESALE & RETAIL · PVS CIRCLE', w * .72, h * .8, w * .48, h * .2, '#dff0ee'); c.strokeStyle = '#e8d265'; c.lineWidth = 4; for (const x of [46, w - 46, w * .47]) for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; c.beginPath(); c.moveTo(x + Math.cos(a) * 9, h / 2 + Math.sin(a) * 9); c.lineTo(x + Math.cos(a) * 32, h / 2 + Math.sin(a) * 32); c.stroke(); } }],
    ['coffee', 1024, 560, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#3b1d17'); g.addColorStop(1, '#5a3021'); c.fillStyle = g; c.fillRect(0, 0, w, h); text(c, 'MALNAD', 50, 110, 500, 110, '#eadfc6', { align: 'left' }); text(c, 'FILTER COFFEE', 50, 218, 560, 84, '#eadfc6', { align: 'left' }); text(c, 'ಮಲೆನಾಡಿನ ಘಮಲು', 50, 330, 520, 62, '#e0b23c', { align: 'left' }); text(c, 'FRESH FROM CHIKKAMAGALURU', 50, 490, 560, 34, '#cdbda0', { align: 'left' }); c.fillStyle = '#b98a48'; c.fillRect(730, 170, 190, 300); c.fillStyle = '#7d5226'; c.fillRect(730, 170, 190, 40); c.fillStyle = '#ddc79c'; c.fillRect(752, 270, 146, 96); c.fillStyle = '#2a140f'; for (const [x, y] of [[690, 480], [720, 498], [945, 486], [918, 502], [660, 500]]) { c.beginPath(); c.ellipse(x, y, 17, 11, .6, 0, 7); c.fill(); } }],
    ['paints', 900, 500, (c, w, h) => { c.fillStyle = '#ece8dc'; c.fillRect(0, 0, w, h); ['#b5402f', '#dba23a', '#4f8f6a', '#2f6d95'].forEach((k, i) => { c.fillStyle = k; c.fillRect(i * w / 4, h * .72, w / 4, h * .28); }); text(c, 'ಕರಾವಳಿ ಪೇಂಟ್ಸ್', w / 2, h * .2, w * .8, 90, '#a3231f'); text(c, 'KARAVALI PAINTS', w / 2, h * .42, w * .8, 84, '#24303a'); text(c, 'MONSOON-PROOF EXTERIORS', w / 2, h * .61, w * .7, 36, '#4d5a62'); }],
    ['tarp', 640, 400, (c, w, h) => { const r = rng(5); c.fillStyle = '#1b3272'; c.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { const x = r() * w, y = r() * h, l = 20 + r() * 90; c.strokeStyle = r() > .5 ? 'rgba(9,18,52,.35)' : 'rgba(92,120,190,.22)'; c.lineWidth = 1 + r() * 5; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + (r() - .5) * 30, y + l / 2, x + (r() - .5) * 26, y + l); c.stroke(); } for (let i = 1; i < 4; i++) { c.fillStyle = 'rgba(8,14,40,.5)'; c.fillRect(i * w / 4, 0, 3, h); } }],
    ['shutter', 256, 256, (c, w, h) => { for (let y = 0; y < h; y += 12) { const g = c.createLinearGradient(0, y, 0, y + 12); g.addColorStop(0, '#a2a5a4'); g.addColorStop(.6, '#80837f'); g.addColorStop(1, '#4f524f'); c.fillStyle = g; c.fillRect(0, y, w, 12); } c.fillStyle = 'rgba(110,62,34,.3)'; for (let i = 0; i < 9; i++) c.fillRect(i * 31 % w, h * .7, 14, h * .3); c.fillStyle = '#5a5d5a'; c.fillRect(0, h - 12, w, 12); }],
  ];
  for (let i = 0; i < 3; i++) list.push(['shelves' + i, 400, 200, interior(i)]);
  list.push(['eyewear', 400, 200, eyewear]);
  SMALL_BOARDS.forEach(([bg, lines], i) => list.push(['board' + i, 360, 104, board(bg, lines)]));
  return list;
}
const uvOf = {};
import { image as fetchImage } from './fetch.mjs';
const loadImage = name => fetchImage(new URL(`../textures/${name}`, import.meta.url), { plain: /normal/.test(name) ? 'relief' : 'stone' });
async function signAtlas() {
  const list = await Promise.all(signList().map(async ([name, w, h, draw, source]) => ({ name, w, h, draw: typeof draw === 'string' ? (c, w, h, i) => c.drawImage(i, 0, 0, w, h) : draw, image: (source || typeof draw === 'string') && await loadImage(`mg-road/${source || draw}.jpg`) })));
  const AW = 4800, AH = 2400, gap = 8; // layout units, drawn at a slightly smaller scale
  return canvasTexture(4096, 2048, c => {
    c.scale(4096 / AW, 2048 / AH);
    let x = gap, y = gap, line = 0;
    for (const e of list.sort((a, b) => b.h - a.h)) {
      if (x + e.w + gap > AW) { x = gap; y += line + gap; line = 0; }
      if (y + e.h > AH) throw new Error('sign atlas is full at ' + e.name);
      c.save(); c.beginPath(); c.rect(x, y, e.w, e.h); c.clip(); c.translate(x, y); e.draw(c, e.w, e.h, e.image); c.restore();
      uvOf[e.name] = [(x + 2) / AW, 1 - (y + e.h - 2) / AH, (x + e.w - 2) / AW, 1 - (y + 2) / AH]; x += e.w + gap; line = Math.max(line, e.h);
    }
  });
}
const sign = (name, F, a0, a1, y0, y1, o, tint = '#ffffff') => rect(SIGN, F, a0, a1, y0, y1, o, tint, uvOf[name]);
// Board with a tray behind it, so it has thickness and casts a shadow.
function signBox(name, F, a0, a1, y0, y1, o, depth = .12, tint) { box(PAINT, F, a0, a1, y0, y1, o, o + depth, '#6d6f70', { back: true }); sign(name, F, a0 + .03, a1 - .03, y0 + .03, y1 - .03, o + depth + .012, tint); }
// Cut-out letters with some thickness.
function signLetters(name, F, a0, a1, y0, y1, o) { const step = (y1 - y0) * .012; for (let i = 0; i < 4; i++) sign(name, F, a0, a1, y0, y1, o + i * step, i === 3 ? '#ffffff' : '#c4bcb8'); }
// Shop bay: recessed goods, counter, frame and optional rolled-down shutter.
function shopBay(F, a0, a1, y0, y1, o, { seed = 0, closed = false, depth = 1.4, glazed = false, hex = '#a79a80' } = {}) {
  if (closed) { reveal(F, { a0, a1, y0, y1 }, .18, hex, o); sign('shutter', F, a0, a1, y0, y1, o - .18); return; }
  reveal(F, { a0, a1, y0, y1 }, depth, hex, o); sign('shelves' + seed % 3, F, a0, a1, y0, y1, o - depth);
  if (glazed) { for (let k = 0; k <= 3; k++) { const a = a0 + (a1 - a0) * k / 3; box(PAINT, F, Math.max(a0, a - .03), Math.min(a1, a + .03), y0, y1, o - .25, o - .19, '#b4b8ba', { top: false, bottom: false }); } box(PAINT, F, a0, a1, y0, y0 + .4, o - .25, o - .2, '#898c8c'); }
  else { box(PAINT, F, a0 + .15, a0 + (a1 - a0) * .62, y0, y0 + .95, o - .85, o - .35, pick(['#7d5a3a', '#c9c3b1', '#57605f'])); box(PAINT, F, a0, a1, y1 - .32, y1, o - .3, o - .02, '#6f7371'); }
}
// Hoarding on steel posts. The panel hangs on F between a0 and a1.
function hoarding(name, F, a0, a1, y0, y1, { ground = 0, posts = 3, back, poleHex = '#5c4a40', lean = 1.6, struts = true } = {}) {
  box(PAINT, F, a0, a1, y0, y1, -.14, 0, '#63676a', { back: true }); sign(name, F, a0 + .05, a1 - .05, y0 + .05, y1 - .05, .015);
  if (back) W.quad(SIGN, at(F, a1, y0, -.16), at(F, a0, y0, -.16), at(F, a0, y1, -.16), at(F, a1, y1, -.16), '#ffffff', [[uvOf[back][0], uvOf[back][1]], [uvOf[back][2], uvOf[back][1]], [uvOf[back][2], uvOf[back][3]], [uvOf[back][0], uvOf[back][3]]]);
  for (let i = 0; i < posts; i++) {
    const a = a0 + (a1 - a0) * (i + .5) / posts; W.bar(PAINT, at(F, a, ground, -.3), at(F, a, y1 + .15, -.3), .16, poleHex);
    if (struts) { W.bar(PAINT, at(F, a, ground, -.3 - lean), at(F, a, y0 + (y1 - y0) * .8, -.34), .08, poleHex); W.bar(PAINT, at(F, a, y0 + (y1 - y0) * .25, -.3), at(F, a, ground + (y0 + (y1 - y0) * .8 - ground) * .45, -.3 - lean * .55), .06, poleHex); }
  }
  for (const y of [y0 + .2, (y0 + y1) / 2, y1 - .2]) W.bar(PAINT, at(F, a0, y, -.2), at(F, a1, y, -.2), .07, poleHex);
}

// ---------- materials ----------
const NOISE = `
  float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
  float fb(vec2 p){return vn(p)*.55+vn(p*2.3+7.)*.3+vn(p*5.1+3.)*.15;}`;
async function materials() {
  const load = async name => { const t = new THREE.Texture(await loadImage(name)); t.needsUpdate = true; return t; };
  const [grain, bump, tower] = await Promise.all([load('painted_plaster_wall_color.jpg'), load('painted_plaster_wall_normal.jpg'), load('mg-road/glass-tower.jpg')]);
  for (const t of [grain, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 3, 1 / 3); t.anisotropy = 4; }
  grain.colorSpace = tower.colorSpace = THREE.SRGBColorSpace; tower.anisotropy = 8;
  // Plaster: uv is in metres. The photo only adds grain; rain streaks, damp at the foot and patchy paint are computed.
  const plaster = new THREE.MeshStandardMaterial({ map: grain, normalMap: bump, normalScale: new THREE.Vector2(.5, .5), roughness: .93, vertexColors: true });
  plaster.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>' + NOISE).replace('#include <map_fragment>', `
      vec2 m = vMapUv * 3.; float lum = dot(texture2D(map, vMapUv).rgb, vec3(.3,.6,.1)), mean = dot(textureLod(map, vMapUv, 9.).rgb, vec3(.3,.6,.1));
      diffuseColor.rgb *= mix(1., lum / max(mean, .05), .55);
      float streak = smoothstep(.5, .82, fb(vec2(m.x * 2.1, m.y * .16))) * (.35 + .65 * vn(vec2(m.x * .35, m.y * .2)));
      float patchy = fb(m * .33 + 11.);
      float damp = smoothstep(1.3, .1, m.y + patchy * .9 - .4);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.50,.47,.43), streak * .55) * (.86 + patchy * .24);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.60,.48,.38), damp * .6);`);
  };
  const lattice = canvasTexture(256, 256, (c, w) => {
    c.fillStyle = '#dccba6'; c.fillRect(0, 0, w, w); c.globalCompositeOperation = 'destination-out'; const n = 4, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = (i + .5) * s, y = (j + .5) * s; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.beginPath(); c.arc(x + a * s * .16, y + b * s * .16, s * .15, 0, 7); c.fill(); } }
  }, { repeat: true });
  const laterite = canvasTexture(512, 512, (c, w, h) => {
    const r = rng(9); c.fillStyle = '#6d5140'; c.fillRect(0, 0, w, h);
    for (let j = 0; j < 8; j++) for (let i = -1; i < 5; i++) { const x = i * 128 + (j % 2) * 64, y = j * 64; c.fillStyle = `hsl(${17 + r() * 9},${22 + r() * 12}%,${36 + r() * 12}%)`; c.fillRect(x + 3, y + 3, 122, 58); }
    for (let i = 0; i < 2600; i++) { c.fillStyle = r() > .5 ? 'rgba(40,18,10,.3)' : 'rgba(205,150,105,.2)'; c.fillRect(r() * w, r() * h, 1 + r() * 5, 1 + r() * 4); }
    for (let i = 0; i < 12; i++) { c.fillStyle = 'rgba(25,20,16,.13)'; c.fillRect(r() * w, 0, 8 + r() * 34, h); }
  }, { repeat: true });
  // Hoardings under lamps, box signs, painted names and shop interiors. The tarpaulin, the shutters and some small boards stay dark.
  const sheet = await signAtlas(), SHINE = { canara: [.6, 1], lv: [.6, 1], davinci: [.6, 1], logic: [.5, 1], coffee: [.7, 1], paints: [.45, 1], samsung: [.9], titan: [.9], tasvaBig: [1], tasva: [.45], mobile: [.5], print: [.4], laptop: [.9], fabric: [.5], manasa: [.7], deepa: [.9], pvs: [.35], years: [.3], pvsName: [.4, 1], crackers: [.5], tarp: [0], shutter: [0], eyewear: [.8] };
  const spots = Object.entries(uvOf).map(([name, uv]) => { const n = +name.match(/^board(\d+)$/)?.[1], [k, flood] = SHINE[name] || [name.startsWith('shelves') ? .8 : n >= 0 ? [.5, 0, .7, .3][n % 4] : 0]; return [...uv, k, flood]; });
  const std = o => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  return {
    [PLASTER]: plaster, [PAINT]: std({ roughness: .55, metalness: .1 }), [TRIM]: std({ roughness: .5, metalness: .1 }), [GLASS]: std({ roughness: .12, metalness: .25, envMapIntensity: 1.3 }),
    [SIGN]: litSheet(std({ map: sheet, roughness: .6, alphaTest: .4, side: THREE.DoubleSide }), spots, 1024, 512), [LATTICE]: std({ map: lattice, roughness: .8, alphaTest: .5 }),
    [TOWER]: std({ map: tower, roughness: .16, metalness: .2, envMapIntensity: 1.1 }), [LATERITE]: std({ map: laterite, roughness: .95 }),
  };
}

// ---------- the buildings ----------
export async function build(ctx) {
  const { spine } = ctx;
  // The low sheds and hoardings east of the circle: later modules must not fill this frontage with buildings or trees.
  ctx.reserved.push({ name: 'Crackers shop sheds and hoardings', owner: 'south', side: 1, s0: 13, s1: 60 });
  const mats = await materials(); W = new Writer(); random = rng(77);
  const world = (s, u) => { const v = spine.at(s, u); return [v.x, v.z]; }, between = (s0, u0, s1, u1) => frame(world(s0, u0), world(s1, u1));
  const footprint = id => { const b = ctx.buildings.find(b => b.id === id); let p = b.pts.slice(); if (Math.hypot(p[0][0] - p.at(-1)[0], p[0][1] - p.at(-1)[1]) < .1) p.pop(); p = outward(p); ctx.colliders.push({ pts: p }); return p; };
  // Edge of pts that faces a road direction most squarely.
  const facing = (pts, s, ds, du) => { const f = spine.frame(s), x = f.tx * ds + f.nx * du, z = f.tz * ds + f.nz * du; return edges(pts).map((F, i) => ({ F, i, k: (F.nx * x + F.nz * z) * Math.min(1, F.len / 20) })).sort((a, b) => b.k - a.k)[0]; };
  const solid = pts => ctx.colliders.push({ pts });
  // Walls that face away from MG Road are never seen, so they stay plain.
  const unseen = (F, s, side) => { const f = spine.frame(s); return (F.nx * f.nx + F.nz * f.nz) * side > .8; };

  sanuPalace(footprint(209735605)); titanBuilding(); manasaTowers(footprint(200097521)); eastSide(); distant = true; pvsBuilding(footprint(306003402));
  W.batch = FAR; hotelDeepa(footprint(143831524)); commercialStrip(footprint(209735602)); divyaEnclave(footprint(143831534));

  distant = false;
  for (const p of W.parts.values()) {
    const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(p[k], n));
    ctx.add(g, mats[p.material], p.s, { cast: ![GLASS, TOWER, LATTICE, TRIM].includes(p.material) });
  }

  function sanuPalace(pts) {
    const front = facing(pts, 4, 0, 1).i, south = facing(pts, 4, -1, 0).i, floors = [7.9, 11.1, 14.3], roof = 17.5;
    edges(pts).forEach((F, i) => {
      if (unseen(F, 4, -1)) { wall(F, 0, 17.5, [], '#c9ba96'); return; }
      const main = i === front, shown = main || i === south, n = Math.round(F.len / 2.6), bay = F.len / n;
      // Upper floors: grooved cream plaster, brown windows, round columns and moulded bands.
      floors.forEach((y, f) => {
        windowed(F, y, y + 3.2, row(0, F.len, n, 1.35, y + .75, y + 2.65), CREAM, { transom: .7, depth: .28, shade: shown ? 0 : .45 });
        if (shown) for (let g = 0; g < 5; g++) for (let k = 0; k <= n; k++) rect(TRIM, F, Math.max(0, k * bay - bay / 2 + .72), Math.min(F.len, k * bay + bay / 2 - .72), y + .55 + g * .48, y + .575 + g * .48, .006, '#a08f6c');
        if (shown && f) { box(PLASTER, F, 0, F.len, y - .3, y + .5, 0, .42, '#d5c096'); box(PLASTER, F, 0, F.len, y + .5, y + .62, 0, .52, '#8a5b40'); box(PLASTER, F, 0, F.len, y - .42, y - .3, 0, .5, '#8a5b40'); }
        for (let k = 0; k < n; k++) if (!main && random() < .3) airConditioner(F, (k + .5) * bay, y + .12, shown && f ? .42 : 0);
      });
      if (shown) for (let k = 0; k <= n; k++) { const p = at(F, Math.min(F.len - .2, Math.max(.2, k * bay)), 0, .28); W.cylinder(PLASTER, p[0], p[2], 7.9, roof, .15, 8, '#ece2c8', false); }
      box(PLASTER, F, -.3, F.len + .3, 7.35, 7.9, -.1, .75, '#cdbd98'); box(PLASTER, F, -.3, F.len + .3, roof, roof + .55, -.2, .65, '#d8c7a0');
      // Set-back top floor under a dark sheet roof.
      if (!main) podiumSide(F, i === south);
    });
    const upper = inset(pts, 1.6), eave = inset(pts, .3);
    for (const F of edges(upper)) windowed(F, roof, 20.2, row(0, F.len, Math.round(F.len / 3), 1.9, roof + 1, roof + 2.2), '#5b5650', { frameHex: '#2b2b2b', sill: false });
    for (const F of edges(eave)) box(PAINT, F, 0, F.len, 20.05, 20.35, -2.4, 0, '#26272a'); W.flat(PAINT, eave, 20.35, '#3a3b3d'); W.flat(PLASTER, pts, roof + .3, '#8e8677');
    const room = inset(pts, 6.2); for (const F of edges(room)) { wall(F, 20.3, 23, [], '#b9ad95'); box(PLASTER, F, 0, F.len, 22.9, 23.15, 0, .35, '#9d9280'); } W.flat(PLASTER, room, 23.1, '#8e8677');
    const c = room.reduce((a, p) => [a[0] + p[0] / room.length, a[1] + p[1] / room.length], [0, 0]); tank(c[0] - 1.6, c[1], 23.1, .8, 1.5); tank(c[0] + .6, c[1] + .6, 23.1, .8, 1.5); mast(c[0] + 2, c[1] - 1, 23.1, 4);

    const F = edges(pts)[front], L = F.len, back = -1.3, hex = '#cdbf9f', entry = [L * .5, L * .5 + 4.6];
    // Lattice band: a perforated screen in front of a dark cavity, with raised gold lettering.
    for (const [a0, a1] of [[.5, L - .5]]) {
      rect(PAINT, F, a0, a1, 3.95, 7.35, 0, '#6b5d45'); rect(LATTICE, F, a0, a1, 4.15, 7.15, .16, '#ffffff', [0, 0, (a1 - a0) / 1.3, 3 / 1.3]);
      for (const [y0, y1] of [[3.85, 4.2], [7.1, 7.4]]) box(PLASTER, F, 0, L, y0, y1, -.05, .26, '#e4d6b4');
      for (const a of [0, L - .5]) box(PLASTER, F, a, a + .5, 3.85, 7.4, -.05, .26, '#e4d6b4');
    }
    signLetters('tasvaBig', F, L * .22, L * .22 + 7, 4.55, 6.75, .2);
    // Ground floor: small shops in the shade of the band, and the raised store entrance between them.
    W.quad(PLASTER, at(F, 0, 3.85, back), at(F, L, 3.85, back), at(F, L, 3.85, .26), at(F, 0, 3.85, .26), '#a89c82', [[0, 0], [L, 0], [L, 1.5], [0, 1.5]]);
    const bays = [[.35, L * .25 - .1], [L * .25 + .15, L * .5 - .2], [entry[1] + .2, L - .4]];
    wall(F, 0, 3.85, [...bays.map(([a0, a1]) => ({ a0, a1, y0: .25, y1: 2.85 })), { a0: entry[0], a1: entry[1], y0: 0, y1: 3.2 }], hex, { o: back });
    bays.forEach(([a0, a1], k) => { shopBay(F, a0, a1, .25, 2.85, back, { seed: k, glazed: k !== 1 }); signBox(['mobile', 'print', 'laptop'][k], F, a0 - .1, a1 + .1, 2.8, 3.72, back + .05, .22); box(PLASTER, F, a0, a1, 0, .25, back, back + .7, '#8f8a80'); });
    for (const a of [.18, L * .25, entry[0] - .1, entry[1] + .1, L - .2]) box(PLASTER, F, a - .17, a + .17, 0, 3.85, -.3, .05, '#d9cba9', { back: true, top: false, bottom: false });
    // Stairs: eight granite steps up to a dark glazed doorway.
    const steps = 8, rise = 1.28 / steps, tread = .3, nose = back + steps * tread;
    for (let k = 0; k < steps; k++) box(PLASTER, F, entry[0] + .1, entry[1] - .1, 0, rise * (k + 1), back - .1, nose - k * tread, k % 2 ? '#7f7c77' : '#8a8781', { bottom: false });
    reveal(F, { a0: entry[0], a1: entry[1], y0: 1.28, y1: 3.2 }, 2.2, '#c6b48e', back); rect(GLASS, F, entry[0], entry[1], 1.28, 3.2, back - 2.2, '#1d1a16');
    for (const k of [.33, .67]) box(PAINT, F, entry[0] + 4.6 * k - .04, entry[0] + 4.6 * k + .04, 1.28, 3.2, back - 2.2, back - 2.12, '#b08d4a');
    signBox('tasva', F, entry[0] - .1, entry[1] + .1, 3.02, 3.86, .02, .26);
    for (const a of [entry[0] + .2, entry[0] + 2.3, entry[1] - .2]) { railing(at(F, a, .16, nose), at(F, a, 1.28, back + .2)); }
    signBox('fabric', F, L - 4.9, L - .6, 4.35, 6.9, .2, .1);
    // Tenants' banners hang over the first upper floor, as in the 2022 photograph.
    signBox('davinci', F, L - 6.9, L - .15, 7.95, 10.72, .55, .1); signBox('logic', F, L - 7.6, L - 2.5, 10.75, 12.74, .55, .1);
    signBox('board1', F, .8, 6, 8.1, 9.6, .55, .1); signBox('board12', F, 6.3, 11.4, 8.2, 9.6, .55, .1); signBox('board0', F, 1.2, 6.2, 14.6, 16, .55, .1); signBox('board5', F, 7.4, 10.4, 11.5, 12.4, .55, .08); signBox('board2', F, L - 2.4, L - .6, 13.6, 14.2, .55, .06);
  }
  function podiumSide(F, shown) {
    const n = Math.floor(F.len / 4.4), bay = F.len / n, holes = Array.from({ length: n }, (_, k) => ({ a0: k * bay + .5, a1: (k + 1) * bay - .5, y0: .25, y1: 2.9 }));
    wall(F, 0, 7.35, holes, '#d3c29c'); holes.forEach((h, k) => { shopBay(F, h.a0, h.a1, h.y0, h.y1, 0, { seed: k, closed: !shown || k % 3 === 1, depth: 1 }); if (shown) signBox('board' + (k * 3 + 4) % 13, F, h.a0 - .2, h.a1 + .2, 2.95, 3.8, .02, .16); });
    if (shown) { rect(PAINT, F, F.len - 11, F.len - .4, 4.1, 7.2, .02, '#6b5d45'); rect(LATTICE, F, F.len - 11, F.len - .4, 4.15, 7.15, .16, '#ffffff', [0, 0, 8.1, 2.3]); for (const [y0, y1] of [[3.9, 4.2], [7.1, 7.4]]) box(PLASTER, F, F.len - 11.2, F.len, y0, y1, 0, .26, '#e4d6b4'); }
  }

  function titanBuilding() {
    const s0 = 21, s1 = 36.6, uf = -11, ub = -23.5, pts = outward([world(s0, uf), world(s1, uf + .5), world(s1, ub), world(s0, ub)]); solid(pts);
    const OCHRE = '#a87a3c', PALE = '#c79a55', E = edges(pts), front = facing(pts, 28, 0, 1).i, south = facing(pts, 28, -1, 0).i;
    E.forEach((F, i) => {
      const L = F.len, main = i === front;
      const lower = main ? [{ a0: 1.6, a1: L - 1.2, y0: .5, y1: 3.15, open: true }] : row(0, L, 3, 1.3, 1, 2.3);
      windowed(F, 0, 4.1, lower, i === south ? '#8a6330' : OCHRE, { frameHex: '#3c2a1e' });
      const upper = main ? row(1.2, L - .6, 4, 1.15, 4.95, 6.5) : row(0, L, 4, 1.2, 4.95, 6.4);
      windowed(F, 4.1, 7.4, upper, OCHRE, { frameHex: '#d9d2c0', depth: .3, transom: .72, panes: 2 });
      // Piers with corbels carry the projecting roof slab.
      const n = main ? 5 : 4; for (let k = 0; k <= n; k++) { const a = Math.min(L - .2, Math.max(.2, k * L / n)); box(PLASTER, F, a - .2, a + .2, 4.1, 6.9, 0, .22, PALE); box(PLASTER, F, a - .15, a + .15, 6.9, 7.35, 0, .7, PALE); }
      box(PLASTER, F, -.2, L + .2, 4, 4.25, 0, .35, '#7d5a2c'); box(PLASTER, F, -.75, L + .75, 7.35, 7.6, -.2, .75, '#b98b48');
      // Stepped parapet, highest in the middle of the front.
      if (main) [[0, L, 8.15], [L * .2, L * .8, 8.5], [L * .33, L * .67, 8.85], [L * .43, L * .57, 9.15]].forEach(([a0, a1, y], k) => { box(PLASTER, F, a0, a1, 7.6 + (k ? .5 + k * .3 - .1 : 0), y, -.25, .1 + k * .02, k ? PALE : '#bb8d49', { back: true }); box(PLASTER, F, a0 - .06, a1 + .06, y, y + .07, -.3, .18, '#8a5f2c'); });
      else box(PLASTER, F, 0, L, 7.6, 8.15, -.25, .1, '#b98b48', { back: true });
    });
    W.flat(PLASTER, pts, 7.65, '#8b8170');
    const F = E[front], L = F.len;
    // White tiled shopfront with display windows and the dark Titan fascia.
    const holes = [[2.3, 4.6], [5.1, 7.6], [8.1, 10.4], [11, L - 1.9]].map(([a0, a1]) => ({ a0, a1, y0: .75, y1: 2.7 }));
    wall(F, .3, 3.15, holes, '#dfe2e2', { a0: 1.6, a1: L - 1.2, o: .3 }); holes.forEach((h, k) => { reveal(F, h, .3, '#cfd3d3', .3); sign('eyewear', F, h.a0, h.a1, h.y0, h.y1, -.1); for (const a of [h.a0, h.a1 - .06]) box(PAINT, F, a, a + .06, h.y0, h.y1, 0, .1, '#c9ced0'); });
    box(PLASTER, F, 1.5, L - 1.1, 0, .32, 0, .7, '#8f8a80'); box(PAINT, F, 1.6, L - 1.2, 3.1, 3.2, 0, .36, '#c9ced0'); for (const a of [1.6, L - 1.35]) box(PAINT, F, a, a + .15, .3, 3.15, 0, .3, '#d5d9da');
    signBox('titan', F, 2.1, L - 1.5, 3.05, 4.95, .3, .3); signBox('samsung', F, .9, L - .5, 6.35, 7.95, .72, .2);
    signBox('board4', F, .15, 1.45, 1.4, 2.1, .02, .08); signBox('board6', E[south], E[south].len - 3.2, E[south].len - .3, 2.7, 3.6, .05, .12); airConditioner(E[south], 5, 4.6); airConditioner(F, L - .75, 4.4);
    const d = at(F, L * .8, 7.65, -1.6); dish(d[0], 8.1, d[2], 2.4); const t = at(F, 4, 7.65, -8); tank(t[0], t[2], 7.65);
    // Tall frame on the roof: advertisement to the north, blue tarpaulin on the back towards the circle.
    const G = between(33.4, -11, 32.6, -21.4); hoarding('paints', G, 0, G.len, 8.9, 14.8, { ground: 7.65, posts: 4, back: 'tarp', poleHex: '#b8bcc0', lean: 2.1 });
  }

  function manasaTowers(pts) {
    const GREY = '#c3bdb0', base = 9.6, neck = 19.4, crown = 29.6, front = facing(pts, 58, 0, 1).i, count = pts.length;
    const low = inset(pts, 2), high = inset(pts, 5.4), lowE = edges(low), names = ['board7', 'board1', 'board10', 'board0', 'board3', 'board9', 'board5', 'board8', 'board11', 'board4', 'board6'];
    edges(pts).forEach((F, i) => {
      const L = F.len, street = i === front || i === (front + 1) % count, n = Math.max(2, Math.round(L / 4)), bay = L / n;
      if (street) { // shops, name band, glazed first floor with boards, red sloped roof
        const holes = Array.from({ length: n }, (_, k) => ({ a0: k * bay + .3, a1: (k + 1) * bay - .3, y0: .3, y1: 3.1 }));
        wall(F, 0, 4.1, holes, WHITE); holes.forEach((h, k) => { shopBay(F, h.a0, h.a1, h.y0, h.y1, 0, { seed: k + i, closed: k === 5, glazed: k % 2 === 0 }); signBox(names[(k + i) % 11], F, h.a0, h.a1, 3.15, 3.95, .02, .16); });
        box(PLASTER, F, -.1, L + .1, 4.1, 5.15, -.2, .9, '#ebe9e2'); box(PLASTER, F, 0, L, 0, .3, 0, 1.1, '#8f8a80');
        if (i === front) signLetters('manasa', F, L * .14, L * .14 + 10.4, 4.13, 5.13, .92);
        windowed(F, 5.15, 8.6, Array.from({ length: n }, (_, k) => ({ a0: k * bay + .12, a1: (k + 1) * bay - .12, y0: 5.9, y1: 8.1 })), '#d4d0c4', { frameHex: '#b8bcbd', panes: 3, depth: .15, sill: false });
        for (let k = 0; k < n; k++) if ((k * 7 + i) % 5 < 3) signBox(names[(k * 4 + 5) % 11], F, k * bay + .1, (k + 1) * bay - .1, 5.2, 6.35, .05, .12);
        redRoof(F, 0, L, 8.35, 9.75, 1.5, -2.1);
        // Tiled lean-to over the forecourt.
        if (i === front) { redRoof(F, L * .06, L * .4, 2.95, 3.55, 3.1, .3); for (const k of [.07, .23, .39]) W.bar(PAINT, at(F, L * k, 0, 2.9), at(F, L * k, 3, 2.9), .08, '#6a6d6e'); }
      } else if (unseen(F, 58, -1)) wall(F, 0, base, [], GREY); else windowed(F, 0, base, [...row(0, L, n, 2, 1.2, 2.7), ...row(0, L, n, 2.2, 5.6, 7.4)], GREY, { frameHex: '#5d5f5f', shade: .4 });
    });
    W.flat(PLASTER, pts, base - .02, '#8b867b');
    // Leaning concrete base: floor bands with rows of triangular openings.
    lowE.forEach((E, i) => {
      const F = { ...E, p: low[i], q: low[(i + 1) % count], top: [high[i], high[(i + 1) % count]], y0: base, y1: neck };
      const L = F.len, n = Math.max(2, Math.round(L / 3.2)), bay = L / n, holes = [];
      if (!unseen(F, 58, -1)) for (let f = 0; f < 3; f++) for (let k = 0; k < n; k++) holes.push({ a0: k * bay + .25, a1: (k + 1) * bay - .25, y0: base + .9 + f * 3.2, y1: base + 3 + f * 3.2 });
      wall(F, base, neck, holes, GREY);
      for (const h of holes) {
        const back = o => rect(GLASS, F, h.a0, h.a1, h.y0, h.y1, o, pick(['#14181a', '#1b2022', '#101315'])); back(-.9); reveal(F, h, .9, '#8f8a7f');
        W.tri(PLASTER, at(F, h.a0, h.y0, 0), at(F, h.a1, h.y0, 0), at(F, h.a0, h.y1, 0), GREY, [h.a0, h.y0], [h.a1, h.y0], [h.a0, h.y1]); // the infill makes each opening a triangle
        W.quad(PLASTER, at(F, h.a1, h.y0, 0), at(F, h.a1, h.y0, -.35), at(F, h.a0, h.y1, -.35), at(F, h.a0, h.y1, 0), '#a39e92', [[0, h.y0], [.35, h.y0], [.35, h.y1], [0, h.y1]]);
      }
      for (let f = 0; f <= 3; f++) box(PLASTER, F, 0, L, base + f * 3.2 + .1, base + f * 3.2 + .3, 0, .22, '#d0cabd');
    });
    // Blue glass block: the photograph is used once on the street face, and a clean part of it on the others.
    const block = inset(pts, 4.9);
    edges(block).forEach((F, i) => {
      const L = F.len; W.quad(TOWER, at(F, 0, neck, 0), at(F, L, neck, 0), at(F, L, crown, 0), at(F, 0, crown, 0), '#ffffff', i === front ? [[0, .06], [1, .06], [1, 1], [0, 1]] : (u => [[u, .1], [u + Math.min(.4, L / 70), .1], [u + Math.min(.4, L / 70), .96], [u, .96]])(.59));
      for (let y = neck; y <= crown; y += 3.4) box(PAINT, F, 0, L, y - .04, y + .04, 0, .05, '#2d4a59', { sides: false });
      box(PLASTER, F, -.45, L + .45, crown, crown + 1.5, -.3, .45, '#b9b4a6', { back: true }); box(PLASTER, F, 0, L, neck - .35, neck, -.7, .2, '#cbc5b8');
    });
    W.flat(PLASTER, block, crown + .1, '#8a857a');
    const c = block.reduce((a, p) => [a[0] + p[0] / count, a[1] + p[1] / count], [0, 0]); for (const k of [-2, 0, 2]) tank(c[0] + k, c[1], crown + .1, .85, 1.6); mast(c[0] + 5, c[1] + 4, crown, 5);
    // LV hoarding beside the north corner.
    const H = between(86.8, -17, 87.8, -11.1); hoarding('lv', H, 0, H.len, 4.6, 15.6, { posts: 2, poleHex: '#6a6e70', lean: 2.4 });
    for (const a of [H.len * .25, H.len * .75]) { const p = at(H, a, 0, -.3); ctx.colliders.push({ x: p[0], z: p[2], r: .3 }); }
  }
  // Ribbed red sheet roof falling from o0 (high) to o1 (low, outside).
  function redRoof(F, a0, a1, yLow, yHigh, out, inside) {
    const n = Math.round((a1 - a0) / .45), tones = ['#9c4030', '#8f3a2c', '#a8493a', '#944434'];
    for (let k = 0; k < n; k++) {
      const a = a0 + (a1 - a0) * k / n, b = a0 + (a1 - a0) * (k + 1) / n, m = (a + b) / 2, hex = tones[(k * 7) % 4], uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
      W.quad(PAINT, at(F, a, yLow, out), at(F, m, yLow + .07, out), at(F, m, yHigh + .07, inside), at(F, a, yHigh, inside), hex, uv); W.quad(PAINT, at(F, m, yLow + .07, out), at(F, b, yLow, out), at(F, b, yHigh, inside), at(F, m, yHigh + .07, inside), hex, uv);
    }
    W.quad(PAINT, at(F, a0, yHigh - .04, inside), at(F, a1, yHigh - .04, inside), at(F, a1, yLow - .04, out), at(F, a0, yLow - .04, out), '#5b4a42', [[0, 0], [1, 0], [1, 1], [0, 1]]);
    box(PAINT, F, a0, a1, yLow - .16, yLow, out - .06, out, '#7a3226', { back: true });
  }

  function pvsBuilding(pts) {
    const MAROON = '#8c3a38', WALL = '#e0cf9f', storey = 3.3, base = 4.2, top = base + storey * 7, north = facing(pts, -45, 1, 0).i;
    edges(pts).forEach((F, i) => {
      const L = F.len, groups = Math.max(1, Math.round(L / 9)), g = L / groups;
      // Ground floor
      const shops = L > 12 ? Array.from({ length: Math.floor(L / 4.6) }, (_, k, w = L / Math.floor(L / 4.6)) => ({ a0: k * w + .35, a1: (k + 1) * w - .35, y0: .25, y1: 3 })) : [];
      wall(F, 0, base, shops, '#cdbb8c'); shops.forEach((h, k) => { shopBay(F, h.a0, h.a1, h.y0, h.y1, 0, { seed: k, closed: (k + i) % 4 === 2, glazed: k % 2 > 0 }); signBox('board' + (k * 5 + i + 2) % 13, F, h.a0, h.a1, 3.05, 3.9, .03, .16); });
      for (let f = 0; f < 7; f++) {
        const y = base + f * storey, holes = [];
        for (let k = 0; k < groups; k++) holes.push({ a0: k * g + 1.3, a1: (k + 1) * g - 1.3, y0: y + 1.05, y1: y + 2.5 });
        wall(F, y, y + storey, holes, WALL);
        for (const h of holes) {
          windowAt(F, h, { hex: WALL, frameHex: '#b9b5a6', panes: 8, depth: .3, bar: .05, sill: false }); const n = 4;
          for (let k = 0; k <= n; k++) { const a = h.a0 + (h.a1 - h.a0) * k / n; box(PLASTER, F, a - .06, a + .06, h.y0, h.y1, -.3, .32, '#ddcfa6', { top: false, bottom: false }); } // vertical fins
          for (const e of [h.y0 - .14, h.y1]) box(PLASTER, F, h.a0 - .15, h.a1 + .15, e, e + .14, 0, .4, '#cfbd8d');
          if (random() < .3) airConditioner(F, h.a0 + 1 + random() * 4, h.y0 - .85, 0);
        }
      }
      // Maroon ladder band, silver corner cladding and the heavy maroon parapet.
      if (L > 20) { const a = g * Math.floor(groups / 2); box(PLASTER, F, a - .75, a - .45, base, top, 0, .3, MAROON); box(PLASTER, F, a + .45, a + .75, base, top, 0, .3, MAROON); for (let y = base + .3; y < top; y += .55) box(PAINT, F, a - .45, a + .45, y, y + .16, 0, .2, '#a0505a', { sides: false }); }
      if (i === north || L > 24) { box(PAINT, F, L - 1.1, L + .12, base, top, 0, .12, '#a9aeb3'); for (let y = base + 1.6; y < top; y += storey) box(PLASTER, F, L - 1.2, L + .3, y, y + .3, 0, .3, MAROON); }
      box(PLASTER, F, -.7, L + .7, top, top + 1.55, -.25, .7, MAROON, { back: true }); box(PLASTER, F, 0, L, base - .15, base + .12, 0, .7, '#b99c68');
    });
    W.flat(PLASTER, pts, top + .1, '#8b8372');
    const F = edges(pts)[north], L = F.len; signBox('pvsName', F, L * .5 - 3, L * .5 + 3, 4.4, 5.3, .5, .14);
    // Raised lift block with the roof letters on their steel frame.
    const R = (a, o) => { const p = at(F, a, 0, o); return [p[0], p[2]]; }, room = outward([R(1.5, -1), R(L * .55, -1), R(L * .55, -10), R(1.5, -10)]);
    for (const E of edges(room)) { windowed(E, top, top + 3.6, row(0, E.len, 1, 1.4, top + 1.2, top + 2.5), WALL, { frameHex: '#b9b5a6' }); box(PLASTER, E, -.4, E.len + .4, top + 3.6, top + 4.8, -.25, .4, MAROON, { back: true }); } W.flat(PLASTER, room, top + 3.8, '#8b8372');
    const y = top + 5.1; signLetters('pvs', F, 2.4, 13, y + 1.55, y + 3.55, -1.2); signLetters('years', F, 1.8, 13.4, y, y + 1.45, -1.2);
    for (let a = 2; a < 14; a += 1.9) W.bar(PAINT, at(F, a, top + 4.6, -1.35), at(F, a, y + 3.3, -1.35), .07, '#55585a'); for (const h of [0, 1.5, 3.3]) W.bar(PAINT, at(F, 1.8, y + h, -1.35), at(F, 13.4, y + h, -1.35), .05, '#55585a');
    for (const [a, o] of [[L - 4, -3], [L - 6, -3.4], [L - 3, -6]]) { const p = at(F, a, 0, o); W.bar(PAINT, [p[0], top, p[2]], [p[0], top + 4.6, p[2]], .1, STEEL); for (const k of [0, 1, 2]) { const q = k * 2.09; W.bar(PAINT, [p[0] + Math.sin(q) * .35, top + 2.7, p[2] + Math.cos(q) * .35], [p[0] + Math.sin(q) * .35, top + 4.5, p[2] + Math.cos(q) * .35], .22, '#c9cbc9'); } }
  }

  function eastSide() {
    // Low laterite shops with a rusty sheet roof.
    const s0 = 23, s1 = 43, u0 = 13.2, u1 = 19.5, pts = outward([world(s0, u0), world(s0, u1), world(s1, u1), world(s1, u0)]); solid(pts);
    const front = facing(pts, 33, 0, -1).i, E = edges(pts);
    E.forEach((F, i) => {
      const L = F.len, main = i === front, n = 5, bay = L / n, holes = main ? Array.from({ length: n }, (_, k) => ({ a0: k * bay + .35, a1: (k + 1) * bay - .35, y0: .2, y1: 2.45 })) : [];
      const scale = 1 / 2.2, ys = [...new Set([0, 3.1, ...holes.flatMap(h => [h.y0, h.y1])])].sort((a, b) => a - b);
      for (let k = 1; k < ys.length; k++) { let a = 0; for (const h of [...holes.filter(h => h.y0 <= ys[k - 1] && h.y1 >= ys[k]), { a0: L, a1: L }]) { if (h.a0 > a) rect(LATERITE, F, a, h.a0, ys[k - 1], ys[k], 0, '#ffffff', [a * scale, ys[k - 1] * scale, h.a0 * scale, ys[k] * scale]); a = h.a1; } }
      holes.forEach((h, k) => shopBay(F, h.a0, h.a1, h.y0, h.y1, 0, { seed: k, closed: k === 0 || k === 3, depth: 1.2, hex: '#8d7a64' }));
    });
    const F = E[front], L = F.len, rust = ['#6f5a4b', '#7b6653', '#80746a', '#665044', '#8a8177'], sheets = Math.round(L / .5);
    for (let k = 0; k < sheets; k++) { const a = -.4 + (L + .8) * k / sheets, b = -.4 + (L + .8) * (k + 1) / sheets, m = (a + b) / 2, hex = rust[(k * 11 + (k >> 2)) % 5], uv = [[0, 0], [1, 0], [1, 1], [0, 1]]; W.quad(PAINT, at(F, a, 2.95, 1.7), at(F, m, 3.02, 1.7), at(F, m, 3.97, -6.6), at(F, a, 3.9, -6.6), hex, uv); W.quad(PAINT, at(F, m, 3.02, 1.7), at(F, b, 2.95, 1.7), at(F, b, 3.9, -6.6), at(F, m, 3.97, -6.6), hex, uv); }
    W.quad(PAINT, at(F, -.4, 3.86, -6.6), at(F, L + .4, 3.86, -6.6), at(F, L + .4, 2.91, 1.7), at(F, -.4, 2.91, 1.7), '#4b4039', [[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (let k = 0; k <= 5; k++) W.bar(PAINT, at(F, .1 + (L - .2) * k / 5, 0, 1.5), at(F, .1 + (L - .2) * k / 5, 3, 1.5), .07, '#c98a35');
    hoardingFascia(F, L - 13.2, L - .2);
    // Second banner on the gable towards the circle, where drivers see it first.
    const S = E[facing(pts, 33, -1, 0).i]; signBox('crackers', S, .1, S.len + 1, 2.75, 3.72, .1, .08);
    function hoardingFascia(F, a0, a1) { signBox('crackers', F, a0, a1, 2.75, 4.5, 1.72, .08); }
    // Hoardings. Each faces drivers coming from the circle.
    const coffee = between(45.6, 13.4, 44.2, 23.6); hoarding('coffee', coffee, 0, coffee.len, 4.3, 9.9, { posts: 4 });
    const canara = between(57.6, 12.3, 55.4, 21.8); hoarding('canara', canara, 0, canara.len, 1.7, 6.9, { posts: 4, poleHex: '#54504a' });
    solid(outward([[...at(canara, 0, 0, .2)], [...at(canara, canara.len, 0, .2)], [...at(canara, canara.len, 0, -2)], [...at(canara, 0, 0, -2)]].map(p => [p[0], p[2]])));
    for (let k = 0; k < 4; k++) { const p = at(coffee, coffee.len * (k + .5) / 4, 0, -.3); ctx.colliders.push({ x: p[0], z: p[2], r: .25 }); }
    // A tarred pole stands where the photograph of the hoarding has one.
    const pole = [at(canara, canara.len * .195, 0, .4), at(canara, canara.len * .235, 9, .4)].map((p, i) => i ? p : p), [p0] = pole; W.bar(PAINT, p0, [p0[0], 9, p0[2]], .2, '#3a3029'); W.bar(PAINT, at(canara, canara.len * .195 - .8, 8.5, .4), at(canara, canara.len * .195 + .8, 8.5, .4), .09, '#3a3029'); ctx.colliders.push({ x: p0[0], z: p0[2], r: .2 });
  }

  function hotelDeepa(pts) {
    const HOTEL = '#edeae0', base = 4.8, storey = 3.4, roof = base + storey * 7;
    // Cut the corner nearest the circle to make the chamfer.
    const target = world(174.6, 12.9), i = pts.reduce((b, p, k) => Math.hypot(p[0] - target[0], p[1] - target[1]) < Math.hypot(pts[b][0] - target[0], pts[b][1] - target[1]) ? k : b, 0);
    const n = pts.length, toward = (p, q, d) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) * d / l, p[1] + (q[1] - p[1]) * d / l]; };
    const plan = [...pts.slice(0, i), toward(pts[i], pts[(i + n - 1) % n], 3.4), toward(pts[i], pts[(i + 1) % n], 3.4), ...pts.slice(i + 1)];
    edges(plan).forEach((F, k) => {
      if (unseen(F, 185, 1)) { wall(F, 0, roof + 1.3, [], '#d9d5c9'); return; }
      const L = F.len, corner = Math.abs(L - Math.hypot(plan[i][0] - plan[i + 1][0], plan[i][1] - plan[i + 1][1])) < .01 && k === i;
      if (corner) { // grey cladding panels with dark joints and slit windows
        wall(F, 0, roof, [], '#b7bab7'); for (let y = 1.7; y < roof; y += 1.7) rect(PAINT, F, 0, L, y, y + .04, .01, '#7b7f7e'); for (const a of [L * .33, L * .67]) rect(PAINT, F, a - .02, a + .02, 0, roof, .01, '#7b7f7e');
        for (let f = 1; f < 8; f++) rect(GLASS, F, L * .4, L * .6, base + (f - 1) * storey + 1, base + (f - 1) * storey + 2.6, .02, '#28323a');
      } else {
        const bays = Math.max(1, Math.round(L / 3.5)), g = L / bays;
        windowed(F, 0, base, row(0, L, bays, 2.4, .9, 3.6), '#cfcabb', { frameHex: '#4b4a48', panes: 3, sill: false });
        for (let f = 0; f < 7; f++) {
          const y = base + f * storey, holes = []; for (let b = 0; b < bays; b++) if ((b * 5 + k) % 7 !== 3) holes.push({ a0: (b + .5) * g - ((b + k) % 4 ? 1 : .6), a1: (b + .5) * g + ((b + k) % 4 ? 1 : .6), y0: y + 1, y1: y + 2.35 });
          windowed(F, y, y + storey, holes, HOTEL, { frameHex: '#35383a', depth: .24, transom: .68, panes: 3, bar: .05, tones: ['#1a2124', '#20282b', '#2b3335', '#161b1e'] });
        }
        // Shallow vertical piers between groups of windows, and blind panels.
        for (let b = 0; b <= bays; b += 2) box(PLASTER, F, Math.max(0, b * g - .3), Math.min(L, b * g + .3), base, roof, 0, .22, '#f2efe6', { top: false, bottom: false });
        for (let b = 0; b < bays; b++) if ((b * 5 + k) % 7 === 3) for (let f = 0; f < 7; f++) { reveal(F, { a0: (b + .5) * g - 1, a1: (b + .5) * g + 1, y0: base + f * storey + .9, y1: base + f * storey + 2.6 }, -.08, HOTEL); rect(PLASTER, F, (b + .5) * g - 1, (b + .5) * g + 1, base + f * storey + .9, base + f * storey + 2.6, .08, '#dcd8cb'); }
        box(PLASTER, F, 0, L, base - .2, base + .15, 0, .6, '#d9d4c6');
      }
      box(PLASTER, F, -.5, L + .5, roof, roof + .5, -.2, .75, '#f3f0e8'); box(PLASTER, F, -.2, L + .2, roof + .5, roof + 1.3, -.2, .3, HOTEL, { back: true });
    });
    W.flat(PLASTER, plan, roof + .15, '#a09b8f');
    // Rooftop rooms: stepped lift room near the chamfer and the tall stair tower at the back corner.
    const block = (s0, s1, u0, u1, y0, y1, hex = HOTEL) => { const p = outward([world(s0, u0), world(s0, u1), world(s1, u1), world(s1, u0)]); for (const F of edges(p)) { windowed(F, y0, y1, F.len > 3 ? row(0, F.len, 1, 1.4, y1 - 1.9, y1 - .9) : [], hex, { frameHex: '#35383a' }); box(PLASTER, F, -.4, F.len + .4, y1, y1 + .4, -.2, .4, '#f3f0e8'); } W.flat(PLASTER, p, y1 + .38, '#a09b8f'); };
    block(178, 189, 16, 27, roof + .1, roof + 3.4); block(180, 187, 18, 24, roof + 3.8, roof + 6.6); block(175, 184, 43, 51, roof + .1, roof + 8.4); block(190, 200, 28, 38, roof + .1, roof + 3);
    const S = between(177.4, 14.6, 177.4, 27.4); signLetters('deepa', S, 0, S.len, roof + 2, roof + 4.7, 0); for (let a = .3; a < S.len; a += 1.7) W.bar(PAINT, at(S, a, roof, -.1), at(S, a, roof + 4.3, -.1), .07, '#6a6d6e');
    for (const [s, u, y, h] of [[183, 21, roof + 7, 5], [186, 23, roof + 7, 3], [179, 47, roof + 8.8, 5], [196, 20, roof, 4]]) { const p = world(s, u); mast(p[0], p[1], y, h); }
    for (const [s, u] of [[193, 30], [195, 34], [180, 45]]) { const p = world(s, u); tank(p[0], p[1], s === 180 ? roof + 8.8 : roof + 3.4, .8, 1.5); }
    // Service ducts on the wing that faces the circle.
    const wing = facing(plan, 178, -.45, .9).F; for (const a of [1.2, 2.3, 3.2]) W.bar(PAINT, at(wing, a, 6, .4), at(wing, a, roof + 2.2, .4), .5, '#a7abad');
  }

  function commercialStrip(pts) {
    const storey = 3.5, floors = 4, top = storey * floors, south = facing(pts, 148, -1, 0).i, west = facing(pts, 148, 0, -1).i;
    edges(pts).forEach((F, i) => {
      const L = F.len, bays = Math.max(2, Math.round(L / 3.2)), g = L / bays, shown = i === south || i === west;
      if (unseen(F, 148, 1)) { wall(F, 0, top + 1.1, [], '#cfccc2'); return; }
      for (let f = 0; f < floors; f++) {
        const y = f * storey, spandrel = f ? 1.15 : .3;
        box(PLASTER, F, 0, L, y, y + spandrel, -.3, .28, f ? '#e6e5df' : '#9c978c'); rect(PAINT, F, 0, L, y + storey - .14, y + storey, 0, '#c9cac6');
        // Ribbon glazing with aluminium mullions; a few bays are blanked or curtained.
        for (let b = 0; b < bays; b++) { const h = { a0: b * g, a1: (b + 1) * g, y0: y + spandrel, y1: y + storey - .14 }; if (f || !shown) for (const k of [0, .5]) rect(GLASS, F, h.a0 + g * k, h.a0 + g * (k + .5), h.y0, h.y1, 0, pick(['#23343a', '#1c2a30', '#2d4148', '#1e2f34', '#50605f'])); else shopBay(F, h.a0 + .12, h.a1 - .12, h.y0, h.y1, 0, { seed: b, glazed: b % 3 !== 1, closed: b % 5 === 4 }); box(TRIM, F, h.a0 - .04, h.a0 + .04, h.y0, h.y1, 0, .07, '#c2c6c7', { top: false, bottom: false }); if (f) rect(TRIM, F, h.a0 + g / 2 - .03, h.a0 + g / 2 + .03, h.y0, h.y1, .05, '#a9adae'); }
        if (f) { box(PLASTER, F, 0, L, y + storey - .2, y + storey - .08, 0, .75, '#d8d7d0'); for (let b = 0; b < bays; b++) if (random() < .3) airConditioner(F, (b + .5) * g, y + .3, .28); }
        if (shown && f && f < 3) for (let b = f; b < bays - 1; b += 4 + f) signBox('board' + (b * 3 + f) % 13, F, b * g, (b + 1.8) * g, y + .1, y + 1.1, .29, .1);
      }
      // White tiled piers at the street corner.
      for (const a of [0, L - 1.6]) box(PLASTER, F, a, a + 1.6, 0, top, 0, .34, '#eceae3', { top: false, bottom: false });
      box(PLASTER, F, -.2, L + .2, top, top + 1.1, -.25, .4, '#dedcd4', { back: true });
    });
    W.flat(PLASTER, pts, top + .1, '#9a958a');
    const S = edges(pts)[south], L = S.len, w = edges(pts)[west];
    signBox('board2', S, L - 13, L - 6.6, top + .15, top + 1.8, .45, .12); signBox('board1', S, L - 13, L - 6.6, top - 1.55, top + .1, .45, .12); signBox('board0', S, L - 6.4, L - 1.8, top - .4, top + 1.4, .45, .12); signBox('board4', w, 2, 8.4, 3, 4.4, .36, .12); signBox('board12', w, 9.5, 15.5, 3, 4.4, .36, .12); signBox('board5', w, 3, 9, top - .3, top + 1.2, .45, .12);
    // Cream tank tower on the roof, as in the photograph.
    const p = outward([world(146, 29), world(146, 38), world(153, 38), world(153, 29)]), q = outward([world(147, 30), world(147, 33.6), world(151, 33.6), world(151, 30)]);
    for (const F of edges(p)) { wall(F, top, top + 3.8, [], '#ecdcae'); box(PLASTER, F, -.2, F.len + .2, top + 3.8, top + 4.3, -.2, .2, '#e2d09f', { back: true }); } W.flat(PLASTER, p, top + 3.9, '#a89c82');
    for (const F of edges(q)) { windowed(F, top + 3.8, top + 7, row(0, F.len, 1, 1.1, top + 5, top + 6), '#ecdcae'); box(PLASTER, F, -.3, F.len + .3, top + 7, top + 7.3, -.2, .3, '#e2d09f'); } W.flat(PLASTER, q, top + 7.28, '#a89c82');
  }

  function divyaEnclave(pts) {
    const BEIGE = '#c9b998', TAUPE = '#8d8172', storey = 3.1, floors = 15, top = 3.4 + storey * floors;
    edges(pts).forEach((F, i) => {
      const L = F.len, bays = Math.max(2, Math.round(L / 4.1)), g = L / bays;
      if (unseen(F, 172, 1)) { wall(F, 0, top + 1.2, [], BEIGE); return; }
      wall(F, 0, 3.4, [], '#a89c86');
      for (let f = 0; f < floors; f++) {
        const y = 3.4 + f * storey, holes = [];
        for (let b = 0; b < bays; b++) { const balcony = (b + i) % 3 !== 1; holes.push(balcony ? { a0: b * g + .4, a1: (b + 1) * g - .4, y0: y + .15, y1: y + 2.65, open: true } : { a0: b * g + .8, a1: (b + 1) * g - .8, y0: y + 1, y1: y + 2.4 }); }
        wall(F, y, y + storey, holes, BEIGE);
        for (const h of holes) {
          if (!h.open) { windowAt(F, h, { hex: BEIGE, frameHex: '#dedbd0', panes: 2, shade: .5, sill: false }); continue; }
          // Balcony: deep recess with a glazed door, projecting slab and a solid or railed front.
          reveal(F, h, 1.3, '#a4967c'); rect(PLASTER, F, h.a0, h.a1, h.y0, h.y1, -1.3, '#b0a184'); const door = h.a0 + .4 + random() * .6; rect(GLASS, F, door, door + 1.7, h.y0, h.y0 + 2.1, -1.27, pick(PANES));
          box(PLASTER, F, h.a0 - .15, h.a1 + .15, y, y + .16, 0, .9, '#ddd6c4');
          if ((f + i) % 4) { for (const k of [.45, .75, 1.05]) rect(TRIM, F, h.a0 - .1, h.a1 + .1, y + k, y + k + .06, .87, '#5a5550'); for (let k = 0; k <= 3; k++) { const a = h.a0 - .1 + (h.a1 - h.a0 + .15) * k / 3; rect(TRIM, F, a, a + .05, y + .16, y + 1.05, .87, '#5a5550'); } }
          else box(PLASTER, F, h.a0 - .15, h.a1 + .15, y + .16, y + 1.05, .78, .9, '#e2dccb', { back: true });
          if (random() < .22) airConditioner(F, h.a1 - .7, y + 1.7, -1.3);
        }
      }
      for (let b = 0; b <= bays; b += 3) box(PLASTER, F, Math.max(0, b * g - .4), Math.min(L, b * g + .4), 0, top + 1.2, 0, .5, TAUPE, { bottom: false });
      box(PLASTER, F, -.3, L + .3, top, top + 1.2, -.2, .3, '#d9ceb4', { back: true });
    });
    W.flat(PLASTER, pts, top + .1, '#9a917f');
    for (const [d, y0, y1] of [[7.5, top, top + 4.2], [10, top + 4.2, top + 6.6]]) { const p = inset(pts, d); for (const F of edges(p)) { windowed(F, y0, y1, row(0, F.len, 2, 1.3, y1 - 1.8, y1 - .8), '#d2c4a5'); box(PLASTER, F, -.3, F.len + .3, y1, y1 + .3, -.2, .3, '#e2dccb'); } W.flat(PLASTER, p, y1 + .28, '#9a917f'); }
  }
}
