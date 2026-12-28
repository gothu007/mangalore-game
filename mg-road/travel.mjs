// The full map: choose a place from the list or click a road, and the car is put there.
// [name, road, metres along it]. Road 'route' is KRR Road and MG Road together, where 0 is PVS Circle.
const PLACES = [
  ['MG Road and KRR Road', [['PVS Circle', 'route', 40], ['Empire Mall', 'route', 400], ['Ballalbagh', 'route', 600], ['Hotel Janatha Deluxe', 'branch', 112], ['Lalbagh', 'route', 1062], ['Ladyhill', 'route', 1655], ['Bunts Hostel', 'route', -610]]],
  ['City centre', [['City Centre mall', 'ksr', 690], ['Hampankatta', 'ksr', 930], ['Milagres Church', 'ksr', 1275], ['Clock Tower', 'mangala', 312], ['State Bank', 'mangala', 985], ['Light House Hill', 'hill', 140], ['Jyoti Circle', 'balmatta', 400]]],
  ['Mannagudda and Car Street', [['Urwa', 'manna', 400], ['Mannagudda', 'manna', 700], ['Alake', 'manna', 1560], ['Car Street Temple', 'manna', 2375]]],
  ['Bejai and Kadri', [['Bharath Mall', 'bejai', 190], ['KSRTC bus stand', 'bejai', 300], ['Circuit House', 'yey', 1225], ['KPT', 'yey', 1480], ['Yeyyadi', 'yey', 1990], ['Kadri Temple', 'kadri', 825]]],
  ['South and north', [['Mangaladevi Temple', 'mangala', 2840], ['Kankanady', 'mangala', 5560], ['Unity Hospital', 'falnir', 865], ['Kottara', 'north', 850]]],
];
const FONT = '500 12px Bahnschrift, "DIN Alternate", system-ui, sans-serif', icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

// art: { blocks, sides, wide, line } in world metres. actions: { nearest(x, z), travel(road, d), close() }
export function createTravel(ctx, host, art, actions) {
  const roadOf = name => name === 'route' ? 'route' : ctx.roads.find(r => r.name === name), spot = (road, d) => { if (road !== 'route') return road.at(d, 0); const f = ctx.route.frame(d); return [f.x, f.z]; };
  const groups = PLACES.map(([title, list]) => [title, list.map(([name, road, d]) => ({ name, road: roadOf(road), d })).filter(p => p.road && (p.road !== 'route' || p.d >= ctx.route.start))]).filter(g => g[1].length), places = groups.flatMap(g => g[1]);
  for (const p of places) [p.x, p.z] = spot(p.road, p.d);
  const root = document.createElement('section'); root.className = 'mg-atlas'; root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Map');
  let n = 0; root.innerHTML = `<canvas aria-hidden="true"></canvas><div class="mg-spot" hidden></div><div class="mg-going" role="status" hidden></div>
    <div class="mg-list"><h1>Go to</h1><p>Choose a place, or click any road on the map.</p>${groups.map(([title, list]) => `<h2>${title}</h2><ul>${list.map(p => `<li><button type="button" data-place="${n++}">${p.name}</button></li>`).join('')}</ul>`).join('')}</div>
    <div class="mg-zoom"><button type="button" data-zoom="0" aria-label="Close the map" title="Close (M)">${icon('<path d="M6 6l12 12M18 6 6 18"/>')}</button><button type="button" data-zoom="1.6" aria-label="Zoom in" title="Zoom in">${icon('<path d="M12 6v12M6 12h12"/>')}</button><button type="button" data-zoom=".625" aria-label="Zoom out" title="Zoom out">${icon('<path d="M6 12h12"/>')}</button></div>
    <a class="mg-atlas-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>`;
  host.append(root);
  const canvas = root.querySelector('canvas'), brush = canvas.getContext('2d'), list = root.querySelector('.mg-list'), tip = root.querySelector('.mg-spot'), wait = root.querySelector('.mg-going'), all = [art.line, ...art.wide, ...ctx.town.map(r => r.pts)].flat();
  const box = all.reduce((b, [x, z]) => [Math.min(b[0], x), Math.min(b[1], z), Math.max(b[2], x), Math.max(b[3], z)], [1e9, 1e9, -1e9, -1e9]);
  const view = { x: 0, z: 0, k: .2 }; let w = 0, h = 0, me = null, hot = null, asked = 0, fit = .2, drag = null;
  // The part of the screen the list leaves free.
  const free = () => { const wide = innerWidth > 720, r = list.getBoundingClientRect(); return wide ? [r.right + 24, 24, w - 72, h - 32] : [12, 36, w - 12, r.top - 12]; };
  const toScreen = (x, z) => { const [a, b, c, d] = free(); return [(x - view.x) * view.k + (a + c) / 2, (z - view.z) * view.k + (b + d) / 2]; }, toWorld = (x, y) => { const [a, b, c, d] = free(); return [(x - (a + c) / 2) / view.k + view.x, (y - (b + d) / 2) / view.k + view.z]; };
  const redraw = () => { asked ||= requestAnimationFrame(() => { asked = 0; if (!root.hidden) draw(); }); };
  function size() { w = innerWidth; h = innerHeight; const dpr = Math.min(2, devicePixelRatio || 1); canvas.width = w * dpr; canvas.height = h * dpr; brush.setTransform(dpr, 0, 0, dpr, 0, 0); const [a, b, c, d] = free(); fit = Math.min((c - a) / (box[2] - box[0] + 160), (d - b) / (box[3] - box[1] + 160)); }
  function whole() { view.x = (box[0] + box[2]) / 2; view.z = (box[1] + box[3]) / 2; view.k = fit; }
  function trace(pts) { brush.beginPath(); pts.forEach(([x, z], i) => i ? brush.lineTo(x, z) : brush.moveTo(x, z)); }
  function draw() {
    const k = view.k, [ox, oy] = toScreen(0, 0), [x0, z0] = toWorld(0, 0), [x1, z1] = toWorld(w, h), px = v => v / k;
    brush.clearRect(0, 0, w, h); brush.save(); brush.translate(ox, oy); brush.scale(k, k); brush.lineCap = brush.lineJoin = 'round';
    brush.fillStyle = '#3a3d3c'; brush.beginPath(); for (const b of art.blocks) { const [x, z] = b[0]; if (x < x0 - 60 || x > x1 + 60 || z < z0 - 60 || z > z1 + 60) continue; b.forEach((p, i) => i ? brush.lineTo(p[0], p[1]) : brush.moveTo(p[0], p[1])); brush.closePath(); } brush.fill();
    brush.strokeStyle = '#5d605e'; for (const r of art.sides) { brush.lineWidth = Math.max(r.width, px(1)); trace(r.pts); brush.stroke(); }
    brush.strokeStyle = '#a9a8a0'; for (const r of ctx.town) { brush.lineWidth = Math.max(10, px(2.5)); trace(r.line ||= r.pts.filter((_, i) => i % 8 === 0)); brush.stroke(); }
    brush.strokeStyle = '#d6d4ca'; brush.lineWidth = Math.max(16, px(3.5)); for (const r of [...art.wide, art.line]) { trace(r); brush.stroke(); }
    brush.restore(); brush.font = FONT; brush.textBaseline = 'middle';
    // Names that would lie over another one are left out until there is room; the dot stays.
    const taken = places.map(p => { const [x, y] = toScreen(p.x, p.z); return [x - 5, y - 5, x + 5, y + 5]; }), clash = b => taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]), edge = free();
    const name = (p, force) => { const [x, y] = toScreen(p.x, p.z), len = brush.measureText(p.name).width; for (const [dx, dy] of [[10, 0], [-10 - len, 0], [-len / 2, -16], [-len / 2, 16]]) { const b = [x + dx - 3, y + dy - 8, x + dx + len + 3, y + dy + 8]; if (!force && (clash(b) || b[0] < edge[0] - 16 || b[2] > w)) continue; taken.push(b); brush.lineWidth = 4; brush.strokeStyle = '#232524'; brush.strokeText(p.name, x + dx, y + dy); brush.fillStyle = '#f0eee6'; brush.fillText(p.name, x + dx, y + dy); return; } };
    for (const p of places) { const [x, y] = toScreen(p.x, p.z), on = p === hot; brush.beginPath(); brush.arc(x, y, on ? 7 : 4.5, 0, 7); brush.fillStyle = on ? '#e3b126' : '#f0eee6'; brush.strokeStyle = '#232524'; brush.lineWidth = 2; brush.fill(); brush.stroke(); }
    if (hot?.name && places.includes(hot)) name(hot, true); for (const p of places) if (p !== hot) name(p);
    if (hot && !places.includes(hot)) { const [x, y] = toScreen(hot.x, hot.z); brush.beginPath(); brush.arc(x, y, 6, 0, 7); brush.fillStyle = '#e3b126'; brush.strokeStyle = '#232524'; brush.lineWidth = 2; brush.fill(); brush.stroke(); }
    if (me) { const [x, y] = toScreen(me.x, me.z); brush.save(); brush.translate(x, y); brush.rotate(Math.PI - me.yaw); brush.beginPath(); brush.moveTo(0, -12); brush.lineTo(8.5, 9); brush.lineTo(0, 4.5); brush.lineTo(-8.5, 9); brush.closePath(); brush.fillStyle = '#e3b126'; brush.strokeStyle = '#1c1e1e'; brush.lineWidth = 2.5; brush.stroke(); brush.fill(); brush.restore(); }
  }
  // What a click at this point means: a named place, or the nearest road within reach.
  function pick(x, y) {
    const near = places.map(p => { const [a, b] = toScreen(p.x, p.z); return [Math.hypot(a - x, b - y), p]; }).sort((a, b) => a[0] - b[0])[0]; if (near && near[0] < 14) return near[1];
    const q = actions.nearest(...toWorld(x, y)); return q && q.far * view.k < 26 ? q : null;
  }
  function point(q, x, y) { hot = q; tip.hidden = !q || x === undefined; if (!tip.hidden) { tip.textContent = q.name; tip.style.transform = `translate(${Math.min(x + 14, w - tip.offsetWidth - 12)}px,${Math.max(12, y - 36)}px)`; } canvas.style.cursor = q ? 'pointer' : 'grab'; redraw(); }
  // A far place can take a few seconds to send to the graphics card, so the message is on screen before the work starts.
  let going = false;
  const go = q => { if (!q || going) return; going = true; wait.textContent = `Going to ${q.name}`; wait.hidden = false; const leave = () => { if (!going) return; going = false; if (!root.hidden) actions.travel(q.road, q.d); }; requestAnimationFrame(() => requestAnimationFrame(leave)); };
  function zoom(f, x, y) { const [a, b, c, d] = free(); x ??= (a + c) / 2; y ??= (b + d) / 2; const [wx, wz] = toWorld(x, y); view.k = Math.max(fit * .8, Math.min(2.5, view.k * f)); const [nx, nz] = toWorld(x, y); view.x += wx - nx; view.z += wz - nz; redraw(); }
  root.addEventListener('click', e => { const p = e.target.closest('[data-place]'), z = e.target.closest('[data-zoom]'); if (p) go(places[p.dataset.place]); if (z) +z.dataset.zoom ? zoom(+z.dataset.zoom) : actions.close(); });
  for (const t of ['pointerover', 'focusin']) list.addEventListener(t, e => { const p = e.target.closest('[data-place]'); point(p ? places[p.dataset.place] : null); });
  list.addEventListener('pointerleave', () => point(null));
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0015), e.clientX, e.clientY); }, { passive: false });
  canvas.addEventListener('pointerdown', e => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 }; try { canvas.setPointerCapture(e.pointerId); } catch {} });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return point(pick(e.clientX, e.clientY), e.clientX, e.clientY); if (e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.hypot(dx, dy); drag.x = e.clientX; drag.y = e.clientY; if (drag.moved > 5) { point(null); canvas.style.cursor = 'grabbing'; view.x -= dx / view.k; view.z -= dy / view.k; redraw(); }
  });
  canvas.addEventListener('pointerup', e => { const d = drag; drag = null; if (d && d.moved <= 5) go(pick(e.clientX, e.clientY)); }); canvas.addEventListener('pointercancel', () => { drag = null; }); canvas.addEventListener('pointerleave', () => point(null));
  addEventListener('resize', () => { if (!root.hidden) { size(); whole(); redraw(); } });
  return { get isOpen() { return !root.hidden; }, places, toScreen, open(player) { me = { x: player.x, z: player.z, yaw: player.yaw }; hot = null; tip.hidden = wait.hidden = true; root.hidden = false; list.scrollTop = 0; size(); whole(); draw(); list.querySelector('button').focus({ preventScroll: true }); }, close() { root.hidden = true; } };
}
