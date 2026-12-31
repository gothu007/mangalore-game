// What drivers and vehicles of the traffic do around a crash. traffic.mjs keeps every vehicle on its lane; this file takes over while one is off it.
// A vehicle in the hands of this file has t.npc, a body for physics.mjs, and t.loose. t.state names what it is doing:
//   drive -> alert (brakes, may honk) -> swerve | wait -> drive                          a driver who sees a crash or an obstacle (traffic.mjs steers)
//   blow -> slide -> shaken -> back -> pullOver -> drive                                 light damage: stops, returns to the lane, rests at the left edge
//   blow -> slide -> wrecked | flipped -> aside -> towed                                 heavy damage: lies there with blinking lamps, is taken away when nobody looks
//   parked -> slide -> parked                                                            stays where it ends, only its place changes
import { eye, seenFrom } from './krr.mjs';
import { specOf, collide, outcome, slideFree, startTip, stepTip } from './physics.mjs';

const RANK = { none: 0, bump: 1, spin: 2, wreck: 3, flip: 4 }, clamp = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const NEAR = 15;

// Where two boxes { x, z, yaw, length, width } overlap: the shortest way out for a, as a normal from b to a, its depth and the place they touch. Null when apart.
export function touch(a, b) {
  const dx = a.x - b.x, dz = a.z - b.z, far = (Math.hypot(a.length, a.width) + Math.hypot(b.length, b.width)) / 2; if (dx * dx + dz * dz > far * far) return null;
  const as = Math.sin(a.yaw), ac = Math.cos(a.yaw), bs = Math.sin(b.yaw), bc = Math.cos(b.yaw); let depth = 1e9, nx = 0, nz = 0;
  for (const [x, z] of [[as, ac], [ac, -as], [bs, bc], [bc, -bs]]) {
    const ra = Math.abs(x * as + z * ac) * a.length / 2 + Math.abs(x * ac - z * as) * a.width / 2, rb = Math.abs(x * bs + z * bc) * b.length / 2 + Math.abs(x * bc - z * bs) * b.width / 2, d = dx * x + dz * z, over = ra + rb - Math.abs(d);
    if (over <= 0) return null; if (over < depth) { depth = over; const s = d < 0 ? -1 : 1; nx = x * s; nz = z * s; }
  }
  let px = 0, pz = 0, n = 0; const corners = (p, s, c, q, qs, qc) => { for (const i of [-1, 1]) for (const j of [-1, 1]) { const x = p.x + s * i * p.length / 2 + c * j * p.width / 2, z = p.z + c * i * p.length / 2 - s * j * p.width / 2, ex = x - q.x, ez = z - q.z; if (Math.abs(ex * qs + ez * qc) <= q.length / 2 + .01 && Math.abs(ex * qc - ez * qs) <= q.width / 2 + .01) { px += x; pz += z; n++; } } };
  corners(a, as, ac, b, bs, bc); corners(b, bs, bc, a, as, ac); if (n) { px /= n; pz /= n; } else { px = (a.x + b.x) / 2; pz = (a.z + b.z) / 2; }
  return { nx, nz, depth, px, pz };
}

// lanes: what traffic.mjs offers. aim(t, ahead) -> { x, z, yaw } on t's lane, join(t) puts it back on the lane and says if that worked, edge(t) -> { x, z } unit vector and distance to the left edge,
// tow(t) takes it off the road, hidden(x, z) is true when the player cannot see that place, drivers() lists all moving vehicles, moved(t) redraws a parked one.
export function createNpc(ctx, lanes) {
  const list = [], strewn = [], recent = [], blocks = [], random = Math.random;
  // One on a flyover, the other below it.
  const storeys = (a, b) => !!b && a.y !== undefined && b.y !== undefined && Math.abs(a.y - b.y) > 2.6 && !!ctx.land?.layered?.(a.x, a.z);
  const forward = t => t.npc ? null : t.speed || 0, near = (x, z, r, self) => { const out = []; for (const t of lanes.near(x, z, r * 1.5)) if (Math.abs(t.x - x) < r && Math.abs(t.z - z) < r && t !== self && !t.taken && !storeys(t, self)) out.push(t); return out; };
  const left = (t, x, z) => x * Math.cos(t.yaw) - z * Math.sin(t.yaw);

  function body(t) {
    const n = t.npc; if (n) return { kind: t.kind, x: n.x, z: n.z, yaw: n.yaw, vx: n.vx, vz: n.vz, yawRate: n.yawRate, length: t.length, width: t.width };
    const v = forward(t); return { kind: t.kind, x: t.x, z: t.z, yaw: t.yaw, vx: Math.sin(t.yaw) * v, vz: Math.cos(t.yaw) * v, yawRate: 0, length: t.length, width: t.width };
  }
  function loosen(t) {
    if (t.npc) return t.npc; const b = body(t); if (t.parked) { t.home ??= { x: t.x, y: t.y || 0, z: t.z, yaw: t.yaw }; const i = strewn.indexOf(t); if (i >= 0) strewn.splice(i, 1); } t.w0 ??= t.width; t.h0 ??= t.height || 1.5;
    const n = t.npc = { ...b, st: 'slide', worst: 'none', awake: true, age: 0, hold: 0, still: 0, gear: 1, gearT: 0, stuck: 0, tries: 0, spent: 0, v: 0, steer: 0, slope: 0 };
    t.group.rotation.order = 'YXZ'; t.loose = true; t.state = 'slide'; t.alert = t.pull = null; list.push(t); lanes.leave(t); return n;
  }
  // Adds one blow to what a vehicle has taken. push: the sideways part of it, to the left if positive, which decides the side it falls to.
  function damage(t, dv, push) {
    const n = t.npc, fall = specOf(t.kind).fall; let o = outcome(t.kind, dv); if (fall && dv >= (t.parked ? 1.5 : 2.4)) o = 'flip'; // a two-wheeler cannot lean on anything
    if (RANK[o] > RANK[n.worst]) n.worst = o; n.dv = Math.max(n.dv || 0, dv);
    if (o === 'flip' && !t.tip) t.tip = startTip(Math.abs(push) > .2 ? -push : random() - .5, Math.max(dv, fall ? 5 : dv), t.kind); // the top falls the way the blow pushes
    if (n.worst === 'wreck' || n.worst === 'flip') t.wrecked = true;
    if (dv > 1.2) { if (n.by !== 'player') ctx.sound?.at('crash', n.x, n.z, Math.min(1, dv / 12), t.kind); if (o === 'flip' && fall) ctx.sound?.at('fall', n.x, n.z, Math.min(1, dv / 8), t.kind); } return o; // player.mjs plays the player's own blows
  }
  // Takes over a body that somebody has just struck. dv: change of its speed in m/s.
  function struck(t, b, dv, { px = b.x, pz = b.z, by = 'traffic' } = {}) {
    if (t.taken) return 'none'; const was = t.npc || body(t), push = left(t, b.vx - was.vx, b.vz - was.vz);
    if (!t.npc && dv < (t.parked ? .35 : .8)) { if (!t.parked) { t.v = clamp(b.vx * Math.sin(t.yaw) + b.vz * Math.cos(t.yaw), 0, t.v); alarm(t, .05, 1 + random(), 3); } return 'none'; }
    const n = loosen(t); n.x = b.x; n.z = b.z; n.yaw = b.yaw; n.vx = b.vx; n.vz = b.vz; n.yawRate = b.yawRate || 0; n.awake = true; n.st = 'slide'; n.still = 0; t.state = 'slide'; n.by = by; const o = damage(t, dv, push); n.by = null;
    sync(t); if (dv > 1.2) crashed({ x: px, z: pz, v: dv, by }); return o;
  }

  // ---- drivers who see it
  function alarm(c, wait, brake, slow) { if (c.npc || c.parked) return; const a = c.alert; if (a && a.brake > brake) return; if (!a && c.v > 7 && brake > 1.3) ctx.sound?.at('skid', c.x, c.z, .4); c.alert = { wait: a && a.wait <= 0 ? 0 : wait, brake, slow }; }
  // The highest speed c wants just now. 0 while it brakes hard.
  function mood(c, dt) { const a = c.alert; if (!a) return 1e3; if (a.wait > 0) { a.wait -= dt; return 1e3; } if (a.brake > 0) { a.brake -= dt; return 0; } a.slow -= dt; if (a.slow <= 0) c.alert = null; return 4.5; }
  function honk(c, loud) { if (now - (c.honked ?? -99) < 5) return; c.honked = now; ctx.honk?.(c.x, c.z, c.kind, loud); }
  function crashed({ x, z, v = 3, by }) {
    if (recent.some(e => now - e.t < 1 && Math.hypot(e.x - x, e.z - z) < 5)) return; recent.unshift({ x, z, v, by, t: now }); if (recent.length > 6) recent.pop();
    const reach = 18 + Math.min(v, 9) * 4; let talk = 1, horns = 2;
    for (const c of lanes.drivers()) {
      if (!c.active || c.npc) continue; const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz); if (d > reach) continue; const ahead = dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw); if (ahead < 0 && d > 9) continue;
      const calm = c.temper ?? .5; alarm(c, .15 + random() * .45, d < 9 ? 1.4 + random() * 1.6 : .5 + random() * .9, 3 + random() * 4 * (1.4 - calm)); if (horns && d < 30 && random() < .3 + calm * .4) { horns--; honk(c, .85); }
      if (talk && d < 14 && random() < .5) { talk--; ctx.crash?.say(c.id ?? 0, c.x, 2.1 + (c.y || 0), c.z); }
    }
  }

  // ---- the body off its lane
  function sync(t) { const n = t.npc; t.x = n.x; t.z = n.z; t.yaw = n.yaw; t.vx = n.vx; t.vz = n.vz; t.v = Math.max(0, n.vx * Math.sin(n.yaw) + n.vz * Math.cos(n.yaw)); t.speed = n.vx * Math.sin(n.yaw) + n.vz * Math.cos(n.yaw); }
  const walls = (n, hit) => seenFrom(n.y ?? eye.y, () => wallsNow(n, hit));
  function wallsNow(n, hit) {
    const w = ctx.drive?.world, r = Math.min(n.width, n.length) / 2, span = Math.max(n.width, n.length) / 2 - r, wide = n.width > n.length, k = span < .15 ? 1 : Math.ceil(span * 2 / (r * 1.2)) + 1, fx = wide ? Math.cos(n.yaw) : Math.sin(n.yaw), fz = wide ? -Math.sin(n.yaw) : Math.cos(n.yaw);
    for (let i = 0; i < k; i++) { const o = k === 1 ? 0 : -span + 2 * span * i / (k - 1), one = (nx, nz, depth) => hit(nx, nz, depth, n.x + fx * o - nx * r, n.z + fz * o - nz * r), x = n.x + fx * o, z = n.z + fz * o; if (w) { w.statics(x, z, r, one); w.medianHit(x, z, r, ctx.spine.locate(x, z), one); } else ctx.land?.solid(x, z, r, one); }
  }
  // One loose body against one other vehicle. A vehicle that gets less than a real blow stands like a wall, so a heap comes to rest.
  function meet(t, o) {
    const n = t.npc, at = touch(n, o.npc || o); if (!at) return; const { nx, nz, px, pz, depth } = at, vx = n.vx, vz = n.vz, w = n.yawRate, b = o.npc || body(o), bx = b.vx, bz = b.vz, bw = b.yawRate, r = collide(n, b, nx, nz, px, pz), firm = o.npc ? !o.npc.awake && (!r || r.dvb < .35) : !r || r.dvb < (o.parked ? .35 : .8);
    if (firm) {
      n.x += nx * depth; n.z += nz * depth; if (!o.parked && !o.npc) { if (r) o.v = o.speed = clamp(b.vx * Math.sin(o.yaw) + b.vz * Math.cos(o.yaw), 0, o.v); alarm(o, 0, 1.5, 3); }
      b.vx = bx; b.vz = bz; b.yawRate = bw; if (!r) return;
      if (r.dva >= .8) { damage(t, r.dva, left(t, n.vx - vx, n.vz - vz)); if (r.dva > 1.2) crashed({ x: px, z: pz, v: r.dva, by: 'traffic' }); } else { n.vx = vx; n.vz = vz; n.yawRate = w; collide(n, null, nx, nz, px, pz, { bounce: 0 }); } return;
    }
    const ma = specOf(t.kind).mass, mb = specOf(o.kind).mass, k = mb / (ma + mb); n.x += nx * depth * k; n.z += nz * depth * k; b.x -= nx * depth * (1 - k); b.z -= nz * depth * (1 - k);
    if (r) { damage(t, r.dva, left(t, n.vx - vx, n.vz - vz)); if (o.npc) { b.awake = true; b.still = 0; if (b.st !== 'slide' && r.dvb > .8) b.st = 'slide'; damage(o, r.dvb, left(o, b.vx - bx, b.vz - bz)); sync(o); if (r.dvb > 1.2) crashed({ x: px, z: pz, v: r.dvb, by: 'traffic' }); } else struck(o, b, r.dvb, { px, pz }); }
  }
  // Vehicles the player has left belong to player.mjs, which moves them itself.
  function meetLeft(t, o) {
    const n = t.npc, at = touch(n, o); if (!at) return; const { nx, nz, px, pz, depth } = at, b = { kind: o.kind, x: o.x, z: o.z, yaw: o.yaw, vx: o.vx || 0, vz: o.vz || 0, yawRate: o.yawRate || 0, length: o.length, width: o.width }, vx = n.vx, vz = n.vz, r = ctx.pushLeft && collide(n, b, nx, nz, px, pz);
    if (r) { damage(t, r.dva, left(t, n.vx - vx, n.vz - vz)); ctx.pushLeft(o, b, r.dvb, { nx: -nx, nz: -nz, px, pz }); } else collide(n, null, nx, nz, px, pz, { bounce: 0 }); n.x += nx * depth; n.z += nz * depth;
  }
  // A vehicle that drives or slides into the player. player.mjs works out the blow and changes the body.
  const me = {}; function playerBox() { const p = ctx.player; if (!p || !Number.isFinite(p.x)) return null; return Object.assign(me, { x: p.x, z: p.z, yaw: p.yaw || 0, length: p.length || .5, width: p.width || .5 }); }
  function meetPlayer(t) {
    const q = ctx.player; if (!q || Math.abs(t.x - q.x) > NEAR || Math.abs(t.z - q.z) > NEAR || storeys(t, q)) return false; const p = playerBox(); if (!p) return false; const at = touch(t.npc || t, p); if (!at) return false;
    const b = body(t), { nx, nz, px, pz, depth } = at, into = -(b.vx * nx + b.vz * nz); if (into < .4) return false; // the player came to it: player.mjs has that blow
    const vx = b.vx, vz = b.vz, r = ctx.hitPlayer?.(b, { nx: -nx, nz: -nz, px, pz, t }); b.x += nx * depth; b.z += nz * depth;
    if (t.npc) { Object.assign(t.npc, { x: b.x, z: b.z }); if (r) { Object.assign(t.npc, { vx: b.vx, vz: b.vz, yawRate: b.yawRate, by: 'player' }); damage(t, r.dvb, left(t, b.vx - vx, b.vz - vz)); t.npc.by = null; } else if ((b.vx - (ctx.player.vx || 0)) * nx + (b.vz - (ctx.player.vz || 0)) * nz < 0) collide(t.npc, null, nx, nz, px, pz, { bounce: 0 }); sync(t); return true; }
    if (r && r.dvb >= .8) struck(t, b, r.dvb, { px, pz, by: 'player' }); else { lanes.halt(t, depth, r ? clamp(b.vx * Math.sin(t.yaw) + b.vz * Math.cos(t.yaw), 0, t.v) : 0); alarm(t, 0, 1.5, 3); if (r && r.closing > 1.2) crashed({ x: px, z: pz, v: r.closing, by: 'traffic' }); } return true;
  }

  function slide(t, dt) {
    const n = t.npc, v = Math.hypot(n.vx, n.vz), k = clamp(Math.ceil(Math.max(v * dt / .22, Math.abs(n.yawRate) * dt * n.length / .5)), 1, 12), h = dt / k, others = near(n.x, n.z, NEAR, t), own = (ctx.leftVehicles || []).filter(o => Math.abs(o.x - n.x) < NEAR && Math.abs(o.z - n.z) < NEAR); let moving = false;
    for (let i = 0; i < k; i++) {
      moving = slideFree(n, h); n.width = t.width;
      walls(n, (nx, nz, depth, px, pz) => { const vx = n.vx, vz = n.vz; n.x += nx * depth; n.z += nz * depth; const r = collide(n, null, nx, nz, px, pz); if (r && r.dva > 1.5) { damage(t, r.dva, left(t, n.vx - vx, n.vz - vz)); crashed({ x: px, z: pz, v: r.dva, by: 'traffic' }); } });
      for (const o of others) if (!o.taken) meet(t, o); for (const o of own) meetLeft(t, o);
    }
    const side = Math.abs(left(t, n.vx, n.vz)); if (side > 3) ctx.sound?.at(t.tip ? 'scrape' : 'skid', n.x, n.z, Math.min(1, side / 10));
    if (t.tip && !t.tip.done) { stepTip(t.tip, dt); moving = true; } sync(t); meetPlayer(t);
    // After a light knock the driver has the wheel again at once and brakes along the lane.
    if (!t.parked && n.worst === 'bump' && Math.abs(left(t, n.vx, n.vz)) < .5 && Math.abs(n.yawRate) < .25) { n.st = 'back'; n.hold = 1 + random() * 1.8; n.v = t.speed; n.rest = n.dv > 2.2; t.state = 'shaken'; return; }
    n.still = moving ? 0 : n.still + dt; if (n.still < .12) return; n.awake = false; n.vx = n.vz = n.yawRate = 0; sync(t);
    if (t.parked) { settle(t); return; } t.state = n.worst === 'flip' ? 'flipped' : n.worst === 'wreck' ? 'wrecked' : 'shaken'; n.hold = n.worst === 'spin' ? 3 + random() * 3 : 1.2 + random() * 1.8; n.rest = true;
  }
  // A parked vehicle has come to rest somewhere else.
  function settle(t) { t.npc = null; t.loose = false; t.state = 'parked'; t.speed = t.vx = t.vz = 0; t.fallen = !!t.tip; t.since = now; list.splice(list.indexOf(t), 1); strewn.push(t); }

  const deepest = n => { let d = 0; walls(n, (a, b, depth) => { d = Math.max(d, depth); }); return d; };
  function free(t, gear, by) {
    const n = t.npc, ghost = { x: n.x + Math.sin(n.yaw) * gear * by, z: n.z + Math.cos(n.yaw) * gear * by, yaw: n.yaw, length: n.length + .3, width: n.width + .2 }; if (deepest({ ...ghost, length: n.length, width: n.width }) > deepest(n) + .05) return false; // it may leave a wall that it touches
    const p = playerBox(), ahead = o => { const q = touch(ghost, o); if (!q) return false; return ((o.x - n.x) * Math.sin(n.yaw) + (o.z - n.z) * Math.cos(n.yaw)) * gear > 0; };
    return !near(n.x, n.z, NEAR, t).some(ahead) && !(ctx.leftVehicles || []).some(ahead) && !(p && ahead(p));
  }
  // Drives back to the lane, slowly, with a turn in several goes when it faces the wrong way.
  function back(t, dt) {
    const n = t.npc; n.hold -= dt; n.spent += n.hold > 0 ? 0 : dt; const go = lanes.aim(t, Math.max(4.2, n.length * 1.05)); if (!go || n.spent > 60 || n.tries > 12) { n.worst = 'wreck'; t.wrecked = true; n.awake = false; n.vx = n.vz = n.v = 0; t.state = 'wrecked'; sync(t); return; }
    const e = wrap(Math.atan2(go.x - n.x, go.z - n.z) - n.yaw), base = n.length * .62; let want = 0;
    if (n.hold <= 0) {
      t.state = 'back'; const open = free(t, n.gear, .55 + Math.abs(n.v) * .35); n.stuck = open && !n.jammed ? 0 : n.stuck + dt; n.gearT += dt;
      if (n.gear > 0 && (n.stuck > .7 || Math.abs(e) > 1.35 && n.gearT > 2.4)) { n.gear = -1; n.gearT = n.stuck = 0; n.tries++; } else if (n.gear < 0 && (n.stuck > .25 || n.gearT > 2.2 || Math.abs(e) < .35)) { n.gear = 1; n.gearT = n.stuck = 0; }
      want = open ? n.gear * (Math.abs(e) > .6 ? 2 : 3.6) : 0;
    }
    n.v += clamp(want - n.v, -(n.hold > 0 ? 4.5 : 6) * dt, (n.hold > 0 ? 6 : 2) * dt); n.steer += (clamp(e * 1.5, -.62, .62) * n.gear - n.steer) * Math.min(1, dt * 5); const x = n.x, z = n.z, yaw = n.yaw, wall = deepest(n); n.yaw += n.v / base * Math.tan(n.steer) * dt;
    const side = left(t, n.vx, n.vz) * Math.max(0, 1 - dt * 6), s = Math.sin(n.yaw), c = Math.cos(n.yaw); n.vx = s * n.v + c * side; n.vz = c * n.v - s * side; n.x += n.vx * dt; n.z += n.vz * dt; n.yawRate = 0;
    let jam = deepest(n) > Math.max(.02, wall + .002); if (!jam) for (const o of [...near(n.x, n.z, NEAR, t), ...(ctx.leftVehicles || [])]) { const q = touch(n, o.npc || o); if (q && (o.x - n.x) * n.vx + (o.z - n.z) * n.vz > 0) jam = true; } if (jam) { n.x = x; n.z = z; n.yaw = yaw; if (Math.abs(n.v) > 2) { n.st = t.state = 'slide'; n.still = 0; return slide(t, dt); } n.v = n.vx = n.vz = 0; } n.jammed = jam;
    t.steer = n.steer; sync(t); meetPlayer(t);
    if (n.hold <= 0 && n.gear > 0 && Math.abs(wrap(go.yaw - n.yaw)) < .4 && t.npc && lanes.join(t)) { const rest = n.rest; t.npc = null; t.loose = false; t.vx = t.vz = undefined; list.splice(list.indexOf(t), 1); t.state = 'drive'; if (rest) t.pull = { hold: 5 + random() * 8, most: 9 }; }
  }
  // Lies on the road. After a while people push it to the left edge, and it is gone when nobody looks.
  function lie(t, dt) {
    const n = t.npc; if (n.worst !== 'wreck' && n.worst !== 'flip') { n.hold -= dt; if (n.hold <= 0) { n.awake = true; n.st = 'back'; n.v = 0; n.hold = 0; } return; }
    if (specOf(t.kind).fall && n.age > 4 && !t.bare && lanes.rise) lanes.rise(t);
    if (n.age > 40 && lanes.hidden(n.x, n.z)) return tow(t);
    if (n.age > 22 && !n.aside && (!t.tip || specOf(t.kind).fall) && specOf(t.kind).mass < 5000) { const e = lanes.edge(t), x = n.x, z = n.z; if (!e || e.far < .05) { n.aside = true; return; } t.state = 'aside'; n.moved = true; const by = Math.min(e.far, .45 * dt); n.x += e.x * by; n.z += e.z * by; let jam = false; walls(n, () => { jam = true; }); const p = playerBox(); if (jam || near(n.x, n.z, 9, t).some(o => touch(n, o.npc || o)) || p && touch(n, p)) { n.x = x; n.z = z; n.jam = (n.jam || 0) + dt; if (n.jam > 6) n.aside = true; } sync(t); }
  }
  function tow(t) { const i = list.indexOf(t); if (i >= 0) list.splice(i, 1); restore(t); t.state = 'towed'; lanes.tow(t); }
  function restore(t) { t.npc = t.tip = t.alert = t.pull = null; t.loose = t.wrecked = t.fallen = t.bare = t.hazard = false; t.vx = t.vz = undefined; if (t.w0) { t.width = t.w0; t.height = t.h0; } t.group.rotation.z = t.group.rotation.x = 0; }

  // Puts the group of a loose vehicle where its body is. A vehicle on its side rests on the edge it rolled over.
  function pose(t, dt) {
    const n = t.npc || t, a = t.tip?.angle || 0, s = Math.sin(a), c = Math.cos(a), w = t.w0, h = t.h0, up = (x, z) => ctx.groundAt ? seenFrom(t.y ?? eye.y, () => ctx.groundAt(x, z)) : t.y || 0, fx = Math.sin(n.yaw), fz = Math.cos(n.yaw), y = up(n.x, n.z), q = t.length * .3, slope = Math.atan2(up(n.x - fx * q, n.z - fz * q) - up(n.x + fx * q, n.z + fz * q), 2 * q);
    t.width = Math.abs(c) * w + Math.abs(s) * h; t.height = Math.abs(c) * h + Math.abs(s) * w; if (t.npc) t.npc.width = t.width; t.fallen = Math.abs(a) > .3;
    const lift = Math.max(0, -Math.min(-w / 2 * s, w / 2 * s, -w / 2 * s + h * c, w / 2 * s + h * c)), shift = h / 2 * s, k = dt ? Math.min(1, dt * 12) : 1; t.y = (t.y ?? y) + (y - (t.y ?? y)) * k; t.tilt = (t.tilt || 0) + (slope - (t.tilt || 0)) * k;
    t.group.position.set(n.x + fz * shift, t.y + lift, n.z - fx * shift); t.group.rotation.set(t.tilt, n.yaw, a);
    if (t.wheels) for (const o of t.wheels) { o.mesh.rotation.x = (o.mesh.rotation.x + (t.speed || 0) * dt / o.radius) % 6.283185; if (o.steer) o.mesh.rotation.y = t.steer || 0; }
  }
  let now = 0;
  function update(dt, time) {
    now = time;
    for (const t of [...list]) {
      const n = t.npc; if (!n || t.taken || !t.parked && !t.active) { const i = list.indexOf(t); if (i >= 0) list.splice(i, 1); if (n) restore(t); continue; } n.age += dt; n.y = t.y;
      const rest = !n.awake; if (rest) lie(t, dt); else if (n.st === 'slide') slide(t, dt); else back(t, dt);
      if (!rest || n.awake || n.moved) { n.moved = false; pose(t, dt); if (t.parked) lanes.moved(t); }
      if (!t.parked && t.npc) { t.hazard = !specOf(t.kind).fall && (t.wrecked || t.state === 'shaken'); lanes.lamps(t, t.hazard ? now % .8 < .4 : n.v < .3); }
    }
    for (const t of lanes.movers()) if (t.active && !t.npc && t.v > .4) meetPlayer(t);
    // Strewn parked vehicles: those that block a lane go home when nobody looks.
    for (let i = strewn.length - 1; i >= 0; i--) { const t = strewn[i]; if (t.taken) { strewn.splice(i, 1); continue; } if (now - t.since > 45 && lanes.hidden(t.x, t.z) && lanes.hidden(t.home.x, t.home.z)) { strewn.splice(i, 1); restore(t); Object.assign(t, t.home); t.group.position.set(t.x, t.y, t.z); t.group.rotation.set(0, t.yaw, 0); lanes.moved(t); } }
    blocks.length = 0; for (const t of list) blocks.push(t); for (const t of strewn) blocks.push(t);
  }
  const api = { body, struck, crashed, alarm, mood, honk, update, blocks, list, strewn, recent, restore, touch };
  ctx.npc = api; ctx.crashed = crashed; ctx.crashes = recent; return api;
}
