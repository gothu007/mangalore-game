// KRR Road from Bunts Hostel circle to PVS Circle. Streets and buildings come from Mangalore-OSS mangaluru-3d, baked by tools/bake-krr.
// Along this road s is negative: s = -START at PVS Circle, falling to -START - length at Bunts Hostel. u is metres to the right when driving to PVS Circle,
// so on both roads u < 0 is the left lane for the trip from Bunts Hostel to Ladyhill, and s always grows on the way to Ladyhill.
import { THREE } from './core.mjs';
import { enrich, glowing } from './fx.mjs';
import { chunkFile, json, lazyPicture as photograph, load, net, swaps, unzip } from './fetch.mjs';

const START = 30, SEAM_X = 229.5, REACH = 13.5, SIDE_REACH = 45;
const files = new URL('./krr/', import.meta.url), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function nearest(pts, cum, x, z) {
  let best = null;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (!best || d < best.d) best = { d, x: px, z: pz, k: cum[i - 1] + (cum[i] - cum[i - 1]) * t, u: (z - pz) * dx - (x - px) * dz >= 0 ? d : -d };
  }
  return best;
}
const lengths = pts => pts.reduce((c, p, i) => { c.push(i ? c[i - 1] + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0); return c; }, []);

// Height of whoever asks for the ground or its walls. Where a road runs below a flyover it decides which of the two counts; null: the upper one.
export const eye = { y: null };
// Asks from a height of its own.
export const seenFrom = (y, f) => { const was = eye.y; eye.y = y; try { return f(); } finally { eye.y = was; } };

// Land and walls of one baked set. inside(x, z) limits it to the ground that belongs to it.
export function bakedLand(info, inside) {
  const B = info.bounds, across = Math.ceil(B.w / B.tile), down = Math.ceil(B.h / B.tile), tiles = new Uint8Array(across * down); for (const t of [...info.tiles, ...(info.aloft || [])]) tiles[t.n / B.tile * across + t.e / B.tile] = 1;
  const lies = (x, z) => { const i = Math.floor((x - B.x0) / B.tile), j = Math.floor((B.z1 - z) / B.tile); return i >= 0 && j >= 0 && i < across && j < down && tiles[j * across + i] === 1; };
  let felt = null, blocked = null, lowFelt = null, lowBlocked = null;
  // Metres from the ground up to the highest deck beside a point, 0 where there is none, and its height.
  const deck = (x, z) => { const i = Math.floor(clamp(x - B.x0, 0, B.w - 1.001)), j = Math.floor(clamp(B.z1 - z, 0, B.h - 1.001)); let top = -1e9, clear = 0; for (const k of [j * B.w + i, j * B.w + i + 1, (j + 1) * B.w + i, (j + 1) * B.w + i + 1]) { clear = Math.max(clear, (felt[k] - lowFelt[k]) / 200); top = Math.max(top, felt[k] / 200); } return { top, clear }; };
  const beneath = (x, z) => { if (!lowFelt || eye.y === null) return false; const q = deck(x, z); return q.clear > 1.2 && q.top > eye.y + 1.2; };
  const set = {
    info, get twofold() { return !!lowFelt; },
    // True where this map's own land replaces the MG Road level's land.
    covered(x, z) { return lies(x, z) && inside(x, z); },
    // Height of the ground. 0 on the MG Road side of the seam. level: the same for a place that is known to be covered.
    ground: (x, z) => felt && set.covered(x, z) ? set.level(x, z) : 0,
    level(x, z) {
      if (!felt) return 0; const g = beneath(x, z) ? lowFelt : felt, a = clamp(x - B.x0, 0, B.w - 1.001), b = clamp(B.z1 - z, 0, B.h - 1.001), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, k = j * B.w + i;
      return ((g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + B.w] * (1 - u) + g[k + B.w + 1] * u) * v) / 200;
    },
    // Is there a road above another one here?
    layered: (x, z) => !!lowFelt && set.covered(x, z) && deck(x, z).clear > 2.2,
    // The deepest overlap of a circle with walls, posts and buildings, from a map of half-metre squares, one bit for each.
    solid(x, z, r, hit) {
      if (!blocked || x < B.x0 - 1 || x > B.x0 + B.w || z > B.z1 + 1 || z < B.z1 - B.h) return; const map = lowFelt && [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r * .7, r * .7], [-r * .7, r * .7], [r * .7, -r * .7], [-r * .7, -r * .7]].some(([p, q]) => beneath(x + p, z + q)) ? lowBlocked : blocked, W = (B.w - 1) * 2, H = (B.h - 1) * 2, a = (x - B.x0) * 2, b = (B.z1 - z) * 2, k = r * 2; let deep = 0, nx = 0, nz = 0;
      for (let j = Math.max(0, Math.floor(b - k)); j <= Math.min(H - 1, Math.floor(b + k)); j++) for (let i = Math.max(0, Math.floor(a - k)); i <= Math.min(W - 1, Math.floor(a + k)); i++) {
        const s = j * W + i; if (!(map[s >> 3] >> (s & 7) & 1)) continue; const px = clamp(a, i, i + 1), pz = clamp(b, j, j + 1); let dx = a - px, dz = b - pz, d = Math.hypot(dx, dz); if (d >= k) continue;
        if (d < 1e-4) { dx = a - i - .5; dz = b - j - .5; d = Math.hypot(dx, dz) || 1; if (k > deep) { deep = k; nx = dx / d; nz = -dz / d; } } else if (k - d > deep) { deep = k - d; nx = dx / d; nz = -dz / d; }
      }
      if (deep) hit(nx, nz, deep / 2);
    },
    setGrids(f, b, low = null) { felt = f; blocked = b; lowFelt = low?.felt || null; lowBlocked = low?.blocked || null; },
  };
  return set;
}

// Several of them asked as one; the first in the list that covers a place counts. A coarse net of 80 m says which ones lie at a place, so many sets cost no more than few.
export function joinLand(sets) {
  const N = 80, box = sets.map(q => { const B = q.info.bounds; return [B.x0 - 2, B.z1 - B.h - 2, B.x0 + B.w + 2, B.z1 + 2]; }), x0 = Math.min(...box.map(b => b[0])), z0 = Math.min(...box.map(b => b[1])), W = Math.floor((Math.max(...box.map(b => b[2])) - x0) / N) + 1, H = Math.floor((Math.max(...box.map(b => b[3])) - z0) / N) + 1, none = [], net = Array(W * H).fill(none);
  box.forEach((b, s) => { for (let j = Math.floor((b[1] - z0) / N); j <= Math.floor((b[3] - z0) / N); j++) for (let i = Math.floor((b[0] - x0) / N); i <= Math.floor((b[2] - x0) / N); i++) { const k = j * W + i; if (net[k] === none) net[k] = []; net[k].push(sets[s]); } });
  const at = (x, z) => { const i = Math.floor((x - x0) / N), j = Math.floor((z - z0) / N); return i >= 0 && j >= 0 && i < W && j < H ? net[j * W + i] : none; };
  return {
    covered(x, z) { for (const q of at(x, z)) if (q.covered(x, z)) return true; return false; }, ground(x, z) { for (const q of at(x, z)) if (q.covered(x, z)) return q.level(x, z) || 0; return 0; },
    solid(x, z, r, hit) { for (const q of at(x, z)) q.solid(x, z, r, hit); }, layered(x, z) { for (const q of at(x, z)) if (q.layered(x, z)) return true; return false; },
  };
}

// Everything the other modules ask about this road. The heavy files are read later, by build().
export async function loadRoute(ctx) {
  const info = await json(new URL('index.json', files)), B = info.bounds;
  // One line from Bunts Hostel to the mouth of PVS Circle, smoothed where two pieces meet.
  let line = []; for (const r of info.roads.filter(r => r.main >= 0).sort((a, b) => a.main - b.main)) for (const p of [...r.pts].reverse()) if (!line.length || Math.hypot(p[0] - line.at(-1)[0], p[1] - line.at(-1)[1]) > .4) line.push(p);
  line = line.filter(p => p[0] > 222); line.push([212, 565.2]);
  for (let k = 0; k < 12; k++) line = line.map((p, i) => i && i < line.length - 1 ? [(line[i - 1][0] + p[0] * 2 + line[i + 1][0]) / 4, (line[i - 1][1] + p[1] * 2 + line[i + 1][1]) / 4] : p);
  const cum = lengths(line), length = cum.at(-1), first = -START - length;
  const sides = info.roads.filter(r => r.main < 0 && r.id !== 'pvs-mg').map(r => ({ ...r, cum: lengths(r.pts), half: Math.max(r.left, r.right) + 3 }));
  let rooms = null;
  const krr = {
    ...bakedLand(info, (x, z) => x > SEAM_X && (z > 535 || x > 300) && !(x < 245 && z > 574)), line, length, start: -START, end: first, sides,
    // Is a point on or beside this road rather than on MG Road?
    owns(x, z) { return x > 214 && z > 548 || x > 300; },
    frame(s) {
      const k = clamp(s - first, 0, length); let i = 1; while (i < cum.length - 1 && cum[i] < k) i++;
      const a = line[i - 1], b = line[i], t = (k - cum[i - 1]) / (cum[i] - cum[i - 1]), dir = j => { const p = line[Math.max(0, j - 1)], q = line[Math.min(line.length - 1, j + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
      const p = dir(i - 1), q = dir(i), l = Math.hypot(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t), tx = (p[0] + (q[0] - p[0]) * t) / l, tz = (p[1] + (q[1] - p[1]) * t) / l, over = s - first < 0 ? s - first : s > -START ? s + START : 0;
      return { x: a[0] + (b[0] - a[0]) * t + tx * over, z: a[1] + (b[1] - a[1]) * t + tz * over, tx, tz, nx: -tz, nz: tx, yaw: Math.atan2(tx, tz) };
    },
    locate(x, z) { const q = nearest(line, cum, x, z); return { s: first + q.k, u: q.u, d: q.d, x, z, krr: true }; },
    // Null inside the drivable area, else how far outside and the way back.
    outside(x, z) {
      const near = [[nearest(line, cum, x, z), REACH]]; for (const r of sides) { const q = nearest(r.pts, r.cum, x, z); if (nearest(line, cum, q.x, q.z).d < SIDE_REACH) near.push([q, r.half]); }
      let best = null; for (const [q, half] of near) { const over = q.d - half; if (over <= 0) return null; if (!best || over < best.d) best = { d: over, nx: (q.x - x) / q.d, nz: (q.z - z) / q.d }; }
      return best;
    },
    // How far from the middle of the road vehicles can use at s before something solid: side -1 is left, 1 is right.
    room(s, side) {
      if (!rooms) { const raw = { '-1': [], 1: [] }; for (const k of [-1, 1]) for (let i = 0; i <= length; i++) { const f = krr.frame(first + i); let u = 1.6, stop = false; while (u < 7 && !stop) { u += .25; krr.solid(f.x + f.nx * u * k, f.z + f.nz * u * k, .15, () => { stop = true; }); } raw[k].push(stop ? u - .3 : 6.6); }
        rooms = {}; for (const k of [-1, 1]) rooms[k] = raw[k].map((_, i) => Math.min(...raw[k].slice(Math.max(0, i - 6), i + 7))); } // even out, so a line of stalls is one narrow place
      const at = Math.round(s - first); return rooms[side][at] ?? 6.6;
    },
  };
  return krr;
}

// One road from Bunts Hostel to Ladyhill: KRR Road, a curve through PVS Circle, then MG Road. s grows all the way and u < 0 is the left side.
export function joinRoads(spine, krr) {
  if (!krr) return { start: 0, end: spine.length, frame: s => spine.frame(s), locate: (x, z) => spine.locate(x, z) };
  const A = -START, B = 10, a = krr.frame(A), b = spine.frame(B), k = B - A, pts = [], cum = [], N = 40;
  const turn = t => { const q = t * t, c = q * t, h = [2 * c - 3 * q + 1, c - 2 * q + t, 3 * q - 2 * c, c - q]; return [h[0] * a.x + h[1] * k * a.tx + h[2] * b.x + h[3] * k * b.tx, h[0] * a.z + h[1] * k * a.tz + h[2] * b.z + h[3] * k * b.tz]; };
  for (let i = 0; i <= N; i++) { pts.push(turn(i / N)); cum.push(A + k * i / N); }
  return {
    start: krr.end, end: spine.length,
    frame(s) {
      if (s <= A) return krr.frame(s); if (s >= B) return spine.frame(s);
      const t = (s - A) / k, [x, z] = turn(t), p = turn(Math.max(0, t - .01)), q = turn(Math.min(1, t + .01)), l = Math.hypot(q[0] - p[0], q[1] - p[1]), tx = (q[0] - p[0]) / l, tz = (q[1] - p[1]) / l;
      return { x, z, tx, tz, nx: -tz, nz: tx, yaw: Math.atan2(tx, tz) };
    },
    locate(x, z) {
      if (krr.owns(x, z)) return krr.locate(x, z); const m = spine.locate(x, z); if (m.s >= B) return m;
      const q = nearest(pts, cum, x, z); return { s: q.k, u: q.u, d: q.d, x, z };
    },
  };
}

// The baked sets in the order in which they are asked: { land, files, name, later }. later: true for a set far from the start that touches no town street.
export const bakedSets = ctx => [[ctx.krr, files, 'krr'], [ctx.ksr?.land, ctx.ksr?.files, 'ksr'], ...(ctx.oss || []).map(q => [q.land, q.files, q.name, !!q.later])].filter(q => q[0]).map(([land, from, name, later]) => ({ land, files: from, name, later }));

const NEAR = 110, FINE_REACH = 62, SQUARE = 120, FAR = 420; // NEAR: metres round the start whose shapes must stand before the game begins; FAR: the longest reach of a piece
// Metres beyond its reach at which a piece is asked for, built and taken down again. Between build and drop nothing changes, so a car that turns round makes no work. Small things close by come later and go sooner.
const BIG = { ask: 230, build: 160, drop: 320 }, SMALL = { ask: 170, build: 110, drop: 220 }, AHEAD = 6, SHARP = 170; // SHARP: metres to the middle of a land tile from which its picture is wanted in full, not only 256 dots wide; AHEAD: seconds of the way before the player that count as if the player were there already
// What never moves by itself needs no look at every frame. Its pieces set their own place in the world.
const still = root => { root.matrixAutoUpdate = false; root.updateMatrixWorld = () => {}; return root; };
// Opens every set: which pieces there are and which bytes and pictures each one needs. Only what lies round the player, or where the player is heading, is in memory; the rest is given back. main.mjs calls it once the heights are read.
export function openSets(ctx) {
  const sets = bakedSets(ctx).map(q => openSet(ctx, q)), pieces = sets.flatMap(s => s.pieces), cells = new Map(), key = (i, j) => i * 65536 + j, far = (p, at) => Math.hypot(p.x - at.x, p.z - at.z); swaps.renderer = ctx.renderer;
  for (const p of pieces) { p.span = p.reach < 100 ? SMALL : BIG; const k = key(Math.floor(p.x / SQUARE), Math.floor(p.z / SQUARE)); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); }
  // Runs f for every piece whose square touches the box of r metres round these places.
  const round = (places, r, f) => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const c of places) { x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); z0 = Math.min(z0, c.z); z1 = Math.max(z1, c.z); } for (let i = Math.floor((x0 - r) / SQUARE); i <= (x1 + r) / SQUARE; i++) for (let j = Math.floor((z0 - r) / SQUARE); j <= (z1 + r) / SQUARE; j++) for (const p of cells.get(key(i, j)) || []) f(p); };
  const has = p => p.k === undefined ? !!p.set.land.heights : !!p.set.file.raw[p.k], left = (at, r) => { const out = []; round([at], r, p => { if (!p.done && far(p, at) < Math.min(r, p.reach + 40)) out.push(p); }); return out; };
  const standing = new Set(), watchers = [], speed = { x: 0, z: 0 }; let todo = [], next = 0, going = [], looked = -1e9, mark = 0, worked = 0, target = null, keep = null, last = null, then = 0;
  // Goes through what lies near: asks for bytes, lists what can be built and what has to go. places: groups of places that count together.
  function look(groups) {
    looked = performance.now(); mark++; todo = []; next = 0; const wide = FAR + BIG.drop;
    for (const places of groups) round(places, wide, p => {
      let d = Infinity; for (const c of places) { const q = (p.x - c.x) ** 2 + (p.z - c.z) ** 2; if (q < d) d = q; } const o = Math.sqrt(d) - p.reach; if (p.mark === mark && p.out <= o) return; const again = p.mark === mark; p.mark = mark; p.out = o;
      if (o > p.span.drop) return; if (p.k !== undefined) { const c = p.set.need[p.k]; if (c.mark !== mark) { c.mark = mark; c.out = o; c.ask = false; } c.out = Math.min(c.out, o); if (!p.done && o < p.span.ask) c.ask = true; } if (!p.done && !again) todo.push(p);
    });
    for (const s of sets) s.need.forEach((c, k) => { if (c.mark !== mark) s.file.drop(k); else if (c.ask && !s.file.raw[k]) s.file.ask(k, c.rank, c.wanted); });
    todo = todo.filter(p => p.out < p.span.build); for (const p of todo) p.rank = p.out - (p.k === undefined ? 200 : 0); todo.sort((a, b) => a.rank - b.rank);
    going = []; for (const p of standing) { if (p.mark !== mark || p.out > p.span.drop) going.push(p); else if (p.k === undefined) { const d = p.out + p.reach; if (d < SHARP) p.art[0].userData.full(true); else if (d > SHARP + 60) p.art[0].userData.full(false); } }
  }
  const places = () => { const c = ctx.camera.position, list = target ? [[target]] : [[c, { x: c.x + speed.x * AHEAD, z: c.z + speed.z * AHEAD }]]; if (keep && !target) { if (performance.now() < keep.until) list.push([keep]); else keep = null; } return list; };
  for (const s of sets) s.need = s.file.raw.map(() => { const c = { mark: 0, out: 0, ask: false, rank: () => c.out - 700, wanted: () => c.mark === mark }; return c; }); // shapes come before pictures, unless they are 700 m further away
  const baked = {
    sets, pieces, watchers, // watchers: functions (piece, stands), told of every piece that is built or taken down
    get left() { return pieces.length - standing.size; },
    // Megabytes of map in main memory: unpacked shapes, and the heights and walls of all land.
    held: () => Math.round(sets.reduce((n, s) => { const h = s.land.heights, size = h ? [h.drawn, h.felt, h.blocked, h.low?.felt, h.low?.blocked].reduce((m, a) => m + (a?.byteLength || 0), 0) : 0; return n + s.file.bytes + size; }, 0) / 1e6),
    counts: () => ({ pieces: standing.size, chunks: sets.reduce((n, s) => n + s.file.raw.filter(Boolean).length, 0), raw: Math.round(sets.reduce((n, s) => n + s.file.bytes, 0) / 1e6), pictures: Math.round(swaps.bytes / 1e6) }),
    // Builds waiting pieces for so many milliseconds, the nearest first and land before all else, and takes down what lies far behind.
    work(ms) {
      const end = performance.now() + ms; const now = end - ms, most = Math.min(200, now - worked) * 1.2e5; worked = now; swaps.run(ms > 50 ? Infinity : target ? 1.2e8 : most); // about 2 MB of pictures in a sixtieth of a second
      while (next < todo.length && performance.now() < end) { const p = todo[next]; if (!p.done && !has(p)) { let i = next + 1; while (i < todo.length && (todo[i].done || !has(todo[i]))) i++; if (i === todo.length) break; add(todo[i]); continue; } next++; if (!p.done) add(p); }
      if (!target) while (going.length && performance.now() < end) remove(going.pop());
    },
    // Called in every frame of the game: keeps the downloads and the building going round the camera.
    update() {
      const c = ctx.camera.position, now = performance.now(); if (last) { const t = Math.max(.001, (now - then) / 1000), dx = c.x - last.x, dz = c.z - last.z, jump = Math.hypot(dx, dz) > 60, k = Math.min(1, t * 2); if (jump) { speed.x = speed.z = 0; looked = -1e9; } else { speed.x += (dx / t - speed.x) * k; speed.z += (dz / t - speed.z) * k; const v = Math.hypot(speed.x, speed.z); if (v > 40) { speed.x *= 40 / v; speed.z *= 40 / v; } } }
      last = { x: c.x, z: c.z }; then = now; if (!target) { net.focus.x = c.x; net.focus.z = c.z; } if (now - looked > 200) look(places()); baked.work(target ? 45 : 3); // on the way to a far place the map covers the view
    },
    // The start: asks for what stands round this place, then builds what has come. open(at) tells what is still missing there. The answer comes when all has been asked for once.
    async start(at) { Object.assign(net.focus, at); keep = { ...at, until: performance.now() + 1e9 }; look([[at]]); const near = left(at, NEAR).filter(p => p.k !== undefined); await Promise.all(near.map(p => p.set.file.ask(p.k, p.set.need[p.k].rank, p.set.need[p.k].wanted))); },
    open: at => { const out = left(at, NEAR).filter(p => p.k !== undefined); round([at], FAR, p => { if (!p.done && p.k === undefined && far(p, at) < p.reach) out.push(p); }); return out; },
    first(at) { swaps.run(); for (const p of baked.open(at)) if (has(p)) add(p); if (keep) keep.until = performance.now() + 15000; },
    ready: (x, z) => !left({ x, z }, 200).length && !sets.some(s => !s.land.heights && s.land.covered(x, z)),
    // Settles when the shapes round this place stand and its pictures have come or have been given up. Never waits longer than half a minute without any byte coming in, or 90 seconds in all.
    async ensure(x, z) {
      const at = { x, z }, began = performance.now(), mine = target = at; Object.assign(net.focus, at); look(places());
      const art = new Set(); round([at], 200, p => { if (far(p, at) < Math.min(200, p.reach + 40)) for (const t of p.art) { if (p.k === undefined) t.userData.full(true); art.add(t); } }); for (const t of art) t.userData.use(); // not only when their shapes stand
      const quiet = () => performance.now() - Math.max(began, net.moved) > 30000 || performance.now() - began > 90000; let shapes = 0;
      const plain = () => { let n = 0; round([at], 200, p => { if (p.done && far(p, at) < 200 && !p.art.every(t => t.userData.settled)) n++; }); return n; };
      try { for (;;) {
        const now = performance.now(); if (!left(at, 200).length) { shapes ||= now; if (now - shapes > 5000 || !plain()) break; } if (quiet() || target !== mine) break;
        if (document.hidden) { if (now - looked > 200) look(places()); baked.work(40); } await new Promise(done => setTimeout(done, 40));
      } } finally { for (const t of art) t.userData.free(); if (target === mine) { target = null; keep = { ...at, until: performance.now() + 4000 }; } } // the player arrives there in a moment
      return baked.ready(x, z);
    },
  };
  function add(p) {
    p.done = true; let mesh; try { mesh = p.make(p); } catch (e) { console.error('a piece of the city could not be built', p.set.name, e); return; } standing.add(p);
    enrich(mesh.material); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.matrixWorld.copy(mesh.matrix); p.set.root.add(p.mesh = mesh); if (p.k === undefined) p.art[0].userData.full(p.out + p.reach < SHARP); for (const t of p.art) t.userData.use(); const entry = [mesh, p.x, p.z, p.reach, p.afar]; if (ctx.stream) ctx.stream.add(...entry); else ctx.krrMeshes.push(entry); // stream.mjs shows it within its distance
    for (const f of watchers) f(p, true);
  }
  function remove(p) {
    standing.delete(p); p.done = false; const { mesh } = p; p.mesh = null; for (const f of watchers) f(p, false); if (!mesh) return;
    ctx.stream?.remove(mesh); if (!ctx.stream) ctx.krrMeshes = ctx.krrMeshes.filter(q => q[0] !== mesh); p.set.root.remove(mesh); if (mesh.isInstancedMesh) mesh.dispose(); else mesh.geometry.dispose(); p.gone?.(mesh); for (const t of p.art) t.userData.free();
  }
  // A picture is as urgent as the nearest piece that shows it.
  const users = new Map(); for (const p of pieces) for (const t of p.art) { if (!users.has(t)) users.set(t, []); users.get(t).push(p); }
  for (const [t, list] of users) { let at = -1e9, value = 0; t.userData.rank = () => { const now = performance.now(); if (now - at > 400) { at = now; value = Infinity; for (const p of list) if (p.mark === mark && p.out < value) value = p.out; } return value; }; }
  ctx.krrMeshes = []; return ctx.baked = baked;
}

// Puts the land under everything and builds what is near. The rest follows during the game.
export async function build(ctx) {
  const { baked } = ctx; if (!baked) { ctx.krrMeshes = []; return; } let slow; await Promise.race([Promise.all(ctx.farLand || []), new Promise(done => { slow = setTimeout(done, 20000); })]); clearTimeout(slow); // land that is still on its way is put in when it comes
  baked.standing = true; for (const s of baked.sets) {
    const { land } = s, { info } = land; if (land.heights) land.setGrids(land.heights.felt, land.heights.blocked, land.heights.low); s.root.name = s.name; ctx.scene.add(s.root);
    ctx.colliders = ctx.colliders.filter(c => { const p = c.pts ? c.pts.reduce((a, q) => [a[0] + q[0] / c.pts.length, a[1] + q[1] / c.pts.length], [0, 0]) : [c.x, c.z]; return !land.covered(...p); });
    for (const b of info.buildings) ctx.colliders.push({ pts: b.pts, viewOnly: true }); // keep the chase camera out of buildings; the car is stopped by the finer map
  }
}
// The heights and walls of the sets. Those of far sets come while the street is built, and are asked again for as long as it takes.
export function readLand(ctx) {
  const read = async ({ land, files: from }, rank) => { const { w, h } = land.info.bounds; land.heights = await unzip(await load(new URL('ground.bin?v=' + land.info.v, from), { rank: () => rank }), [w * h, (w - 1) * (h - 1) * 4]); if (ctx.baked?.standing) land.setGrids(land.heights.felt, land.heights.blocked, land.heights.low); };
  const keep = q => read(q, -900).catch(() => new Promise(done => setTimeout(done, 5000)).then(() => keep(q))), sets = bakedSets(ctx); ctx.farLand = sets.filter(q => q.later).map(keep); return Promise.all(sets.filter(q => !q.later).map(q => read(q, -3000)));
}

// Land has a picture of its own for every tile, so each needs a material. They are used again, as a new one takes a while to get ready. edge: see openSet.
const spareLand = new Map(), landKey = (grain, edge = '') => grain.uuid + edge, giveLand = m => { const k = m.userData.land; if (!spareLand.has(k)) spareLand.set(k, []); spareLand.get(k).push(m); };
function landMaterial(grain, edge = '') {
  const key = landKey(grain, edge), old = spareLand.get(key)?.pop(); if (old) return old; const m = new THREE.MeshStandardMaterial({ map: photograph(new URL('no-picture', files), { plain: 'ground' }), roughness: .95 }); m.userData.land = key;
  m.onBeforeCompile = sh => { sh.uniforms.grain = { value: grain }; sh.vertexShader = 'varying vec3 vKrr;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vKrr=position;'); sh.fragmentShader = 'varying vec3 vKrr; uniform sampler2D grain;\n' + sh.fragmentShader.replace('#include <map_fragment>', (edge ? `if(${edge}) discard;\n` : '') + '#include <map_fragment>\n vec3 kg=texture2D(grain,vKrr.xz/1.7).rgb+texture2D(grain,vKrr.zx/.53).rgb-1.; float kd=length(vViewPosition); diffuseColor.rgb*=1.+(kg.x+kg.y)*1.1*smoothstep(26.,3.,kd);'); };
  m.customProgramCacheKey = () => 'krr-land' + edge; return enrich(m);
}

// One baked set as a list of pieces: its place, reach and pictures, its chunk k of the large file (land has none, it is made from the heights) and a function that builds it. land.edge is a shader condition for land that belongs to a neighbour.
function openSet(ctx, { land, files: from, name }) {
  const { info, edge } = land, B = info.bounds, sharp = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy()), wide = c => c.n > 65535 ? 4 : 2;
  const file = chunkFile(new URL(`${name}.bin?v=${info.v}`, from), info.chunks), raw = file.raw, root = new THREE.Group(), pieces = [], set = { name, land, file, root, pieces }; still(root);
  const picture = (file, { at = from, ...o } = {}) => { let t; const own = at === from && info.shared?.[file]; return t = photograph(own ? new URL('./shared/' + own, import.meta.url) : new URL(file, at), { sharp, rank: () => t?.userData.rank?.() ?? 0, ...o }); };
  // Colours are stored as square roots; large faces get the uneven tone that weather leaves.
  const patch = (m, extra = '') => { m.onBeforeCompile = sh => {
    sh.vertexShader = 'varying vec3 vKrr;\n' + sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_COLOR\n vColor.rgb*=vColor.rgb;\n#endif').replace('#include <begin_vertex>', '#include <begin_vertex>\n vKrr=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = `varying vec3 vKrr; float kh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float kn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(kh(i),kh(i+vec2(1,0)),f.x),mix(kh(i+vec2(0,1)),kh(i+vec2(1,1)),f.x),f.y);}\n` + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + (extra || 'diffuseColor.rgb*=.8+.34*kn(vec2(vKrr.x+vKrr.z,vKrr.y*.8)*.55);'));
  }; m.customProgramCacheKey = () => 'krr' + extra; return m; };
  // Night light of the baked pictures: shop signs and shelves shine, stains and moss (0) do not, road signs return a little.
  const STAINS = name === 'krr' ? [0, 1, 2, 3] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 17, 19], shine = pic => { const n = +pic.match(/^sign(\d+)/)?.[1]; return pic.startsWith('boards1') ? .08 : pic.startsWith('boards0') ? .7 : STAINS.includes(n) ? 0 : n === 28 ? 1.1 : name === 'krr' && (n === 9 || n === 18) ? .4 : .7; };
  const materials = new Map();
  const material = name => {
    if (materials.has(name)) return materials.get(name); let m;
    if (name.startsWith('pic-')) { const cut = name.endsWith('-cut'), map = picture(name.slice(4).replace(/-cut$/, '') + '.webp', { repeat: true, plain: cut ? 'clear' : 'stone' }); m = patch(new THREE.MeshStandardMaterial({ map, roughness: .6, color: '#d4d4d4', vertexColors: true, ...(cut ? { alphaTest: .5, side: THREE.DoubleSide } : {}) }), ' '); const k = shine(name.slice(4)); if (k) glowing(m, k); }
    else if (info.metres[name]) { const k = 1 / info.metres[name] / 512, scale = [k, name === 'laterite' ? .5 / 512 : k], /* places on these pictures are stored in 512ths */ map = picture(name + '-c.webp', { repeat: true, at: files, scale }), normalMap = picture(name + '-n.webp', { srgb: false, repeat: true, at: files, scale, plain: 'relief' }); m = patch(new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: true, roughness: .92 })); }
    else m = patch(new THREE.MeshStandardMaterial({ vertexColors: true, ...(name === 'glass' ? { roughness: .12, metalness: .2, envMapIntensity: 1.2 } : name === 'metal' ? { roughness: .55, metalness: .4 } : name === 'net' ? { roughness: .9, transparent: true, opacity: .8, side: THREE.DoubleSide } : { roughness: .68, side: name === 'paint2' ? THREE.DoubleSide : THREE.FrontSide }) }));
    materials.set(name, m); return m;
  };
  const art = m => [m.map, m.normalMap].filter(Boolean), piece = p => pieces.push({ set, done: false, art: [], ...p });

  const attribute = (a, size, normal) => new THREE.BufferAttribute(a, size, normal), ball = ([x, y, z, r]) => new THREE.Sphere(new THREE.Vector3(x, y, z), r);
  for (const c of info.meshes) piece({ k: c.k, x: c.m?.[0] ?? c.x, z: c.m?.[1] ?? c.z, reach: c.fine ? FINE_REACH : 330, art: art(material(c.mat)), afar: c.lo === undefined ? null : { lo: c.lo, all: c.i, r: c.b[3] / 256 }, make() {
    const g = new THREE.BufferGeometry(), bin = raw[c.k], slice = (Type, at, n) => new Type(bin, at, n); // four values each, as the graphics card reads whole words
    g.setAttribute('position', attribute(slice(Int16Array, c.p, c.n * 4), 4)); g.setAttribute('normal', attribute(slice(Int8Array, c.no, c.n * 4), 4, true)); g.setAttribute('color', attribute(slice(Uint8Array, c.c, c.n * 4), 4, true));
    const pic = c.mat.startsWith('pic-'); if (c.uv !== undefined) g.setAttribute('uv', pic ? attribute(slice(Uint16Array, c.uv, c.n * 2), 2, true) : attribute(slice(Int16Array, c.uv, c.n * 2), 2));
    g.setIndex(attribute(slice(c.n > 65535 ? Uint32Array : Uint16Array, c.ix, c.i), 1)); g.boundingSphere = ball(c.b);
    const m = new THREE.Mesh(g, material(c.mat)); m.position.set(c.x, c.y, c.z); m.scale.setScalar(1 / 256); m.castShadow = !c.fine && c.mat !== 'net'; return m;
  } });

  // Leaves: flat cards, each with its own place, turn, size and shade.
  const card = new THREE.PlaneGeometry(1, 1), frond = (() => { const g = new THREE.PlaneGeometry(1.9, 4.2, 2, 6); g.translate(0, 2.1, 0); const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i), t = y / 4.2; P.setXYZ(i, P.getX(i) * (t < .12 ? .35 : 1), y * (1 - .12 * t), t * t * 2.52 - Math.abs(P.getX(i)) * .3); } g.computeVertexNormals(); return g; })();
  const foliage = new Map();
  for (const L of info.leaves) {
    if (!foliage.has(L.kind)) { const map = picture(`leaf-${L.kind}.png`, { plain: 'clear' }); foliage.set(L.kind, { m: new THREE.MeshLambertMaterial({ map, alphaTest: .42, side: THREE.DoubleSide }), depth: new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: .42, side: THREE.DoubleSide }) }); }
    const f = foliage.get(L.kind); piece({ k: L.k, x: L.m?.[0] ?? L.x, z: L.m?.[1] ?? L.z, reach: ['grass', 'dry', 'root'].includes(L.kind) ? 80 : 300, art: art(f.m), afar: L.lo === undefined ? null : { lo: L.lo, all: L.n, r: L.b[3] }, make() {
      const bin = raw[L.k], n = L.n, p = new Int16Array(bin, L.p, n * 4), q = new Int16Array(bin, L.q, n * 4), s = new Uint8Array(bin, L.s, n * 8), I = new THREE.InstancedMesh(L.kind === 'palm' ? frond : card, f.m, 0), M = new Float32Array(n * 16), tint = new Float32Array(n * 3);
      // The same as Matrix4.compose with a unit turn, written out because there are thousands of cards.
      for (let i = 0; i < n; i++) {
        const a = i * 4, b = i * 8, o = i * 16, l = 1 / (Math.hypot(q[a], q[a + 1], q[a + 2], q[a + 3]) || 1), x = q[a] * l, y = q[a + 1] * l, z = q[a + 2] * l, w = q[a + 3] * l, wide = s[b] / 40, tall = s[b + 1] / 40;
        M[o] = (1 - 2 * (y * y + z * z)) * wide; M[o + 1] = 2 * (x * y + w * z) * wide; M[o + 2] = 2 * (x * z - w * y) * wide; M[o + 4] = 2 * (x * y - w * z) * tall; M[o + 5] = (1 - 2 * (x * x + z * z)) * tall; M[o + 6] = 2 * (y * z + w * x) * tall; M[o + 8] = 2 * (x * z + w * y) * wide; M[o + 9] = 2 * (y * z - w * x) * wide; M[o + 10] = (1 - 2 * (x * x + y * y)) * wide;
        M[o + 12] = p[a] / 256; M[o + 13] = p[a + 1] / 256; M[o + 14] = p[a + 2] / 256; M[o + 15] = 1; tint[i * 3] = s[b + 4] / 127; tint[i * 3 + 1] = s[b + 5] / 127; tint[i * 3 + 2] = s[b + 6] / 127;
      }
      I.instanceMatrix = new THREE.InstancedBufferAttribute(M, 16); I.count = n; I.instanceColor = new THREE.InstancedBufferAttribute(tint, 3); I.customDepthMaterial = f.depth; I.castShadow = true; I.position.set(L.x, 0, L.z); I.boundingSphere = ball(L.b); return I;
    } });
  }

  // The land: heights every metre, with a photograph-like picture of the surface and fine grain close up. It needs no bytes of the large file.
  const grain = picture('plaster-n.webp', { srgb: false, repeat: true, at: files, plain: 'relief', scale: [1 / info.metres.plaster / 512, 1 / info.metres.plaster / 512] }), H = (i, j) => land.heights.drawn[clamp(j, 0, B.h - 1) * B.w + clamp(i, 0, B.w - 1)] / 200; if (!grain.userData.kept) { grain.userData.kept = true; grain.userData.use(); } // always in use
  const lies = new Set(info.tiles.map(t => t.e + ',' + t.n));
  for (const t of info.tiles) { const map = picture(t.file, { plain: 'ground', small: t.px > 256 ? 256 : 0 }); piece({ x: B.x0 + t.e + B.tile / 2, z: B.z1 - t.n - B.tile / 2, reach: FAR, art: [map], make() {
    const N = B.tile, step = t.px >= 512 ? 1 : 2, W = N / step + 1, edges = [[-1, 0, 0, W], [1, 0, W - 1, W], [0, -1, 0, 1], [0, 1, W * (W - 1), 1]].filter(([de, dn]) => !lies.has(t.e + de * N + ',' + (t.n + dn * N))), all = W * W + edges.length * W, pos = new Float32Array(all * 3), nor = new Float32Array(all * 3), uv = new Float32Array(all * 2), idx = new Uint16Array(((W - 1) ** 2 + edges.length * (W - 1) * 2) * 6); let q = 0;
    const put = (k, x, y, z, a, b, c, u, v) => { pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z; nor[k * 3] = a; nor[k * 3 + 1] = b; nor[k * 3 + 2] = c; uv[k * 2] = u; uv[k * 2 + 1] = v; };
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const a = t.e + i * step, b = t.n + j * step, k = j * W + i, dx = H(a - 1, b) - H(a + 1, b), dz = H(a, b + 1) - H(a, b - 1), l = Math.hypot(dx, 2, dz); put(k, B.x0 + a, H(a, b), B.z1 - b, dx / l, 2 / l, dz / l, i * step / N, j * step / N); if (i && j) { idx[q++] = k - W - 1; idx[q++] = k - W; idx[q++] = k; idx[q++] = k - W - 1; idx[q++] = k; idx[q++] = k - 1; } }
    // Where the baked land ends, a bank closes its edge down to the ground beside it.
    edges.forEach(([de, dn, first, stride], e) => { const from = W * W + e * W; for (let i = 0; i < W; i++) { const k = first + i * stride; put(from + i, pos[k * 3] + de * 1.5, Math.min(pos[k * 3 + 1] - 3, -.4), pos[k * 3 + 2] - dn * 1.5, de * .7, .7, -dn * .7, uv[k * 2], uv[k * 2 + 1]); if (i) { const a = first + (i - 1) * stride, b = from + i - 1; for (const v of [a, k, b, k, from + i, b, a, b, k, k, b, from + i]) idx[q++] = v; } } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', attribute(pos, 3)); g.setAttribute('normal', attribute(nor, 3)); g.setAttribute('uv', attribute(uv, 2)); g.setIndex(attribute(idx, 1)); g.computeBoundingSphere();
    const m = landMaterial(grain, edge); m.map = map; return new THREE.Mesh(g, m);
  }, gone(mesh) { giveLand(mesh.material); } }); }
  // One tiny stand-in for every kind of surface, so that all shaders are made before the start and none during the drive.
  set.samples = () => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', attribute(new Int16Array(12), 4)); g.setAttribute('normal', attribute(new Int8Array(12), 4, true)); g.setAttribute('color', attribute(new Uint8Array(12), 4, true)); g.setAttribute('uv', attribute(new Uint16Array(6), 2, true)); const group = new THREE.Group();
    for (const m of materials.values()) { enrich(m); const o = new THREE.Mesh(g, m); o.receiveShadow = true; group.add(o); } for (let i = 0; i < 8; i++) { const o = new THREE.Mesh(g, landMaterial(grain, edge)); o.receiveShadow = true; group.add(o); } set.spare = () => { for (const o of group.children) if (o.material.userData.land) giveLand(o.material); };
    for (const f of foliage.values()) { enrich(f.m); const I = new THREE.InstancedMesh(card, f.m, 1); I.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3); I.customDepthMaterial = f.depth; I.receiveShadow = true; group.add(I); } for (const o of group.children) o.castShadow = true; return group;
  };
  return set;
}
