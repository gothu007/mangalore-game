// Dust, smoke, leaves, rain and birds.
import { THREE, rng } from './core.mjs';
import { FX } from './fx.mjs';
import { FOGGY, shader, floorAt, groundPlane } from './fxkit.mjs';

// Street light at a point, for things in the air. Lamps hang at 8 m, so the light thins out above them.
const LAMP = 'uniform sampler2D uLightMap;uniform vec3 uLightBox;uniform float uNight;vec3 lamp(vec3 p,float up){vec2 a=(p.xz-uLightBox.xy)/uLightBox.z+.5;if(uNight<.01||min(a.x,a.y)<0.||max(a.x,a.y)>1.)return vec3(0.);return textureLod(uLightMap,vec2(a.x,1.-a.y),0.).rgb*uNight*(1.-smoothstep(5.,10.,up));}';
const lampU = () => ({ uLightMap: FX.uLightMap, uLightBox: FX.uLightBox, uNight: FX.uNight });
const NOISE = 'float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}';

/* ---------- particles: dust, tyre smoke, exhaust, leaves, temple smoke ---------- */

const DAYLIGHT = { day: [1, .97, .9], evening: [.62, .42, .31], night: [.035, .04, .055] };
export function buildDust(ctx) {
  const N = 700, g = new THREE.BufferGeometry(), pos = new Float32Array(N * 3), look = new Float32Array(N * 4), kind = new Float32Array(N * 4), list = Array.from({ length: N }, () => ({ life: 0, span: 1 })); let next = 0;
  for (const [name, a, n] of [['position', pos, 3], ['look', look, 4], ['kind', kind, 4]]) g.setAttribute(name, new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage));
  // kind: size in metres, turn, 1 for a leaf, seed. A puff is moved half its size towards the camera, so the ground does not cut it.
  const cloud = new THREE.Points(g, shader({ vertexShader: `attribute vec4 look,kind;varying vec4 c;varying vec4 kd;uniform float tall,floorY;uniform vec3 light;${LAMP}${FOGGY.v}
      void main(){vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;float z=max(.4,-mvPosition.z);vec4 q=projectionMatrix*vec4(mvPosition.xy,-max(.2,z-(kind.z>.5?.02:kind.x*.5)),1.);gl_Position.z=q.z/q.w*gl_Position.w;
        c=vec4(look.rgb*(light+lamp(position,position.y-floorY)*.55),look.a*smoothstep(.6,2.2,z));kd=kind;gl_PointSize=min(300.,kind.x*tall*projectionMatrix[1][1]/z);${FOGGY.V}}`,
    fragmentShader: `varying vec4 c;varying vec4 kd;${FOGGY.f}${NOISE}
      void main(){vec2 p=gl_PointCoord-.5;vec3 col=c.rgb*(1.12-.3*gl_PointCoord.y);float s=sin(kd.y),k=cos(kd.y),a;p=mat2(k,s,-s,k)*p;
        if(kd.z>.5){float w=.2*(1.-4.*p.x*p.x);a=step(abs(p.y*(1.+abs(sin(kd.y*1.7))*3.)),w);col*=.8+.4*step(.02,abs(p.y));}
        else{float r=length(p)*2.;a=smoothstep(0.,.95,1.-r+(n(p*3.+kd.w)*.62+n(p*7.5-kd.w)*.38-.5)*1.1)*smoothstep(1.,.55,r);}
        gl_FragColor=vec4(col,a*c.a);if(gl_FragColor.a<.002)discard;${FOGGY.F}}` }, { ...lampU(), tall: { value: 720 }, floorY: FX.uFloor, light: { value: new THREE.Color(1, 1, 1) } }));
  cloud.frustumCulled = false; cloud.renderOrder = 4; ctx.scene.add(cloud);
  const r = rng(515), emit = (x, y, z, o) => { const p = list[next = (next + 1) % N]; Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, size: .4, grow: .8, span: 1, alpha: .3, color: [.6, .55, .48], leaf: 0, spin: r() * 6.28, seed: r() * 50, turn: r() - .5, drag: 1.4, ...o }); p.life = p.span; };
  const smoke = [], temples = ctx.more.flatMap(m => m.name === 'mangala' ? m.site.front && [[m.site.front, m.level]] || [] : m.name === 'kadri' ? [[{ p: [1668, -503], q: [1672, -503] }, 0]] : []); for (const [f, y] of temples) smoke.push({ x: (f.p[0] + f.q[0]) / 2, z: (f.p[1] + f.q[1]) / 2, y });
  let due = 0; ctx.puff = emit;
  // Exhaust at the tail pipe. A small petrol car shows next to nothing; a bus or a lorry gives a dark puff.
  const exhaust = (c, y, big, auto) => { const l = (c.length || 4) / 2, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), w = big ? .8 : .45; emit(c.x - fx * l - fz * w, y + (big ? .45 : .28), c.z - fz * l + fx * w, big ? { vx: -fx * .7, vy: .35, vz: -fz * .7, size: .22, grow: 1.5, span: 1.8, alpha: .2, color: [.1, .095, .09] } : { vx: -fx * .6, vy: .16, vz: -fz * .6, size: .07, grow: .45, span: .9, alpha: auto ? .05 : .014, color: [.4, .42, .46] }); };
  const spray = (c, y, fx, fz, v) => { const k = r() < .5 ? -1 : 1, l = (c.length || 4) * .4, w = (c.width || 1.6) * .4 * k; emit(c.x - fx * l + fz * w, y + .14, c.z - fz * l - fx * w, { vx: fx * v * .25 + (r() - .5), vy: .7 + r() * .7, vz: fz * v * .25 + (r() - .5), size: .18, grow: 1.3, span: .7, alpha: Math.min(.12, v * .009), color: [.5, .53, .56] }); };
  return (dt, time, state) => {
    const cam = ctx.camera.position, s = ctx.drive?.world && ctx.player, wind = .5 + .4 * Math.sin(time * .3), U = cloud.material.uniforms, L = DAYLIGHT[state.time] || DAYLIGHT.day, dim = state.rain ? .5 : 1; U.tall.value = ctx.renderer.domElement.height / 2; U.light.value.setRGB(L[0] * dim, L[1] * dim, L[2] * dim);
    if (s?.inCar && dt > 0) {
      const v = Math.abs(s.speed), fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), y = floorAt(ctx, s.x, s.z), back = s.length / 2, slip = ctx.drive.state().slip || 0, u = ctx.roads.find(q => q.holds?.(s.x, s.z)), off = Math.abs(u ? u.locate(s.x, s.z).u : s.u) > 7.2; due += dt * (v < 3 ? 0 : state.rain ? 40 * Math.min(1, v / 16) : (off ? 34 : 5) * Math.min(1, v / 14));
      for (; due > 1; due--) { if (state.rain) { spray(s, y, fx, fz, v); continue; } const k = r() < .5 ? -1 : 1, w = s.width * .4 * k; emit(s.x - fx * back * .8 + fz * w, y + .14, s.z - fz * back * .8 - fx * w, { vx: fx * v * .16 + (r() - .5), vy: .35 + r() * .5, vz: fz * v * .16 + (r() - .5), size: .3, grow: 1.7, span: 1.5 + r(), alpha: off ? .34 : .06, color: off ? [.44, .31, .21] : [.46, .42, .36] }); }
      if (slip > 1.6 && r() < dt * 50) { const k = r() < .5 ? -1 : 1, w = s.width * .42 * k; emit(s.x - fx * back * .7 + fz * w, y + .12, s.z - fz * back * .7 - fx * w, { vy: .5, vx: r() - .5, vz: r() - .5, size: .35, grow: 2, span: 1.4, alpha: state.rain ? .1 : .3, color: [.6, .6, .61] }); }
      if (r() < dt * (v < 2 ? 7 : 4)) exhaust(s, y, s.length > 6, false);
    }
    // Buses, lorries and autos nearby smoke a little when they pull; in rain their wheels throw up spray.
    const cars = ctx.traffic || []; if (cars.length && r() < dt * 40) { const c = cars[Math.floor(r() * cars.length)]; if (!c.parked && !c.taken && Math.hypot(c.x - cam.x, c.z - cam.z) < 60) { const y = c.y ?? floorAt(ctx, c.x, c.z), big = c.length > 6 || c.kind === 'minitruck', v = Math.abs(c.speed ?? c.v ?? 0); if (c.kind !== 'autoElectric') exhaust(c, y, big, c.kind === 'auto'); if (state.rain && v > 4) for (let i = 0; i < 4; i++) spray(c, y, Math.sin(c.yaw), Math.cos(c.yaw), v); } }
    // A leaf now and then, only in dry air.
    if (!state.rain && r() < dt * 7) { const a = r() * 6.28, d = 5 + r() * 24, x = cam.x + Math.cos(a) * d, z = cam.z + Math.sin(a) * d; emit(x, floorAt(ctx, x, z) + 4 + r() * 4, z, { leaf: 1, vx: wind, vy: -.7, vz: .3, size: .07 + r() * .05, grow: 0, span: 9, alpha: 1, color: r() < .5 ? [.3, .27, .07] : [.3, .17, .06], turn: 1 + r() * 2, drag: 0 }); }
    for (const t of smoke) if (Math.hypot(t.x - cam.x, t.z - cam.z) < 130 && r() < dt * 12) emit(t.x + (r() - .5) * .3, t.y + 1.1, t.z + (r() - .5) * .3, { vx: wind * .2, vy: .6, vz: .1, size: .1, grow: .75, span: 4.5, alpha: .2, color: [.62, .64, .68], drag: .1 });
    let live = 0; for (const p of list) {
      if (p.life <= 0) continue; p.life -= dt; if (p.life <= 0) continue; const k = 1 - p.life / p.span, q = Math.exp(-p.drag * dt); p.vx = p.vx * q + (p.leaf ? p.turn && Math.cos(time * 2 + p.turn * 9) * dt : wind * .35 * dt); p.vz *= q; if (!p.leaf) p.vy *= q; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.spin += p.turn * dt;
      if (p.leaf && p.turn) { const f = floorAt(ctx, p.x, p.z) + .03; if (p.y < f) { p.y = f; p.vx = p.vy = p.vz = 0; p.turn = 0; } }
      const a = live * 3, b = live * 4; pos[a] = p.x; pos[a + 1] = p.y; pos[a + 2] = p.z; look[b] = p.color[0]; look[b + 1] = p.color[1]; look[b + 2] = p.color[2]; look[b + 3] = p.alpha * (p.leaf ? Math.min(1, p.life) : Math.min(1, k * 9) * (1 - k) ** 1.4); kind[b] = p.size + p.grow * k; kind[b + 1] = p.spin; kind[b + 2] = p.leaf; kind[b + 3] = p.seed; live++;
    }
    g.setDrawRange(0, live); for (const n of ['position', 'look', 'kind']) g.attributes[n].needsUpdate = true;
  };
}

/* ---------- rain ---------- */

export function buildRain(ctx) {
  const r = rng(88), { plane, follow } = groundPlane(ctx), eye = { value: ctx.camera.position }, tint = { value: new THREE.Color() }, tall = { value: 720 }, common = () => ({ uTime: FX.uTime, plane: { value: plane }, eye, tint, tall, ...lampU() });
  const FLOOR = 'uniform vec3 plane;uniform vec3 eye;float floorY(vec2 p){return plane.x+dot(p-eye.xz,plane.yz);}';
  // Streaks: a thin near layer and a denser far one. Each drop has its own speed and length and is drawn along its own path.
  const N = 11000, NEAR = 2600, v = new Float32Array(N * 6), e = new Float32Array(N * 4), g = new THREE.BufferGeometry(); for (let i = 0; i < N; i++) { const p = [r(), r(), r()], far = i < NEAR ? 0 : 1; v.set([...p, ...p], i * 6); e.set([0, far, 1, far], i * 4); } g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setAttribute('tail', new THREE.BufferAttribute(e, 2));
  const drops = new THREE.LineSegments(g, shader({ fog: false, vertexShader: `attribute vec2 tail;uniform float uTime;uniform vec3 tint;varying vec4 c;${LAMP}${FLOOR}
    void main(){vec3 s=tail.y<.5?vec3(16.,12.,16.):vec3(62.,24.,62.);float own=fract(position.x*71.3+position.z*13.7);vec3 fall=vec3(1.1+own*.5,-9.-own*3.5,.5),p=mod(position*s+fall*uTime-eye,s)-s*.5+eye;float d=length(p.xz-eye.xz),f=floorY(p.xz);
      float a=tail.y<.5?smoothstep(.7,2.5,d)*smoothstep(8.,6.,d)*.2:smoothstep(5.,9.,d)*smoothstep(31.,20.,d)*.15;c=vec4(tint+lamp(p,p.y-f)*.32,a*(.55+.7*own)*(1.-tail.x*.85)*step(f,p.y));p-=fall*tail.x*(.024+.018*fract(own*7.));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, fragmentShader: 'varying vec4 c;void main(){gl_FragColor=c;}' }, common()));
  // Splashes: a ring of at most 6 cm and three beads thrown up from it, gone after a fifth of a second.
  const M = 5200, sg = new THREE.BufferGeometry(), sp = new Float32Array(M * 3); for (let i = 0; i < M * 3; i++) sp[i] = r(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const rings = new THREE.Points(sg, shader({ fog: false, vertexShader: `uniform float uTime,tall;uniform vec3 tint;varying float k,flat_;varying vec4 c;${LAMP}${FLOOR}
    void main(){float t=uTime*(4.2+position.x*1.6)+position.y*7.,i=floor(t);k=fract(t);vec2 q=fract(position.xz+vec2(fract(i*.3719),fract(i*.7153)));vec3 p=vec3(q.x*20.,0.,q.y*20.);p.xz=mod(p.xz-eye.xz,20.)-10.+eye.xz;p.y=floorY(p.xz)+.022;vec3 to=eye-p;float d=length(to);flat_=clamp(to.y/d,.18,1.);vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;
      float dot_=.06*tall*projectionMatrix[1][1]/max(.5,-v.z);gl_PointSize=max(dot_,1.);c=vec4(tint+lamp(p,0.)*.32,smoothstep(10.,6.,d)*min(1.,dot_*.6));}`, fragmentShader: `varying float k,flat_;varying vec4 c;
    void main(){vec2 p=(gl_PointCoord-.5)*2.;float r=length(vec2(p.x,(p.y-.45)/flat_)),s=.25+.7*k,a=smoothstep(.22,0.,abs(r-s))*(1.-k)*.5;for(int i=-1;i<=1;i++){vec2 o=vec2(float(i)*(.15+.5*k),.45-(3.4*k-3.9*k*k)*(i==0?1.35:.95));a=max(a,smoothstep(.2,.06,length(p-o))*(1.-k)*.8);}gl_FragColor=vec4(c.rgb,a*c.a);}` }, common()));
  // Mist of fine spray just above the ground: wide, faint sheets that drift with the wind.
  const mg = new THREE.InstancedBufferGeometry(), sheet = new THREE.PlaneGeometry(1, 1), MIST = 34, own = new Float32Array(MIST * 4); mg.index = sheet.index; for (const k of ['position', 'uv']) mg.setAttribute(k, sheet.attributes[k]); for (let i = 0; i < own.length; i++) own[i] = r(); mg.setAttribute('own', new THREE.InstancedBufferAttribute(own, 4)); mg.instanceCount = MIST;
  const mist = new THREE.Mesh(mg, shader({ fog: false, side: THREE.DoubleSide, vertexShader: `attribute vec4 own;uniform float uTime;uniform vec3 tint;varying vec2 q;varying float seed;varying vec4 c;${LAMP}${FLOOR}
    void main(){vec2 m=mod(own.xy*84.+vec2(.9,.4)*uTime-eye.xz,84.)-42.;float d=length(m);vec2 a=m/max(d,.01),s=vec2(-a.y,a.x);vec3 p=vec3(m.x+eye.x,0.,m.y+eye.z);p.xz+=s*position.x*(11.+own.z*7.);p.y=floorY(p.xz)+(position.y+.5)*(1.3+own.w*1.3);q=uv;seed=own.z*40.;c=vec4(tint*.9+lamp(p,1.)*.2,smoothstep(6.,14.,d)*smoothstep(42.,32.,d)*.17);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, fragmentShader: `varying vec2 q;varying float seed;varying vec4 c;uniform float uTime;${NOISE}
    void main(){float e=smoothstep(0.,.3,q.x)*smoothstep(1.,.7,q.x)*smoothstep(0.,.22,q.y)*smoothstep(1.,.3,q.y);gl_FragColor=vec4(c.rgb,c.a*e*(.35+n(vec2(q.x*5.+seed+uTime*.12,q.y*1.6-uTime*.1))));}` }, common()));
  for (const [i, m] of [mist, drops, rings].entries()) { m.frustumCulled = false; m.renderOrder = 5 + i * .1; ctx.scene.add(m); }
  return (dt, time, state) => { drops.visible = rings.visible = mist.visible = state.rain; if (!state.rain) return; follow(dt); const n = FX.uNight.value; tint.value.setRGB(.72 - n * .66, .77 - n * .7, .84 - n * .75); tall.value = ctx.renderer.domElement.height / 2; };
}

/* ---------- kites over the town ---------- */

export function buildBirds(ctx) {
  const N = 30, wing = [[0, 0, .28], [.62, 0, .1], [0, 0, -.16], [.62, 0, .1], [.5, 0, -.12], [0, 0, -.16], [.62, 0, .1], [1.15, 0, -.16], [.5, 0, -.12]], body = [[0, 0, .42], [.07, 0, .1], [-.07, 0, .1], [.07, 0, .1], [0, 0, -.3], [-.07, 0, .1], [0, 0, -.2], [.14, 0, -.52], [-.14, 0, -.52]];
  const own = new THREE.InstancedBufferGeometry(), r = rng(61), ring = new Float32Array(N * 4), home = new Float32Array(N * 3); own.setAttribute('position', new THREE.Float32BufferAttribute([...wing, ...wing.map(([x, y, z]) => [-x, y, z]), ...body].flat(), 3));
  // They turn in loose groups in rising air, 55 to 170 m up. Wings span 1.3 to 1.8 m.
  const groups = Array.from({ length: 7 }, () => [r() * 640, r() * 640, 75 + r() * 70]); for (let i = 0; i < N; i++) { const [x, z, y] = groups[Math.floor(r() * r() * 7)], R = 22 + r() * 60; ring.set([r() * 6.28, R, y - 20 + r() * 45, (7 + r() * 3) / R], i * 4); home.set([x + r() * 50, z + r() * 50, .56 + r() * .22], i * 3); }
  own.setAttribute('ring', new THREE.InstancedBufferAttribute(ring, 4)); own.setAttribute('home', new THREE.InstancedBufferAttribute(home, 3)); own.instanceCount = N;
  // Every bird belongs to a place on the map that repeats each 640 m; it shrinks to nothing before it changes over.
  const m = new THREE.Mesh(own, shader({ side: THREE.DoubleSide, transparent: false, depthWrite: true, vertexShader: `attribute vec4 ring;attribute vec3 home;uniform float uTime,floorY;uniform vec3 eye;${FOGGY.v}
    void main(){vec2 o=mod(home.xy-eye.xz,640.)-320.;float edge=smoothstep(320.,285.,max(abs(o.x),abs(o.y))),a=ring.x+uTime*ring.w,flap=sin(uTime*6.+ring.x*9.)*smoothstep(.75,.95,sin(uTime*.37+ring.x*3.)),t=.38;vec3 p=position;p.y+=abs(p.x)*(.16+flap*.5);p*=home.z*edge;p.xy=mat2(cos(t),sin(t),-sin(t),cos(t))*p.xy;vec2 d=vec2(-sin(a),cos(a));
      vec3 w=vec3(p.x*d.y+p.z*d.x+o.x+eye.x+cos(a)*ring.y,p.y+floorY+ring.z+sin(uTime*.13+ring.x)*7.,-p.x*d.x+p.z*d.y+o.y+eye.z+sin(a)*ring.y);vec4 mvPosition=viewMatrix*vec4(w,1.);gl_Position=projectionMatrix*mvPosition;${FOGGY.V}}`, fragmentShader: `uniform vec3 tint;${FOGGY.f} void main(){gl_FragColor=vec4(tint,1.);${FOGGY.F}}` }, { uTime: FX.uTime, floorY: FX.uFloor, eye: { value: ctx.camera.position }, tint: { value: new THREE.Color('#33261b') } }));
  m.frustumCulled = false; ctx.scene.add(m);
  return (dt, time, state) => { m.visible = state.time !== 'night' && !state.rain; };
}
