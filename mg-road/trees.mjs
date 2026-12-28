// Street trees, palms and shrubs of MG Road.
// Everything (leaves and bark) shares one atlas and one material, and is queued through ctx.add, so a whole
// 80 m chunk of vegetation is a single draw call however many species and variants it holds.
import { THREE, rng, LANDMARKS } from './core.mjs';
import { FX } from './fx.mjs';
import { plateAt } from './ksr.mjs';

const ATLAS = 2048, TAU = Math.PI * 2;
// Atlas cells in pixels: x, y, width, height. Everything below BARK_ROW is bark; the shader relies on that.
const BARK_ROW = 1536;
const CELL = {
  rainA: [0, 0, 512, 512], rainB: [512, 0, 512, 512], broadA: [1024, 0, 512, 512], broadB: [1536, 0, 512, 512],
  mango: [0, 512, 512, 512], ashoka: [512, 512, 512, 512], needle: [1024, 512, 512, 512], bougain: [1536, 512, 512, 512],
  palm: [0, 1024, 1024, 256], banana: [0, 1280, 1024, 256], shrub: [1024, 1024, 512, 512], weed: [1536, 1024, 512, 512],
  barkRain: [0, 1536, 512, 512], barkPalm: [512, 1536, 512, 512], barkGrey: [1024, 1536, 512, 512],
};
const mix = (a, b, t) => a + (b - a) * t, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- atlas

const rgb = (c, k = 1) => `rgb(${c.map(v => Math.round(clamp(v * k, 0, 255))).join(',')})`;

// One pointed leaf from (x, y) along angle a, with a lighter half and a midrib.
function leaf(c, x, y, a, len, wide, color, light = 1.18) {
  c.save(); c.translate(x, y); c.rotate(a);
  for (const side of [1, -1]) {
    c.fillStyle = rgb(color, side > 0 ? light : .9); c.beginPath(); c.moveTo(0, 0);
    c.bezierCurveTo(len * .22, side * wide * .75, len * .62, side * wide * .6, len, 0); c.closePath(); c.fill();
  }
  if (len > 20) { c.strokeStyle = rgb(color, 1.45); c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.lineTo(len * .92, 0); c.stroke(); }
  c.restore();
}
// Point inside an irregular blob, so card outlines are ragged instead of square or round.
function blob(random, size = 512, reach = .41) {
  const lobes = [1, 2, 3].map(() => random() * TAU);
  return () => {
    const a = random() * TAU, edge = .74 + .12 * Math.sin(a * 3 + lobes[0]) + .13 * Math.sin(a * 5 + lobes[1]) + .1 * Math.sin(a * 8 + lobes[2]);
    const r = Math.min(.45, Math.sqrt(random()) * edge * reach * (random() < .12 ? 1.22 : 1)) * size; // a few loose sprigs outside the outline
     return [size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r, a, r / (size * reach)];
  };
}
function twigs(c, random, n, color = [62, 50, 36]) {
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + random(), l = 130 + random() * 80; c.strokeStyle = rgb(color, .8 + random() * .4); c.lineWidth = 2 + random() * 3;
    c.beginPath(); c.moveTo(256, 256); c.quadraticCurveTo(256 + Math.cos(a) * l * .6, 256 + Math.sin(a) * l * .6, 256 + Math.cos(a + .4) * l, 256 + Math.sin(a + .4) * l); c.stroke();
  }
}
// Rain tree: bipinnate fronds of many small oval leaflets.
function drawRain(c, seed, count) {
  const random = rng(seed), at = blob(random); twigs(c, random, 7);
  for (let i = 0; i < count; i++) {
    const [x, y, a] = at(), k = i / count, dir = a + (random() - .5) * 2.2, len = 34 + random() * 26;
    const q = k * (.25 + random() * .75), tone = [mix(38, 104, q), mix(50, 118, q), mix(28, 56, q)], n = 7;
    c.save(); c.translate(x, y); c.rotate(dir);
    for (let j = 0; j < n; j++) for (const side of [-1, 1]) {
      const t = (j + .6) / n, l = 12 * (1.05 - t * .45);
      c.fillStyle = rgb(tone, .82 + random() * .4); c.beginPath(); c.ellipse(t * len, side * (l * .55), l * .62, 2.6 + random(), side * 1.05, 0, TAU); c.fill();
    }
    c.restore();
  }
}
function drawBroad(c, seed, count, { size = 40, wide = .42, dark = [34, 50, 25], bright = [108, 130, 60], droop = 0, reach = .41, flush = 0 }) {
  const random = rng(seed), at = blob(random, 512, reach); twigs(c, random, 8);
  for (let i = 0; i < count; i++) {
    const [x, y, a] = at(), k = Math.pow(i / count, 1.2) * (.45 + random() * .55), len = size * (.7 + random() * .6);
    const dir = droop ? mix(a, Math.PI / 2, droop) + (random() - .5) * 1.1 : a + (random() - .5) * 2.6;
    const tone = dark.map((v, j) => mix(v, bright[j], k)); if (random() < flush) { tone[0] *= 1.45; tone[1] *= 1.12; }
    leaf(c, x - Math.cos(dir) * len * .5, y - Math.sin(dir) * len * .5, dir, len, len * wide, tone);
  }
}
function drawAshoka(c) { // long wavy leaves that all hang down
  const random = rng(61);
  for (let i = 0; i < 250; i++) {
    const k = i / 250, y = 10 + random() * 390, half = 210 * Math.sqrt(clamp(1 - Math.abs(y - 190) / 330)), x = 256 + (random() * 2 - 1) * half, len = 70 + random() * 45;
    const t = k * (.4 + random() * .6); leaf(c, x, y, Math.PI / 2 + (x - 256) / 900 + (random() - .5) * .5, Math.min(len, 502 - y), 13, [mix(24, 80, t), mix(46, 122, t), mix(18, 42, t)]);
  }
}
function drawNeedle(c) { // casuarina: grey-green hanging sprays
  const random = rng(71), at = blob(random);
  for (let i = 0; i < 460; i++) {
    const [x, y, a] = at(), t = random() * (.3 + .7 * i / 460), len = 45 + random() * 60; c.strokeStyle = rgb([mix(38, 104, t), mix(52, 120, t), mix(34, 72, t)]); c.lineWidth = 1.6 + random() * 1.4;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * len * .5, y + Math.sin(a) * len * .4, clamp(x + Math.cos(a) * len * .6, 6, 506), clamp(y + len * .75, 6, 506)); c.stroke();
  }
}
function drawBougain(c) {
  drawBroad(c, 81, 240, { size: 30, wide: .5, bright: [88, 122, 48] }); const random = rng(82), at = blob(random);
  for (let i = 0; i < 340; i++) {
    const [x, y] = at(), t = random(), tone = [mix(142, 214, t), mix(22, 62, t), mix(84, 138, t)];
    for (let j = 0; j < 3; j++) leaf(c, x, y, j * TAU / 3 + t * 6, 14 + random() * 6, 9, tone, 1.1);
  }
}
function drawPalm(c) { // frond along +x, leaflets sweep forward from the rachis
  const random = rng(91), W = 1024, m = 128;
  c.lineCap = 'round';
  for (let i = 0; i < 66; i++) for (const side of [-1, 1]) {
    if (random() < .06) continue; const t = .09 + .88 * i / 66 + random() * .008, x = t * W, l = 126 * Math.pow(Math.sin(Math.PI * clamp(t * .86 + .12)), .6) * (.78 + random() * .24);
    const sweep = mix(.7, 1.7, t) * 48 * (.75 + random() * .5), k = random(), ex = Math.min(W - 6, x + sweep), ey = m + side * Math.min(l, 118);
    // Each leaflet is a sliver: widest near a third of its length, ending in a fine point that trails along the frond.
    c.fillStyle = rgb([mix(48, 104, k), mix(62, 114, k), mix(34, 62, k)]); c.beginPath(); c.moveTo(x - 1.5, m); c.quadraticCurveTo(x + sweep * .18 - 2, m + side * l * .66, ex, ey); c.quadraticCurveTo(x + sweep * .3 + 4, m + side * l * .5, x + 2.5, m); c.fill();
  }
  c.strokeStyle = 'rgb(128,122,72)'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, m); c.lineTo(W * .6, m); c.stroke(); c.lineWidth = 3; c.lineTo(W * .97, m); c.stroke();
}
function drawBanana(c) { // broad blade with wind tears
  const random = rng(101), W = 1024, m = 128, half = t => 118 * Math.pow(Math.sin(Math.PI * clamp(t * .93 + .045)), .55);
  for (const side of [-1, 1]) for (let i = 0; i < 150; i++) {
    const t = .08 + .9 * i / 150, x = t * W, l = half(t); if (random() < .07) continue;
    c.fillStyle = rgb([78, 106, 48], .7 + random() * .42 + (side > 0 ? .1 : 0)); c.beginPath(); c.moveTo(x - 1, m); c.lineTo(x + 8, m); c.lineTo(Math.min(1020, x + 30 + random() * 3), m + side * l * (.93 + random() * .07)); c.lineTo(x + 20, m + side * l); c.fill();
  }
  c.strokeStyle = 'rgb(158,172,90)'; c.lineWidth = 9; c.beginPath(); c.moveTo(0, m); c.lineTo(W * .95, m); c.stroke();
}
function drawWeed(c) { // grass blades and small dry stems rising from the bottom edge
  const random = rng(111);
  for (let i = 0; i < 240; i++) {
    const x = 60 + random() * 392, h = 120 + random() * 340 * (1 - Math.abs(x - 256) / 330), lean = (x - 256) * .35 + (random() - .5) * 130, dry = random() < .3, t = random();
    c.strokeStyle = dry ? rgb([150, 130, 78], .7 + t * .4) : rgb([mix(48, 112, t), mix(74, 136, t), 38]); c.lineWidth = 3 + random() * 4;
    c.beginPath(); c.moveTo(x, 512); c.quadraticCurveTo(x + lean * .2, 512 - h * .6, clamp(x + lean, 6, 506), 512 - h); c.stroke();
  }
  for (let i = 0; i < 130; i++) { const x = 70 + random() * 372, t = random(); leaf(c, x, 505 - random() * 250, -Math.PI / 2 + (random() - .5) * 2.4, 34 + random() * 26, 13, [mix(40, 100, t), mix(66, 128, t), 34]); }
}
function drawBark(c, kind) {
  const random = rng(121 + kind.length), base = { barkRain: [104, 93, 80], barkPalm: [134, 122, 106], barkGrey: [116, 106, 92] }[kind];
  c.fillStyle = rgb(base); c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(${random() < .5 ? '40,34,28' : '176,168,150'},${.05 + random() * .09})`; c.beginPath(); c.ellipse(random() * 512, random() * 512, 8 + random() * 40, 14 + random() * 60, 0, 0, TAU); c.fill(); }
  if (kind === 'barkPalm') for (let y = 0; y < 512; y += 24 + random() * 14) { c.fillStyle = 'rgba(52,42,32,.6)'; c.fillRect(0, y, 512, 4 + random() * 4); c.fillStyle = 'rgba(190,180,160,.3)'; c.fillRect(0, y + 8, 512, 3); }
  const cracks = kind === 'barkRain' ? 420 : 90;
  for (let i = 0; i < cracks; i++) {
    let x = random() * 512, y = random() * 512; c.strokeStyle = `rgba(${random() < .72 ? '30,24,19' : '158,146,126'},${.3 + random() * .4})`; c.lineWidth = 1 + random() * (kind === 'barkRain' ? 5 : 2);
    c.beginPath(); c.moveTo(x, y); for (let j = 0; j < 4; j++) { x += (random() - .5) * 18; y += 12 + random() * 22; c.lineTo(x, y); } c.stroke();
  }
  if (kind !== 'barkPalm') for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(${random() < .5 ? '96,112,66' : '188,188,172'},.22)`; c.beginPath(); c.ellipse(random() * 512, random() * 512, 6 + random() * 24, 6 + random() * 24, 0, 0, TAU); c.fill(); }
}

function createAtlas() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = ATLAS; const c = canvas.getContext('2d', { willReadFrequently: true });
  const paint = {
    rainA: () => drawRain(c, 11, 370), rainB: () => drawRain(c, 12, 240),
    broadA: () => drawBroad(c, 21, 1050, { size: 24, flush: .05 }), broadB: () => drawBroad(c, 22, 760, { size: 26, wide: .46, bright: [120, 138, 66], flush: .07 }),
    mango: () => drawBroad(c, 31, 900, { size: 36, wide: .25, dark: [30, 46, 24], bright: [92, 114, 54], droop: .45, flush: .05 }),
    ashoka: () => drawAshoka(c), needle: () => drawNeedle(c), bougain: () => drawBougain(c), palm: () => drawPalm(c), banana: () => drawBanana(c),
    shrub: () => drawBroad(c, 41, 1300, { size: 21, wide: .5, dark: [34, 54, 22], bright: [118, 144, 58], reach: .42 }), weed: () => drawWeed(c),
    barkRain: () => drawBark(c, 'barkRain'), barkPalm: () => drawBark(c, 'barkPalm'), barkGrey: () => drawBark(c, 'barkGrey'),
  };
  const pixels = new Uint8Array(ATLAS * ATLAS * 4);
  for (const [name, [x, y, w, h]] of Object.entries(CELL)) {
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); paint[name](); c.restore();
    // Fill empty pixels with the mean leaf colour, so mipmaps do not get dark fringes.
    const d = c.getImageData(x, y, w, h).data, sum = [0, 0, 0]; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { sum[0] += d[i]; sum[1] += d[i + 1]; sum[2] += d[i + 2]; n++; }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const from = (j * w + i) * 4, to = ((y + j) * ATLAS + x + i) * 4, solid = d[from + 3] > 100;
      for (let k = 0; k < 3; k++) pixels[to + k] = solid ? d[from + k] : sum[k] / n; pixels[to + 3] = d[from + 3];
    }
  }
  const t = new THREE.DataTexture(pixels, ATLAS, ATLAS, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// ---------------------------------------------------------------- material

const wind = { value: 0 };
// Whole trees lean slowly with height; only leaves (upper atlas rows) flutter. Works on world positions.
const WIND_VERTEX = `#include <begin_vertex>
  { float leafy = step(uv.y, ${(BARK_ROW / ATLAS).toFixed(4)}), h = max(position.y - 1., 0.); vec2 spot = position.xz;
    #ifdef USE_INSTANCING
    spot += instanceMatrix[3].xz;
    #endif
    float gust = .65 + .35 * sin(windTime * .37 + spot.x * .021 + spot.y * .017);
    float sway = sin(windTime * .9 + spot.x * .11 + spot.y * .09) * h * h * .00028 * gust;
    vec3 flutter = vec3(sin(windTime * 2.3 + position.x * 1.7 + position.y), sin(windTime * 1.9 + position.z * 1.9 + position.x) * .7, sin(windTime * 2.7 + position.z * 1.5 + position.y * 1.3));
    transformed += vec3(sway, 0., sway * .6) + flutter * leafy * gust * .028 * min(1., position.y * .5); }`;
// Averaged mip levels lose alpha, which would make far crowns vanish. Scale it back up by mip level.
const LEAFY = `step(vMapUv.y, ${(BARK_ROW / ATLAS).toFixed(4)})`;
const MIP_ALPHA = `#include <map_fragment>
  { vec2 texel = vMapUv * ${ATLAS}.; vec2 ddx = dFdx(texel), ddy = dFdy(texel);
    diffuseColor.a = min(1., diffuseColor.a * (1. + max(0., .5 * log2(max(dot(ddx, ddx), dot(ddy, ddy)))) * mix(.16, .05, step(.5, vMapUv.y) * step(vMapUv.y, .625) * step(vMapUv.x, .5)))); if (${LEAFY} < .5) diffuseColor.a = 1.; }`;

function createMaterials(map) {
  const shared = { map, alphaTest: .42, side: THREE.DoubleSide };
  const material = new THREE.MeshLambertMaterial({ ...shared, vertexColors: true, alphaToCoverage: true });
  // Alpha to coverage leaves partial alpha in the frame buffer; adding alpha keeps the canvas opaque.
  Object.assign(material, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
  material.onBeforeCompile = shader => {
    shader.uniforms.windTime = wind; shader.uniforms.treeNight = FX.uNight;
    shader.vertexShader = 'uniform float windTime; varying float vUpness;\n' + shader.vertexShader.replace('#include <begin_vertex>', WIND_VERTEX + '\n  vUpness = normal.y;');
    shader.fragmentShader = 'uniform float treeNight; varying float vUpness;\n' + shader.fragmentShader.replace('#include <map_fragment>', MIP_ALPHA + `
        { // Cards seen edge-on look like streaks, so fade them out.
          vec3 plane = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
          diffuseColor.a *= mix(1., smoothstep(.06, .34, abs(dot(plane, normalize(vViewPosition)))), ${LEAFY}); }`)
      .replace('#include <alphatest_fragment>', 'diffuseColor.a = clamp((diffuseColor.a - alphaTest) / max(fwidth(diffuseColor.a), .001) + .5, 0., 1.); if (diffuseColor.a == 0.) discard;')
      // Bent normals describe the crown, not the card, so back faces must not flip them.
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { float leafy = step(vMapUv.y, ${(BARK_ROW / ATLAS).toFixed(4)});
          // Sky and ground bounce (Lambert takes no environment light), then sun glowing through thin leaves.
          reflectedLight.indirectDiffuse += diffuseColor.rgb * mix(vec3(.30, .29, .19), vec3(.36, .42, .44), vUpness * .5 + .5) * (1. - treeNight * .93);
          #if NUM_DIR_LIGHTS > 0
            float through = pow(saturate(dot(-normalize(vViewPosition), -directionalLights[0].direction) * -1.), 4.);
            vec3 sunC = directionalLights[0].color * .24, thin = diffuseColor.rgb * vec3(1.1, 1.2, .38); float behind = saturate(dot(-normal, directionalLights[0].direction) * .6 + .4);
            // Leaves on the far side of the crown still pass some sun, whatever the shadow picture says.
            reflectedLight.directDiffuse += leafy * thin * sunC * (through * .6 + behind * .26);
          #endif
        }`);
  };
  const depth = new THREE.MeshDepthMaterial({ ...shared, depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = shader => {
    shader.uniforms.windTime = wind;
    // The depth shader only declares its uv attribute use through vMapUv; the raw attribute is always there.
    shader.vertexShader = 'uniform float windTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', WIND_VERTEX);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', MIP_ALPHA);
  };
  return { material, depth };
}

// ---------------------------------------------------------------- mesh building

class Builder {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; }
  vertex(p, n, u, v, c) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.col.push(c[0], c[1], c[2]); }
  // a and b run 0..1 across and up the cell.
  cellUv(cell, a, b) { const [x, y, w, h] = CELL[cell], m = y >= BARK_ROW ? 14 : 8; return [(x + m + a * (w - 2 * m)) / ATLAS, (y + m + (1 - b) * (h - 2 * m)) / ATLAS]; }
  // Tube along points with one radius each. The bark cell is mirrored every ring so it tiles without a seam line.
  tube(points, radii, sides, cell, shade, flare = 0) {
    const rings = points.map((p, i) => {
      const d = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize();
      const x = v3(1, 0, 0).addScaledVector(d, -d.x).normalize(), z = x.clone().cross(d);
      return Array.from({ length: sides + 1 }, (_, k) => { const a = k / sides * TAU, n = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)); const lobe = flare && i < 2 ? 1 + (i ? .25 : 1) * flare * (.55 + .45 * Math.sin(a * 4 + 1)) : 1; return { n, p: p.clone().addScaledVector(n, radii[i] * lobe) }; });
    });
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sides; k++) {
      const put = (r, q) => { const { p, n } = rings[r][q], s = shade(p); this.vertex(p, n, ...this.cellUv(cell, sides < 5 ? q / sides * .4 : q / sides, r % 2), [s, s, s]); };
      put(i, k); put(i, k + 1); put(i + 1, k); put(i + 1, k); put(i, k + 1); put(i + 1, k + 1);
    }
  }
  // Leaf card: a quad creased along a diagonal so it never reads as flat. normalAt and shadeAt take a position.
  card(centre, facing, up, w, h, cell, normalAt, shadeAt, { crease = .16, flip = false, base = false } = {}) {
    const x = up.clone().cross(facing).normalize(), y = facing.clone().cross(x).normalize(), q = [];
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const p = centre.clone().addScaledVector(x, (a - .5) * w).addScaledVector(y, (base ? b : b - .5) * h).addScaledVector(facing, (a === b ? -.5 : .5) * crease * h);
      q.push([p, normalAt(p), ...this.cellUv(cell, flip ? 1 - a : a, b), shadeAt(p)]);
    }
    for (const i of [0, 1, 2, 2, 1, 3]) this.vertex(...q[i]);
  }
  // Long leaf (palm frond, banana blade) folded along its midrib. centreline: points; width per point.
  blade(points, widths, cell, fold, tint, crownNormal = .5, hang = 0) {
    const across = hang ? [-1, -.5, 0, .5, 1] : [-1, 0, 1]; // hang: outer halves droop further, for palm leaflets
    const rows = points.map((p, i) => {
      const d = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize(), side = v3(d.z, 0, -d.x).normalize(), up = side.clone().cross(d); if (up.y < 0) up.negate();
      const n = up.clone().lerp(v3(d.x, .6, d.z).normalize(), crownNormal).normalize(), t = i / (points.length - 1);
      return across.map(k => ({ p: p.clone().addScaledVector(side, (hang && Math.abs(k) === 1 ? .8 * k : k) * widths[i]).addScaledVector(up, -Math.abs(k) * widths[i] * fold).add(v3(0, Math.abs(k) === 1 ? -hang * widths[i] : 0, 0)), n: n.clone().addScaledVector(side, k * .35).normalize(), uv: this.cellUv(cell, t, .5 + k * .5) }));
    });
    for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < across.length - 1; k++) for (const [r, q] of [[i, k], [i + 1, k], [i, k + 1], [i, k + 1], [i + 1, k], [i + 1, k + 1]]) { const e = rows[r][q]; this.vertex(e.p, e.n, ...e.uv, tint); }
  }
  done(extra) { return { pos: new Float32Array(this.pos), nor: new Float32Array(this.nor), uv: new Float32Array(this.uv), col: new Float32Array(this.col), ...extra }; }
}

const curve = (a, b, c, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, k = 1 - t; return v3(a.x * k * k + 2 * b.x * k * t + c.x * t * t, a.y * k * k + 2 * b.y * k * t + c.y * t * t, a.z * k * k + 2 * b.z * k * t + c.z * t * t); });
const taper = (r0, r1, n) => Array.from({ length: n + 1 }, (_, i) => mix(r0, r1, i / n));
const meanOf = list => list.reduce((a, p) => a.add(p), v3()).divideScalar(list.length);

// Splits points into k angular groups around a centre.
function sectors(points, centre, k, offset) {
  const sorted = points.map(p => ({ p, a: (Math.atan2(p.z - centre.z, p.x - centre.x) - offset + TAU * 3) % TAU })).sort((a, b) => a.a - b.a).map(e => e.p);
  return Array.from({ length: k }, (_, i) => sorted.slice(Math.round(i * sorted.length / k), Math.round((i + 1) * sorted.length / k))).filter(g => g.length);
}

// Broadleaf tree: leaf-clump targets are laid out first, then trunk, limbs, boughs and twigs grow to reach them.
function broadleaf(seed, o) {
  const random = rng(seed), b = new Builder(), targets = [], H = o.height, R = o.radius, floor = o.floor;
  for (let i = 0; i < o.clumps; i++) {
    const a = i * 2.39996 + random() * .5, t = (i + .5) / o.clumps;
    if (o.umbrella) { // wide shallow dome with a ragged edge
      const r = R * Math.sqrt(t) * (.9 + random() * .2); targets.push(v3(Math.cos(a) * r, mix(H, floor + 1.2, Math.pow(r / R, 2.4)) - random() * 1.5, Math.sin(a) * r));
    } else { // shell of an egg shape, denser at the top and sides
      const y = mix(1, -.72, t), r = Math.sqrt(1 - y * y) * R * (.76 + random() * .26), mid = (H + floor) / 2, half = (H - floor) / 2; targets.push(v3(Math.cos(a) * r, mid + y * half * (.86 + random() * .16), Math.sin(a) * r));
    }
  }
  const centre = v3(0, o.umbrella ? floor - 1 : mix(floor, H, .4), 0), squash = o.umbrella ? 1.5 : R / ((H - floor) / 2);
  const outward = p => v3(p.x - centre.x, (p.y - centre.y) * squash, p.z - centre.z).normalize();
  const depthOf = p => { const d = Math.hypot((p.x - centre.x) / R, (p.y - centre.y) / (H - centre.y), (p.z - centre.z) / R); return clamp(d); };
  const barkShade = p => mix(1.1, .78, clamp((p.y - floor * .6) / (H * .5)));

  const lean = v3((random() - .5) * .9, 0, (random() - .5) * .9), fork = v3(lean.x, o.fork, lean.z), r0 = o.trunk;
  b.tube([v3(0, -.3, 0), v3(lean.x * .05, .5, lean.z * .05), v3(lean.x * .2, o.fork * .45, lean.z * .3), v3(lean.x * .7, o.fork * .8, lean.z * .8), fork], [r0 * 1.25, r0 * 1.06, r0 * .92, r0 * .9, r0 * .95], o.sides || 8, o.bark, barkShade, o.flare ?? .22);
  for (const limb of sectors(targets, v3(), o.limbs, random() * TAU)) {
    const goal = meanOf(limb), end = v3(goal.x * .62, mix(o.fork, goal.y, .66), goal.z * .62), share = Math.sqrt(limb.length / targets.length), rl = r0 * share * 1.15;
    const elbow = v3(fork.x + (end.x - fork.x) * (.3 + random() * .25), mix(o.fork, end.y, .62 + random() * .2), fork.z + (end.z - fork.z) * (.3 + random() * .25));
    const path = curve(fork.clone().setY(o.fork - r0 * .5), elbow, end, 4); for (const i of [1, 2, 3]) path[i].add(v3((random() - .5) * .5, (random() - .5) * .3, (random() - .5) * .5));
    b.tube(path, taper(rl, rl * .55, 4), o.light ? 3 : 6, o.bark, barkShade);
    for (const bough of sectors(limb, end, Math.max(1, Math.round(limb.length / 3.6)), random() * TAU)) {
      const aim = meanOf(bough), tip = end.clone().lerp(aim, .72); tip.y = Math.min(tip.y, aim.y - .5); const rb = rl * .55 * Math.sqrt(bough.length / limb.length) * 1.2;
      const middle = end.clone().lerp(tip, .5).add(v3((random() - .5) * .7, .35 + random() * .3, (random() - .5) * .7));
      b.tube(curve(end, middle, tip, 2), taper(rb, rb * .6, 2), o.light ? 3 : 4, o.bark, barkShade);
      if (!o.light) for (const t of bough) b.tube([tip, t.clone().addScaledVector(outward(t), .3)], [rb * .5, .02], 3, o.bark, barkShade);
    }
  }
  // Foliage: each clump is a few big creased cards. Some lie flat (seen from the street below), some stand up.
  for (const t of targets) {
    const out = outward(t), tone = .82 + random() * .36, warm = .94 + random() * .14, size = o.leaf * (.85 + random() * .35), n = o.cards;
    const normalAt = p => outward(p).lerp(p.clone().sub(t).normalize(), .32).add(v3(0, .12, 0)).normalize();
    const shadeAt = p => { const s = tone * mix(.56, 1.1, Math.pow(depthOf(p), 1.4)) * mix(.8, 1.08, clamp((p.y - t.y) / size + .5)); return [s * warm, s, s * .95]; };
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + random(), flat = i < n * (o.umbrella ? .45 : .3);
      const facing = (flat ? v3(Math.cos(a) * .5, 1, Math.sin(a) * .5) : v3(Math.cos(a), .25 - random() * .35, Math.sin(a))).normalize().lerp(out, .25).normalize();
      const up = flat ? v3(Math.cos(a + 1.7), 0, Math.sin(a + 1.7)) : v3((random() - .5) * .5, 1, (random() - .5) * .5);
      const c = t.clone().add(v3((random() - .5) * size * .55, (random() - .5) * size * .3, (random() - .5) * size * .55));
      b.card(c, facing, up, size, size * (flat ? 1 : o.umbrella ? .72 : .92), o.cells[Math.floor(random() * o.cells.length)], normalAt, shadeAt, { flip: random() < .5 });
    }
  }
  // Creeper on the trunk of some old trees.
  if (o.creeper) for (let i = 0; i < 9; i++) { const a = random() * TAU, y = .5 + random() * (o.fork + .6), n = v3(Math.cos(a), .1, Math.sin(a)), s = .6 + random() * .3; b.card(v3(n.x * r0 * .95 + lean.x * y / o.fork * .6, y, n.z * r0 * .95 + lean.z * y / o.fork * .6), n, v3(0, 1, 0), 1.2, 1.3, 'broadB', () => n, () => [s, s, s], { crease: -.12 }); }
  return b.done({ radius: R, height: H, trunk: r0 });
}

function palm(seed, fronds = 30) {
  const random = rng(seed), b = new Builder(), H = 9.5 + random() * 4, bend = 1 + random() * 1.8, top = v3(bend, H, (random() - .5) * .8);
  const trunk = curve(v3(0, -.2, 0), v3(-.15 * bend, H * .5, 0), top, 8);
  b.tube(trunk, trunk.map((_, i) => i ? mix(.17, .11, i / 8) : .29), fronds < 30 ? 4 : 7, 'barkPalm', p => mix(1, .75, clamp(p.y / H)));
  for (let i = 0; i < fronds; i++) {
    const t = i / fronds, a = i * 2.39996 + random() * .3, rise = mix(1.25, -.75, Math.pow(t, .85)) + (random() - .5) * .2, len = 4 + random() * 1.1, dry = t > .9;
    let dir = rise, p = top.clone().add(v3(0, .1, 0)); const points = [p.clone()], seg = 5, dropPer = mix(.27, .4, random()) * (dry ? .5 : 1);
    for (let k = 0; k < seg; k++) { p.add(v3(Math.cos(a) * Math.cos(dir), Math.sin(dir), Math.sin(a) * Math.cos(dir)).multiplyScalar(len / seg)); points.push(p.clone()); dir = Math.max(-1.5, dir - dropPer); }
    const s = mix(1.1, .72, t) * (.88 + random() * .24), tint = dry ? [1.35 * s, .98 * s, .8 * s] : [s * (1 + random() * .12), s, s * .9], wide = dry ? .3 : .68;
    b.blade(points, [.45, .85, .95, .85, .6, .15].map(w => w * wide), 'palm', .45, tint, .4, fronds < 30 ? 0 : .45);
  }
  if (fronds === 30) for (let i = 0; i < 7; i++) { // coconuts
    const a = i * 2.4, g = new THREE.IcosahedronGeometry(.14, 0), c = v3(top.x + Math.cos(a) * .27, H - .28 - (i % 3) * .14, top.z + Math.sin(a) * .27), P = g.attributes.position, [u, v] = b.cellUv('barkGrey', .5, .5);
    for (let k = 0; k < P.count; k++) { const n = v3(P.getX(k), P.getY(k), P.getZ(k)); b.vertex(n.clone().multiply(v3(1, 1.25, 1)).add(c), n.clone().normalize(), u, v, i % 3 ? [.62, .85, .4] : [.95, .8, .45]); }
  }
  return b.done({ radius: 3, height: H, trunk: .2 });
}

// Narrow columns: ashoka (mast tree) and casuarina.
function column(seed, o) {
  const random = rng(seed), b = new Builder(), H = o.height, shade = () => .75;
  b.tube([v3(0, -.2, 0), v3(.05, H * .4, 0), v3(0, H * .93, .05)], [o.trunk, o.trunk * .7, .02], 5, 'barkGrey', shade);
  for (let i = 0; i < o.cards; i++) {
    const t = i / (o.cards - 1), y = mix(o.floor, H, t), r = o.radius * Math.pow(1 - t, o.point) * (o.ragged ? .35 + random() * .95 : .75 + random() * .4) + .06, a = i * 2.39996, d = v3(Math.cos(a), 0, Math.sin(a)), tone = .75 + random() * .4;
    const size = mix(o.leaf, o.leaf * .5, t), facing = v3(d.x, .3, d.z).normalize().applyAxisAngle(v3(0, 1, 0), (random() - .5) * 1.2);
    b.card(v3(d.x * r * .55, y, d.z * r * .55), facing, v3(d.x * o.tilt, 1, d.z * o.tilt), size * o.wide, size, o.cell, p => v3(p.x, .25, p.z).normalize(), p => { const s = tone * mix(.5, 1.1, clamp(Math.hypot(p.x, p.z) / (o.radius * .9))); return [s, s, s]; }, { flip: random() < .5 });
  }
  return b.done({ radius: o.radius, height: H, trunk: o.trunk });
}

// Low mound of cards: shrubs, bougainvillea, hedge pieces, weeds.
function mound(seed, { cell, n, w, h, leaf: size, base = false }) {
  const random = rng(seed), b = new Builder();
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996, r = Math.sqrt((i + .3) / n) * w * .5, y = base ? 0 : mix(h * .72, h * .3, r / (w * .5)) + (random() - .5) * h * .2, tone = .8 + random() * .35, s = size * (.8 + random() * .4);
    const facing = v3(Math.cos(a), base ? .05 : .55, Math.sin(a)).normalize();
    b.card(v3(Math.cos(a) * r, y, Math.sin(a) * r), facing, v3(0, 1, 0), s, s * (base ? .8 : .95), cell, p => v3(p.x, h * .6 + p.y * .4, p.z).normalize(), p => { const k = tone * mix(.45, 1.1, clamp(p.y / h)); return [k, k, k]; }, { base, flip: random() < .5 });
  }
  return b.done({ radius: w / 2, height: h, trunk: 0 });
}
function banana(seed) {
  const random = rng(seed), b = new Builder();
  for (let k = 0; k < 4; k++) {
    const ox = (random() - .5) * 1.8, oz = (random() - .5) * 1.8, h = 1.7 + random() * 1.4;
    b.tube([v3(ox, -.1, oz), v3(ox, h, oz)], [.13, .08], 5, 'barkGrey', p => p.y > .5 ? 1.15 : .8);
    for (let i = 0; i < 6; i++) {
      const a = i * 2.39996 + k, len = 1.7 + random() * .7, points = [v3(ox, h - .1, oz)]; let dir = mix(1.35, .5, i / 6); const p = points[0].clone(), s = .85 + random() * .4;
      for (let j = 0; j < 4; j++) { p.add(v3(Math.cos(a) * Math.cos(dir), Math.sin(dir), Math.sin(a) * Math.cos(dir)).multiplyScalar(len / 4)); points.push(p.clone()); dir -= .42; }
      b.blade(points, [.1, .3, .36, .32, .08], 'banana', .3, [s, s, s * .9], .2);
    }
  }
  return b.done({ radius: 1.6, height: 3.5, trunk: .3 });
}

function createSpecies() {
  const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));
  return {
    rain: many(4, i => broadleaf(201 + i, { umbrella: true, height: 11.5 + i * .7, radius: 8 + i * .9, floor: 7, fork: 2.6 + (i % 3) * .5, trunk: .5 + i * .05, limbs: 4 + i % 2, clumps: 48 + i * 6, cards: 5, leaf: 3, cells: ['rainA', 'rainB'], bark: 'barkRain', flare: .2, creeper: i % 2 === 0 })),
    peepal: many(3, i => broadleaf(221 + i, { height: 11 + i, radius: 4.9 + i * .5, floor: 3.6 + i * .3, fork: 2.7, trunk: .38 + i * .05, limbs: 4, clumps: 36 + i * 4, cards: 5, leaf: 2.9, cells: ['broadA', 'broadB'], bark: 'barkGrey' })),
    mango: many(3, i => broadleaf(241 + i, { height: 9 + i * 1.3, radius: 4.6 + i * .5, floor: 2.8 + i * .3, fork: 2.1, trunk: .34 + i * .04, limbs: 4, clumps: 36 + i * 3, cards: 5, leaf: 2.9, cells: ['mango', 'mango', 'broadA'], bark: 'barkRain' })),
    slim: many(3, i => broadleaf(261 + i, { height: 6.6 + i * .8, radius: 2.3 + i * .3, floor: 3 + i * .2, fork: 2.5, trunk: .11 + i * .02, sides: 5, flare: .1, limbs: 3, clumps: 15, cards: 4, leaf: 1.9, cells: ['rainB', 'broadB'], bark: 'barkGrey' })),
    palm: many(4, i => palm(281 + i)),
    ashoka: many(3, i => column(301 + i, { height: 8 + i * 1.4, radius: .95, floor: 1.2, trunk: .13, cards: 58, leaf: 1.9, wide: .8, point: .55, tilt: -.25, cell: 'ashoka' })),
    casuarina: many(3, i => column(321 + i, { height: 12 + i * 1.8, radius: 2.7, floor: 3, trunk: .22, cards: 74, leaf: 2.6, wide: .9, point: .6, tilt: .5, ragged: true, cell: 'needle' })),
    shrub: many(4, i => mound(341 + i, { cell: i === 3 ? 'broadB' : 'shrub', n: 9, w: 1.6 + i * .2, h: 1.3 + i * .15, leaf: 1.3 })),
    hedge: many(2, i => mound(351 + i, { cell: 'shrub', n: 8, w: 1.7, h: 1.1, leaf: 1.15 })),
    bougain: many(3, i => mound(361 + i, { cell: 'bougain', n: 14, w: 2.6 + i * .3, h: 2.3 + i * .2, leaf: 1.7 })),
    // Lighter shapes for the instanced trees behind the houses.
    grove: many(3, i => broadleaf(401 + i, { height: 9 + i * 1.6, radius: 4.4 + i * .6, floor: 2.3 + i * .4, fork: 1.9, trunk: .3, sides: 5, limbs: 3, clumps: 15 + i * 2, cards: 4, leaf: 3.9, light: true, cells: [['broadA', 'broadB'], ['mango', 'broadA'], ['rainA', 'broadB']][i], bark: 'barkRain' })), farPalm: many(1, () => palm(411, 17)),
    banana: many(3, i => banana(371 + i)),
    weed: many(3, i => mound(381 + i, { cell: 'weed', n: 4, w: .7, h: .6, leaf: .75, base: true })),
  };
}

// ---------------------------------------------------------------- placement

const inside = (pts, x, z) => { let hit = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [ax, az] = pts[i], [bx, bz] = pts[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) hit = !hit; } return hit; };
function edgeDistance(pts, x, z, closed) {
  let best = Infinity;
  for (let i = closed ? 0 : 1; i < pts.length; i++) { const [ax, az] = pts[(i || pts.length) - 1], [bx, bz] = pts[i], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)); best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t)); }
  return best;
}

export function build(ctx) {
  const { spine, data } = ctx, { material, depth } = createMaterials(createAtlas()), species = createSpecies(), random = rng(4711), placed = [];
  const landmarkIds = new Set(Object.values(LANDMARKS).flatMap(l => l.ids));
  const landmarks = ctx.buildings.filter(b => landmarkIds.has(b.id)), sideWidth = w => /primary/.test(w.kind) ? 9.5 : /secondary|tertiary/.test(w.kind) ? 7 : 4.8;
  const inArea = (x, z) => data.areas.some(a => inside(a.pts, x, z));
  const court = (s, u) => ctx.buildings.find(b => b.side === Math.sign(u) && b.uMin > 19 && s > b.s0 - 3 && s < b.s1 + 3 && Math.abs(u) < b.uMin - 1.5);

  // True when a trunk of radius r may stand at (s, u): off roads, out of buildings, out of the infill strip.
  // grove skips the frontage rules, for the wooded corner at PVS Circle. Solids that other modules built are always avoided.
  const solids = ctx.colliders.slice().map(c => ({ ...c, s: spine.locate(...(c.pts ? c.pts[0] : [c.x, c.z])).s }));
  function free(s, u, r, gap, grove, crown = 0) {
    const p = spine.at(s, u), au = Math.abs(u), wall = Math.max(r + .5, au > 11.5 ? crown * .6 : 0); // set-back crowns must not poke through walls
    if (au < 9.1 + r * .6 || !grove && au < 30 && ctx.isOpen(s, u, 2.5 + r)) return null;
    if (!grove && au > 11.5 && au < 30 && !inArea(p.x, p.z) && !court(s, u)) return null;
    if (ctx.reserved.some(e => e.side === Math.sign(u) && au < 32 && s > e.s0 - 1.5 && s < e.s1 + 1.5)) return null;
    if (data.buildings.some(b => inside(b.pts, p.x, p.z) || edgeDistance(b.pts, p.x, p.z, true) < wall + .3)) return null;
    if (solids.some(c => Math.abs(c.s - s) < 130 && (c.pts ? inside(c.pts, p.x, p.z) || edgeDistance(c.pts, p.x, p.z, true) < wall : Math.hypot(c.x - p.x, c.z - p.z) < r + c.r + .3))) return null;
    if (data.side.some(w => edgeDistance(w.pts, p.x, p.z, false) < sideWidth(w) + r)) return null;
    if (placed.some(q => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < Math.max(gap, .1) ** 2 && q.gap > 0)) return null;
    return p;
  }
  function spotOn(road, d, u, r, gap, crown, open) { const [x, z] = road.at(d, u); return open(x, z, r, crown) && !placed.some(q => (q.x - x) ** 2 + (q.z - z) ** 2 < gap * gap) ? { x, z } : null; }
  // Copies a variant into world space. lean pushes the crown over the road, squeeze flattens its building side.
  function plant(kind, s, u, { gap = 5, scale = 1, lean = 0, squeeze = 1, tint = 1, y = .1, solid = true, grove = false, tight = false, road = null, open = null } = {}) {
    const list = species[kind], variant = list[Math.floor(random() * list.length)], k = scale * (.9 + random() * .22), p = road ? spotOn(road, s, u, variant.trunk * k, gap, tight ? 0 : variant.radius * k * .6, open) : free(s, u, variant.trunk * k, gap, grove, solid && !tight ? variant.radius * k : 0); if (!p || ctx.land?.covered(p.x, p.z)) return false;
    placed.push({ x: p.x, z: p.z, gap, kind });
    const f = (road || spine).frame(s), side = Math.sign(u), ox = f.nx * side, oz = f.nz * side, yaw = random() * TAU, cos = Math.cos(yaw), sin = Math.sin(yaw), ky = k * (.93 + random() * .15);
    const bright = tint * (.86 + random() * .26), hue = (random() - .5) * .16, n = variant.pos.length / 3, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const j = i * 3, px = variant.pos[j] * k, py = variant.pos[j + 1] * ky, pz = variant.pos[j + 2] * k; let x = px * cos + pz * sin, z = pz * cos - px * sin;
      if (lean || squeeze !== 1) { const h = clamp(py / (variant.height * ky)), out = x * ox + z * oz, shift = (out > 0 ? out * (squeeze - 1) * Math.min(1, h * 2) : 0) - lean * h * h; x += ox * shift; z += oz * shift; }
      pos[j] = p.x + x; pos[j + 1] = y + py; pos[j + 2] = p.z + z;
      const nx = variant.nor[j], nz = variant.nor[j + 2]; nor[j] = nx * cos + nz * sin; nor[j + 1] = variant.nor[j + 1]; nor[j + 2] = nz * cos - nx * sin;
      col[j] = variant.col[j] * bright * (1 + hue); col[j + 1] = variant.col[j + 1] * bright; col[j + 2] = variant.col[j + 2] * bright * (1 - hue * .5);
    }
    const g = new THREE.BufferGeometry(); for (const [name, array, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', variant.uv, 2], ['color', col, 3]]) g.setAttribute(name, new THREE.BufferAttribute(array, size));
    ctx.add(g, material, road ? road.base + Math.min(s, road.length + 100) : s, {}); if (solid && variant.trunk) ctx.colliders.push({ x: p.x, z: p.z, r: Math.max(.22, variant.trunk * k * 1.1) });
    return true;
  }
  const pick = weights => { let r = random() * weights.reduce((a, w) => a + w[1], 0); for (const [name, w] of weights) if ((r -= w) <= 0) return name; return weights[0][0]; };
  const street = (kind, s, u, extra) => plant(kind, s, u, { y: .14, gap: kind === 'rain' ? 11 : 7, lean: kind === 'rain' ? 3 : kind === 'palm' ? .5 : 1.2, squeeze: kind === 'rain' ? .6 : .7, ...extra });

  // Fixed trees taken from the photos.
  for (const s of [1309, 1297]) street('rain', s, -10.1, { scale: s === 1309 ? 1.12 : .95, gap: 6 });            // beside the Food Lands hotel (q3)
  // Old rain trees that arch over the carriageway.
  for (const [s, side] of [[411, 1], [456, 1], [656, -1], [724, 1], [762, -1], [914, -1], [1136, 1], [1258, -1], [1370, 1], [1422, -1], [1508, 1], [1537, -1], [1606, 1], [1640, -1]]) street('rain', s, side * 9.9, { scale: 1.22, lean: 4.8, squeeze: .55, gap: 8 });
  for (const s of [111, 117, 122.5]) street('palm', s, 10.4, { gap: 3 });                                        // palms before Deepa Comforts (q4)
  // The tall green mass on the east side of PVS Circle, thickest next to the junction and behind the low shops.
  for (const [kind, s, u, scale] of [['peepal', 7.5, 18, 1.4], ['mango', 1.5, 20.5, 1.55], ['peepal', 9, 22.5, 1.55], ['mango', -5.5, 23, 1.5], ['mango', 4, 25.5, 1.6], ['palm', 12.5, 16.2, 1.1], ['palm', 3.5, 15.6, 1]]) plant(kind, s, u, { grove: true, tight: true, gap: 3, scale, tint: .92 });
  for (let i = 0; i < 16; i++) plant(random() < .75 ? 'shrub' : 'weed', -8 + random() * 21, 14.5 + random() * 8, { grove: true, gap: 1.6, scale: 1.3, solid: false });
  for (let s = -24; s < 96; s += 5.5) for (let u = 19; u < 50; u += 6) {
    if (s > 24 && random() < .35) continue; const kind = pick([['rain', 4], ['mango', 3], ['peepal', 3], ['palm', 2.2]]), at = s + random() * 3.5, off = u + random() * 4;
    plant(kind, at, off, { grove: true, gap: kind === 'palm' ? 3 : 6, scale: kind === 'rain' ? 1.2 : kind === 'palm' ? 1.15 : 1.4 });
    if (s < 24) plant(random() < .7 ? 'shrub' : 'weed', at + 2, off - 2, { grove: true, gap: 1.5, scale: 1.3, solid: false });
  }
  street('peepal', 716, -10.2); street('peepal', 865, 10.3);
  for (const s of [986, 991, 1088]) plant('ashoka', s, -15.5, { gap: 3 });                                       // columns at the City Corporation (q1)

  // Roadside trees. density is the chance per 13 m step; low at PVS Circle, high at the grounds and colleges.
  const zones = [ // s0, s1, side (0 both), density, species weights
    [14, 330, 0, .13, [['slim', 4], ['peepal', 1], ['palm', 1]]],
    [330, 480, 1, .75, [['rain', 4], ['peepal', 2], ['mango', 1]]], [330, 480, -1, .25, [['slim', 2], ['peepal', 1]]],
    [480, 640, -1, .3, [['palm', 3], ['slim', 2]]], [480, 640, 1, .55, [['rain', 3], ['peepal', 2], ['mango', 1]]],
    [640, 950, 0, .42, [['rain', 3], ['peepal', 2], ['mango', 1], ['slim', 1]]],
    [950, 1115, -1, .75, [['slim', 1]]], [950, 1115, 1, .3, [['peepal', 1], ['slim', 2]]],
    [1115, 1280, 0, .45, [['rain', 3], ['peepal', 2], ['slim', 1]]],
    [1280, 1590, -1, .92, [['rain', 6], ['peepal', 2], ['mango', 1]]], [1280, 1590, 1, .55, [['rain', 3], ['peepal', 2], ['mango', 1]]],
    [1590, 1708, 0, .45, [['rain', 2], ['peepal', 2], ['slim', 1], ['palm', 1]]],
  ];
  for (const [a, z, only, density, weights] of zones) for (const side of [-1, 1]) {
    if (only && only !== side) continue;
    for (let s = a + 5; s < z; s += 13) {
      if (random() > density) continue; const at = s + (random() - .5) * 8, kind = pick(weights);
      const front = landmarks.find(b => b.side === side && at > b.s0 - 3 && at < b.s1 + 3 && b.uMin < 45);
      // In front of a landmark only thin trees, and none before its middle.
      if (front && (front.uMin < 19 || !['slim', 'palm'].includes(kind) || Math.abs(at - (front.s0 + front.s1) / 2) < (front.s1 - front.s0) * .16)) continue;
      street(kind, at, side * (9.9 + random() * .5));
    }
  }

  // Trees behind the frontage: canopy that shows over walls, roofs and gaps.
  for (let s = -55; s < 1780; s += 8.5) for (const side of [-1, 1]) for (const [near, far, chance] of [[12.5, 22, .85], [30.5, 40, .5], [40, 54, .34]]) {
    const at = s + (random() - .5) * 7, u = side * mix(near, far, random()), p = spine.at(at, u), area = inArea(p.x, p.z), green = area || side < 0 && at > 1270 && at < 1600 || side > 0 && at > 330 && at < 640;
    if (random() > chance * (green ? 1.25 : at < 330 ? .55 : .8)) continue;
    const yard = near < 20 && court(at, u); if (yard && landmarkIds.has(yard.id)) { if (random() < .35) plant(random() < .5 ? 'palm' : 'slim', at, u, { gap: 7, scale: .8 }); continue; }
    const kind = pick(area ? [['rain', 5], ['mango', 3], ['peepal', 3], ['casuarina', 3], ['palm', 1]] : [['mango', 4], ['palm', 5], ['peepal', 3], ['rain', 1.5], ['casuarina', .7], ['ashoka', .5]]);
    plant(kind, at, u, { gap: kind === 'rain' ? 10 : kind === 'palm' ? 4 : 7, scale: near > 20 ? 1.08 : 1, tint: near > 20 ? .92 : 1 });
  }

  // Bejai Main Road: street trees at the back of the footpaths and around the bus stand yard.
  if (ctx.bejai) {
    const road = ctx.bejai, near = [...solids.filter(c => road.near(...(c.pts ? c.pts[0] : [c.x, c.z]))), ...[road.stand, road.mall].map(pts => ({ pts }))];
    const open = (x, z, r, crown) => !near.some(c => c.pts ? inside(c.pts, x, z) || edgeDistance(c.pts, x, z, true) < Math.max(r + .5, crown) : Math.hypot(c.x - x, c.z - z) < r + c.r + .4) && !road.arms.some(a => edgeDistance(a.pts, x, z, false) < a.half + 1.5) && Math.abs(spine.locate(x, z).u) > 22;
    const grow = (kind, d, u, options) => plant(kind, d, u, { ...options, road, open });
    for (let d = 34; d < road.length; d += 13) for (const side of [-1, 1]) {
      const at = d + random() * 3, front = side < 0 ? at > 186 && at < 240 : at > 276 && at < 345; if (!road.paths(at, side) || random() > .62 || side < 0 && front) continue; // the mall front stays open, and only palms stand before the bus stand
      const kind = front ? 'palm' : pick([['palm', 3], ['ashoka', 2], ['rain', 1.4], ['mango', 1.2]]), upright = kind === 'ashoka' || kind === 'palm'; grow(kind, at, side * 10.1, { y: .14, gap: 8, lean: upright ? .2 : 1.6, squeeze: upright ? 1 : .5, tight: true });
    }
    for (const [d, u] of [[262, 150], [276, 165], [292, 172], [312, 182], [330, 168], [352, 140], [366, 96], [366, 74]]) grow(pick([['rain', 4], ['mango', 2], ['palm', 1]]), d, u, { gap: 7, scale: 1.1 });
    for (let k = 0; k < 90; k++) { const d = 30 + random() * (road.length + (ctx.yey ? -30 : 40)), side = random() < .5 ? -1 : 1, u = side * (29 + random() * 62), [x, z] = road.at(d, u); if (!road.inYard(x, z)) grow(pick([['palm', 5], ['mango', 4], ['peepal', 2], ['rain', 1]]), d, u, { gap: 7 }); }
  }

  const ponds = data.more?.ponds || [], stands = new Map(), sites = [];
  // Queues one instanced tree at a world position. Pieces are grouped by 240 m of their road.
  function stand(kind, x, z, scale, road, d, y = 0, solid = false) {
    if (ctx.land?.covered(x, z)) return; const list = species[kind], i = Math.floor(random() * list.length), at = road.base + Math.floor(clamp(d, 0, road.length + 200) / 240) * 240 + 119, key = kind + i + '|' + at, k = scale * (.85 + random() * .3), t = .82 + random() * .34, m = new THREE.Matrix4().makeRotationY(random() * TAU).scale(v3(k, k * (.9 + random() * .22), k)).setPosition(x, plateAt(x, z, ctx.more.length > 0) - (road.level || 0) - .06 + y, z);
    if (!stands.has(key)) stands.set(key, { shape: list[i], at, items: [] }); stands.get(key).items.push({ m, c: new THREE.Color(t * (.94 + random() * .16), t, t * .95) }); if (solid && list[i].trunk) ctx.colliders.push({ x, z, r: Math.max(.22, list[i].trunk * k * 1.1) });
  }

  // The road to Yeyyadi: footpath trees, the wooded grounds of the polytechnic and the parks, and canopy behind the houses.
  for (const road of [ctx.yey, ...ctx.more, ...ctx.town].filter(Boolean)) {
    const cells = new Map(), key = (x, z) => Math.floor(x / 30) + ',' + Math.floor(z / 30), blocks = [...solids.filter(c => road.near(...(c.pts ? c.pts[0] : [c.x, c.z]))), ...[...(road.lots || [road.anmol, road.yard, road.entry]), ...road.shelters.map(q => q.pts)].map(pts => ({ pts }))];
    for (const c of blocks) { const q = c.pts || [[c.x - c.r, c.z - c.r], [c.x + c.r, c.z + c.r]], xs = q.map(p => p[0]), zs = q.map(p => p[1]); for (let i = Math.floor((Math.min(...xs) - 8) / 30); i <= Math.floor((Math.max(...xs) + 8) / 30); i++) for (let j = Math.floor((Math.min(...zs) - 8) / 30); j <= Math.floor((Math.max(...zs) + 8) / 30); j++) { const k = i + ',' + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(c); } }
    const streets = road.lanes.filter(w => !/primary|trunk/.test(w.kind)), rivals = [ctx.bejai, ctx.yey, ctx.ksr?.tail, ...ctx.more, ...ctx.town].filter(o => o && o !== road && (!o.town || o.near(...road.at(0, 0), road.length))), open = (x, z, r, crown) => road.near(x, z) && !road.site?.open?.some(g => inside(g, x, z)) && !(road.site?.clear?.length && inside(road.site.clear, x, z)) && !ponds.some(p => inside(p, x, z) || edgeDistance(p, x, z, true) < 2.6 + r) && !(road.count && rivals.some(o => o.near && !o.near(x, z) ? false : o.locate(x, z).far < (o.town ? o.half(0) + 2.6 : 10.4))) && !(cells.get(key(x, z)) || []).some(c => c.pts ? inside(c.pts, x, z) || edgeDistance(c.pts, x, z, true) < Math.max(r + .5, crown) : Math.hypot(c.x - x, c.z - z) < r + c.r + .4) && road.locate(x, z).far > 9.6 && !road.circles.some(c => Math.hypot(x - c.x, z - c.z) < c.r + 1) && !road.arms.some(a => edgeDistance(a.pts, x, z, false) < a.half + 1.5) && !streets.some(w => edgeDistance(w.pts, x, z, false) < 4.2);
    const grow = (kind, d, u, options) => plant(kind, d, u, { ...options, road, open });
    if (road.town) { for (let d = road.front + 8; d < road.back; d += 17) for (const side of [-1, 1]) for (const u of [13, 21, 36, 54, 72]) sites.push([road, open, d + random() * 12, side * (u + (random() - .5) * 8)]); continue; }
    for (let d = 10; d < road.length; d += 14) for (const side of [-1, 1]) { const at = d + random() * 3; if (!road.paths(at, side) || random() > .55 || side < 0 && road.gate && Math.abs(at - road.gate) < 20) continue; const kind = pick([['ashoka', 1.6], ['rain', 2], ['mango', 1.6], ['palm', 1.4]]), upright = kind === 'ashoka' || kind === 'palm'; grow(kind, at, side * 10.1, { y: .14, gap: 8, lean: upright ? .2 : 1.6, squeeze: upright ? 1 : .5, tight: true }); }
    for (let k = 0; k < (road.count ? road.length * .15 : 420); k++) { const d = random() * road.length, side = random() < .5 ? -1 : 1; grow(pick([['palm', 5], ['mango', 4], ['peepal', 2], ['rain', 1.6]]), d, side * (29 + random() * 70), { gap: 7 }); }
    // Planting the road itself asks for, bushes on the islands, and instanced groves that close the view between and behind the houses.
    for (const [kind, x, z, scale] of road.plants || []) stand(kind, x, z, scale, road, road.locate(x, z).d);
    for (const c of road.circles) if (c.island && c.name !== 'tower') for (let i = 0; i < 11; i++) { const a = i / 11 * TAU + random() * .2, R = i % 2 ? 3.4 : 2.3; stand(i % 4 === 1 ? 'bougain' : 'shrub', c.x + Math.cos(a) * R, c.z + Math.sin(a) * R, i % 4 === 1 ? .55 : .8, road, c.d, .28); }
    for (let d = 14; d < road.length; d += 15) for (const side of [-1, 1]) for (const u of [31, 50, 74, 102, 134]) sites.push([road, open, d + random() * 11, side * (u + (random() - .5) * 17)]);
    if (road.name === 'kadri') for (let i = 0; i < 26; i++) for (let j = 0; j < 24; j++) sites.push([road, open, 0, 0, 1540 + i * 11 + random() * 9, -768 + j * 11.5 + random() * 9]);
    if (road.campus) for (let k = 0; k < 150; k++) { const d = road.campus[0] + random() * (road.campus[1] - road.campus[0]); grow(pick([['rain', 3], ['mango', 3], ['peepal', 2], ['palm', 1.5]]), d, -(14.5 + random() * 110), { gap: 9, scale: 1.1 }); }
  }

  for (const [road, open, d, u, X, Z] of sites) {
    const [x, z] = X ? [X, Z] : road.at(d, u), far = X && Z < -604, kind = random() < .24 ? 'farPalm' : random() < (far ? .9 : .72) ? 'grove' : 'shrub', big = kind === 'grove' ? .85 + random() * .45 : kind === 'shrub' ? 1.3 + random() * 1.2 : .8 + random() * .3;
    if (!far && random() < .22 || placed.some(q => (q.x - x) ** 2 + (q.z - z) ** 2 < (kind === 'shrub' ? 4 : 30)) || !open(x, z, kind === 'shrub' ? 1.6 : .4, kind === 'grove' ? 4.4 * big : kind === 'shrub' ? 0 : 2)) continue;
    placed.push({ x, z, gap: 5, kind }); stand(kind, x, z, big, road, X ? road.length + Math.max(0, -480 - Z) : d, road.climbs?.length ? road.ground(x, z) - plateAt(x, z, true) : 0, !!X && Z > -620); if (kind === 'grove' && random() < .5) stand('shrub', x + 2.5 + random() * 2, z + random() * 3 - 1.5, 1.2 + random(), road, X ? road.length + Math.max(0, -480 - Z) : d);
  }
  // One instanced mesh for each shape and stretch.
  const shapes = new Map(), growAll = () => { for (const { shape, at, items } of stands.values()) { let g = shapes.get(shape); if (!g) { g = new THREE.BufferGeometry(); for (const [name, array, size] of [['position', shape.pos, 3], ['normal', shape.nor, 3], ['uv', shape.uv, 2], ['color', shape.col, 3]]) g.setAttribute(name, new THREE.BufferAttribute(array, size)); shapes.set(shape, g); } const m = new THREE.InstancedMesh(g, material, items.length); items.forEach((q, i) => { m.setMatrixAt(i, q.m); m.setColorAt(i, q.c); }); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); ctx.chunkGroup(at).add(m); } };
  growAll();

  // Hampankatta and Milagres Church: footpath trees, the church grounds, and canopy behind the houses.
  if (ctx.ksr) {
    const road = ctx.ksr.tail, { church, porch, hall, jos } = ctx.ksr, near = [...solids.filter(c => { const [x, z] = c.pts ? c.pts[0] : [c.x, c.z]; return z > 1290 && ctx.ksr.near(x, z); }), ...[church, porch, hall, jos].map(pts => ({ pts }))];
    const open = (x, z, r, crown) => z > 1346 && !(x > 352 && x < 424 && z > 1478 && z < 1534) && !near.some(c => c.pts ? inside(c.pts, x, z) || edgeDistance(c.pts, x, z, true) < Math.max(r + .5, crown) : Math.hypot(c.x - x, c.z - z) < r + c.r + .4) && !road.arms.some(a => edgeDistance(a.pts, x, z, false) < a.half + 1.5) && road.locate(x, z).far > 9.6, grow = (kind, d, u, options) => plant(kind, d, u, { ...options, road, open });
    for (let d = 14; d < road.length; d += 14) for (const side of [-1, 1]) { const at = d + random() * 3, [x] = road.at(at, 0); if (!road.paths(at, side) || random() > .5 || side > 0 && x > 352 && x < 430) continue; const kind = pick([['ashoka', 2], ['rain', 1.4], ['mango', 1.4], ['palm', 1]]), upright = kind === 'ashoka' || kind === 'palm'; grow(kind, at, side * 10.1, { y: .14, gap: 8, lean: upright ? .2 : 1.6, squeeze: upright ? 1 : .5, tight: true }); }
    for (const [x, z, kind] of [[437, 1486, 'palm'], [446, 1487, 'palm'], [478, 1492, 'rain'], [486, 1510, 'mango'], [480, 1530, 'rain'], [500, 1500, 'palm'], [402, 1536, 'mango'], [430, 1534, 'rain'], [520, 1494, 'mango']]) { const q = road.locate(x, z); grow(kind, q.d, q.u, { gap: 6, scale: 1.05 }); }
    for (let k = 0; k < 80; k++) { const d = random() * (road.length + 30), side = random() < .5 ? -1 : 1; grow(pick([['palm', 5], ['mango', 4], ['peepal', 2], ['rain', 1]]), d, side * (29 + random() * 62), { gap: 7 }); }
  }

  // Undergrowth: shrubs, hedges, bananas and bougainvillea behind compound walls, weeds along edges.
  for (let s = 16; s < 1706; s += 2.6) for (const side of [-1, 1]) {
    const at = s + random() * 1.6, u = side * (12.6 + random() * 2.4), p = spine.at(at, u), yard = court(at, u), area = inArea(p.x, p.z);
    if (yard && random() < .5) plant('hedge', at, side * 12.4, { gap: 1.2, solid: false });
    else if (area || yard) { const kind = pick([['shrub', 5], ['bougain', 1.3], ['banana', area ? .8 : .2], ['weed', 2]]); if (random() < .7) plant(kind, at, u, { gap: kind === 'weed' ? .5 : 1.8, solid: false }); }
    if (random() < .12) plant('weed', at, side * (9.95 + random() * .5), { gap: .4, scale: .5 + random() * .4, y: .12, solid: false });
    if (random() < .22) plant(pick([['shrub', 4], ['banana', 1.4], ['weed', 1], ['bougain', .5]]), at, side * (30.5 + random() * 7), { gap: 2, scale: 1.1, solid: false });
  }

  // ctx.add meshes exist only after flush, so give them the leafy depth material on the first frame.
  let dressed = false;
  ctx.updaters.push((dt, time) => {
    wind.value = time;
    if (!dressed) { dressed = true; for (const g of ctx.chunks.values()) g.traverse(m => { if (m.material === material) m.customDepthMaterial = depth; }); }
  });
  ctx.trees = placed;
}
