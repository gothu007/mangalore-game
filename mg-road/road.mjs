// MG Road surface: concrete slab carriageways, laterite shoulders, median, junction aprons, side-road stubs, markings and open ground.
// One "surface" material draws concrete, asphalt, laterite and lane paint, so the different grounds blend with no seams or z-fighting.
import { PLATE, plateAt } from './ksr.mjs';
import { THREE, SECTION, rng, canvasTexture, photo } from './core.mjs';
import { wetLights } from './fx.mjs';

const BIN = 160;                 // metres of road merged into one draw call per material
const SLAB_W = 3.5, SLAB_L = 4.5; // concrete slab size; must match the GLSL below
const OFF_ROAD = 100;            // added to uv.x where lane paint and tyre tracks must not appear
const PVS = { s: -10, u: 0, r: 17 }, ISLAND_R = 3.2, STUB_LENGTH = 70;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const binS = s => Math.floor(s / BIN) * BIN + BIN / 2;

/* ---------- plan: where the roads are (shared by build and surfaceAt) ---------- */

// Side roads built like MG Road itself.
const ownRoads = ctx => [ctx.bejai, ctx.yey, ctx.ksr?.tail, ...ctx.more].filter(Boolean);
// Does this side road go on as one of the town streets?
const onTown = (ctx, pts) => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return ctx.town.some(r => pts.every((p, i) => i === 0 || l > 90 && i > 3 || r.near(...p) && r.locate(...p).far < 4)); };
const plans = new WeakMap();
function plan(ctx) {
  if (plans.has(ctx)) return plans.get(ctx);
  const { spine, data } = ctx, L = spine.length;
  const aprons = [{ ...PVS }, { s: L + 12, u: 0, r: 19 }].map(a => { const p = spine.at(a.s, a.u); return { ...a, x: p.x, z: p.z }; });
  const island = { s: L + 12, u: 0, r: ISLAND_R, x: aprons[1].x, z: aprons[1].z };
  const stubs = ctx.junctions.map(j => makeStub(startOutside(spine, extend(data.side, j.pts)), j.width, { junction: j, flare: j.width >= 10 ? 4.5 : 3, reach: ctx.branch && j.name === 'B S Road' ? ctx.branch.length : j.bejai ? 24 : onTown(ctx, j.pts) ? 12 : STUB_LENGTH }));
  for (const road of ownRoads(ctx)) for (const arm of road.arms) { if (arm.built) continue; const d = road.locate(...arm.pts[0]).d; stubs.push(makeStub(arm.pts, arm.width, { flare: arm.width > 9 ? 5 : 2, reach: arm.reach, s: road.base + d })); }
  for (const road of ctx.town) for (const arm of road.arms) if (!ctx.land?.covered(...arm.pts[0])) stubs.push(makeStub(arm.pts, arm.width, { flare: 1.6, reach: arm.reach, s: road.base + arm.d, road }));
  for (const w of data.branch?.lanes || []) if (w.pts.length > 1 && ctx.branch) for (const pts of [w.pts, [...w.pts].reverse()]) { // small lanes off B S Road
    const q = ctx.branch.locate(...pts[0]); if (q.far > 1 || q.d < 20 || q.d > ctx.branch.length - 4) continue;
    const cut = startBeyond(pts, { x: pts[0][0], z: pts[0][1] }, 4.6); if (cut.length > 4) stubs.push(makeStub(cut, 4.6, { flare: 1.2, reach: 40 }));
  }
  // Arms of the two end junctions, from the mapped ways.
  const way = (id, reverse) => { const w = data.side.find(v => v.id === id); return w && (reverse ? [...w.pts].reverse() : w.pts); };
  for (const [apron, pts, width] of [
    [aprons[0], way(902534333, true), 13], [aprons[0], [...(way(1368287419, true) || []), ...(way(902534335, true) || [])], 9], [aprons[0], way(1095334409, true), 4.5],
    [aprons[1], way(27211086), 9], [aprons[1], way(1041902100), 9], [aprons[1], ctx.more.length ? null : way(1209159763), 14],
  ]) if (pts?.length > 1) { const cut = startBeyond(pts, apron, apron.r - 6); if (cut.length > 1) stubs.push(makeStub(cut, width, { flare: width > 6 ? 5 : 2, end: true })); }
  // Median pieces between the crossroads gaps.
  const medians = []; let from = null;
  for (let s = 0; s <= L; s += .25) { const open = ctx.medianOpen(s); if (!open && from === null) from = s; if (open && from !== null) { medians.push([from, s - .25]); from = null; } }
  const out = { aprons, island, stubs: stubs.filter(Boolean), medians };
  plans.set(ctx, out); return out;
}
// Follow the way that continues a short side road, so its stub reaches full length.
function extend(ways, pts) {
  let out = [...pts];
  for (let guard = 0; guard < 4; guard++) {
    let len = 0; for (let i = 1; i < out.length; i++) len += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]);
    if (len > STUB_LENGTH + 12) break;
    const [ex, ez] = out.at(-1), [px, pz] = out.at(-2); let best = null;
    for (const w of ways) for (const q of [w.pts, [...w.pts].reverse()]) {
      if (Math.hypot(q[0][0] - ex, q[0][1] - ez) > 1 || q.length < 2) continue;
      const ax = ex - px, az = ez - pz, bx = q[1][0] - q[0][0], bz = q[1][1] - q[0][1];
      const dot = (ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1);
      if (dot > .5 && (!best || dot > best.dot)) best = { dot, q };
    }
    if (!best) break; out = out.concat(best.q.slice(1));
  }
  return out;
}
function densify(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
  return out;
}
// Side roads begin just inside the carriageway edge, hidden under the main ribbon.
function startOutside(spine, pts) { const d = densify(pts, .5); let i = 0; while (i < d.length - 2 && Math.abs(spine.locate(...d[i]).u) < 6.6) i++; return d.slice(i); }
function startBeyond(pts, c, r) { const d = densify(pts, .5); let i = 0; while (i < d.length && Math.hypot(d[i][0] - c.x, d[i][1] - c.z) < r) i++; return d.slice(i); }
function makeStub(pts, width, extra) {
  let line = densify(pts, .5); if (line.length < 3) return null;
  for (let k = 0; k < 30; k++) line = line.map((p, i) => i && i < line.length - 1 ? [(line[i - 1][0] + p[0] * 2 + line[i + 1][0]) / 4, (line[i - 1][1] + p[1] * 2 + line[i + 1][1]) / 4] : p);
  const rows = []; let d = 0, next = 0;
  for (let i = 0; i < line.length; i++) {
    if (i) d += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    if (d < next && i < line.length - 1) continue; if (d > (extra.reach || STUB_LENGTH)) break;
    const a = line[Math.max(0, i - 2)], b = line[Math.min(line.length - 1, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l;
    rows.push({ x: line[i][0], z: line[i][1], tx, tz, nx: -tz, nz: tx, d, half: width / 2 + extra.flare * (1 - smooth(0, 9, d)) }); next = d + (d < 10 ? 1.25 : 3);
  }
  const X = rows.map(r => r.x), Z = rows.map(r => r.z); return rows.length > 1 ? { rows, width, box: [Math.min(...X) - 20, Math.max(...X) + 20, Math.min(...Z) - 20, Math.max(...Z) + 20], ...extra } : null;
}

export function surfaceAt(ctx, x, z) {
  const { aprons, island, stubs } = plan(ctx), { spine } = ctx, { s, u } = spine.locate(x, z), a = Math.abs(u);
  if (Math.hypot(x - island.x, z - island.z) < island.r) return 'median';
  const along = s > -60 && s < spine.length + 60;
  if (along && a < SECTION.median) return ctx.medianOpen(s) ? 'road' : 'median';
  if (along && a < SECTION.road) return 'road';
  for (const p of aprons) if (Math.hypot(x - p.x, z - p.z) < p.r - 1.5) return 'road';
  for (const own of [ctx.bejai, ctx.yey, ...ctx.more]) if (own?.near(x, z)) { const q = own.locate(x, z); if (q.d > own.from && q.far < SECTION.road || own.circles?.some(c => Math.hypot(x - c.x, z - c.z) < c.r - 1.5)) return 'road'; }
  for (const own of ctx.town) if (own.near(x, z, 12)) { const q = own.locate(x, z), h = own.half(q.d); if (q.d > own.front - 1 && q.d < own.back + 1) { if (q.far < h) return 'road'; if (q.far < h + 1.7) return 'footpath'; } }
  for (const { rows, box } of stubs) if (x > box[0] && x < box[1] && z > box[2] && z < box[3]) for (const r of rows) {
    const dx = x - r.x, dz = z - r.z; if (dx * dx + dz * dz > 400) continue;
    if (Math.abs(dx * r.tx + dz * r.tz) < 1.8 && Math.abs(dx * r.nx + dz * r.nz) < r.half) return 'road';
  }
  if (along && a < SECTION.shoulder) return 'shoulder';
  if (s > 0 && s < spine.length && a < SECTION.footpath && !ctx.isOpen(s, Math.sign(u))) return 'footpath';
  return 'ground';
}

/* ---------- textures ---------- */

// Tileable noise, spread to fill 0..1.
function tileNoise(size, cells, octaves, seed, gain = .55) {
  const out = new Float32Array(size * size), random = rng(seed); let amp = 1;
  for (let o = 0; o < octaves; o++, amp *= gain) {
    const n = Math.min(size, cells << o), grid = Float32Array.from({ length: n * n }, () => random());
    for (let y = 0; y < size; y++) { const gy = y * n / size, y0 = Math.floor(gy), fy = smooth(0, 1, gy - y0), a = y0 * n, b = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x++) { const gx = x * n / size, x0 = Math.floor(gx), x1 = (x0 + 1) % n, fx = smooth(0, 1, gx - x0);
        out[y * size + x] += amp * ((grid[a + x0] * (1 - fx) + grid[a + x1] * fx) * (1 - fy) + (grid[b + x0] * (1 - fx) + grid[b + x1] * fx) * fy); } }
  }
  let mean = 0, sq = 0; for (const v of out) { mean += v; sq += v * v; } mean /= out.length; const sd = Math.sqrt(sq / out.length - mean * mean);
  return out.map(v => clamp(.5 + (v - mean) / (sd * 4.4)));
}
function noiseTexture() {
  const N = 256, r = tileNoise(N, 4, 6, 11), g = tileNoise(N, 7, 6, 23), b = tileNoise(N, 64, 3, 37, .9), data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { data[i * 4] = r[i] * 255; data[i * 4 + 1] = g[i] * 255; data[i * 4 + 2] = b[i] * 255; data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
// Grey noise sheet used as a canvas pattern.
function sheet(size, cells, octaves, seed) {
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), im = x.createImageData(size, size), n = tileNoise(size, cells, octaves, seed);
  for (let i = 0; i < n.length; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = n[i] * 255; im.data[i * 4 + 3] = 255; }
  x.putImageData(im, 0, 0); return c;
}
function wash(c, source, x, y, w, h, scale, alpha, mode = 'overlay') {
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.globalCompositeOperation = mode; c.globalAlpha = alpha; c.translate(x, y); c.scale(scale, scale); c.fillStyle = c.createPattern(source, 'repeat'); c.fillRect(0, 0, w / scale, h / scale); c.restore();
}
function crack(c, random, x, y, angle, length, width, branch = .06) {
  let w = width; c.lineCap = 'round';
  for (let d = 0; d < length;) {
    const step = 4 + random() * 9, nx = x + Math.cos(angle) * step, ny = y + Math.sin(angle) * step;
    c.lineWidth = Math.max(.6, w * (.5 + random())); c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke();
    if (random() < branch && length > 60) crack(c, random, nx, ny, angle + (random() < .5 ? -1 : 1) * (.6 + random() * .6), length * .35, w * .6, 0);
    x = nx; y = ny; d += step; angle += (random() - .5) * .75;
  }
}
// 16 slab faces, 3.5 m across by 4.5 m along, each framed by its own joints. The shader picks and flips them at random.
function slabTexture() {
  const broad = sheet(256, 3, 6, 5), fine = sheet(256, 48, 3, 6), random = rng(71);
  return canvasTexture(2048, 2048, c => {
    for (let i = 0; i < 16; i++) {
      const S = 512, X = (i % 4) * S, Y = (i >> 2) * S; c.save(); c.beginPath(); c.rect(X, Y, S, S); c.clip();
      const t = 133 + random() * 9; c.fillStyle = `rgb(${t},${t - 5},${t - 14})`; c.fillRect(X, Y, S, S);
      wash(c, broad, X, Y, S, S, 1.6 + random() * 1.6, .2); wash(c, fine, X, Y, S, S, .8, .12); wash(c, fine, X, Y, S, S, 2.3, .07);
      // Broom finish across the lane, worn off in places.
      for (let y = 0; y < S; y += 3) { c.fillStyle = `rgba(${random() < .5 ? '40,38,34' : '225,220,210'},${random() * .055})`; c.fillRect(X, Y + y, S, 1.4); }
      // Exposed aggregate and pock marks.
      for (let k = 0; k < 1500; k++) { const v = random(); c.fillStyle = v < .55 ? `rgba(48,45,41,${.1 + random() * .25})` : `rgba(214,208,196,${.08 + random() * .22})`; const r = .5 + random() * 1.3; c.fillRect(X + random() * S, Y + random() * S, r, r); }
      c.strokeStyle = 'rgba(38,35,31,.62)';
      if (i % 4 === 1) crack(c, random, X + S * random(), Y, 1.57, S * (.5 + random() * .5), 1.5);
      if (i % 5 === 2) { const a = 90 + random() * 90; crack(c, random, X, Y + a, -.72, a * 1.5, 1.7, 0); }
      if (i === 7) crack(c, random, X, Y + S * .45, .05, S, 1.8);
      // Grime gathered along the joints, spalled edges, then the dark filled joint itself.
      for (const [x0, y0, x1, y1] of [[0, 0, 1, 0], [S, 0, S - 1, 0], [0, 0, 0, 1], [0, S, 0, S - 1]]) {
        const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0), g = c.createLinearGradient(X + x0, Y + y0, X + x0 + dx * 34, Y + y0 + dy * 34);
        g.addColorStop(0, 'rgba(42,37,31,.34)'); g.addColorStop(.35, 'rgba(48,42,35,.13)'); g.addColorStop(1, 'rgba(50,45,38,0)'); c.fillStyle = g; c.fillRect(X, Y, S, S);
      }
      c.fillStyle = 'rgba(31,28,25,.9)';
      for (let p = 0; p < S; p += 4) { const j = () => 1.1 + random() * 1.1 + (random() < .03 ? random() * 5 : 0); c.fillRect(X + p, Y, 4, j()); c.fillRect(X + p, Y + S - j(), 4, 8); c.fillRect(X, Y + p, j(), 4); c.fillRect(X + S - j(), Y + p, 8, 4); }
      c.restore();
    }
  });
}
function lateriteTexture() {
  const broad = sheet(256, 4, 6, 15), fine = sheet(256, 40, 3, 16), random = rng(91);
  return canvasTexture(1024, 1024, (c, W) => {
    c.fillStyle = '#8b6a53'; c.fillRect(0, 0, W, W); wash(c, broad, 0, 0, W, W, 1, .14); wash(c, fine, 0, 0, W, W, 1, .4);
    const tones = ['#6b4c3a', '#9a7860', '#ab8d75', '#7b6a5e', '#594133', '#958d82', '#b3a08c'];
    for (let k = 0; k < 5200; k++) { const r = .7 + random() ** 5 * 7, x = random() * W, y = random() * W; c.fillStyle = 'rgba(38,22,14,.4)'; c.beginPath(); c.ellipse(x - r * .3, y + r * .4, r, r * .8, 0, 0, 7); c.fill(); c.fillStyle = tones[Math.floor(random() * tones.length)]; c.beginPath(); c.ellipse(x, y, r, r * (.6 + random() * .4), random() * 3, 0, 7); c.fill(); }
    // Dry leaves and twigs.
    for (let k = 0; k < 90; k++) { c.fillStyle = ['#6f5327', '#8a7038', '#4d3a1e', '#777036'][k % 4]; c.beginPath(); c.ellipse(random() * W, random() * W, 5 + random() * 6, 2 + random() * 2, random() * 3, 0, 7); c.fill(); }
  }, { repeat: true });
}
function grassTexture() {
  const broad = sheet(256, 5, 5, 25), random = rng(17);
  return canvasTexture(1024, 1024, (c, W) => {
    c.fillStyle = '#4c5232'; c.fillRect(0, 0, W, W); wash(c, broad, 0, 0, W, W, 1, .2);
    for (let k = 0; k < 24000; k++) { const x = random() * W, y = random() * W, l = 5 + random() * 15, a = random() * 6.3, h = random(); c.strokeStyle = h < .3 ? '#867e52' : h < .6 ? '#3d4527' : h < .87 ? '#5a6238' : '#727848'; c.lineWidth = .8 + random() * 1.4; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
  }, { repeat: true });
}
// Overlay sheet, 4 by 4 cells of 512 px: stains, cracks, patches, paint, manhole, dust, skid marks.
const CELL = { oil: 0, drips: 1, crack: 2, crackLong: 3, tar: 4, concrete: 5, paintA: 6, paintB: 7, manhole: 8, dust: 9, skid: 10, tarStrip: 11, oilB: 12, arrow: 13, drain: 14, crazing: 15 };
function overlayTexture() {
  const S = 512, W = S * 4, canvas = document.createElement('canvas'); canvas.width = canvas.height = W;
  const c = canvas.getContext('2d', { willReadFrequently: true }), random = rng(203), broad = sheet(256, 5, 6, 45), fine = sheet(256, 50, 3, 46);
  const cell = (id, draw) => { c.save(); c.translate((id % 4) * S, (id >> 2) * S); c.beginPath(); c.rect(6, 6, S - 12, S - 12); c.clip(); draw(); c.restore(); };
  const blob = (x, y, r, color, a) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${color},${a})`); g.addColorStop(.55, `rgba(${color},${a * .6})`); g.addColorStop(1, `rgba(${color},0)`); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); };
  const rough = (x, y, w, h, jag) => { c.beginPath(); const n = 26; for (let side = 0; side < 4; side++) for (let k = 0; k < n; k++) { const t = k / n, j = (random() - .5) * jag; const p = [[x + w * t, y + j], [x + w + j, y + h * t], [x + w * (1 - t), y + h + j], [x + j, y + h * (1 - t)]][side]; side || k ? c.lineTo(...p) : c.moveTo(...p); } c.closePath(); };
  for (const [id, n] of [[CELL.oil, 22], [CELL.oilB, 9]]) cell(id, () => { for (let k = 0; k < n; k++) { const a = random() * 6.3, d = random() ** 1.5 * 135; blob(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, 22 + random() * 85, '26,23,20', .13 + random() * .2); } for (let k = 0; k < 70; k++) { const a = random() * 6.3, d = random() * 215; blob(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, 3 + random() * 9, '20,18,16', .5); } });
  cell(CELL.drips, () => { for (let k = 0; k < 150; k++) blob(256 + (random() + random() - 1) * 120, 25 + random() * 460, 6 + random() ** 3 * 46, '30,27,24', .1 + random() * .22); });
  cell(CELL.crack, () => { c.strokeStyle = 'rgba(40,36,31,.6)'; for (let k = 0; k < 3; k++) crack(c, random, 256, 250, k * 2.1 + random(), 230, 2.1, .12); });
  cell(CELL.crackLong, () => { c.strokeStyle = 'rgba(40,36,31,.6)'; crack(c, random, 250, 12, 1.57, 560, 2.2, .05); });
  cell(CELL.crazing, () => { c.strokeStyle = 'rgba(30,27,24,.6)'; for (let k = 0; k < 11; k++) crack(c, random, 90 + random() * 330, 90 + random() * 330, random() * 6.3, 190, 2.1, .1); });
  cell(CELL.concrete, () => { rough(26, 26, 460, 460, 5); c.fillStyle = 'rgba(171,166,155,.86)'; c.fill(); c.lineWidth = 5; c.strokeStyle = 'rgba(40,36,32,.8)'; c.stroke(); c.clip(); wash(c, broad, 0, 0, S, S, 1.8, .45); wash(c, fine, 0, 0, S, S, 1, .4); });
  for (const [id, wear] of [[CELL.paintA, .36], [CELL.paintB, .5]]) cell(id, () => {
    c.fillStyle = 'rgba(222,218,206,.93)'; c.fillRect(6, 6, 500, 500); const n = tileNoise(512, 6, 7, id + 60, .68), im = c.getImageData((id % 4) * S, (id >> 2) * S, S, S);
    for (let i = 0; i < n.length; i++) im.data[i * 4 + 3] *= smooth(wear - .16, wear + .1, n[i]) * .82 + .06; c.putImageData(im, (id % 4) * S, (id >> 2) * S);
  });
  // Resurfaced tar: feathered, uneven outline and fine aggregate. Boxes are x0, y0, x1, y1 in cell pixels.
  for (const [id, [x0, y0, x1, y1], feather, wander] of [[CELL.tar, [52, 52, 460, 460], 26, 90], [CELL.tarStrip, [212, 20, 300, 492], 12, 26]]) cell(id, () => {
    const n = tileNoise(S, 5, 7, id + 80, .62), im = c.getImageData((id % 4) * S, (id >> 2) * S, S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, r = 70, dx = Math.max(x0 + r - x, x - x1 + r, 0), dy = Math.max(y0 + r - y, y - y1 + r, 0), inside = id === CELL.tar ? r - Math.hypot(dx, dy) : Math.min(x - x0, x1 - x, y - y0, y1 - y);
      const v = 88 + (n[i] - .5) * 26 + (random() - .5) * 30 + (random() < .03 ? 34 : 0);
      im.data[i * 4] = v + 2; im.data[i * 4 + 1] = v; im.data[i * 4 + 2] = v - 4; im.data[i * 4 + 3] = 255 * smooth(0, feather, inside - n[i] * wander * .5) * (.68 + .24 * n[i]);
    }
    c.putImageData(im, (id % 4) * S, (id >> 2) * S);
  });
  // Turn arrow, tip towards the bottom of the cell.
  cell(CELL.arrow, () => {
    c.strokeStyle = c.fillStyle = 'rgba(222,218,206,.93)'; c.lineWidth = 62; c.beginPath(); c.moveTo(150, 20); c.lineTo(150, 250); c.quadraticCurveTo(150, 340, 300, 345); c.stroke();
    c.beginPath(); c.moveTo(290, 225); c.lineTo(480, 345); c.lineTo(290, 465); c.fill();
    const n = tileNoise(S, 6, 7, 77, .68), im = c.getImageData((CELL.arrow % 4) * S, (CELL.arrow >> 2) * S, S, S); for (let i = 0; i < n.length; i++) im.data[i * 4 + 3] *= smooth(.28, .56, n[i]) * .85; c.putImageData(im, (CELL.arrow % 4) * S, (CELL.arrow >> 2) * S);
  });
  cell(CELL.manhole, () => {
    rough(66, 66, 380, 380, 8); c.fillStyle = 'rgba(150,145,135,.95)'; c.fill(); c.lineWidth = 4; c.strokeStyle = 'rgba(40,36,32,.8)'; c.stroke();
    c.fillStyle = '#2b2927'; c.beginPath(); c.arc(256, 256, 158, 0, 7); c.fill(); c.fillStyle = '#5d5751'; c.beginPath(); c.arc(256, 256, 146, 0, 7); c.fill();
    c.fillStyle = '#48433f'; for (let y = -140; y < 140; y += 26) for (let x = -140; x < 140; x += 26) if (Math.hypot(x + 8, y + 8) < 128) c.fillRect(256 + x, 256 + y, 15, 15);
    c.fillStyle = '#1b1a19'; c.fillRect(196, 250, 24, 11); c.fillRect(292, 250, 24, 11); wash(c, fine, 100, 100, 312, 312, 1.5, .35, 'soft-light');
  });
  cell(CELL.drain, () => { c.fillStyle = '#6a645c'; c.fillRect(40, 130, 432, 250); c.fillStyle = '#191817'; for (let x = 62; x < 450; x += 34) c.fillRect(x, 150, 19, 210); });
  cell(CELL.dust, () => { for (let k = 0; k < 90; k++) blob(256 + (random() + random() - 1) * 175, 256 + (random() + random() - 1) * 190, 16 + random() * 62, '150,108,78', .07 + random() * .13); for (let k = 0; k < 170; k++) { c.fillStyle = `rgba(${110 + random() * 60},${72 + random() * 45},${52 + random() * 30},.8)`; const r = 1 + random() * 3; c.fillRect(256 + (random() + random() - 1) * 220, 256 + (random() + random() - 1) * 220, r, r); } });
  cell(CELL.skid, () => { for (const x of [130, 370]) for (let k = 0; k < 7; k++) { const g = c.createLinearGradient(0, 10, 0, 500); g.addColorStop(0, 'rgba(28,26,24,0)'); g.addColorStop(.25 + random() * .3, `rgba(28,26,24,${.1 + random() * .16})`); g.addColorStop(1, 'rgba(28,26,24,0)'); c.fillStyle = g; c.fillRect(x + k * 5, 10, 3.5, 490); } });
  // Give see-through pixels their cell's average colour, so mipmaps have no dark halo.
  const image = c.getImageData(0, 0, W, W), d = image.data;
  for (let id = 0; id < 16; id++) {
    const X = (id % 4) * S, Y = (id >> 2) * S; let r = 0, g = 0, b = 0, a = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = ((Y + y) * W + X + x) * 4, k = d[i + 3]; r += d[i] * k; g += d[i + 1] * k; b += d[i + 2] * k; a += k; }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = ((Y + y) * W + X + x) * 4; if (d[i + 3] < 10) { d[i] = r / a; d[i + 1] = g / a; d[i + 2] = b / a; } }
  }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), W, W); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

/* ---------- materials ---------- */

// rise: the height of the surface in metres at the point w, for relief close to the camera. gloss, set by the colour part, makes a spot smoother.
function patchShader(material, uniforms, head, color, key, rise, at = 'vGround.xz') {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRoad;varying vec3 vGround;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad=uv;vGround=(modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vRoad;varying vec3 vGround;float gloss=0.;\n${head}\nfloat riseAt(vec2 w){return ${rise};}`)
      .replace('#include <map_fragment>', color).replace('#include <color_fragment>', '').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(roughness-gloss,.05,1.);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 w=${at}; float r0=riseAt(w),rx=riseAt(w+dFdx(w))-r0,ry=riseAt(w+dFdy(w))-r0,near=1.-smoothstep(9.,30.,length(vViewPosition)); vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition),c1=cross(py,normal),c2=cross(normal,px); float det=dot(px,c1);
        normal=normalize(mix(normal,normalize(abs(det)*normal-sign(det)*(rx*c1+ry*c2)),near)); }`);
  };
  material.customProgramCacheKey = () => key; return material;
}
function surfaceMaterial(T, normalMap) {
  // Vertex colour: r = asphalt instead of concrete, g = laterite cover, b = lane paint allowed. uv = metres (across, along).
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .93, normalMap, normalScale: new THREE.Vector2(.55, .55) });
  return patchShader(m, { slabs: { value: T.slabs }, asphalt: { value: T.asphalt }, laterite: { value: T.laterite }, noiseMap: { value: T.noise } }, `
    uniform sampler2D slabs,asphalt,laterite,noiseMap;
    vec3 soilAt(vec2 w){return mix(texture2D(laterite,w/3.3).rgb,texture2D(laterite,mat2(.8,.6,-.6,.8)*w/5.1).rgb,.5)*vec3(.88,.97,1.04);}
    float h2(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    float stripe(float d,float w,float f){return clamp((w*.5-abs(d))/f+.5,0.,1.)*min(1.,w/f);}`, `
    vec3 nA=texture2D(noiseMap,vGround.xz/41.).rgb,nB=texture2D(noiseMap,vGround.xz/7.3).rgb,nC=texture2D(noiseMap,vGround.zx/1.27).rgb;
    float across=abs(vRoad.x),onRoad=1.-step(50.,across);
    vec2 size=vec2(${SLAB_W.toFixed(1)},${SLAB_L.toFixed(1)}),p=vec2(across-.35,vRoad.y+(vRoad.x<0.?${(SLAB_L * 3).toFixed(1)}:0.)+900.)/size,id=floor(p),f=p-id;
    id.x+=vRoad.x<0.?50.:0.; float ha=h2(id),hb=h2(id+7.7);
    if(fract(ha*7.)<.5)f.x=1.-f.x; if(fract(hb*7.)<.5)f.y=1.-f.y;
    vec2 pick=vec2(floor(fract(ha*13.)*4.),floor(fract(hb*13.)*4.));
    vec3 col=textureGrad(slabs,(pick+f)*.25,dFdx(vRoad)/size*.25,dFdy(vRoad)/size*.25).rgb;
    col*=1.+(ha-.5)*.17; col*=mix(vec3(.82,.81,.79),vec3(1.13,1.12,1.1),nA.r); col*=.92+.16*nB.g; col*=.91+.18*nC.b;
    // Tyre darkening in the wheel paths and oil down the middle of each lane.
    float lane=min(abs(across-2.1),abs(across-5.55)),wheel=exp(-pow((lane-.78)/.3,2.)),drip=exp(-pow(lane/.26,2.));
    vec2 q=vec2(across/2.3,vRoad.y/31.+vRoad.x*.01);float streak=texture2D(noiseMap,q).g;
    col=mix(vec3(dot(col,vec3(.3,.59,.11))),col,.62)*.8;
    col*=1.-onRoad*(.3*wheel+.24*drip)*(.4+.75*streak);
    col*=mix(vec3(1.),vec3(.6,.575,.54),smoothstep(.5,.95,nB.r*.5+streak*.5));
    vec3 tar=mix(texture2D(asphalt,vGround.xz/4.3).rgb,texture2D(asphalt,mat2(.6,.8,-.8,.6)*vGround.xz/2.9).rgb,.5)*mix(1.15,1.75,nA.r)*(.85+.3*nB.r)*vec3(1.03,1.,.95);
    col=mix(col,tar,smoothstep(.36,.64,vColor.r+(nB.r-.5)*.45));
    // Lane dashes and edge lines, scuffed away in patches.
    float fw=max(fwidth(vRoad.x),.004),fy=max(fwidth(vRoad.y),.004),period=mod(vRoad.y,9.),dash=clamp((1.5-abs(period-4.5))/fy+.5,0.,1.);
    float line=stripe(across-3.72,.12,fw)*mix(dash,.333,clamp(fy/6.,0.,1.))*.95+stripe(across-7.02,.13,fw)+stripe(across-.62,.1,fw)*.6;
    float keep=smoothstep(.36,.6,nB.g*.62+nC.r*.38+(nA.b-.5)*.3)*(1.-.35*wheel);
    col=mix(col,vec3(.6,.585,.53),line*keep*.8*step(.5,vColor.b)*onRoad);
    // Laterite: a thin dust film first, then loose soil.
    vec3 soil=soilAt(vGround.xz)*mix(.8,1.15,nA.g)*(.85+.3*nB.b);
    float g=vColor.g; col=mix(col,col*vec3(1.12,.93,.76)+vec3(.035,.018,.008),smoothstep(.05,.75,g+(nB.r-.5)*.5)*.75);
    col=mix(col,soil,smoothstep(.46,.74,g+(nB.g-.5)*.62+(nC.g-.5)*.22));
    // Tyres polish the wheel paths, oil shines, loose soil is dull.
    gloss=(.2*wheel*(.4+.75*streak)+.16*drip)*onRoad+.26*(nB.g-.42)+.12*(nC.b-.5); gloss=mix(gloss,-.05,smoothstep(.4,.7,g));
    diffuseColor.rgb=col;`, 'mg-road-surface', 'texture2D(noiseMap,w/1.27).b*.006+texture2D(noiseMap,w/.47+.3).b*.0025+texture2D(noiseMap,w/2.9).g*.02');
}
// Where KRR Road and K S Rao Road have their own land, the flat ground of this level is left out: one dot per metre.
// It stays for a metre under the edge of that land, so no gap opens between the two.
function landMask(land) {
  const W = 1540, H = 1080, x0 = -110, z0 = 320, d = new Uint8Array(W * H), own = new Uint8Array(W * H); if (land) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (land.covered(x0 + i + .5, z0 + j + .5)) own[j * W + i] = 1;
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; if (own[k] && own[k - 1] && own[k + 1] && own[k - W] && own[k + W]) d[k] = 255; }
  const map = new THREE.DataTexture(d, W, H, THREE.RedFormat); map.needsUpdate = true; return { map, box: new THREE.Vector4(x0, z0, W, H) };
}
// The same for the sets that came after them, such as L C Pai Road: one dot for each of their land tiles of 40 m, and only once that tile is built, so there is always ground to see.
// These sets lie on one grid (tools/bake-krr/sets.mjs).
function tileMask(ctx) {
  const sets = (ctx.oss || []).filter(q => q.name !== 'jyoti'), all = sets.flatMap(q => q.info.tiles.map(t => [q.info.bounds.x0 + t.e, q.info.bounds.z1 - t.n - 40]));
  const gx = all.length ? Math.min(...all.map(p => p[0])) : 0, gz = all.length ? Math.min(...all.map(p => p[1])) : 0, W = all.length ? Math.round((Math.max(...all.map(p => p[0])) - gx) / 40) + 1 : 1, H = all.length ? Math.round((Math.max(...all.map(p => p[1])) - gz) / 40) + 1 : 1;
  const d = new Uint8Array(W * H), map = new THREE.DataTexture(d, W, H, THREE.RedFormat), names = new Set(sets.map(q => q.name)); map.unpackAlignment = 1; map.needsUpdate = true;
  // Taken down again, the tile leaves the ground of this level in its place. A tile can belong to two sets, so they are counted.
  const n = new Uint8Array(W * H), tell = (p, stands) => { if (p.k !== undefined || !names.has(p.set.name)) return; const k = Math.floor((p.z - gz) / 40) * W + Math.floor((p.x - gx) / 40), was = d[k]; n[k] += stands ? 1 : -1; d[k] = n[k] ? 255 : 0; if (d[k] !== was) map.needsUpdate = true; };
  if (all.length && ctx.baked) { for (const p of ctx.baked.pieces) if (p.done) tell(p, true); ctx.baked.watchers.push(tell); }
  return { map, box: new THREE.Vector4(gx, gz, W * 40, H * 40) };
}
function groundMaterial(T, land, ctx) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 6 }), cut = landMask(land), tiles = tileMask(ctx);
  return patchShader(m, { cutMask: { value: cut.map }, cutBox: { value: cut.box }, tileMask: { value: tiles.map }, tileBox: { value: tiles.box }, grass: { value: T.grass }, laterite: { value: T.laterite }, noiseMap: { value: T.noise } }, 'uniform sampler2D cutMask,tileMask;uniform vec4 cutBox,tileBox;uniform sampler2D grass,laterite,noiseMap;vec3 soilAt(vec2 w){return mix(texture2D(laterite,w/3.3).rgb,texture2D(laterite,mat2(.8,.6,-.6,.8)*w/5.1).rgb,.5)*vec3(.88,.97,1.04);}', `
    vec2 cutAt=(vGround.xz-cutBox.xy)/cutBox.zw; if(cutAt.x>0.&&cutAt.y>0.&&cutAt.x<1.&&cutAt.y<1.&&texture2D(cutMask,cutAt).r>.5) discard;
    vec2 ta=(vGround.xz-1.-tileBox.xy)/tileBox.zw,tb=(vGround.xz+1.-tileBox.xy)/tileBox.zw; if(ta.x>0.&&ta.y>0.&&tb.x<1.&&tb.y<1.&&min(min(texture2D(tileMask,ta).r,texture2D(tileMask,tb).r),min(texture2D(tileMask,vec2(ta.x,tb.y)).r,texture2D(tileMask,vec2(tb.x,ta.y)).r))>.5) discard;
    vec3 nA=texture2D(noiseMap,vGround.xz/63.).rgb,nB=texture2D(noiseMap,vGround.zx/9.1).rgb;
    vec3 soil=soilAt(vGround.xz)*mix(.75,1.15,nB.r),green=mix(texture2D(grass,vGround.xz/2.6).rgb,texture2D(grass,mat2(.8,.6,-.6,.8)*vGround.xz/4.3).rgb,.5)*mix(vec3(.7,.72,.66),vec3(1.25,1.05,.95),nA.g);
    diffuseColor.rgb=mix(soil,green,smoothstep(.4,.62,nA.r*.6+nB.g*.4))*(.86+.28*texture2D(noiseMap,vGround.xz/2.3).g); gloss=.2*nB.g;`, 'mg-road-ground', 'texture2D(noiseMap,w/1.7).b*.016+texture2D(noiseMap,w/3.1).g*.06');
}
function kerbMaterial(T) {
  // Vertex colour = paint. uv = (block number, height in metres). Paint chips show grey concrete; road splash stains the foot.
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82 });
  return patchShader(m, { noiseMap: { value: T.noise } }, 'uniform sampler2D noiseMap;', `
    vec2 q=vec2(vGround.x+vGround.z*.7,vGround.y*1.4+vGround.x*.3-vGround.z*.3);
    vec3 nA=texture2D(noiseMap,vGround.xz/11.).rgb,nB=texture2D(noiseMap,q/.83).rgb,nC=texture2D(noiseMap,q/.21).rgb;
    vec3 bare=vec3(.27,.255,.23)*(.7+.6*nC.b); float edge=smoothstep(.12,.215,vRoad.y);
    float chip=smoothstep(.66,.76,nB.r*.5+nC.r*.5+(nA.g-.5)*.3+edge*.04);
    vec3 col=mix(vColor*(.72+.5*nB.b)*(.8+.4*nA.r),bare,chip);
    float dirt=smoothstep(.13,0.,vRoad.y+(nB.g-.5)*.1)*.62+(nB.r-.35)*.28; col=mix(col,vec3(.2,.125,.08),clamp(dirt,0.,.8));
    float joint=abs(fract(vRoad.x+.5)-.5); col*=mix(1.,.38,smoothstep(.028+fwidth(vRoad.x)*.5,.006,joint)*min(1.,.03/max(fwidth(vRoad.x),.001)));
    gloss=.22*(1.-chip)*nB.b; diffuseColor.rgb=col;`, 'mg-road-kerb', 'texture2D(noiseMap,w/.83).b*.004+texture2D(noiseMap,w/.9).r*.012', 'vec2(vGround.x+vGround.z*.7,vGround.y*1.4+vGround.x*.3-vGround.z*.3)');
}

/* ---------- geometry ---------- */

class Builder {
  constructor() { this.position = []; this.normal = []; this.uv = []; this.color = []; }
  // v = { p:[x,y,z], n:[x,y,z], t:[u,v], c:[r,g,b] }; the face is turned to agree with its normals.
  tri(a, b, c) {
    const ux = b.p[0] - a.p[0], uy = b.p[1] - a.p[1], uz = b.p[2] - a.p[2], vx = c.p[0] - a.p[0], vy = c.p[1] - a.p[1], vz = c.p[2] - a.p[2], n = a.n;
    if ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0) [b, c] = [c, b];
    for (const v of [a, b, c]) { this.position.push(...v.p); this.normal.push(...v.n); this.uv.push(...v.t); this.color.push(...v.c); }
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  geometry() { const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(this[k], n)); return g; }
}
const UP = [0, 1, 0];

export function build(ctx) {
  const { spine } = ctx, L = spine.length, layout = plan(ctx), random = rng(4021);
  ctx.updaters.push(wetLights(ctx));
  ctx.road = layout; // aprons, island, stubs and median spans, for modules that want them
  const asphalt = photo('asphalt_02_color.jpg'), normal = photo('asphalt_02_normal.jpg');
  for (const t of [asphalt, normal]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  normal.repeat.set(1 / 2.7, 1 / 2.7);
  const T = { slabs: slabTexture(), asphalt, laterite: lateriteTexture(), noise: noiseTexture(), grass: grassTexture() };
  const surface = surfaceMaterial(T, normal), kerb = kerbMaterial(T), ground = groundMaterial(T, ctx.land, ctx);
  const overlay = new THREE.MeshStandardMaterial({ map: overlayTexture(), vertexColors: true, transparent: true, depthWrite: false, roughness: .85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
  const flat = { cast: false }, bins = new Map();
  const into = (material, s) => { const key = material.uuid + binS(s); if (!bins.has(key)) bins.set(key, { material, s: binS(s), b: new Builder() }); return bins.get(key).b; };


  function buildRibbon() {
    const cross = [-8.65, -8, -7.35, -6.5, -.35, .35, 6.5, 7.35, 8, 8.65], rows = [];
    for (let s = -60; s < L + 60; s += 2.5) rows.push(s); rows.push(L + 60);
    const mouths = layout.stubs.filter(t => t.junction).map(t => ({ side: t.junction.side, s: spine.locate(t.rows[0].x, t.rows[0].z).s, half: t.rows[0].half - .6 }));
    const vertex = (s, u) => {
      const f = spine.frame(s), a = Math.abs(u), side = Math.sign(u), end = (s < 14 && s > -40) || (s > L - 14 && s < L + 40), open = !end && mouths.some(m => m.side === side && Math.abs(m.s - s) < m.half);
      let g = a < 6 ? 0 : a < 7 ? .08 : a < 7.5 ? .42 : a < 8.2 ? .78 : 1, r = 0;
      if (open) { g = a < 6 ? 0 : .22; r = a < 7 ? 0 : a < 7.5 ? .45 : 1; } else if (end) g = a < 6 ? 0 : (s > 1 && s < L - 1) ? .34 + (a > 7.5 ? .3 : 0) : .06;
      return { p: [f.x + f.nx * u, 0, f.z + f.nz * u], n: UP, t: [u, s], c: [r, g, end || ctx.medianOpen(s, .6) ? 0 : 1] };
    };
    for (let i = 1; i < rows.length; i++) { const b = into(surface, (rows[i - 1] + rows[i]) / 2); for (let k = 1; k < cross.length; k++) b.quad(vertex(rows[i - 1], cross[k - 1]), vertex(rows[i - 1], cross[k]), vertex(rows[i], cross[k]), vertex(rows[i], cross[k - 1])); }
  }
  // Slightly below the ribbon, so the overlap at the mouth is hidden and the edge never flickers.
  function buildStub(stub) {
    const { rows } = stub, s = stub.s ?? clamp(spine.locate(rows[0].x, rows[0].z).s, -60, L + 60), b = into(surface, s), last = rows.at(-1).d;
    const cross = [[-1, -1.3, 1], [-1, 0, .5], [-1, 1.2, .1], [0, 0, .04], [1, -1.2, .1], [1, 0, .5], [1, 1.3, 1]];
    const vertex = (r, [side, off, g]) => { const lat = side * r.half + off, fade = stub.end ? 0 : smooth(last - 9, last, r.d); const px = r.x + r.nx * lat, pz = r.z + r.nz * lat, y = stub.road ? stub.road.climbs.length ? stub.road.ground(px, pz) : plateAt(px, pz, true) : 0; return { p: [px, y - .034, pz], n: UP, t: [OFF_ROAD + lat, r.d], c: [1, Math.max(g, fade * .75), 0] }; };
    for (let i = 1; i < rows.length; i++) for (let k = 1; k < cross.length; k++) b.quad(vertex(rows[i - 1], cross[k - 1]), vertex(rows[i - 1], cross[k]), vertex(rows[i], cross[k]), vertex(rows[i], cross[k - 1]));
  }
  function buildApron(a) {
    const N = 56, rings = [[0, 0], [.35, 0], [.7, .03], [.88, .26], [1, .66], [1.08, 1]], b = into(surface, a.s);
    const wobble = Array.from({ length: N }, (_, i) => 1 + .05 * Math.sin(i / N * Math.PI * 6 + a.s) + .03 * Math.sin(i / N * Math.PI * 14));
    const vertex = (i, [k, g]) => { const t = i / N * Math.PI * 2, r = a.r * k * wobble[i % N], s = a.s + Math.cos(t) * r, u = a.u + Math.sin(t) * r, p = spine.at(s, u, -.009);
      // Where an arm leaves, run into its asphalt instead of ending in soil.
      const arm = k > .8 && layout.stubs.some(q => q.end && q.rows.some(w => Math.abs((p.x - w.x) * w.tx + (p.z - w.z) * w.tz) < 2 && Math.abs((p.x - w.x) * w.nx + (p.z - w.z) * w.nz) < w.half - .3));
      return { p: [p.x, p.y, p.z], n: UP, t: [Math.abs(u) > 8.65 ? u : u || .001, s], c: arm ? [k > .95 ? 1 : .5, .12, 0] : [0, g, 0] }; };
    for (let i = 0; i < N; i++) for (let k = 1; k < rings.length; k++) b.quad(vertex(i, rings[k - 1]), vertex(i, rings[k]), vertex(i + 1, rings[k]), vertex(i + 1, rings[k - 1]));
  }

  // Precast kerb blocks along a path of { x, z, ix, iz } points (i = unit vector towards the inside).
  function kerbRun(path, s, blockOffset = 0) {
    const b = into(kerb, s), profile = [[0, -.03], [.006, .14], [.03, .196], [.075, .22], [.17, .22], [.18, .16]], normals = profile.map((_, k) => { let nx = 0, ny = 0; for (const j of [k, k + 1]) if (j > 0 && j < profile.length) { const dx = profile[j][0] - profile[j - 1][0], dy = profile[j][1] - profile[j - 1][1], l = Math.hypot(dx, dy); nx -= dy / l; ny += dx / l; } const l = Math.hypot(nx, ny); return [nx / l, ny / l]; });
    for (let i = 1; i < path.length; i++) {
      const index = i + blockOffset, black = index % 2 === 0, tone = .75 + random() * .45, sink = random() < .06 ? random() * .02 : 0, shift = (random() - .5) * .012, bare = random() < .035;
      const paint = bare ? [.24, .225, .2] : black ? [.022 * tone, .021 * tone, .02 * tone] : [.6 * tone, .36 * tone, .035 * tone];
      const vertex = (q, end, k) => { const d = profile[k][0] + shift, [nx, ny] = normals[k]; return { p: [q.x + q.ix * d, profile[k][1] - sink + (q.y || 0), q.z + q.iz * d], n: [q.ix * nx, ny, q.iz * nx], t: [index + end, profile[k][1]], c: paint }; };
      for (let k = 1; k < profile.length; k++) b.quad(vertex(path[i - 1], 0, k - 1), vertex(path[i], 1, k - 1), vertex(path[i], 1, k), vertex(path[i - 1], 0, k));
    }
  }
  function buildMedian([s0, s1], line = spine, base = 0) {
    const R = SECTION.median, a = s0 + R, e = s1 - R, blocks = Math.round((e - a) / .6), step = (e - a) / blocks;
    const point = (s, u, is, iu) => { const f = line.frame(s); return { x: f.x + f.nx * u, z: f.z + f.nz * u, ix: f.tx * is + f.nx * iu, iz: f.tz * is + f.nz * iu }; };
    for (const side of [-1, 1]) for (let i = 0; i < blocks;) { // split where the draw-call bins change
      const from = i, bin = binS(base + a + i * step), path = [point(a + i * step, side * R, 0, -side)];
      while (i < blocks && binS(base + a + i * step) === bin) { i++; path.push(point(a + i * step, side * R, 0, -side)); }
      kerbRun(path, bin, from);
    }
    // Rounded noses, two short segments per painted block.
    for (const [s, dir] of [[a, -1], [e, 1]]) { const path = []; for (let k = 0; k <= 8; k++) { const t = (k / 8 - .5) * Math.PI, c = Math.cos(t), n = Math.sin(t); path.push(point(s + dir * R * c, R * n, -dir * c, -n)); } kerbRun(path, base + s, 0); }
    // Infill: soil in some stretches, dusty concrete in others.
    const U = [-.185, 0, .185], n = Math.ceil((e - a + .3) / 2.5), infill = (i, k) => { const s = a - .15 + (e - a + .3) * i / n, f = line.frame(s); return { p: [f.x + f.nx * U[k], .178 + (k === 1 ? .014 : 0), f.z + f.nz * U[k]], n: UP, t: [OFF_ROAD + 1.8 + U[k], s], c: [0, .5 + .4 * Math.sin(s * .031 + 1) + .1 * Math.sin(s * .4), 0] }; };
    for (let i = 1; i <= n; i++) { const b = into(surface, base + a + (e - a) * (i - .5) / n); for (let k = 1; k < 3; k++) b.quad(infill(i - 1, k - 1), infill(i - 1, k), infill(i, k), infill(i, k - 1)); }
    for (let s = s0; s < s1; s += 20) { const t = Math.min(s1, s + 20), q = [[s, -R], [s, R], [t, R], [t, -R]].map(([a, u]) => { const f = line.frame(a); return [f.x + f.nx * u, f.z + f.nz * u]; }); ctx.colliders.push({ pts: q, low: true }); }
  }
  // A side road with the same concrete section as MG Road, its median, kerbed footpaths and the paved grounds beside it.
  function buildOwn(road) {
    const { base, length } = road, cross = [-8.65, -8, -7.35, -6.5, -.35, .35, 6.5, 7.35, 8, 8.65], rows = []; for (let d = road.from; d < length; d += 2.5) rows.push(d); rows.push(length);
    const { mouth } = road;
    const vertex = (d, u) => { const f = road.frame(d), a = Math.abs(u), open = mouth(d, Math.sign(u)), g = open ? (a < 6 ? 0 : .16) : a < 6 ? 0 : a < 7 ? .08 : a < 7.5 ? .42 : a < 8.2 ? .7 : .9, gap = !road.medians.some(([p, q]) => d > p - 1 && d < q + 1); return { p: [f.x + f.nx * u, -.008, f.z + f.nz * u], n: UP, t: [u, d], c: [open && a > 7 ? .7 : 0, g, gap ? 0 : 1] }; };
    for (let i = 1; i < rows.length; i++) { const b = into(surface, base + (rows[i - 1] + rows[i]) / 2); for (let k = 1; k < cross.length; k++) b.quad(vertex(rows[i - 1], cross[k - 1]), vertex(rows[i - 1], cross[k]), vertex(rows[i], cross[k]), vertex(rows[i], cross[k - 1])); }
    for (const m of road.medians) buildMedian(m, road, base);
    for (const side of [-1, 1]) for (const [a, e] of road.ranges[side]) {
      const point = (d, u, id, iu) => { const f = road.frame(d); return { x: f.x + f.nx * u, z: f.z + f.nz * u, ix: f.tx * id + f.nx * iu, iz: f.tz * id + f.nz * iu }; }, n = Math.round((e - a) / .6), step = (e - a) / n;
      for (let i = 0; i < n;) { const from = i, bin = binS(base + a + i * step), path = [point(a + i * step, side * 8.62, 0, side)]; while (i < n && binS(base + a + i * step) === bin) { i++; path.push(point(a + i * step, side * 8.62, 0, side)); } kerbRun(path, bin, from); }
      const slab = (d, u, y) => { const f = road.frame(d); return { p: [f.x + f.nx * u, y, f.z + f.nz * u], n: UP, t: [OFF_ROAD + Math.abs(u), d], c: [0, .22 + .16 * Math.sin(d * .09 + side), 0] }; }, m = Math.ceil((e - a) / 3);
      for (let i = 0; i < m; i++) { const p = a + (e - a) * i / m, q = a + (e - a) * (i + 1) / m; into(surface, base + p).quad(slab(p, side * 8.78, .165), slab(q, side * 8.78, .165), slab(q, side * 10.4, .16), slab(p, side * 10.4, .16)); }
      for (const [d, id] of [[a, 1], [e, -1]]) kerbRun([0, .6, 1.2, 1.75].map(o => point(d, side * (8.65 + o), id, 0)), base + d);
    }
    const paved = (pts, s, tar) => { const b = into(surface, s), v = p => ({ p: [p[0], -.014, p[1]], n: UP, t: [OFF_ROAD + 200 + p[0], p[1]], c: [tar, .2, 0] }); for (const t of THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(...p)), [])) b.tri(...t.map(i => v(pts[i]))); };
    for (const [pts, d, tar] of road.grounds) paved(pts, base + d, tar);
    for (const d of road.zebras) { const f = road.frame(d); for (let u = -6.75; u <= 6.8; u += 1.125) paint({ ...f, x: f.x + f.nx * u, z: f.z + f.nz * u }, base + d, .55, 3, .4); }
    for (let k = 0; k < 90; k++) { const d = 18 + random() * (length - 24), u = (random() < .5 ? -1 : 1) * (random() < .5 ? 2.1 : 5.55) + (random() - .5) * .8, f = road.frame(d), kind = [CELL.oil, CELL.drips, CELL.crack, CELL.skid, CELL.oilB, CELL.crazing][k % 6]; mark({ ...f, x: f.x + f.nx * u, z: f.z + f.nz * u }, base + d, 1 + random(), k % 6 === 1 || k % 6 === 3 ? 5 + random() * 5 : 1 + random() * 2, kind, { turn: k % 6 === 1 || k % 6 === 3 ? 0 : random() * 6 }); }
  }
  // Carriageway over a stretch where an imported place has nothing but earth on its own ground.
  function buildTar(road, a, e, half) {
    if (!ctx.town.baked) return; const row = d => [-1, -.6, 0, .6, 1].map(k => { const u = k * half, [x, z] = road.at(d, u); return { p: [x, ctx.town.baked(x, z) + .1, z], n: UP, t: [OFF_ROAD + u, d], c: [1, Math.abs(k) === 1 ? .8 : .1, 0] }; });
    for (let d = a; d < e; d += 1.5) { const b = into(surface, road.base + d), p = row(d), q = row(Math.min(e, d + 1.5)); for (let k = 1; k < 5; k++) b.quad(p[k - 1], p[k], q[k], q[k - 1]); }
    for (let d = a + 4; d < e - 4; d += 9) { const f = road.frame(d); paint({ ...f, y: ctx.town.baked(f.x, f.z) + .08 }, road.base + d, .11, 3, .2); }
  }
  // A town street: tarred carriageway, kerbs, narrow footpaths, a broken middle line, and a bank where it climbs to the baked land.
  function buildTown(road, index) {
    const { base } = road, y0 = -.03 + index * .0022, gone = (x, z) => ctx.land?.covered(x, z), rows = []; for (let d = road.front - 1.5; d < road.back + 1.5; d += 2.5) rows.push(d); rows.push(road.back + 1.5);
    const S = d => base + clamp(d, 0, road.length - 1), at = (d, u) => { const f = road.frame(clamp(d, 0, road.length)); return [f.x + f.nx * u, f.z + f.nz * u]; }, high = (d, u) => road.land(...at(d, u), clamp(d, 0, road.length), u);
    const cross = [[-1, 1.7, .9], [-1, .1, .5], [-1, -1.1, .12], [0, 0, .03], [1, -1.1, .12], [1, .1, .5], [1, 1.7, .9]], vertex = (d, [side, o, g]) => { const u = side * (road.half(d) + o), [x, z] = at(d, u); const over = ctx.town.baked?.(x, z) ?? null; return { p: [x, over === null ? high(d, u) + y0 : over + .06, z], n: UP, t: [OFF_ROAD + u, d], c: [1, g, 0] }; };
    const tarred = d => { const [x, z] = at(d, 0); return gone(x, z) && (!ctx.town.tarred || ctx.town.tarred(x, z)); };
    for (let i = 1; i < rows.length; i++) { const m = (rows[i - 1] + rows[i]) / 2; if (tarred(rows[i - 1]) && tarred(rows[i])) continue; const b = into(surface, S(m)); for (let k = 1; k < cross.length; k++) b.quad(vertex(rows[i - 1], cross[k - 1]), vertex(rows[i - 1], cross[k]), vertex(rows[i], cross[k]), vertex(rows[i], cross[k - 1])); }
    for (const m of road.medians) buildMedian(m, road, base);
    for (const side of [-1, 1]) for (const [a, e] of road.ranges[side]) {
      const point = (d, o, id, iu) => { const f = road.frame(d), u = side * (road.half(d) + o); return { x: f.x + f.nx * u, z: f.z + f.nz * u, y: high(d, u), ix: f.tx * id + f.nx * iu * side, iz: f.tz * id + f.nz * iu * side }; }, n = Math.max(1, Math.round((e - a) / 1.2)), step = (e - a) / n;
      for (let i = 0; i < n;) { const from = i, bin = binS(S(a + i * step)), path = [point(a + i * step, 0, 0, 1)], off = p => gone(p.x, p.z); do { i++; path.push(point(a + i * step, 0, 0, 1)); } while (i < n && binS(S(a + i * step)) === bin && !off(path.at(-1))); if (!off(path[0])) kerbRun(path, bin, from); }
      const slab = (d, o, y) => { const p = point(d, o, 0, 0); return { p: [p.x, p.y + y, p.z], n: UP, t: [OFF_ROAD + o, d], c: [0, .24 + .16 * Math.sin(d * .09 + side), 0] }; }, m = Math.ceil((e - a) / 3);
      for (let i = 0; i < m; i++) { const p = a + (e - a) * i / m, q = a + (e - a) * (i + 1) / m; if (gone(...at(p, 0))) continue; into(surface, S(p)).quad(slab(p, .16, .165), slab(q, .16, .165), slab(q, 1.6, .16), slab(p, 1.6, .16)); into(surface, S(p)).quad(slab(p, 1.6, .16), slab(q, 1.6, .16), slab(q, 1.62, -.3), slab(p, 1.62, -.3)); }
    }
    // The bank: earth beside the raised part, level with it for some way and then down to the plain.
    if (road.climbs.length) { const U = [-54, -46, -38, -30, -18, 18, 30, 38, 46, 54].flatMap((u, i, l) => i === 4 ? [u, -road.half(road.back) - .5] : i === 5 ? [road.half(road.back) + .5, u] : [u]), v = [], n = [];
      const p = (d, u) => { const [x, z] = at(d, u); return [x, high(d, u) - .07 - (Math.abs(u) > 53 ? .3 : 0), z]; }; for (let i = 1; i < rows.length; i++) { const [c, e] = [rows[i - 1], rows[i]]; if (Math.abs(road.lift(c)) < .04 && Math.abs(road.lift(e)) < .04) continue; for (let k = 1; k < U.length; k++) { const Q = [p(c, U[k - 1]), p(e, U[k - 1]), p(e, U[k]), p(c, U[k])]; if (Q.every(q => gone(q[0], q[2]))) continue; for (const w of [0, 1, 2, 0, 2, 3]) { v.push(...Q[w]); } } }
      if (v.length) { const g = new THREE.BufferGeometry(); for (let i = 0; i < v.length; i += 9) { const ay = (v[i + 5] - v[i + 2]) * (v[i + 6] - v[i]) - (v[i + 3] - v[i]) * (v[i + 8] - v[i + 2]); if (ay < 0) for (let k = 0; k < 3; k++) [v[i + 3 + k], v[i + 6 + k]] = [v[i + 6 + k], v[i + 3 + k]]; } g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v.length / 3 * 2), 2)); const m = new THREE.Mesh(g, ground); m.name = 'bank-' + road.name; m.receiveShadow = true; ctx.scene.add(m); } }
    for (let d = road.front + 8; d < road.back - 8; d += 9) { if (road.medians.some(([a, b]) => d > a - 2 && d < b + 2) || gone(...at(d, 0))) continue; const f = road.frame(d); paint({ ...f, y: high(d, 0) }, S(d), .11, 3, .2); }
    for (let d = road.front + 5; d < road.back - 5; d += 11 + random() * 13) { if (gone(...at(d, 0))) continue; const u = (random() - .5) * (road.half(d) * 2 - 2), f = road.frame(d), k = Math.floor(random() * 6); mark({ ...f, x: f.x + f.nx * u, z: f.z + f.nz * u, y: high(d, u) }, S(d), 1 + random(), k === 1 ? 5 : 1 + random() * 2, [CELL.oil, CELL.drips, CELL.crack, CELL.tar, CELL.oilB, CELL.crazing][k], { turn: k === 1 ? 0 : random() * 6 }); }
  }
  function buildIsland() {
    const { x, z, r, s } = layout.island, n = 34, path = [];
    for (let i = 0; i <= n; i++) { const t = i / n * Math.PI * 2; path.push({ x: x + Math.cos(t) * r, z: z + Math.sin(t) * r, ix: -Math.cos(t), iz: -Math.sin(t) }); }
    kerbRun(path, s); ctx.colliders.push({ x, z, r });
    // Low soil mound inside the kerb.
    const b = into(surface, s), ring = [[r - .16, .17, .85], [r * .6, .27, .95], [0, .34, 1]], vertex = (i, [d, y, g]) => { const t = i / 24 * Math.PI * 2; return { p: [x + Math.cos(t) * d, y, z + Math.sin(t) * d], n: UP, t: [OFF_ROAD + Math.cos(t) * d, Math.sin(t) * d], c: [0, g, 0] }; };
    for (let i = 0; i < 24; i++) for (let k = 1; k < 3; k++) b.quad(vertex(i, ring[k - 1]), vertex(i, ring[k]), vertex(i + 1, ring[k]), vertex(i + 1, ring[k - 1]));
  }

  // Overlay quad on a frame { x, z, tx, tz, nx, nz }: width across, length along, optional turn and crop of the cell.
  function mark(f, s, width, length, cell, { turn = 0, tint = 1, crop = [0, 0, 1, 1], y = .005, flip } = {}) {
    const c = Math.cos(turn), n = Math.sin(turn), fx = flip ?? random() < .5, fy = flip === undefined && random() < .5, b = into(overlay, s), col = Array.isArray(tint) ? tint : [tint, tint, tint];
    const v = (a, l) => { const A = a * width * c - l * length * n, B = a * width * n + l * length * c; let tu = fx ? .5 - a : a + .5, tv = fy ? .5 - l : l + .5; tu = crop[0] + tu * (crop[2] - crop[0]); tv = crop[1] + tv * (crop[3] - crop[1]); return { p: [f.x + f.nx * A + f.tx * B, y + (f.y || 0), f.z + f.nz * A + f.tz * B], n: UP, t: [(cell % 4 + .02 + tu * .96) / 4, ((cell >> 2) + .02 + tv * .96) / 4], c: col }; };
    b.quad(v(-.5, -.5), v(.5, -.5), v(.5, .5), v(-.5, .5));
  }
  const onSpine = (s, u) => { const f = spine.frame(s); return { ...f, x: f.x + f.nx * u, z: f.z + f.nz * u }; };
  const onRow = (r, lat) => ({ ...r, x: r.x + r.nx * lat, z: r.z + r.nz * lat });
  const PAINTS = [CELL.paintA, CELL.paintB];
  // A strip of paint taken from a random part of a worn-paint cell, at about natural scale.
  function paint(f, s, width, length, fresh = 0) { const w = Math.min(1, width / 3.2), l = Math.min(1, length / 3.2), x = random() * (1 - w), y = random() * (1 - l); mark(f, s, width, length, PAINTS[random() < .3 + fresh ? 0 : 1], { crop: [x, y, x + w, y + l], tint: .86 + random() * .14, y: .007 }); }
  function zebra(s, length, fresh) { for (let u = -6.75; u <= 6.8; u += 1.125) paint(onSpine(s, u), s, .55, length, fresh); }
  function buildMarkings() {
    zebra(10, 3.4, .65); for (let u = 1.1; u < 7.1; u += 1.5) paint(onSpine(13, u + .3), 13, 1.5, .38, .5);
    zebra(L - 10, 3, .4); for (let u = -7; u < -.8; u += 1.55) paint(onSpine(L - 13, u + .7), L - 13, 1.55, .36, .3);
    // PVS Circle: turn arrows, dotted lane guidance and rubber laid along each turning path (points are s, u).
    for (const [at, u, flip] of [[21, 2.1, false], [21.6, 5.5, true], [47, 2.1, false], [47.5, 5.5, true]]) mark(onSpine(at, u), at, 1.7, 3.6, CELL.arrow, { turn: Math.PI, flip, y: .007 });
    const turns = [[[-19, -15], [-9, -5], [13, -3.7]], [[13, 3.7], [-13, 4], [-25, 19]], [[12, 1], [-17, 1], [-21, -16]], [[-28, 18], [-19, -2], [12, -1.9]], [[-24, 18], [-17, 0], [-17, -15]]];
    turns.forEach(([a, b, c], k) => {
      const at = t => { const w = [(1 - t) ** 2, 2 * t * (1 - t), t * t], f = v => a[v] * w[0] + b[v] * w[1] + c[v] * w[2]; return spine.at(f(0), f(1)); };
      const length = 30, frame = t => { const p = at(t), q = at(t + .01), l = Math.hypot(q.x - p.x, q.z - p.z), tx = (q.x - p.x) / l, tz = (q.z - p.z) / l; return { x: p.x, z: p.z, tx, tz, nx: -tz, nz: tx }; };
      if (k < 3) for (let d = 0; d < length; d += 2) paint(frame(d / length), PVS.s, .14, 1, .35);
      for (let d = 0; d < length; d += 1.3) for (const lat of [-1.9, 1.7]) if (random() < .8) mark(onRow(frame(d / length), lat + (random() - .5) * .3), PVS.s, 2.1, 3.4, CELL.skid);
    });
    for (let k = 0; k < 40; k++) { const t = k / 40 * 6.283, d = PVS.r * (.86 + random() * .1); mark(onSpine(PVS.s + Math.cos(t) * d, Math.sin(t) * d), PVS.s, 2 + random() * 2, 2 + random() * 3, CELL.dust, { turn: random() * 6 }); }
    for (const j of ctx.junctions) {
      if (j.width < 10) continue; const h = j.width / 2, main = j.width >= 15;
      for (const dir of [-1, 1]) {
        zebra(j.s + dir * (h + 1.5), 2.7, main ? .6 : random() * .25);
        // Traffic keeps left: northbound (u < 0) stops south of the junction, southbound north of it.
        for (let k = 0; k < 4; k++) paint(onSpine(j.s + dir * (h + 3.9), dir * (1.5 + k * 1.62)), j.s, 1.62, .34, main ? .5 : .1);
      }
    }
    for (const stub of layout.stubs) {
      if (stub.width < 9 || stub.road) continue; const at = d => stub.rows.find(r => r.d >= d) || stub.rows.at(-1), s = stub.s ?? clamp(spine.locate(stub.rows[0].x, stub.rows[0].z).s, -60, L + 60);
      const z = at(stub.end ? 7 : 6), half = z.half - .7; for (let lat = -half; lat <= half; lat += 1.15) paint(onRow(z, lat), s, .55, 2.5, stub.width >= 13 ? .4 : 0);
      const l = at(stub.end ? 10 : 9); for (let lat = .8; lat < l.half - .5; lat += 1.5) paint(onRow(l, -lat), s, 1.5, .32, .1);
      for (const r of stub.rows) if (r.d > 14 && Math.round(r.d / 3) % 3 === 0) paint(onRow(r, 0), s, .11, 2.4, 0);
    }
  }
  function buildWear() {
    const lane = () => (random() < .5 ? -1 : 1) * (random() < .5 ? 2.1 : 5.55), place = (count, fn) => { for (let k = 0; k < count; k++) fn(-25 + (L + 50) * (k + random()) / count); };
    place(300, s => mark(onSpine(s, lane() + (random() - .5) * .8), s, .7 + random() * 1.7, .8 + random() * 2.4, random() < .6 ? CELL.oil : CELL.oilB, { turn: random() * 6.3 }));
    place(210, s => mark(onSpine(s, lane() + (random() - .5) * .4), s, 1.1 + random() * .8, 4 + random() * 7, CELL.drips));
    place(130, s => mark(onSpine(s, (random() - .5) * 13), s, 1.6 + random() * 1.8, 1.6 + random() * 2, random() < .6 ? CELL.crack : CELL.crazing, { turn: random() * 6.3 }));
    place(120, s => mark(onSpine(s, (random() < .5 ? -1 : 1) * (1 + random() * 5.6)), s, 1.8, 3 + random() * 4, CELL.crackLong, { turn: (random() - .5) * .5 + (random() < .3 ? 1.57 : 0) }));
    place(46, s => mark(onSpine(s, (random() < .5 ? -1 : 1) * (1.4 + random() * 5)), s, .8 + random() * 1, .9 + random() * 1.6, CELL.tar, { tint: .85 + random() * .35, turn: (random() - .5) * .06, y: .004 }));
    place(30, s => { const slab = Math.floor(s / SLAB_L) * SLAB_L + SLAB_L / 2, u = (random() < .5 ? -1 : 1) * (random() < .5 ? 2.1 : 5.6); mark(onSpine(slab, u), slab, 3.6, SLAB_L * (.45 + random() * .55), CELL.concrete, { tint: [.86, .85, .82].map(v => v * (.5 + random() * .1)), y: .003 }); });
    // Utility trenches cut across the road and resurfaced with tar.
    place(11, s => { if (s < 22 || s > L - 22 || ctx.medianOpen(s, 5)) return; for (const side of [-1, 1]) if (random() < .75) mark(onSpine(s, side * 3.9), s, 1.5, 7, CELL.tarStrip, { turn: Math.PI / 2, crop: [.3, 0, .7, 1], y: .004 }); });
    place(28, s => mark(onSpine(s, (random() < .5 ? -1 : 1) * (random() < .6 ? 6.3 : 3)), s, 1.15, 1.15, CELL.manhole, { turn: random() < .5 ? 0 : 1.57, y: .006 }));
    place(44, s => { for (const side of [-1, 1]) if (!ctx.isOpen(s, side, 1)) mark(onSpine(s, side * 8.32), s, .5, .95, CELL.drain, { y: .006 }); });
    place(34, s => mark(onSpine(s, lane()), s, 2.1, 6 + random() * 9, CELL.skid));
    place(240, s => mark(onSpine(s, (random() < .5 ? -1 : 1) * (6.2 + random() * 1.1)), s, 1.2 + random() * 1.8, 2 + random() * 5, CELL.dust));
    // Extra wear on the end junctions and side-road mouths.
    for (const a of layout.aprons) for (let k = 0; k < 26; k++) { const t = random() * 6.3, d = 4 + random() * (a.r - 6); mark(onSpine(a.s + Math.cos(t) * d, Math.sin(t) * d), a.s, .9 + random() * 1.3, .9 + random() * 1.7, [CELL.oil, CELL.crack, CELL.tar, CELL.dust, CELL.oilB, CELL.drips][k % 6], { turn: random() * 6.3 }); }
    for (const stub of layout.stubs) if (!stub.road) for (let k = 0; k < 5; k++) { const r = stub.rows[Math.floor(random() * stub.rows.length)], s = stub.s ?? clamp(spine.locate(stub.rows[0].x, stub.rows[0].z).s, -60, L + 60); mark(onRow(r, (random() - .5) * stub.width * .7), s, 1 + random() * 1.6, 1 + random() * 2, [CELL.oil, CELL.tar, CELL.dust][k % 3], { turn: random() * 6.3 }); }
  }
  // Always present, so it bypasses the culled chunks. Reaches past the fog limit from any point on the road.
  function buildGround() {
    const box = new THREE.Box2(); for (const [x, z] of spine.points) box.expandByPoint(new THREE.Vector2(x, z)); if (ctx.yey) box.expandByPoint(new THREE.Vector2(...ctx.yey.at(ctx.yey.length, 0))); for (const r of ctx.more) for (let d = 0; d <= r.length; d += 100) box.expandByPoint(new THREE.Vector2(...r.at(d, 0))); if (ctx.oss.some(q => q.name === 'pumpwell')) box.expandByPoint(new THREE.Vector2(2850, 1700));
    const c = box.getCenter(new THREE.Vector2()), size = box.getSize(new THREE.Vector2()), g = new THREE.PlaneGeometry(size.x + 1700, size.y + 1700, 8, 8); g.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(g, ground); mesh.name = 'ground'; mesh.position.set(c.x, -.05, c.y); mesh.receiveShadow = true; ctx.scene.add(mesh);
  }

  // Hampankatta lies higher than the plain of this level: a plate at that height with slopes down at its edges.
  function buildPlate(tail) {
    const more = ctx.more.length > 0, { x: X, z: Z } = PLATE(more), v = [], n = []; const p = (i, j) => { const h = plateAt(X[i], Z[j], more); return [X[i], more ? h > 0 ? h - 7.19 : -7.4 : i && j && i < X.length - 1 && j < Z.length - 1 ? -.04 : -7.4, Z[j]]; };
    for (let i = 1; i < X.length; i++) for (let j = 1; j < Z.length; j++) for (const q of [p(i - 1, j - 1), p(i, j), p(i, j - 1), p(i - 1, j - 1), p(i - 1, j), p(i, j)]) { v.push(...q); n.push(0, 1, 0); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v.length / 3 * 2), 2));
    const mesh = new THREE.Mesh(g, ground); mesh.name = 'plate'; mesh.receiveShadow = true; mesh.position.y = 7.15; ctx.scene.add(mesh);
  }
  if (ctx.ksr) buildPlate(ctx.ksr.tail);

  buildRibbon(); layout.stubs.forEach(buildStub); layout.aprons.forEach(buildApron); layout.medians.forEach(m => buildMedian(m)); buildIsland(); ownRoads(ctx).forEach(buildOwn); ctx.town.forEach(buildTown); ctx.oss.forEach(q => q.roads.forEach(r => r.tar && buildTar(r, ...r.tar))); buildMarkings(); buildWear(); buildGround();
  for (const { material, s, b } of bins.values()) ctx.add(b.geometry(), material, s, flat);
}
