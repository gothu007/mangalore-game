// Adapted from Mangalore-OSS "mangaluru-3d" (source/mangaluru-3d/src/crash/dents.js), MIT licence, see dist/vendor/MANGALORE-OSS-LICENSE.txt.
// https://github.com/Mangalore-OSS/Mangalore-OSS.github.io
// A knock pushes the shell of the player's car in where it was hit, bares the paint there, and throws chips and dust.
// How deep a dent gets for a given speed is an estimate made to look right.
import { THREE } from './core.mjs';
import { buildBits, shoutOf } from './crash-bits.mjs';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), MOST = 6;
const DEEP = { auto: 0.17, autoElectric: 0.17, bus: 0.24, scooter: 0.05, motorbike: 0.05 };
const fresh = () => ({ list: [], sum: 0, no: 0 });
/** Add a knock to a record. h: from contact() or seenBy(); v: metres a second straight in; part: 0..1.4, how much of it this one takes; y: height of the knock. Returns how deep it went. */
export function dent(D, kind, L, h, v, part = 1, { spread = h.spread ?? 0.6, y = 0.6, rub = false } = {}) {
  const top = DEEP[kind] || 0.27, d = rub ? 0.006 : clamp((v - 1.6) * 0.024 * part, 0, top); if (d <= 0) return 0; const z = L / 2 - h.f, r = clamp(spread * 0.55, 0.26, 0.85), old = D.list.find((q) => Math.hypot(q.x - h.x, q.z - z) < 0.42 && q.px * h.nx - q.pz * h.nf > 0.6); D.no++;
  if (old) { const was = old.d; old.d = Math.min(top, rub ? Math.max(old.d, d) : Math.hypot(old.d, d) + d * 0.15); old.r = Math.max(old.r, r * 0.9); old.s = Math.min(1, old.s + (rub ? 0.3 : 0.2)); D.sum += old.d - was; return old.d - was; }
  const q = { x: h.x, y, z, r, px: h.nx, py: 0, pz: -h.nf, d, s: rub ? 0.55 : 0.2 }; if (D.list.length >= MOST) { let w = 0; D.list.forEach((p, i) => { if (p.d < D.list[w].d) w = i; }); if (D.list[w].d > d) return 0; D.sum -= D.list[w].d; D.list.splice(w, 1); } D.list.push(q); D.sum += d; return d;
}

// Value noise used by the paint damage.
const NOISE = `float rvH(vec3 p){ p=fract(p*.3183099+vec3(.71,.113,.419)); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float rvN(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(rvH(i),rvH(i+vec3(1,0,0)),f.x),mix(rvH(i+vec3(0,1,0)),rvH(i+vec3(1,1,0)),f.x),f.y),mix(mix(rvH(i+vec3(0,0,1)),rvH(i+vec3(1,0,1)),f.x),mix(rvH(i+vec3(0,1,1)),rvH(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
const HEAD = `uniform vec4 uDent[${MOST}],uPush[${MOST}]; uniform float uScr[${MOST}];`;
const VERT = `{ vec2 dg=vec2(0.); for(int i=0;i<${MOST};i++){ float dp=uPush[i].w; if(dp<=0.) continue; vec3 q=position-uDent[i].xyz, pn=uPush[i].xyz; float s=dot(q,pn); vec3 t=q-pn*s; t.y*=.62; float w=exp(-dot(t,t)/(uDent[i].w*uDent[i].w)*1.15), D=dp*w, far=3.4*dp+.06, m=D*(1.-clamp(s/far,0.,1.));
  float bk=sin(position.x*9.+position.y*7.+float(i)*2.1)*sin(position.z*8.-position.y*11.+1.)*.6+sin(position.x*15.-position.z*13.+position.y*17.)*.4; transformed+=pn*m*(1.+.42*bk)+vec3(bk*.1,-.12+bk*.12,0.)*m; /* broad buckles, as thick sheet folds, and it sags a little */ dg.x=max(dg.x,m/.13); dg.y=max(dg.y,w*uScr[i]*step(-.2,.35-abs(s))); } vDn=dg; vDP=position; }`;
const BODY = `if(vDn.x>.01||vDn.y>.02){ float k=smoothstep(.03,.9,vDn.x), n1=rvN(vDP*19.), n2=rvN(vDP*83.+3.), st=rvN(vec3(vDP.x*5.,vDP.y*140.,vDP.z*2.5));
  vec3 fn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))); normal=normalize(mix(normal,fn,k*.5));
  #ifdef USE_CLEARCOAT
    clearcoatNormal=normalize(mix(clearcoatNormal,fn,k*.5));
  #endif
  float cr=1.-abs(rvN(vDP*6.5+11.)*2.-1.), e=n1*.5+n2*.3+cr*.2, chip=smoothstep(.76-.13*k,.785-.13*k,e)*smoothstep(.1,.45,k), rub=smoothstep(.05,.5,vDn.y)*smoothstep(.71,.8,st)*step(.42,n1), bare=clamp(chip+rub*.8,0.,1.), steel=bare*smoothstep(.4,.6,n2); float fold=smoothstep(.9,.99,cr)*k; /* paint goes along the folds first */
  if(gl_FrontFacing){ diffuseColor.rgb*=1.-.3*k*(1.-rvN(vDP*8.))-.3*fold; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.23,.22),bare); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.4,.4,.41),steel); roughnessFactor=mix(roughnessFactor,.55,max(bare,k*.4)); metalnessFactor=mix(metalnessFactor,.7,steel); }
  totalEmissiveRadiance*=1.-smoothstep(.3,.6,vDn.x); }`; // a lamp that is pushed in stays dark

function bent(from, U, paint) {
  const to = from.clone(), base = from.onBeforeCompile, key = from.customProgramCacheKey();
  to.onBeforeCompile = (sh, renderer) => {
    base.call(from, sh, renderer); Object.assign(sh.uniforms, U);
    sh.vertexShader = HEAD + ' varying vec2 vDn; varying vec3 vDP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT);
    if (paint) sh.fragmentShader = NOISE + ' varying vec2 vDn; varying vec3 vDP;\n' + sh.fragmentShader.replace('#include <lights_physical_fragment>', BODY + '\n#include <lights_physical_fragment>');
  };
  to.customProgramCacheKey = () => 'mg-bent-' + paint + '-' + key; return to;
}

export function createCrash(ctx) {
  const bits = buildBits(ctx.scene, (x, z) => 0.02 + (ctx.groundAt?.(x, z) || 0), true), shells = new WeakMap(), at = new THREE.Vector3(), vel = new THREE.Vector3();
  let wait = 0, shout = 0, smoke = 0, ready = false;
  // car: { group, kind, length, x, z, yaw, options? }. The near model is the first LOD level; its first mesh is the painted body.
  function shell(car) {
    if (shells.has(car.group)) return shells.get(car.group);
    const v4 = () => Array.from({ length: MOST }, () => new THREE.Vector4()), U = { uDent: { value: v4() }, uPush: { value: v4() }, uScr: { value: new Array(MOST).fill(0) } };
    let lod = null; car.group.traverse(o => { if (o.isLOD) lod ||= o; });
    const body = lod.levels[0].object.children[0], lamp = lod.parent.children.find(o => o.isMesh);
    const s = { U, body, lamp, clean: body.material, dirty: bent(body.material, U, true), lamps: new Map(), D: fresh() }; shells.set(car.group, s); return s;
  }
  function show(s) {
    s.body.material = s.D.list.length ? s.dirty : s.clean;
    for (let i = 0; i < MOST; i++) { const q = s.D.list[i]; if (!q) { s.U.uPush.value[i].w = 0; s.U.uScr.value[i] = 0; continue; } s.U.uDent.value[i].set(q.x, q.y, q.z, q.r); s.U.uPush.value[i].set(q.px, q.py, q.pz, q.d); s.U.uScr.value[i] = q.s; }
  }
  // Builds the dent and debris shaders before the first knock, which would otherwise freeze the picture for half a second.
  function prepare(car) {
    const s = shell(car), lamp = s.lamp?.material, bentLamp = lamp && bent(lamp, s.U, false);
    s.body.material = s.dirty; if (lamp) { bentLamp.userData = { bentLamp: true }; s.lamps.set(lamp, bentLamp); s.lamp.material = bentLamp; }
    ctx.effects ? ctx.effects.compile() : ctx.renderer.compile(ctx.scene, ctx.camera); s.body.material = s.clean; if (lamp) s.lamp.material = lamp;
  }
  const api = {
    // (x, z) is the point of contact in the world, (nx, nz) points into the car, v is the closing speed in m/s.
    hit(car, { x, z, nx, nz, v, soft = false }) {
      if (v < 1.6 || wait > 0) return 0; wait = 0.12;
      const c = Math.cos(car.yaw), n = Math.sin(car.yaw), dx = x - car.x, dz = z - car.z, s = shell(car);
      const deep = soft ? 0 : dent(s.D, car.kind, 0, { f: -(dx * n + dz * c), x: dx * c - dz * n, nf: -(nx * n + nz * c), nx: nx * c - nz * n, spread: 0.9 }, v, 1, { y: Math.min(0.7, car.height * 0.45) });
      show(s); at.set(x, (car.y || 0) + 0.55, z); vel.set(nx * v * 0.25, 0, nz * v * 0.25);
      if (v > 3) bits.burst(at, vel, clamp(v * 3, 6, 45), ['#e9e3d2', '#d8421f', '#cfe0df', '#6d7276'], 0.03);
      at.y = (car.y || 0) + 0.2; for (let i = 0; i < (v > 6 ? 3 : 1); i++) bits.puff(at, { v: vel }); return deep;
    },
    say(id, x, y, z) { if (shout > 0) return; shout = 1.2; at.set(x, y, z); bits.say(at, shoutOf(id, performance.now() / 4000)); },
    repair(car) { const s = shells.get(car.group); if (s) { s.D = fresh(); show(s); } },
    record(car) { return shells.get(car.group)?.D || null; },
    update(dt, car) {
      if (!ready && car) { ready = true; prepare(car); }
      wait -= dt; shout -= dt; bits.update(dt);
      if (car?.dead && (smoke -= dt) < 0) { smoke = .28; const f = car.length * .4; at.set(car.x + Math.sin(car.yaw) * f, (car.y || 0) + car.height * .55, car.z + Math.cos(car.yaw) * f); bits.puff(at, { color: '#8d8f92', size: .8, up: 1.1, life: 1.8, a: .35 }); } // steam from a dead engine
      const s = car && shells.get(car.group); if (!s || !s.D.list.length || !s.lamp) return;
      // Brake lights swap materials, so the bent copy follows whichever one is on.
      const m = s.lamp.material; if (!m.userData.bentLamp) { if (!s.lamps.has(m)) { const q = bent(m, s.U, false); q.userData = { bentLamp: true }; s.lamps.set(m, q); } s.lamp.material = s.lamps.get(m); }
    },
  };
  return api;
}
