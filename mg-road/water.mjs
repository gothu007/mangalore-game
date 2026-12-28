// Ponds and temple tanks: green water inside a stone rim. The ground of the level cannot be cut, so the rim stands above it and the steps go down inside.
import { THREE, rng } from './core.mjs';
import { FX } from './fx.mjs';
import { FOGGY, shader, floorAt } from './fxkit.mjs';

const RIM = .9, LEVEL = .3, EDGES = 12; // rim and water above the ground in metres; walls a ripple can mirror
// From the outer foot of the wall over the rim and down the steps: [metres outside the water's edge, height].
const PROFILE = [[1.1, -.35], [1.1, .78], [1.15, .78], [1.15, RIM], [.72, RIM], [.72, .71], [.48, .71], [.48, .52], [.24, .52], [.24, .33], [0, .33], [0, .14], [-.28, .14], [-.28, -.1]];

/* ---------- water ---------- */

const SURFACE = {
  vertexShader: `varying vec3 w;attribute float bank;varying float shore;${FOGGY.v} void main(){vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;shore=bank;vec4 mvPosition=viewMatrix*q;gl_Position=projectionMatrix*mvPosition;${FOGGY.V}}`,
  fragmentShader: `varying vec3 w;varying float shore;uniform float uTime,uWet,uNight,disc;uniform vec3 sun,low,high,glow,cloudC;uniform sampler2D uLightMap;uniform vec3 uLightBox;uniform vec4 edges[${EDGES}];uniform int count;${FOGGY.f}
    float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    float drop(vec2 p){vec2 c=floor(p),f=fract(p)-.5;float a=h(c),k=fract(uTime*1.1+a),d=length(f-(vec2(h(c+7.),h(c+13.))-.5)*.5);return sin((d-k*.45)*40.)*smoothstep(.13,0.,abs(d-k*.45))*(1.-k);}
    // Every layer is turned another way and fades before it gets finer than a dot of the picture.
    float wave(vec2 p,float px){float t=uTime,v=n(mat2(.86,.5,-.5,.86)*p*.8+t*vec2(.16,.1))*.030;v+=n(mat2(.31,.95,-.95,.31)*p*2.1-t*vec2(.21,.3))*.0125*smoothstep(.5,.12,px);v+=n(mat2(-.7,.71,-.71,-.7)*p*5.3+t*vec2(.5,-.4))*.0042*smoothstep(.2,.05,px);if(uWet>0.)v+=(drop(p*2.7)+drop(p*3.9+5.))*.0022*uWet*smoothstep(.09,.02,px);return v;}
    void main(){vec2 p=w.xz;vec3 v=cameraPosition-w;float far=length(v),px=max(length(dFdx(p)),length(dFdy(p))),e=.03,a=wave(p,px);v/=far;
      vec3 nrm=normalize(vec3((a-wave(p+vec2(e,0.),px))/e,1.,(a-wave(p+vec2(0.,e),px))/e)),r=reflect(-v,nrm);r.y=max(abs(r.y),.002);
      float f=.02+.98*pow(1.-max(dot(nrm,v),0.),5.),lum=dot(low+high,vec3(.33)),flat_=length(r.xz);
      // Sky with the same clouds, then the band of trees and houses, then the opposite wall.
      vec3 sky=mix(low,high,pow(r.y,.55));vec2 q=r.xz/(r.y+.18);sky=mix(sky,cloudC*mix(.8,.55,uWet),mix(smoothstep(.5,.85,n(q*1.1+3.)*.65+n(q*2.7)*.35)*.55,.9,uWet));
      float roof=.05+.09*n(vec2(atan(r.z,r.x)*7.,3.));vec3 back=mix(vec3(.05,.075,.03)*lum,sky,smoothstep(roof*.6,roof+.03,r.y));
      float reach=1e3;vec2 d=r.xz/flat_;for(int i=0;i<${EDGES};i++){if(i>=count)break;vec2 b=edges[i].zw-edges[i].xy,o=edges[i].xy-p;float k=d.x*b.y-d.y*b.x;if(abs(k)<1e-4)continue;float t=(o.x*b.y-o.y*b.x)/k,s=(o.x*d.y-o.y*d.x)/k;if(t>.01&&s>=0.&&s<=1.)reach=min(reach,t);}
      float up=reach*r.y/flat_,stair=${(RIM - LEVEL).toFixed(2)};vec3 stone=mix(vec3(.055,.062,.035),vec3(.24,.22,.175),smoothstep(0.,stair,up))*(.8+.35*step(.5,fract(up/.19)))*lum;back=mix(stone,back,smoothstep(stair*.92,stair*1.08,up));
      vec3 deep=mix(vec3(.030,.062,.026),vec3(.058,.092,.034),n(p*.33+uTime*.01)*.7+n(p*1.7)*.3)*lum*mix(.42,1.,smoothstep(.1,1.2,shore));
      vec3 c=mix(deep,back,f)+glow*pow(max(dot(r,sun),0.),520.)*disc*1.1*(1.-uWet)*smoothstep(stair*.9,stair*1.1,up);
      c=mix(c,vec3(.10,.115,.055)*lum,smoothstep(.07,.0,shore-.03*n(p*4.))*.6);
      vec2 at=(p-uLightBox.xy)/uLightBox.z+.5;if(uNight>0.&&min(at.x,at.y)>0.&&max(at.x,at.y)<1.)c+=texture2D(uLightMap,vec2(at.x,1.-at.y)).rgb*uNight*(vec3(.05,.08,.03)+f*.3);
      gl_FragColor=vec4(c,mix(.62,1.,smoothstep(0.,.24,shore)));${FOGGY.F}}`,
};

/* ---------- stone rim and mesh ---------- */

// The outline moved outwards by k metres, with mitred corners.
function offset(pts, k) {
  const n = pts.length, turn = Math.sign(pts.reduce((a, p, i) => { const q = pts[(i + 1) % n]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) || 1;
  const out = pts.map((p, i) => { const q = pts[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l * turn, -(q[0] - p[0]) / l * turn]; });
  return pts.map((p, i) => { const a = out[(i + n - 1) % n], b = out[i], m = k / Math.max(.4, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] + (a[0] + b[0]) * m, p[1] + (a[1] + b[1]) * m]; });
}

function tank(pts, y, access) {
  const r = rng(Math.round(Math.abs(pts[0][0] * 31 + pts[0][1] * 17)) + 3), pos = [], nor = [], col = [], n = pts.length;
  const face = (a, b, c, d, N, tone) => { // four corners in order, turned so that they face N
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], s = (u[1] * v[2] - u[2] * v[1]) * N[0] + (u[2] * v[0] - u[0] * v[2]) * N[1] + (u[0] * v[1] - u[1] * v[0]) * N[2];
    for (const p of s > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) { pos.push(...p); nor.push(...N); const damp = Math.min(1, Math.max(0, (p[1] - y - .3) / .32)), k = tone * (.42 + .58 * damp); col.push(.36 * k, .335 * k * (1.06 - .06 * damp), .275 * k * (.8 + .2 * damp)); }
  };
  const rings = PROFILE.map(([k]) => offset(pts, k)), mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, l = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]) || 1, blocks = Math.max(1, Math.round(l / 1.1)), o = [rings[0][i][0] + rings[0][j][0] - pts[i][0] - pts[j][0], rings[0][i][1] + rings[0][j][1] - pts[i][1] - pts[j][1]], ol = Math.hypot(...o) || 1;
    for (let k = 1; k < PROFILE.length; k++) { const [k0, y0] = PROFILE[k - 1], [k1, y1] = PROFILE[k], rise = Math.sign(y1 - y0), N = rise ? [o[0] / ol * rise, 0, o[1] / ol * rise] : [0, Math.sign(k0 - k1), 0], shift = k % 2 * .5;
      for (let b = 0; b <= blocks; b++) { const t0 = Math.max(0, (b - shift) / blocks), t1 = Math.min(1, (b + 1 - shift) / blocks); if (t1 - t0 < 1e-4) continue; const A = mix(rings[k - 1][i], rings[k - 1][j], t0), B = mix(rings[k - 1][i], rings[k - 1][j], t1), C = mix(rings[k][i], rings[k][j], t1), D = mix(rings[k][i], rings[k][j], t0); face([A[0], y + y0, A[1]], [B[0], y + y0, B[1]], [C[0], y + y1, C[1]], [D[0], y + y1, D[1]], N, .84 + r() * .3); } }
  }
  // Two steps outside, up to the rim, on the short side next to the road.
  const j = (access + 1) % n, a = rings[0][access], b = rings[0][j], l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], out = [(a[0] + b[0] - pts[access][0] - pts[j][0]), (a[1] + b[1] - pts[access][1] - pts[j][1])], ol = Math.hypot(...out), o = [out[0] / ol, out[1] / ol], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], half = Math.min(1.1, l * .3), P = (u, d, h) => [mid[0] + t[0] * u + o[0] * d, y + h, mid[1] + t[1] * u + o[1] * d];
  for (const [d0, d1, h] of [[0, .32, .6], [.32, .64, .3]]) { face(P(-half, d0, h), P(half, d0, h), P(half, d1, h), P(-half, d1, h), [0, 1, 0], 1.05); face(P(-half, d1, -.35), P(half, d1, -.35), P(half, d1, h), P(-half, d1, h), [o[0], 0, o[1]], .92); for (const s of [-1, 1]) face(P(half * s, d0, -.35), P(half * s, d1, -.35), P(half * s, d1, h), P(half * s, d0, h), [t[0] * s, 0, t[1] * s], .9); }
  const foot = [P(-half, 0, 0), P(half, 0, 0), P(half, .64, 0), P(-half, .64, 0)].map(p => [p[0], p[2]]);
  const g = new THREE.BufferGeometry(); for (const [k, v] of [['position', pos], ['normal', nor], ['color', col]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, 3)); return { g, foot };
}

function sheet(pts, y) { // bank = metres from the edge, up to where the water is deep
  const n = pts.length, area = Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % n]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2, girth = pts.reduce((a, p, i) => a + Math.hypot(pts[(i + 1) % n][0] - p[0], pts[(i + 1) % n][1] - p[1]), 0), most = Math.min(1.2, area / girth * .8), rows = [0, .1, .28, .7, 1.2].map(k => Math.min(k, most)).filter((k, i, a) => !i || k > a[i - 1]), rings = rows.map(k => offset(pts, -k)), pos = [], bank = [], put = (p, k) => { pos.push(p[0], y, p[1]); bank.push(k); };
  for (let k = 1; k < rows.length; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; for (const [q, m] of [[i, k - 1], [j, k - 1], [j, k], [i, k - 1], [j, k], [i, k]]) put(rings[m][q], rows[m]); }
  const inner = rings.at(-1); for (const t of THREE.ShapeUtils.triangulateShape(inner.map(p => new THREE.Vector2(...p)), [])) for (const q of t) put(inner[q], rows.at(-1));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('bank', new THREE.Float32BufferAttribute(bank, 1)); return g;
}

export function buildWater(ctx, api) {
  const ponds = (ctx.data.more?.ponds || []).filter(p => p.length > 2); if (!ponds.length) return null;
  const U = api.atmosphere.uniforms, stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88 }), group = new THREE.Group(); group.name = 'ponds'; ctx.scene.add(group);
  const places = ponds.map(pts => {
    const n = pts.length, cx = pts.reduce((a, p) => a + p[0], 0) / n, cz = pts.reduce((a, p) => a + p[1], 0) / n, y = Math.max(floorAt(ctx, cx, cz), ...pts.map(p => floorAt(ctx, ...p))), len = pts.map((p, i) => Math.hypot(pts[(i + 1) % n][0] - p[0], pts[(i + 1) % n][1] - p[1])), short = Math.min(...len);
    const road = i => { const q = pts[(i + 1) % n], x = (pts[i][0] + q[0]) / 2, z = (pts[i][1] + q[1]) / 2; return Math.min(...ctx.more.map(m => { const [a, b] = m.at(m.length - 1, 0); return Math.min(m.locate(x, z).far, Math.hypot(a - x, b - z)); })); }, access = len.map((l, i) => i).filter(i => len[i] < short * 1.5).sort((a, b) => road(a) - road(b))[0];
    const water = shader({ ...SURFACE, side: THREE.DoubleSide, depthWrite: true }, { uTime: FX.uTime, uWet: FX.uWet, uNight: FX.uNight, uLightMap: FX.uLightMap, uLightBox: FX.uLightBox, sun: U.sun, low: U.low, high: U.high, glow: U.glow, cloudC: U.cloudC, disc: U.disc, count: { value: n > EDGES ? 0 : n }, edges: { value: Array.from({ length: EDGES }, (_, i) => new THREE.Vector4(...pts[i % n], ...pts[(i + 1) % n])) } });
    const { g, foot } = tank(pts, y, access), wall = new THREE.Mesh(g, stone), one = new THREE.Group(); wall.castShadow = wall.receiveShadow = true; one.add(wall, new THREE.Mesh(sheet(pts, y + LEVEL), water)); group.add(one);
    ctx.colliders.push({ pts: offset(pts, 1.15), low: true }, { pts: foot, low: true }); return [one, cx, cz];
  });
  return () => { const c = ctx.camera.position; for (const [one, x, z] of places) one.visible = Math.hypot(x - c.x, z - c.z) < 700; };
}
