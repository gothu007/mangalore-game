// The old Kalasha circle at Pumpwell, for whoever asks for it: near the circle a button and the K key show the place as it was before 2016, without the flyover. Asked again, or from far away, today comes back.
// Nothing of the real street is changed. While the old circle is there, copies of its materials leave out what stands on that ground, and copies of its heights and walls take the place of the real ones.
import { THREE } from './core.mjs';
import { seenFrom } from './krr.mjs';
import { MID, GARDEN, REACH, BRIDGE, ISLANDS, LATER, POT, MAST, HERE, ASKS, LEAVES, away, place, today } from './kalasha-site.mjs';

const X0 = 2500, Z0 = 870, WIDE = 300, DEEP = 780, DOTS = 2; // the part of the map that the mask covers, in metres, and its dots to a metre
const SAYS = { asks: 'See the old Kalasha circle', back: "Back to today's Pumpwell", opens: 'Pumpwell before 2016, drawn after old pictures. Parts that no picture shows are imagined.' };
const wait = ms => new Promise(done => setTimeout(done, ms)), pause = () => new Promise(done => { const t = setTimeout(done, 50); requestAnimationFrame(() => { clearTimeout(t); done(); }); });

// Red: what stands here is not seen. Green: the land itself is not seen, as the remembered ground lies there. Blue: the same as red for the crowns of trees, which may hang over the edge.
function drawMask(buildings) {
  const W = WIDE * DOTS, H = DEEP * DOTS, houses = buildings.filter(b => !LATER.test(b.name)), later = buildings.filter(b => LATER.test(b.name)), out = new Uint8Array(W * H * 4);
  const layer = (channel, f) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(DOTS, 0, 0, DOTS, -X0 * DOTS, -Z0 * DOTS); f(g); const d = g.getImageData(0, 0, W, H).data; for (let i = 3; i < d.length; i += 4) out[i - 3 + channel] = d[i]; };
  const area = (g, pts) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.closePath(); }, circle = (g, r) => { g.beginPath(); g.arc(...MID, r, 0, 7); g.fill(); };
  const strip = (a, b, half) => { const s = Array.from({ length: Math.ceil((b - a) / 4) + 1 }, (_, i, l) => a + (b - a) * i / Math.ceil((b - a) / 4)); return [...s.map(v => place(v, -half)), ...s.reverse().map(v => place(v, half))]; };
  const old = crown => g => { circle(g, crown); area(g, ISLANDS); g.fill(); area(g, strip(BRIDGE.from, BRIDGE.to, BRIDGE.half)); g.fill(); g.lineWidth = 4; for (const b of later) { area(g, b.pts); g.fill(); g.stroke(); } g.globalCompositeOperation = 'destination-out'; g.lineWidth = 4.8; for (const b of houses) { area(g, b.pts); g.fill(); g.stroke(); } };
  layer(0, old(REACH)); layer(2, old(REACH - 11)); layer(1, g => { circle(g, REACH - .6); for (const [a, b] of [[BRIDGE.from - 5, HERE - 41], [HERE + 41, BRIDGE.to + 5]]) { area(g, strip(a, b, 14.6)); g.fill(); } });
  const texture = new THREE.DataTexture(out, W, H); texture.magFilter = texture.minFilter = THREE.LinearFilter; texture.needsUpdate = true;
  return { texture, at: (x, z, channel = 0) => { const i = Math.floor((x - X0) * DOTS), j = Math.floor((z - Z0) * DOTS); return i >= 0 && j >= 0 && i < W && j < H && out[(j * W + i) * 4 + channel] > 127; } };
}

export async function build(ctx) {
  const set = ctx.baked?.sets.find(s => s.name === 'pumpwell'), host = document.getElementById('hud'), plan = ctx.oss?.find(q => q.name === 'pumpwell'); if (!set || !host || !plan || !ctx.drive) return;
  const { renderer, scene, camera } = ctx, { land } = set, B = land.info.bounds, uniforms = { kalMask: { value: null } };
  const button = host.appendChild(Object.assign(document.createElement('button'), { type: 'button', className: 'mg-memory', hidden: true })), veil = document.body.insertBefore(Object.assign(document.createElement('div'), { className: 'mg-veil' }), host);
  button.innerHTML = '<kbd>K</kbd><span></span>'; const words = button.querySelector('span');
  let state = 'off', mask = null, made = null, real = null, old = null, watching = false, shown = '';

  // ---- what of today is not seen: every material gets a twin that leaves out what lies under the mask
  const twins = new Map(), darks = new Map(), swapped = new Map(), TEST = { land: 'm.g>.5', leaf: '(vKal.y>11.5?m.b:m.r)>.5', '': 'm.r>.5' };
  const cut = (from, kind) => {
    const m = from.clone(), before = from.onBeforeCompile; m.userData = { ...from.userData };
    m.onBeforeCompile = function (s, r) {
      before.call(from, s, r); Object.assign(s.uniforms, uniforms);
      s.vertexShader = 'varying vec3 vKal;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n{vec4 kq=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nkq=instanceMatrix*kq;\n#endif\nvKal=(modelMatrix*kq).xyz;}');
      s.fragmentShader = 'varying vec3 vKal; uniform sampler2D kalMask;\n' + s.fragmentShader.replace('void main() {', `void main() {\n{vec2 kp=(vKal.xz-vec2(${X0}.,${Z0}.))/vec2(${WIDE}.,${DEEP}.); if(kp.x>0.&&kp.y>0.&&kp.x<1.&&kp.y<1.){ vec4 m=texture2D(kalMask,kp); if(${TEST[kind]}) discard; }}`);
    }; m.customProgramCacheKey = () => from.customProgramCacheKey() + '|kalasha' + kind; return m;
  };
  const kindOf = mesh => mesh.isInstancedMesh ? 'leaf' : mesh.material.userData.land ? 'land' : '', twin = (m, kind) => { if (!twins.has(m)) twins.set(m, cut(m, kind)); return twins.get(m); };
  const dark = (mesh, kind) => { const from = mesh.customDepthMaterial || null, key = from || mesh.material; if (!darks.has(key)) darks.set(key, cut(from || new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), kind)); return darks.get(key); };
  // Does a shape reach into the mask? Looked up every 5 m.
  const touches = mesh => { const b = mesh.geometry.boundingSphere && !mesh.isInstancedMesh ? mesh.geometry.boundingSphere : mesh.boundingSphere, k = mesh.scale.x, x = mesh.position.x + b.center.x * k, z = mesh.position.z + b.center.z * k, r = b.radius * k + 1; for (let a = -r; a <= r; a += Math.min(5, r)) for (let c = -r; c <= r; c += Math.min(5, r)) if (mask.at(x + a, z + c, 0) || mask.at(x + a, z + c, 1)) return true; return false; };
  function swap(p) { const { mesh } = p; if (!mesh || swapped.has(p) || !touches(mesh)) return; const kind = kindOf(mesh); swapped.set(p, { mesh, material: mesh.material, depth: mesh.customDepthMaterial }); if (mesh.castShadow) mesh.customDepthMaterial = dark(mesh, kind); mesh.material = twin(mesh.material, kind); }
  function restore(p) { const q = swapped.get(p); if (!q) return; swapped.delete(p); q.mesh.material = q.material; q.mesh.customDepthMaterial = q.depth; }
  ctx.baked.watchers.push((p, stands) => { if (p.set !== set) return; if (!stands) restore(p); else if (state === 'on') swap(p); });
  // The programs of the twins are made beforehand, a few in every picture, so that nothing stands still when the circle appears.
  async function warm(things) {
    const list = [], known = new Set(); for (const p of set.pieces) if (p.mesh && touches(p.mesh) && !known.has(p.mesh.material)) { known.add(p.mesh.material); list.push([p.mesh, twin(p.mesh.material, kindOf(p.mesh))]); } for (const m of things) list.push([m, m.material]);
    for (let i = 0; i < list.length; i += 3) {
      const some = list.slice(i, i + 3), was = some.map(([m]) => m.material), target = renderer.getRenderTarget(); for (const [m, t] of some) m.material = t;
      renderer.setRenderTarget(ctx.effects.post.target); renderer.compile({ traverseVisible() {}, traverse: f => some.forEach(([m]) => f(m)) }, camera, scene); renderer.setRenderTarget(target); some.forEach(([m], j) => { m.material = was[j]; }); await pause();
    }
    const ready = m => renderer.properties.get(m).currentProgram?.isReady?.() ?? true, end = performance.now() + 15000; while (performance.now() < end && list.some(([, m]) => !ready(m))) await wait(60);
  }

  // ---- ground and walls
  const drawn = (x, z) => { const a = Math.max(0, Math.min(B.w - 1.001, x - B.x0)), b = Math.max(0, Math.min(B.h - 1.001, B.z1 - z)), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, k = j * B.w + i, h = land.heights.drawn; return ((h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + B.w] * (1 - u) + h[k + B.w + 1] * u) * v) / 200; };
  function oldGround(rise) {
    const h = land.heights, W = (B.w - 1) * 2, felt = h.felt.slice(), blocked = h.blocked.slice(), low = h.low && { felt: h.low.felt.slice(), blocked: h.low.blocked.slice() };
    for (let j = Math.max(0, Math.floor(B.z1 - Z0 - DEEP)); j < B.h && j <= B.z1 - Z0; j++) for (let i = Math.max(0, X0 - Math.ceil(B.x0)); i < B.w && B.x0 + i < X0 + WIDE; i++) { const x = B.x0 + i, z = B.z1 - j; if (!mask.at(x, z)) continue; const k = j * B.w + i; felt[k] = h.drawn[k] + Math.round((rise(x, z) + .02) * 200); if (low) low.felt[k] = felt[k]; }
    for (let j = Math.max(0, Math.floor((B.z1 - Z0 - DEEP) * 2)); j < (B.h - 1) * 2; j++) { const z = B.z1 - (j + .5) / 2; if (z < Z0) break; for (let i = Math.max(0, Math.floor((X0 - B.x0) * 2)); i < W; i++) { const x = B.x0 + (i + .5) / 2; if (x > X0 + WIDE) break; if (!mask.at(x, z)) continue; const s = j * W + i, keep = ~(1 << (s & 7)); blocked[s >> 3] &= keep; if (low) low.blocked[s >> 3] &= keep; } }
    return { felt, blocked, low };
  }
  // The Kalasha and the mast stop everybody; wheels climb the edge of the garden and the low divider of the old road.
  const kerb = (a, b, half) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l * half, nz = (b[0] - a[0]) / l * half; return { low: true, pts: [[a[0] + nx, a[1] + nz], [a[0] - nx, a[1] - nz], [b[0] - nx, b[1] - nz], [b[0] + nx, b[1] + nz]] }; };
  const solids = () => { const out = [{ x: POT[0], z: POT[1], r: 2.3 }, { x: MAST[0], z: MAST[1], r: .6 }], edge = i => [MID[0] + Math.sin(i / 64 * Math.PI * 2) * GARDEN, MID[1] - Math.cos(i / 64 * Math.PI * 2) * GARDEN]; for (let i = 0; i < 64; i++) out.push(kerb(edge(i), edge(i + 1), .3)); for (let s = BRIDGE.from - 2; s < HERE - 54; s += 10) out.push(kerb(place(s), place(Math.min(s + 10, HERE - 52)), .22)); return out; };
  const middle = c => c.pts ? c.pts.reduce((a, p) => [a[0] + p[0] / c.pts.length, a[1] + p[1] / c.pts.length], [0, 0]) : [c.x, c.z];
  const ways = [{ id: 'kalasha', pts: [[MID[0] - .5, MID[1]], [MID[0] + .5, MID[1]]], left: REACH, right: REACH, half: REACH + 1 }, { id: 'kalasha', pts: Array.from({ length: 65 }, (_, i) => place(BRIDGE.from + (BRIDGE.to - BRIDGE.from) * i / 64)), left: 12, right: 12, half: 14.4 }].map(w => { const xs = w.pts.map(p => p[0]), zs = w.pts.map(p => p[1]); return { ...w, box: [Math.min(...xs) - 110, Math.max(...xs) + 110, Math.min(...zs) - 110, Math.max(...zs) + 110] }; });

  // ---- who and what else belongs to today
  function others(on) {
    ctx.trafficMemory?.(on, today); ctx.lampMemory?.(on, today);
    if (on) {
      old.people = (ctx.people || []).filter(p => p.fixed && p.active && today(p.x, p.z)); for (const p of old.people) p.active = false;
      old.posts = []; const M = new THREE.Matrix4(), none = new THREE.Matrix4().makeScale(0, 0, 0); scene.getObjectByName('lamp posts')?.traverse(m => { if (!m.isInstancedMesh) return; for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, M); const e = M.elements; if (today(e[12], e[14])) { old.posts.push([m, i, M.clone()]); m.setMatrixAt(i, none); m.instanceMatrix.needsUpdate = true; } } });
    } else { for (const p of old.people) p.active = true; for (const [m, i, was] of old.posts) { m.setMatrixAt(i, was); m.instanceMatrix.needsUpdate = true; } }
  }
  const body = () => ctx.player.inCar ? ctx.drive.car : ctx.drive.foot;
  // Today's pillars, walls and ramps are back: whoever stands in one of them is put on the nearest free ground.
  function stepOut() {
    const me = body(), r = ctx.player.inCar ? 1.5 : .45, { world } = ctx.drive; world.refresh(); const ok = (x, z) => seenFrom(drawn(x, z) + .3, () => { if (Math.abs(ctx.groundAt(x, z) - drawn(x, z)) > .5 || world.outside(x, z, ctx.spine.locate(x, z))?.d > 0) return false; let free = true; world.statics(x, z, r, () => { free = false; }); return free; });
    if (!today(me.x, me.z) || ok(me.x, me.z)) return; for (let d = 1; d < 60; d++) for (let i = 0; i < 8 + d; i++) { const a = i / (8 + d) * 6.2832, x = me.x + Math.sin(a) * d, z = me.z + Math.cos(a) * d; if (!ok(x, z)) continue; Object.assign(me, { x, z, y: drawn(x, z), vx: 0, vz: 0, speed: 0 }); if ('frontY' in me) me.frontY = null; return; }
    ctx.drive.press('KeyR'); ctx.drive.release('KeyR');
  }

  function enter() {
    old = { colliders: ctx.colliders }; state = 'on'; for (const p of set.pieces) swap(p); made.root.visible = true; land.setGrids(real.felt, real.blocked, real.low); ctx.colliders = ctx.colliders.filter(c => !mask.at(...middle(c))).concat(solids()); if (ctx.colliders.length === old.colliders.length) ctx.colliders.push({ x: 0, z: -1e5, r: 0 }); /* the player sorts them anew when their number changes */ plan.strips.push(...ways); others(true); ctx.notice?.(SAYS.opens, { time: 8 });
  }
  function leave() {
    state = 'off'; for (const p of [...swapped.keys()]) restore(p); made.root.visible = false; const h = land.heights; land.setGrids(h.felt, h.blocked, h.low); ctx.colliders = old.colliders; plan.strips.splice(0, plan.strips.length, ...plan.strips.filter(s => !ways.includes(s))); others(false); old = null; stepOut();
  }
  // Everything is given back, so that it costs nothing during the rest of the drive.
  function clear() { made?.dispose(); made = real = null; for (const m of [...twins.values(), ...darks.values()]) m.dispose(); twins.clear(); darks.clear(); mask?.texture.dispose(); mask = null; }
  const flash = on => { veil.classList.toggle('on', on); return wait(on ? 420 : 60); };
  async function open() {
    state = 'making'; try {
      const code = await import('./kalasha-build.mjs'), leaf = kind => { const i = land.info.leaves.findIndex(l => l.kind === kind); return i < 0 ? null : set.pieces[land.info.meshes.length + i].art[0]; };
      mask ||= drawMask(land.info.buildings); uniforms.kalMask.value = mask.texture; await pause(); made = await code.build({ land: drawn, leaf, pause }); scene.add(made.root); made.root.updateMatrixWorld(true); await pause(); real = oldGround(code.rise); await pause(); await warm(made.things);
      if (!near()) { clear(); state = 'off'; return; } await flash(true); enter(); await pause(); await pause(); flash(false);
    } catch (e) { console.error('The old circle could not be shown', e); window.__errors?.push('kalasha: ' + (e.stack || e)); if (old) leave(); clear(); veil.classList.remove('on'); state = 'off'; ctx.notice?.('The old circle could not be loaded. Try again.', { time: 5 }); }
  }
  async function close() { state = 'going'; await flash(true); leave(); await pause(); await pause(); clear(); flash(false); }

  // ---- asking for it
  const near = () => { const p = ctx.player; return !!p && away(p.x, p.z) < ASKS + (watching ? 5 : 0) && body().y - drawn(p.x, p.z) < 1.6 && !!land.heights; }; // on the ground, not on the flyover
  function press() { if (!ctx.drive.running || host.classList.contains('mapped')) return false; if (state === 'off' && near()) open(); else if (state === 'on') close(); else return false; return true; }
  button.addEventListener('click', e => { press(); if (e.detail) button.blur(); });
  addEventListener('keydown', e => { if (e.code === 'KeyK' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) press(); });
  ctx.updaters.push(() => {
    const p = ctx.player; if (!p) return; if (state === 'on' && away(p.x, p.z) > LEAVES) { leave(); clear(); } watching = state !== 'off' || near();
    const say = state === 'off' ? watching ? SAYS.asks : '' : state === 'on' ? SAYS.back : 'One moment'; if (say === shown) return; shown = say; button.hidden = !say; if (say) words.textContent = say; button.disabled = say === 'One moment';
  });
  ctx.kalasha = { press, get state() { return state; }, near, drawn, get swapped() { return swapped.size; } };
}
