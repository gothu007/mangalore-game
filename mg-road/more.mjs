// Four roads built the same way as the one to Yeyyadi, from data.more:
//   mangala  Hampankatta, Clock Tower, State Bank, Mangaladevi Temple, Morgan's Gate, Kankanady
//   falnir   Milagres Church to Kankanady along Falnir Road
//   kadri    Kadri Kambala Road to Kadri Manjunath Temple
//   north    Kuloor Ferry Road from Ladyhill circle to Kottara Chowki, where NH 66 begins (oss.mjs); its part north of Urwa comes from ferry.mjs
// d is metres from the start of the road; u is metres to the right when driving away from it. Lines, side roads, circles and mapped outlines follow OpenStreetMap.
// The land is laid flat (at the height of Hampankatta for the first two). Building heights and most fronts are estimates; every road has the full section of MG Road.
import { THREE, SECTION, signMaterial, rng } from './core.mjs';
import { roadLine } from './branch.mjs';
import { Face, drawn, flat, lines, outward, roof, weather } from './bejai.mjs';
import { dress, even, inside, nearestOnLine } from './yey.mjs';
import { LEVEL, TAIL } from './ksr.mjs';
import { glowing } from './fx.mjs';
import { FERRY } from './ferry.mjs';

const EDGE = 10.4, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const WIDTH = kind => /primary|secondary/.test(kind) ? 12 : /tertiary/.test(kind) ? 9 : 5.6;

function createRoad(name, src, cfg) {
  const start = cfg.start || [src.line[0]], first = start.at(-1); let from = 0; if (cfg.start) while (from < src.line.length - 1 && Math.hypot(src.line[from][0] - start[0][0], src.line[from][1] - start[0][1]) < Math.hypot(first[0] - start[0][0], first[1] - start[0][1]) + 5) from++; else from = 1;
  const points = [start[0], ...even([...start.slice(cfg.start ? 1 : 0), ...src.line.slice(from)])]; let total = 0; for (let i = 1; i < points.length; i++) total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  const line = roadLine(points, total - 6), end = line.length, P = line.pts, level = cfg.level || 0, base = cfg.base;
  const locate = (x, z) => { let best = 1e18, at = 0; for (let i = 0; i < P.length; i += 12) { const q = (P[i][0] - x) ** 2 + (P[i][1] - z) ** 2; if (q < best) { best = q; at = i; } } const lo = Math.max(0, at - 14), hi = Math.min(P.length - 1, at + 14); best = 1e18; for (let i = lo; i <= hi; i++) { const q = (P[i][0] - x) ** 2 + (P[i][1] - z) ** 2; if (q < best) { best = q; at = i; } } const f = line.frame(line.cum[at]); return { d: line.cum[at], u: (x - f.x) * f.nx + (z - f.z) * f.nz, far: Math.sqrt(best), x: P[at][0], z: P[at][1] }; };
  const box = P.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [1e9, 1e9, -1e9, -1e9]).map((v, i) => v + (i < 2 ? -150 : 150));
  // Circles have an island; corners and the Kankanady junction are open.
  const spot = (id, [x, z], r, island) => { const q = locate(x, z); return { x: q.x, z: q.z, d: q.d, r, island, name: id }; };
  const circles = [...Object.entries(src.circles).map(([id, p]) => spot(id, p, 19, 4.6)), ...Object.entries({ ...src.corners, ...cfg.open }).map(([id, p]) => spot(id, p, 15, 0))].sort((a, b) => a.d - b.d), marks = Object.fromEntries(circles.map(c => [c.name, c.d]));
  // Side roads: every mapped lane that ends on this road and leads away from it.
  const arms = []; for (const w of src.lanes) for (const pts of [w.pts, [...w.pts].reverse()]) {
    const q = locate(...pts[0]), hub = circles.find(c => Math.hypot(pts[0][0] - c.x, pts[0][1] - c.z) < c.r + 7); if (!hub && q.far > 9.5 || q.d < cfg.front || q.d > end - (cfg.back ?? 30)) continue;
    const out = pts.filter(p => locate(...p).far > (hub ? 17 : 9.5)); if (!out.length || Math.max(...out.map(p => locate(...p).far)) < 34) continue; const width = WIDTH(w.kind), rest = { id: w.id, name: w.name, width, half: width / 2 + .4, reach: 105, open: 36 };
    if (hub) { const a = Math.atan2(out[0][1] - hub.z, out[0][0] - hub.x), along = line.frame(hub.d), t = Math.abs(Math.cos(a) * along.tx + Math.sin(a) * along.tz); if (t > .86 || arms.some(o => o.hub === hub.name && Math.cos(o.a - a) > .8)) continue; arms.push({ ...rest, hub: hub.name, a, pts: [[hub.x + Math.cos(a) * 11, hub.z + Math.sin(a) * 11], ...out], d: hub.d, side: 0 }); continue; }
    const side = Math.sign(locate(...out[0]).u); if (arms.some(o => o.side === side && Math.abs(o.d - q.d) < 14) || circles.some(c => Math.abs(c.d - q.d) < c.r + 10)) continue;
    arms.push({ ...rest, pts: [line.at(q.d, side * 6.4), ...out], gap: width > 8, d: q.d, side });
  }
  // Openings in the footpaths and in the median.
  const last = end - (cfg.back ?? 9), gaps = { '-1': [[-1, cfg.front], [last, end + 9]], 1: [[-1, cfg.front], [last, end + 9]] }, holes = [[-9, cfg.front + 6], [end - 26, end + 9], ...(cfg.plain || [])];
  for (const a of arms) if (a.side) { gaps[a.side].push([a.d - a.width / 2 - 2.2, a.d + a.width / 2 + 2.2]); if (a.gap) holes.push([a.d - 8, a.d + 8]); }
  // Falnir Road joins at a sharp angle at Kankanady, so the median there starts later.
  for (const c of circles) { for (const side of [-1, 1]) gaps[side].push([c.d - c.r - 4, c.d + c.r + 4]); holes.push([c.d - c.r + (c.island ? 2 : -7), c.d + c.r + (c.island ? -2 : c.name === 'kankanady' ? 32 : 7)]); }
  const site = cfg.site?.({ line, locate, src, end, marks }) || {}; for (const [side, a, b] of site.gaps || []) gaps[side].push([a, b]);
  const rest = (list, a) => { const out = []; for (const [g, h] of [...list].sort((p, q) => p[0] - q[0])) { if (g - a > 5) out.push([a, g]); a = Math.max(a, h); } if (end - a > 5) out.push([a, end]); return out; };
  const ranges = { '-1': rest(gaps[-1], 0), 1: rest(gaps[1], 0) }, medians = rest(holes, 0), special = new Set(site.ids || []), yards = site.yards || [];
  const places = cfg.places({ marks, D: (x, z) => locate(x, z).d, end }).sort((a, b) => a[0] - b[0]);
  const paved = (c, n = 28) => Array.from({ length: n }, (_, i) => [c.x + Math.cos(i / n * 6.2832) * c.r, c.z + Math.sin(i / n * 6.2832) * c.r]);
  const shelters = (cfg.shelters?.({ marks, D: (x, z) => locate(x, z).d, end }) || []).map(([d, side, en, kn]) => { for (let k = 0; k < 30 && !ranges[side].some(([a, b]) => d - 6 > a && d + 6 < b); k++) d += 5; return { d, side, en, kn, pts: [[-4, 10.6], [4, 10.6], [4, 13.6], [-4, 13.6]].map(([a, u]) => line.at(d + a, side * u)) }; });
  const road = {
    ...line, locate, name, base, level, limit: end - (cfg.stop ?? 36), first: Math.max(8, cfg.front), lane: 2.3, from: 0, medians, ranges, arms, circles, marks, shelters, places, yards, plants: [], site, src, onward: !!cfg.onward, front: cfg.front, loops: cfg.loops, count: cfg.count, title: cfg.title,
    lanes: src.lanes, greens: src.greens, buildings: src.buildings.filter(b => !special.has(b.id) && b.pts.every((p, i) => { const q = b.pts[(i + 1) % b.pts.length]; return [0, .25, .5, .75].every(t => locate(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t).far > 10.8); })),
    lots: [...yards, ...src.buildings.filter(b => special.has(b.id)).map(b => b.pts), ...(site.lots || [])],
    paths: (d, side) => ranges[side].some(([a, b]) => d > a && d < b), mouth: (d, side) => gaps[side].some(([a, b]) => d > a - 1 && d < b + 1),
    grounds: [...circles.map(c => [paved(c), c.d, 1]), ...yards.map(y => [y, clamp(locate(...y[0]).d, 0, end), .15])],
    zebras: circles.flatMap(c => [c.d - c.r - 7, c.d + c.r + 7]).filter(d => d > cfg.front + 4 && d < end - 14), signs: cfg.signs?.({ marks, D: (x, z) => locate(x, z).d, end }) || [],
    near(x, z) { return x > box[0] && x < box[2] && z > box[1] && z < box[3]; },
    outside(x, z) {
      if (!road.near(x, z)) return null; const q = locate(x, z), side = q.far - 10.2, over = q.d - road.limit; if (Math.max(side, over) <= 0) return { d: 0 };
      const f = line.frame(q.d); let best = side > over ? { d: side, nx: (q.x - x) / q.far, nz: (q.z - z) / q.far } : { d: over, nx: -f.tx, nz: -f.tz }; if (side > 140) return best;
      for (const c of circles) { const l = Math.hypot(x - c.x, z - c.z), d = l - c.r + .8; if (d <= 0) return { d: 0 }; if (d < best.d) best = { d, nx: (c.x - x) / l, nz: (c.z - z) / l }; }
      for (const pts of yards) { if (inside(pts, x, z)) return { d: 0 }; const p = nearestOnLine(pts, x, z, true); if (p.d < best.d) best = { d: p.d, nx: (p.x - x) / p.d, nz: (p.z - z) / p.d }; }
      for (const a of arms) { if (Math.hypot(x - a.pts[0][0], z - a.pts[0][1]) > a.open) continue; const p = nearestOnLine(a.pts, x, z), l = p.d - a.half; if (l <= 0) return { d: 0 }; if (l < best.d) best = { d: l, nx: (p.x - x) / p.d, nz: (p.z - z) / p.d }; }
      return best;
    },
    holds(x, z) { return road.near(x, z) && locate(x, z).d > .6 && road.outside(x, z).d <= 0; },
    ground(x, z) { const { d, u, far } = locate(x, z), a = Math.abs(u); if (far > 12) return level; return level + (a < SECTION.median ? medians.some(([p, q]) => d > p && d < q) ? .22 : 0 : a > SECTION.kerb && a < EDGE && road.paths(d, Math.sign(u)) ? .16 : 0); },
    place(x, z) { if (!road.holds(x, z)) return null; const { d } = locate(x, z); return (places.findLast(p => d >= p[0]) || places[0]).slice(1); },
    free([x, z]) { return !src.greens.some(g => inside(g, x, z)) && !(site.clear?.length && inside(site.clear, x, z)); },
    way(u, d0, d1) {
      const out = []; for (let d = d0; d <= d1; d++) out.push(line.at(d, -u)); for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI; out.push(line.at(d1 + Math.sin(t) * u, -Math.cos(t) * u)); }
      for (let d = d1; d >= d0; d--) out.push(line.at(d, u)); for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI; out.push(line.at(d0 - Math.sin(t) * u, Math.cos(t) * u)); }
      return out;
    },
    keepOff(x, z, u) { for (const c of circles) { if (!c.island) continue; const l = Math.hypot(x - c.x, z - c.z) || 1, R = u > 4 ? 10.6 : 6.9; if (l < R) return [c.x + (x - c.x) / l * R, c.z + (z - c.z) / l * R]; } return [x, z]; },
  };
  return road;
}

// Kadri Manjunath Temple at the end of its road: mapped outlines, with an open yard in front.
function kadriSite({ src }) {
  const at = src.buildings.filter(b => b.pts.every(p => Math.abs(p[0] - 1658) < 26 && p[1] < -505 && p[1] > -560)), size = b => { const x = b.pts.map(p => p[0]), z = b.pts.map(p => p[1]); return (Math.max(...x) - Math.min(...x)) * (Math.max(...z) - Math.min(...z)); }, [shrine, porch] = [...at].sort((a, b) => size(b) - size(a));
  return { ids: at.map(b => b.id), yards: [[[1630, -462], [1694, -462], [1694, -514], [1630, -514]], [[1674.5, -513], [1694, -513], [1694, -556], [1674.5, -556]]], shrine: shrine?.pts, porch: porch?.pts };
}
// Mangaladevi Temple in the bend of its road: four mapped outlines and the forecourt between the largest and the road.
function mangalaSite({ line, locate, src }) {
  const halls = src.buildings.filter(b => b.kind === 'temple'), size = b => { const x = b.pts.map(p => p[0]), z = b.pts.map(p => p[1]); return (Math.max(...x) - Math.min(...x)) * (Math.max(...z) - Math.min(...z)); }, main = outward([...halls].sort((a, b) => size(b) - size(a))[0].pts);
  const edge = main.map((p, i) => { const q = main[(i + 1) % main.length]; return { p, q, len: Math.hypot(q[0] - p[0], q[1] - p[1]), far: locate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2).far }; }).filter(e => e.len > 18).sort((a, b) => a.far - b.far)[0];
  const a = locate(...edge.p).d, b = locate(...edge.q).d, yard = [edge.p, edge.q, line.at(b, 9.6), line.at(a, 9.6)], hall = src.buildings.find(q => q.name === 'Town Hall'), mall = src.buildings.find(q => /Fiza/.test(q.name)), maidan = src.greens.reduce((m, g) => g.length > m.length ? g : m, []), common = src.greens.find(g => g !== maidan && g.length > 8) || maidan;
  // The ground between the Town Hall and the road stays open.
  const lawn = hall && hall.pts.map(p => locate(...p)).sort((p, q) => p.far - q.far).slice(0, 2).sort((p, q) => p.d - q.d), clear = lawn ? [[lawn[0].d - 20, 10.4], [lawn[1].d + 6, 10.4], [lawn[1].d, Math.abs(lawn[1].u)], [lawn[0].d, Math.abs(lawn[0].u)]].map(([d, u]) => line.at(d, Math.sign(lawn[0].u) * u)) : [];
  return { ids: [...halls, hall, mall].filter(Boolean).map(q => q.id), yards: [yard], gaps: [[1, Math.min(a, b) + 1, Math.max(a, b) - 1]], halls: halls.map(h => h.pts), main, front: edge, hall: hall?.pts, mall: mall?.pts, maidan, common, clear, open: src.greens.slice(0, 3) };
}

// Kuloor Ferry Road goes on north of the piece in mg-road-data.json. That piece ends on one of the two carriageways, so its last point is left out.
const onward = src => ({ ...src, line: [...src.line.slice(0, -1), ...FERRY.line], ...Object.fromEntries(['lanes', 'buildings'].map(k => [k, [...src[k], ...FERRY[k].filter(a => !src[k].some(b => b.id === a.id))]])), greens: [...src.greens, ...FERRY.greens] });

export function createMore(data) {
  const src = data.more; if (!src) return [];
  const tail = roadLine(data.hampankatta.line, TAIL), milagres = []; for (let d = TAIL; d < TAIL + 14; d += 2) milagres.push(tail.at(d, 0));
  const TOWER = ['Clock Tower', 'ಗಡಿಯಾರ ಗೋಪುರ'], KANKA = ['Kankanady', 'ಕಂಕನಾಡಿ'];
  return [
    createRoad('mangala', src.mangala, {
      base: 11200, level: LEVEL, front: 26, loops: [34, 24], count: 7, title: 'Mangaladevi', site: mangalaSite, open: { ...src.mangala.corners, kankanady: [1938, 1521] }, plain: [[2860, 4205]],
      places: ({ marks: m, D, end }) => [[0, 'Hampankatta', 'ಹಂಪನಕಟ್ಟೆ'], [130, 'Old Kent Road', 'ಓಲ್ಡ್ ಕೆಂಟ್ ರಸ್ತೆ'], [m.tower - 45, ...TOWER], [m.tower + 60, 'Town Hall', 'ಪುರಭವನ'], [m.tower + 300, 'Nehru Maidan', 'ನೆಹರು ಮೈದಾನ'], [m.bank - 90, 'State Bank Circle', 'ಸ್ಟೇಟ್ ಬ್ಯಾಂಕ್ ವೃತ್ತ'], [m.bank + 60, 'Nehru Maidan', 'ನೆಹರು ಮೈದಾನ'], [m.maidan + 40, 'Pandeshwar', 'ಪಾಂಡೇಶ್ವರ'], [D(-58, 2790), 'Mangaladevi Temple Road', 'ಮಂಗಳಾದೇವಿ ದೇವಸ್ಥಾನ ರಸ್ತೆ'], [D(570, 3455), 'Mangaladevi Temple', 'ಮಂಗಳಾದೇವಿ ದೇವಸ್ಥಾನ'], [D(740, 3500), 'Mangaladevi Temple Road', 'ಮಂಗಳಾದೇವಿ ದೇವಸ್ಥಾನ ರಸ್ತೆ'], [m.jeppu - 45, 'Jeppu', 'ಜೆಪ್ಪು'], [m.morgan - 90, 'Nandigudda', 'ನಂದಿಗುಡ್ಡ'], [m.morgan + 60, 'Father Muller Road', 'ಫಾದರ್ ಮುಲ್ಲರ್ ರಸ್ತೆ'], [m.kankanady - 260, ...KANKA]],
      shelters: ({ marks: m, D }) => [[m.tower - 90, -1, 'Clock Tower', 'ಗಡಿಯಾರ ಗೋಪುರ'], [m.bank + 50, 1, 'State Bank', 'ಸ್ಟೇಟ್ ಬ್ಯಾಂಕ್'], [D(-126, 2620), -1, 'Pandeshwar', 'ಪಾಂಡೇಶ್ವರ'], [D(500, 3360), -1, 'Mangaladevi', 'ಮಂಗಳಾದೇವಿ'], [m.jeppu - 90, -1, 'Jeppu', 'ಜೆಪ್ಪು'], [m.morgan + 60, -1, 'Nandigudda', 'ನಂದಿಗುಡ್ಡ'], [m.kankanady - 120, -1, ...KANKA]],
      signs: ({ marks: m, D }) => [[m.tower - 62, -9.6, { kn: 'ಸ್ಟೇಟ್ ಬ್ಯಾಂಕ್  ↑', en: 'Town Hall · State Bank' }], [m.tower + 50, 9.6, { kn: 'ಹಂಪನಕಟ್ಟೆ  ↑', en: 'Hampankatta' }, -1], [m.bank - 48, -9.6, { kn: '←  ಮಂಗಳಾದೇವಿ', en: 'Mangaladevi Temple' }], [m.maidan - 40, -9.6, { kn: 'ಮಂಗಳಾದೇವಿ  →', en: 'Mangaladevi · Pandeshwar' }], [m.maidan + 44, 9.6, { kn: '←  ಸ್ಟೇಟ್ ಬ್ಯಾಂಕ್', en: 'State Bank · Clock Tower' }, -1], [D(480, 3330), -9.6, { kn: 'ಮಂಗಳಾದೇವಿ ದೇವಸ್ಥಾನ', en: 'Mangaladevi Temple' }], [m.jeppu - 48, -9.6, { kn: 'ಕಂಕನಾಡಿ  ↑', en: 'Nandigudda · Kankanady' }], [m.jeppu + 46, 9.6, { kn: 'ಮಂಗಳಾದೇವಿ  ↑', en: 'Mangaladevi Temple' }, -1], [m.morgan - 48, -9.6, { kn: 'ಕಂಕನಾಡಿ  ↑', en: 'Kankanady' }], [m.morgan + 48, 9.6, { kn: 'ಮಂಗಳಾದೇವಿ  ↑', en: 'Jeppu · Mangaladevi' }, -1], [m.kankanady - 48, -9.6, { kn: '←  ಫಳ್ನೀರ್', en: 'Falnir · Milagres' }], [m.kankanady + 48, 9.6, { kn: 'ಮಂಗಳಾದೇವಿ  ↑', en: 'Mangaladevi' }, -1]],
    }),
    createRoad('falnir', src.falnir, {
      base: 18400, level: LEVEL, start: milagres, front: 1, back: 16, stop: .5, onward: true, loops: [8, 34], count: 2, title: 'Falnir', plain: [[205, 1500]],
      places: ({ end }) => [[0, 'Falnir', 'ಫಳ್ನೀರ್'], [660, 'Falnir Road', 'ಫಳ್ನೀರ್ ರಸ್ತೆ'], [850, 'Unity Hospital', 'ಯೂನಿಟಿ ಆಸ್ಪತ್ರೆ'], [960, 'Highlands', 'ಹೈಲ್ಯಾಂಡ್ಸ್'], [end - 150, ...KANKA]],
      shelters: () => [[230, -1, 'Falnir', 'ಫಳ್ನೀರ್'], [965, -1, 'Highlands', 'ಹೈಲ್ಯಾಂಡ್ಸ್']],
      signs: ({ end }) => [[60, -9.6, { kn: 'ಕಂಕನಾಡಿ  ↑', en: 'Falnir · Kankanady' }], [end - 60, -9.6, { kn: 'ಮಂಗಳಾದೇವಿ  →', en: 'Mangaladevi · Jeppu' }], [end - 70, 9.6, { kn: 'ಹಂಪನಕಟ್ಟೆ  ↑', en: 'Milagres · Hampankatta' }, -1]],
    }),
    createRoad('kadri', src.kadri, {
      base: 20800, front: 14, back: 14, stop: 8, onward: true, loops: [22, 34], count: 2, title: 'Kadri', site: kadriSite, plain: [[0, 1200]],
      places: ({ marks: m, end }) => [[0, 'Kadri Kambala', 'ಕದ್ರಿ ಕಂಬಳ'], [m.vihar + 30, 'Kadri Temple Road', 'ಕದ್ರಿ ದೇವಸ್ಥಾನ ರಸ್ತೆ'], [end - 120, 'Kadri Manjunath Temple', 'ಕದ್ರಿ ಮಂಜುನಾಥ ದೇವಸ್ಥಾನ']],
      shelters: ({ marks: m }) => [[120, -1, 'Kadri Kambala', 'ಕದ್ರಿ ಕಂಬಳ'], [m.temple - 90, -1, 'Kadri Temple', 'ಕದ್ರಿ ದೇವಸ್ಥಾನ']],
      signs: ({ marks: m }) => [[40, -9.6, { kn: 'ಕದ್ರಿ ದೇವಸ್ಥಾನ  ↑', en: 'Kadri Manjunath Temple' }], [m.vihar - 40, -9.6, { kn: '←  ಕದ್ರಿ ದೇವಸ್ಥಾನ', en: 'Kadri Manjunath Temple' }], [m.temple - 40, -9.6, { kn: '←  ಕದ್ರಿ ದೇವಸ್ಥಾನ', en: 'Kadri Manjunath Temple' }]],
    }),
    createRoad('north', onward(src.north), {
      base: 37600, front: 24, back: 14, stop: .5, onward: true, loops: [34, 24], count: 4, title: 'Kottara',
      places: ({ end }) => [[0, 'Ladyhill', 'ಲೇಡಿಹಿಲ್'], [170, 'Kuloor Ferry Road', 'ಕುಳೂರು ಫೆರಿ ರಸ್ತೆ'], [560, 'Urwa', 'ಉರ್ವ'], [800, 'Kottara', 'ಕೊಟ್ಟಾರ'], [1240, 'Kuloor Ferry Road', 'ಕುಳೂರು ಫೆರಿ ರಸ್ತೆ'], [end - 260, 'Kottara Chowki', 'ಕೊಟ್ಟಾರ ಚೌಕಿ']],
      shelters: () => [[90, -1, 'Ladyhill', 'ಲೇಡಿಹಿಲ್'], [500, 1, 'Urwa', 'ಉರ್ವ'], [760, -1, 'Kottara', 'ಕೊಟ್ಟಾರ'], [1500, 1, 'Kottara', 'ಕೊಟ್ಟಾರ'], [2090, -1, 'Kottara Chowki', 'ಕೊಟ್ಟಾರ ಚೌಕಿ']],
      signs: ({ end }) => [[end - 170, -9.6, { kn: 'ಕೂಳೂರು  ↑', en: 'NH 66 · Kulur · Panambur' }], [end - 90, 9.6, { kn: 'ಲೇಡಿಹಿಲ್  ↑', en: 'Kottara · Ladyhill' }, -1], [52, -9.6, { kn: 'ಕೊಟ್ಟಾರ  ↑', en: 'Kottara · Kuloor' }], [60, 9.6, { kn: 'ಲಾಲ್‌ಬಾಗ್  ↑', en: 'Ladyhill · Lalbagh' }, -1]],
    }),
  ];
}

/* ---------- landmarks ---------- */

// Materials are made once and shared, so the landmarks of one stretch stay a handful of draw calls.
const kept = new Map(), once = (key, make) => { if (!kept.has(key)) kept.set(key, make()); return kept.get(key); };
const paint = (color, rough = .85, metal = 0) => once(color + rough + metal, () => flat(color, rough, metal));
const painted = (color, seed = 7, n = 30) => once('wall' + color, () => drawn(512, 512, (c, w, h) => { c.fillStyle = color; c.fillRect(0, 0, w, h); weather(c, w, h, rng(seed), n, .1); }, { repeat: true }));
const bumpy = (m, k) => { m.bumpMap = m.map; m.bumpScale = k; m.roughness = .85; return m; };
// Interlocking clay tiles, 25 cm wide, with a few darker and mossy ones. The picture covers 4 m.
const tiles = () => once('tiles', () => bumpy(drawn(1024, 1024, (c, w, h) => {
  const r = rng(88), W = 64, H = 102.4; c.fillStyle = '#5a2415'; c.fillRect(0, 0, w, h);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 16; x++) {
    const k = .78 + r() * .34, old = r(), q = old < .12 ? [96, 62, 46] : [172, 82, 54], X = x * W, Y = y * H, g = c.createLinearGradient(X, 0, X + W, 0), tone = f => `rgb(${q.map(v => Math.min(255, v * k * f) | 0).join()})`;
    g.addColorStop(0, tone(.62)); g.addColorStop(.18, tone(1.12)); g.addColorStop(.45, tone(.84)); g.addColorStop(.72, tone(1.16)); g.addColorStop(1, tone(.6)); c.fillStyle = g; c.fillRect(X + 1.5, Y, W - 3, H - 9); c.fillStyle = 'rgba(20,8,4,.5)'; c.fillRect(X, Y + H - 12, W, 5);
    if (old > .86) { c.fillStyle = 'rgba(66,72,38,.3)'; c.beginPath(); c.ellipse(X + W * r(), Y + H * .8, 24, 16, 0, 0, 7); c.fill(); }
  } }, { repeat: true }), 2));
const laterite = () => once('laterite', () => bumpy(drawn(512, 512, (c, w, h) => { const r = rng(41); c.fillStyle = '#6d4030'; c.fillRect(0, 0, w, h); for (let y = 0; y < 8; y++) for (let x = -1; x < 5; x++) { const k = .8 + r() * .35; c.fillStyle = `rgb(${156 * k | 0},${84 * k | 0},${58 * k | 0})`; c.fillRect(x * 128 + (y % 2) * 64 + 3, y * 64 + 3, 122, 58); } for (let i = 0; i < 900; i++) { c.fillStyle = r() < .6 ? 'rgba(50,22,14,.35)' : 'rgba(214,150,110,.25)'; c.beginPath(); c.arc(r() * w, r() * h, 1 + r() * 3.5, 0, 7); c.fill(); } }, { repeat: true }), 1.5));
// Red and white upright stripes, as on the plinths of temples here.
const stripes = () => once('stripes', () => drawn(256, 64, (c, w, h) => { c.fillStyle = '#ece4d2'; c.fillRect(0, 0, w, h); c.fillStyle = '#93342a'; for (let i = 0; i < 4; i++) c.fillRect(i * 64, 0, 32, h); weather(c, w, h, rng(3), 12, .16); }, { repeat: true }));
// Wooden window: louvred shutters below, panes above.
const shutters = () => once('shutters', () => drawn(192, 288, (c, w, h) => { c.fillStyle = '#4d3121'; c.fillRect(0, 0, w, h); for (const x of [10, 100]) { c.fillStyle = '#1b2226'; c.fillRect(x, 10, 82, 66); c.fillStyle = 'rgba(150,176,186,.35)'; c.beginPath(); c.moveTo(x, 10); c.lineTo(x + 60, 10); c.lineTo(x, 60); c.fill(); for (let y = 90; y < h - 14; y += 12) { c.fillStyle = '#6f4a31'; c.fillRect(x, y, 82, 8); c.fillStyle = '#2a1a11'; c.fillRect(x, y + 8, 82, 4); } } }));
const lattice = () => once('lattice', () => bumpy(drawn(256, 256, (c, w, h) => { c.fillStyle = '#1c120c'; c.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { const g = c.createLinearGradient(i * 32, 0, i * 32 + 17, 0); g.addColorStop(0, '#553521'); g.addColorStop(.5, '#8a5b3a'); g.addColorStop(1, '#4b2e1c'); c.fillStyle = g; c.fillRect(i * 32, 0, 17, h); } c.fillStyle = '#6d4529'; for (const y of [0, 120, 244]) c.fillRect(0, y, w, 12); }, { repeat: true }), 1));
const wood = () => paint('#5b3a22', .7), gold = () => paint('#c79a3a', .35, .7), trimmed = () => paint('#efe9d8'), stone = () => paint('#8d8577');

const put = (ctx, s, g, material, x, y, z, yaw = 0) => { if (yaw) g.rotateY(yaw); g.translate(x, y, z); ctx.add(g, material, s); };
// A round bar from a to b.
function rod(ctx, s, material, a, b, r, n = 5) { const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), l = d.length(); if (l < .05) return; const g = new THREE.CylinderGeometry(r, r, l, n, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); ctx.add(g, material, s); }
// Sloping surface A-B (eaves) to C-D (top), four [x, y, z] points, tiled by its own size and seen from both sides.
function slope(ctx, s, A, B, C, D, material, under = wood()) {
  const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), L = len(A, B), H = (len(A, D) + len(B, C)) / 2, l = B.map((v, i) => (v - A[i]) / (L || 1)), along = p => p.reduce((a, v, i) => a + (v - A[i]) * l[i], 0), uv = p => [along(p) / 4, (p === A || p === B ? 0 : H) / 4];
  for (const [list, m] of [[[A, B, C, A, C, D], material], [[C, B, A, D, C, A], under]]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(list.flatMap(uv), 2)); g.computeVertexNormals(); if (list[0] === C) g.translate(0, -.03, 0); ctx.add(g, m, s); }
}
const middle = pts => pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]), shrink = (pts, k) => { const [x, z] = middle(pts); return pts.map(p => [x + (p[0] - x) * k, z + (p[1] - z) * k]); };
// Tiled roof from the eaves of any outline up towards its middle, with ridge tiles on the hips, a board along the eaves and rafter ends below. Returns the outline at its top.
function cap(ctx, s, pts, y, rise, over, material, keep = 0) {
  const [cx, cz] = middle(pts), ring = pts.map(([x, z]) => { const l = Math.hypot(x - cx, z - cz) || 1; return [x + (x - cx) / l * over, z + (z - cz) / l * over]; }), top = shrink(ring, keep), T = top.map(p => [p[0], y + rise, p[1]]), hip = material === tiles() ? paint('#8f452d', .9) : material;
  ring.forEach((p, i) => { const j = (i + 1) % ring.length, q = ring[j], L = Math.hypot(q[0] - p[0], q[1] - p[1]); slope(ctx, s, [p[0], y, p[1]], [q[0], y, q[1]], T[j], T[i], material);
    if (L < .4) return; new Face(ctx, s, p, q).box(wood(), 0, L, y - .15, y + .03, -.05, .03); const h = ring[(i + ring.length - 1) % ring.length], a = Math.atan2(q[1] - p[1], q[0] - p[0]) - Math.atan2(p[1] - h[1], p[0] - h[0]); if (Math.abs(Math.sin(a)) > .3) rod(ctx, s, hip, [p[0], y + .03, p[1]], [T[i][0], T[i][1] + .03, T[i][2]], .1);
    if (keep) rod(ctx, s, hip, T[i], T[j], .1); });
  pts.forEach((p, i) => { const f = new Face(ctx, s, p, pts[(i + 1) % pts.length]); for (let a = .3; a < f.len; a += .75) f.box(wood(), a - .04, a + .04, y - .13, y - .02, 0, over * .8); });
  return top;
}
const rect = (cx, cz, tx, tz, a, o) => [[-a, -o], [a, -o], [a, o], [-a, o]].map(([i, j]) => [cx + tx * i - tz * j, cz + tz * i + tx * j]);
// Pot finial on a ridge.
function finial(ctx, s, x, y, z, h) { put(ctx, s, new THREE.LatheGeometry([[0, 0], [.2, 0], [.24, .06], [.12, .14], [.26, .3], [.28, .42], [.1, .56], [.14, .64], [.05, .72], [0, 1]].map(p => new THREE.Vector2(p[0] * h, p[1] * h)), 9), gold(), x, y, z); }
// Raised second roof over the opening in the first: a short wall of wooden slats and its own tiles.
function lantern(ctx, s, pts, y, h, rise, material = tiles(), knobs = 1) { const p = shrink(pts, .9); p.forEach((q, i) => { const f = new Face(ctx, s, q, p[(i + 1) % p.length]); f.pic(lattice(), 0, f.len, y - .3, y + h, 0, 1.6).box(trimmed(), 0, f.len, y - .3, y + .14, -.1, .08); }); const t = cap(ctx, s, p, y + h, rise, .7, material, .02), [x, z] = middle(t), l = p.map((a, i) => { const b = p[(i + 1) % p.length]; return [b[0] - a[0], b[1] - a[1]]; }).sort((a, b) => Math.hypot(...b) - Math.hypot(...a))[0], n = Math.hypot(...l); for (let i = 0; i < knobs; i++) { const o = (i - (knobs - 1) / 2) * .55; finial(ctx, s, x + l[0] / n * o, y + h + rise - .08, z + l[1] / n * o, .9); } }
// Half round moulding over an opening.
function arch(f, material, a, y, r, o) { const [x, z] = f.at(a, o); put(f.ctx, f.s, new THREE.TorusGeometry(r, .07, 5, 12, Math.PI), material, x, y, z, f.yaw); }

// The Clock Tower on its island: 23 m tall with a 2 m dial on each side, as the city's project page gives. Its pillars and tiled caps follow the "traditional" design by eye.
function buildTower(ctx, road, c) {
  const s = road.base + c.d, f = road.frame(c.d), body = painted('#e9dfc6', 5), band = paint('#9c4a34', .8), dark = paint('#3b2c22', .7), trim = trimmed(), roofing = tiles();
  const dial = drawn(512, 512, (g, w) => {
    const m = w / 2; g.fillStyle = '#e9dfc6'; g.fillRect(0, 0, w, w); g.fillStyle = '#f8f6ee'; g.beginPath(); g.arc(m, m, 240, 0, 7); g.fill(); g.strokeStyle = g.fillStyle = '#2a2723'; g.lineWidth = 12; g.stroke(); g.lineWidth = 3; g.beginPath(); g.arc(m, m, 214, 0, 7); g.stroke(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 46px Georgia, serif';
    for (let i = 0; i < 60; i++) { const a = i / 60 * 6.2832; g.lineWidth = i % 5 ? 3 : 9; g.beginPath(); g.moveTo(m + Math.cos(a) * 214, m + Math.sin(a) * 214); g.lineTo(m + Math.cos(a) * 230, m + Math.sin(a) * 230); g.stroke(); }
    ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((t, i) => { const a = i / 12 * 6.2832; g.save(); g.translate(m + Math.sin(a) * 180, m - Math.cos(a) * 180); g.rotate(a); g.fillText(t, 0, 0); g.restore(); });
    for (const [a, l, k] of [[-2.62, 112, 18], [-1.05, 172, 11]]) { g.lineWidth = k; g.beginPath(); g.moveTo(m - Math.cos(a) * 26, m - Math.sin(a) * 26); g.lineTo(m + Math.cos(a) * l, m + Math.sin(a) * l); g.stroke(); } g.beginPath(); g.arc(m, m, 15, 0, 7); g.fill();
  }); glowing(dial, 1.3);
  const stage = (half, y0, y1, material) => { const p = rect(c.x, c.z, f.tx, f.tz, half, half), o = outward(p); o.forEach((q, i) => new Face(ctx, s, q, o[(i + 1) % 4]).pic(material, 0, half * 2, y0, y1, 0, 4)); return o; };
  for (const [r0, r1, h, y] of [[3.75, 3.9, .45, .22], [3.4, 3.5, .45, .66], [3, 3.1, .45, 1.1]]) put(ctx, s, new THREE.CylinderGeometry(r0, r1, h, 28), stone(), c.x, y, c.z);
  const low = stage(2.05, 1.3, 15.4, body); for (const [i, q] of low.entries()) {
    const w = new Face(ctx, s, q, low[(i + 1) % 4]), L = w.len, m = L / 2; w.box(stone(), -.32, L + .32, 1.3, 1.75, -.05, .34).box(trim, -.24, L + .24, 1.75, 1.88, -.05, .26);
    for (const a of [.2, L - .2]) { w.box(band, a - .24, a + .24, 1.88, 15.4, -.05, .14); for (let y = 2.4; y < 15; y += 1.1) w.box(trim, a - .26, a + .26, y, y + .07, -.05, .17); }
    for (const y of [5.4, 9, 12.6]) w.box(band, -.14, L + .14, y, y + .2, -.05, .2).box(trim, -.22, L + .22, y + .2, y + .3, -.05, .3).box(trim, -.08, L + .08, y - .12, y, -.05, .14);
    for (const y of [2.6, 6.3, 9.9]) { const [x, z] = w.at(m, .03); w.box(dark, m - .45, m + .45, y, y + 1.6, -.05, .03); put(ctx, s, new THREE.CircleGeometry(.45, 12, 0, Math.PI), dark, x, y + 1.6, z, w.yaw); arch(w, trim, m, y + 1.6, .5, .06); for (const a of [-.52, .52]) w.box(trim, m + a - .07, m + a + .07, y, y + 1.62, -.02, .12); w.box(trim, m - .7, m + .7, y - .14, y, -.02, .24); for (let k = -.3; k < .35; k += .15) w.box(band, m + k - .015, m + k + .015, y, y + 1.95, .03, .06); }
    for (let a = .3; a < L; a += .5) w.box(trim, a - .09, a + .09, 14.95, 15.25, 0, .3); w.box(trim, m - .8, m + .8, 13.3, 14.5, -.02, .06).box(band, m - .64, m + .64, 13.45, 14.35, .06, .09);
  }
  cap(ctx, s, low, 15.3, .8, .75, roofing, .72);
  const top = stage(1.75, 15.9, 19.4, body); for (const [i, q] of top.entries()) { const w = new Face(ctx, s, q, top[(i + 1) % 4]), L = w.len, [x, z] = w.at(L / 2, .08); w.pic(dial, L / 2 - 1.08, L / 2 + 1.08, 16.4, 18.56, .06); put(ctx, s, new THREE.TorusGeometry(1.05, .075, 6, 32), band, x, 17.48, z, w.yaw); for (const a of [.12, L - .12]) w.box(band, a - .16, a + .16, 15.9, 19.4, -.05, .1); w.box(trim, -.1, L + .1, 16.02, 16.2, -.05, .2).box(trim, -.1, L + .1, 18.85, 19, -.05, .18); for (let a = .3; a < L; a += .45) w.box(trim, a - .08, a + .08, 19, 19.25, 0, .26); }
  cap(ctx, s, top, 19.3, 2.9, .8, roofing); finial(ctx, s, c.x, 22.05, c.z, 1.15);
}
// Row of round columns before a wall, with a tiled lean-to over them. o is the distance of the columns from the wall.
function verandah(ctx, f, a0, a1, y, o, step = 3) {
  const s = f.s, trim = trimmed(), n = Math.max(1, Math.round((a1 - a0 - .8) / step)); f.box(stone(), a0, a1, 0, .07, 0, o + .7).box(trim, a0, a1, y - .34, y, o - .16, o + .16).box(trim, a0 - .1, a1 + .1, y - .1, y, o - .22, o + .24);
  for (let i = 0; i <= n; i++) { const a = a0 + .4 + i * (a1 - a0 - .8) / n, [x, z] = f.at(a, o); f.box(stone(), a - .27, a + .27, 0, .5, o - .27, o + .27).box(trim, a - .25, a + .25, y - .56, y - .34, o - .25, o + .25); put(ctx, s, new THREE.CylinderGeometry(.16, .2, y - 1, 10), trim, x, .48 + (y - 1) / 2, z); put(ctx, s, new THREE.TorusGeometry(.18, .045, 5, 12).rotateX(Math.PI / 2), trim, x, y - .64, z); ctx.colliders.push({ x, z, r: .3 }); }
  const p = (a, k, h) => { const [x, z] = f.at(a, k); return [x, h, z]; }; slope(ctx, s, p(a0 - .5, o + .8, y - .16), p(a1 + .5, o + .8, y - .16), p(a1 + .5, 0, y + .95), p(a0 - .5, 0, y + .95), tiles()); f.box(wood(), a0 - .5, a1 + .5, y - .3, y - .14, o + .74, o + .84);
}
// Hall with plastered walls, framed windows between flat pillars, a tiled roof and a door on the side towards the road, or towards the point given as "to". columns: height of the lean-to before that side.
function buildHall(ctx, road, pts, { h, rise, wall, keep = 0, columns = 0, temple = false, to = null }) {
  const o = outward(pts), at = road.locate(...o[0]), s = road.base + clamp(at.d, 0, road.length), W = painted(wall, Math.floor(at.d)), trim = trimmed(), rim = temple ? gold() : trim, near = o.map((p, i) => { const q = o[(i + 1) % o.length], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], l = to ? { x: to[0], z: to[1], far: Math.hypot(to[0] - m[0], to[1] - m[1]) } : road.locate(...m), f = new Face(ctx, s, p, q); return { i, f, far: l.far, faces: (f.nx * (l.x - m[0]) + f.nz * (l.z - m[1])) / (l.far || 1) }; }), front = near.filter(e => e.f.len > 5 && e.faces > (to ? -2 : .4)).sort((a, b) => a.far - b.far)[0] || near[0];
  for (const { f, i } of near) {
    const L = f.len; if (L < .5) continue; f.pic(W, 0, L, 0, h, 0, 8).box(stone(), -.04, L + .04, 0, .45, 0, .2).box(trim, -.02, L + .02, .45, .55, 0, .14).box(trim, 0, L, h - .3, h, 0, .24).box(trim, 0, L, h - .5, h - .42, 0, .13); if (temple) f.pic(stripes(), 0, L, .55, 1.1, .02, 1.6);
    const n = Math.max(1, Math.floor(L / 3.4)), y0 = 1.3, y1 = Math.min(h - .95, 3.1); if (L < 2) continue;
    for (let k = 0; k < n; k++) {
      const a = (k + .5) * L / n; if (k) f.box(trim, k * L / n - .16, k * L / n + .16, .55, h - .5, 0, .1);
      if (i === front.i && k === n >> 1) { f.pic(wood(), a - .95, a + .95, .1, 2.7, .21).box(rim, a - 1.15, a - .95, .1, 2.7, 0, .26).box(rim, a + .95, a + 1.15, .1, 2.7, 0, .26).box(rim, a - 1.3, a + 1.3, 2.7, 2.95, 0, .3).box(paint('#3a2415', .7), a - .02, a + .02, .1, 2.7, .2, .24); for (const x of [-.48, .48]) for (const y of [.35, 1.55]) f.box(paint('#6f4a2d', .6), a + x - .33, a + x + .33, y, y + .95, .2, .24); continue; }
      f.pic(temple ? lattice() : shutters(), a - .6, a + .6, y0, y1, .04, temple ? 1.2 : 0); for (const x of [-.66, .66]) f.box(trim, a + x - .07, a + x + .07, y0, y1, 0, .12); f.box(trim, a - .8, a + .8, y0 - .13, y0, 0, .22).box(trim, a - .8, a + .8, y1, y1 + .12, 0, .16).box(trim, a - .9, a + .9, y1 + .22, y1 + .28, 0, .5);
    }
  }
  if (columns) verandah(ctx, front.f, .1, front.f.len - .1, columns, 2.2);
  const top = cap(ctx, s, o, h, rise, .9, tiles(), keep); if (keep) lantern(ctx, s, top, h + rise, .9, Math.min(2.4, rise * .7), tiles(), temple ? 3 : 1); ctx.colliders.push({ pts: o }); return { s, front: front.f };
}
// Painted plaster figure: seated with crossed legs, or standing with a staff. No particular person is meant.
function figure(ctx, s, x, y, z, yaw, h, seated, cloth = '#9c2f2a') {
  const skin = paint('#c98d5e', .75), robe = paint(cloth, .8), part = (g, m, px, py, pz) => { g.translate(px, py, pz); g.scale(h, h, h); put(ctx, s, g, m, x, y, z, yaw); }, b = seated ? .16 : .5, k = seated ? 1.35 : 1;
  if (seated) { part(new THREE.SphereGeometry(.3, 10, 6).scale(1.1, .38, .75), robe, 0, .12, .05); part(new THREE.CylinderGeometry(.4, .44, .06, 12), gold(), 0, .03, 0); }
  else { part(new THREE.CylinderGeometry(.11, .15, .48, 9), robe, 0, .27, 0); part(new THREE.BoxGeometry(.4, .05, .3), stone(), 0, .02, 0); const hold = q => [x + (Math.cos(yaw) * .2 + Math.sin(yaw) * .1) * h, y + q * h, z + (Math.cos(yaw) * .1 - Math.sin(yaw) * .2) * h]; rod(ctx, s, gold(), hold(0), hold(.92), .018 * h); }
  part(new THREE.CylinderGeometry(.115 * k, .085 * k, .26 * k, 9).scale(1, 1, .75), skin, 0, b + .13 * k, 0); part(new THREE.SphereGeometry(.068 * k, 9, 7), skin, 0, b + .33 * k, .01); part(new THREE.ConeGeometry(.07 * k, .17 * k, 9), gold(), 0, b + .45 * k, 0); part(new THREE.TorusGeometry(.14 * k, .014 * k, 4, 16), gold(), 0, b + .34 * k, -.05);
  for (const q of [-1, 1]) { const g = new THREE.CylinderGeometry(.03 * k, .026 * k, .25 * k, 6); g.rotateZ(q * .5); g.rotateX(-.35); part(g, skin, q * .16 * k, b + .13 * k, .05); part(new THREE.TorusGeometry(.036 * k, .012 * k, 4, 8).rotateX(Math.PI / 2), gold(), q * .13 * k, b + .2 * k, .02); }
}
// Temple gateway: two moulded pillars with standing figures, an open passage, and two tiled storeys with seated figures before the slats.
function buildGateway(ctx, s, x, z, tx, tz, { half = 3.4, deep = 2.2, wall = '#d9c39a', h = 4.2, y = 0 } = {}) {
  const W = painted(wall, 77), roofing = tiles(), trim = trimmed(), red = paint('#93342a', .8);
  for (const k of [-1, 1]) { const p = outward(rect(x + tx * k * (half - .8), z + tz * k * (half - .8), tx, tz, .8, deep)); ctx.colliders.push({ pts: p });
    p.forEach((q, i) => {
      const f = new Face(ctx, s, q, p[(i + 1) % 4]), L = f.len, m = L / 2; f.pic(W, 0, L, 0, h, 0, 5).box(stone(), -.16, L + .16, 0, .4, 0, .16).box(trim, -.1, L + .1, .4, .55, 0, .1).pic(stripes(), 0, L, .55, 1, .02, 1.2).box(trim, -.06, L + .06, 1, 1.08, 0, .06); for (const [a, b, o] of [[1.35, 1.2, .06], [1.2, 1.05, .14], [1.05, .88, .1], [.88, .5, .22]]) f.box(o === .1 ? red : trim, -o, L + o, h - a, h - b, 0, o);
      if (L > 2) return; f.box(paint('#6b3a2a', .85), m - .48, m + .48, 1.2, 2.7, 0, .02); for (const a of [-.52, .52]) f.box(trim, m + a - .07, m + a + .07, 1.1, 2.72, 0, .14); arch(f, trim, m, 2.7, .5, .08); f.box(trim, m - .66, m + .66, 1.06, 1.18, 0, .4); const [fx, fz] = f.at(m, .2); figure(ctx, s, fx, 1.18, fz, f.yaw, 1.75, false, k > 0 ? '#2f6d5a' : '#9c2f2a');
    }); }
  const low = outward(rect(x, z, tx, tz, half, deep)); low.forEach((q, i) => { const f = new Face(ctx, s, q, low[(i + 1) % 4]); f.box(wood(), 0, f.len, h - .5, h, -.2, .05); for (let a = .35; a < f.len; a += .7) f.box(gold(), a - .07, a + .07, h - .33, h - .19, .05, .09); }); roof(ctx, s, cap(ctx, s, low, h, 1.2, .9, roofing, .62), h + 1.19, stone());
  const top = outward(rect(x, z, tx, tz, half * .66, deep * .6)); top.forEach((q, i) => {
    const e = new Face(ctx, s, q, top[(i + 1) % 4]), L = e.len; e.pic(lattice(), 0, L, h + 1.1, h + 3, 0, 1.6).box(trim, -.05, L + .05, h + 1.15, h + 1.35, -.1, .1).box(trim, -.05, L + .05, h + 2.72, h + 3, -.1, .1); for (const a of [.12, L - .12]) e.box(trim, a - .13, a + .13, h + 1.2, h + 2.9, -.05, .1);
    if (L > 4) for (const a of [L / 2 - 1.55, L / 2, L / 2 + 1.55]) { const mid = a === L / 2, [fx, fz] = e.at(a, .36), k = mid ? 1.55 : 1.25; e.box(red, a - .4 * k, a + .4 * k, h + 1.35, h + 1.35 + k * .6, 0, .05); arch(e, gold(), a, h + 1.35 + k * .55, .42 * k, .08); figure(ctx, s, fx, h + 1.22, fz, e.yaw, k, true, mid ? '#c4702a' : '#2f5f86'); }
  });
  cap(ctx, s, top, h + 3, 1.9, .9, roofing, .12); for (const k of [-.6, 0, .6]) finial(ctx, s, x + tx * k, h + 4.8, z + tz * k, 1);
  // A hanging lamp before and behind the passage.
  for (const k of [-1, 1]) { const X = x - tz * k * (deep + .3), Z = z + tx * k * (deep + .3); (ctx.lamps ||= []).push({ x: X, z: Z, y, heads: [[X, y + h - .75, Z]] }); put(ctx, s, new THREE.SphereGeometry(.13, 8, 6), once('bulb', () => glowing(flat('#ffe2ae', .5), 2)), X, h - .75, Z); rod(ctx, s, gold(), [X, h - .65, Z], [X, h, Z], .02); }
}
// Lamp pillar: octagonal steps, a tapering stone shaft with rings of oil lamps, and a pot on top.
function buildPillar(ctx, s, x, z, h) {
  const rock = paint('#6f685c', .8), brass = paint('#b98d36', .4, .6), flame = once('flame', () => glowing(flat('#ffb14a', .6), 2.4)); for (const [r, y0, y1] of [[1.25, 0, .22], [1, .22, .46], [.76, .46, .72]]) put(ctx, s, new THREE.CylinderGeometry(r - .04, r, y1 - y0, 8), rock, x, (y0 + y1) / 2, z);
  put(ctx, s, new THREE.CylinderGeometry(.34, .5, .5, 8), rock, x, .95, z); put(ctx, s, new THREE.CylinderGeometry(.13, .27, h - 1.1, 12), rock, x, (h + 1.1) / 2, z);
  for (let y = 1.8, i = 0; y < h - .3; y += .8, i++) { const r = .66 - y / h * .3, n = Math.round(r * 16); put(ctx, s, new THREE.CylinderGeometry(r, r * .55, .13, 14), i % 2 ? rock : brass, x, y, z); for (let k = 0; k < n; k++) { const a = k / n * 6.2832, X = x + Math.cos(a) * r * .92, Z = z + Math.sin(a) * r * .92; put(ctx, s, new THREE.CylinderGeometry(.05, .025, .05, 5), brass, X, y + .09, Z); if (k % 2 === i % 2) put(ctx, s, new THREE.ConeGeometry(.02, .08, 4), flame, X, y + .15, Z); } }
  finial(ctx, s, x, h - .05, z, .9); ctx.colliders.push({ x, z, r: 1.1 });
}
// Flag mast clad in brass before the shrine.
function buildMast(ctx, s, x, z, h) { for (const [w, y0, y1] of [[1.5, 0, .3], [1.15, .3, .6], [.8, .6, 1.15]]) put(ctx, s, new THREE.BoxGeometry(w, y1 - y0, w), stone(), x, (y0 + y1) / 2, z); put(ctx, s, new THREE.CylinderGeometry(.09, .15, h - 1.1, 12), gold(), x, (h + 1.1) / 2, z); for (let y = 1.5; y < h; y += .7) put(ctx, s, new THREE.TorusGeometry(.17 - y / h * .05, .03, 5, 12).rotateX(Math.PI / 2), gold(), x, y, z); for (let i = 0; i < 3; i++) put(ctx, s, new THREE.BoxGeometry(.9 - i * .16, .05, .22), gold(), x + .4, h - .5 - i * .35, z); finial(ctx, s, x, h - .03, z, .6); ctx.colliders.push({ x, z, r: .9 }); }
// Low wall with a coping and posts. Solid.
function lowWall(ctx, s, p, q, h = .85, material = laterite()) { const f = new Face(ctx, s, p, q), L = f.len, n = Math.max(1, Math.round(L / 5)), cope = paint('#a19a8c'); f.box(cope, 0, L, h, h + .1, -.2, .2).solid(0, L, -.15, .15); for (const e of [f, new Face(ctx, s, q, p)]) e.pic(material, 0, L, -.05, h, .14, 2); for (let i = 0; i <= n; i++) { const a = i * L / n; f.box(material, a - .22, a + .22, -.05, h + .2, -.22, .22).box(cope, a - .28, a + .28, h + .2, h + .3, -.28, .28); } }

// Town Hall: columns along the whole front, a gabled porch in the middle, and a lawn behind a low wall.
function buildTownHall(ctx, road) {
  const { s, front: f } = buildHall(ctx, road, road.site.hall, { h: 7.4, rise: 4.2, wall: '#e8dcc0', keep: .35 }), m = f.len / 2, w = 5.2, o = 6.4, trim = trimmed(), p = (a, k, y) => { const [x, z] = f.at(a, k); return [x, y, z]; }; verandah(ctx, f, .1, m - w + .3, 4, 2.2); verandah(ctx, f, m + w - .3, f.len - .1, 4, 2.2);
  f.box(stone(), m - w, m + w, 0, .08, 0, o + .5).box(trim, m - w, m + w, 5, 5.7, o - .5, o).box(trim, m - w - .1, m + w + .1, 5.7, 5.9, o - .6, o + .15); for (const k of [-1, 1]) f.box(trim, m + k * w - .25, m + k * w + .25, 5, 5.7, 0, o);
  for (const a of [-w + .4, -w * .38, w * .38, w - .4]) { const [x, z] = f.at(m + a, o - .3); f.box(stone(), m + a - .42, m + a + .42, 0, .7, o - .72, o + .12).box(trim, m + a - .4, m + a + .4, 4.75, 5, o - .7, o + .1); put(ctx, s, new THREE.CylinderGeometry(.26, .32, 4.1, 14), trim, x, 2.72, z); ctx.colliders.push({ x, z, r: .45 }); }
  for (const k of [-1, 1]) { const A = p(m + k * (w + .5), o + .5, 5.85), B = p(m + k * (w + .5), 0, 5.85), C = p(m, 0, 8.3), E = p(m, o + .5, 8.3); k > 0 ? slope(ctx, s, A, B, C, E, tiles()) : slope(ctx, s, B, A, E, C, tiles()); rod(ctx, s, trim, p(m + k * (w + .5), o + .52, 5.88), p(m, o + .52, 8.33), .1); }
  slope(ctx, s, p(m - w, o, 5.9), p(m + w, o, 5.9), p(m, o, 8.05), p(m, o, 8.05), painted('#e8dcc0')); f.pic(signMaterial({ kn: 'ಪುರಭವನ', en: 'TOWN HALL', bg: '#f4eed8', fg: '#7a1d1a', accent: '#7a1d1a', w: 5, h: .95 }), m - 2.3, m + 2.3, 5.98, 6.85, o + .06);
  const at = road.locate(...f.at(m, 0)), gate = at.d, side = Math.sign(at.u), run = (a, b) => { for (let d = a; d < b - .5; d += 10) lowWall(ctx, road.base + d, road.at(d, side * 12.2), road.at(Math.min(b, d + 10), side * 12.2), .8, painted('#e8dcc0')); }; run(gate - 20, gate - 3.2); run(gate + 3.2, gate + 15);
  const walk = new Face(ctx, s, road.at(gate, side * 10.4), f.at(m, o + .4)); walk.box(paint('#a89f90', .9), 0, walk.len, -.02, .05, -1.7, 1.7); for (const k of [-1.78, 1.78]) walk.box(trim, 0, walk.len, 0, .13, k - .08, k + .08);
  for (const k of [-3.2, 3.2]) { const [x, z] = road.at(gate + k, side * 12.2), yaw = road.frame(gate).yaw; put(ctx, s, new THREE.BoxGeometry(.7, 2.3, .7), trim, x, 1.15, z, yaw); put(ctx, s, new THREE.BoxGeometry(.9, .14, .9), stone(), x, 2.36, z, yaw); put(ctx, s, new THREE.SphereGeometry(.24, 10, 8), trim, x, 2.62, z); }
  for (let a = 3; a < walk.len - 2; a += 2) for (const k of [-2.7, 2.7]) road.plants.push(['hedge', ...walk.at(a, k), .75]);
}
// Nehru Maidan: open ground with a railing round it, a marked oval and a cricket pitch.
function buildMaidan(ctx, road) {
  const t = road.site, D = p => road.base + clamp(road.locate(...p).d, 0, road.length), taken = (x, z) => road.buildings.some(b => inside(b.pts, x, z) || nearestOnLine(b.pts, x, z, true).d < 1), rail = paint('#d9d6cb', .7), iron = paint('#3f6a52', .5, .3), clear = (x, z) => road.locate(x, z).far > 11 && !taken(x, z) && !road.arms.some(q => nearestOnLine(q.pts, x, z).d < q.half + 1.2);
  const g = outward(t.maidan), edge = outward(t.common), front = edge.map((p, i) => { const q = edge[(i + 1) % edge.length]; return { i, len: Math.hypot(q[0] - p[0], q[1] - p[1]), far: road.locate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2).far }; }).filter(e => e.len > 40 && e.far > 11).sort((a, b) => a.far - b.far)[0];
  for (let i = 0; i < edge.length; i++) {
    const f = new Face(ctx, D(edge[i]), edge[i], edge[(i + 1) % edge.length]), mid = i === front?.i ? f.len / 2 : -99;
    for (let a = 0; a < f.len - .5; a += 6) { const b = Math.min(f.len, a + 6); if (Math.abs((a + b) / 2 - mid) < 7 || ![a, (a + b) / 2, b].every(k => clear(...f.at(k, 0)))) continue; f.s = D(f.at(a, 0)); f.box(rail, a, b, 0, .45, -.12, .12).box(rail, a, b, .45, .52, -.17, .17).box(rail, a - .14, a + .14, 0, 1.5, -.15, .15).box(rail, a - .18, a + .18, 1.5, 1.58, -.19, .19).box(iron, a, b, 1.32, 1.37, -.03, .03).box(iron, a, b, .72, .77, -.03, .03); for (let k = a + .5; k < b - .2; k += .5) f.box(iron, k - .014, k + .014, .52, 1.46, -.014, .014); f.solid(a, b, -.15, .15); }
    if (mid < 0) continue; const [x, z] = f.at(mid, 0), l = road.locate(x, z), o = f.nx * (l.x - x) + f.nz * (l.z - z) > 0 ? f : new Face(ctx, f.s, edge[(i + 1) % edge.length], edge[i]); o.s = D([x, z]);
    for (const a of [mid - 4.6, mid + 4.6]) o.box(rail, a - .35, a + .35, 0, 4.6, -.35, .35).box(stone(), a - .42, a + .42, 0, .5, -.42, .42).box(rail, a - .45, a + .45, 4.6, 4.75, -.45, .45).solid(a - .35, a + .35, -.35, .35); o.box(rail, mid - 4.3, mid + 4.3, 2.95, 4.5, -.12, .12).pic(signMaterial({ kn: 'ನೆಹರು ಮೈದಾನ', en: 'NEHRU MAIDAN', bg: '#1d5a3a', fg: '#fff', accent: '#fff', w: 8, h: 1.35 }), mid - 4, mid + 4, 3.05, 4.4, .14);
  }
  g.forEach((p, i) => { const f = new Face(ctx, D(p), p, g[(i + 1) % g.length]); for (let a = 0; a < f.len; a += 3) if (clear(...f.at(a, 0))) f.box(rail, a, Math.min(f.len, a + 2.8), 0, .16, -.07, .07); });
  const s = D(g[0]), [x, z] = middle(g); put(ctx, s, new THREE.BoxGeometry(3, .03, 20), paint('#b59a6c', .95), x, 0, z, -.25); for (const k of [-9.4, 9.4]) for (const o of [-.23, 0, .23]) put(ctx, s, new THREE.CylinderGeometry(.03, .03, .75, 6), rail, x + o * Math.cos(.25) - Math.sin(.25) * k, .38, z + o * Math.sin(.25) + Math.cos(.25) * k);
}
function buildMangala(ctx, road) {
  const t = road.site, D = p => road.base + clamp(road.locate(...p).d, 0, road.length); buildTower(ctx, road, road.circles.find(c => c.name === 'tower')); if (t.hall) buildTownHall(ctx, road); if (t.maidan.length) buildMaidan(ctx, road);
  // Fiza by Nexus: the mall's large mapped outline behind the road, glass and pale panels, with its name high up on every long side.
  if (t.mall) { const o = outward(t.mall), s = D(o[0]), panel = painted('#d8d5cd', 9), glass = drawn(256, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#5f7f8c'); g.addColorStop(1, '#2f4650'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.strokeStyle = '#c4ccce'; c.lineWidth = 4; for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64, h); c.moveTo(0, i * 64); c.lineTo(w, i * 64); c.stroke(); } }, { repeat: true }), name = signMaterial({ en: 'FIZA by Nexus', bg: '#7c1f4e', fg: '#ffffff', w: 16, h: 3 });
    o.forEach((p, i) => { const f = new Face(ctx, s, p, o[(i + 1) % o.length]), L = f.len; f.pic(panel, 0, L, 0, 19, 0, 10); if (L > 14) { f.pic(glass, L * .12, L * .88, 1, 12.4, .06, 6).box(panel, 0, L, 12.6, 13.2, 0, .7); if (L > 34) f.pic(name, L / 2 - 8, L / 2 + 8, 14.6, 17.6, .1); } }); roof(ctx, s, o, 19, flat('#a5a29a')); ctx.colliders.push({ pts: o }); }
  // Mangaladevi Temple: tiled halls on the mapped outlines, columns along the front, a two-storey gateway, flag mast and lamp pillar in the forecourt.
  const { p, q, len } = t.front, tx = (q[0] - p[0]) / len, tz = (q[1] - p[1]) / len, nx = -tz, nz = tx, s = D(p), mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], gx = mid[0] + nx * 9.4, gz = mid[1] + nz * 9.4;
  for (const [i, pts] of t.halls.entries()) { const main = Math.abs(middle(pts)[0] - middle(t.main)[0]) < 1; buildHall(ctx, road, pts, { h: 4.4 + (i % 2) * .4, rise: 3.2, wall: i ? '#d8c7a4' : '#e2cf9f', keep: main ? .3 : 0, columns: main ? 3.1 : 0, temple: true, to: main ? mid : null }); }
  buildGateway(ctx, s, gx, gz, tx, tz, { half: 4, deep: 1.9, h: 4.8, y: road.level });
  const board = new Face(ctx, s, [gx - tx * 4 + nx * 2, gz - tz * 4 + nz * 2], [gx + tx * 4 + nx * 2, gz + tz * 4 + nz * 2]); board.pic(signMaterial({ kn: 'ಶ್ರೀ ಮಂಗಳಾದೇವಿ ದೇವಸ್ಥಾನ', en: 'Shree Mangaladevi Temple', bg: '#7a1712', fg: '#ffe9a8', accent: '#ffd45e', w: 4.6, h: 1.1 }), 1.7, 6.3, 3.6, 4.7, 1).box(gold(), 1.62, 6.38, 3.52, 4.78, .9, .98);
  buildPillar(ctx, s, mid[0] + tx * 7 + nx * 8, mid[1] + tz * 7 + nz * 8, 7.5); buildMast(ctx, s, mid[0] - tx * 6.4 + nx * 6, mid[1] - tz * 6.4 + nz * 6, 9);
}
// Kadri Manjunath Temple: shrine and porch on the mapped outlines, stepped copper-coloured roofs, gateway, flag mast, lamp pillar, and low walls round the yard down to the ponds.
function buildKadri(ctx, road) {
  const t = road.site, s = road.base + road.length; if (!t.shrine) return; const copper = paint('#8a5a34', .5, .35);
  buildHall(ctx, road, t.shrine, { h: 4.6, rise: 2.6, wall: '#e6d7b2', temple: true, to: [1655, -523] }); const o = outward(t.shrine), cx = (Math.min(...o.map(p => p[0])) + Math.max(...o.map(p => p[0]))) / 2, cz = (Math.min(...o.map(p => p[1])) + Math.max(...o.map(p => p[1]))) / 2, upper = outward(rect(cx, cz, 1, 0, 4.4, 4.4)), wall = painted('#e6d7b2', 12);
  upper.forEach((q, i) => { const f = new Face(ctx, s, q, upper[(i + 1) % 4]); f.pic(wall, 0, 8.8, 5, 9.4, 0, 5).box(trimmed(), 0, 8.8, 9.1, 9.4, 0, .2); for (let a = 1.1; a < 8; a += 2.2) f.pic(lattice(), a - .7, a + .7, 7.6, 8.9, .04, 1.4).box(trimmed(), a - .85, a + .85, 7.45, 7.6, 0, .16); }); lantern(ctx, s, cap(ctx, s, upper, 9.4, 1.7, 1.2, copper, .5), 11.1, .8, 2.2, copper);
  if (t.porch) buildHall(ctx, road, t.porch, { h: 3.9, rise: 1.7, wall: '#dcc9a0', keep: .4, columns: 2.9, temple: true, to: [1648, -515] });
  const [x, z] = [1652, -489]; buildGateway(ctx, s, x, z, 1, 0, { half: 4.4, deep: 2, h: 4.9 }); new Face(ctx, s, [x - 4.4, z + 2], [x + 4.4, z + 2]).pic(signMaterial({ kn: 'ಶ್ರೀ ಕದ್ರಿ ಮಂಜುನಾಥ ದೇವಸ್ಥಾನ', en: 'Shree Kadri Manjunath Temple', bg: '#7a1712', fg: '#ffe9a8', accent: '#ffd45e', w: 5, h: 1.1 }), 1.9, 6.9, 3.7, 4.8, 1).box(gold(), 1.82, 6.98, 3.62, 4.88, .9, .98); buildPillar(ctx, s, 1663, -492, 8); buildMast(ctx, s, 1652, -503, 10);
  const run = (...p) => { for (let i = 1; i < p.length; i++) lowWall(ctx, s, p[i - 1], p[i]); };
  run([1639.5, -462], [1630, -462], [1630, -514.4], [1639.6, -514.4]); run([1663, -462], [1694, -462], [1694, -556], [1688.6, -556]); run([1657, -514.4], [1674.5, -514.4], [1674.5, -556], [1676.4, -556]);
  // Two shallow steps lead on to the ponds, between small posts.
  for (const [k, y] of [[0, .1], [.7, .06]]) put(ctx, s, new THREE.BoxGeometry(12, y * 2, .7), stone(), 1682.5, 0, -556.2 - k); for (const X of [1677.4, 1687.6]) { put(ctx, s, new THREE.CylinderGeometry(.16, .22, 1.5, 8), stone(), X, .75, -555); finial(ctx, s, X, 1.5, -555, .5); ctx.colliders.push({ x: X, z: -555, r: .25 }); }
}
// Car Street: the temple beside Temple Square. Its two halls are mapped; gateway, flag mast and lamp pillar are placed by eye.
function buildCarStreet(ctx, road) {
  for (const b of road.temples) { const main = /923678733/.test(b.id); buildHall(ctx, road, b.pts, { h: main ? 5.2 : 4.4, rise: main ? 3.6 : 2.8, wall: main ? '#e2cf9f' : '#d8c7a4', keep: main ? .3 : 0, columns: main ? 3.1 : 0, temple: true, to: main ? [-286.4, 1208] : null }); if (!main) continue;
    const x = -286.4, z = 1217.6, s = road.base + road.locate(x, z).d; buildGateway(ctx, s, x, z, 1, 0, { half: 4, deep: 1.7, h: 4.8 });
    new Face(ctx, s, [x + 4, z - 1.8], [x - 4, z - 1.8]).pic(signMaterial({ kn: 'ಶ್ರೀ ವೆಂಕಟರಮಣ ದೇವಸ್ಥಾನ', en: 'Shree Venkataramana Temple', bg: '#7a1712', fg: '#ffe9a8', accent: '#ffd45e', w: 4.6, h: 1.1 }), 1.7, 6.3, 3.6, 4.7, .35).box(gold(), 1.62, 6.38, 3.52, 4.78, .2, .33); buildMast(ctx, s, x - 7.5, z + 2.5, 9); buildPillar(ctx, s, x + 7.5, z + 2.5, 7); }
}
// Name boards on mapped buildings that carry a name.
const NAMES = { 'Canara High School Urwa': ['ಕೆನರಾ ಹೈಸ್ಕೂಲ್ ಉರ್ವ', '#1f4f8a'], 'B.E.M School': ['ಬಿ.ಇ.ಎಂ. ಶಾಲೆ', '#6d2020'], 'The Ocean Pearl': ['ದಿ ಓಷನ್ ಪರ್ಲ್', '#14323f'], 'Unity Hospital': ['ಯೂನಿಟಿ ಆಸ್ಪತ್ರೆ', '#0f5c7a'], 'Regional Transport Office': ['ಪ್ರಾದೇಶಿಕ ಸಾರಿಗೆ ಕಚೇರಿ', '#1f4f8a'], 'Rama Laxminarayan Convention Centre': ['', '#6d2020'] };
function buildNames(ctx, road) {
  for (const b of road.buildings) { if (!b.name || /^Upcoming/.test(b.name)) continue; const o = outward(b.pts), e = o.map((p, i) => { const q = o[(i + 1) % o.length], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], l = road.locate(...m), f = new Face(ctx, road.base + l.d, p, q); return { f, far: l.far, faces: (f.nx * (l.x - m[0]) + f.nz * (l.z - m[1])) / (l.far || 1) }; }).filter(q => q.f.len > 5 && q.faces > .5).sort((p, q) => p.far - q.far)[0]; if (!e) continue;
    const [kn, bg] = NAMES[b.name] || ['', '#33383c'], w = Math.min(8, e.f.len - .8), m = e.f.len / 2; e.f.pic(signMaterial({ kn, en: b.name, bg, fg: '#fff', accent: '#fff', w, h: 1.3 }), m - w / 2, m + w / 2, 3.6, 4.9, 1.32).box(flat(bg), m - w / 2, m + w / 2, 3.6, 4.9, 1.1, 1.3); }
}
export function build(ctx) { for (const road of ctx.more) { dress(ctx, road); buildNames(ctx, road); if (road.name === 'mangala') buildMangala(ctx, road); if (road.name === 'kadri') buildKadri(ctx, road); } for (const road of ctx.town) { buildNames(ctx, road); if (road.temples.length) buildCarStreet(ctx, road); } }
