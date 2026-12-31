// The full map: choose a place from the list or click a road, and the car is put there.
// [name, road, metres along it]. Road 'route' is KRR Road and MG Road together, where 0 is PVS Circle.
const KN = {
  'PVS Circle': 'ಪಿ.ವಿ.ಎಸ್. ವೃತ್ತ', 'Empire Mall': 'ಎಂಪೈರ್ ಮಾಲ್', Ballalbagh: 'ಬಲ್ಲಾಳ್‌ಬಾಗ್', 'Hotel Janatha Deluxe': 'ಹೋಟೆಲ್ ಜನತಾ ಡಿಲಕ್ಸ್', Lalbagh: 'ಲಾಲ್‌ಬಾಗ್', Ladyhill: 'ಲೇಡಿಹಿಲ್', 'Bunts Hostel': 'ಬಂಟ್ಸ್ ಹಾಸ್ಟೆಲ್',
  'Pumpwell flyover': 'ಪಂಪ್‌ವೆಲ್ ಮೇಲ್ಸೇತುವೆ', 'Pumpwell Circle': 'ಪಂಪ್‌ವೆಲ್ ವೃತ್ತ', Kapikad: 'ಕಾಪಿಕಾಡ್', 'Anegundi Road': 'ಆನೆಗುಂಡಿ ರಸ್ತೆ', Kuntikan: 'ಕುಂಟಿಕಾನ', 'Kuntikan flyover': 'ಕುಂಟಿಕಾನ ಮೇಲ್ಸೇತುವೆ', 'Kottara flyover': 'ಕೊಟ್ಟಾರ ಮೇಲ್ಸೇತುವೆ', Kulur: 'ಕೂಳೂರು', 'City Centre mall': 'ಸಿಟಿ ಸೆಂಟರ್ ಮಾಲ್', Hampankatta: 'ಹಂಪನಕಟ್ಟೆ', 'Milagres Church': 'ಮಿಲಾಗ್ರಿಸ್ ಚರ್ಚ್', 'Clock Tower': 'ಗಡಿಯಾರ ಗೋಪುರ', 'State Bank': 'ಸ್ಟೇಟ್ ಬ್ಯಾಂಕ್', 'Light House Hill': 'ಲೈಟ್ ಹೌಸ್ ಹಿಲ್', 'Jyoti Circle': 'ಜ್ಯೋತಿ ವೃತ್ತ', 'L C Pai Road': 'ಎಲ್.ಸಿ. ಪೈ ರಸ್ತೆ',
  Urwa: 'ಉರ್ವ', Mannagudda: 'ಮಣ್ಣಗುಡ್ಡ', Alake: 'ಅಳಕೆ', 'Car Street Temple': 'ರಥಬೀದಿ ದೇವಸ್ಥಾನ', 'Bharath Mall': 'ಭಾರತ್ ಮಾಲ್', 'KSRTC bus stand': 'ಕೆ.ಎಸ್.ಆರ್.ಟಿ.ಸಿ. ಬಸ್ ನಿಲ್ದಾಣ', 'Circuit House': 'ಸರ್ಕ್ಯೂಟ್ ಹೌಸ್', KPT: 'ಕೆ.ಪಿ.ಟಿ.', Yeyyadi: 'ಯೆಯ್ಯಾಡಿ', 'Kadri Temple': 'ಕದ್ರಿ ದೇವಸ್ಥಾನ',
  'Mangaladevi Temple': 'ಮಂಗಳಾದೇವಿ ದೇವಸ್ಥಾನ', Kankanady: 'ಕಂಕನಾಡಿ', 'Unity Hospital': 'ಯೂನಿಟಿ ಆಸ್ಪತ್ರೆ', Kottara: 'ಕೊಟ್ಟಾರ', 'Kottara Chowki': 'ಕೊಟ್ಟಾರ ಚೌಕಿ', 'Kulur bridge': 'ಕೂಳೂರು ಸೇತುವೆ', Panambur: 'ಪಣಂಬೂರು', Baikampady: 'ಬೈಕಂಪಾಡಿ',
};
// A place with a pattern in place of a road is looked for in the names that the roads give themselves, and left out when no road has it.
const PLACES = [
  ['MG Road and KRR Road', [['PVS Circle', 'route', 40], ['Empire Mall', 'route', 400], ['Ballalbagh', 'route', 600], ['Hotel Janatha Deluxe', 'branch', 112], ['Lalbagh', 'route', 1062], ['Ladyhill', 'route', 1655], ['Bunts Hostel', 'route', -610]]],
  ['City centre', [['City Centre mall', 'ksr', 690], ['Hampankatta', 'ksr', 930], ['Milagres Church', 'ksr', 1275], ['Clock Tower', 'mangala', 312], ['State Bank', 'mangala', 985], ['Light House Hill', 'hill', 140], ['Jyoti Circle', 'balmatta', 400], ['L C Pai Road', /^L\.? ?C\.? Pai Road/i]]],
  ['Mannagudda and Car Street', [['Urwa', 'manna', 400], ['Mannagudda', 'manna', 700], ['Alake', 'manna', 1560], ['Car Street Temple', 'manna', 2375]]],
  ['Bejai and Kadri', [['Bharath Mall', 'bejai', 190], ['KSRTC bus stand', 'bejai', 300], ['Circuit House', 'yey', 1225], ['KPT', 'yey', 1480], ['Yeyyadi', 'yey', 1990], ['Kadri Temple', 'kadri', 825], ['Kapikad', 'kavoor', 640], ['Anegundi Road', 'anegundi', 300], ['Kuntikan', 'kuntikan', 230]]],
  ['South and north', [['Mangaladevi Temple', 'mangala', 2840], ['Kankanady', 'mangala', 5560], ['Unity Hospital', 'falnir', 865], ['Pumpwell flyover', 'pumpwell', 400], ['Pumpwell Circle', 'pumpwellwest', 385], ['Kottara', 'north', 850]]],
  ['NH 66', [['Kuntikan flyover', /^Kuntikan flyover/], ['Kottara flyover', /^Kottara flyover/], ['Kottara Chowki', /Kott?ara (Chowk|Cross|Circle)/i], ['Kulur', /^NH 66, Kulur/i], ['Kulur bridge', /(Kul(u|oo)r|Gurupura|Phalguni).*bridge/i], ['Panambur', /^Panambu?r/i], ['Baikampady', /^Baikampad[iy]/i]]],
];
const FONT = '500 12px Bahnschrift, "DIN Alternate", system-ui, sans-serif', icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const MORE = `<button type="button" class="mg-more" tabindex="-1" aria-hidden="true">More${icon('<path d="m6 9 6 6 6-6"/>')}</button>`;

// The places that exist in this build, in their groups: [[title, [{ name, kn, road, d, x, z }]]].
export function findPlaces(ctx) {
  const spoken = new Map(); // name a road gives itself -> { road, from, to }, only for roads that can hold a searched place
  for (const road of ctx.roads) if (road.title === 'L C Pai Road' || road.oss && road.oss !== 'jyoti') for (let d = road.first; d <= road.limit; d += 25) { const name = road.place(...road.at(d, 0))?.[0]; if (!name) continue; const known = spoken.get(name); if (known?.road === road) known.to = d; else if (!known) spoken.set(name, { road, from: d, to: d }); }
  const find = (road, d) => { if (road === 'route') return d >= ctx.route.start && { road, d }; if (road instanceof RegExp) { for (const [name, q] of spoken) if (road.test(name)) return { road: q.road, d: (q.from + q.to) / 2 }; return null; } const own = ctx.roads.find(r => r.name === road); return own && { road: own, d }; };
  return PLACES.map(([title, list]) => [title, list.map(([name, road, d]) => { const q = find(road, d); if (!q) return null; if (q.road === 'route') { const f = ctx.route.frame(q.d); [q.x, q.z] = [f.x, f.z]; } else [q.x, q.z] = q.road.at(q.d, 0); return { name, kn: KN[name], ...q }; }).filter(Boolean)]).filter(g => g[1].length);
}
// A line at the foot of a scrolling box that says there is more, as long as there is. A click moves on.
export function moreSign(box, sign) {
  const look = () => { const left = box.scrollHeight - box.clientHeight - box.scrollTop; sign.classList.toggle('on', left > 12); };
  box.addEventListener('scroll', look, { passive: true }); sign.addEventListener('click', () => box.scrollBy({ top: box.clientHeight * .7, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }));
  const watch = new ResizeObserver(look); for (const e of [box, ...box.children]) watch.observe(e); look();
}

// art: { blocks, sides, wide, line } in world metres. actions: { nearest(x, z), travel(road, d), close() }
export function createTravel(ctx, host, art, actions, groups = findPlaces(ctx)) {
  const places = ctx.travelStops = groups.flatMap(g => g[1]);
  const root = document.createElement('section'); root.className = 'mg-atlas'; root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Map');
  let n = 0; root.innerHTML = `<canvas aria-hidden="true"></canvas><div class="mg-spot" hidden></div><div class="mg-going" role="status" hidden></div>
    <div class="mg-list"><div class="mg-scroll"><h1>Go to</h1><p>Choose a place, or pick any road on the map.</p>${groups.map(([title, list]) => `<h2>${title}</h2><ul>${list.map(p => `<li><button type="button" data-place="${n++}">${p.name}</button></li>`).join('')}</ul>`).join('')}</div>${MORE}</div>
    <div class="mg-zoom"><button type="button" data-zoom="0" aria-label="Close the map" title="Close (M)">${icon('<path d="M6 6l12 12M18 6 6 18"/>')}</button><button type="button" data-zoom="1.6" aria-label="Zoom in" title="Zoom in">${icon('<path d="M12 6v12M6 12h12"/>')}</button><button type="button" data-zoom=".625" aria-label="Zoom out" title="Zoom out">${icon('<path d="M6 12h12"/>')}</button></div>
    <a class="mg-atlas-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>`;
  host.append(root);
  const canvas = root.querySelector('canvas'), brush = canvas.getContext('2d'), list = root.querySelector('.mg-list'), tip = root.querySelector('.mg-spot'), wait = root.querySelector('.mg-going'), scroll = root.querySelector('.mg-scroll'), zoomer = root.querySelector('.mg-zoom'), credit = root.querySelector('.mg-atlas-credit'); moreSign(scroll, root.querySelector('.mg-more'));
  const boxOf = lines => lines.flat().reduce((b, [x, z]) => [Math.min(b[0], x), Math.min(b[1], z), Math.max(b[2], x), Math.max(b[3], z)], [1e9, 1e9, -1e9, -1e9]);
  // The town fills the map when it opens. NH 66 runs kilometres further, so the whole world is only the limit for zoom and drag.
  const world = boxOf([art.line, ...art.wide, ...ctx.town.map(r => r.pts)]), town = boxOf([art.line, ...ctx.roads.filter(r => r.pts).map(r => r.pts)]);
  const view = { x: 0, z: 0, k: .2 }; let w = 0, h = 0, me = null, hot = null, asked = 0, least = .1, going = 0, trips = 0; const fingers = new Map(); let moved = 0;
  // The part of the screen the list leaves free.
  const free = () => { const wide = innerWidth > 720, r = list.getBoundingClientRect(); return wide ? [r.right + 24, 24, w - 72, h - 32] : [12, 36, w - 12, r.top - 12]; };
  const toScreen = (x, z) => { const [a, b, c, d] = free(); return [(x - view.x) * view.k + (a + c) / 2, (z - view.z) * view.k + (b + d) / 2]; }, toWorld = (x, y) => { const [a, b, c, d] = free(); return [(x - (a + c) / 2) / view.k + view.x, (y - (b + d) / 2) / view.k + view.z]; };
  const redraw = () => { asked ||= requestAnimationFrame(() => { asked = 0; if (!root.hidden) draw(); }); };
  const fits = b => { const [l, t, r, u] = free(); return Math.min((r - l) / (b[2] - b[0] + 160), (u - t) / (b[3] - b[1] + 160)); };
  function size() { w = innerWidth; h = innerHeight; const dpr = Math.min(2, devicePixelRatio || 1); canvas.width = w * dpr; canvas.height = h * dpr; brush.setTransform(dpr, 0, 0, dpr, 0, 0); least = Math.min(fits(world), fits(town)) * .9; }
  // The town, or on a small screen the part of it around the player. Out on NH 66 the player is the middle.
  function home() {
    view.k = Math.max(fits(town), .1); const [l, t, r, u] = free(), near = me.x > town[0] - 200 && me.x < town[2] + 200 && me.z > town[1] - 200 && me.z < town[3] + 200;
    const mid = (p, a, b, span) => !near ? p : span >= b - a ? (a + b) / 2 : Math.max(a + span / 2, Math.min(b - span / 2, p)); view.x = mid(me.x, town[0] - 80, town[2] + 80, (r - l) / view.k); view.z = mid(me.z, town[1] - 80, town[3] + 80, (u - t) / view.k);
  }
  const hold = () => { view.x = Math.max(world[0], Math.min(world[2], view.x)); view.z = Math.max(world[1], Math.min(world[3], view.z)); };
  function trace(pts) { brush.beginPath(); pts.forEach(([x, z], i) => i ? brush.lineTo(x, z) : brush.moveTo(x, z)); }
  function draw() {
    const k = view.k, [ox, oy] = toScreen(0, 0), [x0, z0] = toWorld(0, 0), [x1, z1] = toWorld(w, h), px = v => v / k;
    brush.clearRect(0, 0, w, h); brush.save(); brush.translate(ox, oy); brush.scale(k, k); brush.lineCap = brush.lineJoin = 'round';
    brush.fillStyle = '#3a3d3c'; brush.beginPath(); for (const b of art.blocks) { const [x, z] = b[0]; if (x < x0 - 60 || x > x1 + 60 || z < z0 - 60 || z > z1 + 60) continue; b.forEach((p, i) => i ? brush.lineTo(p[0], p[1]) : brush.moveTo(p[0], p[1])); brush.closePath(); } brush.fill();
    brush.strokeStyle = '#5d605e'; for (const r of art.sides) { brush.lineWidth = Math.max(r.width, px(1)); trace(r.pts); brush.stroke(); }
    brush.strokeStyle = '#a9a8a0'; for (const r of ctx.town) { brush.lineWidth = Math.max(10, px(2.5)); trace(r.line ||= r.pts.filter((_, i) => i % 8 === 0)); brush.stroke(); }
    brush.strokeStyle = '#d6d4ca'; brush.lineWidth = Math.max(16, px(3.5)); for (const r of [...art.wide, art.line]) { trace(r); brush.stroke(); }
    brush.restore(); brush.font = FONT; brush.textBaseline = 'middle';
    const over = [...zoomer.children, credit, list].map(e => { const q = e.getBoundingClientRect(); return [q.left - 6, q.top - 6, q.right + 6, q.bottom + 6]; });
    // Names that would lie over a control or another name are left out until there is room; the dot stays.
    const taken = places.map(p => { const [x, y] = toScreen(p.x, p.z); return [x - 5, y - 5, x + 5, y + 5]; }), covers = b => over.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]), clash = b => taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]), edge = free();
    const name = (p, force) => { const [x, y] = toScreen(p.x, p.z), len = brush.measureText(p.name).width; for (const [dx, dy] of [[10, 0], [-10 - len, 0], [-len / 2, -16], [-len / 2, 16]]) { const b = [x + dx - 3, y + dy - 8, x + dx + len + 3, y + dy + 8]; if (covers(b) || b[0] < Math.max(0, edge[0] - 16) || b[2] > w || b[1] < 0 || !force && clash(b)) continue; taken.push(b); brush.lineWidth = 4; brush.strokeStyle = '#232524'; brush.strokeText(p.name, x + dx, y + dy); brush.fillStyle = '#f0eee6'; brush.fillText(p.name, x + dx, y + dy); return; } };
    for (const p of places) { const [x, y] = toScreen(p.x, p.z), on = p === hot; brush.beginPath(); brush.arc(x, y, on ? 7 : 4.5, 0, 7); brush.fillStyle = on ? '#e3b126' : '#f0eee6'; brush.strokeStyle = '#232524'; brush.lineWidth = 2; brush.fill(); brush.stroke(); }
    if (hot?.name && places.includes(hot)) name(hot, true); for (const p of places) if (p !== hot) name(p);
    if (hot && !places.includes(hot)) { const [x, y] = toScreen(hot.x, hot.z); brush.beginPath(); brush.arc(x, y, 6, 0, 7); brush.fillStyle = '#e3b126'; brush.strokeStyle = '#232524'; brush.lineWidth = 2; brush.fill(); brush.stroke(); }
    if (me) { const [x, y] = toScreen(me.x, me.z); brush.save(); brush.translate(x, y); brush.rotate(Math.PI - me.yaw); brush.beginPath(); brush.moveTo(0, -12); brush.lineTo(8.5, 9); brush.lineTo(0, 4.5); brush.lineTo(-8.5, 9); brush.closePath(); brush.fillStyle = '#e3b126'; brush.strokeStyle = '#1c1e1e'; brush.lineWidth = 2.5; brush.stroke(); brush.fill(); brush.restore(); }
  }
  // What a click at this point means: a named place, or the nearest road within reach.
  function pick(x, y, reach = 14) {
    const near = places.map(p => { const [a, b] = toScreen(p.x, p.z); return [Math.hypot(a - x, b - y), p]; }).sort((a, b) => a[0] - b[0])[0]; if (near && near[0] < reach) return near[1];
    const q = actions.nearest(...toWorld(x, y)); return q && q.far * view.k < reach + 12 ? q : null;
  }
  function point(q, x, y) { hot = q; tip.hidden = !q || x === undefined; if (!tip.hidden) { tip.textContent = q.name; tip.style.transform = `translate(${Math.min(x + 14, w - tip.offsetWidth - 12)}px,${Math.max(12, y - 36)}px)`; } canvas.style.cursor = q ? 'pointer' : 'grab'; redraw(); }
  // A far place can take a few seconds to send to the graphics card, so the message is on screen before the work starts.
  // Streets that are not there yet are read first. Closing the map calls the trip off.
  async function go(q) {
    if (!q || going) return; const trip = going = ++trips; wait.textContent = `Going to ${q.name}`; wait.hidden = false; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    try { if (trip === going) await ctx.ensure?.(q.x, q.z); if (trip === going) { going = 0; actions.travel(q.road, q.d); } }
    catch (e) { console.warn('The streets there could not be read', e); if (trip === going) { going = 0; wait.textContent = `${q.name} could not be loaded. Try again.`; } }
  }
  function zoom(f, x, y) { const [a, b, c, d] = free(); x ??= (a + c) / 2; y ??= (b + d) / 2; const [wx, wz] = toWorld(x, y); view.k = Math.max(least, Math.min(2.5, view.k * f)); const [nx, nz] = toWorld(x, y); view.x += wx - nx; view.z += wz - nz; hold(); redraw(); }
  root.addEventListener('click', e => { const p = e.target.closest('[data-place]'), z = e.target.closest('[data-zoom]'); if (p) go(places[p.dataset.place]); if (z) +z.dataset.zoom ? zoom(+z.dataset.zoom) : actions.close(); });
  for (const t of ['pointerover', 'focusin']) list.addEventListener(t, e => { const p = e.target.closest('[data-place]'); point(p ? places[p.dataset.place] : null); });
  list.addEventListener('pointerleave', () => point(null));
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0015), e.clientX, e.clientY); }, { passive: false });
  // One finger or the mouse drags, two fingers zoom about the point between them. Only a press that stays in place picks a road.
  const drop = e => { const was = fingers.delete(e.pointerId); if (!fingers.size) canvas.style.cursor = 'grab'; return was; }, slack = e => e.pointerType === 'touch' ? 10 : 5;
  canvas.addEventListener('pointerdown', e => { if (e.button > 0) return; if (!fingers.size) moved = 0; else moved = 1e3; fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (e.pointerType === 'touch') point(null); try { canvas.setPointerCapture(e.pointerId); } catch {} });
  canvas.addEventListener('pointermove', e => {
    const f = fingers.get(e.pointerId); if (!f) { if (e.pointerType !== 'touch' && !fingers.size) point(pick(e.clientX, e.clientY), e.clientX, e.clientY); return; }
    const other = [...fingers.values()].find(q => q !== f), dx = e.clientX - f.x, dy = e.clientY - f.y;
    if (other) { const a = Math.hypot(f.x - other.x, f.y - other.y), b = Math.hypot(e.clientX - other.x, e.clientY - other.y), mx = (f.x + other.x) / 2, my = (f.y + other.y) / 2; view.x -= dx / 2 / view.k; view.z -= dy / 2 / view.k; f.x = e.clientX; f.y = e.clientY; if (a > 8 && b > 8) zoom(b / a, mx + dx / 2, my + dy / 2); return; }
    moved += Math.hypot(dx, dy); f.x = e.clientX; f.y = e.clientY; if (moved > slack(e)) { point(null); canvas.style.cursor = 'grabbing'; view.x -= dx / view.k; view.z -= dy / view.k; hold(); redraw(); }
  });
  canvas.addEventListener('pointerup', e => { if (drop(e) && !fingers.size && moved <= slack(e)) { const q = pick(e.clientX, e.clientY, e.pointerType === 'touch' ? 22 : 14); if (q) point(q); go(q); } }); for (const t of ['pointercancel', 'lostpointercapture']) canvas.addEventListener(t, drop); canvas.addEventListener('pointerleave', () => { if (!fingers.size) point(null); });
  addEventListener('resize', () => { if (!root.hidden) { size(); home(); redraw(); } });
  return { get isOpen() { return !root.hidden; }, places, toScreen, open(player) { me = { x: player.x, z: player.z, yaw: player.yaw }; hot = null; tip.hidden = wait.hidden = true; root.hidden = false; scroll.scrollTop = 0; fingers.clear(); size(); home(); draw(); list.querySelector('[data-place]').focus({ preventScroll: true }); }, close() { root.hidden = true; going = 0; fingers.clear(); } };
}
