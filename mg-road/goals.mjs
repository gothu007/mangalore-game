// Optional things to do: landmarks visited on the road, and auto-rickshaw fares. Free roam stays the default; nothing here starts by itself.
import { THREE, mergeGeometries } from './core.mjs';

const KEY = 'mg-road-goals-v1', NEAR = 40, EARN = 150, JUMP = 40; // metres: reach of a place, drive needed after the map, a move in one frame that can only be the map
const STOP = 14, SLOW = 1.5, AWAY = 30, STEP = 8, PACE = 22 / 3.6; // fares: metres and m/s that count as stopped at the kerb, seconds allowed out of the auto
const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONS = { fold: icon('<path d="m6 15 6-6 6 6"/>'), arrow: icon('<path d="M12 3 19 20l-7-4-7 4z"/>'), done: icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>'), close: icon('<path d="M6 6l12 12M18 6 6 18"/>') };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), far = m => m < 995 ? `${Math.max(10, Math.round(m / 10) * 10)}\u00a0m` : `${(m / 1000).toFixed(1)}\u00a0km`, clock = s => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;
const escapeHtml = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function load() {
  let old = null; try { old = JSON.parse(localStorage.getItem(KEY)); } catch {}
  const n = v => Number.isFinite(v) && v > 0 ? Math.round(v) : 0; return { visited: Array.isArray(old?.visited) ? old.visited.filter(v => typeof v === 'string') : [], fares: n(old?.fares), earned: n(old?.earned), folded: old?.folded === true };
}

// All roads as one net of points about 8 m apart, so a trip has the length of the real drive and the arrow follows the streets.
function createNet(ctx) {
  const lines = [{ from: ctx.route.start, to: ctx.route.end, at: (d, u) => { const f = ctx.route.frame(d); return [f.x + f.nx * u, f.z + f.nz * u]; } }, ...ctx.roads.map(r => ({ from: r.town ? r.front : 0, to: r.town ? r.back : r.length ?? r.limit, at: r.at, road: r }))];
  const X = [], Z = [], L = [], D = [], links = [], cells = new Map(), join = (a, b, w) => { links[a].push(b, w); links[b].push(a, w); }, cell = (x, z) => Math.floor(x / 64) * 100003 + Math.floor(z / 64);
  lines.forEach((line, l) => { const n = Math.max(1, Math.round((line.to - line.from) / STEP)); for (let i = 0; i <= n; i++) { const d = line.from + (line.to - line.from) * i / n, [x, z] = line.at(d, 0), k = X.length; X.push(x); Z.push(z); L.push(l); D.push(d); links.push([]); if (i) join(k - 1, k, Math.hypot(x - X[k - 1], z - Z[k - 1])); const c = cell(x, z); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(k); } });
  // Roads meet where their lines come within a carriageway of each other. The end of a line may stop a little short of the road it joins.
  for (let i = 0; i < X.length; i++) {
    const end = L[i - 1] !== L[i] || L[i + 1] !== L[i], reach = end ? 48 : 14, best = new Map();
    for (const dx of [-64, 0, 64]) for (const dz of [-64, 0, 64]) for (const j of cells.get(cell(X[i] + dx, Z[i] + dz)) || []) { if (L[j] === L[i]) continue; const w = Math.hypot(X[j] - X[i], Z[j] - Z[i]); if (w < reach && w < (best.get(L[j])?.[1] ?? 1e9)) best.set(L[j], [j, w]); }
    for (const [j, w] of best.values()) join(i, j, w);
  }
  return {
    X, Z, L, D, lines, count: ctx.roads.length,
    nearest(x, z) { let hit = 0, best = 1e18; for (let i = 0; i < X.length; i++) { const q = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (q < best) { best = q; hit = i; } } return hit; },
    // Metres to this point from every other one, and the next point on the way.
    towards(goal) {
      const dist = new Float64Array(X.length).fill(Infinity), next = new Int32Array(X.length).fill(-1), shelves = [[goal]]; dist[goal] = 0; // points wait on shelves of 4 m, nearest shelf first
      for (let q = 0; q < shelves.length; q++) for (const i of shelves[q] || []) { if (Math.floor(dist[i] / 4) < q) continue; const o = links[i]; for (let k = 0; k < o.length; k += 2) { const j = o[k], w = dist[i] + o[k + 1]; if (w < dist[j] - .01) { dist[j] = w; next[j] = i; (shelves[Math.floor(w / 4)] ||= []).push(j); } } }
      return { goal, dist, next };
    },
  };
}

// A post in kerb paint, and the same post with the waiting passenger. Plain painted surfaces, one mesh for both.
function createMarker(scene) {
  const tint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const post = [...Array.from({ length: 8 }, (_, i) => tint(new THREE.CylinderGeometry(.06, .06, .4, 8).translate(0, .2 + i * .4, 0), i % 2 ? '#d2a324' : '#1b1c1c')), tint(new THREE.CylinderGeometry(.36, .36, .05, 20).rotateX(Math.PI / 2).translate(0, 3.5, 0), '#d2a324'), tint(new THREE.CylinderGeometry(.2, .2, .07, 16).rotateX(Math.PI / 2).translate(0, 3.5, 0), '#1b1c1c')];
  // +z faces the road. The right arm is raised to stop an auto.
  const limb = (r0, r1, a, b, hex) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), g = new THREE.CylinderGeometry(r1, r0, p.distanceTo(q), 8); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize())); p.add(q).multiplyScalar(.5); return tint(g.translate(p.x, p.y, p.z), hex); };
  const ball = (r, x, y, z, hex, sy = 1) => tint(new THREE.SphereGeometry(r, 12, 9).scale(1, sy, 1).translate(x, y, z), hex), box = (w, h, d, x, y, z, hex) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex), SKIN = '#8a5a3c', SHIRT = '#a9553c', CLOTH = '#39424d';
  const person = [limb(.06, .08, [.09, .06, 0], [.09, .86, 0], CLOTH), limb(.06, .08, [-.09, .06, 0], [-.09, .86, 0], CLOTH), tint(new THREE.CylinderGeometry(.2, .155, .58, 12).scale(1, 1, .6).translate(0, 1.13, 0), SHIRT), ball(.2, 0, 1.4, 0, SHIRT, .35), limb(.05, .05, [0, 1.42, 0], [0, 1.54, 0], SKIN), ball(.105, 0, 1.63, .01, SKIN, 1.15), ball(.112, 0, 1.665, -.02, '#17120f', .95),
    limb(.055, .045, [.21, 1.4, 0], [.25, 1.1, .02], SHIRT), limb(.04, .032, [.25, 1.1, .02], [.26, .82, .1], SKIN), limb(.055, .045, [-.2, 1.4, 0], [-.36, 1.26, .22], SHIRT), limb(.04, .032, [-.36, 1.26, .22], [-.42, 1.44, .44], SKIN), box(.09, .3, .34, .32, .66, .1, '#7d7a6c'), box(.1, .07, .24, .09, .035, .05, '#231d19'), box(.1, .07, .24, -.09, .035, .05, '#231d19')];
  const drop = mergeGeometries(post), wait = mergeGeometries([...post.map(g => g.clone().translate(.75, 0, -.1)), ...person]), mesh = new THREE.Mesh(drop, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }));
  mesh.name = 'fare marker'; mesh.visible = false; mesh.receiveShadow = true; scene.add(mesh); // no shadow of its own, so it stays one draw call
  return { mesh, show(spot, passenger) { mesh.visible = !!spot; if (!spot) return; mesh.geometry = passenger ? wait : drop; mesh.position.set(spot.x, spot.y, spot.z); mesh.rotation.y = spot.yaw; } };
}

export function build(ctx) {
  const drive = ctx.drive, player = ctx.player, host = document.getElementById('hud'), saved = load(); if (!drive || !player || !host) return;
  if (!document.querySelector('link[data-goals]')) { const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('./goals.css', import.meta.url).href; css.dataset.goals = ''; document.head.append(css); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch {} }; // blocked storage: the list lasts until the page is closed
  const stops = () => ctx.travelStops || [], seen = p => saved.visited.includes(p.name), count = () => stops().reduce((n, p) => n + seen(p), 0), marker = createMarker(ctx.scene), touching = () => ctx.touching ?? host.classList.contains('touch');
  let net = null; const roads = () => net && net.count === ctx.roads.length ? net : net = createNet(ctx);

  // ---- state
  let phase = 'idle', fare = null, inAuto = false, driven = 0, last = { x: player.x, z: player.z }, tick = 0, said = null, way = null, lastBumps = 0, bumpWait = 0, close = null;

  // ---- the element under the place name, and the list
  const root = document.createElement('section'); root.className = 'mg-goals'; root.hidden = true; root.setAttribute('aria-label', 'Things to do');
  root.innerHTML = `<div class="mg-goals-top"><button type="button" class="mg-goals-line" data-goal="list" aria-haspopup="dialog"><i hidden>${ICONS.arrow}</i><b></b><span></span></button><button type="button" class="mg-goals-fold" data-goal="fold">${ICONS.fold}</button></div><div class="mg-goals-more"><div class="mg-goals-text" role="status"></div><div class="mg-goals-do"></div></div>`;
  const panel = document.createElement('section'); panel.className = 'mg-goals-list'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Explore Mangaluru'); host.append(root, panel);
  const $ = q => root.querySelector(q), el = { arrow: $('i'), main: $('b'), side: $('span'), line: $('.mg-goals-line'), fold: $('.mg-goals-fold'), text: $('.mg-goals-text'), acts: $('.mg-goals-do') }, put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const button = (goal, label, key, cls = '') => `<button type="button" data-goal="${goal}"${cls && ` class="${cls}"`}>${label}${key && !touching() ? `<kbd>${key}</kbd>` : ''}</button>`;
  let acts = '', lines = '';
  function show() {
    const moving = phase === 'pickup' || phase === 'ride'; root.classList.toggle('folded', saved.folded); root.classList.toggle('asking', phase === 'offer'); el.fold.setAttribute('aria-expanded', !saved.folded); el.fold.title = saved.folded ? 'Show more' : 'Show less'; el.fold.setAttribute('aria-label', el.fold.title);
    el.arrow.hidden = !moving; if (moving) { put(el.main, way ? far(way.left) : ''); put(el.side, phase === 'ride' ? `${clock(fare.time)} left` : 'to go'); } else { put(el.main, `${count()} of ${stops().length}`); put(el.side, 'places'); }
    const text = [];
    if (moving && !inAuto) text.push(`Get back in the auto within ${Math.ceil(fare.away)} s`);
    else if (phase === 'offer') text.push(`${fare.from.name} to ${fare.to.name}`, `${far(fare.length)} in ${clock(fare.limit)}, ₹${fare.pay} and a tip`);
    else if (phase === 'pickup') text.push(way?.left < STOP * 2 ? 'Stop beside the passenger' : `Passenger at ${fare.from.name}`);
    else if (phase === 'ride') text.push(way?.left < STOP * 2 ? 'Stop by the post' : `Drive to ${fare.to.name}`);
    else if (said) text.push(said.text);
    else if (close && !inAuto) text.push(`Near you: ${close.name}, ${far(close.m)}`);
    const live = moving && !inAuto || phase === 'idle' && !said ? 'off' : 'polite'; if (live !== el.text.getAttribute('aria-live')) el.text.setAttribute('aria-live', live); // lines that count down are not read out each time
    const html = text.map(t => `<p>${escapeHtml(t)}</p>`).join(''); if (html !== lines) el.text.innerHTML = lines = html;
    const next = phase === 'offer' ? button('take', 'Take it', 'F', 'main') + button('cancel', 'Not now', 'X') : moving ? button('cancel', 'Cancel fare', 'X') : inAuto ? button('offer', 'Take a fare', 'F') : ''; if (next !== acts) el.acts.innerHTML = acts = next;
  }
  const say = text => { said = { text, left: 8 }; if (saved.folded) ctx.notice?.(text); };

  // ---- fares
  // Where a person can stand at the kerb, close to d metres along the road. side -1 is the left going forward.
  function kerb(line, d, side) {
    const ground = ctx.groundAt, r = line.road, stand = r?.town ? r.half(d) + .6 : 9.2, face = (x, z, at) => { const [cx, cz] = line.at(at, 0); return { x, z, y: ground(x, z), yaw: Math.atan2(cx - x, cz - z) }; };
    for (const o of [6, -6, 12, -12, 0, 18, -18, 26, -26]) {
      const at = clamp(d + o, line.from + 4, line.to - 4); let u = 0; const y = v => ground(...line.at(at, side * v));
      for (let v = 3; v < 11 && !u; v += .25) if (y(v + .25) - y(v) > .07) u = v + .7;
      for (const v of [u || stand, stand - 1.2, 5]) { const [x, z] = line.at(at, side * v); let ok = !(drive.world.outside(x, z, ctx.spine.locate(x, z))?.d > 0); drive.world.statics(x, z, .4, () => { ok = false; }, true); if (ok && !(ctx.traffic || []).some(t => t.parked && !t.taken && Math.hypot(t.x - x, t.z - z) < t.length / 2 + .7)) return face(x, z, at); }
    }
    return face(...line.at(d, side * 5), d);
  }
  // The kerb on the left of a driver who comes from point i.
  function arrive(tree, i) { const n = roads(); let j = i, before = -1; while (j !== tree.goal && j >= 0) { before = j; j = tree.next[j]; } const g = tree.goal, line = n.lines[n.L[g]]; return kerb(line, n.D[g], before >= 0 && n.L[before] === n.L[g] && n.D[before] > n.D[g] ? 1 : -1); }
  const pick = list => list[Math.floor(Math.random() * list.length)];
  function offer() {
    if (phase === 'pickup' || phase === 'ride' || !inAuto) return false; const n = roads(), here = n.nearest(player.x, player.z), mine = n.towards(here), all = stops().map(p => ({ p, i: n.nearest(p.x, p.z) })).filter(q => Number.isFinite(mine.dist[q.i])).sort((a, b) => mine.dist[a.i] - mine.dist[b.i]);
    let from = all.filter(q => mine.dist[q.i] > 30 && mine.dist[q.i] < 900 && q.p !== fare?.from); if (!from.length) from = all.filter(q => mine.dist[q.i] > 30).slice(0, 3); if (!from.length) return false;
    const a = pick(from), tree = n.towards(a.i), open = all.filter(q => q !== a && q.p !== fare?.to && tree.dist[q.i] > 500), short = open.filter(q => tree.dist[q.i] < 3500), b = pick(short.length ? short : open); if (!b) return false;
    const length = tree.dist[b.i], pay = Math.round(40 + Math.max(0, length / 1000 - 1.5) * 20); // 40 rupees for the first 1.5 km, then 20 for each km
    fare = { from: a.p, to: b.p, goal: b.i, tree, spot: arrive(tree, here), reach: tree.dist[here], length, pay, limit: Math.round(40 + length / PACE), time: 0, bumps: 0, away: AWAY, offered: 45 }; fare.time = fare.limit; phase = 'offer'; said = null; show(); return true;
  }
  function take() { if (phase !== 'offer') return false; phase = 'pickup'; marker.show(fare.spot, true); guide(); show(); return true; }
  function board() { const n = roads(), here = n.nearest(player.x, player.z); fare.tree = n.towards(fare.goal); fare.spot = arrive(fare.tree, here); phase = 'ride'; lastBumps = drive.state().bumps; marker.show(fare.spot, false); guide(); show(); }
  function end(text) { phase = 'idle'; way = null; marker.show(null); if (text) say(text); show(); }
  function paid() {
    const quick = clamp(fare.time / fare.limit * 2, 0, 1), tip = Math.max(0, Math.round(fare.pay * .35 * quick) - fare.bumps * 4); saved.fares++; saved.earned += fare.pay + tip; save();
    end(`₹${fare.pay + tip} at ${fare.to.name}${tip ? `, with a tip of ₹${tip}` : fare.bumps ? '. No tip, the ride was rough' : ''}`);
  }
  const cancel = () => { if (phase === 'idle') return false; end(phase === 'offer' ? '' : 'Fare cancelled'); return true; };
  // How far it still is by road, and the point about 45 m ahead on the way there.
  function guide() {
    const n = roads(), t = fare.tree, i = n.nearest(player.x, player.z), straight = Math.hypot(fare.spot.x - player.x, fare.spot.z - player.z); let j = i;
    while (j !== t.goal && t.next[j] >= 0 && Math.hypot(n.X[j] - player.x, n.Z[j] - player.z) < 45) j = t.next[j];
    way = straight < 60 || j === t.goal ? { x: fare.spot.x, z: fare.spot.z, left: straight } : { x: n.X[j], z: n.Z[j], left: Math.max(straight, t.dist[i]) };
  }
  // One line that says where the closest waiting auto is.
  function nearestAuto() {
    let best = null, m = 1e18; for (const t of [...(ctx.traffic || []).filter(t => t.parked && !t.taken), ...(ctx.leftVehicles || [])]) if (/^auto/.test(t.kind)) { const q = Math.hypot(t.x - player.x, t.z - player.z); if (q < m) { m = q; best = t; } }
    if (!best) return 'No auto is waiting nearby'; let by = null, q = 250; for (const p of stops()) { const l = Math.hypot(p.x - best.x, p.z - best.z); if (l < q) { q = l; by = p.name; } }
    return `Autos wait at ${by || ctx.roads.reduce((f, r) => f || r.place(best.x, best.z)?.[0], null) || 'the kerb'}, ${far(m)} from here`;
  }

  // ---- places
  function look() {
    let best = null, m = 1e18; for (const p of stops()) { if (seen(p)) continue; const q = Math.hypot(p.x - player.x, p.z - player.z); if (q < NEAR && driven >= EARN) { saved.visited.push(p.name); save(); const n = count(), total = stops().length; ctx.notice?.(n === total ? `${p.name}. All ${total} places visited` : `New place: ${p.name}`, { kn: p.kn, time: 4 }); if (!panel.hidden) { const held = panel.contains(document.activeElement); fill(); if (held) focus('[data-goal=shut]'); } } else if (q < m) { m = q; best = p; } }
    close = best && { name: best.name, m };
  }
  let sure = false;
  function fill() {
    const all = stops(), row = (p, m) => `<li>${m === undefined ? ICONS.done : ''}<span>${escapeHtml(p.name)}</span>${p.kn ? `<span lang="kn">${escapeHtml(p.kn)}</span>` : ''}${m === undefined ? '' : `<small>${far(m)}</small>`}</li>`, open = all.filter(p => !seen(p)).map(p => [p, Math.hypot(p.x - player.x, p.z - player.z)]).sort((a, b) => a[1] - b[1]), done = all.filter(seen);
    const busy = phase === 'pickup' || phase === 'ride'; panel.innerHTML = `<div class="mg-goals-head"><h1>Explore Mangaluru</h1><button type="button" data-goal="shut" aria-label="Close the list"${touching() ? '' : ' title="Close (Esc)"'}>${ICONS.close}</button></div><p>${count()} of ${all.length} places visited. Drive or walk to a place to add it.</p>
      <h2>Auto fares</h2><p>${busy ? `On the way to ${escapeHtml((phase === 'ride' ? fare.to : fare.from).name)}` : inAuto ? 'Passengers are waiting nearby' : escapeHtml(nearestAuto())}</p>${saved.fares ? `<p>₹${saved.earned.toLocaleString('en-IN')} from ${saved.fares} ${saved.fares === 1 ? 'fare' : 'fares'}</p>` : ''}${inAuto && !busy ? `<div class="mg-goals-do">${button('offer', 'Take a fare', 'F')}</div>` : ''}
      ${open.length ? `<h2>Still to visit</h2><ul>${open.map(([p, m]) => row(p, m)).join('')}</ul>` : ''}${done.length ? `<h2>Visited</h2><ul>${done.map(p => row(p)).join('')}</ul>` : ''}
      ${saved.visited.length || saved.fares ? `<div class="mg-goals-do reset">${sure ? `<p>Clear all visited places and earnings?</p>${button('reset', 'Clear')}${button('keep', 'Keep')}` : button('ask', 'Start again')}</div>` : ''}`;
  }
  let opener = null, sureUntil = 0; const focus = q => panel.querySelector(q)?.focus({ preventScroll: true });
  function list(on, byKey) { if (on === !panel.hidden) return; panel.hidden = !on; el.line.setAttribute('aria-expanded', on); sure = false; if (on) { opener = byKey ? el.line : null; fill(); panel.scrollTop = 0; focus('[data-goal=shut]'); } else if (opener) opener.focus({ preventScroll: true }); else if (panel.contains(document.activeElement)) document.activeElement.blur(); }
  function reset() { if (phase !== 'idle') end(''); Object.assign(saved, { visited: [], fares: 0, earned: 0 }); said = null; save(); show(); }

  function act(what, byKey) {
    if (what === 'list') list(panel.hidden, byKey); if (what === 'shut') list(false); if (what === 'fold') { saved.folded = !saved.folded; save(); }
    if (what === 'offer') { list(false); if (!offer()) say('No passenger is waiting here'); else saved.folded = false; } if (what === 'take') take(); if (what === 'cancel') cancel(); // the choice has to be readable, so a folded box opens
    if (what === 'ask' || what === 'keep') { sure = what === 'ask'; fill(); focus(sure ? '[data-goal=keep]' : '[data-goal=ask]'); } if (what === 'reset') { reset(); sure = false; fill(); focus('[data-goal=shut]'); }
    show();
  }
  for (const box of [root, panel]) box.addEventListener('click', e => { const b = e.target.closest('[data-goal]'); if (!b) return; const byKey = e.detail === 0; act(b.dataset.goal, byKey); if (!byKey && panel.hidden) b.blur(); else if (!b.isConnected && panel.hidden) (el.acts.querySelector('button') || el.line).focus({ preventScroll: true }); }); // so Space stays the handbrake
  // Before the player's own listener: Escape closes the list instead of pausing, and the keys that work a list stay in it.
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || host.classList.contains('mapped')) return;
    if (!panel.hidden && e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) list(false); return; }
    if (e.target.closest?.('.mg-goals,.mg-goals-list') && /^(Space|Enter|NumpadEnter|ArrowUp|ArrowDown)$/.test(e.code)) { e.stopImmediatePropagation(); return; }
    if (e.repeat || !drive.running) return;
    if (e.code === 'KeyF') { if (phase === 'offer') act('take'); else if (phase === 'idle') inAuto ? act('offer') : ctx.notice?.(nearestAuto(), { time: 5 }); } if (e.code === 'KeyX' && phase !== 'idle') { if (phase === 'offer' || performance.now() < sureUntil) cancel(); else { sureUntil = performance.now() + 3000; ctx.notice?.('Press X again to cancel the fare'); } } // X is next to C, the camera
  }, true);

  // ---- every frame. The player's pause does not reach a module built after it, so this one looks for itself.
  function update(dt) {
    const on = drive.running && !host.classList.contains('mapped'); if (root.hidden === on) { root.hidden = !on; if (!on) list(false); tick = 9; } if (!drive.running) return;
    const moved = Math.hypot(player.x - last.x, player.z - last.z); last.x = player.x; last.z = player.z;
    if (said && (said.left -= dt) <= 0) said = null;
    if (moved > JUMP) { driven = 0; if (phase !== 'idle') end('The fare ended when you used the map'); } else driven += moved;
    if (phase === 'pickup' || phase === 'ride') {
      if (phase === 'ride') fare.time -= dt; if (inAuto) fare.away = AWAY; else fare.away -= dt;
      if (phase === 'ride' && fare.time <= 0) end('Time is up. The passenger took another auto'); else if (fare.away <= 0) end('The passenger took another auto');
      if (way) el.arrow.style.transform = `rotate(${(player.yaw - Math.atan2(way.x - player.x, way.z - player.z)).toFixed(3)}rad)`;
    }
    bumpWait -= dt; if ((tick += dt) < .2) return; tick = 0;
    const now = drive.state(); inAuto = now.inCar && /^auto/.test(now.kind); look();
    if (phase === 'offer') { if (!inAuto || (fare.offered -= .2) <= 0) end(''); }
    else if (phase !== 'idle') {
      if (now.bumps > lastBumps && bumpWait <= 0) { fare.bumps++; bumpWait = 1; } lastBumps = now.bumps; // one knock is counted once for each touching part
      guide(); if (inAuto && Math.abs(now.speed) < SLOW && Math.hypot(fare.spot.x - player.x, fare.spot.z - player.z) < STOP) phase === 'pickup' ? board() : paid();
    }
    show();
  }
  ctx.updaters.push(update); roads(); show();
  ctx.goals = {
    state: () => ({ phase, inAuto, driven, visited: saved.visited.filter(v => stops().some(p => p.name === v)), total: stops().length, fares: saved.fares, earned: saved.earned, folded: saved.folded, said: said?.text || '', way: way && { ...way }, fare: fare && phase !== 'idle' ? { from: fare.from.name, to: fare.to.name, spot: { ...fare.spot }, length: fare.length, reach: fare.reach, pay: fare.pay, limit: fare.limit, time: fare.time, bumps: fare.bumps, away: fare.away } : null }),
    start: () => (phase === 'offer' || offer()) && take(), offer, cancel, reset, update, nearestAuto, get net() { return roads(); }, stand: kerb, marker: marker.mesh,
  };
}
