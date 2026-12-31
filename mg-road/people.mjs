// Pedestrians of MG Road: six body types with real proportions, drawn as instances and animated in the vertex shader.
// They walk the footpaths, chat outside shops, wait at the bus shelters and cross at the zebras when there is a gap.
import { THREE, SECTION, rng } from './core.mjs';

const COUNT = 60, REACH = 108;           // people, and metres of road each way that they fill
const HIP = .88, KNEE = .47, SHOULDER = 1.37, ELBOW = 1.1;
const SKIN = 0, HAIR = 1, TOP = 2, BOTTOM = 3, ACCENT = 4, SHOE = 5;             // colour slots
const FIXED = 0, LEG = 1, ARM = 3, CLOTH = 5;                                    // limbs; +1 for the right-hand one
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------------------------------------------------------------- bodies (about 1.68 m tall, facing +z)
class Body {
  constructor() { this.p = []; this.info = []; this.index = []; }
  vertex(x, y, z, part, limb) { this.p.push(x, y, z); this.info.push(part, limb); return this.p.length / 3 - 1; }
  // Rings from top to bottom or bottom to top: [y, radiusX, radiusZ, centreX, centreZ].
  tube(rings, sides, part, limb = FIXED) {
    const rows = rings.map(([y, rx, rz, cx = 0, cz = 0]) => Array.from({ length: sides }, (_, i) => { const a = i / sides * Math.PI * 2; return this.vertex(cx + Math.sin(a) * rx, y, cz + Math.cos(a) * rz, part, limb); }));
    const up = rings.at(-1)[0] > rings[0][0];
    for (let r = 1; r < rows.length; r++) for (let i = 0; i < sides; i++) { const j = (i + 1) % sides, [a, b, c, d] = [rows[r - 1][i], rows[r - 1][j], rows[r][i], rows[r][j]]; if (up) this.index.push(a, b, d, a, d, c); else this.index.push(a, d, b, a, c, d); }
    return this;
  }
  // Cloth band along a path of [x, y, z, halfWidthX, halfWidthY, halfWidthZ].
  band(path, part, limb = FIXED) {
    const rows = path.map(([x, y, z, a, b, c]) => [this.vertex(x - a, y - b, z - c, part, limb), this.vertex(x + a, y + b, z + c, part, limb)]);
    for (let r = 1; r < rows.length; r++) { const [a, b] = rows[r - 1], [c, d] = rows[r]; this.index.push(a, b, d, a, d, c); } return this;
  }
  head(style) {
    this.tube([[1.38, .058, .058, 0, -.01], [1.47, .05, .053, 0, -.004]], 7, SKIN);
    this.tube([[1.45, .026, .03, 0, .042], [1.468, .046, .056, 0, .024], [1.51, .064, .08, 0, .008], [1.565, .072, .09, 0, 0], [1.62, .07, .086, 0, -.004], [1.65, .055, .068, 0, -.008]], 8, SKIN);
    const n = this.vertex(0, 1.575, .088, SKIN, FIXED), l = this.vertex(-.013, 1.53, .083, SKIN, FIXED), r = this.vertex(.013, 1.53, .083, SKIN, FIXED), t = this.vertex(0, 1.533, .108, SKIN, FIXED); this.index.push(n, l, t, n, t, r, l, r, t); // nose
    for (const x of [-1, 1]) this.tube([[1.54, .006, .01, x * .072, -.004], [1.585, .011, .02, x * .076, -.008]], 3, SKIN);
    this.tube([[1.485, .05, .045, 0, -.045], [1.53, .072, .066, 0, -.032], [1.58, .078, .079, 0, -.022], [1.622, .077, .09, 0, -.008], [1.655, .062, .076, 0, -.008], [1.68, .034, .044, 0, -.012], [1.688, .001, .001, 0, -.014]], 9, HAIR);
    if (style === 'plait') this.tube([[1.53, .026, .02, 0, -.095], [1.4, .024, .02, 0, -.112], [1.2, .018, .016, 0, -.138], [1.05, .006, .006, 0, -.142]], 5, HAIR);
    if (style === 'plaits') for (const x of [-1, 1]) this.tube([[1.53, .02, .02, x * .066, -.05], [1.4, .018, .018, x * .1, -.03], [1.28, .008, .008, x * .11, .02]], 5, HAIR);
    if (style === 'bun') this.tube([[1.5, .012, .012, 0, -.105], [1.535, .04, .034, 0, -.112], [1.57, .036, .03, 0, -.11], [1.595, .008, .008, 0, -.1]], 6, HAIR);
    return this;
  }
  // Sleeve ends at sleeveY; the rest is skin.
  arms(shoulder, sleeveY, sleevePart, k = 1) {
    for (const [x, limb] of [[1, ARM], [-1, ARM + 1]]) {
      const at = y => x * (shoulder + (1.38 - y) * .07), r = y => (.047 - (1.38 - y) * .021) * k;
      this.tube([[1.402, .03, .034, x * (shoulder - .055), -.008], [1.372, .04 * k, .046 * k, x * (shoulder - .02), -.004], [1.3, .046 * k, .052 * k, at(1.3) - x * .006], [sleeveY, (r(sleeveY) + .009), r(sleeveY) + .011, at(sleeveY)]], 6, sleevePart, limb);
      const rings = [...(sleeveY > ELBOW ? [[sleeveY + .015, r(sleeveY), r(sleeveY), at(sleeveY)]] : []), [Math.min(ELBOW, sleeveY + .01), r(ELBOW), r(ELBOW), at(ELBOW)], [.88, .025 * k, .028 * k, at(.88)], [.79, .02, .043, at(.8), .006], [.71, .011, .024, at(.72), .012]];
      this.tube(rings, 5, SKIN, limb);
    }
    return this;
  }
  legs(part, { hem = .06, k = 1, from = .93 } = {}) {
    for (const [x, limb] of [[.083, LEG], [-.083, LEG + 1]]) {
      const rings = [[from, .058, .08, x * .8], [.84, .078 * k, .094 * k, x], [.78, .083 * k, .096 * k, x], [.63, .073 * k, .08 * k, x], [KNEE, .058 * k, .064 * k, x, .004], [.3, .055 * k, .06 * k, x, -.006], [hem, .053 * k, .06 * k, x]].filter(r => r[0] >= hem);
      this.tube(rings, 7, part, limb); if (hem > .1) this.tube([[hem + .01, .045, .05, x], [.07, .034, .04, x]], 6, SKIN, limb);
    }
    return this;
  }
  feet(part) { for (const [x, limb] of [[.085, LEG], [-.085, LEG + 1]]) this.tube([[.1, .036, .045, x, -.005], [.062, .043, .088, x, .035], [.028, .047, .122, x, .052], [0, .045, .12, x, .052], [0, .001, .001, x, .05]], 6, part, limb); return this; }
  geometry() {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.info, 2)); g.setIndex(this.index); g.computeVertexNormals(); return g;
  }
}
const shirt = (b, hem = .84, k = 1) => b.tube([[hem, .168 * k, .118 * k], [.96, .162 * k, .117 * k, 0, .004], [1.08, .164 * k, .122 * k, 0, .006], [1.22, .182 * k, .124 * k, 0, .004], [1.32, .188 * k, .112 * k], [1.385, .15 * k, .09 * k, 0, -.008], [1.415, .075, .07, 0, -.01], [1.43, .062, .062, 0, -.008]], 10, TOP);
const womanTop = (b, part, hem, rings = []) => b.tube([...rings, [hem, .148, .11], [1.02, .133, .1], [1.14, .148, .118, 0, .008], [1.23, .158, .132, 0, .016], [1.31, .16, .108, 0, .004], [1.38, .125, .083, 0, -.008], [1.405, .07, .065, 0, -.008]], 10, part);
const backpack = b => b.tube([[.96, .1, .03, 0, -.17], [.98, .135, .07, 0, -.18], [1.12, .14, .085, 0, -.19], [1.28, .13, .07, 0, -.175], [1.36, .09, .04, 0, -.15], [1.37, .001, .001, 0, -.15]], 8, ACCENT).band([[.09, 1.04, .1, .018, 0, 0], [.1, 1.25, .135, .018, 0, 0], [.1, 1.39, .05, .018, 0, 0], [.09, 1.36, -.11, .018, 0, 0]], ACCENT).band([[-.09, 1.04, .1, .018, 0, 0], [-.1, 1.25, .135, .018, 0, 0], [-.1, 1.39, .05, .018, 0, 0], [-.09, 1.36, -.11, .018, 0, 0]], ACCENT);
const TYPES = {
  man: () => shirt(new Body().head().legs(BOTTOM).feet(SHOE)).arms(.178, 1.14, TOP).geometry(),
  lungi: () => shirt(new Body().head(), .87).arms(.178, 1.14, TOP).tube([[.94, .162, .118], [.8, .176, .13], [.5, .172, .14], [.25, .176, .15], [.13, .182, .155]], 12, BOTTOM, CLOTH).legs(SKIN, { k: .66, from: .22 }).feet(SHOE).geometry(),
  saree: () => womanTop(new Body().head('bun'), ACCENT, 1.0).arms(.156, 1.2, ACCENT, .92)
    .tube([[1.05, .142, .112], [.94, .168, .135], [.84, .182, .148], [.5, .165, .14], [.2, .185, .165], [.045, .2, .185]], 14, BOTTOM, CLOTH).feet(SHOE)
    .band([[-.13, 1.03, .075, .03, .1, 0], [-.05, 1.12, .148, .05, .1, 0], [.045, 1.24, .162, .06, .08, 0], [.11, 1.35, .105, .06, .035, .02], [.125, 1.41, -.01, .05, 0, 0], [.1, 1.32, -.115, .055, 0, 0], [.09, 1.05, -.15, .075, 0, 0], [.085, .82, -.19, .09, 0, 0], [.08, .6, -.2, .1, 0, 0]], BOTTOM).geometry(),
  churidar: () => womanTop(new Body().head('plait').legs(BOTTOM, { k: .8 }).feet(SHOE), TOP, .98).arms(.156, 1.07, TOP, .9)
    .tube([[1.0, .146, .109], [.86, .18, .142], [.7, .186, .148], [.52, .2, .158]], 12, TOP, CLOTH)
    .band([[.12, .92, -.155, .055, 0, 0], [.12, 1.2, -.125, .05, 0, 0], [.115, 1.4, -.03, .045, 0, 0], [.095, 1.31, .115, .045, .015, 0], [0, 1.22, .168, .01, .045, 0], [-.095, 1.31, .115, .045, -.015, 0], [-.115, 1.4, -.03, .045, 0, 0], [-.12, 1.2, -.125, .05, 0, 0], [-.12, .92, -.155, .055, 0, 0]], ACCENT).geometry(),
  student: () => backpack(shirt(new Body().head().legs(BOTTOM).feet(SHOE), .86, .94)).arms(.168, 1.14, TOP, .92).geometry(),
  schoolgirl: () => backpack(womanTop(new Body().head('plaits').legs(BOTTOM, { k: .84 }).feet(SHOE), TOP, .98)).arms(.155, 1.14, TOP, .9).tube([[1.0, .146, .109], [.8, .176, .142], [.56, .198, .16]], 12, TOP, CLOTH).geometry(),
};

// ---------------------------------------------------------------- one shared animated material
const MOVE = `
  attribute vec2 aInfo; attribute vec4 iWalk; // iWalk: phase, stride, right arm raised, seed
  vec2 swing(vec2 q, float a) { float s = sin(a), c = cos(a); return vec2(q.x * c + q.y * s, q.y * c - q.x * s); } // (y, z), positive a moves the low end forward
  void walk(inout vec3 p, inout vec3 n) {
    float limb = aInfo.y, stride = iWalk.y, wave = sin(iWalk.x), y0 = p.y;
    if (limb > .5 && limb < 2.5) {
      float side = limb < 1.5 ? 1. : -1., bend = stride * 1.5 * max(0., side * cos(iWalk.x)) + .04, k = smoothstep(${KNEE.toFixed(2)} + .05, ${KNEE.toFixed(2)} - .05, y0);
      vec2 q = swing(vec2(p.y - ${KNEE.toFixed(2)}, p.z), -bend * k); p.y = ${KNEE.toFixed(2)} + q.x; p.z = q.y; n.yz = swing(n.yz, -bend * k);
      float a = stride * side * wave * smoothstep(${HIP.toFixed(2)} + .07, ${HIP.toFixed(2)} - .06, y0);
      q = swing(vec2(p.y - ${HIP.toFixed(2)}, p.z), a); p.y = ${HIP.toFixed(2)} + q.x; p.z = q.y; n.yz = swing(n.yz, a);
    } else if (limb > 2.5 && limb < 4.5) {
      float side = limb < 3.5 ? 1. : -1., raised = limb > 3.5 ? iWalk.z : 0., k = smoothstep(${ELBOW.toFixed(2)} + .05, ${ELBOW.toFixed(2)} - .04, y0);
      float bend = mix(.16 + stride * .5, 2.25, raised) * k, a = mix(-stride * .8 * side * wave, .42, raised);
      vec2 q = swing(vec2(p.y - ${ELBOW.toFixed(2)}, p.z), bend); p.y = ${ELBOW.toFixed(2)} + q.x; p.z = q.y; n.yz = swing(n.yz, bend); if (raised > .5) p.x += .1 * k * smoothstep(1.1, .8, y0);
      q = swing(vec2(p.y - ${SHOULDER.toFixed(2)}, p.z), a); p.y = ${SHOULDER.toFixed(2)} + q.x; p.z = q.y; n.yz = swing(n.yz, a);
    } else if (limb > 4.5) {
      float drop = max(0., ${HIP.toFixed(2)} + .02 - y0), side = smoothstep(-.11, .11, p.x) * 2. - 1.;
      p.z += drop * stride * wave * side * .82 + drop * stride * .12 * sin(iWalk.x * 2. + p.x * 9.); p.x *= 1. - drop * stride * .18 * abs(wave);
    }
    p.y -= stride * .055 * abs(wave); p.z += (p.y - .9) * stride * .05 * step(.9, p.y);
  }`;
function materials() {
  const material = new THREE.MeshStandardMaterial({ roughness: .86, side: THREE.DoubleSide }); material.userData.still = true;
  material.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${MOVE}
      attribute vec3 iSkin; attribute vec3 iTop; attribute vec3 iBottom; attribute vec3 iAccent; varying vec3 vRest; varying vec3 vCloth; varying vec3 vTrim; varying float vPart; varying float vSeed;`)
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normal, walked = position; walk(walked, objectNormal); vRest = position; vPart = aInfo.x; vSeed = iWalk.w; vTrim = iAccent;
        float old = step(1., vSeed); vec3 shoes = mix(vec3(.022,.017,.014), vec3(.11,.055,.028), step(.5, fract(vSeed * 3.7)));
        vCloth = vPart < .5 ? iSkin : vPart < 1.5 ? mix(vec3(.012,.010,.009), vec3(.24,.23,.22), old) : vPart < 2.5 ? iTop : vPart < 3.5 ? iBottom : vPart < 4.5 ? iAccent : shoes;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = walked;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest; varying vec3 vCloth; varying vec3 vTrim; varying float vPart; varying float vSeed;`)
      .replace('#include <color_fragment>', `
        vec3 cloth = vCloth, p = vRest; float seed = fract(vSeed), r1 = fract(vSeed * 13.17), r2 = fract(vSeed * 29.71), near = 1. - smoothstep(9., 22., vViewPosition.z), around = atan(p.x, p.z);
        if (vPart > 1.5 && vPart < 4.5) {
          float fold = sin(around * 9. + p.y * 5. + r1 * 6.) * .5 + sin(around * 17. - p.y * 9. + r2 * 6.) * .3 + sin(p.y * 38. + p.x * 24. + r2 * 9.) * .2; cloth *= .93 + .11 * fold;
          if (vPart < 2.5) {
            vec3 trim = mix(cloth * .55, vTrim, .4);
            if (r1 < .22) cloth = mix(cloth, trim, near * .8 * smoothstep(.55, .85, sin(p.x * 190.)));
            else if (r1 < .46) cloth = mix(cloth, trim, near * .5 * (smoothstep(.2, .7, sin(p.x * 95.)) + smoothstep(.2, .7, sin(p.y * 95.))));
            else if (r1 > .8) cloth = mix(cloth, trim, near * .75 * step(.6, sin(p.x * 70. + sin(p.y * 55.) * 1.4) * sin(p.y * 74. + r2 * 5.)));
            if (p.z > .04) cloth *= 1. - near * .4 * (1. - smoothstep(.003, .009, abs(p.x))) * step(p.y, 1.4);
          } else if (vPart < 3.5) { cloth = mix(cloth, vTrim, .85 * smoothstep(.155, .15, p.y) * step(.3, r2) * step(.5, vTrim.r + vTrim.g)); }
        }
        if (vPart > .5 && vPart < 1.5) cloth *= .8 + .5 * smoothstep(-.4, 1., sin(around * 34. + p.y * 30.));
        if (vPart < .5 && p.y > 1.44 && p.z > .03) { // face: brows, eyes, mouth, sometimes a moustache or stubble
          vec2 e = vec2(abs(p.x) - .029, p.y - 1.567); float eye = 1. - smoothstep(.7, 1.15, length(e / vec2(.0115, .0052))), iris = 1. - smoothstep(.7, 1.2, length(e / vec2(.0064, .0056)));
          cloth *= 1. - .3 * (1. - smoothstep(.5, 1.6, length(e / vec2(.022, .017)))); cloth = mix(cloth, vec3(.34, .3, .27), eye * near); cloth = mix(cloth, vec3(.015, .01, .008), iris * near);
          cloth = mix(cloth, vec3(.02, .014, .01), .85 * (1. - smoothstep(.7, 1.2, length((e - vec2(.001, .0185 - e.x * .12)) / vec2(.0175, .0036)))));
          cloth = mix(cloth, cloth * vec3(.62, .36, .34), .8 * (1. - smoothstep(.7, 1.2, length(vec2(p.x, p.y - 1.498) / vec2(.021, .0055)))));
          if (seed > .5) { cloth = mix(cloth, vec3(.02, .015, .012), .85 * (1. - smoothstep(.75, 1.15, length(vec2(p.x, p.y - 1.511 + abs(p.x) * .22) / vec2(.027, .0055))))); cloth *= 1. - .22 * smoothstep(1.525, 1.49, p.y); }
        }
        diffuseColor.rgb = cloth * (.88 + .12 * smoothstep(0., .5, p.y));`);
  };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${MOVE}`).replace('#include <begin_vertex>', 'vec3 transformed = position, turned = vec3(0., 1., 0.); walk(transformed, turned);'); };
  return { material, depth };
}

// ---------------------------------------------------------------- wardrobe
const SKINS = ['#b98a66', '#a67552', '#8f6244', '#c89b78', '#7d553c', '#af7f5c', '#cfa688'];
const WARDROBE = {
  man: { top: ['#e9e9e4', '#a9c0d6', '#5d7ea3', '#7d8b6c', '#8c3f3a', '#d8c8a2', '#31394a', '#b9b3c4', '#c78a5a', '#4d6b62'], bottom: ['#262a33', '#3c3a37', '#5a5348', '#2d3a52', '#7a705d', '#1d1e21', '#475064'], accent: ['#23283a', '#7c2f2b', '#f0eee6'] },
  lungi: { top: ['#eeece4', '#dcdfe0', '#c2b28c', '#8fa5b8', '#e6dcc4'], bottom: ['#efece2', '#efece2', '#e6e0d0', '#51688a', '#6c4438'], accent: ['#a88431', '#2f5a42', '#7a2230', '#26314f'] },
  saree: { top: ['#888888'], bottom: ['#9c2f3e', '#2e6b5c', '#c4802c', '#51407a', '#b5516e', '#2b5486', '#7f8b3a', '#8e4a26', '#c9b9a0'], accent: ['#c79a3a', '#6d1f2d', '#22463c', '#2a2f5c', '#d7b25c'] },
  churidar: { top: ['#b8475c', '#3e7f86', '#d9a441', '#6c5a94', '#e6ddd0', '#3a4f7e', '#87a35c', '#c56c43'], bottom: ['#efeae0', '#23262e', '#6b2a3a', '#2c4a5e', '#d8cdb8'], accent: ['#efe4cf', '#b23a48', '#2f5f66', '#d6a13c', '#403a66'] },
  student: { top: ['#eceeee', '#e7ecf1', '#eceeee', '#6f97bd', '#3b4256', '#9a4a3f'], bottom: ['#3d4759', '#4a4d52', '#2c3b5e', '#6a6455'], accent: ['#27324a', '#7a2126', '#2b2c2f', '#345c4a'] },
  schoolgirl: { top: ['#a9bfd8', '#e9e6e0', '#c9d6c4'], bottom: ['#f0eee8', '#33425f', '#5d2433'], accent: ['#7a2340', '#2c3d66', '#3a3b40'] },
};
const PLAN = ['man', 'saree', 'man', 'churidar', 'student', 'man', 'lungi', 'churidar', 'man', 'saree', 'man', 'schoolgirl'];

// ---------------------------------------------------------------- where people can stand: 0.5 m by 0.15 m cells on each footpath
const U0 = 8.98, DU = .15, NU = 7, DS = .5; // |u| 8.98 to 9.88
class Paths {
  constructor(ctx) {
    this.ctx = ctx; this.count = Math.ceil(ctx.spine.length / DS) + 1; this.blocked = { '-1': new Uint8Array(this.count * NU), 1: new Uint8Array(this.count * NU) }; this.shelters = [];
    for (const c of [...ctx.colliders, ...(ctx.standing || [])]) { // standing: parked vehicles
      const outline = c.pts || [[c.x, c.z]], q = outline.map(p => ctx.spine.locate(...p)), pad = .24 + (c.pts ? 0 : c.r || .15), side = Math.sign(q[0].u) || 1;
      const s0 = Math.min(...q.map(p => p.s)), s1 = Math.max(...q.map(p => p.s)), near = Math.min(...q.map(p => Math.abs(p.u))), far = Math.max(...q.map(p => Math.abs(p.u)));
      if (near - pad > U0 + NU * DU || far + pad < U0 || s1 - s0 > 400) continue;
      if (c.pts && Math.abs(s1 - s0 - 5) < .35 && Math.abs(near - 9.95) < .12 && far - near < .6) this.shelters.push({ s: (s0 + s1) / 2, side }); // the rear panel of a bus shelter
      for (let i = Math.max(0, Math.floor((s0 - pad) / DS)); i <= Math.min(this.count - 1, Math.ceil((s1 + pad) / DS)); i++) for (let k = 0; k < NU; k++) if (this.near(q, i * DS, side * (U0 + k * DU), pad)) this.blocked[side][i * NU + k] = 1;
    }
  }
  near(q, s, u, pad) {
    if (q.length === 1) return Math.hypot(q[0].s - s, q[0].u - u) < pad;
    let inside = false, d = 1e9;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
      const a = q[j], b = q[i]; if ((a.u > u) !== (b.u > u) && s < (b.s - a.s) * (u - a.u) / (b.u - a.u) + a.s) inside = !inside;
      const ds = b.s - a.s, du = b.u - a.u, t = clamp(((s - a.s) * ds + (u - a.u) * du) / (ds * ds + du * du || 1), 0, 1); d = Math.min(d, Math.hypot(a.s + ds * t - s, a.u + du * t - u));
    }
    return inside || d < pad;
  }
  free(s, side, u) { const i = Math.round(s / DS), k = clamp(Math.round((Math.abs(u) - U0) / DU), 0, NU - 1); return i >= 0 && i < this.count && !this.blocked[side][i * NU + k]; }
  // Nearest |u| to `want` that stays clear for `reach` metres ahead, or null.
  lane(s, side, dir, want, reach) {
    let best = null, cost = 1e9;
    for (let k = 0; k < NU; k++) { const u = U0 + k * DU, c = Math.abs(u - want); if (c >= cost) continue; let ok = true; for (let d = 0; d <= reach && ok; d += DS) ok = this.free(s + dir * d, side, u); if (ok) { best = u; cost = c; } }
    return best;
  }
}

// ---------------------------------------------------------------- module
const closeTo = (pts, x, z) => { let k = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [a, b] = pts[i], [c, d] = pts[j], dx = c - a, dz = d - b, t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(x - a - dx * t, z - b - dz * t) < .6) return true; if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) k = !k; } return k; };
export async function build(ctx) {
  const { spine } = ctx, L = spine.length, random = rng(5150), pick = l => l[Math.floor(random() * l.length)], paths = new Paths(ctx), { material, depth } = materials();
  // Same positions as the painted zebras in road.mjs.
  const zebras = [10, L - 10]; for (const j of ctx.junctions) if (j.width >= 10) zebras.push(j.s - j.width / 2 - 1.5, j.s + j.width / 2 + 1.5);

  const meshes = {}, people = [];
  for (let i = 0; i < COUNT; i++) {
    const type = PLAN[i % PLAN.length], w = WARDROBE[type], child = type === 'schoolgirl' || (type === 'student' && random() < .5);
    const colours = [pick(SKINS), pick(w.top), pick(w.bottom), pick(w.accent)].flatMap(c => new THREE.Color(c).toArray());
    const male = type === 'man' || type === 'lungi';
    people.push({ type, colours, size: child ? .8 + random() * .08 : (male || type === 'student' ? .97 + random() * .1 : .9 + random() * .08), girth: child ? .9 : .92 + random() * .24, seed: (male ? .5 + random() * .49 : random() * .49) + (type !== 'churidar' && type !== 'student' && !child && random() < .3 ? 1 : 0), // above 1: grey hair
      pace: (type === 'saree' || type === 'lungi' ? .95 : 1.15) + random() * .35, s: 0, u: 0, side: 1, dir: 1, want: 9.4, v: 0, yaw: 0, phase: random() * 6.28, stride: 0, pose: 0, y: .16, mode: 'walk', wait: 0, x: 0, z: 0, active: false, stuck: 0, chosen: -1, face: 0, r: .25, speed: 0 });
  }
  // Bejai: passengers waiting at the bus stand and a few people walking its footpaths. They keep to fixed spots or a fixed stretch.
  const road = ctx.bejai, fixed = [], ksr = ctx.ksr; if (road) {
    const spots = []; for (let i = 0; i < 9; i++) spots.push([276 + i * 7.4 + random() * 2, 19 + random() * 4.5]); for (let i = 0; i < 6; i++) spots.push([215 + i * 3.2, -12.3 - random()]);
    const add = (x, z, yaw, more) => { const p = people[Math.floor(random() * COUNT)]; fixed.push({ ...p, fixed: true, bus: true, friend: true, side: 0, mode: 'stand', active: true, x, z, y: .02, yaw, face: yaw, stride: 0, v: 0, pose: random() < .35 ? 1 : 0, phase: random() * 6.28, ...more }); };
    for (const [d, u] of spots) { const [x, z] = road.at(d, u); if (!ctx.colliders.some(c => c.pts && closeTo(c.pts, x, z))) add(x, z, random() * 6.28); }
    if (road.shed) for (let a = 2; a < road.shed.len - 2; a += 2.6) { const [x, z] = road.shed.at(a + random(), 4 + random() * 4); add(x, z, road.shed.yaw + (random() - .5) * 1.6, { y: .3 }); }
    for (const [side, a, b] of [[-1, 34, 200], [-1, 294, 500], [1, 34, 248], [1, 34, 248], [1, 363, 448], [-1, 34, 200], [-1, 294, 500], [1, 284, 338]]) for (let k = 0; k < 2; k++) add(0, 0, 0, { stroll: [a, b], along: a + random() * (b - a), lane: side * (9.15 + random() * .35), heading: random() < .5 ? -1 : 1, y: .16, pose: 0 });
  }
  // K S Rao Road: people beside the shops, wherever the baked street leaves room, and in the church forecourt. On the last stretch some walk.
  if (ksr) {
    const add = (x, z, yaw, more) => { const p = people[Math.floor(random() * COUNT)]; fixed.push({ ...p, fixed: true, bus: true, friend: true, side: 0, mode: 'stand', active: true, x, z, y: ksr.ground(x, z), yaw, face: yaw, stride: 0, v: 0, pose: random() < .35 ? 1 : 0, phase: random() * 6.28, ...more }); };
    for (let d = 60; d < ksr.join - 6; d += 5) { const side = random() < .5 ? -1 : 1, u = side * (9.6 + random() * 1.6), [x, z] = ksr.at(d, u); let free = Math.hypot(x + 11, z - 710) > 26; ctx.land.solid(x, z, .45, () => { free = false; }); if (free) add(x, z, ksr.frame(d).yaw + (random() < .5 ? 0 : Math.PI) + (random() - .5)); }
    for (const [x, z] of [[409, 1499], [408.4, 1500.2], [407.8, 1507], [398, 1520], [396.8, 1520.8], [392, 1492], [415, 1489.6], [390, 1500]]) add(x, z, random() * 6.28);
    for (const [side, a, b] of ksr.tail.ranges[-1].map(q => [-1, ...q]).concat(ksr.tail.ranges[1].map(q => [1, ...q]))) if (b - a > 14) for (let k = 0; k < Math.min(6, (b - a) / 14); k++) add(0, 0, 0, { road: ksr.tail, stroll: [a + 1, b - 1], along: a + 1 + random() * (b - a - 2), lane: side * (9.15 + random() * .35), heading: random() < .5 ? -1 : 1, y: 7.31, pose: 0 });
  }
  // The road to Yeyyadi: people on its footpaths, at the bus shelters, at the polytechnic gate and in the yard of Vishwas Anmol.
  const yey = ctx.yey; if (yey) {
    const add = (x, z, yaw, more) => { const p = people[Math.floor(random() * COUNT)]; fixed.push({ ...p, fixed: true, bus: true, friend: true, side: 0, mode: 'stand', active: true, x, z, y: .16, yaw, face: yaw, stride: 0, v: 0, pose: random() < .35 ? 1 : 0, phase: random() * 6.28, ...more }); };
    for (const q of yey.shelters) for (let i = 0; i < 4; i++) { const [x, z] = yey.at(q.d - 2.6 + i * 1.7 + random() * .5, q.side * (11.2 + random() * 1.2)); add(x, z, yey.frame(q.d).yaw - q.side * Math.PI / 2 + (random() - .5)); }
    for (const [a, u] of [[-3.4, -9.6], [-2.6, -9.9], [3.2, -9.4], [1.2, -15.6], [.4, -16]]) { const [x, z] = yey.at(yey.gate + a, u); add(x, z, random() * 6.28, { y: .02 }); }
    const [p, q, m] = yey.yard; for (const [a, o] of [[.3, .8], [.34, .84], [.5, .7]]) add(p[0] + (q[0] - p[0]) * a + (m[0] - q[0]) * o, p[1] + (q[1] - p[1]) * a + (m[1] - q[1]) * o, random() * 6.28, { y: .02 });
    for (const side of [-1, 1]) for (const [a, b] of yey.ranges[side]) if (b - a > 14) for (let k = 0; k < Math.min(5, (b - a) / 38); k++) add(0, 0, 0, { road: yey, stroll: [a + 1, b - 1], along: a + 1 + random() * (b - a - 2), lane: side * (9.15 + random() * .35), heading: random() < .5 ? -1 : 1, pose: 0 });
  }
  // The further roads: walkers on the footpaths, people at the shelters and in the temple yards.
  for (const r of ctx.more) {
    const add = (x, z, yaw, more) => { const p = people[Math.floor(random() * COUNT)]; fixed.push({ ...p, fixed: true, bus: true, friend: true, side: 0, mode: 'stand', active: true, x, z, y: r.level + .16, yaw, face: yaw, stride: 0, v: 0, pose: random() < .35 ? 1 : 0, phase: random() * 6.28, ...more }); };
    for (const q of r.shelters) for (let i = 0; i < 4; i++) { const [x, z] = r.at(q.d - 2.6 + i * 1.7 + random() * .5, q.side * (11.2 + random() * 1.2)); add(x, z, r.frame(q.d).yaw - q.side * Math.PI / 2 + (random() - .5)); }
    for (const y of r.yards) for (let i = 0; i < 40; i++) { const a = random(), b = random(), x = (y[0][0] * (1 - a) + y[1][0] * a) * (1 - b) + (y[3][0] * (1 - a) + y[2][0] * a) * b, z = (y[0][1] * (1 - a) + y[1][1] * a) * (1 - b) + (y[3][1] * (1 - a) + y[2][1] * a) * b; if (i % 3 === 0 && r.locate(x, z).far > 11 && !ctx.colliders.some(c => c.pts ? closeTo(c.pts, x, z) : Math.hypot(c.x - x, c.z - z) < c.r + .4)) add(x, z, random() * 6.28, { y: r.level + .02 }); }
    for (const side of [-1, 1]) for (const [a, b] of r.ranges[side]) if (b - a > 14) for (let k = 0; k < Math.min(4, (b - a) / 45); k++) add(0, 0, 0, { road: r, stroll: [a + 1, b - 1], along: a + 1 + random() * (b - a - 2), lane: side * (9.15 + random() * .35), heading: random() < .5 ? -1 : 1, pose: 0 });
  }
  // Riders who have fallen off get up and stand beside their two-wheeler. traffic.mjs asks for one.
  const spare = Array.from({ length: 5 }, (_, i) => ({ ...people.filter(p => p.type === (i % 3 ? 'man' : 'churidar'))[i % 3], fixed: true, bus: true, friend: true, side: 0, mode: 'stand', active: false, until: 0, stride: 0, v: 0, pose: 0 })); fixed.push(...spare);
  ctx.bystander = (x, z, yaw) => {
    const p = spare.reduce((a, b) => a.until <= b.until ? a : b); let at = null;
    for (const [side, along] of [[1, 0], [-1, 0], [0, 1.5], [0, -1.5]]) { const px = x + Math.cos(yaw) * side * 1.35 + Math.sin(yaw) * along, pz = z - Math.sin(yaw) * side * 1.35 + Math.cos(yaw) * along; let ok = !(ctx.traffic || []).some(t => !t.taken && Math.hypot(t.x - px, t.z - pz) < t.length / 2 + .3 && !(t.x === x && t.z === z)); ctx.land?.solid(px, pz, .3, () => { ok = false; }); if (ok) { at = [px, pz]; break; } }
    if (!at) return null; p.until = clock + 70; p.phone = clock + 6; const face = Math.atan2(x - at[0], z - at[1]); return Object.assign(p, { active: true, x: at[0], z: at[1], y: ctx.groundAt?.(...at) || 0, yaw: face, face, pose: 0, watch: null });
  };
  people.push(...fixed);
  let clock = 0, seen = null;
  // People close to a crash turn to look for a while; the nearest step back first.
  function notice() {
    const e = ctx.crashes?.[0]; if (!e || e === seen) return; seen = e;
    for (const p of people) { if (!p.active || p.mode === 'cross') continue; const d = Math.hypot(p.x - e.x, p.z - e.z); if (d < 17 && random() < 1.25 - d / 22) p.watch = { x: e.x, z: e.z, from: clock + random() * .5, until: clock + 5 + random() * 7, back: d < 5.5 ? .9 : 0 }; }
  }
  const looks = p => { const w = p.watch; if (!w) return null; if (clock > w.until) { p.watch = null; return null; } return clock < w.from ? null : w; };
  const turnTo = (p, yaw, dt) => { const a = yaw - p.yaw; p.yaw += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 7); };
  function stroll(p, dt) {
    const w = looks(p);
    if (w) {
      turnTo(p, Math.atan2(w.x - p.x, w.z - p.z), dt); let v = 0;
      if (w.back > 0 && !p.stroll) { const l = Math.hypot(p.x - w.x, p.z - w.z) || 1, x = p.x + (p.x - w.x) / l * dt * 1.1, z = p.z + (p.z - w.z) / l * dt * 1.1; let ok = true; ctx.land?.solid(x, z, .3, () => { ok = false; }); w.back -= dt; if (ok) { p.x = x; p.z = z; v = 1.1; } }
      p.v = v; p.stride += ((v ? .25 : 0) - p.stride) * Math.min(1, dt * 7); if (v) p.phase = (p.phase + dt * 7) % 6.283185; return;
    }
    if (p.until !== undefined) { if (clock > p.phone) p.pose = 1; if (clock > p.until && Math.hypot(p.x - ctx.camera.position.x, p.z - ctx.camera.position.z) > 25 && !visible(p.x, p.z)) p.active = false; return; }
    if (!p.stroll) { if (p.stride) p.stride = Math.max(0, p.stride - dt); turnTo(p, p.face, dt); }
    if (p.stroll) {
      const q = ctx.player, held = q && Math.hypot(q.x - p.x, q.z - p.z) < (q.inCar ? 3.4 : 1), want = held ? 0 : p.pace; p.v += (want - p.v) * Math.min(1, dt * 6); p.along += p.heading * p.v * dt; if (p.along > p.stroll[1]) p.heading = -1; if (p.along < p.stroll[0]) p.heading = 1;
      const on = p.road || road, f = on.frame(p.along), [x, z] = on.at(p.along, p.lane); p.x = x; p.z = z; p.yaw = f.yaw + (p.heading > 0 ? 0 : Math.PI); p.speed = p.v; const target = p.v < .08 ? 0 : clamp(.2 + p.v * .17, 0, .34); p.stride += (target - p.stride) * Math.min(1, dt * 7);
      if (p.v > .05) p.phase = (p.phase + dt * 6.283 * p.v / Math.max(.5, 4 * HIP * p.size * Math.sin(Math.max(p.stride, .2)))) % 6.283185;
    }
  }
  for (const type of Object.keys(TYPES)) {
    const n = people.filter(p => p.type === type).length, g = TYPES[type](), m = new THREE.InstancedMesh(g, material, n);
    for (const [name, size] of [['iWalk', 4], ['iSkin', 3], ['iTop', 3], ['iBottom', 3], ['iAccent', 3]]) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.customDepthMaterial = depth; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.name = 'people ' + type; m.userData = { used: 0, near: 0 };
    m.onBeforeShadow = () => { m.count = m.userData.near; }; m.onAfterShadow = () => { m.count = m.userData.used; };
    meshes[type] = m; ctx.scene.add(m);
  }

  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.4), visible = (x, z) => { ball.center.set(x, 1, z); return frustum.intersectsSphere(ball); };
  const shops = (s, side) => ctx.buildings.some(b => b.side === side && b.uMin < 24 && s > b.s0 && s < b.s1) || ctx.reserved.some(r => r.side === side && s > r.s0 && s < r.s1);
  const crowded = (s, side, u, self, r = .75) => people.some(o => o !== self && o.active && o.side === side && Math.abs(o.s - s) < r && Math.abs(Math.abs(o.u) - u) < r * .8);
  const locatePerson = p => { const f = spine.frame(p.s); p.x = f.x + f.nx * p.u; p.z = f.z + f.nz * p.u; return f; };

  // Puts a person somewhere new. far: only near the edge of the window or out of sight.
  function place(p, focus, far) {
    for (let tries = 0; tries < 14; tries++) {
      const s = far ? focus + (random() < .5 ? -1 : 1) * (REACH - random() * 14) : focus + (random() * 2 - 1) * REACH, side = random() < .5 ? -1 : 1; if (s < 18 || s > L - 18) continue;
      const stand = random() < .45 && shops(s, side) && !ctx.isOpen(s, side, 1.5), want = stand ? 9.55 + random() * .3 : 9.05 + random() * .75, u = paths.lane(s, side, 1, want, .5); if (u === null || crowded(s, side, u, p)) continue;
      const f = spine.frame(s), x = f.x + f.nx * u * side, z = f.z + f.nz * u * side; if (far && visible(x, z) && Math.abs(s - focus) < REACH - 16) continue;
      if (ctx.player && Math.hypot(ctx.player.x - x, ctx.player.z - z) < 4) continue;
      Object.assign(p, { s, side, u: u * side, want: u, dir: far && random() < .75 ? Math.sign(focus - s) || 1 : random() < .5 ? -1 : 1, mode: stand ? 'stand' : 'walk', wait: stand ? 15 + random() * 40 : 0, v: 0, active: true, stuck: 0, chosen: -1, pose: random() < (stand ? .4 : .1) ? 1 : 0, x, z });
      p.y = ctx.isOpen(s, side) ? 0 : .16; p.face = f.yaw + (random() < .5 ? -side * Math.PI / 2 : random() * 6.28); p.yaw = stand ? p.face : f.yaw + (p.dir > 0 ? 0 : Math.PI);
      return true;
    }
    p.active = false; p.wait = .5 + random(); return false;
  }
  // Two or three people per shelter, facing the road, and one person beside some of the standing ones to talk to.
  function dress(focus) {
    let i = 0; for (const h of paths.shelters) if (Math.abs(h.s - focus) < REACH) for (const at of [-1.7, .2, 1.5]) {
      const p = people[(i++ * 7 + 3) % COUNT], u = paths.lane(h.s + at, h.side, 1, 9.45, 0); if (u === null || crowded(h.s + at, h.side, u, p, .5)) continue; const f = spine.frame(h.s + at);
      Object.assign(p, { s: h.s + at, side: h.side, u: u * h.side, want: u, mode: 'stand', wait: 60 + random() * 60, active: true, v: 0, y: .16, face: f.yaw - h.side * Math.PI / 2 + (random() - .5) * .9, pose: random() < .5 ? 1 : 0, bus: true }); p.yaw = p.face; locatePerson(p);
    }
    for (const a of people) if (a.active && a.mode === 'stand' && !a.bus && random() < .6) {
      const b = people.find(o => o.active && o.mode === 'walk' && !o.friend); if (!b) break; const s = a.s + .8, u = paths.lane(s, a.side, 1, Math.abs(a.u) - .1, 0); if (u === null || ctx.isOpen(s, a.side, 1) || crowded(s, a.side, u, b, .5)) continue;
      const north = spine.frame(s).yaw; Object.assign(b, { s, side: a.side, u: u * a.side, want: u, mode: 'stand', wait: a.wait, face: north + Math.PI, yaw: north + Math.PI, friend: true, pose: 0, v: 0, y: .16 }); a.face = a.yaw = north; a.pose = 0; locatePerson(b);
    }
  }

  const around = (x, z, r) => ctx.trafficNear?.(x, z, r) || ctx.traffic || [];
  // Is the carriageway on this side free long enough to walk across? bold: step out and let traffic brake.
  function gapFor(s, side, seconds, bold) {
    const f = spine.frame(s); for (const list of [ctx.player?.inCar ? [ctx.player] : [], around(f.x, f.z, 80)]) for (const t of list) {
      if (t.parked || !Number.isFinite(t.s) || Math.abs(t.s - s) > 75 || (Math.sign(t.u) !== side && !t.turn)) continue;
      const along = t.dir ?? (Math.cos((t.yaw || 0) - spine.frame(t.s).yaw) * (t.speed < 0 ? -1 : 1) > 0 ? 1 : -1), v = Math.abs(t.speed || 0), d = (s - t.s) * along - (t.length || 4.2) / 2;
      if (d < -(t.length || 4.2) - 1.2) continue; if (d < .8) return false;
      if (v > .4 && d < (bold ? v * v / 5 + 6 : v * seconds + 4)) return false;
    }
    return true;
  }
  // Someone already on the road waits for a vehicle that is about to pass right in front.
  function carAhead(p, step) {
    const u = p.u + step * .9;
    for (const t of around(p.x, p.z, 45)) { if (t.parked || Math.abs(t.s - p.s) > 30) continue; const d = (p.s - t.s) * (t.dir || 1) - t.length / 2; if (Math.abs(t.u - u) < t.width / 2 + .45 && d > -t.length - .5 && d < t.speed * 1.3 + .6) return true; }
    return false;
  }

  function threat(p) { // the player, on foot or in a car, and vehicles that slide after a crash
    const d = danger(p, ctx.player); if (d) return d; for (const t of ctx.npc?.list || []) if (t.npc?.awake) { const e = danger(p, t); if (e) return e; } return null;
  }
  function danger(p, q) { // how close, and which way to step
    if (!q || !Number.isFinite(q.x)) return null; const dx = p.x - q.x, dz = p.z - q.z, d2 = dx * dx + dz * dz; if (d2 > 144) return null;
    const fx = Math.sin(q.yaw || 0), fz = Math.cos(q.yaw || 0), v = q.speed || 0, along = dx * fx + dz * fz, across = dx * fz - dz * fx, car = q.inCar ?? true, hl = car ? (q.length || 4.2) / 2 : .25, hw = car ? (q.width || 1.8) / 2 : .25;
    const gap = Math.hypot(Math.max(0, Math.abs(along) - hl), Math.max(0, Math.abs(across) - hw)), coming = car && Math.abs(v) > 2.5 && along * Math.sign(v) > 0 && along * Math.sign(v) < hl + Math.abs(v) * 1.1 && Math.abs(across) < hw + .9;
    return gap < .75 || coming ? { gap, coming, dx, dz } : null;
  }

  function step(p, dt) {
    let f = spine.frame(p.s), speed = 0, du = 0, facing = p.yaw;
    const danger = threat(p), w = danger || p.mode === 'cross' ? null : looks(p);
    if (p.mode === 'cross') {
      const goal = p.to, away = Math.sign(goal - p.u), near = Math.sign(p.u) || -away, a = Math.abs(p.u);
      p.wait += dt;
      if (p.stage === 0) { // at the kerb
        if (a > 8.95) { du = away; speed = p.pace; } else if (gapFor(p.s, near, 5.6 / p.pace * 1.2, p.wait > 9)) { p.stage = 1; p.wait = 0; } else facing = f.yaw + away * Math.PI / 2;
      } else if (p.stage === 1) { // first carriageway
        if (away * p.u >= -.12) { p.stage = 2; p.wait = 0; } else if (carAhead(p, away) && a < 7.6) facing = f.yaw + away * Math.PI / 2; else { du = away; speed = p.pace * 1.15; }
      } else if (p.stage === 2) { if (gapFor(p.s, away, 5.6 / p.pace * 1.2, p.wait > 7)) p.stage = 3; else facing = f.yaw + away * Math.PI / 2; } else {
        if (Math.abs(p.u) >= Math.abs(goal) - .05 && Math.sign(p.u) === Math.sign(goal)) { p.mode = 'walk'; p.side = Math.sign(p.u); p.want = Math.abs(goal); p.dir = random() < .5 ? -1 : 1; p.wait = 0; } else if (carAhead(p, away) && a < 7.4) facing = f.yaw + away * Math.PI / 2; else { du = away; speed = p.pace * 1.15; }
      }
      if (danger && danger.gap < .5 && speed > 0) speed = 0;
      p.u += du * speed * dt; if (speed) facing = f.yaw + du * Math.PI / 2;
    } else if (w) {
      facing = Math.atan2(w.x - p.x, w.z - p.z); const u = Math.abs(p.u) + dt * 1.1; if (w.back > 0 && u < 9.88 && paths.free(p.s, p.side, u)) { w.back -= dt; p.u = u * p.side; speed = 1.1; }
    } else if (p.mode === 'stand' && !danger) { p.wait -= dt; facing = p.face; if (p.wait <= 0) { p.mode = 'walk'; p.bus = p.friend = false; p.pose = 0; p.want = 9.05 + random() * .7; } } else {
      const u = Math.abs(p.u), side = p.side; let forward = p.pace, want = p.want;
      if (danger) { const outward = (danger.dx * f.nx + danger.dz * f.nz) * side; want = danger.coming ? 9.88 : clamp(u + (outward >= 0 ? .5 : -.5), U0, 9.88); forward = danger.coming ? 2.6 : p.pace * .6; const back = (danger.dx * f.tx + danger.dz * f.tz) * p.dir; if (back > 0 && danger.coming) forward = 2.8; else if (back < 0 && danger.gap < .7) forward = 0; }
      // Pass others with a shoulder's width to spare.
      for (const o of people) { if (o === p || !o.active || o.side !== side || o.mode === 'cross') continue; const d = (o.s - p.s) * p.dir, e = Math.abs(o.u) - u; if (d > 0 && d < 2 && Math.abs(e) < .5) { want = clamp(Math.abs(o.u) + (e > 0 || Math.abs(o.u) > 9.6 ? -.58 : .58), U0, 9.88); if (d < .55 && Math.abs(e) < .36) forward *= .15; } }
      const lane = paths.lane(p.s, side, p.dir, want, 2.5) ?? paths.lane(p.s, side, p.dir, want, 1);
      if (lane === null) { p.stuck += dt; forward = 0; if (p.stuck > .5) { p.dir = -p.dir; p.stuck = 0; } } else {
        p.stuck = 0; const gap = lane - u; du = clamp(gap * 2, -.75, .75); if (Math.abs(gap) > .25 && !paths.free(p.s + p.dir * .5, side, u)) forward *= .2;
      }
      const ns = p.s + p.dir * forward * dt, nu = clamp(u + du * dt, U0, U0 + DU * (NU - 1)), here = paths.free(p.s, side, u);
      if (!here || paths.free(ns, side, nu)) { p.s = ns; p.u = nu * side; } else if (paths.free(ns, side, u)) { p.s = ns; du = 0; } else if (paths.free(p.s, side, nu)) { p.u = nu * side; forward = 0; } else { forward = 0; du = 0; p.stuck += dt; if (p.stuck > .8) { p.dir = -p.dir; p.stuck = 0; } }
      if (p.s < 17) p.dir = 1; if (p.s > L - 17) p.dir = -1;
      speed = Math.hypot(forward, du); if (speed > .2) facing = Math.atan2(f.tx * p.dir * forward + f.nx * du * side, f.tz * p.dir * forward + f.nz * du * side);
      // Walkers stop for the bus, or for a look at the shops.
      const spot = Math.floor(p.s); if (spot !== p.spot && !danger && speed > .2) {
        p.spot = spot; const shelter = paths.shelters.find(h => h.side === side && Math.abs(h.s - p.s) < 2);
        if (shelter ? random() < .22 && people.filter(o => o.active && o.mode === 'stand' && o.side === side && Math.abs(o.s - shelter.s) < 3).length < 4 : random() < .018 && u > 9.3 && !ctx.isOpen(p.s, side, 1.5) && shops(p.s, side)) {
          p.mode = 'stand'; p.bus = !!shelter; p.wait = (shelter ? 40 : 8) + random() * 35; p.pose = random() < .4 ? 1 : 0; p.face = f.yaw + (shelter ? -1 : 1) * side * Math.PI / 2 + (random() - .5) * .8;
        }
      }
      // At a zebra, some people cross.
      const z = zebras.findIndex(q => Math.abs(q - p.s) < .35); if (p.mode === 'walk' && z >= 0 && p.chosen !== z) { p.chosen = z; if (random() < .4 && u < 9.7) { p.mode = 'cross'; p.stage = 0; p.wait = 0; p.pose = 0; p.to = -side * (paths.lane(p.s, -side, 1, 9.3, 0) ?? 9.4); } } else if (z < 0) p.chosen = -1;
    }
    const a = Math.abs(p.u), ground = a > SECTION.kerb && !ctx.isOpen(p.s, Math.sign(p.u)) ? .16 : a < SECTION.median && !ctx.medianOpen(p.s) ? .22 : 0; p.y += clamp(ground - p.y, -dt * 1.1, dt * 1.1);
    f = locatePerson(p); let turn = facing - p.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); p.yaw += turn * Math.min(1, dt * 7);
    p.v += (speed - p.v) * Math.min(1, dt * 8); p.speed = p.v; const target = p.v < .08 ? 0 : clamp(.2 + p.v * .17, 0, p.type === 'saree' || p.type === 'lungi' ? .34 : .6); p.stride += (target - p.stride) * Math.min(1, dt * 7);
    if (p.v > .05) p.phase = (p.phase + dt * 6.283 * p.v / Math.max(.5, 4 * HIP * p.size * Math.sin(Math.max(p.stride, .2)))) % 6.283185; // feet keep pace with the ground
  }

  const matrix = new THREE.Matrix4(), at = new THREE.Vector3(), quat = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), scale = new THREE.Vector3(), order = []; let last = NaN;
  function draw() {
    const c = ctx.camera.position; order.length = 0; for (const m of Object.values(meshes)) m.userData.used = m.userData.near = 0;
    for (const p of people) if (p.active) { p.d = Math.hypot(p.x - c.x, p.z - c.z); if (p.d < 10 || (!p.fixed || p.d < 220) && visible(p.x, p.z)) order.push(p); }
    order.sort((a, b) => a.d - b.d);
    for (const p of order) {
      const m = meshes[p.type], g = m.geometry.attributes, i = m.userData.used++; if (p.d < 45) m.userData.near = i + 1;
      matrix.compose(at.set(p.x, p.y, p.z), quat.setFromAxisAngle(up, p.yaw), scale.set(p.size * p.girth, p.size, p.size * p.girth)); matrix.toArray(m.instanceMatrix.array, i * 16);
      g.iWalk.setXYZW(i, p.phase, p.stride, p.pose, p.seed); g.iSkin.array.set(p.colours.slice(0, 3), i * 3); g.iTop.array.set(p.colours.slice(3, 6), i * 3); g.iBottom.array.set(p.colours.slice(6, 9), i * 3); g.iAccent.array.set(p.colours.slice(9, 12), i * 3);
    }
    for (const m of Object.values(meshes)) { const n = m.userData.used; m.count = n; m.visible = n > 0; m.castShadow = m.userData.near > 0; if (n) { m.instanceMatrix.needsUpdate = true; for (const k of ['iWalk', 'iSkin', 'iTop', 'iBottom', 'iAccent']) m.geometry.attributes[k].needsUpdate = true; } }
  }
  function update(dt) {
    const useCamera = ctx.testCamera || !ctx.player, q = useCamera ? spine.locate(ctx.camera.position.x, ctx.camera.position.z).s : Number.isFinite(ctx.player.s) ? ctx.player.s : spine.locate(ctx.player.x, ctx.player.z).s, focus = clamp(q, 0, L);
    ctx.camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(vp.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse));
    if (!(Math.abs(focus - last) < 60)) { for (const p of people) if (!p.fixed) { p.active = p.bus = p.friend = false; } for (const p of people) if (!p.fixed) place(p, focus, false); dress(focus); }
    last = focus; ctx.crossing.length = 0; clock += dt; notice(); const eye = ctx.camera.position;
    for (const p of people) {
      if (p.fixed) { // those far off take a longer step now and then
        p.owed = (p.owed ?? 9) + dt; if (p.owed < 9 && p.owed < .4 && (p.x - eye.x) ** 2 + (p.z - eye.z) ** 2 > 240 * 240) continue; stroll(p, Math.min(p.owed, .5)); p.owed = 0; continue;
      }
      if (!p.active) { p.wait -= dt; if (p.wait > 0 || !place(p, focus, true)) continue; }
      else if (Math.abs(p.s - focus) > REACH + 8 && p.mode !== 'cross') { p.bus = p.friend = false; if (!place(p, focus, true)) continue; }
      step(p, dt); if (p.mode === 'cross' && p.stage > 0 && Math.abs(p.u) < 8 && Math.abs(p.u) > .3) ctx.crossing.push(p);
    }
    draw();
  }
  ctx.people = people; ctx.crossing = []; ctx.updaters.push(update); ctx.peopleDebug = { people, paths, update, draw, meshes, zebras };
}
