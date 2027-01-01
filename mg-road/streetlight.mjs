// Lamp posts, the light they throw on the street, headlights and the glow of every lamp.
import { THREE, hash } from './core.mjs';
import { surfaceAt } from './road.mjs';
import { groundBefore } from './ksr.mjs';
import { FX } from './fx.mjs';
import { dummy, shader, floorAt, within, nearLine } from './fxkit.mjs';
import { MAST, MAST_TOP } from './kalasha-site.mjs';

/* ---------- lamp posts for the roads that had none ---------- */

// Is there room for a post at x, z? Not on a carriageway, in the mouth of a side road or gate, in a yard, at a bus stop or against a wall.
export function postRoom(ctx, x, z, skip) {
  const around = [[0, 0], [.6, 0], [-.6, 0], [0, .6], [0, -.6]]; let hit = false; ctx.land?.solid(x, z, .5, () => { hit = true; }); if (hit) return 'wall';
  for (const c of ctx.colliders) if (c !== skip && (c.pts ? Math.hypot(c.pts[0][0] - x, c.pts[0][1] - z) < 90 && around.some(([a, b]) => within(c.pts, x + a, z + b)) : Math.hypot(c.x - x, c.z - z) < c.r + .45)) return 'solid';
  for (const set of [ctx.krr, ctx.ksr, ...(ctx.oss || [])]) for (const r of set?.info?.roads || []) if (nearLine(r.pts, x, z) < Math.max(r.left, r.right) + .3) return 'road';
  for (const r of ctx.roads.concat(ctx.ksr?.tail || [])) {
    if (r.near && !r.near(x, z)) continue; for (const a of r.arms || []) if (nearLine(a.pts, x, z) < a.half + 1.2) return 'mouth';
    for (const p of [...(r.yards || []), r.yard, r.forecourt, r.entry, r.plot]) if (p && within(p, x, z)) return 'yard';
    for (const q of r.shelters || []) if (nearLine([...q.pts, q.pts[0]], x, z) < 2.4) return 'bus stop';
  }
  return around.some(([a, b]) => surfaceAt(ctx, x + a, z + b) === 'road') ? 'road' : '';
}

export function buildPosts(ctx) {
  // Lamps that stand in an imported set with a flyover, on its deck and below it: the head hangs 1.5 m out from the post.
  for (const q of ctx.oss || []) if (q.land?.twofold) for (const l of q.info?.lamps || []) { const a = l.arm * Math.PI / 180, x = l.x + Math.sin(a) * 1.5, z = l.z - Math.cos(a) * 1.5; ctx.lamps.push({ x, z, y: l.y, heads: [[x, l.y + l.H, z]], yaw: Math.PI - a }); }
  const spots = [], ground = (x, z) => ctx.land?.covered(x, z) ? ctx.land.ground(x, z) : ctx.town?.length ? groundBefore(ctx, x, z) : null, apart = (x, z) => spots.every(s => (s.x - x) ** 2 + (s.z - z) ** 2 > 169) && ctx.lamps.every(l => (l.x - x) ** 2 + (l.z - z) ** 2 > 169), free = (x, z) => apart(x, z) && !postRoom(ctx, x, z), SHIFT = [0, 3, -3, 6, -6, 9, -9];
  // Each place is tried on its own side first, then a few metres along, then on the other side.
  const along = (pts, half, step) => { let sum = 0, side = 1; const cum = pts.map((p, i) => i ? sum += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), at = d => { let i = 1; while (i < pts.length - 1 && cum[i] < d) i++; const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = cum[i] - cum[i - 1] || 1, k = (d - cum[i - 1]) / l; return [ax + (bx - ax) * k, az + (bz - az) * k, (bx - ax) / l, (bz - az) / l]; };
    for (let d = 12; d < sum - 4; d += step) { let done = false; for (const k of [side, -side]) for (const e of SHIFT) { if (done || d + e < 4 || d + e > sum - 4) continue; const [x0, z0, tx, tz] = at(d + e), x = x0 - tz * k * half, z = z0 + tx * k * half; if (!free(x, z)) continue; spots.push({ x, z, y: ground(x, z) || 0, yaw: Math.atan2(tz * k, -tx * k) }); done = true; side = -k; } } };
  const every = (n, at) => Array.from({ length: n }, (_, i) => at(i)); for (const set of [ctx.krr, ctx.ksr, ...(ctx.oss || [])]) for (const r of set?.info?.roads || []) if (r.main >= 0) along(r.pts, Math.max(r.left, r.right) + .75, 30);
  for (const q of ctx.oss || []) for (const r of q.roads.slice(1)) along(r.pts.filter((_, i) => i % 8 === 0 && r.cum[i] > r.first && r.cum[i] < r.limit), 7.4, 32);
  for (const r of ctx.town || []) along(r.pts.filter((_, i) => i % 8 === 0 && r.cum[i] > r.front + 4 && r.cum[i] < r.back - 4 && !ctx.land?.covered(...r.pts[i])), r.wide ? 9.5 : r.half(0) + 1.95, 32);
  if (ctx.krr && !ctx.krr.info) along(ctx.krr.line, 7.9, 30); if (ctx.branch) along(every(24, i => ctx.branch.at(12 + i * 10, 0)).map(p => Array.isArray(p) ? p : [p.x, p.z]), 5.6, 30);
  for (const r of [ctx.yey, ...ctx.more].filter(Boolean)) for (let d = 30, n = 0; d < r.length - 12; d += 30, n++) { if (r.medians.some(([a, b]) => d > a - 6 && d < b + 6)) continue; let done = false; for (const side of n % 2 ? [1, -1] : [-1, 1]) for (const e of SHIFT) { const q = d + e; if (done || ![-2, 0, 2].every(k => r.paths(q + k, side))) continue; const [x, z] = r.at(q, side * 9.15), f = r.frame(q); if (!free(x, z)) continue; spots.push({ x, z, y: (r.level || 0) + .12, yaw: Math.atan2(-f.nx * side, -f.nz * side) }); done = true; } }
  if (!spots.length) return null;
  // One shape: a tapered post, a curved arm towards the road and a flat head.
  const parts = [], arm = new THREE.CatmullRomCurve3([[0, 7.1, 0], [0, 7.7, .35], [0, 8.02, 1.1], [0, 8.08, 2]].map(p => new THREE.Vector3(...p))), post = new THREE.CylinderGeometry(.05, .1, 7.2, 8).translate(0, 3.6, 0), foot = new THREE.CylinderGeometry(.17, .2, .3, 8).translate(0, .15, 0), head = new THREE.BoxGeometry(.24, .08, .7).translate(0, 8.06, 2.15);
  for (const g of [post, foot, new THREE.TubeGeometry(arm, 10, .035, 6), head]) parts.push(g.toNonIndexed());
  const metal = new THREE.MeshStandardMaterial({ color: '#8a9092', roughness: .48, metalness: .55 }), group = new THREE.Group(), by = new Map(); for (const s of spots) { const k = Math.floor(s.x / 240) + ',' + Math.floor(s.z / 240); if (!by.has(k)) by.set(k, []); by.get(k).push(s); }
  for (const list of by.values()) for (const g of parts) { const m = new THREE.InstancedMesh(g, metal, list.length); list.forEach((s, i) => { dummy.position.set(s.x, s.y, s.z); dummy.rotation.set(0, s.yaw, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); }); m.castShadow = true; m.computeBoundingSphere(); group.add(m); }
  group.name = 'lamp posts'; ctx.scene.add(group); for (const s of spots) { ctx.colliders.push({ x: s.x, z: s.z, r: .14 }); const f = [Math.sin(s.yaw), Math.cos(s.yaw)]; ctx.lamps.push({ x: s.x + f[0] * 2.15, z: s.z + f[1] * 2.15, y: s.y, heads: [[s.x + f[0] * 2.15, s.y + 8, s.z + f[1] * 2.15]], yaw: s.yaw, post: [s.x, s.z] }); }
  return null;
}

/* ---------- street light: a picture of all light on the ground, and the glow of every lamp ---------- */

export function buildLight(ctx, api) {
  const { renderer, scene, camera } = ctx, BOX = 320, map = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: false }), plan = new THREE.Scene(), eye = new THREE.OrthographicCamera(-BOX / 2, BOX / 2, BOX / 2, -BOX / 2, 0, 10), CARS = 64;
  FX.uLightMap.value = map.texture; FX.uLightBox.value.z = BOX;
  // The mast of the old circle at Pumpwell burns only while that is shown, see ctx.lampMemory below.
  const old = { x: MAST[0], z: MAST[1], y: 0, old: true, heads: Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2; return [MAST[0] + Math.sin(a) * 1.25, (ctx.land?.ground(...MAST) || 9) + .4 + MAST_TOP, MAST[1] + Math.cos(a) * 1.25]; }) }, memory = !!ctx.oss?.some(q => q.name === 'pumpwell'); if (memory) ctx.lamps.push(old);
  const disc = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), pool = o => new THREE.ShaderMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, ...o });
  const place = 'varying vec2 q;void main(){q=position.xz;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}';
  // Each lamp has its own tone: long stretches of sodium or warm white, with odd ones between, a few dead and a few that flicker.
  const spin = 'uniform float uTime;float beat(float f){return f<.5?1.:step(.32,fract(sin(floor(uTime*13.+f*7.))*43758.5))*step(.2,fract(uTime*.13+f));}';
  for (const [i, l] of ctx.lamps.entries()) { const mast = l.heads.length > 2, r = hash(i, 3), led = hash(Math.floor(l.x / 260) * 7 + Math.floor(l.z / 260) * 13, 5) < .42 !== hash(i, 4) < .1, k = .85 + .3 * hash(i, 6); l.flicker = !mast && r > .97 ? 1 + i % 9 : 0; l.tint = (led ? [1, .84, .62] : [1, .62, .28]).map(v => v * k); if (!mast && r < .03) { l.tint = [0, 0, 0]; l.heads = []; } } if (memory) Object.assign(old, { tint: [.62, .58, .5], flicker: 0 });
  const lampDisc = disc.clone(), tone = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, ctx.lamps.length) * 4), 4); lampDisc.setAttribute('tone', tone); ctx.lamps.forEach((l, i) => tone.setXYZW(i, ...(l.old ? [0, 0, 0] : l.tint), l.flicker));
  const lamps = new THREE.InstancedMesh(lampDisc, pool({ uniforms: { uTime: FX.uTime }, vertexShader: 'attribute vec4 tone;varying vec3 c;' + spin + place.replace('q=position.xz;', 'q=position.xz;c=tone.rgb*beat(tone.w);'), fragmentShader: 'varying vec2 q;varying vec3 c;void main(){float r=min(1.,dot(q,q));gl_FragColor=vec4(c*pow(1.-r,1.8)/(1.+2.4*r)*1.75,1.);}' }), Math.max(1, ctx.lamps.length));
  // The light of a street lamp reaches further along the road than across it.
  ctx.lamps.forEach((l, i) => { const [a, b] = l.heads, mast = l.heads.length > 2; dummy.position.set(l.x, 0, l.z); dummy.rotation.set(0, l.yaw ?? (b ? Math.atan2(b[0] - a[0], b[2] - a[2]) : 0), 0); dummy.scale.set(l.old ? 52 : mast ? 30 : 24, 1, l.old ? 52 : mast ? 30 : b ? 17 : 15); dummy.updateMatrix(); lamps.setMatrixAt(i, dummy.matrix); }); lamps.count = ctx.lamps.length; lamps.frustumCulled = false; plan.add(lamps);
  // Dipped headlights: two beams from the bumper, tilted a little to the left as in India, and a faint spill. The matrix also carries the power (scale y) and half the distance between the lamps (height).
  const cones = new THREE.InstancedMesh(disc, pool({ vertexShader: 'varying vec3 m;varying vec2 p;void main(){float R=length(instanceMatrix[2].xyz)*2.;m=vec3(position.x*length(instanceMatrix[0].xyz),(position.z+1.)*.5*R,R);p=vec2(instanceMatrix[1].y,instanceMatrix[3].y);gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 m;varying vec2 p;float beam(float x){float a=x/(.4+m.y*.17);return exp(-a*a);}void main(){float D=m.y,x=m.x-D*.045,w=x/(1.3+D*.38),far=1.-smoothstep(.4,1.,D/m.z),k=(beam(x-p.y)+beam(x+p.y))*.5*smoothstep(.4,5.,D)*far/(1.+D*D/260.)+exp(-w*w)*.16*smoothstep(0.,2.2,D)*far*far;k*=1.-smoothstep(.8,1.,abs(m.x)/(m.z*.27));gl_FragColor=vec4(vec3(1.,.94,.83)*k*p.x,1.);}' }), CARS); cones.frustumCulled = false; plan.add(cones);
  // Glow: a soft disc at every lamp head and vehicle light, bright enough to bloom.
  const points = (n, size) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(n * 4), 4)); const m = new THREE.Points(g, shader({ blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `attribute vec4 tint;${spin}varying vec3 c;varying float far;uniform float uNight,tall;void main(){vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;far=-v.z;c=tint.rgb*beat(tint.w)*uNight;gl_PointSize=clamp(${size.toFixed(2)}*tall*projectionMatrix[1][1]/far,2.,90.);gl_Position.z-=.0006*gl_Position.w;}`,
    fragmentShader: 'varying vec3 c;varying float far;void main(){vec2 p=gl_PointCoord-.5;float r=length(p)*2.,k=exp(-r*r*14.)*3.4+pow(max(0.,1.-r),3.)*.28;gl_FragColor=vec4(c*k*(1.-smoothstep(260.,480.,far)),1.);}' }, { uNight: FX.uNight, uTime: FX.uTime, tall: { value: 720 } })); m.frustumCulled = false; m.renderOrder = 5; scene.add(m); return m; };
  const heads = ctx.lamps.flatMap(l => l.heads.map(h => [...h, l])), still = points(Math.max(1, heads.length), .75); heads.forEach(([x, y, z, l], i) => { still.geometry.attributes.position.setXYZ(i, x, y - .1, z); still.geometry.attributes.tint.setXYZW(i, ...l.tint.map((v, k) => l.old ? 0 : v * [3, 2.9, 3][k]), l.flicker); });
  // on: the mast burns and the lamps of today(x, z) do not.
  ctx.lampMemory = (on, today) => { const lit = l => l.old ? on : !(on && today(l.x, l.z)); ctx.lamps.forEach((l, i) => tone.setXYZW(i, ...(lit(l) ? l.tint : [0, 0, 0]), l.flicker)); tone.needsUpdate = true; const t = still.geometry.attributes.tint; heads.forEach(([, , , l], i) => t.setXYZW(i, ...l.tint.map((v, k) => lit(l) ? v * [3, 2.9, 3][k] : 0), l.flicker)); t.needsUpdate = true; }; if (!heads.length) still.visible = false;
  const moving = points(CARS * 4, .42), black = new THREE.Color(0), ahead = new THREE.Vector3(), P = moving.geometry.attributes.position, T = moving.geometry.attributes.tint;
  return () => {
    const night = FX.uNight.value; still.visible = night > .01 && heads.length > 0; moving.visible = night > .01; if (night <= .01) return;
    still.material.uniforms.tall.value = moving.material.uniforms.tall.value = renderer.domElement.height / 2;
    const near = (ctx.trafficNear?.(camera.position.x, camera.position.z, 170) || ctx.traffic || []).filter(c => !c.parked && !c.taken && (c.x - camera.position.x) ** 2 + (c.z - camera.position.z) ** 2 < 170 * 170).sort((a, b) => (a.x - camera.position.x) ** 2 + (a.z - camera.position.z) ** 2 - (b.x - camera.position.x) ** 2 - (b.z - camera.position.z) ** 2).slice(0, CARS - 1), me = ctx.player; if (me?.inCar) near.unshift({ x: me.x, z: me.z, yaw: me.yaw, length: me.length, width: me.width, y: floorAt(ctx, me.x, me.z), own: true });
    let n = 0, k = 0; for (const c of near) {
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), half = (c.length || 4) / 2, w = (c.width || 1.7) / 2 - .24, y = (c.y ?? floorAt(ctx, c.x, c.z)) + (c.length > 6.5 ? .95 : .72), reach = c.own ? 19 : 12, mid = half + reach + .1, dx = camera.position.x - c.x, dz = camera.position.z - c.z, face = (dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1), lamp = .12 + .95 * Math.max(0, face) ** 3, tail = (.25 + .75 * Math.max(0, -face)) * (c.brake ? 2.2 : 1);
      dummy.position.set(c.x + fx * mid, w < .3 ? 0 : w, c.z + fz * mid); dummy.rotation.set(0, c.yaw, 0); dummy.scale.set(reach * .54, c.own ? 2.1 : .75, reach); dummy.updateMatrix(); cones.setMatrixAt(n++, dummy.matrix);
      for (const [d, red] of [[half + .03, 0], [-half - .03, 1]]) for (const s of w < .3 ? [0] : [-w, w]) { P.setXYZ(k, c.x + fx * d + fz * s, y, c.z + fz * d - fx * s); red ? T.setXYZW(k, 1.5 * tail, .05 * tail, .03 * tail, 0) : T.setXYZW(k, 3 * lamp, 2.75 * lamp, 2.3 * lamp, 0); k++; }
    }
    cones.count = n; cones.instanceMatrix.needsUpdate = true; moving.geometry.setDrawRange(0, k); P.needsUpdate = T.needsUpdate = true;
    const box = FX.uLightBox.value, cell = BOX / 512; camera.getWorldDirection(ahead); box.x = Math.round((camera.position.x + ahead.x * 70) / cell) * cell; box.y = Math.round((camera.position.z + ahead.z * 70) / cell) * cell; eye.position.set(box.x, 5, box.y); eye.up.set(0, 0, -1); eye.lookAt(box.x, 0, box.y); eye.updateMatrixWorld();
    const back = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(); renderer.getClearColor(black); const old = black.clone(); renderer.setClearColor(0, 1); renderer.setRenderTarget(map); renderer.render(plan, eye); renderer.setRenderTarget(back); renderer.setClearColor(old, alpha);
  };
}
