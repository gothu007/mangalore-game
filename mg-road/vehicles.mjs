// Indian street vehicles at true size: smooth lofted bodies, one shared material, one shared atlas.
//
// createVehicle(kind, { color, seed, rider, plate }) -> { group, length, width, height, wheels, setBrake, kind, plateColor }
// plate: any whole number gives the vehicle its own registration. The shader writes it from one row of letters, so it costs
// no texture and no template. A BatchedMesh leaves the option out and calls setColorAt(id, plateOf(kind, n)) instead.
// +z is forward and +x is the vehicle's left. The driver sits on the right (-x).
// Each vehicle draws as one body mesh, one brake lamp mesh and 2 or 3 wheel meshes. Beyond FAR metres it
// becomes one merged low-detail body plus the lamp mesh. Shapes are cached per kind, colour and variant.
import { THREE, rng } from './core.mjs';
import { FX, enrich } from './fx.mjs';

const FAR = 42, VARIANTS = 6;
const { PI, sin, cos, sqrt, abs, min, max, sign } = Math;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => max(a, min(b, v));

// ---------------------------------------------------------------- surfaces
// lit, after dark on driven vehicles: 1 headlamp, 2 indicator, 3 number plate, 4 route board and tubes, 5 bus interior, 6 tail lamp.
// slot: 0 fixed colour, 1 body paint, 2 shirt, 3 trousers, 4 helmet, 5 skin, 6 second body colour.
const skin = (hex, rough = .6, metal = 0, coat = 0, slot = 0, lit = 0) => ({ c: new THREE.Color(hex), rough, metal, coat, slot, lit });
const PAINT = skin('#ffffff', .45, 0, 1, 1), PAINT2 = skin('#ffffff', .45, 0, .9, 6), PLASTIC = skin('#1a1b1d', .62), RUBBER = skin('#19191a', .93), DARK = skin('#0b0b0c', .95);
const CHROME = skin('#c4c8cc', .2, 1), STEEL = skin('#83878a', .42, .85), ALLOY = skin('#a4a8ac', .4, .7), GLASS = skin('#0d1215', .1, 0, 1), LENS = skin('#ffffff', .16, 0, 1), WHITE = skin('#ffffff', .5), BEAM = skin('#ffffff', .16, 0, 1, 0, 1), PLATE = skin('#ffffff', .5, 0, 0, 0, 3), ROUTE = skin('#ffffff', .5, 0, 0, 0, 4);
const RED = skin('#9a100d', .2, 0, 1, 0, 6), AMBER = skin('#d06a10', .25, 0, 1, 0, 2), CLEAR = skin('#d9dde0', .12, .3, 1), SEAT = skin('#22201f', .75), GLOSS = skin('#0f1012', .35, 0, .8), YELLOW = skin('#e0a312', .55, 0, .3);
const SHIRT = skin('#ffffff', .9, 0, 0, 2), TROUSER = skin('#ffffff', .9, 0, 0, 3), HELMET = skin('#ffffff', .35, 0, .9, 4), SKIN = skin('#ffffff', .7, 0, 0, 5), SHOE = skin('#2a211b', .8), HAIR = skin('#14110f', .85);

// ---------------------------------------------------------------- atlas
const ATLAS = 2048, ATLAS_H = 2880, K = 222; // K: pixels per metre on car panels
class Atlas {
  constructor() { this.canvas = document.createElement('canvas'); this.canvas.width = ATLAS; this.canvas.height = ATLAS_H; this.g = this.canvas.getContext('2d'); this.g.fillStyle = '#fff'; this.g.fillRect(0, 0, ATLAS, ATLAS_H); this.shelves = []; this.bottom = 0; this.white = this.cell(12, 12, () => {}); }
  // Reserves w x h pixels and draws into them. Returns a map from local (0..1, 0..1, y up) to texture uv.
  cell(w, h, draw, scale = 0) {
    w = Math.ceil(w); h = Math.ceil(h); const W = w + 6, H = h + 6;
    let s = this.shelves.find(q => q.h >= H && q.h < H * 2.6 && q.x + W <= ATLAS) || this.shelves.find(q => q.h >= H && q.x + W <= ATLAS);
    if (!s) { s = { x: 0, y: this.bottom, h: H }; this.bottom += H; this.shelves.push(s); if (this.bottom > ATLAS_H) console.error('vehicles: atlas is full', this.bottom); }
    const x = s.x + 3, y = s.y + 3; s.x += W;
    const g = this.g; g.save(); g.beginPath(); g.rect(x - 3, y - 3, W, H); g.clip(); g.translate(x, y); if (scale) { g.translate(0, h); g.scale(scale, -scale); } draw(g, w, h); g.restore();
    return (u, v) => [(x + u * w) / ATLAS, 1 - (y + (1 - v) * h) / ATLAS_H];
  }
}
let atlas;

// ---------------------------------------------------------------- mesh builder
class Mold {
  constructor(fine = true) { this.fine = fine; this.v = []; } // vertex: [x,y,z, nx,ny,nz, u,v, skin, tag]
  q(n, least = 4) { return this.fine ? n : max(least, Math.round(n * .5)); }
  tri(a, b, c) { this.v.push(a, b, c); }
  // rows[i][j] = [x,y,z]. Smooth normals across the whole grid.
  grid(rows, sk, { uv, tag = 0, skip, wrap, sym } = {}) {
    const I = rows.length, J = rows[0].length, N = rows.map(r => r.map(() => [0, 0, 0]));
    const face = (a, b, c, out) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2]; out[0] = uy * wz - uz * wy; out[1] = uz * wx - ux * wz; out[2] = ux * wy - uy * wx; return out; };
    const n = [0, 0, 0], acc = (i, j) => { const m = N[i][j]; m[0] += n[0]; m[1] += n[1]; m[2] += n[2]; };
    for (let i = 0; i < I - 1; i++) for (let j = 0; j < J - 1; j++) { const a = rows[i][j], b = rows[i + 1][j], c = rows[i + 1][j + 1], d = rows[i][j + 1]; face(a, b, c, n); acc(i, j); acc(i + 1, j); acc(i + 1, j + 1); face(a, c, d, n); acc(i, j); acc(i + 1, j + 1); acc(i, j + 1); }
    if (wrap) for (let i = 0; i < I; i++) { const a = N[i][0], b = N[i][J - 1]; for (let k = 0; k < 3; k++) a[k] = b[k] = a[k] + b[k]; }
    for (let i = 0; i < I; i++) for (let j = 0; j < J; j++) { const m = N[i][j]; if (sym && abs(rows[i][j][0]) < 1e-5) m[0] = 0; const l = Math.hypot(...m) || 1; m[0] /= l; m[1] /= l; m[2] /= l; }
    const white = atlas.white(.5, .5);
    for (let i = 0; i < I - 1; i++) for (let j = 0; j < J - 1; j++) {
      if (skip?.(i, j)) continue; const k = typeof sk === 'function' ? sk(i, j) : sk;
      const V = (a, b) => { const p = rows[a][b], m = N[a][b], t = uv ? uv(p, a, b, i, j) : white; return [p[0], p[1], p[2], m[0], m[1], m[2], t[0], t[1], k, tag]; };
      const A = V(i, j), B = V(i + 1, j), C = V(i + 1, j + 1), D = V(i, j + 1);
      const area = (p, q, r) => { face(p, q, r, n); return n[0] ** 2 + n[1] ** 2 + n[2] ** 2 > 1e-13; };
      if (area(A, B, C)) this.tri(A, B, C); if (area(A, C, D)) this.tri(A.slice(), C.slice(), D); // copies: shift() moves every entry once
    }
  }
  // Tube along path points [x, y, z, halfWidth, halfThickness, squareness]. Width follows x where possible.
  sweep(path, seg, sk, { cap = true, uv, wide = [1, 0, 0] } = {}) {
    const rows = path.map((p, i) => {
      const a = path[max(0, i - 1)], b = path[min(path.length - 1, i + 1)], t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      let s = new THREE.Vector3(...wide); if (abs(s.dot(t)) > .95) s.set(0, 0, 1); s.addScaledVector(t, -s.dot(t)).normalize(); const o = new THREE.Vector3().crossVectors(t, s), e = 2 / (p[5] || 2), ring = [];
      for (let k = 0; k <= seg; k++) { const w = k / seg * PI * 2 + (seg === 4 ? PI / 4 : 0), c = cos(w), d = sin(w), x = sign(c) * abs(c) ** e * p[3], y = sign(d) * abs(d) ** e * (p[4] ?? p[3]); ring.push([p[0] + s.x * x + o.x * y, p[1] + s.y * x + o.y * y, p[2] + s.z * x + o.z * y]); }
      return ring;
    });
    this.grid(rows, sk, { wrap: true, uv });
    if (cap) for (const e of [0, path.length - 1]) { const p = path[e]; if (p[3] < .004) continue; const mid = rows[e].map(() => p.slice(0, 3)); this.grid(e ? [rows[e], mid] : [mid, rows[e]], sk); }
  }
  rod(a, b, r, sk, seg = 6, r2 = r) { this.sweep([[...a, r], [...b, r2]], this.q(seg, 3), sk, { cap: r > .02 }); }
  // Append a three.js geometry.
  geo(g, sk, x = 0, y = 0, z = 0, [sx, sy, sz] = [1, 1, 1], [rx, ry, rz] = [0, 0, 0]) {
    g = g.index ? g.toNonIndexed() : g; const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)); g.applyMatrix4(m);
    const p = g.attributes.position.array, n = g.attributes.normal.array, w = atlas.white(.5, .5); for (let i = 0; i < p.length; i += 3) this.v.push([p[i], p[i + 1], p[i + 2], n[i], n[i + 1], n[i + 2], w[0], w[1], sk, 0]);
  }
  box(x, y, z, sx, sy, sz, sk, rot) { this.geo(new THREE.BoxGeometry(sx, sy, sz), sk, x, y, z, undefined, rot); }
  ball(x, y, z, rx, ry, rz, sk, seg = 10, rot) { this.geo(new THREE.SphereGeometry(1, this.q(seg, 6), this.q(Math.round(seg * .7), 4)), sk, x, y, z, [rx, ry, rz], rot); }
  // Flat quad from four corners (top left, top right, bottom right, bottom left as seen), filled with an atlas cell.
  quad(tl, tr, br, bl, sk, cell, tag = 0) { const at = cell || (tag ? (u, v) => [u, v] : null); this.grid([[tl, bl], [tr, br]], sk, { tag, uv: at && ((p, i, j) => at(i, 1 - j)) }); }
  // Copies everything added since index `from` to the other side.
  mirror(from = 0) { for (let i = from, e = this.v.length; i < e; i += 3) { const f = q => { const c = q.slice(); c[0] = -c[0]; c[3] = -c[3]; return c; }; this.v.push(f(this.v[i]), f(this.v[i + 2]), f(this.v[i + 1])); } }
  shift(from, x, y, z) { for (let i = from; i < this.v.length; i++) { const q = this.v[i]; q[0] += x; q[1] += y; q[2] += z; } }
  // Remember the current surface as the one that patches are projected onto.
  freeze() { const p = []; for (const q of this.v) p.push(q[0], q[1], q[2]); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); this.target = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); }
  // Projects a shape onto the frozen surface. dir: 'f' from the front (x, y), 'b' from behind (x, y), 's' from the left (z, y).
  // top and bottom are polylines; the patch fills the space between them.
  patch(dir, top, bottom, sk, { nu = 6, nv = 3, off = .006, cell, tag } = {}) {
    nu = this.q(nu, 2); nv = this.q(nv, 1); const along = (l, t) => { const f = t * (l.length - 1), i = min(l.length - 2, Math.floor(f)); return [lerp(l[i][0], l[i + 1][0], f - i), lerp(l[i][1], l[i + 1][1], f - i)]; };
    const ray = new THREE.Raycaster(), d = dir === 'f' ? [0, 0, -1] : dir === 'b' ? [0, 0, 1] : [-1, 0, 0], rows = []; let last = null;
    for (let i = 0; i <= nu; i++) { const row = []; for (let j = 0; j <= nv; j++) { const a = along(top, i / nu), b = along(bottom, i / nu), h = lerp(a[0], b[0], j / nv), y = lerp(a[1], b[1], j / nv);
      ray.set(new THREE.Vector3(...(dir === 's' ? [3, y, h] : [h, y, dir === 'f' ? 9 : -9])), new THREE.Vector3(...d)); const hit = ray.intersectObject(this.target)[0]; const p = hit ? hit.point.toArray() : last ? (dir === 's' ? [last[0], y, h] : [h, y, last[2]]) : [h, y, 0]; last = p.slice();
      const n = hit ? hit.face.normal.clone() : new THREE.Vector3(...d).negate(); if (n.dot(ray.ray.direction) > 0) n.negate(); row.push([p[0] + n.x * off, p[1] + n.y * off, p[2] + n.z * off]); } rows.push(row); }
    this.grid(rows, sk, { tag, uv: cell && ((p, i, j) => cell(i / nu, 1 - j / nv)) });
  }
  // Plates keep their own 0..1 coordinates in surf, and a surf.w of 3 or -3 marks them.
  // Compact indexed template. Colours and tagged uvs are filled in per variant.
  bake() {
    const seen = new Map(), idx = [], pos = [], nor = [], surf = [], uvs = [], meta = [];
    for (const q of this.v) { const key = q.slice(0, 8).map(n => Math.round(n * 2e4)).join() + '|' + q[8].c.getHex() + q[8].rough + q[8].slot + q[8].metal + q[8].lit + '|' + q[9]; let i = seen.get(key); if (i === undefined) { i = meta.length; seen.set(key, i); pos.push(q[0], q[1], q[2]); nor.push(q[3], q[4], q[5]); uvs.push(q[6], q[7]); if (q[8] === PLATE) surf.push(q[6], q[7], q[9] === 'plate2' ? 1 : 0, 3); else surf.push(q[8].rough, q[8].metal, q[8].coat, q[8].lit); meta.push([q[8], q[9]]); } idx.push(i); }
    const f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    return { index: new THREE.BufferAttribute(new Uint16Array(idx), 1), position: f(pos, 3), normal: f(nor, 3), surf: f(surf, 4), dark: f(surf.map((v, i) => i % 4 === 3 ? v === 3 ? -3 : 0 : v), 4), uvs, meta, triangles: idx.length / 3 };
  }
}
// Fills a baked template with one variant's colours, number plate and livery.
function dress(t, slots, cells, on = false) {
  const g = new THREE.BufferGeometry(), n = t.meta.length, col = new Float32Array(n * 3), uv = new Float32Array(t.uvs);
  t.meta.forEach(([s, tag], i) => { const p = slots[s.slot]; col[i * 3] = s.c.r * (p ? p.r : 1); col[i * 3 + 1] = s.c.g * (p ? p.g : 1); col[i * 3 + 2] = s.c.b * (p ? p.b : 1); if (tag) { const m = cells[tag](uv[i * 2], uv[i * 2 + 1]); uv[i * 2] = m[0]; uv[i * 2 + 1] = m[1]; } });
  g.setIndex(t.index); g.setAttribute('position', t.position); g.setAttribute('normal', t.normal); g.setAttribute('surf', on ? t.surf : t.dark); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeBoundingSphere(); return g;
}

// ---------------------------------------------------------------- shared materials
let bodyMaterial, lampOff, lampOn;
// Light on and from a vehicle after dark. The map of street light is seen from above, so paint takes only a part of it, most on the upper faces, and the coat mirrors the lamps overhead.
const PLACE = `#include <project_vertex>
vec4 atV=vec4(transformed,1.);
#ifdef USE_BATCHING
atV=batchingMatrix*atV;
#endif
vAt=(modelMatrix*atV).xyz;`;
const NIGHT = `if(uNight>.001){ vec3 nW=inverseTransformDirection(normal,viewMatrix),vW=normalize(cameraPosition-vAt),lit=vec3(0.),give; vec2 at=(vAt.xz-uLightBox.xy)/uLightBox.z+.5;
  if(at.x>0.&&at.y>0.&&at.x<1.&&at.y<1.) lit=texture2D(uLightMap,vec2(at.x,1.-at.y)).rgb*smoothstep(0.,.08,min(min(at.x,1.-at.x),min(at.y,1.-at.y)));
  float up=smoothstep(-.3,1.,nW.y),high=max(reflect(-vW,nW).y,0.),c=vSurf.w; give=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.6,.1))),.3)*lit*(.05+.3*up)+lit*vSurf.z*(.03*pow(high,4.)+.3*pow(high,40.));
  if(c>.5) give+=c<1.5?diffuseColor.rgb*vec3(1.,.94,.82)*5.:c<2.5?vec3(1.,.42,.05)*.3:c<3.5?diffuseColor.rgb*.3:c<4.5?diffuseColor.rgb*1.25:c<5.5?diffuseColor.rgb*vec3(1.,.9,.72)*2.2:vec3(1.,.04,.025)*1.1;
  totalEmissiveRadiance=emissive+give*uNight; }`;
// Writes KA 19 XX 1234 on one line or two. vPlate: number, letters as a * 26 + b, colour (2 white, 3 yellow, 4 green; less means the painted plate stays).
const NUMBERS = `vec3 plateInk(vec2 q, vec2 dx, vec2 dy) {
        bool two = vSurfV.z > .5, low = two && q.y < .46; vec2 k = two ? low ? vec2(4. / .7, 1. / .4) : vec2(7. / .88, 1. / .34) : vec2(11.5 / .9, 1. / .74);
        float s = (q.x - (two ? low ? .15 : .06 : .05)) * k.x, y = (q.y - (two ? low ? .07 : .56 : .13)) * k.y, t = low ? s + 6. : s < 2. ? s : s < 2.5 ? -1. : s < 4.5 ? s - .5 : s < 5. ? -1. : s < 7. ? s - 1. : s < 7.5 ? -1. : s - 1.5;
        float i = floor(t), n = floor(vPlate.x + .5), l = floor(vPlate.y + .5), ink = 0.;
        if (i >= 0. && i < 10. && y > 0. && y < 1.) { float c = i < 1. ? 20. : i < 2. ? 10. : i < 3. ? 1. : i < 4. ? 9. : i < 5. ? 10. + floor(l / 26.) : i < 6. ? 10. + mod(l, 26.) : mod(floor(n / (i < 7. ? 1000. : i < 8. ? 100. : i < 9. ? 10. : 1.)), 10.);
          vec2 m = k * uGlyphs.zw / vec2(36., 1.); ink = 1. - textureGrad(map, uGlyphs.xy + vec2((c + fract(t)) / 36., y) * uGlyphs.zw, dx * m, dy * m).r; }
        vec2 size = two ? vec2(.26, .14) : vec2(.5, .115), e = min(q, 1. - q) * size; float w = (length(dx * size) + length(dy * size)) + .0004; ink = max(ink, (1. - smoothstep(.0015, .0015 + w, abs(min(e.x, e.y) - .007))) * min(1., .003 / w));
        return vPlate.z < 2.5 ? mix(vec3(.88, .88, .84), vec3(.007), ink) : vPlate.z < 3.5 ? mix(vec3(.86, .48, .005), vec3(.007), ink) : mix(vec3(.012, .254, .06), vec3(.9, .645, .042), ink); }`;
function materials() {
  const map = new THREE.CanvasTexture(atlas.canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const adapt = mat => { mat.onBeforeCompile = s => {
    s.uniforms.uGlyphs = { value: GLYPHS.at };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 surf; attribute vec3 plate; varying vec4 vSurfV; flat varying vec3 vPlate; varying vec3 vObj; varying vec3 vAt;').replace('#include <color_vertex>', 'vColor = color; vPlate = plate;\n#ifdef USE_BATCHING_COLOR\nvPlate = getBatchingColor(getIndirectIndex(gl_DrawID));\n#endif').replace('#include <project_vertex>', PLACE).replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurfV = surf; vObj = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vSurfV; flat varying vec3 vPlate; varying vec3 vObj; varying vec3 vAt; vec4 vSurf; uniform vec4 uGlyphs;
      float vHash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
      float vNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(vHash(i),vHash(i+vec3(1,0,0)),f.x),mix(vHash(i+vec3(0,1,0)),vHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(vHash(i+vec3(0,0,1)),vHash(i+vec3(1,0,1)),f.x),mix(vHash(i+vec3(0,1,1)),vHash(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + NUMBERS).replace('#include <map_fragment>', '#include <map_fragment>\nvSurf = vSurfV; vec2 plateX = dFdx(vSurfV.xy), plateY = dFdy(vSurfV.xy); if (abs(abs(vSurfV.w) - 3.) < .02) { vSurf = vec4(.5, 0., 0., max(vSurfV.w, 0.)); if (vPlate.z > 1.5) diffuseColor.rgb = plateInk(vSurfV.xy, plateX, plateY); }')
      // Near-black texels are glass, rubber or gaps: they keep their own colour instead of the body paint.
      .replace('#include <color_fragment>', `float texLum = dot(diffuseColor.rgb, vec3(.3,.6,.1)), vGlass = 1. - smoothstep(.03, .10, texLum);
        diffuseColor.rgb *= mix(vColor, vec3(1.), vGlass);
        float vDust = clamp(smoothstep(.85, .1, vObj.y) * (.18 + .5 * vNoise(vObj * vec3(5., 7., 3.))) + .05 * vNoise(vObj * 2.3), 0., .5) * (1. - .5 * vSurf.y) * (vSurf.x > .92 ? .4 : 1.);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.27, .20, .145), vDust);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(vSurf.x, .12, vGlass * step(.5, vSurf.z)), .9, vDust);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <lights_physical_fragment>', NIGHT + '\n#include <lights_physical_fragment>\nmaterial.clearcoat = vSurf.z * (1. - vDust * 1.6);');
  }; mat.customProgramCacheKey = () => 'mg-vehicle'; return mat; };
  const base = { vertexColors: true, map, side: THREE.DoubleSide, clearcoat: 1, clearcoatRoughness: .06 };
  bodyMaterial = adapt(new THREE.MeshPhysicalMaterial(base));
  lampOff = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .22, side: THREE.DoubleSide });
  lampOn = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .22, side: THREE.DoubleSide, emissive: '#f01208', emissiveIntensity: 2.4 });
  for (const m of [lampOff, lampOn]) { m.userData.still = true; m.customProgramCacheKey = () => 'mg-lamp'; m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 surf; varying vec4 vSurf; varying vec3 vAt;').replace('#include <color_vertex>', 'vColor = color;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;').replace('#include <project_vertex>', PLACE);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vSurf; varying vec3 vAt;').replace('#include <lights_physical_fragment>', NIGHT + '\n#include <lights_physical_fragment>'); }; }
  for (const m of [bodyMaterial, lampOff, lampOn]) enrich(m); // here already, because the dents are built on top of these
}

// ---------------------------------------------------------------- cars
// profile: centre line from the front bumper over the roof to the rear bumper, [z, y, name].
const CARS = {
  hatchback: { L: 3.7, W: 1.66, H: 1.5, sill: .21, zF: 1.16, zR: -1.24, r: .285, tumble: .17, belt: [[1.1, .9], [0, .95], [-1.6, 1.04]], front: [.52, .6], rear: [.4, .72], posts: [.02, -.86], tail: -1.42,
    profile: [[1.84, .21], [1.85, .36], [1.835, .52], [1.8, .69], [1.69, .82, 'lip'], [1.34, .92], [.98, .985], [.9, 1.0, 'cowl'], [.46, 1.27], [.12, 1.44, 'head'], [-.3, 1.497], [-.85, 1.48], [-1.38, 1.42, 'rhead'], [-1.6, 1.18], [-1.72, .97, 'rglass'], [-1.79, .77], [-1.84, .58], [-1.85, .38], [-1.82, .22]] },
  sedan: { L: 4.2, W: 1.7, H: 1.48, sill: .2, zF: 1.31, zR: -1.24, r: .295, tumble: .17, belt: [[1.2, .9], [0, .95], [-1.6, 1.0]], front: [.55, .6], rear: [.45, .7], posts: [.06, -.78], tail: -1.25,
    profile: [[2.085, .2], [2.1, .36], [2.085, .52], [2.045, .68], [1.92, .805, 'lip'], [1.5, .9], [1.1, .965], [1.02, .985, 'cowl'], [.52, 1.26], [.15, 1.42, 'head'], [-.3, 1.477], [-.68, 1.462], [-1.02, 1.4, 'rhead'], [-1.36, 1.2], [-1.62, 1.06, 'rglass'], [-1.85, 1.035], [-2.02, .99], [-2.07, .84], [-2.1, .6], [-2.09, .38], [-2.06, .23]] },
  suv: { L: 4.3, W: 1.8, H: 1.66, sill: .29, zF: 1.33, zR: -1.27, r: .345, tumble: .15, belt: [[1.2, 1.03], [0, 1.07], [-1.9, 1.13]], front: [.42, .7], rear: [.35, .78], posts: [.1, -.78], tail: -1.62, clad: true,
    profile: [[2.11, .29], [2.15, .42], [2.145, .62], [2.11, .84], [1.98, .985, 'lip'], [1.6, 1.06], [1.12, 1.115], [1.04, 1.13, 'cowl'], [.62, 1.41], [.3, 1.58, 'head'], [-.2, 1.645], [-1.0, 1.638], [-1.66, 1.58, 'rhead'], [-1.9, 1.33], [-2.02, 1.1, 'rglass'], [-2.09, .87], [-2.15, .64], [-2.14, .43], [-2.1, .3]] },
  minitruck: { L: 3.8, W: 1.5, H: 1.85, sill: .4, zF: 1.24, zR: -1.12, r: .265, tumble: .1, belt: [[1.9, 1.0], [.4, 1.04]], front: [.3, .72], rear: [.05, .97], posts: [.72], tail: .6, cab: true,
    profile: [[1.87, .4], [1.9, .5], [1.895, .7], [1.86, .92], [1.8, 1.04, 'cowl'], [1.56, 1.44], [1.38, 1.69, 'head'], [1.12, 1.79], [.8, 1.81], [.56, 1.79], [.5, 1.7, 'rhead'], [.49, 1.2, 'rglass'], [.485, .8], [.48, .42]] },
};
const piecewise = (pts, z) => { const l = [...pts].sort((a, b) => a[0] - b[0]); if (z <= l[0][0]) return l[0][1]; for (let i = 1; i < l.length; i++) if (z <= l[i][0]) return lerp(l[i - 1][1], l[i][1], (z - l[i - 1][0]) / (l[i][0] - l[i - 1][0])); return l.at(-1)[1]; };
// Works out the shape functions of a car once: centre line, belt line, plan outline and arc lengths.
function carShape(c) {
  if (c.shape) return c.shape;
  const P = c.profile, zMax = max(...P.map(p => p[0])), zMin = min(...P.map(p => p[0]));
  const curve = new THREE.CatmullRomCurve3(P.map(p => new THREE.Vector3(0, p[1], p[0])), false, 'centripetal'), steps = 12, line = [], key = {};
  P.forEach((p, i) => { for (let k = 0; k < (i < P.length - 1 ? steps : 1); k++) { const v = curve.getPoint((i + k / steps) / (P.length - 1)); const last = line.at(-1), arc = last ? last.arc + Math.hypot(v.z - last.z, v.y - last.y) : 0; line.push({ z: v.z, y: v.y, arc, node: i + k / steps }); if (!k && p[2]) key[p[2]] = arc; } });
  const half = z => { const [fl, fk] = c.front, [rl, rk] = c.rear; let k = 1; const f = clamp((z - (zMax - fl)) / fl, 0, 1), r = clamp((zMin + rl - z) / rl, 0, 1); k -= (1 - fk) * (1 - sqrt(max(0, 1 - f * f))); k -= (1 - rk) * (1 - sqrt(max(0, 1 - r * r))); return c.W / 2 * k; };
  const roof = c.H, beltAt = z => piecewise(c.belt, z);
  const wall = y => piecewise([[.2, .945], [.36, .982], [.55, 1], [.74, .995], [.95, .968], [1.15, .955]], y * (c.cab ? .85 : c.clad ? .88 : 1));
  const drop = (y, z) => { const nose = min(1, abs(z - zMax) / .3, abs(z - zMin) / .3 + .25); return lerp(.02, y > beltAt(z) + .25 ? .05 : .06, nose); };
  // Cross-section heights at one station.
  const at = s => { const crown = drop(s.y, s.z), E = max(c.sill + .015, s.y - crown), B = min(beltAt(s.z), E - .012), hw = half(s.z), bx = hw * wall(max(B, c.sill)), ex = max(.12, bx - c.tumble * max(0, E - B - .012) / (roof - beltAt(s.z)) * 1.0); return { crown, E, B, hw, bx, ex }; };
  const byArc = a => { let i = 1; while (i < line.length - 1 && line[i].arc < a) i++; const p = line[i - 1], q = line[i], t = (a - p.arc) / (q.arc - p.arc || 1); return { z: lerp(p.z, q.z, t), y: lerp(p.y, q.y, t), arc: a }; };
  const upper = line.filter(s => s.y > .6 * (c.cab ? 1.35 : 1)), byZ = z => { for (let i = 1; i < upper.length; i++) { const p = upper[i - 1], q = upper[i]; if (p.z >= z && q.z <= z) { const t = (p.z - z) / (p.z - q.z || 1); return { z, y: lerp(p.y, q.y, t), arc: lerp(p.arc, q.arc, t) }; } } return z > upper[0].z ? upper[0] : upper.at(-1); };
  return c.shape = { line, key, at, half, wall, beltAt, byArc, byZ, zMax, zMin, arc: line.at(-1).arc };
}
// Painted panels: windows, pillars, shut lines, grille. Units are metres.
function paintCar(c) {
  const S = carShape(c), len = S.zMax - S.zMin + .04, hgt = c.H + .04, z0 = S.zMin - .02;
  const side = atlas.cell(len * K, hgt * K, g => {
    g.translate(-z0, 0); const shade = g.createLinearGradient(0, c.sill, 0, c.sill + .5); shade.addColorStop(0, '#b9b9b9'); shade.addColorStop(1, '#ffffff'); g.fillStyle = shade; g.fillRect(z0 - 1, 0, len + 2, hgt + 1);
    if (c.clad) { g.fillStyle = '#26282a'; g.fillRect(z0 - 1, 0, len + 2, c.sill + .13); for (const w of [c.zF, c.zR]) { g.beginPath(); g.arc(w, c.r, c.r + .135, 0, 7); g.fill(); } }
    else if (!c.cab) { g.fillStyle = '#4a4b4d'; g.fillRect(z0 - 1, 0, len + 2, c.sill + .03); }
    // Soft shading lines pressed into the doors.
    g.lineWidth = .02; for (const [y, col] of [[.66, 'rgba(0,0,0,.13)'], [.685, 'rgba(255,255,255,.5)'], [.4, 'rgba(0,0,0,.10)']]) { g.strokeStyle = col; g.beginPath(); g.moveTo(c.zF - .4, y * c.H / 1.5); g.lineTo(c.zR + .3, y * c.H / 1.5 + .03); g.stroke(); }
    // Windows follow the belt and roof edges.
    const zs = [], upper = [], lower = [], front = c.cab ? 1.74 : S.byArc(S.key.cowl).z + .02; for (let z = front; z >= c.tail; z -= .02) { const q = S.at(S.byZ(z)), hi = q.E - .045, lo = q.B + .02; if (hi - lo > .025) { zs.push(z); upper.push([z, hi]); lower.push([z, lo]); } }
    const glassPath = () => { g.beginPath(); upper.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); const e = lower.at(-1); g.quadraticCurveTo(c.tail - (c.cab ? 0 : .13), lerp(e[1], upper.at(-1)[1], .35), e[0] - (c.cab ? 0 : .03), e[1]); lower.reverse().forEach(p => g.lineTo(...p)); lower.reverse(); g.closePath(); };
    glassPath(); g.lineJoin = 'round'; g.lineWidth = .045; g.strokeStyle = '#101112'; g.stroke(); const tint = g.createLinearGradient(0, S.beltAt(0), 0, c.H); tint.addColorStop(0, '#10171a'); tint.addColorStop(.55, '#242e33'); tint.addColorStop(1, '#141a1d'); g.fillStyle = tint; g.fill();
    g.save(); glassPath(); g.clip(); g.fillStyle = '#07090a'; const yb = S.beltAt(0);
    for (const z of c.cab ? [.85] : [.12, -.72]) { g.beginPath(); g.roundRect(z - .13, yb - .2, .2, .42, .06); g.fill(); g.beginPath(); g.roundRect(z - .12, yb + .23, .12, .16, .04); g.fill(); } // seats and headrests
    g.beginPath(); g.arc(c.cab ? 1.05 : .34, yb + .27, .1, 0, 7); g.fill(); g.beginPath(); g.roundRect(c.cab ? .9 : .19, yb - .1, .26, .3, .1); g.fill(); // driver
    g.lineWidth = .02; g.strokeStyle = '#07090a'; g.beginPath(); g.ellipse(c.cab ? 1.38 : .66, yb + .03, .04, .15, .4, 0, 7); g.stroke(); g.restore();
    // Black pillars and door gaps.
    g.fillStyle = '#121314'; for (const p of c.posts.slice(0, c.cab ? 0 : 2)) { const q = S.at(S.byZ(p)); g.beginPath(); g.moveTo(p + .05, q.B + .01); g.lineTo(p + .01, q.E - .04); g.lineTo(p - .06, q.E - .04); g.lineTo(p - .05, q.B + .01); g.fill(); }
    g.lineWidth = .011; g.strokeStyle = '#1b1b1c'; g.lineCap = 'round'; const low = c.sill + (c.clad ? .13 : .07), roof = z => S.at(S.byZ(z)).E - .02;
    const door = pts => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.stroke(); }, fz = c.cab ? 1.62 : S.byArc(S.key.cowl).z - .1, [pb, pc] = c.posts;
    if (c.cab) door([[fz, S.beltAt(fz)], [fz - .02, .82], [fz - .1, .62], [.72, .55], [.62, .62], [.6, roof(.62)]]);
    else { door([[fz + .02, S.at(S.byZ(fz)).B], [fz + .04, .75], [fz - .02, low], [pb - .02, low], [pb - .01, roof(pb)]]); const arch = c.zR + c.r + .09; door([[pb - .02, low], [arch, low], [arch - .06, low + .18], [pc - .1, .78 * c.H / 1.5], [pc - .1, S.beltAt(pc)], [pc - .04, roof(pc)]]); }
    // Bumper joints and fuel flap.
    if (!c.cab) { door([[c.zF + c.r + .07, .52 * c.H / 1.5], [S.zMax - .12, .6 * c.H / 1.5]]); door([[c.zR - c.r - .06, .56 * c.H / 1.5], [S.zMin + .1, .6 * c.H / 1.5]]); g.lineWidth = .008; g.strokeStyle = '#55585a'; g.beginPath(); g.roundRect(c.zR - .1, .8 * c.H / 1.5, .16, .15, .03); g.stroke(); }
  }, K);
  const wide = c.W / 2 + .02, top = atlas.cell(S.arc * K, wide * K, g => {
    g.fillStyle = '#fff'; g.fillRect(-1, -1, S.arc + 2, 3); const k = S.key, edge = a => S.at(S.byArc(a)).ex, arcAt = (y, rear) => { const l = rear ? [...S.line].reverse() : S.line; return l.find(s => s.y >= y).arc; };
    const pane = (a, b, inA, inB, seats) => { const shape = i => { g.beginPath(); g.moveTo(a + i, -.1); g.lineTo(a + i, edge(a) - inA - i); for (let t = 0; t <= 1; t += .1) { const p = lerp(a + i, b - i, t); g.lineTo(p, edge(p) - lerp(inA, inB, t) - i); } g.lineTo(b - i, -.1); g.closePath(); }; g.lineJoin = 'round'; g.fillStyle = '#0c0d0e'; shape(0); g.fill();
      const t = g.createLinearGradient(a, 0, b, 0); t.addColorStop(0, '#12191c'); t.addColorStop(.5, '#253036'); t.addColorStop(1, '#0f1416'); g.fillStyle = t; shape(.035); g.fill(); g.save(); shape(.035); g.clip(); g.fillStyle = '#080a0b'; const d = b > a ? 1 : -1; for (const x of seats) { g.beginPath(); g.roundRect(min(a + d * .02, a + d * abs(b - a) * .5), x - .17, abs(b - a) * .48, .34, .08); g.fill(); g.beginPath(); g.ellipse(a + d * abs(b - a) * .58, x, abs(b - a) * .14, .085, 0, 0, 7); g.fill(); } g.restore(); };
    pane(k.cowl + .02, k.head - .02, c.cab ? .05 : .06, .075, [.36]); pane(k.rglass - .05, k.rhead + .04, c.cab ? .16 : .1, c.cab ? .16 : .1, [.36]);
    g.strokeStyle = '#0a0a0b'; g.lineWidth = .016; g.lineCap = 'round'; g.beginPath(); g.moveTo(k.cowl + .05, .04); g.lineTo(k.cowl + .09, .52); g.stroke(); // wiper
    g.strokeStyle = '#1b1b1c'; g.lineWidth = .011; const line = (...p) => { g.beginPath(); p.forEach((q, i) => i ? g.lineTo(...q) : g.moveTo(...q)); g.stroke(); };
    if (!c.cab) {
      g.fillStyle = '#17181a'; g.fillRect(k.cowl - .05, -.1, .08, edge(k.cowl) + .04); // plenum below the windscreen
      const side = a => edge(a) - .035; line([k.lip - .06, 0], [k.lip - .05, side(k.lip) * .8], [k.lip + .06, side(k.lip + .06)], [lerp(k.lip, k.cowl, .5), side(lerp(k.lip, k.cowl, .5))], [k.cowl - .06, side(k.cowl - .06)]);
      g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = .025; line([k.lip + .05, .3], [k.cowl - .08, .46]); g.strokeStyle = 'rgba(255,255,255,.6)'; line([k.lip + .05, .33], [k.cowl - .08, .49]);
      // Boot or tailgate outline and bumper.
      g.strokeStyle = '#1b1b1c'; g.lineWidth = .011; const cut = arcAt(c.H * .42, true); line([cut, 0], [cut, edge(cut) * .86], [k.rglass + .03, edge(k.rglass) - .03], [c.L > 4 && !c.clad ? k.rglass - .03 : k.rhead - .03, edge(k.rhead) - .05], [c.L > 4 && !c.clad ? k.rglass - .03 : k.rhead - .03, 0]);
      g.fillStyle = '#1b1c1e'; const rb = arcAt(c.sill + (c.clad ? .2 : .12), true); g.beginPath(); g.roundRect(rb, -.2, .4, .72, .05); g.fill();
      // Grille and lower intake.
      const slot = (y0, y1, w, r) => { const a = arcAt(y0), b = arcAt(y1); g.beginPath(); g.roundRect(a, -.3, b - a, .3 + w, r); return [a, b]; };
      const h = c.H / 1.5; g.fillStyle = '#0d0e0f'; const [ga, gb] = slot(.27 * h, .4 * h, .46, .05); g.fill(); g.strokeStyle = '#2b2d2f'; g.lineWidth = .008; for (let a = ga + .03; a < gb; a += .03) line([a, 0], [a, .42]);
      g.fillStyle = '#0d0e0f'; const [ua, ub] = slot(.52 * h, .635 * h, c.clad ? .5 : .4, .03); g.fill(); g.strokeStyle = c.clad ? '#2f3234' : '#a9adb0'; g.lineWidth = .014; line([(ua + ub) / 2, .09], [(ua + ub) / 2, c.clad ? .48 : .38]); g.strokeStyle = '#8f9396'; g.lineWidth = .012; slot(.52 * h, .635 * h, c.clad ? .5 : .4, .03); g.stroke();
      
    } else { g.fillStyle = '#17181a'; const a = arcAt(.42), b = arcAt(.6); g.fillRect(0, -.1, b, 1.2); g.fillStyle = '#0d0e0f'; g.beginPath(); g.roundRect(arcAt(.76), -.2, .08, .56, .02); g.fill(); g.fillStyle = '#d5d8da'; g.beginPath(); g.ellipse(arcAt(.9), 0, .03, .045, 0, 0, 7); g.fill(); }
  }, K);
  c.cells = { side: (z, y) => side((z - z0) / len, y / hgt), top: (arc, x) => top(arc / S.arc, abs(x) / wide) };
}
const HEADLAMP = {}, WHEEL = {};
function paintCommon() {
  HEADLAMP.car = atlas.cell(128, 72, (g, w, h) => { g.fillStyle = '#0f1214'; g.fillRect(-4, -4, w + 8, h + 8); g.fillStyle = '#aeb6bb'; g.beginPath(); g.roundRect(4, 5, w - 8, h - 10, 12); g.fill(); g.fillStyle = '#3a4247'; g.beginPath(); g.roundRect(9, 10, w - 18, h - 20, 10); g.fill(); g.fillStyle = '#c9d1d6'; g.fillRect(10, h - 20, w - 24, 5); for (const [x, r, a, b] of [[38, 19, '#cfd7dc', '#6d777d'], [84, 21, '#eef2f4', '#8a949a']]) { const q = g.createRadialGradient(x, h / 2, 2, x, h / 2, r); q.addColorStop(0, a); q.addColorStop(.35, b); q.addColorStop(.8, '#d3dade'); q.addColorStop(1, '#4b5358'); g.fillStyle = q; g.beginPath(); g.arc(x, h / 2, r, 0, 7); g.fill(); } g.fillStyle = '#d98324'; g.fillRect(w - 16, 16, 9, h - 34); });
  HEADLAMP.round = atlas.cell(72, 72, (g, w) => { const q = g.createRadialGradient(36, 34, 3, 36, 36, 36); q.addColorStop(0, '#fbfcfc'); q.addColorStop(.3, '#8d979d'); q.addColorStop(.75, '#dfe5e8'); q.addColorStop(.9, '#59636a'); q.addColorStop(1, '#1b1e20'); g.fillStyle = q; g.fillRect(-4, -4, w + 8, w + 8); g.strokeStyle = 'rgba(40,50,55,.35)'; for (let x = 12; x < 64; x += 8) { g.beginPath(); g.moveTo(x, 6); g.lineTo(x, 66); g.stroke(); } });
  const disc = (base, draw) => atlas.cell(176, 176, (g, w) => { g.translate(w / 2, w / 2); g.scale(w / 2, w / 2); g.fillStyle = base; g.fillRect(-1.1, -1.1, 2.2, 2.2); draw(g); g.fillStyle = 'rgba(80,50,25,.16)'; g.fillRect(-1.1, -1.1, 2.2, 2.2); });
  const nuts = (g, r, n = 5) => { g.fillStyle = '#33373a'; for (let i = 0; i < n; i++) { g.beginPath(); g.arc(cos(i / n * 2 * PI + .3) * r, sin(i / n * 2 * PI + .3) * r, .035, 0, 7); g.fill(); } };
  WHEEL.alloy = disc('#0c0d0e', g => { for (let i = 0; i < 5; i++) { g.save(); g.rotate(i * 2 * PI / 5); g.fillStyle = '#c3c7ca'; g.beginPath(); g.moveTo(-.1, .1); g.lineTo(-.2, .99); g.lineTo(-.06, .99); g.lineTo(0, .45); g.lineTo(.06, .99); g.lineTo(.2, .99); g.lineTo(.1, .1); g.fill(); g.strokeStyle = '#7f8589'; g.lineWidth = .02; g.stroke(); g.restore(); } g.strokeStyle = '#cdd1d4'; g.lineWidth = .07; g.beginPath(); g.arc(0, 0, .96, 0, 7); g.stroke(); g.fillStyle = '#b4b9bc'; g.beginPath(); g.arc(0, 0, .24, 0, 7); g.fill(); nuts(g, .16); g.fillStyle = '#4b5054'; g.beginPath(); g.arc(0, 0, .09, 0, 7); g.fill(); });
  WHEEL.cover = disc('#b9bdc0', g => { g.strokeStyle = '#8b9195'; g.lineWidth = .03; g.beginPath(); g.arc(0, 0, .95, 0, 7); g.stroke(); for (let i = 0; i < 7; i++) { g.save(); g.rotate(i * 2 * PI / 7); g.fillStyle = '#1b1d1f'; g.beginPath(); g.moveTo(-.07, .42); g.lineTo(-.17, .84); g.quadraticCurveTo(0, .9, .17, .84); g.lineTo(.07, .42); g.fill(); g.restore(); } g.fillStyle = '#d2d5d7'; g.beginPath(); g.arc(0, 0, .2, 0, 7); g.fill(); g.fillStyle = '#7d8387'; g.beginPath(); g.arc(0, 0, .1, 0, 7); g.fill(); });
  WHEEL.steel = disc('#6f7376', g => { const q = g.createRadialGradient(0, 0, .2, 0, 0, 1); q.addColorStop(0, '#8b8f92'); q.addColorStop(.6, '#5b5f62'); q.addColorStop(.75, '#8f9396'); q.addColorStop(1, '#4b4f52'); g.fillStyle = q; g.fillRect(-1, -1, 2, 2); g.fillStyle = '#131415'; for (let i = 0; i < 10; i++) { g.beginPath(); g.ellipse(cos(i / 10 * 2 * PI) * .68, sin(i / 10 * 2 * PI) * .68, .1, .07, i / 10 * 2 * PI, 0, 7); g.fill(); } g.fillStyle = '#4d5154'; g.beginPath(); g.arc(0, 0, .3, 0, 7); g.fill(); nuts(g, .42, 5); g.fillStyle = '#26282a'; g.beginPath(); g.arc(0, 0, .17, 0, 7); g.fill(); });
}
// Wheel facing +x with its centre at the origin.
function wheel(m, r, w, face, rim = .66) {
  const seg = m.fine ? 15 : 10, from = m.v.length, P = [[-w * .5, r * .84], [-w * .36, r], [w * .36, r], [w * .5, r * .9], [w * .5, r * (rim + .02)], [w * .4, r * rim]], ring = ([x, q]) => Array.from({ length: seg + 1 }, (_, k) => [x, cos(k / seg * 2 * PI) * q, sin(k / seg * 2 * PI) * q]);
  m.grid((m.fine ? P : P.filter((_, i) => i !== 3)).map(ring), RUBBER, { wrap: true });
  m.grid([[w * .4, r * rim], [w * .3, r * rim * .62], [w * .36, .0001]].map(ring), skin('#ffffff', .38, .35, .3), { wrap: true, uv: p => face(.5 + p[2] / (r * rim) / 2, .5 + p[1] / (r * rim) / 2) }); return from;
}
function wheelPair(m, r, w, track, face, rim) { const from = wheel(m, r, w, face, rim); m.shift(from, track / 2, 0, 0); m.mirror(from); m.rod([-track / 2, 0, 0], [track / 2, 0, 0], .035, DARK, 4); }
const plateQuad = (m, tag, x, y, z, w, h, back, tilt = 0) => { const s = back ? 1 : -1, f = back ? -1 : 1, t = tilt * h; m.box(x, y, z - f * .006, w + .02, h + .02, .008, PLASTIC, [back ? tilt : -tilt, 0, 0]); m.quad([x + s * w / 2, y + h / 2, z - f * t / 2 + f * .004], [x - s * w / 2, y + h / 2, z - f * t / 2 + f * .004], [x - s * w / 2, y - h / 2, z + f * t / 2 + f * .004], [x + s * w / 2, y - h / 2, z + f * t / 2 + f * .004], PLATE, null, tag); };

// Round fog lamp in a dark bezel, laid onto the bumper.
function fog(m, x, y) { const arc = (r, f) => [-1, -.7, 0, .7, 1].map(t => [x + t * r, y + f * r * sqrt(1 - t * t)]); m.patch('f', arc(.062, 1), arc(.062, -1), PLASTIC, { nu: 4, nv: 1 }); m.patch('f', arc(.04, 1), arc(.04, -1), skin('#ffffff', .16, 0, 1), { nu: 4, nv: 1, off: .012, cell: HEADLAMP.round }); }
function carBody(m, kind, c, lamps) {
  const S = carShape(c), n = c.profile.length - 1, sub = m.fine ? 2 : 1, st = [];
  for (let i = 0; i <= n * sub; i++) st.push(S.line[Math.round(i * 12 / sub)]);
  const R = c.r + .055, arches = c.cab ? [c.zF] : [c.zF, c.zR], A = m.fine ? 7 : 5; // wheel arch stations
  for (const w of arches) { for (let k = -1; k <= A + 1; k++) { const a = clamp(k / A, 0, 1) * PI, edge = k < 0 || k > A, z = w + cos(a) * (R + (edge ? .004 : 0)); for (let i = st.length - 1; i > 0; i--) if (!st[i].arch && abs(st[i].z - z) < .085 && st[i].y > c.sill + .3) st.splice(i, 1); st.push({ ...S.byZ(z), arch: edge ? c.sill : c.r + sin(a) * R }); }
    st.forEach((s, i) => { if (!s.arch && s.y > c.sill + .3 && abs(s.z - w) < R) st[i] = { ...s, arch: max(c.sill, c.r + sqrt(R * R - (s.z - w) ** 2)) }; }); } // stations inside the arch must follow it too
  st.sort((a, b) => a.arc - b.arc);
  const F = m.fine ? [0, .3, .65, 1] : [0, .5, 1], G = m.fine ? [.5, .93, 1] : [1], T = m.fine ? [.94, .6, 0] : [.8, 0], sideRows = F.length + G.length;
  const rows = st.map(s => { const q = S.at(s), low = s.arch ? min(s.arch, q.B - .02) : min(c.sill, q.B - .002), flare = s.arch ? .012 : 0, row = [];
    for (const f of F) { const y = lerp(low, q.B, f); row.push([q.hw * S.wall(y) + flare * (1 - f), y, s.z]); }
    for (const f of G) row.push([lerp(q.bx, q.ex, f), lerp(q.B, q.E, f === .93 ? .95 : f), s.z]);
    for (const f of T) row.push([q.ex * f, s.y - q.crown * f ** 2.6 * .9, s.z]); return row; });
  m.grid(rows, PAINT, { sym: true, uv: (p, a, b, i, j) => j < sideRows - 1 ? c.cells.side(p[2], p[1]) : c.cells.top(st[a].arc, p[0]) });
  m.mirror(0); m.freeze(); const from = m.v.length;
  // Wheel wells: lip, dark liner and inner wall.
  for (const w of arches) { const arc = st.filter(s => s.arch && abs(s.z - w) < R + .01), edge = arc.map(s => { const x = S.half(s.z) * S.wall(s.arch) + .012; return [x, s.arch, s.z]; }); m.grid([edge, edge.map(p => [p[0] - .03, p[1], p[2]])], c.clad ? PLASTIC : PAINT); m.grid([edge.map(p => [p[0] - .03, p[1], p[2]]), edge.map(p => [p[0] - .32, p[1], p[2]]), edge.map(p => [p[0] - .32, c.sill, p[2]])], DARK); }
  // Mirror and handles.
  const mz = S.byArc(S.key.cowl).z - (c.cab ? .12 : .2), my = S.beltAt(mz) + .09, mx = S.half(mz) * .95; m.sweep([[mx - .02, my - .05, mz], [mx + .06, my - .02, mz]].map(p => [...p, .03, .02]), 4, PLASTIC); m.sweep([[mx + .13, my + .02, mz + .055, .03, .025], [mx + .13, my + .02, mz + .03, .085, .06, 3], [mx + .13, my + .02, mz - .035, .09, .065, 3]], m.q(7, 5), c.cab ? PLASTIC : PAINT);
  if (m.fine) for (const [z, y] of c.cab ? [[.76, .86]] : [[c.posts[0] + .16, .8], [c.posts[1] + .1, .82]]) { const h = y * c.H / 1.5 * (c.cab ? .85 : 1); const x = S.half(z) * S.wall(h); m.sweep([[x - .005, h, z + .08, .012, .012], [x + .022, h, z + .05, .014, .012], [x + .022, h, z - .05, .014, .012], [x - .005, h, z - .08, .012, .012]], 5, c.cab ? PLASTIC : PAINT, { wide: [0, 1, 0] }); }
  const h = c.H / 1.5;
  if (kind === 'hatchback') { m.patch('f', [[.36, .7], [.55, .755], [.73, .765]], [[.4, .6], [.56, .59], [.72, .64]], BEAM, { cell: HEADLAMP.car, nu: 7 }); fog(m, .6, .365);
    lamps.target = m.target; lamps.patch('b', [[.56, 1.0], [.66, 1.02], [.745, 1.0]], [[.58, .72], [.68, .72], [.755, .74]], RED, { nu: 6, nv: 4, off: .016 }); m.patch('b', [[.575, .72], [.755, .74]], [[.59, .665], [.75, .68]], AMBER, { nu: 5, nv: 1, off: .014 }); m.patch('s', [[-1.6, 1.0], [-1.69, .99]], [[-1.58, .76], [-1.72, .74]], RED, { nu: 2, nv: 3, off: .011 }); }
  if (kind === 'sedan') { m.patch('f', [[.38, .67], [.58, .745], [.76, .765]], [[.42, .575], [.6, .575], [.75, .65]], BEAM, { cell: HEADLAMP.car, nu: 7 }); fog(m, .62, .35);
    lamps.target = m.target; lamps.patch('b', [[.46, .9], [.62, .93], [.735, .945]], [[.47, .77], [.62, .755], [.738, .745]], RED, { nu: 7, nv: 3, off: .012 }); m.patch('b', [[.36, .885], [.46, .9]], [[.37, .79], [.47, .77]], CLEAR, { nu: 2, nv: 2 }); m.patch('s', [[-1.72, .93], [-1.95, .94]], [[-1.8, .77], [-1.965, .74]], RED, { nu: 3, nv: 2, off: .011 }); m.box(0, .865, -2.082, .56, .03, .02, ALLOY); }
  if (kind === 'suv') { m.patch('f', [[.5, .93], [.68, .955], [.8, .955]], [[.51, .78], [.68, .775], [.8, .81]], BEAM, { cell: HEADLAMP.car, nu: 6 }); m.patch('f', [[.58, .55], [.76, .56]], [[.58, .44], [.74, .44]], GLOSS, { nu: 3, nv: 2 }); m.patch('f', [[.62, .535], [.7, .535]], [[.62, .46], [.7, .46]], CLEAR, { nu: 1, nv: 1, off: .012 });
    lamps.target = m.target; lamps.patch('b', [[.56, 1.08], [.7, 1.1], [.8, 1.1]], [[.57, .92], [.7, .88], [.815, .84]], RED, { nu: 6, nv: 3, off: .014 }); m.patch('b', [[.57, .92], [.7, .88], [.815, .84]], [[.58, .885], [.7, .84], [.815, .79]], AMBER, { nu: 6, nv: 1, off: .013 }); m.patch('s', [[-1.8, 1.09], [-1.98, 1.09]], [[-1.84, .94], [-2.0, .84]], RED, { nu: 2, nv: 2, off: .011 });
    m.sweep([[.62, 1.6, .15], [.63, 1.655, .02], [.63, 1.675, -.7], [.62, 1.655, -1.45], [.61, 1.58, -1.55]].map(p => [...p, .016, .014]), 5, STEEL); }
  if (kind === 'minitruck') { m.patch('f', [[.4, .87], [.64, .87]], [[.4, .7], [.64, .7]], BEAM, { cell: HEADLAMP.car, nu: 4 }); m.patch('f', [[.4, .67], [.64, .67]], [[.4, .635], [.64, .635]], AMBER, { nu: 3, nv: 1 }); }
  m.mirror(from); lamps.mirror(0);
  if (c.cab) return;
  for (const [f, y] of [[1, kind === 'suv' ? .8 : .6], [-1, kind === 'sedan' ? .96 : kind === 'suv' ? .98 : .86]]) { const hit = new THREE.Raycaster(new THREE.Vector3(0, y, f * 9), new THREE.Vector3(0, 0, -f)).intersectObject(m.target)[0].point.z; m.ball(0, y, hit, .055, .038, .014, CHROME, 8); }
  // Floor, plates, exhaust, aerial.
  m.box(0, c.sill + .05, 0, c.W * .84, .04, c.L * .9, DARK);
  const frontZ = S.zMax + .012, ry = kind === 'sedan' ? .47 : kind === 'suv' ? .72 : .5, ray = new THREE.Raycaster(new THREE.Vector3(0, ry, -9), new THREE.Vector3(0, 0, 1)), rz = ray.intersectObject(m.target)[0].point.z;
  plateQuad(m, 'plate', 0, .45 * h, frontZ, .5, .115, false); plateQuad(m, 'plate', 0, ry, rz - .018, .5, .115, true);
  m.rod([-.45, c.sill + .02, S.zMin + .25], [-.45, c.sill + .02, S.zMin + .02], .026, STEEL, 6);
  if (kind === 'hatchback') { m.rod([0, 1.47, -.95], [0, 1.62, -1.12], .004, PLASTIC, 3); }
  if (kind === 'suv') m.sweep([[0, 1.62, -1.5, .6, .014, 4], [0, 1.6, -1.72, .58, .014, 4], [0, 1.585, -1.77, .56, .006, 4]], m.q(8, 4), PAINT);
}
function buildCar(kind) { return (m, lamps, W) => {
  const c = CARS[kind], track = c.W - .235, tw = kind === 'suv' ? .215 : .18, face = c.cab ? WHEEL.steel : W.alloy ? WHEEL.alloy : WHEEL.cover;
  carBody(m, kind, c, lamps);
  const half = side => q => { const f = wheel(q, c.r, tw, face); q.shift(f, track / 2, 0, 0); if (side < 0) { q.mirror(f); q.v.splice(f, (q.v.length - f) / 2); } q.shift(f, -side * track / 2, 0, 0); };
  if (c.cab) truckBed(m, lamps, c);
  return [{ at: [track / 2, c.r, c.zF], r: c.r, steer: true, build: half(1) }, { at: [-track / 2, c.r, c.zF], r: c.r, steer: true, build: half(-1) }, { at: [0, c.r, c.zR], r: c.r, steer: false, build: q => wheelPair(q, c.r, tw, track, face) }];
}; }
function truckBed(m, lamps, c) {
  const y0 = .72, y1 = 1.08, z1 = .4, z0 = -1.88, x = .73, zm = (z0 + z1) / 2, len = z1 - z0, from = m.v.length;
  m.box(.36, .5, -.65, .07, .12, 2.4, PLASTIC); m.box(x, (y0 + y1) / 2, zm, .035, y1 - y0, len, PAINT); m.box(x + .012, y1, zm, .06, .035, len + .02, PAINT); m.box(x + .012, y0 + .01, zm, .06, .05, len, PAINT);
  for (let i = 0; i <= 6; i++) m.box(x + .025, (y0 + y1) / 2, lerp(z1 - .04, z0 + .04, i / 6), .03, y1 - y0, .045, PAINT); // pressed ribs
  m.rod([x - .02, y1, z1], [x - .02, 1.62, z1], .018, PAINT, 6); m.sweep([[.6, .66, c.zR + .36], [.6, .68, c.zR], [.6, .6, c.zR - .34]].map(p => [...p, .1, .012, 5]), 6, PLASTIC); m.box(.6, .42, c.zR - .36, .2, .3, .012, RUBBER);
  lamps.box(.6, .58, z0 - .012, .11, .09, .03, RED); m.box(.49, .58, z0 - .012, .1, .09, .03, AMBER); m.mirror(from); lamps.mirror(0);
  m.box(0, y0, zm, 1.44, .04, len, skin('#5b554b', .85)); m.box(0, .52, zm, .9, .16, 1.9, DARK); m.box(0, (y0 + y1) / 2, z0, 1.48, y1 - y0, .035, PAINT); m.box(0, (y0 + y1) / 2, z1, 1.48, y1 - y0, .035, PAINT); for (const q of [-.45, 0, .45]) m.box(q, (y0 + y1) / 2, z0 - .02, .05, y1 - y0 - .04, .03, PAINT);
  m.rod([-.71, 1.62, z1], [.71, 1.62, z1], .018, PAINT, 6); m.rod([-.71, 1.36, z1], [.71, 1.36, z1], .014, PAINT, 6); m.box(0, .5, z0 + .02, 1.3, .07, .06, PLASTIC);
  const load = rng(7), sack = [skin('#b9a98a', .95), skin('#d9d4c6', .95), skin('#8f7f63', .95)]; for (let i = 0; i < 6; i++) { const a = i % 2 ? .34 : -.34, z = .02 - Math.floor(i / 2) * .52; m.sweep([[a - .3, 0, 0, .02, .05], [a - .24, 0, 0, .2, .11, 3], [a + .22, 0, 0, .21, .12, 3], [a + .3, 0, 0, .02, .05]].map(p => [p[0], .86 + load() * .05, z + load() * .05, p[3], p[4], p[5]]), m.q(8, 5), sack[i % 3], { wide: [0, 0, 1] }); }
  plateQuad(m, 'plate', 0, .58, z0 - .03, .42, .11, true); plateQuad(m, 'plate', 0, .52, 1.915, .42, .11, false); m.box(0, .56, 1.2, 1.2, .3, .9, DARK);
}

// ---------------------------------------------------------------- people
// Left side joints are given; the right side mirrors them unless passed.
function person(m, { hip, neck, hand, elbow, knee, foot, helmet, shirt = SHIRT, spread = .19, bare = false }) {
  const [hy, hz] = hip, [ny, nz] = neck, mid = (a, b, t) => lerp(a, b, t), s = m.q(7, 5);
  m.sweep([[0, hy - .07, hz, .15, .11, 2.4], [0, hy + .04, hz, .165, .125, 2.4], [0, mid(hy, ny, .4), mid(hz, nz, .4) - .02, .15, .115, 2.4], [0, mid(hy, ny, .72), mid(hz, nz, .72) - .01, .185, .125, 2.4], [0, ny - .05, nz, .16, .085, 2.2], [0, ny + .01, nz, .06, .055]], m.q(9, 6), shirt);
  const from = m.v.length, sh = [spread, ny - .09, nz];
  m.sweep([[sh[0] - .02, sh[1] + .02, sh[2], .058], [...elbow.map((v, i) => mid(sh[i], v, .5)), .055], [...elbow, .046]], s, shirt); m.sweep([[...elbow, bare ? .038 : .046], [...hand, .032]], s, bare ? SKIN : shirt); m.ball(...hand, .042, .042, .05, SKIN, 6);
  m.sweep([[.09, hy - .02, hz, .088, .09], [...[.09, hy - .02, hz].map((v, i) => mid(v, knee[i], .55)), .08], [...knee, .063]], s, TROUSER); m.sweep([[...knee, .063], [...foot, .045]], s, TROUSER); m.sweep([[foot[0], foot[1] - .05, foot[2] - .07, .04, .035], [foot[0], foot[1] - .055, foot[2] + .05, .045, .03], [foot[0], foot[1] - .065, foot[2] + .15, .03, .018]], m.q(6, 4), SHOE); m.mirror(from);
  m.rod([0, ny - .02, nz], [0, ny + .1, nz + .015], .052, SKIN, 7); const y = ny + .19, z = nz + .03;
  if (helmet) { m.ball(0, y + .01, z - .01, .128, .138, .15, HELMET, 12); m.grid(Array.from({ length: 9 }, (_, i) => { const a = lerp(-1.15, 1.15, i / 8); return [.075, .02, -.045].map((dy, j) => [sin(a) * [.12, .139, .137][j], y + dy, z - .01 + cos(a) * [.143, .164, .162][j]]); }), GLASS); m.sweep([[-.112, y - .05, z + .02], [-.08, y - .085, z + .1], [0, y - .09, z + .135], [.08, y - .085, z + .1], [.112, y - .05, z + .02]].map(p => [...p, .03, .042, 3]), 6, HELMET); }
  else { m.ball(0, y - .01, z, .078, .112, .098, SKIN, 10); m.ball(0, y + .025, z - .018, .087, .102, .1, HAIR, 10); m.ball(0, y - .02, z + .095, .014, .02, .018, SKIN, 6); }
}

// ---------------------------------------------------------------- autorickshaw
function buildAuto(m, lamps) {
  const s = m.q(12, 6), HOOD = PAINT2, BODY = PAINT; // body paint black or blue, hood yellow or blue
  // Front cowl: a rounded shield swept up from the floor to the dash.
  const U = (hw, zb, zf, n = 2.6) => Array.from({ length: s + 1 }, (_, k) => { const a = lerp(0, PI, k / s), c = cos(a), d = sin(a); return [sign(c) * abs(c) ** (2 / n) * hw, 0, zb + abs(d) ** (2 / n) * (zf - zb)]; });
  const lvl = (y, hw, zb, zf, n) => U(hw, zb, zf, n).map(p => [p[0], y, p[2]]);
  m.grid([lvl(.36, .5, .5, .98), lvl(.46, .56, .46, 1.07), lvl(.62, .585, .44, 1.13), lvl(.82, .59, .44, 1.12), lvl(.96, .585, .44, 1.07), lvl(1.0, .57, .44, 1.03)], BODY); m.freeze();
  m.grid([lvl(1.0, .57, .44, 1.03), lvl(1.0, .4, .44, .6)], PLASTIC); // dash
  m.grid([lvl(1.0, .56, .5, 1.02, 3.4), lvl(1.28, .555, .45, .9, 3.4), lvl(1.55, .54, .38, .76, 3.4)], (i, k) => k === 0 || k === s - 1 ? BODY : LENS, { uv: (p, a, b, i, k) => k === 0 || k === s - 1 ? atlas.white(.5, .5) : WHEEL.autoScreen(1 - b / s, a / 2) });
  m.grid([lvl(1.545, .56, .36, .8, 3.4), lvl(1.6, .575, .34, .84, 3.4), lvl(1.63, .57, .32, .78, 3.4)], HOOD);
  m.patch('f', [[-.42, .9], [0, .93], [.42, .9]], [[-.42, .87], [0, .9], [.42, .87]], YELLOW, { nu: 8, nv: 1, off: .004 });
  let from = m.v.length; for (const x of [.3]) { m.sweep([[x, .76, 1.0, .09], [x, .76, 1.13, .095], [x, .76, 1.145, .085]], m.q(12, 7), CHROME); m.grid([[...Array(m.q(12, 7) + 1)].map((_, k, l) => [x + cos(k / (l.length - 1) * 2 * PI) * .083, .76 + sin(k / (l.length - 1) * 2 * PI) * .083, 1.147]), [...Array(m.q(12, 7) + 1)].map(() => [x, .76, 1.158])], BEAM, { uv: p => HEADLAMP.round(.5 + (p[0] - x) / .17, .5 + (p[1] - .76) / .17) }); } m.ball(.44, .62, .98, .04, .03, .05, AMBER, 8); m.mirror(from);
  // Front mudguard.
  m.sweep([[0, .34, 1.27], [0, .45, 1.2], [0, .485, 1.02], [0, .44, .84], [0, .34, .76]].map((p, i) => [...p, i % 4 ? .1 : .07, .02, 3]), m.q(8, 5), BODY); m.rod([0, .22, 1.0], [0, .55, .92], .03, PLASTIC); m.rod([.075, .22, 1.0], [.075, .46, .95], .016, STEEL); m.rod([-.075, .22, 1.0], [-.075, .46, .95], .016, STEEL);
  // Floor and sills.
  m.box(0, .34, -.15, 1.16, .05, 1.5, DARK); from = m.v.length; m.sweep([[.6, .36, .6], [.62, .36, .3], [.62, .36, -.45]].map(p => [...p, .03, .045, 4]), m.q(8, 4), BODY); m.mirror(from);
  // Rear tub with wheel openings.
  const half = z => .645 - .08 * clamp((-1.0 - z) / .35, 0, 1) ** 2, tz = [-.38, -.5, -.62, -.7, -.78, -.88, -.98, -1.06, -1.15, -1.25, -1.33], lowAt = z => { const d = abs(z + .88); return d < .3 ? .24 + sqrt(.09 - d * d) : .34; };
  from = m.v.length; m.grid(tz.map(z => { const lo = max(.34, lowAt(z)), hi = lerp(.62, .98, clamp((-.38 - z) / .3, 0, 1) ** .6); return [0, .3, .65, 1].map(f => { const y = lerp(lo, hi, f); return [half(z) - .03 * (1 - f) ** 2, y, z]; }); }), BODY); const lip = tz.filter(z => lowAt(z) > .35).map(z => [half(z) - .02, lowAt(z), z]); m.grid([lip, lip.map(p => [p[0] - .25, p[1], p[2]])], DARK); m.mirror(from);
  const back = y => { const w = half(-1.33) - .03 * (1 - (y - .34) / .64) ** 2; return Array.from({ length: 9 }, (_, k) => { const t = lerp(1, -1, k / 8); return [t * w, y, -1.33 - .035 * (1 - abs(t) ** 3)]; }); }; m.grid([.34, .5, .75, .98].map(back), BODY);
  for (const y of [.42, .47, .52, .57]) m.box(0, y, -1.37, .5, .022, .012, DARK); m.box(0, .36, -1.36, 1.1, .05, .05, PLASTIC);
  lamps.box(.47, .72, -1.36, .1, .13, .035, RED); lamps.mirror(0); from = m.v.length; m.box(.47, .625, -1.36, .1, .05, .035, AMBER); m.mirror(from); plateQuad(m, 'plate2', 0, .75, -1.385, .26, .15, true); plateQuad(m, 'plate2', 0, .58, 1.152, .26, .13, false);
  // Hood: canvas roof with a closed rear quarter.
  const hz = [.62, .42, .2, -.1, -.4, -.62, -.72, -.82, -1.0, -1.15, -1.24, -1.3, -1.33], hood = z => { const t = clamp((-.95 - z) / .38, 0, 1), top = lerp(1.7, 1.715, clamp((.62 - z) / .5, 0, 1)) - .5 * (1 - sqrt(max(0, 1 - t * t))) * 1.05, low = z > -.55 ? 1.5 : lerp(1.5, .97, clamp((-.55 - z) / .2, 0, 1)); return { top, low: min(low, top - .1), w: .635 - .02 * t }; };
  const section = z => { const q = hood(z), pts = [[q.w, q.low], [q.w + .005, lerp(q.low, q.top - .14, .5)], [q.w - .005, q.top - .14], [q.w - .035, q.top - .07], [q.w - .1, q.top - .025], [q.w * .5, q.top - .004], [0, q.top]].map(p => [p[0], p[1], z]); return [...pts, ...pts.slice(0, -1).reverse().map(p => [-p[0], p[1], p[2]])]; };
  const hr = hz.map(section); m.grid(hr, (i, j) => (j === 0 || j === 11) && hz[i] > -.6 ? GLOSS : HOOD);
  const end = hr.at(-1), n = end.length; m.grid([end, end.map((p, k) => [lerp(.61, -.61, k / (n - 1)), .97, -1.345])], HOOD); m.quad([.27, 1.13, -1.352], [-.27, 1.13, -1.352], [-.27, 1.0, -1.354], [.27, 1.0, -1.354], GLASS);
  // Posts, rails, seats, handlebar.
  from = m.v.length; m.rod([.585, .98, .46], [.565, 1.55, .37], .02, PLASTIC); m.rod([.6, .36, -.36], [.61, 1.52, -.36], .02, PLASTIC); m.rod([.6, .72, -.36], [.6, .95, -.66], .015, STEEL); m.rod([.56, 1.12, .6], [.72, 1.2, .62], .008, PLASTIC, 4); m.sweep([[.72, 1.15, .62], [.73, 1.29, .62]].map(p => [...p, .05, .014, 3]), 6, PLASTIC); m.rod([.02, 1.02, .52], [.3, 1.06, .42], .013, PLASTIC); m.mirror(from);
  m.rod([0, .36, .8], [0, 1.02, .52], .03, PLASTIC); m.box(.2, 1.03, .66, .2, .1, .12, PLASTIC);
  const cushion = (y, z, w, d, h) => m.sweep([[-w, y, z, .02, h * .7], [-w + .03, y, z, d, h, 4], [w - .03, y, z, d, h, 4], [w, y, z, .02, h * .7]], m.q(10, 6), SEAT, { wide: [0, 0, 1] });
  cushion(.66, .0, .42, .19, .06); m.box(0, .49, -.03, .7, .28, .3, DARK); cushion(.72, -.72, .54, .24, .07); m.sweep([[0, .78, -.98, .53, .06, 4], [0, 1.2, -1.1, .53, .05, 4]], m.q(10, 6), SEAT); m.box(0, .5, -.7, 1.1, .32, .45, DARK); m.sweep([[0, .78, -.24, .36, .03, 4], [0, 1.0, -.28, .36, .03, 4]], m.q(8, 5), SEAT); m.rod([-.6, 1.08, -.36], [.6, 1.08, -.36], .014, STEEL);
  person(m, { hip: [.8, .02], neck: [1.3, .0], hand: [.27, 1.07, .4], elbow: [.31, 1.02, .16], knee: [.17, .78, .44], foot: [.16, .44, .5], shirt: skin('#8c7a4c', .9), bare: true });
  const r = .2, w = .1; return [{ at: [0, r, 1.0], r, steer: true, build: q => { wheel(q, r, w, WHEEL.steel, .56); q.v.splice(q.v.findIndex(v => v[8] !== RUBBER)); q.mirror(0); q.v.splice(q.v.length / 2); const f = q.v.length; wheel(q, r, w, WHEEL.steel, .56); q.v.splice(f, q.v.slice(f).findIndex(v => v[8] !== RUBBER)); q.mirror(f); } }, { at: [0, r, -.88], r, steer: false, build: q => wheelPair(q, r, w, 1.12, WHEEL.steel, .56) }];
}

// ---------------------------------------------------------------- two-wheelers
// Thin wheel seen from both sides: tyre, rim, hub and real gaps between spokes.
function openWheel(m, r, w, spokes = 5, rimR = r - w * .9) {
  const s = m.fine ? 16 : 10, ring = (x, q) => Array.from({ length: s + 1 }, (_, k) => [x, cos(k / s * 2 * PI) * q, sin(k / s * 2 * PI) * q]);
  m.grid([ring(-w * .38, rimR), ring(-w * .5, r - w * .45), ring(-w * .22, r), ring(w * .22, r), ring(w * .5, r - w * .45), ring(w * .38, rimR)], RUBBER, { wrap: true }); m.grid([ring(-w * .38, rimR), ring(-w * .3, rimR - .022), ring(w * .3, rimR - .022), ring(w * .38, rimR)], ALLOY, { wrap: true });
  m.rod([-.05, 0, 0], [.05, 0, 0], .045, STEEL, 8); for (let i = 0; i < spokes; i++) { const a = i / spokes * 2 * PI, l = rimR - .05; m.box(0, cos(a) * (l / 2 + .03), sin(a) * (l / 2 + .03), .022, l, .035, ALLOY, [a, 0, 0]); }
  m.sweep([[.045, 0, 0, r * .42], [.049, 0, 0, r * .42]], m.q(12, 6), STEEL);
}
function buildScooter(m, lamps, { rider }) {
  const s = m.q(12, 6);
  // Leg shield, floorboard and the full rear body.
  m.sweep([[0, .28, .3, .16, .03, 3], [0, .4, .4, .2, .045, 3], [0, .6, .46, .225, .055, 3], [0, .78, .44, .19, .055, 3], [0, .9, .4, .11, .05, 3]], s, PAINT); m.sweep([[0, .5, .4, .17, .02, 3], [0, .8, .385, .14, .02, 3]], s, PLASTIC);
  m.sweep([[0, .28, .36, .15, .035, 4], [0, .265, .15, .17, .04, 4], [0, .28, -.08, .17, .05, 4]], s, PLASTIC);
  m.sweep([[0, .42, .02, .1, .13, 3], [0, .47, -.06, .15, .19, 3], [0, .52, -.28, .185, .2, 2.6], [0, .58, -.52, .17, .165, 2.6], [0, .66, -.74, .11, .1, 2.4], [0, .69, -.84, .05, .05]], s, PAINT); m.freeze();
  m.sweep([[0, .7, .08, .09, .03, 3], [0, .735, -.02, .135, .045, 3], [0, .75, -.25, .15, .05, 3], [0, .775, -.5, .14, .05, 3], [0, .785, -.68, .08, .03, 3]], s, SEAT);
  // Mudguard, fork, handlebar cowl with headlamp.
  m.sweep([[0, .34, .86], [0, .425, .81], [0, .475, .66], [0, .43, .5]].map((p, i) => [...p, [.03, .065, .078, .065][i], .025, 2.6]), m.q(8, 5), PAINT); m.rod([.055, .23, .63], [.03, .5, .53], .017, STEEL); m.rod([-.055, .23, .63], [-.03, .5, .53], .017, STEEL); m.rod([0, .45, .54], [0, .92, .38], .03, PLASTIC);
  m.sweep([[0, .93, .28, .1, .05, 2.5], [0, .95, .36, .15, .075, 2.5], [0, .94, .45, .13, .075, 2.5], [0, .925, .5, .08, .05, 2.5]], s, PAINT); const f0 = m.target; m.freeze(); m.patch('f', [[-.09, .965], [0, .985], [.09, .965]], [[-.075, .905], [0, .885], [.075, .905]], BEAM, { cell: HEADLAMP.round, nu: 6, nv: 3 }); m.patch('f', [[-.16, .7], [-.09, .685]], [[-.15, .66], [-.09, .655]], AMBER, { nu: 2, nv: 1 }); m.patch('f', [[.09, .685], [.16, .7]], [[.09, .655], [.15, .66]], AMBER, { nu: 2, nv: 1 }); m.target = f0;
  let from = m.v.length; m.rod([.1, .96, .36], [.33, 1.0, .27], .017, PLASTIC); m.rod([.2, .97, .34], [.27, 1.12, .33], .006, PLASTIC, 4); m.ball(.29, 1.15, .33, .055, .04, .014, PLASTIC, 8); m.rod([.24, .985, .33], [.33, 1.0, .31], .006, STEEL, 4); m.mirror(from);
  // Engine, exhaust (right side), stand, grab rail, tail lamp, plate.
  m.box(.07, .27, -.5, .12, .15, .38, PLASTIC); m.sweep([[-.12, .27, -.2, .02], [-.15, .26, -.35, .03], [-.16, .28, -.48, .055], [-.17, .32, -.78, .06], [-.17, .325, -.82, .03]], m.q(8, 5), STEEL); if (!rider) m.rod([.1, .22, -.12], [.17, .03, -.02], .011, STEEL, 4); from = m.v.length; m.rod([.13, .72, -.5], [.1, .79, -.86], .011, STEEL); m.mirror(from); m.rod([.1, .79, -.86], [-.1, .79, -.86], .011, STEEL);
  lamps.sweep([[-.08, .68, -.835, .02, .03], [0, .69, -.875, .025, .04], [.08, .68, -.835, .02, .03]], 6, RED); m.sweep([[0, .6, -.78], [0, .48, -.88], [0, .34, -.93]].map(p => [...p, .08, .01, 4]), 6, PLASTIC); plateQuad(m, 'plate2', 0, .5, -.905, .2, .115, true, .3);
  if (rider) person(m, { hip: [.86, -.2], neck: [1.36, -.1], hand: [.3, 1.0, .27], elbow: [.29, 1.03, .05], knee: [.15, .74, .26], foot: [.13, .38, .2], helmet: true });
  const r = .225, w = .09; return [{ at: [0, r, .64], r, steer: true, build: q => openWheel(q, r, w, 5, .13) }, { at: [0, r, -.6], r, steer: false, build: q => openWheel(q, r, w, 5, .13) }];
}
function buildBike(m, lamps, { rider }) {
  const s = m.q(10, 6), r = .3, zF = .66, zR = -.64;
  m.sweep([[0, .78, .3, .07, .05], [0, .85, .24, .125, .1, 2.4], [0, .87, .08, .145, .115, 2.4], [0, .83, -.08, .1, .085, 2.4], [0, .79, -.16, .06, .05]], s, PAINT); m.ball(0, .975, .1, .035, .012, .035, CHROME, 8);
  m.sweep([[0, .8, -.1, .08, .03, 3], [0, .81, -.22, .12, .04, 3], [0, .825, -.5, .125, .04, 3], [0, .86, -.74, .08, .03, 3]], s, SEAT); m.sweep([[0, .68, -.2, .1, .08, 2.6], [0, .7, -.42, .11, .08, 2.6], [0, .78, -.7, .085, .05, 2.6], [0, .84, -.86, .045, .03]], s, PAINT);
  // Frame, engine, exhaust.
  m.rod([0, .8, .36], [0, .35, .28], .02, PLASTIC); m.rod([0, .76, .3], [0, .72, -.3], .02, PLASTIC); m.sweep([[0, .3, .2, .1, .08, 4], [0, .34, .02, .12, .12, 4], [0, .36, -.18, .1, .1, 4]], m.q(8, 5), STEEL); for (let i = 0; i < 4; i++) m.box(0, .485 + i * .036, .16 + i * .008, .2, .014, .16, i % 2 ? ALLOY : PLASTIC); m.sweep([[-.13, .33, .02, .075], [.13, .33, .02, .075]], m.q(10, 6), ALLOY);
  m.sweep([[-.05, .5, .25, .018], [-.1, .33, .3, .02], [-.13, .24, .12, .022], [-.14, .26, -.35, .025], [-.15, .3, -.42, .045], [-.155, .38, -.92, .05]], m.q(8, 5), CHROME); m.box(.1, .33, -.4, .02, .05, .5, PLASTIC, [-.08, 0, 0]); if (!rider) m.rod([.12, .28, 0], [.19, .03, .06], .011, STEEL, 4);
  let from = m.v.length; m.rod([.075, r, zF], [.075, .62, .53], .024, STEEL, 7); m.rod([.075, .62, .53], [.075, .94, .4], .018, CHROME, 6); m.rod([.08, r, zR], [.08, .4, -.15], .018, PLASTIC); m.rod([.1, r + .03, zR], [.1, .72, -.5], .02, CHROME); m.rod([.1, .34, -.05], [.2, .34, -.05], .012, STEEL, 4); m.rod([.05, .97, .4], [.32, 1.02, .28], .014, PLASTIC); m.rod([.32, 1.02, .28], [.38, 1.02, .24], .02, RUBBER); m.rod([.22, 1.0, .32], [.29, 1.16, .32], .006, PLASTIC, 4); m.ball(.31, 1.19, .32, .055, .038, .014, PLASTIC, 7); m.ball(.17, .82, .5, .025, .025, .035, AMBER, 6); m.rod([.1, .8, .48], [.17, .82, .5], .007, PLASTIC, 4); m.ball(.14, .74, -.86, .022, .022, .03, AMBER, 6); m.rod([.11, .84, -.45], [.07, .93, -.86], .011, STEEL, 4); m.mirror(from);
  // Headlamp cowl, mudguards, tail.
  m.sweep([[0, .92, .42, .06, .05, 2.5], [0, .88, .5, .12, .115, 2.5], [0, .85, .585, .1, .095, 2.5]], s, PAINT, { cap: false }); m.sweep([[0, .85, .575, .098, .09, 2.5], [0, .848, .6, .07, .065, 2.5], [0, .847, .605, .002, .002]], s, BEAM, { cap: false, uv: p => HEADLAMP.round(.5 + p[0] / .2, .5 + (p[1] - .85) / .2) }); m.sweep([[0, .97, .42, .07, .02, 3], [0, 1.0, .45, .07, .02, 3]], 8, PLASTIC); m.rod([-.09, .92, .43], [.09, .92, .43], .02, PLASTIC);
  const guard = (z, a, b, sk, w) => m.sweep(Array.from({ length: m.fine ? 6 : 4 }, (_, i) => { const t = lerp(a, b, i / ((m.fine ? 6 : 4) - 1)); return [0, r + cos(t) * (r + .04), z + sin(t) * (r + .04), w, .014, 2.6]; }), 6, sk); guard(zF, -.9, 1.0, PAINT, .065); guard(zR, -1.75, .3, PLASTIC, .07);
  lamps.sweep([[0, .84, -.86, .07, .035, 3], [0, .835, -.9, .055, .025, 3]], 8, RED); m.sweep([[0, .78, -.84], [0, .62, -.98]].map(p => [...p, .06, .01, 4]), 6, PLASTIC); plateQuad(m, 'plate2', 0, .64, -.985, .2, .115, true, .4);
  if (rider) person(m, { hip: [.92, -.24], neck: [1.4, -.08], hand: [.35, 1.03, .26], elbow: [.33, 1.05, .04], knee: [.19, .72, .2], foot: [.16, .4, -.04], helmet: true });
  return [{ at: [0, r, zF], r, steer: true, build: q => openWheel(q, r, .085, 5) }, { at: [0, r, zR], r, steer: false, build: q => openWheel(q, r, .1, 5) }];
}

// ---------------------------------------------------------------- city bus
// Invented operators and route boards.
const LIVERIES = [
  { main: '#e3b51c', second: '#2456a8', third: '#ffffff', kn: 'ಕಡಲು', en: 'KADALU', board: ['7', 'ಸ್ಟೇಟ್ ಬ್ಯಾಂಕ್ - ಲೇಡಿಹಿಲ್', 'STATE BANK - LADYHILL'] },
  { main: '#2f9e44', second: '#f2f2ee', third: '#f08a1c', kn: 'ನವಿಲು', en: 'NAVILU', board: ['19', 'ಲಾಲ್‌ಬಾಗ್ - ಕದ್ರಿ', 'LALBAGH - KADRI'] },
  { main: '#c2272d', second: '#efe9dc', third: '#1f2f6b', kn: 'ತುಳುನಾಡು', en: 'TULUNADU', board: ['45', 'ಸುರತ್ಕಲ್ - ಸ್ಟೇಟ್ ಬ್ಯಾಂಕ್', 'SURATHKAL - STATE BANK'] },
  { main: '#efeae0', second: '#b81f28', third: '#d8343a', kn: 'ಕ.ರಾ.ರ.ಸಾ.ನಿಗಮ', en: 'KSRTC', board: ['', 'ಮಂಗಳೂರು - ಬೆಂಗಳೂರು', 'MANGALURU - BENGALURU'] },
];
const FONT = '"Nirmala UI", "Noto Sans Kannada", Arial, sans-serif';
const fit = (g, text, x, y, w, px, weight = 700) => { do g.font = `${weight} ${px--}px ${FONT}`; while (g.measureText(text).width > w && px > 6); g.fillText(text, x, y); };
const BUS = { L: 10, W: 2.5, y0: .42, belt: 1.42, head: 2.3, top: 2.72, r: .48, zF: 2.85, zR: -2.3 };
function paintBus() {
  for (const v of LIVERIES) {
    v.side = atlas.cell(1450, 138, (g, w, h) => { const t = (x, y) => [x * w, y * h]; g.fillStyle = v.main; g.fillRect(-4, -4, w + 8, h + 8);
      const wave = (a, b, col, k) => { g.fillStyle = col; g.beginPath(); g.moveTo(...t(-.01, a)); g.bezierCurveTo(...t(.3, a + k), ...t(.45, a - k * 1.4), ...t(.7, a - k * .4)); g.quadraticCurveTo(...t(.9, a), ...t(1.01, a - .5)); g.lineTo(...t(1.01, b - .5)); g.quadraticCurveTo(...t(.9, b + .1), ...t(.7, b - k * .2)); g.bezierCurveTo(...t(.45, b - k), ...t(.3, b + k), ...t(-.01, b)); g.fill(); };
      wave(.62, 1.1, v.second, .22); wave(.5, .58, v.third, .22); g.fillStyle = v.third; g.fillRect(-4, h * .035, w + 8, h * .05); g.fillStyle = 'rgba(20,20,20,.75)'; g.fillRect(-4, h * .93, w + 8, h);
      g.strokeStyle = 'rgba(0,0,0,.28)'; g.lineWidth = 1.4; for (let x = 60; x < w; x += 118) { g.beginPath(); g.moveTo(x, h * .1); g.lineTo(x, h * .93); g.stroke(); } g.strokeRect(w * .54, h * .3, 96, h * .5); g.strokeRect(w * .36, h * .45, 70, h * .4); g.fillStyle = v.third === '#ffffff' ? v.second : '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; });
    v.face = atlas.cell(250, 130, (g, w, h) => { g.fillStyle = v.main; g.fillRect(-4, -4, w + 8, h + 8); g.fillStyle = v.second; g.beginPath(); g.moveTo(-4, h * .3); g.quadraticCurveTo(w / 2, h * .62, w + 4, h * .3); g.lineTo(w + 4, h * .42); g.quadraticCurveTo(w / 2, h * .76, -4, h * .42); g.fill(); g.fillStyle = '#15171a'; g.beginPath(); g.roundRect(w * .27, h * .56, w * .46, h * .28, 6); g.fill(); g.strokeStyle = '#6a7075'; g.lineWidth = 2; for (let y = .61; y < .84; y += .055) { g.beginPath(); g.moveTo(w * .29, h * y); g.lineTo(w * .71, h * y); g.stroke(); } g.fillStyle = v.third; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, v.en, w / 2, h * .17, w * .8, 26, 800); });
    v.back = atlas.cell(250, 130, (g, w, h) => { g.fillStyle = v.main; g.fillRect(-4, -4, w + 8, h + 8); g.fillStyle = v.second; g.fillRect(-4, h * .1, w + 8, h * .3); g.fillStyle = v.main; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, v.kn + '  ' + v.en, w / 2, h * .26, w * .84, 24, 800); g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 1.5; g.strokeRect(w * .2, h * .46, w * .6, h * .44); g.fillStyle = '#15171a'; for (let y = .54; y < .86; y += .08) g.fillRect(w * .28, h * y, w * .2, 4); g.fillStyle = '#fff'; fit(g, 'SOUND HORN', w * .65, h * .62, w * .26, 12); fit(g, 'STOP', w * .65, h * .76, w * .2, 16); });
    v.screen = atlas.cell(250, 118, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#11171a'); q.addColorStop(.6, '#28333a'); q.addColorStop(1, '#0e1315'); g.fillStyle = q; g.fillRect(-4, -4, w + 8, h + 8); g.fillStyle = '#06080a'; g.fillRect(-4, h * .8, w + 8, h); g.beginPath(); g.arc(w * .27, h * .46, 13, 0, 7); g.fill(); g.beginPath(); g.roundRect(w * .19, h * .56, w * .17, h, 9); g.fill(); g.fillStyle = v.second; g.fillRect(-4, -4, w + 8, h * .2 + 4); g.fillStyle = v.second === '#2456a8' ? '#fff' : v.main; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, v.en, w / 2, h * .11, w * .6, 21, 800); g.fillStyle = '#0b0c0d'; g.fillRect(w / 2 - 3, h * .2, 6, h); });
    v.sign = atlas.cell(260, 56, (g, w, h) => { g.fillStyle = '#121315'; g.fillRect(-4, -4, w + 8, h + 8); g.fillStyle = '#f4f1e4'; g.fillRect(3, 3, w - 6, h - 6); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#b3161b'; fit(g, v.board[0], 27, h / 2 + 1, 40, 36, 800); g.fillStyle = '#14151a'; fit(g, v.board[1], 150, h * .31, 200, 21); g.fillStyle = '#17307a'; fit(g, v.board[2], 150, h * .72, 200, 19); });
    v.name = atlas.cell(260, 34, (g, w, h) => { g.fillStyle = v.second; g.fillRect(-4, -4, w + 8, h + 8); g.fillStyle = v.second === '#2456a8' ? '#fff' : v.main; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, v.kn + '   ' + v.en, w / 2, h * .54, w * .92, 25, 800); });
  }
}
function buildBus(m, lamps) {
  const B = BUS, hw = B.W / 2, hl = B.L / 2, cr = .28, R = B.r + .09, win = []; // window bays along the side
  for (let i = 0; i < 7; i++) win.push([3.42 - i * .98, 2.54 - i * .98]); win.push([4.62, 3.55], [-3.55, -4.55]); const doors = [[4.5, 3.62], [-3.62, -4.42]];
  const zs = new Set([hl - cr, cr - hl]); for (const [a, b] of win) { zs.add(a); zs.add(b); } const arcs = new Map(); for (const w of [B.zF, B.zR]) { const n = m.fine ? 7 : 4; for (let k = -1; k <= n + 1; k++) { const a = clamp(k / n, 0, 1) * PI, edge = k < 0 || k > n, z = w + cos(a) * (R + (edge ? .004 : 0)); arcs.set(z, edge ? B.y0 : B.r + sin(a) * R); zs.add(z); } }
  for (const z of zs) for (const w of [B.zF, B.zR]) if (!arcs.has(z) && abs(z - w) < R) arcs.set(z, B.r + sqrt(R * R - (z - w) ** 2)); // window lines above a wheel follow the arch
  const side = [...zs].sort((a, b) => b - a), nc = m.fine ? 4 : 2, ring = [], push = (x, z, nx, nz, kind) => ring.push({ x, z, nx, nz, kind });
  // Ring order: left side front to back, rear, right side back to front, front.
  for (const z of side) push(hw, z, 1, 0, 'L'); for (let k = 1; k <= nc; k++) { const a = k / nc * PI / 2; push(hw - cr + cos(a) * cr, cr - hl - sin(a) * cr, cos(a), -sin(a), 'C'); } push(0, -hl, 0, -1, 'B'); for (let k = 0; k < nc; k++) { const a = PI / 2 - k / nc * PI / 2; push(-hw + cr - cos(a) * cr, cr - hl - sin(a) * cr, -cos(a), -sin(a), 'B'); }
  for (const z of [...side].reverse()) push(-hw, z, -1, 0, 'R'); for (let k = 1; k <= nc; k++) { const a = k / nc * PI / 2; push(-hw + cr - cos(a) * cr, hl - cr + sin(a) * cr, -cos(a), sin(a), 'C'); } push(0, hl, 0, 1, 'F'); for (let k = 0; k <= nc; k++) { const a = PI / 2 - k / nc * PI / 2; push(hw - cr + cos(a) * cr, hl - cr + sin(a) * cr, cos(a), sin(a), 'F'); }
  const inset = y => y > B.belt ? (y - B.belt) * .045 : y < .6 ? .015 : 0, level = (y, d = inset(y), arch) => ring.map(p => [clamp(p.x - p.nx * min(d, cr - .02), d - hw, hw - d), arch && arcs.has(p.z) && abs(p.x) === hw ? max(y, min(arcs.get(p.z), B.belt - .2)) : y, clamp(p.z - p.nz * min(d, cr - .02), d - hl, hl - d)]);
  const mid = k => (ring[k].z + ring[k + 1].z) / 2, onSide = k => abs(ring[k].x) === hw && abs(ring[k + 1].x) === hw && ring[k].x === ring[k + 1].x, isDoor = k => onSide(k) && ring[k].x > 0 && doors.some(([a, b]) => mid(k) < a + .2 && mid(k) > b - .1 && (b > 0 ? mid(k) > 3.55 : mid(k) < -3.55)), isWin = k => onSide(k) && win.some(([a, b]) => mid(k) < a && mid(k) > b);
  const frontCell = k => ring[k].z > hl - .001 || ring[k + 1].z > hl - .001, backCell = k => ring[k].z < .001 - hl || ring[k + 1].z < .001 - hl, V = (y) => (y - B.y0) / (B.belt - B.y0);
  const lower = [B.y0, .8, 1.12, B.belt].map((y, i) => level(y, undefined, i < 3));
  m.grid(lower, WHITE_GLOSS, { tag: 'side', skip: (i, k) => isDoor(k) || frontCell(k) || backCell(k), uv: p => [clamp(.5 - p[2] / B.L, 0, 1), V(p[1])] });
  m.grid(lower, WHITE_GLOSS, { tag: 'face', skip: (i, k) => !frontCell(k), uv: p => [clamp(.5 + p[0] / 1.96, 0, 1), V(p[1])] }); m.grid(lower, WHITE_GLOSS, { tag: 'back', skip: (i, k) => !backCell(k), uv: p => [clamp(.5 - p[0] / 1.96, 0, 1), V(p[1])] });
  const band = [level(B.belt), level(B.head)]; m.grid(band, PAINT2, { skip: (i, k) => isWin(k) || isDoor(k) || frontCell(k) || backCell(k) }); const scr = f => ({ tag: 'screen', uv: (p, i) => [clamp(.5 + f * p[0] / 1.96, 0, 1), i] });
  m.grid(band, LENS, { ...scr(1), skip: (i, k) => !frontCell(k) }); m.grid(band, LENS, { ...scr(-1), skip: (i, k) => !backCell(k) });
  m.grid([level(B.head), level(2.52), level(B.top), level(2.83, .15), level(2.92, .5), level(2.96, 1.22)], (i) => i < 1 ? PAINT2 : i < 2 ? PAINT2 : PAINT, {});
  // Wheel wells, floor, steps, seats, passengers.
  for (const x of [1, -1]) for (const w of [B.zF, B.zR]) { const e = side.filter(z => arcs.has(z) && abs(z - w) < R + .01).map(z => [x * hw, arcs.get(z), z]); m.grid([e, e.map(p => [p[0] - x * .4, p[1], p[2]])], DARK); }
  m.box(0, 1.0, 0, 2.36, .06, 7.2, skin('#3c3d3e', .8, 0, 0, 0, 5)); m.box(-.3, 1.0, 4.2, 1.75, .06, 1.3, skin('#3c3d3e', .8, 0, 0, 0, 5)); m.box(-.3, 1.0, -4.2, 1.75, .06, 1.3, skin('#3c3d3e', .8, 0, 0, 0, 5)); m.box(0, .62, 0, 1.5, .4, 9.2, DARK);
  for (const [a, b] of doors) { const z = (a + b) / 2; m.box(.95, .48, z, .5, .05, .8, STEEL); m.box(.8, .74, z, .4, .05, .8, STEEL); m.rod([1.2, .55, a - .02], [1.17, 2.25, a - .02], .017, STEEL); m.rod([1.2, .55, b + .06], [1.17, 2.25, b + .06], .017, STEEL); }
  for (const x of [-.5, .5]) for (const z of [-3, 0, 3]) m.box(x, 2.66, z, .06, .04, 1.2, ROUTE); // ceiling tubes
  const seat = skin('#2b4a7a', .85, 0, 0, 0, 5); for (let i = 0; i < 6; i++) for (const x of [-.72, .72]) { const z = 1.9 - i * .92; m.box(x, 1.42, z, .86, .09, .4, seat); m.box(x, 1.72, z - .2, .86, .56, .07, seat); }
  const P = rng(19), cloth = ['#b8552f', '#e8e4d8', '#3d6a9c', '#8c3657', '#4f7a4c', '#d8b04a'].map(c => skin(c, .9, 0, 0, 0, 5)); for (let i = 0; i < 5; i++) { const x = (i % 2 ? 1 : -1) * (.55 + P() * .38), z = 1.98 - i * .92, y = 1.45; m.sweep([[x, y, z, .16, .11], [x, y + .4, z - .03, .19, .11, 2.4], [x, y + .54, z - .03, .06, .05]], 6, cloth[i]); m.ball(x, y + .68, z, .085, .115, .095, i % 3 ? SKIN : HAIR, 7); m.ball(x, y + .705, z - .02, .092, .105, .1, HAIR, 7); }
  // Bars across the windows, rub rail, gutters.
  for (const x of [1, -1]) { for (const y of [1.6, 1.78]) m.box(x * (hw - .012 - inset(y)), y, 0, .014, .018, 6.85, STEEL); m.box(x * (hw + .008), B.belt - .015, 0, .03, .045, 7.05, CHROME); m.box(x * (hw - .04), B.head + .02, 0, .04, .03, 9.4, PAINT); }
  m.quad([hw - .035, 2.66, 1.4], [hw - .035, 2.66, -1.4], [hw - .03, 2.36, -1.4], [hw - .03, 2.36, 1.4], WHITE, null, 'name'); m.quad([-hw + .035, 2.66, -1.4], [-hw + .035, 2.66, 1.4], [-hw + .03, 2.36, 1.4], [-hw + .03, 2.36, -1.4], WHITE, null, 'name');
  m.box(0, 2.5, hl - .035, 1.7, .4, .04, PLASTIC); m.quad([-.83, 2.68, hl - .01], [.83, 2.68, hl - .01], [.83, 2.32, hl - .01], [-.83, 2.32, hl - .01], ROUTE, null, 'sign'); m.quad([.6, 2.62, -hl + .02], [-.6, 2.62, -hl + .02], [-.6, 2.36, -hl + .02], [.6, 2.36, -hl + .02], ROUTE, null, 'sign');
  // Bumpers, lamps, mirrors, wipers, roof hatches.
  const bump = (z, f) => m.sweep([[-1.2, .5, z - f * .25], [-1.02, .5, z + f * .02], [0, .5, z + f * .05], [1.02, .5, z + f * .02], [1.2, .5, z - f * .25]].map(p => [...p, .13, .04, 4]), m.q(8, 4), PLASTIC, { wide: [0, 1, 0] }); bump(hl, 1); bump(-hl, -1);
  let from = m.v.length; const disc = (x, y, z, r, cell, sk, f = 1) => { const n = m.q(12, 7), c = (q, dz) => Array.from({ length: n + 1 }, (_, k) => [x + cos(k / n * 2 * PI) * q, y + sin(k / n * 2 * PI) * q, z + f * dz]); m.grid([c(r + .02, 0), c(r, .03)], CHROME, { wrap: true }); m.grid([c(r, .03), c(.0001, .045)], sk, { uv: cell && (p => cell(.5 + (p[0] - x) / r / 2, .5 + (p[1] - y) / r / 2)) }); };
  disc(.84, .86, hl - .004, .1, HEADLAMP.round, BEAM); disc(.6, .86, hl - .004, .085, HEADLAMP.round, BEAM); m.box(.84, 1.03, hl, .16, .06, .03, AMBER); m.sweep([[1.02, 2.1, hl - .1], [1.32, 2.12, hl + .16], [1.34, 1.98, hl + .18]].map(p => [...p, .013]), 5, PLASTIC); m.sweep([[1.34, 2.0, hl + .18], [1.34, 1.68, hl + .18]].map(p => [...p, .09, .03, 3]), m.q(8, 5), PLASTIC); m.rod([.08, 1.46, hl + .015], [.72, 1.56, hl + .015], .01, PLASTIC, 4); m.box(.9, .97, -hl - .01, .13, .09, .04, AMBER); m.mirror(from);
  lamps.box(.9, .85, -hl - .012, .13, .13, .045, RED); lamps.mirror(0); plateQuad(m, 'plate', 0, .72, hl + .05, .5, .12, false); plateQuad(m, 'plate', 0, .74, -hl - .03, .5, .12, true); for (const z of [2, -1.8]) m.box(0, 3.0, z, .8, .09, .8, PAINT);
  const face = WHEEL.steel, track = 2.12, one = sideSign => q => { const f = wheel(q, B.r, .26, face, .56); if (sideSign < 0) { q.mirror(f); q.v.splice(f, (q.v.length - f) / 2); } };
  return [{ at: [track / 2, B.r, B.zF], r: B.r, steer: true, build: one(1) }, { at: [-track / 2, B.r, B.zF], r: B.r, steer: true, build: one(-1) }, { at: [0, B.r, B.zR], r: B.r, steer: false, build: q => wheelPair(q, B.r, .4, 2.02, face, .56) }];
}
const WHITE_GLOSS = skin('#ffffff', .45, 0, .9);

// ---------------------------------------------------------------- number plates
const PLATES = {}, GLYPHS = {}, LETTERS = 'ABCDEFGHJKLMNPRSTUVXYZ', PRIVATE = ['M', 'N', 'P'], TWO = ['E', 'H', 'R'], TRADE = ['A', 'B', 'C', 'D'];
// The registration of vehicle number n, packed for the shader as number, letters, colour. Numbers differ for 9000 vehicles in a row.
export function plateOf(kind, n, out = new THREE.Color()) {
  const spec = SPECS[kind]; n = abs(Math.round(n)) || 0; const list = spec.plate !== 'white' ? TRADE : kind === 'scooter' || kind === 'motorbike' ? TWO : PRIVATE, code = q => q.charCodeAt(0) - 65;
  out.r = 1000 + (n * 7919 + 2143) % 9000; out.g = code(list[(n * 5 + 1) % list.length]) * 26 + code(LETTERS[(n * 13 + 4) % 22]); out.b = spec.plate === 'white' ? 2 : spec.plate === 'yellow' ? 3 : 4; return out;
}
function paintPlates() {
  const row = atlas.cell(36 * 20, 30, (g, w, h) => { g.fillStyle = '#141414'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; [...'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'].forEach((c, i) => { g.save(); g.beginPath(); g.rect(i * 20, 0, 20, h); g.clip(); g.font = '700 38px "Arial Narrow", Arial, sans-serif'; g.translate(i * 20 + 10, h - 1.5); g.scale(min(1, 17 / g.measureText(c).width), 1); g.fillText(c, 0, 0); g.restore(); }); });
  const o = row(0, 0), e = row(1, 1); GLYPHS.at = new THREE.Vector4(o[0], o[1], e[0] - o[0], e[1] - o[1]);
  const next = rng(1919), L = 'ABCDEFGHJKLMNPRSTUVXYZ', letter = () => L[Math.floor(next() * L.length)];
  for (const [name, bg, fg] of [['white', '#f1f1ec', '#141414'], ['yellow', '#efb810', '#141414'], ['green', '#1c8a45', '#f3d23a']]) PLATES[name] = Array.from({ length: VARIANTS }, () => {
    const series = (name === 'white' ? 'M' : 'A') + letter(), number = String(1000 + Math.floor(next() * 8999)), base = (g, w, h) => { g.fillStyle = bg; g.fillRect(-4, -4, w + 8, h + 8); g.strokeStyle = fg; g.lineWidth = 1.5; g.strokeRect(2, 2, w - 4, h - 4); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; };
    return { one: atlas.cell(132, 31, (g, w, h) => { base(g, w, h); fit(g, `KA 19 ${series} ${number}`, w / 2, h * .55, w * .9, 23); }), two: atlas.cell(78, 45, (g, w, h) => { base(g, w, h); fit(g, `KA 19 ${series}`, w / 2, h * .3, w * .86, 19); fit(g, number, w / 2, h * .73, w * .8, 23); }) };
  });
}

// ---------------------------------------------------------------- catalogue
const SPECS = {
  hatchback: { size: [3.7, 1.66, 1.5], build: buildCar('hatchback'), plate: 'white' }, sedan: { size: [4.2, 1.7, 1.48], build: buildCar('sedan'), plate: 'white' }, suv: { size: [4.3, 1.8, 1.68], build: buildCar('suv'), plate: 'white' },
  auto: { size: [2.7, 1.32, 1.72], build: buildAuto, plate: 'yellow', two: true }, autoElectric: { size: [2.7, 1.32, 1.72], build: buildAuto, plate: 'green', two: true },
  bus: { size: [10.1, 2.5, 3.07], build: buildBus, plate: 'yellow' }, scooter: { size: [1.8, .7, 1.2], build: buildScooter, plate: 'white', two: true }, motorbike: { size: [2.0, .76, 1.23], build: buildBike, plate: 'white', two: true }, minitruck: { size: [3.8, 1.56, 1.85], build: buildCar('minitruck'), plate: 'yellow' },
};
export const KINDS = Object.keys(SPECS);
const CAR_COLOURS = ['#e6e6e2', '#e6e6e2', '#ecebe6', '#dfe0de', '#b3b7ba', '#a9adb0', '#6d7276', '#54595d', '#8f1a1c', '#1f3d73', '#4a3227', '#23272b'], BIKE_COLOURS = ['#1d1f22', '#24262a', '#8e1518', '#c9ccce', '#20407c', '#5b6166', '#e5e4df'];
const SHIRTS = ['#d9dde0', '#4b6f9a', '#a94f3b', '#2c3440', '#7a8f62', '#c9b48a'], TROUSERS = ['#23262c', '#33415a', '#4b443b', '#2a2b2d', '#5b6068', '#1f2430'], HELMETS = ['#1a1b1d', '#c9ccce', '#8e1518', '#17181a', '#254a86', '#2b2d30'], SKINS = ['#7a4e34', '#8d5d3f', '#6a412b', '#95694a', '#7d5238', '#5f3b28'];

const templates = new Map(), looks = new Map();
function prepare() { atlas = new Atlas(); paintBus(); for (const c of Object.values(CARS)) paintCar(c); paintCommon(); WHEEL.autoScreen = atlas.cell(150, 92, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#0f1517'); q.addColorStop(.6, '#2a353a'); q.addColorStop(1, '#13191b'); g.fillStyle = q; g.fillRect(-4, -4, w + 8, h + 8); g.fillStyle = '#080a0b'; g.beginPath(); g.arc(w / 2, h * .42, 12, 0, 7); g.fill(); g.beginPath(); g.roundRect(w * .33, h * .55, w * .34, h, 12); g.fill(); g.strokeStyle = '#0b0c0d'; g.lineWidth = 5; g.strokeRect(0, 0, w, h); }); paintPlates(); materials(); }
// Geometry shared by every vehicle of one kind and option set.
function template(kind, option) {
  const key = kind + JSON.stringify(option); if (templates.has(key)) return templates.get(key);
  const make = SPECS[kind].build, body = new Mold(), lamps = new Mold(), parts = make(body, lamps, option), far = new Mold(false), farWheels = make(far, new Mold(false), option);
  for (const w of farWheels) { const q = new Mold(false); w.build(q); q.shift(0, ...w.at); for (const v of q.v) far.v.push(v); }
  const t = { body: body.bake(), lamps: lamps.bake(), far: far.bake(), wheels: parts.map(w => { const q = new Mold(); w.build(q); return { ...w, geometry: dress(q.bake(), [], {}) }; }) }; t.lampGeometry = dress(t.lamps, [], {}, true); t.lampDark = dress(t.lamps, [], {}); templates.set(key, t); return t;
}
const pickNear = hex => { const c = new THREE.Color(hex); let b = 0, d = 9; LIVERIES.forEach((l, i) => { const m = new THREE.Color(l.main), e = abs(m.r - c.r) + abs(m.g - c.g) + abs(m.b - c.b); if (e < d) { d = e; b = i; } }); return b; };

// The same shape with one more value, the registration. A per-instance attribute of one entry stays the same for all vertices.
const numbered = (g, c) => { const o = new THREE.BufferGeometry(); o.setIndex(g.index); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setAttribute('plate', new THREE.InstancedBufferAttribute(new Float32Array([c.r, c.g, c.b]), 3)); o.boundingSphere = g.boundingSphere; return o; };
export function createVehicle(kind, { color, seed = 1, rider = false, plate } = {}) {
  const spec = SPECS[kind]; if (!spec) throw new Error('Unknown vehicle kind: ' + kind); if (!atlas) prepare();
  const roll = rng(Math.imul(seed + 17, 7919) >>> 0), bike = kind === 'scooter' || kind === 'motorbike', bus = kind === 'bus', auto = spec.build === buildAuto, v = Math.floor(roll() * VARIANTS), pick = l => l[Math.floor(roll() * l.length)];
  const option = bike ? { rider: !!rider } : { alloy: kind === 'suv' || roll() < .45 }, live = bus ? LIVERIES[color ? pickNear(color) : Math.floor(roll() * 3)] : null;
  if (!CARS[kind]) delete option.alloy; if (kind === 'minitruck') option.alloy = false;
  const paint = bus ? live.main : color || (kind === 'auto' ? '#17181a' : kind === 'autoElectric' ? '#5f9fc9' : kind === 'minitruck' ? '#d9a21b' : pick(bike ? BIKE_COLOURS : CAR_COLOURS)), second = bus ? live.second : kind === 'auto' ? '#d99a12' : kind === 'autoElectric' ? '#4d8fbd' : '#ffffff';
  const on = !!rider, t = template(kind, option), key = [kind, JSON.stringify(option), paint, second, v, on].join('|'); // lamps burn only while somebody drives
  if (!looks.has(key)) {
    const slots = [null, paint, SHIRTS[v], TROUSERS[(v * 5 + 2) % 6], HELMETS[(v * 5 + 1) % 6], SKINS[v], second].map(c => c && new THREE.Color(c)), p = PLATES[spec.plate][v], cells = { plate: p.one, plate2: p.two, ...live };
    looks.set(key, { body: dress(t.body, slots, cells, on), far: dress(t.far, slots, cells, on) });
  }
  const plateColor = plate === undefined ? null : plateOf(kind, plate), shape = looks.get(key), look = plateColor ? { body: numbered(shape.body, plateColor), far: numbered(shape.far, plateColor) } : shape, group = new THREE.Group(), near = new THREE.Group(), lod = new THREE.LOD(), mesh = (g, m, cast) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; return o; };
  near.add(mesh(look.body, bodyMaterial, true));
  const wheels = t.wheels.map(w => { const o = mesh(w.geometry, bodyMaterial, bike || auto); o.position.set(...w.at); o.rotation.order = 'YXZ'; near.add(o); return { mesh: o, radius: w.r, steer: w.steer }; });
  lod.addLevel(near, 0); lod.addLevel(mesh(look.far, bodyMaterial, true), FAR); const lamp = mesh(on ? t.lampGeometry : t.lampDark, lampOff, false); group.add(lod, lamp); group.name = kind;
  const [length, width, height] = spec.size;
  return { group, length, width, height, wheels, kind, plateColor, setBrake(on) { lamp.material = on ? lampOn : lampOff; } };
}
// Triangle counts per kind, for budget checks.
export function vehicleStats(kind, options = {}) { const v = createVehicle(kind, options), t = [...templates.entries()].filter(([k]) => k.startsWith(kind + '{')).at(-1)[1], w = t.wheels.reduce((n, q) => n + (q.geometry.index.count / 3), 0); return { kind, near: t.body.triangles + t.lamps.triangles + w, body: t.body.triangles, wheels: w, far: t.far.triangles + t.lamps.triangles, meshes: 2 + v.wheels.length, atlas: atlas.bottom }; }
