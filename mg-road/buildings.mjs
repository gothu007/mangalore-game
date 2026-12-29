// Ordinary buildings of MG Road: mapped footprints, frontage infill and the skyline behind.
// All geometry is written as quads into three shared materials (tiling surfaces, an atlas with
// windows, shops and signs, and transparent rain stains), so a whole chunk costs three draw calls.
import { THREE, CHUNK, LANDMARKS, canvasTexture, photo, rng } from './core.mjs';
import { roadLine } from './branch.mjs';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const GROUND = .1;
const SURFACE = { plaster: 0, laterite: 1, tiles: 2, concrete: 3, sheet: 4, panels: 5, ceramic: 6, metal: 7 };
const SURFACE_SCALE = [3, 2, 2, 3, 2, 2.4, 1.6, 2];
const SURFACE_ROUGH = [.92, .97, .85, .95, .55, .38, .45, .5];

const PAINTS = ['#e4d8b4', '#d6bd86', '#e6e4dc', '#bccab0', '#b4c5cf', '#d8b3a3', '#dfbf9b', '#ded0a0', '#c6c3ba', '#bb8d78', '#bdb5c4', '#a3bfb6', '#e8e0c6', '#c9a56c', '#d8d1be', '#cdd5d0'];
const HOMES = ['#ebe2c8', '#e9e6dc', '#e6d3b0', '#dfc9b8', '#cfd8c6', '#c8d5db', '#e7dcc0', '#dcd6c8', '#e2c9a4'];
const TRIMS = ['#f4f1e8', '#96472f', '#7d7b75', '#e6dcc2', '#85593c', '#4a7186', '#b3443a', '#ddd4bc'];
const CLADDING = ['#c9ccce', '#8f1f24', '#3a4148', '#e6e6e2', '#27486e', '#b98a4a', '#5b6166', '#d8d2c4'];

const pick = (r, list) => list[Math.floor(r() * list.length)];
const range = (r, a, b) => a + (b - a) * r();
const tint = (hex, k = 1) => { const c = new THREE.Color(hex).multiplyScalar(k); return [c.r, c.g, c.b]; };
const dim = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const WHITE = [1, 1, 1], GREY = tint('#a8a59c'), DARK = tint('#5a5751');

// ---------------------------------------------------------------- tiling surfaces (texture array)

import { image as fetchImage } from './fetch.mjs';
const loadImage = async tex => tex.image?.complete && tex.image.width ? tex.image : fetchImage(tex.name, { plain: /normal/.test(tex.name) ? 'relief' : 'stone' });

function speckle(c, w, h, r, count, colours, size = 2) {
  for (let i = 0; i < count; i++) { c.globalAlpha = .04 + r() * .16; c.fillStyle = pick(r, colours); c.fillRect(r() * w, r() * h, .5 + r() * size, .5 + r() * size); }
  c.globalAlpha = 1;
}

// Every painter draws colour on c and height (grey) on e.
const SURFACE_PAINTERS = {
  laterite(c, e, N, r) {
    c.fillStyle = '#9a7a62'; c.fillRect(0, 0, N, N); e.fillStyle = '#505050'; e.fillRect(0, 0, N, N);
    const rows = 10, bh = N / rows, bw = N / 5;
    for (let y = 0; y < rows; y++) for (let x = 0; x < 5; x++) {
      const px = x * bw + (y % 2 ? bw / 2 : 0), hue = 14 + r() * 12, light = 35 + r() * 12;
      for (const ox of [px, px - N]) {
        c.fillStyle = `hsl(${hue} ${32 + r() * 14}% ${light}%)`; c.fillRect(ox + 2.5, y * bh + 2.5, bw - 5, bh - 5);
        const g = 150 + r() * 60 | 0; e.fillStyle = `rgb(${g},${g},${g})`; e.fillRect(ox + 3, y * bh + 3, bw - 6, bh - 6);
      }
    }
    for (let i = 0; i < 2600; i++) { const x = r() * N, y = r() * N, s = 1 + r() * 2.5; c.fillStyle = r() < .6 ? 'rgba(50,20,12,.4)' : 'rgba(205,140,95,.35)'; c.fillRect(x, y, s, s * .7); e.fillStyle = 'rgba(50,50,50,.5)'; e.fillRect(x, y, s, s * .7); }
  },
  // Interlocking Mangalore tiles: 8 across and 6 courses in 2 m, two shallow channels per tile.
  tiles(c, e, N, r) {
    const nx = 8, ny = 6, tw = N / nx, th = N / ny;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const X = x * tw, Y = y * th, old = r();
      c.fillStyle = old < .25 ? `hsl(12 32% ${20 + r() * 8}%)` : `hsl(${11 + r() * 7} ${46 + r() * 14}% ${29 + r() * 11}%)`; c.fillRect(X, Y, tw, th);
      for (let i = 0; i < tw; i++) { const k = i / tw, v = .5 + .5 * Math.cos(k * Math.PI * 4); const g = 70 + v * 120 | 0; e.fillStyle = `rgb(${g},${g},${g})`; e.fillRect(X + i, Y, 1.5, th); c.fillStyle = `rgba(20,8,4,${.34 * (1 - v)})`; c.fillRect(X + i, Y, 1.2, th); }
      const s = c.createLinearGradient(0, Y, 0, Y + th); s.addColorStop(0, 'rgba(10,4,2,.75)'); s.addColorStop(.13, 'rgba(10,4,2,.1)'); s.addColorStop(.9, 'rgba(255,190,140,.08)'); s.addColorStop(1, 'rgba(255,200,150,.25)');
      c.fillStyle = s; c.fillRect(X, Y, tw, th);
      const d = e.createLinearGradient(0, Y, 0, Y + th); d.addColorStop(0, 'rgba(0,0,0,.75)'); d.addColorStop(1, 'rgba(255,255,255,.3)'); e.fillStyle = d; e.fillRect(X, Y, tw, th);
    }
    for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(28,26,20,${.08 + r() * .2})`; c.beginPath(); c.ellipse(r() * N, r() * N, 6 + r() * 34, 5 + r() * 20, 0, 0, 7); c.fill(); }
    speckle(c, N, N, r, 3000, ['#15120d', '#7a7560', '#c98660']);
  },
  concrete(c, e, N, r) {
    c.fillStyle = '#a09d95'; c.fillRect(0, 0, N, N); e.fillStyle = '#808080'; e.fillRect(0, 0, N, N);
    for (let i = 0; i < 90; i++) { c.fillStyle = `rgba(${r() < .5 ? '60,58,52' : '205,202,192'},${r() * .09})`; c.beginPath(); c.ellipse(r() * N, r() * N, 10 + r() * 70, 10 + r() * 50, r() * 3, 0, 7); c.fill(); }
    for (let y = 0; y < 5; y++) { c.fillStyle = 'rgba(50,48,42,.32)'; c.fillRect(0, y * N / 5, N, 1.5); e.fillStyle = '#4c4c4c'; e.fillRect(0, y * N / 5, N, 2); }
    speckle(c, N, N, r, 7000, ['#3e3c36', '#d6d3c8', '#6d6a62']);
  },
  sheet(c, e, N, r) {
    for (let x = 0; x < N; x++) { const v = .5 + .5 * Math.sin(x / N * Math.PI * 2 * 16), g = 150 + v * 70 | 0; c.fillStyle = `rgb(${g},${g},${g})`; c.fillRect(x, 0, 1, N); const h = v * 255 | 0; e.fillStyle = `rgb(${h},${h},${h})`; e.fillRect(x, 0, 1, N); }
    for (let i = 0; i < 70; i++) { c.fillStyle = `rgba(110,60,30,${r() * .22})`; c.fillRect(r() * N, r() * N, 3 + r() * 24, 20 + r() * 160); }
    speckle(c, N, N, r, 2500, ['#5c3a22', '#444']);
  },
  // Aluminium composite cladding, 1.2 x 0.6 m panels with dark open joints.
  panels(c, e, N, r) {
    c.fillStyle = '#43474a'; c.fillRect(0, 0, N, N); e.fillStyle = '#303030'; e.fillRect(0, 0, N, N);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) { const g = 222 + r() * 26 | 0; c.fillStyle = `rgb(${g},${g},${g})`; c.fillRect(x * N / 2 + 2, y * N / 4 + 2, N / 2 - 4, N / 4 - 4); e.fillStyle = '#c0c0c0'; e.fillRect(x * N / 2 + 2, y * N / 4 + 2, N / 2 - 4, N / 4 - 4); const s = c.createLinearGradient(0, y * N / 4, 0, (y + 1) * N / 4); s.addColorStop(0, 'rgba(60,55,45,.2)'); s.addColorStop(.4, 'rgba(60,55,45,0)'); c.fillStyle = s; c.fillRect(x * N / 2 + 2, y * N / 4 + 2, N / 2 - 4, N / 4 - 4); }
  },
  ceramic(c, e, N, r) {
    c.fillStyle = '#8c877c'; c.fillRect(0, 0, N, N); e.fillStyle = '#404040'; e.fillRect(0, 0, N, N);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) { const g = 205 + r() * 40 | 0; c.fillStyle = `rgb(${g},${g - 4},${g - 12})`; c.fillRect(x * N / 5 + 1, y * N / 5 + 1, N / 5 - 2, N / 5 - 2); e.fillStyle = '#b0b0b0'; e.fillRect(x * N / 5 + 1, y * N / 5 + 1, N / 5 - 2, N / 5 - 2); }
    speckle(c, N, N, r, 1800, ['#6b6558', '#fff']);
  },
  metal(c, e, N, r) {
    c.fillStyle = '#e4e4e4'; c.fillRect(0, 0, N, N); e.fillStyle = '#808080'; e.fillRect(0, 0, N, N);
    for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(90,60,38,${r() * .16})`; c.fillRect(r() * N, r() * N, 2 + r() * 12, 12 + r() * 90); }
    speckle(c, N, N, r, 2000, ['#5a4030', '#777']);
  },
};

async function surfaceMaterial() {
  const N = 512, layers = Object.keys(SURFACE), colour = new Uint8Array(N * N * 4 * layers.length), normal = new Uint8Array(N * N * 4 * layers.length), r = rng(404);
  const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c.getContext('2d', { willReadFrequently: true }); };
  const base = new URL('../textures/', import.meta.url).href;
  const [plaster, plasterNormal] = await Promise.all(['painted_plaster_wall_color.jpg', 'painted_plaster_wall_normal.jpg'].map(n => loadImage({ name: base + n })));
  layers.forEach((name, i) => {
    const c = canvas(), e = canvas(), size = N * N * 4;
    if (name === 'plaster') {
      // Lift the grey photo to a neutral near-white, so the vertex colour is the paint colour.
      c.drawImage(plaster, 0, 0, N, N); const d = c.getImageData(0, 0, N, N).data;
      let mean = [0, 0, 0]; for (let k = 0; k < size; k += 4) for (let q = 0; q < 3; q++) mean[q] += d[k + q] / (N * N);
      for (let k = 0; k < size; k += 4) for (let q = 0; q < 3; q++) d[k + q] = Math.max(0, Math.min(255, 238 * Math.pow(d[k + q] / mean[q], 1.05)));
      colour.set(d, i * size); e.drawImage(plasterNormal, 0, 0, N, N); normal.set(e.getImageData(0, 0, N, N).data, i * size); return;
    }
    SURFACE_PAINTERS[name](c, e, N, r);
    colour.set(c.getImageData(0, 0, N, N).data, i * size);
    const h = e.getImageData(0, 0, N, N).data, at = (x, y) => h[(((y + N) % N) * N + (x + N) % N) * 4], k = name === 'tiles' ? 2.4 : 1.4;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) / 255 * k, dy = (at(x, y + 1) - at(x, y - 1)) / 255 * k, l = Math.hypot(dx, dy, 1), o = i * size + (y * N + x) * 4;
      normal[o] = 127.5 + dx / l * 127.5; normal[o + 1] = 127.5 + dy / l * 127.5; normal[o + 2] = 127.5 + 127.5 / l; normal[o + 3] = 255;
    }
  });
  const array = (data, srgb) => { const t = new THREE.DataArrayTexture(data, N, N, layers.length); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  const stub = canvasTexture(4, 4, c => { c.fillStyle = '#fff'; c.fillRect(0, 0, 4, 4); });
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, map: stub, normalMap: stub, roughness: .9, normalScale: new THREE.Vector2(.9, .9) });
  const uniforms = { surfColour: { value: array(colour, true) }, surfNormal: { value: array(normal, false) }, surfScale: { value: SURFACE_SCALE }, surfRough: { value: SURFACE_ROUGH } };
  // uv.x = layer * 1000 + 500 + metres, uv.y = metres. The offset keeps both sides of zero in the same layer.
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform mediump sampler2DArray surfColour; uniform mediump sampler2DArray surfNormal; uniform float surfScale[8]; uniform float surfRough[8];`)
      .replace('#include <map_fragment>', `float surfLayer = floor(vMapUv.x / 1000.); int surfI = int(surfLayer + .5);
        vec2 surfP = vec2(vMapUv.x - surfLayer * 1000. - 500., vMapUv.y), surfUv = vec2(surfP.x, -surfP.y) / surfScale[surfI];
        diffuseColor *= texture(surfColour, vec3(surfUv, surfLayer));
        float wear = texture(surfColour, vec3(surfP * vec2(.071, .047) + .37, 0.)).g * 1.12;
        diffuseColor.rgb *= mix(1., clamp(wear * wear, .6, 1.1), .5);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(surfRough[surfI] + (.72 - wear) * .3 + (.7 - texture(surfColour, vec3(surfUv, surfLayer)).g) * .22, .2, 1.);')
      .replace('#include <normal_fragment_maps>', `vec3 mapN = texture(surfNormal, vec3(surfUv, surfLayer)).xyz * 2. - 1.; mapN.xy *= normalScale; normal = normalize(tbn * mapN);`);
  };
  return material;
}

// ---------------------------------------------------------------- shop signs

// English, Kannada, background, text, accent, font, layout, what the shop sells.
const SIGNS = [
  ['Sri Durga Medicals', 'ಶ್ರೀ ದುರ್ಗಾ ಮೆಡಿಕಲ್ಸ್', '#f4f6f4', '#0c7a3d', '#c21f26', 'Arial', 1, 'medical'],
  ['New Kadri Bakery', 'ನ್ಯೂ ಕದ್ರಿ ಬೇಕರಿ', '#b3201f', '#fff3c9', '#ffd34d', 'Georgia', 0, 'bakery'],
  ['Matsya Fish Meals', 'ಮತ್ಸ್ಯ ಫಿಶ್ ಮೀಲ್ಸ್', '#0d5a86', '#ffffff', '#ffe169', 'Trebuchet MS', 2, 'food'],
  ['Netravathi Textiles', 'ನೇತ್ರಾವತಿ ಟೆಕ್ಸ್‌ಟೈಲ್ಸ್', '#6d1640', '#f9e6b0', '#f2c14e', 'Georgia', 1, 'textile'],
  ['Coastal Mobile World', 'ಕೋಸ್ಟಲ್ ಮೊಬೈಲ್ ವರ್ಲ್ಡ್', '#17191d', '#ffffff', '#f27a1a', 'Arial', 3, 'mobile'],
  ['Tulunadu Juice Centre', 'ತುಳುನಾಡು ಜ್ಯೂಸ್ ಸೆಂಟರ್', '#e9a81c', '#5e1a10', '#0d6b34', 'Trebuchet MS', 0, 'food'],
  ['Karavali Finance', 'ಕರಾವಳಿ ಫೈನಾನ್ಸ್', '#1c3f8f', '#ffffff', '#ffd23e', 'Arial', 2, 'office'],
  ['Drishti Opticals', 'ದೃಷ್ಟಿ ಆಪ್ಟಿಕಲ್ಸ್', '#f3f3ef', '#1d3d6e', '#d1342b', 'Verdana', 3, 'glass'],
  ['Perfect Fit Tailors', 'ಪರ್ಫೆಕ್ಟ್ ಫಿಟ್ ಟೈಲರ್ಸ್', '#ddd6bf', '#3b2a68', '#a5262a', 'Times New Roman', 0, 'textile'],
  ['Kudla Cashew House', 'ಕುಡ್ಲ ಗೋಡಂಬಿ ಹೌಸ್', '#7a3d12', '#fff0cf', '#f7c65b', 'Georgia', 1, 'grocery'],
  ['Panchami Stores', 'ಪಂಚಮಿ ಸ್ಟೋರ್ಸ್', '#efe25a', '#a51c1c', '#1b4c9c', 'Arial', 0, 'grocery'],
  ['Gurupura Hardware', 'ಗುರುಪುರ ಹಾರ್ಡ್‌ವೇರ್', '#d9541e', '#ffffff', '#fff27a', 'Impact', 1, 'grocery'],
  ['Shree Ganesh Electricals', 'ಶ್ರೀ ಗಣೇಶ್ ಎಲೆಕ್ಟ್ರಿಕಲ್ಸ್', '#f7f3e6', '#c4161c', '#1a4fa0', 'Arial', 2, 'mobile'],
  ['Sagar Footwear', 'ಸಾಗರ್ ಫುಟ್‌ವೇರ್', '#12557a', '#ffffff', '#ffcf3f', 'Verdana', 1, 'textile'],
  ['Chandana Silks', 'ಚಂದನ ಸಿಲ್ಕ್ಸ್', '#2a0f2e', '#eac66d', '#eac66d', 'Georgia', 1, 'glass'],
  ['Udaya Veg Restaurant', 'ಉದಯ ಸಸ್ಯಾಹಾರಿ ಹೋಟೆಲ್', '#1f7a3a', '#ffffff', '#ffe65c', 'Trebuchet MS', 0, 'food'],
  ['Neer Dosa Corner', 'ನೀರ್ ದೋಸೆ ಕಾರ್ನರ್', '#fbf1d2', '#8a2d12', '#1f6e36', 'Trebuchet MS', 2, 'food'],
  ['Bajpe Travels', 'ಬಜ್ಪೆ ಟ್ರಾವೆಲ್ಸ್', '#1e6fb8', '#ffffff', '#ffe04d', 'Arial', 3, 'office'],
  ['Smart Link Computers', 'ಸ್ಮಾರ್ಟ್ ಲಿಂಕ್ ಕಂಪ್ಯೂಟರ್ಸ್', '#e8ebee', '#15426f', '#e2541b', 'Verdana', 2, 'mobile'],
  ['Phalguni Jewels', 'ಫಲ್ಗುಣಿ ಜ್ಯುವೆಲ್ಸ್', '#5d0f19', '#f3d487', '#f3d487', 'Times New Roman', 1, 'glass'],
  ['Teak Line Furniture', 'ಟೀಕ್ ಲೈನ್ ಫರ್ನಿಚರ್', '#4b2d1a', '#f6e8cd', '#e59a3c', 'Georgia', 3, 'glass'],
  ['Mangala Xerox & Printing', 'ಮಂಗಳಾ ಜೆರಾಕ್ಸ್', '#f6e94f', '#111111', '#c51f1f', 'Arial', 0, 'office'],
  ['Sea Breeze Ice Cream', 'ಸೀ ಬ್ರೀಜ್ ಐಸ್ ಕ್ರೀಮ್', '#f3c7d3', '#a01f55', '#28639b', 'Brush Script MT', 2, 'bakery'],
  ['Kudroli Flower Stall', 'ಕುದ್ರೋಳಿ ಹೂವಿನ ಅಂಗಡಿ', '#2c7a4b', '#fff6d6', '#ffd54a', 'Trebuchet MS', 0, 'grocery'],
  ['Style Point Salon', 'ಸ್ಟೈಲ್ ಪಾಯಿಂಟ್ ಸಲೂನ್', '#1b1b1f', '#f0f0f0', '#d92b57', 'Trebuchet MS', 3, 'office'],
  ['Abhaya Clinic', 'ಅಭಯ ಕ್ಲಿನಿಕ್', '#ffffff', '#0b5c8c', '#d0252c', 'Arial', 2, 'medical'],
  ['Tulunad Souharda Co-operative', 'ತುಳುನಾಡ್ ಸೌಹಾರ್ದ ಸಹಕಾರಿ', '#0b3f7d', '#ffffff', '#f5b82e', 'Arial', 1, 'office'],
  ['Coral Interiors', 'ಕೋರಲ್ ಇಂಟೀರಿಯರ್ಸ್', '#d8d4cb', '#2f3336', '#d65a3a', 'Verdana', 3, 'glass'],
  ['Golden Tiles & Sanitary', 'ಗೋಲ್ಡನ್ ಟೈಲ್ಸ್', '#1f4f59', '#f6ecd0', '#f0b83a', 'Arial', 1, 'glass'],
  ['Little Steps Kids Wear', 'ಲಿಟಲ್ ಸ್ಟೆಪ್ಸ್', '#f07f2e', '#ffffff', '#fff17a', 'Comic Sans MS', 2, 'textile'],
  ['Aroma Coffee & Spices', 'ಅರೋಮಾ ಕಾಫಿ ಪುಡಿ', '#3f2415', '#f4dcae', '#e5a13c', 'Georgia', 0, 'grocery'],
  ['City Cycle Mart', 'ಸಿಟಿ ಸೈಕಲ್ ಮಾರ್ಟ್', '#c8262c', '#ffffff', '#ffe34f', 'Impact', 1, 'grocery'],
  ['Vidya Book House', 'ವಿದ್ಯಾ ಬುಕ್ ಹೌಸ್', '#f1ead2', '#1c3b7a', '#b3261e', 'Times New Roman', 0, 'grocery'],
  ['Samaya Watch Centre', 'ಸಮಯ ವಾಚ್ ಸೆಂಟರ್', '#22303c', '#ffffff', '#c9d5dd', 'Verdana', 1, 'mobile'],
  ['Kottara Auto Spares', 'ಕೊಟ್ಟಾರ ಆಟೋ ಸ್ಪೇರ್ಸ್', '#f0c419', '#17181a', '#b91d1d', 'Impact', 0, 'grocery'],
  ['Lalbagh Chicken Centre', 'ಲಾಲ್‌ಬಾಗ್ ಚಿಕನ್ ಸೆಂಟರ್', '#c5311b', '#fff2d1', '#ffe04a', 'Arial', 2, 'food'],
  ['Suvarna Sweets', 'ಸುವರ್ಣ ಸ್ವೀಟ್ಸ್', '#e6d08f', '#7d1420', '#7d1420', 'Georgia', 1, 'bakery'],
  ['Sahyadri Ayurveda', 'ಸಹ್ಯಾದ್ರಿ ಆಯುರ್ವೇದ', '#e8efdc', '#28602e', '#8a4b16', 'Times New Roman', 2, 'medical'],
  ['Cool Point Drinks', 'ಕೂಲ್ ಪಾಯಿಂಟ್', '#1480a8', '#ffffff', '#f7ef6a', 'Trebuchet MS', 3, 'food'],
  ['Blue Lagoon Lodge', 'ಬ್ಲೂ ಲಗೂನ್ ಲಾಡ್ಜ್', '#113a5c', '#d9ecf5', '#f4b942', 'Verdana', 1, 'office'],
  ['Prime Nest Properties', 'ಪ್ರೈಮ್ ನೆಸ್ಟ್ ಪ್ರಾಪರ್ಟೀಸ್', '#f2f2f0', '#7a1d23', '#33383c', 'Verdana', 3, 'office'],
  ['Devi Pooja Stores', 'ದೇವಿ ಪೂಜಾ ಸ್ಟೋರ್ಸ್', '#e3731c', '#fff7da', '#fff08a', 'Arial', 0, 'grocery'],
  ['Kudla Courier & Cargo', 'ಕುಡ್ಲ ಕೊರಿಯರ್', '#ffffff', '#b81f24', '#1d4588', 'Arial', 3, 'office'],
  ['Urban Wardrobe', 'ಅರ್ಬನ್ ವಾರ್ಡ್‌ರೋಬ್', '#d8dadb', '#1a1c1e', '#1a1c1e', 'Arial', 1, 'glass'],
];
const PANELS = [
  ['CATALYST ACADEMY', 'NEET · CET · JEE Coaching', '2nd Floor', '#c3202b', '#fff'], ['Fluent Spoken English', 'New batch every Monday', '1st Floor', '#f6de3c', '#1a2d6b'],
  ['Smile Care Dental', 'ದಂತ ಚಿಕಿತ್ಸಾಲಯ', '1st Floor', '#eef6f8', '#0e6f8e'], ['Coastal Diagnostics', 'Lab · Scan · ECG', 'Open 7 am to 8 pm', '#0f5f9c', '#fff'],
  ['TO LET', 'Office space', 'Contact inside', '#f8f8f2', '#b11a1a'], ['Overseas Study Desk', 'UK · Canada · Ireland', '3rd Floor', '#1d2f6f', '#ffe05a'],
  ['Ledger & Co', 'Tax and GST Consultants', '2nd Floor', '#dcd8c8', '#27313c'], ['Pixel Forge Institute', 'Animation · VFX · Design', '3rd Floor', '#472a7d', '#fff'],
];

function dirtOver(c, x, y, w, h, r, amount = 1) {
  const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, `rgba(60,48,34,${.22 * amount})`); g.addColorStop(.3, 'rgba(60,48,34,.02)'); g.addColorStop(1, `rgba(70,50,34,${.16 * amount})`); c.fillStyle = g; c.fillRect(x, y, w, h);
  for (let i = 0; i < w / 14; i++) { c.fillStyle = `rgba(48,40,30,${r() * .12 * amount})`; c.fillRect(x + r() * w, y, 1 + r() * 4, h * (.15 + r() * .85)); }
}
function fitText(c, text, x, y, maxW, px, colour, font, align = 'center') {
  c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = colour;
  do { c.font = `700 ${px}px "${font}", "Nirmala UI", "Noto Sans Kannada", Arial, sans-serif`; px -= 2; } while (c.measureText(text).width > maxW && px > 8);
  c.fillText(text, x, y);
}
function drawSign(c, x, y, w, h, [en, kn, bg, fg, accent, font, layout, goods], r) {
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.fillStyle = bg; c.fillRect(x, y, w, h);
  const kf = 'Nirmala UI', cx = x + w / 2;
  if (layout === 0) { fitText(c, kn, cx, y + h * .31, w * .9, h * .42, accent, kf); fitText(c, en, cx, y + h * .73, w * .9, h * .4, fg, font); }
  else if (layout === 1) { fitText(c, kn, cx, y + h * .23, w * .7, h * .28, accent, kf); fitText(c, en, cx, y + h * .64, w * .92, h * .54, fg, font); }
  else if (layout === 2) {
    c.fillStyle = accent; c.fillRect(x, y, h * 1.05, h); c.fillStyle = bg; c.beginPath(); c.arc(x + h * .52, y + h / 2, h * .34, 0, 7); c.fill();
    fitText(c, en[0], x + h * .52, y + h * .53, h, h * .5, fg, font);
    fitText(c, en, x + h * 1.25, y + h * .34, w - h * 1.5, h * .46, fg, font, 'left'); fitText(c, kn, x + h * 1.25, y + h * .76, w - h * 1.5, h * .32, fg, kf, 'left');
  } else { c.fillStyle = accent; c.fillRect(x, y + h * .86, w, h * .14); c.fillRect(x, y, w * .015, h); fitText(c, en, x + w * .05, y + h * .43, w * .56, h * .54, fg, font, 'left'); fitText(c, kn, x + w * .95, y + h * .43, w * .32, h * .34, accent === bg ? fg : accent, kf, 'right'); }
  if (r() < .5) { c.strokeStyle = accent; c.lineWidth = 4; c.strokeRect(x + 5, y + 5, w - 10, h - 10); }
  dirtOver(c, x, y, w, h, r, .5 + r()); c.restore();
}

// ---------------------------------------------------------------- atlas: windows, shops, signs, foliage

const ATLAS = 4096, cells = {};
const cell = (name, x, y, w, h) => (cells[name] = { x, y, w, h });

function buildAtlas() {
  const r = rng(77), rough = document.createElement('canvas'); rough.width = rough.height = 1024;
  const R = rough.getContext('2d'); R.fillStyle = 'rgb(0,205,0)'; R.fillRect(0, 0, 1024, 1024);
  const map = canvasTexture(ATLAS, ATLAS, c => {
    const polish = (x, y, w, h, g = 26, metal = 0) => { R.fillStyle = `rgb(0,${g},${metal})`; R.fillRect(x / 4, y / 4, w / 4, h / 4); };
    const draw = (name, x, y, w, h, fn) => { cell(name, x, y, w, h); c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); fn(w, h, (a, b, d, e, g, m) => polish(x + a, y + b, d, e, g, m)); c.restore(); };
    const rect = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    const glass = (x, y, w, h, pol, tone = '#1d2a30') => {
      rect(tone, x, y, w, h); const g = c.createLinearGradient(x, y, x + w * .6, y + h); g.addColorStop(0, 'rgba(175,205,220,.34)'); g.addColorStop(.45, 'rgba(120,150,165,.08)'); g.addColorStop(1, 'rgba(0,0,0,.3)'); c.fillStyle = g; c.fillRect(x, y, w, h);
      if (r() < .45) { const k = pick(r, ['#8d7f6c', '#a39b8b', '#6f7f77', '#94705d']); c.globalAlpha = .6; for (let i = 0; i < w * .4; i += 6) rect(i % 12 ? k : '#4c463d', x + i, y, 6, h); c.globalAlpha = 1; }
      pol(x, y, w, h);
    };
    const bars = (x, y, w, h, n, col, horizontal) => { for (let i = 1; i < n; i++) { if (horizontal) { rect('rgba(0,0,0,.45)', x, y + h * i / n + 3, w, 3); rect(col, x, y + h * i / n, w, 4); } else { rect('rgba(0,0,0,.45)', x + w * i / n + 3, y, 3, h); rect(col, x + w * i / n, y, 4, h); } } };

    // Windows (about 1.5 m wide). Frame colours are drawn in, vertex colour only shades them.
    const frames = [['#5b3b26', 2, 0], ['#a9adae', 2, 1], ['#e1ddd0', 3, 2], ['#3f4a45', 3, 0], ['#7b7f80', 2, 3], ['#4a3022', 3, 1], ['#cfcabb', 2, 0], ['#28323a', 2, 4]];
    frames.forEach(([f, n, grille], i) => draw('win' + i, i * 256, 0, 256, 256, (w, h, pol) => {
      rect(f, 0, 0, w, h); const top = i % 2 ? 0 : 58, pw = (w - 16) / n;
      for (let k = 0; k < n; k++) { glass(12 + k * pw, 12 + top, pw - 8, h - 24 - top, pol, i === 7 ? '#16242e' : '#1b2529'); if (top) glass(12 + k * pw, 12, pw - 8, top - 10, pol); }
      const bar = pick(r, ['#d8d4c8', '#2a2a28', '#8f8a7e']);
      if (grille === 0) bars(8, 8, w - 16, h - 16, 9, bar, true);
      if (grille === 1) { bars(8, 8, w - 16, h - 16, 8, bar, false); bars(8, 8, w - 16, h - 16, 3, bar, true); }
      if (grille === 2) { c.strokeStyle = bar; c.lineWidth = 4; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { const X = 12 + a * 58, Y = 12 + b * 58; c.strokeRect(X, Y, 58, 58); c.beginPath(); c.arc(X + 29, Y + 29, 17, 0, 7); c.stroke(); } }
      if (grille === 3) bars(8, 8, w - 16, h - 16, 4, bar, true);
      rect('rgba(0,0,0,.35)', 0, 0, w, 10); dirtOver(c, 0, 0, w, h, r, 1.2);
    }));
    draw('door', 0, 256, 192, 256, (w, h, pol) => { rect('#5a3a24', 0, 0, w, h); for (const x of [12, 100]) { rect('#734a2d', x, 14, 80, h - 20); glass(x + 12, 26, 56, 100, pol); rect('#4b2f1d', x + 12, 146, 56, 88); } });
    draw('slider', 192, 256, 320, 256, (w, h, pol) => { rect('#b4b7b6', 0, 0, w, h); for (let k = 0; k < 3; k++) glass(8 + k * 104, 8, 96, h - 16, pol, '#1a262c'); dirtOver(c, 0, 0, w, h, r); });
    draw('vent', 512, 256, 128, 128, (w, h, pol) => { rect('#c9c5ba', 0, 0, w, h); rect('#232a2c', 10, 10, w - 20, h - 20); for (let i = 0; i < 7; i++) { rect('#8ea09f', 12, 14 + i * 15, w - 24, 8); pol(12, 14 + i * 15, w - 24, 8, 60); } });
    draw('meter', 640, 256, 128, 128, (w, h) => { rect('#8c8a82', 0, 0, w, h); for (let i = 0; i < 4; i++) { rect('#34383a', 8 + (i % 2) * 58, 8 + (i >> 1) * 58, 52, 52); rect('#d7d8d2', 18 + (i % 2) * 58, 16 + (i >> 1) * 58, 32, 18); } });
    draw('ac', 512, 384, 256, 128, (w, h) => { rect('#d3d2ca', 0, 0, w, h); c.fillStyle = '#3a3d3d'; c.beginPath(); c.arc(96, 64, 52, 0, 7); c.fill(); c.strokeStyle = '#b9b9b1'; c.lineWidth = 3; for (let q = 10; q < 54; q += 9) { c.beginPath(); c.arc(96, 64, q, 0, 7); c.stroke(); } for (let i = 0; i < 9; i++) rect('#9b9a92', 172, 14 + i * 11, 66, 4); dirtOver(c, 0, 0, w, h, r, 2); });
    draw('void', 768, 256, 256, 256, (w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0f0e0d'); g.addColorStop(1, '#34302a'); c.fillStyle = g; c.fillRect(0, 0, w, h); rect('#5b4a38', 150, 70, 14, h); rect('#453a2e', 60, 100, 12, h); });
    draw('laundry', 1024, 256, 512, 256, (w, h) => { rect('#cfcabb', 0, 8, w, 3); let x = 8; while (x < w - 60) { const cw = 34 + r() * 60, ch = 90 + r() * 140, col = `hsl(${r() * 360} ${20 + r() * 45}% ${35 + r() * 45}%)`; rect(col, x, 9, cw, ch); rect('rgba(0,0,0,.14)', x + cw * .3, 9, cw * .12, ch); rect('rgba(255,255,255,.12)', x + cw * .6, 9, cw * .14, ch); x += cw + 4 + r() * 24; } });
    draw('jali', 1536, 256, 256, 256, (w, h) => { rect('#d9d3c2', 0, 0, w, h); for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) { rect('#2a2621', a * 42 + 8, b * 42 + 8, 28, 28); c.save(); c.translate(a * 42 + 22, b * 42 + 22); c.rotate(.785); rect('#cdc7b6', -4, -20, 8, 40); rect('#cdc7b6', -20, -4, 40, 8); c.restore(); } });
    draw('goods', 1792, 256, 256, 256, (w, h) => { for (let x = 0; x < 9; x++) { const col = `hsl(${pick(r, [4, 22, 44, 48, 120, 205, 340])} ${34 + r() * 22}% ${36 + r() * 16}%)`; for (let y = 0; y < 8; y++) { rect(col, 4 + x * 28, 4 + y * 30, 22, 25); rect('rgba(255,255,255,.55)', 8 + x * 28, 9 + y * 30, 14, 7); } } });

    // Rolling shutters, drawn in neutral grey and tinted per shop.
    for (const k of [0, 1]) draw('shutter' + k, k * 512, 512, 512, 512, (w, h) => {
      for (let y = 0; y < h; y += 14) { const g = c.createLinearGradient(0, y, 0, y + 14); g.addColorStop(0, '#6d6d6b'); g.addColorStop(.35, '#dedddb'); g.addColorStop(1, '#8e8d8a'); c.fillStyle = g; c.fillRect(0, y, w, 14); }
      rect('#77756f', 0, h - 26, w, 26); rect('#3f3d39', w / 2 - 34, h - 20, 68, 9);
      if (k) { c.globalAlpha = .5; fitText(c, 'NO PARKING', w / 2, h * .52, w * .7, 50, '#a02018', 'Arial'); c.globalAlpha = 1; for (let i = 0; i < 6; i++) rect(pick(r, ['#c9c3a6', '#b8c7cc', '#d6d1c4']), 40 + r() * 400, 280 + r() * 150, 34, 44); }
      for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(105,55,25,${r() * .3})`; c.fillRect(r() * w, h * (.4 + r() * .6), 4 + r() * 24, 30 + r() * 160); } dirtOver(c, 0, 0, w, h, r, 2);
    });
    // Showroom glazing with lit goods behind.
    for (const k of [0, 1]) draw('front' + k, 1024 + k * 512, 512, 512, 512, (w, h, pol) => {
      rect(k ? '#2c2f31' : '#c0c3c3', 0, 0, w, h);
      for (let p = 0; p < 3; p++) { const x = 8 + p * 168, pw = 160; rect('#4a443b', x, 8, pw, h - 16); const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#8c8371'); g.addColorStop(.5, '#544c40'); g.addColorStop(1, '#2d2924'); c.fillStyle = g; c.fillRect(x, 8, pw, h - 16);
        if (p !== 1 && (p + k) % 2) { // garments on two stands
          for (let q = 0; q < 6; q++) rect(`hsl(${r() * 360} 14% ${22 + r() * 16}%)`, x + 6 + q * 25, 120, 21, 110); rect('#2a251f', x, 112, pw, 6);
          for (const q of [46, 114]) { const X = x + q, col = `hsl(${pick(r, [8, 28, 210, 340, 160])} ${16 + r() * 22}% ${30 + r() * 26}%)`; c.fillStyle = '#b7a58d'; c.beginPath(); c.ellipse(X, 172, 9, 13, 0, 0, 7); c.fill(); c.fillStyle = col; c.beginPath(); c.moveTo(X - 7, 186); c.lineTo(X - 25, 198); c.lineTo(X - 23, 268); c.lineTo(X - 15, 262); c.lineTo(X - 22, 402); c.lineTo(X + 22, 402); c.lineTo(X + 15, 262); c.lineTo(X + 23, 268); c.lineTo(X + 25, 198); c.lineTo(X + 7, 186); c.fill(); rect('rgba(0,0,0,.22)', X + 4, 200, 11, 200); }
        } else if (p !== 1) for (let row = 0; row < 5; row++) { const y = 96 + row * 66; for (let X = x + 6; X < x + pw - 14;) { const bw = 12 + r() * 20, bh = 20 + r() * 30; rect(`hsl(${r() * 360} ${10 + r() * 22}% ${26 + r() * 30}%)`, X, y + 56 - bh, bw, bh); X += bw + 3; } rect('#241f1a', x, y + 56, pw, 6); }
        if (p === 1) { rect('#1c2022', x + 78, 8, 5, h - 16); rect('#d5d5d2', x + 64, 220, 6, 90); rect('#d5d5d2', x + 91, 220, 6, 90); rect('rgba(200,40,40,.8)', x + 14, 120, 50, 60); }
        c.fillStyle = 'rgba(190,215,228,.2)'; c.beginPath(); c.moveTo(x, 330); c.lineTo(x + pw, 90); c.lineTo(x + pw, 8); c.lineTo(x, 8); c.fill(); pol(x, 8, pw, h - 16, 24); }
      rect(k ? '#7a2424' : '#e8e4d8', 8, h - 70, w - 16, 22);
    });
    // Open shop interiors, seen from the pavement: tube light, shelves, stock, counter.
    ['medical', 'bakery', 'food', 'textile', 'mobile', 'grocery', 'office', 'glass'].forEach((name, i) => draw('in_' + name, (i % 4) * 512, 1024 + (i >> 2) * 512, 512, 512, (w, h, pol) => {
      const wall = { medical: '#a9b8ae', bakery: '#b59b72', food: '#a8a07c', textile: '#94826f', mobile: '#8793a0', grocery: '#8d7c62', office: '#a5a294', glass: '#9a8d7c' }[name]; rect(wall, 0, 0, w, h);
      rect('#d9ddd2', 120, 26, 270, 7);
      if (name === 'food') { for (let a = 0; a < 3; a++) { rect('#5f3a22', 24 + a * 165, 330, 135, 14); rect('#3b2415', 40 + a * 165, 344, 8, 130); rect('#3b2415', 140 + a * 165, 344, 8, 130); rect(pick(r, ['#93312a', '#2d5a86', '#c9c6b8']), 30 + a * 165, 380, 40, 90); } rect('#e8e3cd', 50, 90, 190, 130); for (let q = 0; q < 7; q++) rect('#7c332a', 64, 104 + q * 16, 90 + r() * 70, 6); rect('#c03a2a', 300, 90, 150, 90); }
      else if (name === 'office') { rect('#6d4b30', 60, 300, 390, 160); rect('#8b6340', 50, 290, 410, 16); rect('#23272a', 120, 220, 90, 66); rect('#e6e2d3', 300, 90, 120, 90); rect('#435c77', 340, 210, 60, 80); }
      else for (let row = 0; row < 6; row++) { const y = 62 + row * 58; for (let x = 6; x < w - 8;) { const bw = name === 'textile' ? 24 + r() * 14 : 9 + r() * 24, bh = name === 'textile' ? 46 : 22 + r() * 26, hue = { medical: 150 + r() * 120, bakery: 20 + r() * 30, mobile: 190 + r() * 60 }[name] ?? r() * 360; rect(`hsl(${hue} ${25 + r() * 40}% ${28 + r() * 42}%)`, x, y + 50 - bh, bw, bh); if (r() < .4) rect('rgba(255,255,255,.5)', x + 3, y + 50 - bh * .6, bw - 6, 5); x += bw + 2; } rect('#57432f', 0, y + 50, w, 7); rect('rgba(0,0,0,.35)', 0, y + 57, w, 9); }
      if (!['food', 'office'].includes(name)) { rect('#d7d2c4', 0, 392, w, 9); rect('#3a4448', 0, 401, w, 60); for (let x = 6; x < w; x += 22) rect(`hsl(${name === 'bakery' ? 30 + r() * 20 : r() * 360} 50% 50%)`, x, 424 + r() * 8, 16, 26); pol(0, 401, w, 60, 40); rect('#7d6a55', 0, 461, w, 51); }
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(10,8,6,.55)'); g.addColorStop(.3, 'rgba(10,8,6,.28)'); g.addColorStop(1, 'rgba(10,8,6,.45)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    }));
    // Curtain wall glass, 4 x 4 panes in about 4 m.
    [['#1f4a6b', '#9fb2bd'], ['#24493f', '#a8aca6'], ['#20262b', '#50565a']].forEach(([tone, mull], k) => draw('curtain' + k, k * 512, 2048, 512, 512, (w, h, pol) => { rect(mull, 0, 0, w, h); for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) { rect(tone, a * 128 + 3, b * 128 + 3, 122, 122); rect(`rgba(${r() < .5 ? '190,220,235' : '0,0,0'},${r() * .16})`, a * 128 + 3, b * 128 + 3, 122, 122); if (r() < .12) rect('rgba(214,210,196,.35)', a * 128 + 3, b * 128 + 3, 122, 30 + r() * 80); pol(a * 128 + 3, b * 128 + 3, 122, 122, 20, 120); } }));
    draw('strip', 1536, 2048, 512, 256, (w, h, pol) => { rect('#8d9293', 0, 0, w, h); for (let a = 0; a < 4; a++) glass(a * 128 + 5, 8, 118, h - 16, pol, '#1c2c34'); dirtOver(c, 0, 0, w, h, r); });
    // Large banner for blank showroom walls: plain colour fields, no people.
    draw('banner', 1536, 2304, 512, 256, (w, h) => { const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#8c1d3a'); g.addColorStop(1, '#d8842a'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,230,170,.25)'; for (let i = 0; i < 7; i++) { c.beginPath(); c.arc(430, 128, 30 + i * 26, 0, 7); c.lineWidth = 6; c.strokeStyle = 'rgba(255,226,160,.4)'; c.stroke(); } fitText(c, 'ಹಬ್ಬದ ಕೊಡುಗೆ', 30, 80, 300, 56, '#fff1c4', 'Nirmala UI', 'left'); fitText(c, 'Festival Offer', 30, 165, 300, 60, '#ffffff', 'Georgia', 'left'); dirtOver(c, 0, 0, w, h, r); });
    // Skyline facades: 2 bays x 2 floors (6.4 x 6.2 m), walls near white so vertex colour paints them.
    for (let k = 0; k < 4; k++) draw('far' + k, k * 512, 2560, 512, 512, (w, h, pol) => {
      rect('#dcd9d0', 0, 0, w, h);
      for (let b = 0; b < 2; b++) { const Y = b * 256; rect('#aaa69b', 0, Y + 246, w, 10); rect('rgba(0,0,0,.25)', 0, Y, w, 5);
        for (let a = 0; a < 2; a++) { const X = a * 256;
          if (k === 0) { rect('#4d4943', X + 22, Y + 34, 130, 206); glass(X + 38, Y + 62, 90, 150, pol); rect('#cbc7bb', X + 18, Y + 168, 138, 72); rect('rgba(0,0,0,.4)', X + 22, Y + 34, 130, 26); rect('#efece4', X + 178, Y + 64, 60, 96); glass(X + 183, Y + 69, 50, 86, pol); rect('#b9b5a9', X + 170, Y + 52, 76, 9); rect('rgba(0,0,0,.35)', X + 172, Y + 61, 72, 9); }
          if (k === 1) { rect('#76746d', X + 8, Y + 70, 240, 120); for (let q = 0; q < 3; q++) glass(X + 14 + q * 78, Y + 76, 72, 108, pol); rect('#c4c0b4', X, Y + 54, 256, 14); rect('rgba(0,0,0,.35)', X + 8, Y + 70, 240, 14); }
          if (k === 2) { for (const [q, ww] of [[34, 78], [150, 62]]) { rect('#eeeae0', X + q - 5, Y + 65, ww + 10, 112); glass(X + q, Y + 70, ww, 102, pol); bars(X + q, Y + 70, ww, 102, 6, '#9b968a', true); rect('#c8c4b8', X + q - 12, Y + 52, ww + 24, 11); rect('rgba(0,0,0,.35)', X + q - 5, Y + 63, ww + 10, 11); } }
          if (k === 3) { rect('#3b3833', X + 10, Y + 24, 236, 216); glass(X + 26, Y + 44, 110, 190, pol); rect('#d9d6cc', X + 150, Y + 30, 14, 210); c.strokeStyle = '#a7a59c'; c.lineWidth = 3; for (let q = 0; q < 20; q++) c.strokeRect(X + 10 + q * 12, Y + 158, 12, 82); rect('#b9b7ae', X + 8, Y + 152, 240, 8); } }
      }
      for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(58,52,42,${r() * .13})`; c.fillRect(r() * w, 0, 3 + r() * 16, h); }
    });
    // Alpha-cut foliage clump, railings and gate.
    draw('leaves', 0, 3072, 512, 512, (w, h) => { const clumps = Array.from({ length: 15 }, () => [80 + r() * 352, 80 + r() * 352, 34 + r() * 52]); for (let i = 0; i < 1250; i++) { const q = pick(r, clumps), a = r() * 6.3, d = Math.sqrt(r()) * q[2] * 1.15, x = q[0] + Math.cos(a) * d, y = q[1] + Math.sin(a) * d * .8; c.save(); c.translate(x, y); c.rotate(r() * 6.3); c.fillStyle = `hsl(${78 + r() * 34} ${34 + r() * 22}% ${13 + r() * 20 + (h - y) / h * 9}%)`; c.beginPath(); c.ellipse(0, 0, 4 + r() * 4, 10 + r() * 8, 0, 0, 7); c.fill(); c.restore(); } });
    draw('frond', 512, 3072, 512, 512, (w, h) => { c.strokeStyle = '#6b7a34'; for (let q = 0; q < 7; q++) { const a = -Math.PI / 2 + (q - 3) * .42, L = 250; for (let t = .12; t < 1; t += .02) { const x = w / 2 + Math.cos(a) * L * t, y = h - 14 + Math.sin(a) * L * t * 1.8 + t * t * Math.abs(q - 3) * 50, s = 38 * Math.sin(Math.min(1, t * 1.1) * 2.9) + 4; c.fillStyle = `hsl(${76 + r() * 18} ${42 + r() * 18}% ${20 + r() * 16}%)`; c.save(); c.translate(x, y); c.rotate(a); c.fillRect(-4, -s, 8.5, s * 2); c.restore(); } } });
    ['rail0', 'rail1', 'rail2', 'gate'].forEach((n, k) => draw(n, 1024 + (k % 2) * 512, 3072 + (k >> 1) * 256, 512, 256, (w, h) => {
      const col = ['#d8d5cb', '#4b4a46', '#b9bcbd', '#4d5c52'][k]; rect(col, 0, 4, w, 20); rect(col, 0, h - 20, w, 14);
      if (k === 2) { for (let q = 1; q < 5; q++) rect(col, 0, q * 46 + 10, w, 11); for (let q = 0; q < 5; q++) rect(col, q * 124, 0, 12, h); }
      else for (let x = 6; x < w; x += k === 1 ? 32 : 42) { rect(col, x, 0, k === 3 ? 13 : 10, h); if (k === 1) { c.strokeStyle = col; c.lineWidth = 7; c.beginPath(); c.arc(x + 20, h / 2, 13, 0, 7); c.stroke(); } }
      if (k === 3) rect('#46554b', 0, h * .55, w, h * .45);
    }));
    draw('crates', 1024, 3584, 256, 256, (w, h) => { for (let y = 0; y < 4; y++) { const col = pick(r, ['#a33127', '#2b5f9b', '#c99a2b', '#39764a']); rect(col, 4, y * 64 + 2, w - 8, 60); for (let x = 0; x < 6; x++) rect('rgba(0,0,0,.35)', 14 + x * 40, y * 64 + 16, 26, 30); } });
    draw('awning', 1280, 3584, 256, 256, (w, h) => { for (let x = 0; x < 8; x++) rect(x % 2 ? '#d8d3c4' : '#8f2a26', x * 32, 0, 32, h); dirtOver(c, 0, 0, w, h, r, 1.6); });
    draw('awning2', 1536, 3584, 256, 256, (w, h) => { for (let x = 0; x < 8; x++) rect(x % 2 ? '#cfd3cd' : '#2f5f7f', x * 32, 0, 32, h); dirtOver(c, 0, 0, w, h, r, 1.6); });
    draw('tarp', 1792, 3584, 256, 256, (w, h) => { rect('#28568c', 0, 0, w, h); for (let i = 0; i < 30; i++) { c.fillStyle = `rgba(${r() < .5 ? '255,255,255' : '0,0,20'},${r() * .14})`; c.beginPath(); c.moveTo(r() * w, r() * h); c.lineTo(r() * w, r() * h); c.lineTo(r() * w, r() * h); c.fill(); } });
    [['mural0', 1024, 3840, 512, 256, '#d9c48a', '#8d2a22', 'ಕುಡ್ಲ ಸಿಮೆಂಟ್', 'KUDLA CEMENT', 'Strong like laterite'], ['mural1', 1536, 3840, 512, 256, '#7fa3b5', '#f1ead6', 'ಸಾಗರ ಪೇಂಟ್ಸ್', 'SAGARA PAINTS', 'Ready for the monsoon'], ['mural2', 768, 3584, 256, 512, '#5f7f62', '#f0e4bd', 'ಘಟ್ಟ ಚಹಾ', 'GHATTA TEA', 'Fresh leaf']].forEach(([name, x, y, W, H, bg, fg, kn, en, line]) => draw(name, x, y, W, H, (w, h) => {
      rect(bg, 0, 0, w, h); c.strokeStyle = fg; c.lineWidth = 7; c.strokeRect(12, 12, w - 24, h - 24); const tall = h > w;
      fitText(c, kn, w / 2, h * (tall ? .3 : .28), w * .84, tall ? 56 : 62, fg, 'Nirmala UI'); fitText(c, en, w / 2, h * (tall ? .5 : .58), w * .84, tall ? 50 : 74, fg, 'Arial'); fitText(c, line, w / 2, h * (tall ? .66 : .83), w * .8, 32, fg, 'Georgia');
      for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(190,182,164,${.1 + r() * .22})`; c.beginPath(); c.ellipse(r() * w, r() * h, 10 + r() * 46, 8 + r() * 30, r() * 3, 0, 7); c.fill(); }
      c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; for (let i = 0; i < 520; i++) { const q = r(), edge = q < .5, X = edge ? (r() < .5 ? r() * 26 : w - r() * 26) : r() * w, Y = edge ? r() * h : r() * h, s = 1 + r() * r() * 9; c.fillRect(X, Y, s * 1.6, s); } c.globalCompositeOperation = 'source-over';
      dirtOver(c, 0, 0, w, h, r, 1.2);
    }));
    draw('doorplain', 0, 3584, 256, 512, (w, h) => { rect('#6a6256', 0, 0, w, h); rect('#4b3323', 16, 14, w - 32, h - 14); rect('#5d412d', 34, 40, w - 68, 180); rect('#5d412d', 34, 250, w - 68, 220); rect('#b59a4a', w - 60, 250, 12, 26); });
    draw('stairwell', 256, 3584, 512, 512, (w, h) => { rect('#8e8877', 0, 0, w, h); for (let i = 0; i < 13; i++) { rect(`hsl(35 10% ${16 + i}%)`, 0, 90 + i * 32, w, 20); rect(`hsl(35 9% ${40 - i}%)`, 0, 110 + i * 32, w, 12); } const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(1, 'rgba(0,0,0,.2)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });

    SIGNS.forEach((s, i) => { const x = 2048 + (i % 2) * 1024, y = (i >> 1) * 160; cell('sign' + i, x, y, 1024, 160); drawSign(c, x, y, 1024, 160, s, r); });
    PANELS.forEach(([a, b, d, bg, fg], i) => draw('panel' + i, 2048 + (i % 4) * 512, 3520 + (i >> 2) * 288, 512, 288, (w, h) => { rect(bg, 0, 0, w, h); fitText(c, a, w / 2, h * .3, w * .9, 76, fg, i % 2 ? 'Arial' : 'Verdana'); fitText(c, b, w / 2, h * .6, w * .88, 42, fg, 'Arial'); rect(fg, 0, h * .78, w, h * .22); fitText(c, d, w / 2, h * .895, w * .8, 34, bg, 'Arial'); dirtOver(c, 0, 0, w, h, r, 1.3); }));
  });
  const roughMap = new THREE.CanvasTexture(rough); roughMap.anisotropy = 4; map.wrapS = roughMap.wrapS = THREE.RepeatWrapping;
  const material = new THREE.MeshStandardMaterial({ map, roughnessMap: roughMap, metalnessMap: roughMap, roughness: 1, metalness: 1, vertexColors: true, alphaTest: .4 }); material.userData.atlas = true; return material;
}

// Rain stains: 0 long streaks under a parapet, 1 streaks under a sill, 2 splash and algae at the base, 3 blotch.
function stainMaterial() {
  const r = rng(9);
  const map = canvasTexture(1024, 512, c => {
    const area = (x, y, w, h, fn) => { c.save(); c.beginPath(); c.rect(x + 2, y + 2, w - 4, h - 4); c.clip(); c.translate(x, y); fn(w, h); c.restore(); };
    const streaks = (w, h, n, dark) => { for (let i = 0; i < n; i++) { const x = r() * w, L = h * (.2 + r() * r() * .8), ww = 2 + r() * 14, a = r() * dark, g = c.createLinearGradient(0, 0, 0, L); g.addColorStop(0, `rgba(34,31,25,${a})`); g.addColorStop(.5, `rgba(38,35,27,${a * .55})`); g.addColorStop(1, 'rgba(38,35,27,0)'); c.fillStyle = g; c.fillRect(x, 0, ww, L); } };
    area(0, 0, 512, 256, (w, h) => { const g = c.createLinearGradient(0, 0, 0, h * .45); g.addColorStop(0, 'rgba(32,30,24,.62)'); g.addColorStop(1, 'rgba(32,30,24,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); streaks(w, h, 95, .36); });
    area(512, 0, 256, 256, (w, h) => { streaks(w, h, 12, .3); streaks(40, h, 10, .5); c.translate(w - 40, 0); streaks(40, h, 10, .5); });
    area(0, 256, 512, 256, (w, h) => { const g = c.createLinearGradient(0, h, 0, 0); g.addColorStop(0, 'rgba(64,44,28,.75)'); g.addColorStop(.35, 'rgba(58,48,32,.3)'); g.addColorStop(1, 'rgba(58,48,32,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { const a = r() * .22, H = r() * h * .8; const k = c.createLinearGradient(0, h, 0, h - H); k.addColorStop(0, `rgba(40,42,26,${a})`); k.addColorStop(1, 'rgba(40,42,26,0)'); c.fillStyle = k; c.fillRect(r() * w, h - H, 6 + r() * 40, H); } });
    area(512, 256, 256, 256, (w, h) => { for (let i = 0; i < 40; i++) { const x = 60 + r() * 136, y = 60 + r() * 136, q = 12 + r() * 42, g = c.createRadialGradient(x, y, 0, x, y, q); g.addColorStop(0, 'rgba(48,42,32,.12)'); g.addColorStop(1, 'rgba(48,42,32,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); } });
  });
  return new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}
const STAINS = [[0, 0, 512, 256], [512, 0, 256, 256], [0, 256, 512, 256], [512, 256, 256, 256]];

// ---------------------------------------------------------------- quad writer

class Buffer { constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; } }
class Writer {
  constructor() { this.chunks = new Map(); }
  open(s, lift = 0) { this.lift = lift; const k = Math.floor(s / CHUNK); if (!this.chunks.has(k)) this.chunks.set(k, { s, surface: new Buffer(), atlas: new Buffer(), stain: new Buffer() }); this.now = this.chunks.get(k); }
  tri(b, A, B, C, ua, ub, uc, col) {
    const x1 = B[0] - A[0], y1 = B[1] - A[1], z1 = B[2] - A[2], x2 = C[0] - A[0], y2 = C[1] - A[1], z2 = C[2] - A[2];
    let nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const y = this.lift || 0; b.p.push(A[0], A[1] + y, A[2], B[0], B[1] + y, B[2], C[0], C[1] + y, C[2]); b.n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz); b.uv.push(...ua, ...ub, ...uc); b.c.push(...col, ...col, ...col);
  }
  // Counter-clockwise from the visible side: bottom left, bottom right, top right, top left.
  quad(b, A, B, C, D, ua, ub, uc, ud, col) { this.tri(b, A, B, C, ua, ub, uc, col); this.tri(b, A, C, D, ua, uc, ud, col); }
  surfQuad(layer, col, A, B, C, D, w, h, u0 = 0, v0 = 0) { const o = layer * 1000 + 500 + u0; this.quad(this.now.surface, A, B, C, D, [o, v0], [o + w, v0], [o + w, v0 + h], [o, v0 + h], col); }
  // The whole part of u is a number from 0 to 31 of this quad, by which fx.mjs tells rooms and boards apart at night. The picture repeats, so it looks the same.
  atlasQuad(name, col, A, B, C, D) { const k = cells[name], i = 1.5, q = Math.sin(A[0] * 12.9898 + A[1] * 37.719 + A[2] * 78.233) * 43758.5453, own = Math.floor((q - Math.floor(q)) * 32) % 32, x0 = own + (k.x + i) / ATLAS, x1 = own + (k.x + k.w - i) / ATLAS, y1 = 1 - (k.y + i) / ATLAS, y0 = 1 - (k.y + k.h - i) / ATLAS; this.quad(this.now.atlas, A, B, C, D, [x0, y0], [x1, y0], [x1, y1], [x0, y1], col); }
  finish(ctx, materials) {
    for (const { s, ...set } of this.chunks.values()) for (const name of ['surface', 'atlas', 'stain']) {
      const b = set[name]; if (!b.p.length) continue; const g = new THREE.BufferGeometry();
      for (const [k, a, n] of [['position', b.p, 3], ['normal', b.n, 3], ['uv', b.uv, 2], ['color', b.c, 3]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), n));
      ctx.add(g, materials[name], s, { cast: name === 'surface' });
    }
  }
}
const out = new Writer();

// A wall seen from outside: a runs left to right, y up, d outward from the wall face.
class Wall {
  constructor(p0, p1) { const dx = p1[0] - p0[0], dz = p1[1] - p0[1]; this.len = Math.hypot(dx, dz); this.o = p0; this.rx = dx / this.len; this.rz = dz / this.len; this.nx = -this.rz; this.nz = this.rx; this.u = (p0[0] * this.rx + p0[1] * this.rz) % 200; }
  at(a, y, d = 0) { return [this.o[0] + this.rx * a + this.nx * d, y, this.o[1] + this.rz * a + this.nz * d]; }
  // Flat rectangle facing outward.
  face(layer, col, a0, a1, y0, y1, d = 0) { if (a1 - a0 < .01 || y1 - y0 < .01) return; out.surfQuad(layer, col, this.at(a0, y0, d), this.at(a1, y0, d), this.at(a1, y1, d), this.at(a0, y1, d), a1 - a0, y1 - y0, this.u + a0, y0); }
  pic(name, col, a0, a1, y0, y1, d = 0) { out.atlasQuad(name, col, this.at(a0, y0, d), this.at(a1, y0, d), this.at(a1, y1, d), this.at(a0, y1, d)); }
  picBack(name, col, a0, a1, y0, y1, d = 0) { out.atlasQuad(name, col, this.at(a1, y0, d), this.at(a0, y0, d), this.at(a0, y1, d), this.at(a1, y1, d)); }
  // Vertical rectangle running from depth d0 to d1 at a. side -1 faces left, 1 faces right.
  cheek(layer, col, a, d0, d1, y0, y1, side) { const [f, g] = side < 0 ? [d0, d1] : [d1, d0]; out.surfQuad(layer, col, this.at(a, y0, f), this.at(a, y0, g), this.at(a, y1, g), this.at(a, y1, f), Math.abs(d1 - d0), y1 - y0, 0, y0); }
  cheekPic(name, col, a, d0, d1, y0, y1, side) { const [f, g] = side < 0 ? [d0, d1] : [d1, d0]; out.atlasQuad(name, col, this.at(a, y0, f), this.at(a, y0, g), this.at(a, y1, g), this.at(a, y1, f)); }
  up(layer, col, a0, a1, d0, d1, y) { out.surfQuad(layer, col, this.at(a0, y, d1), this.at(a1, y, d1), this.at(a1, y, d0), this.at(a0, y, d0), a1 - a0, d1 - d0, a0, 0); }
  down(layer, col, a0, a1, d0, d1, y) { out.surfQuad(layer, col, this.at(a0, y, d0), this.at(a1, y, d0), this.at(a1, y, d1), this.at(a0, y, d1), a1 - a0, d1 - d0, a0, 0); }
  // Box with only the faces listed: f front, b back, t top, u underside, l left, r right.
  box(layer, col, a0, a1, y0, y1, d0, d1, faces = 'ftulr') {
    for (const k of faces) {
      if (k === 'f') this.face(layer, col, a0, a1, y0, y1, d1);
      else if (k === 't') this.up(layer, col, a0, a1, d0, d1, y1);
      else if (k === 'u') this.down(layer, dim(col, .8), a0, a1, d0, d1, y0);
      else if (k === 'l') this.cheek(layer, col, a0, d0, d1, y0, y1, -1);
      else if (k === 'r') this.cheek(layer, col, a1, d0, d1, y0, y1, 1);
      else out.surfQuad(layer, col, this.at(a1, y0, d0), this.at(a0, y0, d0), this.at(a0, y1, d0), this.at(a1, y1, d0), a1 - a0, y1 - y0, a0, y0);
    }
  }
  // Two-sided sloping sheet from (y1, d0) at the wall to (y0, d1) outside.
  slope(layer, col, a0, a1, y1, d0, y0, d1, under = dim(col, .8)) { const L = Math.hypot(y1 - y0, d1 - d0), A = this.at(a0, y0, d1), B = this.at(a1, y0, d1), C = this.at(a1, y1, d0), D = this.at(a0, y1, d0); out.surfQuad(layer, col, A, B, C, D, a1 - a0, L, a0, 0); if (under) out.surfQuad(layer, under, B, A, D, C, a1 - a0, L, a0, 0); }
  slopePic(name, col, a0, a1, y1, d0, y0, d1) { const A = this.at(a0, y0, d1), B = this.at(a1, y0, d1), C = this.at(a1, y1, d0), D = this.at(a0, y1, d0); out.atlasQuad(name, col, A, B, C, D); out.atlasQuad(name, dim(col, .5), B, A, D, C); }
  stain(kind, a0, a1, y0, y1, d = .012) { const [x, y, w, h] = STAINS[kind], X0 = (x + 3) / 1024, X1 = (x + w - 3) / 1024, Y1 = 1 - (y + 3) / 512, Y0 = 1 - (y + h - 3) / 512; out.quad(out.now.stain, this.at(a0, y0, d), this.at(a1, y0, d), this.at(a1, y1, d), this.at(a0, y1, d), [X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1], WHITE); }
  // Recess cut into the wall: side, sill and lintel returns plus the thing at the back.
  recess(layer, col, a0, a1, y0, y1, depth, name, shade = WHITE) {
    const c = dim(col, .82); this.cheek(layer, c, a0, -depth, 0, y0, y1, 1); this.cheek(layer, c, a1, -depth, 0, y0, y1, -1);
    this.down(layer, dim(col, .65), a0, a1, -depth, 0, y1); if (y0 < 5) this.up(layer, c, a0, a1, -depth, 0, y0);
    if (name) this.pic(name, shade, a0, a1, y0, y1, -depth);
  }
  // Wall band with openings that share one height range.
  band(layer, col, a0, a1, y0, y1, holes) {
    if (!holes.length) return this.face(layer, col, a0, a1, y0, y1);
    const h0 = holes[0].y0, h1 = holes[0].y1; this.face(layer, col, a0, a1, y0, h0); this.face(layer, col, a0, a1, h1, y1);
    let x = a0; for (const h of holes) { this.face(layer, col, x, h.a0, h0, h1); x = h.a1; } this.face(layer, col, x, a1, h0, h1);
  }
}

// ---------------------------------------------------------------- parts

const SHUTTERS = ['#aeb3b5', '#6f8fae', '#7e9f86', '#a8916c', '#b5b2a8', '#8c5147', '#5d7791'];
const deck = (r, n) => { let bag = []; return () => { if (!bag.length) { bag = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1));[bag[i], bag[j]] = [bag[j], bag[i]]; } } return bag.pop(); }; };
const nextSign = deck(rng(31), SIGNS.length), nextPanel = deck(rng(32), PANELS.length);

function signBoard(w, id, a0, a1, y0, y1, d = 0, thick = .16) {
  w.box(SURFACE.metal, tint('#77756e'), a0, a1, y0, y1, d, d + thick, 'tulr'); w.pic(id, WHITE, a0, a1, y0, y1, d + thick);
}
function acUnit(w, a, y, d = 0) {
  w.box(SURFACE.metal, tint('#c9c7bd'), a, a + .85, y, y + .58, d + .12, d + .44, 'tulr'); w.pic('ac', WHITE, a, a + .85, y, y + .58, d + .44);
  w.stain(1, a, a + .85, y - 1.3, y, d + .014);
}
function bladeSign(w, a, y, r) { // hangs out over the footpath, readable from both directions
  const W = .9 + r() * .5, H = W * .56, id = 'panel' + nextPanel(); w.box(SURFACE.metal, DARK, a - .05, a + .05, y, y + H, .12, .12 + W, 'ftu'); w.cheekPic(id, WHITE, a - .055, .12, .12 + W, y, y + H, -1); w.cheekPic(id, WHITE, a + .055, .12, .12 + W, y, y + H, 1); w.box(SURFACE.metal, DARK, a - .03, a + .03, y + H, y + H + .05, 0, .12 + W, 'lru');
}
function cable(w, a0, a1, y) { w.box(SURFACE.metal, tint('#2b2b2b'), a0, a1, y, y + .035, .02, .05, 'fu'); }
function chajja(w, col, a0, a1, y, out1 = .5, thick = .09) { w.box(SURFACE.plaster, col, a0, a1, y, y + thick, 0, out1, 'fulr'); }
function downpipe(w, a, y0, y1, col = tint('#8a7a68')) { w.box(SURFACE.metal, col, a, a + .11, y0, y1, 0, .14, 'flr'); }
function plant(w, a, d, size, y = GROUND + .05) {
  w.box(SURFACE.plaster, tint('#96513a'), a - .16, a + .16, y, y + .3, d - .16, d + .16, 'flrt');
  w.pic('leaves', WHITE, a - size / 2, a + size / 2, y + .2, y + .2 + size, d); w.cheekPic('leaves', dim(WHITE, .85), a, d - size / 2, d + size / 2, y + .2, y + .2 + size, 1); w.cheekPic('leaves', dim(WHITE, .85), a, d - size / 2, d + size / 2, y + .2, y + .2 + size, -1);
}

// Ground floor shops between a0 and a1. Returns the top of the sign band.
function shopRow(w, a0, a1, top, r, st) {
  const { layer, col, trim } = st, plinth = GROUND + st.plinth, span = a1 - a0, n = Math.max(1, Math.round(span / range(r, 3, 4.5))), bay = span / n, pier = .32;
  const head = Math.min(top - .95, plinth + 2.65), signH = Math.min(.95, top - head - .12);
  if (st.plinth > .12) { w.box(SURFACE.concrete, tint('#b5b0a4'), a0, a1, GROUND - .1, plinth, 0, .45, 'ftlr'); w.box(SURFACE.concrete, tint('#a7a297'), a0 + .4, a1 - .4, GROUND - .1, GROUND + st.plinth / 2, .45, .8, 'ftlr'); }
  w.face(layer, col, a0, a1, head, top);
  const stair = n > 2 && st.floors > 1 ? Math.floor(r() * n) : -1;
  for (let i = 0; i < n; i++) {
    const x0 = a0 + i * bay, x1 = x0 + bay, o0 = x0 + pier / 2, o1 = x1 - pier / 2;
    w.face(layer, col, x0, o0, plinth, head); w.face(layer, col, o1, x1, plinth, head);
    if (i === stair) { w.recess(layer, col, o0, o1, plinth, head, 1.2, 'stairwell'); w.pic('panel' + nextPanel(), WHITE, x0 + .3, x0 + 1.9, head + .08, head + .95, .03); if (r() < .7) w.pic('panel' + nextPanel(), WHITE, x0 + 2, Math.min(x1 - .1, x0 + 3.5), head + .08, head + .9, .03); continue; }
    const id = nextSign(), goods = SIGNS[id][7], roll = r(), shut = goods !== 'glass' && roll < .24, glass = goods === 'glass' || (st.modern && roll < .75);
    if (shut) { const c = tint(pick(r, SHUTTERS), .9); w.recess(layer, col, o0, o1, plinth, head, .16, 'shutter' + (r() < .3 ? 1 : 0), c); }
    else if (glass) { w.recess(layer, col, o0, o1, plinth, head, .35, 'front' + (r() < .5 ? 1 : 0)); }
    else {
      const depth = 1.9 + r() * .8, dark = tint('#8d8471', .55);
      w.cheek(SURFACE.plaster, dark, o0, -depth, 0, plinth, head, 1); w.cheek(SURFACE.plaster, dark, o1, -depth, 0, plinth, head, -1); w.down(SURFACE.plaster, dim(dark, .5), o0, o1, -depth, 0, head); w.up(SURFACE.ceramic, dim(WHITE, .5), o0, o1, -depth, 0, plinth);
      w.pic('in_' + goods, dim(WHITE, .9), o0, o1, plinth, head, -depth);
      w.box(SURFACE.metal, tint('#8f8d86'), o0, o1, head - .28, head, -.3, -.02, 'fu'); // rolled-up shutter
      const door = .9 + r() * .3, left = r() < .5, c0 = left ? o0 : o0 + door, c1 = left ? o1 - door : o1; // counter with a gap to enter
      if (goods !== 'food' || r() < .5) { w.box(SURFACE.ceramic, tint(pick(r, ['#7f6a55', '#8c8f8c', '#6d4d38', '#9c9886'])), c0, c1, plinth, plinth + .95, -.75, -.3, 'ftlr'); if (r() < .6) w.pic('crates', dim(WHITE, .85), c0 + .15, c0 + .8, plinth + .02, plinth + .7, -.29); }
      if (goods === 'grocery' || goods === 'bakery' || goods === 'food') for (const x of [o0 + .05, o1 - .75]) if (r() < .75) w.pic('goods', dim(WHITE, .9), x, x + .7, head - 1.25, head - .3, -.1);
    }
    const inset = r() * .12, drop = r() * .1; signBoard(w, 'sign' + id, x0 + .06 + inset, x1 - .06 - inset, head + .05, head + .05 + signH - drop, 0, .1 + r() * .14);
    if (r() < .34 && !st.modern) {
      const reach = 1 + r() * .7, y = head - .02;
      if (r() < .5) w.slopePic(r() < .5 ? 'awning' : 'awning2', WHITE, x0 + .1, x1 - .1, y, .02, y - .45, reach); else w.slope(SURFACE.sheet, tint(pick(r, ['#9aa0a0', '#4f7ba0', '#8c5040', '#6f8d78'])), x0 + .1, x1 - .1, y, .02, y - .4, reach);
      for (const x of [x0 + .15, x1 - .2]) w.box(SURFACE.metal, DARK, x, x + .05, y - .45, y - .4, 0, reach, 'ul');
    }
    if (r() < .22) { const x = x0 + .3 + r() * (bay - 1.2), d = 1 + r() * .5; w.pic('panel' + nextPanel(), WHITE, x, x + .65, GROUND + .08, GROUND + 1, d); w.box(SURFACE.metal, DARK, x, x + .65, GROUND + .08, GROUND + 1, d - .3, d - .02, 'blr'); }
    else if (r() < .16) plant(w, x0 + .5, .95, .8);
    else if (r() < .14) { w.pic('crates', WHITE, x0 + .3, x0 + .85, GROUND, GROUND + .9, .98); w.box(SURFACE.metal, tint('#6d5a4a'), x0 + .3, x0 + .85, GROUND, GROUND + .9, .5, .97, 'tlr'); }
  }
  if (r() < .6) w.box(SURFACE.plaster, trim, a0 - .02, a1 + .02, top - .1, top + .04, 0, .12, 'fulr');
  w.stain(2, a0, a1, plinth, plinth + .8, .013);
  return top;
}

// One upper storey. kind: window, balcony, strip, gallery.
function upperFloor(w, a0, a1, y0, y1, r, st, kind) {
  const { layer, col, trim } = st, span = a1 - a0, h = y1 - y0;
  if (kind === 'strip') {
    const s0 = y0 + .85, s1 = y1 - .55, n = Math.max(1, Math.round(span / 3.2)), b = span / n;
    w.face(layer, col, a0, a1, y0, s0); w.face(layer, col, a0, a1, s1, y1); w.recess(layer, col, a0 + .2, a1 - .2, s0, s1, .3); w.face(layer, col, a0, a0 + .2, s0, s1); w.face(layer, col, a1 - .2, a1, s0, s1);
    for (let i = 0; i < n; i++) { const x0 = Math.max(a0 + .2, a0 + i * b), x1 = Math.min(a1 - .2, a0 + (i + 1) * b); w.pic('strip', WHITE, x0, x1, s0, s1, -.3); if (i && st.fins) w.box(layer, trim, x0 - .09, x0 + .09, y0, y1, 0, .32, 'flr'); }
    w.box(layer, trim, a0, a1, s1, s1 + .12, 0, .6, 'fulr'); w.stain(1, a0, a1, y0, s0); return;
  }
  const n = Math.max(1, Math.round(span / st.bay)), b = span / n;
  if (kind === 'gallery') { // open corridor with a railing, common on 1980s commercial blocks
    const g0 = y0 + .02, g1 = y1 - .45, depth = 1.5; w.face(layer, col, a0, a1, g1, y1);
    w.up(SURFACE.concrete, dim(GREY, .8), a0, a1, -depth, 0, g0); w.down(layer, dim(col, .55), a0, a1, -depth, 0, g1); w.cheek(layer, dim(col, .7), a0, -depth, 0, g0, g1, 1); w.cheek(layer, dim(col, .7), a1, -depth, 0, g0, g1, -1);
    w.face(layer, dim(col, .72), a0, a1, g0, g1, -depth);
    for (let i = 0; i < n; i++) { const x = a0 + i * b; if (r() < .5) w.pic('door', dim(WHITE, .7), x + b * .3, x + b * .3 + .95, g0, g0 + 2.1, -depth + .02); else w.pic(r() < .5 ? 'shutter0' : 'front1', dim(WHITE, .65), x + .25, x + b - .3, g0, g0 + 2.2, -depth + .02); w.box(layer, trim, x - (i ? .14 : 0), x + .14, g0, g1, -.28, .02, 'flr'); if (!st.tiled && r() < .5) w.pic('panel' + nextPanel(), WHITE, x + .2, x + Math.min(b - .15, 2), g1 - .1, g1 + .62, .05); }
    w.box(layer, col, a0, a1, g0 - .12, g0 + .3, -.12, .05, 'fbt'); w.pic(st.rail, WHITE, a0, a1, g0 + .3, g0 + 1.05, 0); w.picBack(st.rail, WHITE, a0, a1, g0 + .3, g0 + 1.05, -.01); return;
  }
  const holes = [], wh = st.winH, ww = Math.min(st.winW, b - .5), s0 = y0 + (h - wh) * .52;
  const balcony = i => kind === 'balcony' && (i + st.phase) % 2 === 0;
  const doorHole = kind === 'balcony';
  for (let i = 0; i < n; i++) { const c = a0 + (i + .5) * b, wide = balcony(i) ? Math.min(b - .5, 2.1) : ww; holes.push({ a0: c - wide / 2, a1: c + wide / 2, y0: s0, y1: s0 + wh, door: balcony(i) }); }
  w.band(layer, col, a0, a1, y0, y1, holes);
  holes.forEach((q, i) => {
    w.recess(layer, col, q.a0, q.a1, q.y0, q.y1, .2, q.door ? 'slider' : st.win, dim(WHITE, .85 + r() * .15));
    if (q.door) {
      const b0 = a0 + i * b + .12, b1 = b0 + b - .24, D = st.balconyD; w.pic('slider', dim(WHITE, .8), q.a0, q.a1, y0 + .1, q.y0 + .02, .012);
      w.box(layer, trim, b0, b1, y0 - .1, y0 + .08, 0, D, 'ftulr');
      if (st.solidRail) w.box(layer, st.accent, b0, b1, y0 + .08, y0 + .95, D - .1, D, 'fbtlr'); else w.pic(st.rail, WHITE, b0, b1, y0 + .08, y0 + 1.05, D - .03), w.picBack(st.rail, WHITE, b0, b1, y0 + .08, y0 + 1.05, D - .04);
      for (const [x, s] of [[b0, -1], [b1, 1]]) if (st.solidRail) w.cheek(layer, st.accent, x, 0, D, y0 + .08, y0 + .95, s); else { w.cheekPic(st.rail, WHITE, x, 0, D, y0 + .08, y0 + 1.05, s); w.cheekPic(st.rail, WHITE, x, 0, D, y0 + .08, y0 + 1.05, -s); }
      if (r() < .3) w.pic('laundry', WHITE, b0 + .2, b1 - .3, y0 + 1, y0 + 2.05, D * .6); else if (r() < .3) plant(w, b0 + .4, D - .3, .6, y0 + .1);
      w.stain(1, b0, b1, y0 - .5, y0 - .1, D + .012);
    } else {
      if (st.chajja) chajja(w, trim, q.a0 - .18, q.a1 + .18, q.y1 + .06, st.chajja);
      if (st.sill) w.box(layer, trim, q.a0 - .08, q.a1 + .08, q.y0 - .09, q.y0, 0, .1, 'fulr');
      w.stain(1, q.a0 - .1, q.a1 + .1, y0, q.y0 - .05); if (r() < st.ac) acUnit(w, q.a0 + r() * Math.max(.05, ww - .9), y0 + .05);
    }
  });
  if (st.band) w.box(layer, trim, a0, a1, y1 - .12, y1 + .03, 0, .14, 'fulr');
}

// Reflective glass front in a clad frame.
function glassFront(w, a0, a1, y0, y1, r, st) {
  const edge = .5 + r() * .8, n = Math.max(1, Math.round((a1 - a0 - edge * 2) / 4)), g0 = a0 + edge, g1 = a1 - edge, b = (g1 - g0) / n, top = y1 - st.crown, rows = Math.max(1, Math.round((top - y0) / 3.6)), hh = (top - y0) / rows;
  w.box(SURFACE.panels, st.cladding, a0, g0, y0, y1, 0, .35, 'flr'); w.box(SURFACE.panels, st.cladding, g1, a1, y0, y1, 0, .35, 'flr'); w.box(SURFACE.panels, st.cladding, a0, a1, top, y1, 0, .35, 'fult'); w.box(SURFACE.panels, st.cladding, g0, g1, y0 - .35, y0, 0, .35, 'fu');
  for (let k = 0; k < rows; k++) for (let i = 0; i < n; i++) w.pic(st.glass, dim(WHITE, .85 + r() * .15), g0 + i * b, g0 + (i + 1) * b, y0 + k * hh, y0 + (k + 1) * hh, .04);
  for (let i = 1; i < n; i++) if (st.fins) w.box(SURFACE.metal, tint('#9da2a4'), g0 + i * b - .05, g0 + i * b + .05, y0, top, .04, .24, 'flr');
  if (r() < .6) { const W = Math.min(g1 - g0, 6.4); signBoard(w, 'sign' + st.mainSign, (a0 + a1 - W) / 2, (a0 + a1 + W) / 2, top + .12, Math.min(y1 - .08, top + .12 + W / 6.4), .35, .12); }
  if (r() < .35 && y1 - y0 > 6) w.pic('banner', WHITE, g0 + .3, g0 + Math.min(g1 - g0 - .3, 5.6), y0 + .8, y0 + 3.6, .1);
}

function sideWall(w, y1, r, st, windows, y0 = GROUND) {
  const L = w.len, floorY = f => f ? st.ground + (f - 1) * st.floorH : GROUND + .2;
  w.face(st.sideLayer, st.sideCol, 0, L, y0, y1);
  for (let a = 0; a < L - 1; a += 7) w.stain(0, a, Math.min(L, a + 7), y1 - range(r, 2.5, 6), y1);
  w.stain(2, 0, L, GROUND, GROUND + 1.6);
  if (L > 6) downpipe(w, .5 + r() * (L - 1.5), GROUND, y1);
  if (!windows) return;
  for (let k = 0; k < L * y1 / 45; k++) { const s = range(r, 2, 5), x = r() * Math.max(.1, L - s), y = GROUND + r() * Math.max(.1, y1 - s - .2); w.stain(3, x, Math.min(L, x + s), y, Math.min(y1, y + s), .01); }
  const n = Math.max(1, Math.floor(L / 3)), b = L / n, bath = Math.floor(r() * n), tall = y1 > 6.5 && L > 7;
  // A painted advert or flex board takes some bays, the rest are windows.
  let ad = null;
  if (tall && r() < .62) {
    const kind = r(), slim = kind < .25, W = Math.min(L - 2.4, slim ? 2.7 : range(r, 4.4, 5.8)), H = slim ? W * 1.9 : W * (kind < .72 ? .5 : .56), left = r() < .5, x = left ? .5 : L - W - .5, y = Math.max(2.6, y1 - 1 - H - r() * 1.5);
    if (y + H < y1 - .2) { ad = [x - .3, x + W + .3, y - .35, y + H + .3]; if (kind < .72) w.pic(slim ? 'mural2' : r() < .5 ? 'mural0' : 'mural1', dim(WHITE, .92), x, x + W, y, y + H, .009); else signBoard(w, r() < .3 ? 'banner' : 'panel' + nextPanel(), x, x + W, y, y + H, .1, .1); w.stain(0, x, x + W, y - .4, y + H, kind < .72 ? .014 : .215); }
  }
  const free = (x0, x1, y0, y1) => !ad || x1 < ad[0] || x0 > ad[1] || y1 < ad[2] || y0 > ad[3];
  for (let f = 0; f < st.floors; f++) {
    const base = floorY(f), y = base + .95;
    if (f && st.sideLayer !== SURFACE.laterite) { const cut = ad && ad[2] < base + .1 && ad[3] > base - .2; for (const [x0, x1] of cut ? [[0, ad[0]], [ad[1], L]] : [[0, L]]) if (x1 - x0 > .1) w.box(st.sideLayer, dim(st.sideCol, .93), x0, x1, base - .16, base + .04, 0, .07, 'fulr'); for (let a = 0; a < L - 1; a += 8) if (r() < .6) w.stain(0, a, Math.min(L, a + 8), base - 1.2, base - .16); }
    if (y + 1.4 > y1) continue;
    for (let i = 0; i < n; i++) {
      const c = (i + .5) * b; if (!free(c - .9, c + .9, y - .3, y + 1.6)) continue;
      if (i === bath) { w.pic('vent', WHITE, c - .32, c + .32, y + .6, y + 1.24, .02); w.box(st.sideLayer, st.trim, c - .42, c + .42, y + 1.26, y + 1.33, 0, .22, 'fulr'); w.box(SURFACE.metal, tint('#8a7a68'), c + .1, c + .75, base + .3, base + .38, 0, .12, 'fu'); w.stain(1, c - .3, c + .8, base - 1, base + .3); continue; }
      if (r() < .1) continue;
      w.box(st.sideLayer, st.trim, c - .72, c + .72, y - .06, y + 1.31, 0, .05, 'flr'); w.pic(st.win, dim(WHITE, .85), c - .65, c + .65, y, y + 1.25, .055); chajja(w, st.trim, c - .85, c + .85, y + 1.32, .5); w.stain(1, c - .8, c + .8, y - 1.3, y - .06);
      if (r() < .2) acUnit(w, c - .4, y - .8);
    }
  }
  if (n > 1) { const x = (bath + .5) * b + .72; downpipe(w, x, GROUND, y1 + .3, tint('#a39a8a')); downpipe(w, x + .2, GROUND, y1 - .4, tint('#6f655a')); }
}

// ---------------------------------------------------------------- whole buildings

const area = pts => pts.reduce((t, p, i) => { const q = pts[(i + 1) % pts.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const outward = pts => area(pts) > 0 ? [...pts].reverse() : pts; // edges then run left to right seen from outside
const inside = (pts, x, z) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };

function flatRoof(pts, y, col, layer = SURFACE.concrete) {
  const flat = pts.map(p => new THREE.Vector2(p[0], p[1]));
  for (const t of THREE.ShapeUtils.triangulateShape(flat, [])) {
    let [A, B, C] = t.map(i => [pts[i][0], y, pts[i][1]]); if ((B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]) < 0) [B, C] = [C, B];
    const uv = p => [layer * 1000 + 500 + p[0] % 200, p[2]]; out.tri(out.now.surface, A, B, C, uv(A), uv(B), uv(C), col);
  }
}
function waterTank(w, a, d, y, r) {
  const R = .55 + r() * .25, h = 1.2 + r() * .5, col = tint(r() < .75 ? '#26282a' : '#c9cccb'), c = w.at(a, 0, d), n = 9, base = y + .5 + r() * .8;
  w.box(SURFACE.concrete, GREY, a - R, a + R, y, base, d - R, d + R, 'fblr'); w.up(SURFACE.concrete, GREY, a - R, a + R, d - R, d + R, base);
  for (let i = 0; i < n; i++) {
    const p = k => [c[0] + Math.sin(k / n * Math.PI * 2) * R, c[2] + Math.cos(k / n * Math.PI * 2) * R], q = k => [c[0] + Math.sin(k / n * Math.PI * 2) * R * .35, c[2] + Math.cos(k / n * Math.PI * 2) * R * .35], [x0, z0] = p(i), [x1, z1] = p(i + 1), [a0, b0] = q(i), [a1, b1] = q(i + 1);
    out.surfQuad(SURFACE.metal, col, [x0, base, z0], [x1, base, z1], [x1, base + h, z1], [x0, base + h, z0], .4, h);
    out.surfQuad(SURFACE.metal, col, [x0, base + h, z0], [x1, base + h, z1], [a1, base + h + .28, b1], [a0, base + h + .28, b0], .4, .5);
  }
}
// Solar water heater, outdoor units and pipes. They have their own dice, so the rest of the street stays as it was.
function roofPlant(w, y, fits) {
  const r = rng(1 + Math.floor(Math.abs(w.o[0] * 73 + w.o[1] * 179 + w.len * 31)) % 1e6), spot = m => { for (let k = 0; k < 8; k++) { const a = r() * w.len, d = -1.2 - r() * 10; if (fits(a, d, m)) return [a, d]; } return null; }; let q;
  if (r() < .45 && (q = spot(1.3))) {
    const [a, d] = q; w.slope(SURFACE.panels, tint('#1b2a3f'), a - 1, a + 1, y + 1.35, d - .7, y + .35, d + .8, GREY); w.box(SURFACE.metal, tint('#d5d8d8'), a - 1.1, a + 1.1, y + 1.3, y + 1.72, d - 1.1, d - .7, 'fbtulr');
    for (const x of [a - .95, a + .9]) { w.box(SURFACE.metal, GREY, x, x + .05, y, y + 1.35, d - .95, d - .9, 'fblr'); w.box(SURFACE.metal, GREY, x, x + .05, y, y + .38, d + .72, d + .77, 'fblr'); }
  }
  for (let i = 0, n = Math.floor(r() * 3); i < n; i++) if ((q = spot(.6))) { const [a, d] = q; w.box(SURFACE.metal, tint('#c9c7bd'), a - .42, a + .42, y + .15, y + .85, d - .17, d + .17, 'btulr'); w.pic('ac', WHITE, a - .42, a + .42, y + .15, y + .85, d + .17); }
  for (let i = 0; i < 2; i++) if ((q = spot(.2))) { const [a, d] = q, col = tint(r() < .5 ? '#d9d8d2' : '#6f655a'); if (d < -1.5) { w.box(SURFACE.metal, col, a, a + .06, y + .12, y + .18, d, -.14, 'tlr'); w.box(SURFACE.metal, col, a, a + .06, y, y + 1.1 + r() * .8, d - .06, d, 'fblr'); } }
}
function roofClutter(w, pts, y, r, st) {
  const fits = (a, d, m) => [[-m, -m], [m, -m], [m, m], [-m, m]].every(([i, j]) => { const p = w.at(a + i, 0, d + j); return inside(pts, p[0], p[2]); });
  const spot = m => { for (let k = 0; k < 12; k++) { const a = r() * w.len, d = -1.5 - r() * 11; if (fits(a, d, m)) return [a, d]; } return null; };
  let q = r() < .75 && spot(1.7); if (q) { const [a, d] = q; w.box(SURFACE.plaster, st.sideCol, a - 1.6, a + 1.6, y, y + 2.4, d - 1.6, d + 1.6, 'fblr'); w.box(SURFACE.concrete, GREY, a - 1.85, a + 1.85, y + 2.4, y + 2.55, d - 1.85, d + 1.85, 'fblrtu'); if (r() < .5) waterTank(w, a, d, y + 2.5, r); }
  for (let i = 0, n = 1 + Math.floor(r() * 3); i < n; i++) if ((q = spot(.9))) waterTank(w, q[0], q[1], y, r);
  if (r() < .5 && (q = spot(.4))) { const [a, d] = q, h = 3 + r() * 3; w.box(SURFACE.metal, GREY, a, a + .06, y, y + h, d, d + .06, 'fblr'); for (let k = 0; k < 3; k++) w.box(SURFACE.metal, GREY, a - .5 + k * .1, a + .55 - k * .1, y + h - .2 - k * .35, y + h - .16 - k * .35, d, d + .04, 'fbu'); }
  roofPlant(w, y, fits);
}
// Sheet roof on posts over the terrace, seen on many Mangaluru blocks after leaks begin.
// It covers the largest rectangle behind the front that lies on the building, with posts on both eaves and under the ridge, so nothing hangs in the air.
function terraceShed(w, pts, y, r) {
  const col = tint(pick(r, ['#8b9698', '#4c7898', '#9a4d3c', '#7d8f7f'])), h = 2.3 + r() * .5, all = pts.map(([x, z]) => [(x - w.o[0]) * w.rx + (z - w.o[1]) * w.rz, -(x - w.o[0]) * w.nx - (z - w.o[1]) * w.nz]), rear = all.filter(q => q[1] > 1);
  if (rear.length !== 2) return; const depth = Math.min(rear[0][1], rear[1][1]), x0 = Math.max(0, Math.min(rear[0][0], rear[1][0])), x1 = Math.min(w.len, Math.max(rear[0][0], rear[1][0])), L = x1 - x0; if (depth < 3 || L < 3) return;
  w.slope(SURFACE.sheet, col, x0 - .35, x1 + .35, y + h + 1.2, -depth / 2, y + h, .5); // front pitch
  const A = w.at(x1 + .35, y + h, -depth - .3), B = w.at(x0 - .35, y + h, -depth - .3), C = w.at(x0 - .35, y + h + 1.2, -depth / 2), D = w.at(x1 + .35, y + h + 1.2, -depth / 2); out.surfQuad(SURFACE.sheet, col, A, B, C, D, L, depth / 2); out.surfQuad(SURFACE.sheet, dim(col, .5), B, A, D, C, L, depth / 2);
  for (const [d, up] of [[-.25, .1], [-depth / 2, 1.15], [-depth + .17, .1]]) { w.box(SURFACE.metal, DARK, x0 - .2, x1 + .2, y + h + up - .1, y + h + up, d - .01, d + .09, 'fbulr'); for (let i = 0, n = Math.max(2, Math.round(L / 3.5)); i <= n; i++) { const x = x0 + .1 + i * (L - .28) / n; w.box(SURFACE.metal, DARK, x, x + .08, y, y + h + up, d, d + .08, 'fblr'); } }
  for (const x of [x0 + .1, x1 - .18]) { for (const [d0, d1, h0, h1] of [[-depth / 2, .45, 1.17, 0], [-depth / 2, -depth - .25, 1.17, 0]]) { const p = [w.at(x, y + h + h0 - .12, d0), w.at(x, y + h + h1 - .12, d1), w.at(x, y + h + h1, d1), w.at(x, y + h + h0, d0)]; out.surfQuad(SURFACE.metal, DARK, ...p, depth / 2, .12); out.surfQuad(SURFACE.metal, DARK, p[1], p[0], p[3], p[2], depth / 2, .12); } }
}
function parapet(w, y, r, st, height) {
  const { layer, trim } = st; w.box(layer, trim, -.03, w.len + .03, y + height, y + height + .1, -.2, .07, 'ftulrb'); w.box(layer, st.sideCol, 0, w.len, y, y + height, -.13, 0, 'b');
}

function makeStyle(r, type, floors) {
  const paint = pick(r, PAINTS), k = .92 + r() * .14, col = tint(paint, k), trim = tint(pick(r, TRIMS), .85), side = r();
  const st = { type, floors, layer: SURFACE.plaster, col, trim: r() < .4 ? dim(col, .82) : trim, accent: tint(pick(r, PAINTS), .85), sideLayer: SURFACE.plaster, sideCol: dim(col, .9), win: 'win' + Math.floor(r() * 8), winW: range(r, 1.3, 1.9), winH: range(r, 1.2, 1.5), bay: range(r, 2.7, 3.7), chajja: r() < .8 ? range(r, .4, .65) : 0, sill: r() < .5, band: r() < .55, ac: .28, rail: 'rail' + Math.floor(r() * 3), phase: r() < .5 ? 0 : 1, solidRail: r() < .4, balconyD: range(r, .9, 1.3), ground: GROUND + range(r, 3.6, 4.1), floorH: range(r, 3, 3.35), plinth: pick(r, [.1, .3, .45]), fins: r() < .6, crown: 1.3, glass: 'curtain' + Math.floor(r() * 3), cladding: tint(pick(r, CLADDING), .85), mainSign: nextSign(), modern: false };
  if (side < .07) { st.sideLayer = SURFACE.laterite; st.sideCol = dim(WHITE, .85); } else if (side < .2) { st.sideLayer = SURFACE.concrete; st.sideCol = tint('#c4c0b6', .8); }
  if (type === 'glass') Object.assign(st, { modern: true, plinth: .3, trim: st.cladding, ground: GROUND + 4.2, floorH: 3.6 });
  if (type === 'office') Object.assign(st, { floorH: 3.5, plinth: .45, modern: r() < .5, ac: .1 });
  if (type === 'raw') Object.assign(st, { layer: SURFACE.laterite, col: dim(WHITE, .9), trim: tint('#b9b5aa', .8), sideLayer: SURFACE.laterite, sideCol: dim(WHITE, .85), ground: GROUND + 3.5, floorH: 3.1 });
  return st;
}

function upperFloors(w, a0, a1, y1, r, st) {
  const { type, floors, ground, floorH } = st;
  if (floors < 2) return;
  if (type === 'glass') return glassFront(w, a0, a1, ground, y1, r, st);
  const special = type === 'apartment' ? 'balcony' : type === 'office' ? 'strip' : r() < .3 ? 'gallery' : 'window';
  for (let f = 1; f < floors; f++) { const y = ground + (f - 1) * floorH, kind = special === 'gallery' && f % 2 === 0 && r() < .4 ? 'window' : special; upperFloor(w, a0, a1, y, y + floorH, r, st, kind); }
  if (type === 'plaster' || type === 'office') for (let i = 0, n = r() * 4.4 | 0; i < n; i++) { const pw = 1.7 + r() * 1.3, x = a0 + .3 + r() * Math.max(.1, a1 - a0 - pw - .6), y = ground + (r() * (floors - 1) | 0) * floorH + .02; if (x + pw < a1) signBoard(w, 'panel' + nextPanel(), x, x + pw, y, y + pw * .5, .62, .08); }
  for (let k = 0; k < 2; k++) if (type !== 'apartment' && r() < .4) bladeSign(w, a0 + .4 + r() * (a1 - a0 - .8), ground + .1 + r() * Math.max(.2, (floors - 2) * floorH), r);
  cable(w, a0, a1, ground + .15 + r() * .3); if (r() < .5) { const x = a0 + r() * (a1 - a0); w.box(SURFACE.metal, tint('#2b2b2b'), x, x + .04, ground, y1 - .2, .02, .06, 'flr'); }
  if (type === 'plaster' && r() < .4) { const W = Math.min(a1 - a0 - .6, 6); signBoard(w, 'sign' + nextSign(), a0 + .3, a0 + .3 + W, y1 - .95, y1 - .95 + W / 6.6, 0, .12); }
}

// Unfinished frame: concrete columns and slabs, some bays filled with laterite, rods sticking out.
function rawFront(w, a0, a1, y1, r, st) {
  const n = Math.max(2, Math.round((a1 - a0) / 3.6)), b = (a1 - a0) / n;
  for (let f = 0; f < st.floors; f++) {
    const y = f ? st.ground + (f - 1) * st.floorH : GROUND, top = f === st.floors - 1 ? y1 : st.ground + f * st.floorH;
    for (let i = 0; i < n; i++) {
      const x0 = a0 + i * b, x1 = x0 + b, roll = r();
      if (roll < .45) { const q = { a0: x0 + b * .25, a1: x1 - b * .25, y0: y + 1, y1: y + 2.3 }; w.band(SURFACE.laterite, st.col, x0, x1, y, top, [q]); w.recess(SURFACE.laterite, st.col, q.a0, q.a1, q.y0, q.y1, .25, 'void'); w.box(SURFACE.concrete, st.trim, q.a0 - .2, q.a1 + .2, q.y1, q.y1 + .14, 0, .05, 'fulr'); }
      else if (roll < .55) w.face(SURFACE.laterite, st.col, x0, x1, y, top);
      else w.recess(SURFACE.concrete, dim(GREY, .7), x0, x1, y, top - .15, 2.4, roll < .7 ? 'tarp' : 'void', dim(WHITE, .8)), w.face(SURFACE.concrete, st.trim, x0, x1, top - .15, top);
    }
    w.box(SURFACE.concrete, st.trim, a0 - .1, a1 + .1, top - .18, top, 0, .22, 'ftulr');
  }
  for (let i = 0; i <= n; i++) { const x = Math.min(a1 - .15, Math.max(a0 + .15, a0 + i * b)); w.box(SURFACE.concrete, st.trim, x - .16, x + .16, GROUND, y1, 0, .1, 'flr'); for (const k of [-.1, .07]) w.box(SURFACE.metal, tint('#6e4128'), x + k, x + k + .03, y1, y1 + .7 + r() * .4, -.1, -.07, 'fblr'); }
}

// Street fronts of the flat-roofed buildings, for the festival lights: { a, b, top, ground }.
export const FACADES = [];

// Any flat-roofed building on a polygon. fronts: indexes of edges that get full detail.
function blockBuilding(pts, fronts, sides, type, floors, r, { clutter = true, noShops = false } = {}) {
  const st = makeStyle(r, type, floors), base = st.ground + (floors - 1) * st.floorH, top = base + (type === 'raw' ? 0 : range(r, .75, 1.1)), mainEdge = fronts[0];
  pts.forEach((p, i) => {
    const w = new Wall(p, pts[(i + 1) % pts.length]); if (w.len < .05) return;
    if (!fronts.includes(i)) { sideWall(w, top, r, st, sides.includes(i)); if (type !== 'raw') parapet(w, base, r, st, top - base); return; }
    if (type === 'raw') return rawFront(w, 0, w.len, base, r, st);
    if (type !== 'glass') FACADES.push({ a: p, b: pts[(i + 1) % pts.length], top, ground: st.ground });
    // Long fronts are split into separately painted units, as on real subdivided blocks.
    const units = Math.max(1, Math.round(w.len / 19)), len = w.len / units;
    for (let k = 0; k < units; k++) {
      const unit = k && type !== 'glass' ? { ...st, col: r() < .5 ? st.col : tint(pick(r, PAINTS), .88), win: 'win' + Math.floor(r() * 8), chajja: range(r, .35, .65), bay: range(r, 2.7, 3.7) } : st, a0 = k * len, a1 = a0 + len;
      if (noShops) upperFloor(w, a0, a1, GROUND, st.ground, r, unit, 'window'); else shopRow(w, a0, a1, st.ground, r, unit);
      upperFloors(w, a0, a1, top, r, unit);
      if (type !== 'glass') { w.face(unit.layer, unit.col, a0, a1, base, top); for (let a = a0; a < a1 - .5; a += 6) w.stain(0, a, Math.min(a1, a + 6), top - range(r, 1.4, 3), top - .02); }
      if (units > 1) w.box(unit.layer, unit.trim, a0 - (k ? .16 : 0), a0 + .16, GROUND, top, 0, .16, 'flr');
    }
    downpipe(w, w.len - .3, GROUND + .3, top); if (r() < .5) w.pic('meter', WHITE, .02, .3, GROUND + 1.2, GROUND + 1.7, .02);
    parapet(w, base, r, st, top - base);
  });
  flatRoof(pts, base, tint('#8f8b80'));
  const w = new Wall(pts[mainEdge], pts[(mainEdge + 1) % pts.length]);
  if (type !== 'raw' && clutter) { if (type === 'plaster' && pts.length === 4 && r() < .3) terraceShed(w, pts, base, r); else roofClutter(w, pts, base, r, st); }
  return top;
}

// Old Mangalore-tiled shop house on a rectangle: front eave towards the road.
function tiledHouse(pts, r, floors) {
  const w = new Wall(pts[0], pts[1]), depth = Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]), L = w.len, st = makeStyle(r, 'plaster', floors);
  st.ground = GROUND + 3.3; st.floorH = 2.9; st.win = pick(r, ['win0', 'win5']); st.winW = 1.15; st.winH = 1.3; st.chajja = 0; st.bay = 2.4; st.plinth = .45; st.band = false; st.tiled = true; st.rail = 'rail0'; st.ac = .04;
  if (r() < .25) { st.sideLayer = SURFACE.laterite; st.sideCol = dim(WHITE, .85); }
  const eave = st.ground + (floors - 1) * st.floorH, pitch = .52 + r() * .12, rise = depth / 2 * pitch, over = .75, roofCol = dim(WHITE, .75 + r() * .3), wood = tint('#4a3323');
  shopRow(w, 0, L, st.ground, r, st);
  for (let f = 1; f < floors; f++) upperFloor(w, 0, L, st.ground + (f - 1) * st.floorH, st.ground + f * st.floorH, r, st, f === 1 && r() < .35 ? 'gallery' : 'window');
  if (floors > 1) { w.slope(SURFACE.tiles, roofCol, -.2, L + .2, st.ground + .55, .02, st.ground - .1, 1.25, dim(wood, .8)); w.box(SURFACE.metal, wood, -.2, L + .2, st.ground - .2, st.ground - .08, 1.18, 1.25, 'fulr'); }
  const back = new Wall(pts[2], pts[3]); sideWall(back, eave, r, st, false);
  [new Wall(pts[1], pts[2]), new Wall(pts[3], pts[0])].forEach(g => {
    sideWall(g, eave, r, st, true); const m = g.len / 2, o = st.sideLayer * 1000 + 500;
    out.tri(out.now.surface, g.at(0, eave), g.at(g.len, eave), g.at(m, eave + rise), [o, eave], [o + g.len, eave], [o + m, eave + rise], st.sideCol); g.pic('vent', WHITE, m - .35, m + .35, eave + rise * .3, eave + rise * .3 + .7, .03);
  });
  const drop = over * pitch;
  w.slope(SURFACE.tiles, roofCol, -.5, L + .5, eave + rise + .12, -depth / 2, eave - drop + .12, over, dim(wood, .8)); back.slope(SURFACE.tiles, roofCol, -.5, L + .5, eave + rise + .12, -depth / 2, eave - drop + .12, over, dim(wood, .8));
  w.box(SURFACE.metal, wood, -.5, L + .5, eave - drop - .06, eave - drop + .11, over - .06, over + .01, 'fulr'); w.box(SURFACE.tiles, dim(roofCol, .8), -.5, L + .5, eave + rise + .06, eave + rise + .24, -depth / 2 - .14, -depth / 2 + .14, 'fbtlr');
  for (const x of [-.5, L + .44]) for (const s of [0, 1]) { // barge boards on the gable ends
    const f = s ? back : w, a = s ? L - x - .06 : x; out.surfQuad(SURFACE.metal, wood, f.at(a, eave - drop - .06, over), f.at(a + .06, eave - drop - .06, over), f.at(a + .06, eave + rise - .06, -depth / 2), f.at(a, eave + rise - .06, -depth / 2), .1, 3);
  }
}

// Low bakery and stall row under one corrugated roof.
function shedRow(pts, r) {
  const w = new Wall(pts[0], pts[1]), depth = Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]), st = makeStyle(r, 'plaster', 1), top = GROUND + 3.4, col = tint(pick(r, ['#9da3a2', '#a3583f', '#5b86a5', '#7f8a80']), .9);
  st.plinth = .15; st.ground = top; shopRow(w, 0, w.len, top, r, st);
  for (const i of [1, 2, 3]) sideWall(new Wall(pts[i], pts[(i + 1) % 4]), top - (i === 2 ? .8 : 0), r, st, false);
  w.slope(SURFACE.sheet, col, -.3, w.len + .3, top + .35, 1.5, top - .5, -depth - .4, null); // falls to the rear, so its underside faces the road
  const A = w.at(-.3, top + .35, 1.5), B = w.at(w.len + .3, top + .35, 1.5), C = w.at(w.len + .3, top - .5, -depth - .4), D = w.at(-.3, top - .5, -depth - .4);
  out.surfQuad(SURFACE.sheet, col, A, B, C, D, w.len, depth); out.surfQuad(SURFACE.sheet, dim(col, .45), D, C, B, A, w.len, depth);
  w.box(SURFACE.metal, col, -.3, w.len + .3, top + .16, top + .36, 1.46, 1.5, 'fblr');
  for (let i = 0, n = Math.max(1, Math.round(w.len / 4)); i <= n; i++) { const x = .05 + i * (w.len - .18) / n; w.box(SURFACE.metal, DARK, x, x + .08, GROUND, top + .25, 1.36, 1.44, 'fblr'); }
}

// Apartment tower behind the frontage: textured storeys, real balcony stacks, ledges, tanks.
function farBlock(pts, floors, r, near = true) { // far towers keep only the painted balconies
  const st = makeStyle(r, 'plaster', floors), fh = 3.1, h = GROUND + floors * fh, office = r() < .1, name = office ? 'far1' : pick(r, ['far0', 'far2', 'far2', 'far3']), flank = office ? 'far1' : 'far2';
  const wall = tint(pick(r, HOMES), .94), second = r() < .5 ? dim(wall, .84) : tint(pick(r, ['#c9a98a', '#b98d74', '#a9b7a4', '#a8b4bb', '#d9c9a3']), .9), solid = r() < .5, reach = range(r, 1, 1.4);
  st.sideCol = wall; st.trim = second;
  pts.forEach((p, i) => {
    const w = new Wall(p, pts[(i + 1) % pts.length]); if (w.len < 1) return; const n = Math.max(1, Math.round(w.len / 6.4)), b = w.len / n, main = i % 2 === 0;
    for (let f = 0; f < floors; f += 2) { const rows = Math.min(2, floors - f); for (let k = 0; k < n; k++) w.pic(main ? name : flank, k % 2 && main ? second : wall, k * b, (k + 1) * b, GROUND + f * fh, GROUND + (f + rows) * fh); }
    if (!office && near) for (let k = 0; k < n; k++) {
      if (!main && (k % 2 || floors > 7)) continue; const x0 = (k + .06) * b, x1 = x0 + b * .56;
      for (let f = 1; f < floors; f++) {
        const y = GROUND + f * fh; w.box(SURFACE.plaster, dim(wall, .95), x0, x1, y - .12, y + (solid ? .95 : .12), 0, reach, 'fulr');
        if (!solid) { w.pic(st.rail, WHITE, x0, x1, y + .12, y + 1.05, reach); w.cheekPic(st.rail, WHITE, x0, 0, reach, y + .12, y + 1.05, -1); w.cheekPic(st.rail, WHITE, x1, 0, reach, y + .12, y + 1.05, 1); }
        if (r() < .14) w.pic('laundry', WHITE, x0 + .2, x1 - .3, y + 1, y + 2, reach * .5);
      }
      w.box(SURFACE.plaster, second, x1 + .1, x1 + .45, GROUND, h + .5, 0, .5, 'flr');
    }
    w.box(SURFACE.plaster, wall, -.1, w.len + .1, h - .1, h + 1, -.2, .3, 'fbtulr'); w.box(SURFACE.plaster, second, -.12, w.len + .12, h + .95, h + 1.08, -.24, .36, 'fbtulr');
    for (let a = 0; a < w.len - 2; a += 9) { w.stain(0, a, Math.min(w.len, a + 9), h - 9, h - .1, .02); w.stain(0, a, Math.min(w.len, a + 9), h - .1, h + .95, .315); }
  });
  flatRoof(pts, h, tint('#8f8b80'));
  const w = new Wall(pts[0], pts[1]), depth = Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]);
  if (pts.length === 4 && w.len > 9 && depth > 9) { // lift room with its tanks
    const a = w.len * range(r, .3, .6), d = -depth / 2; w.box(SURFACE.plaster, wall, a - 2.4, a + 2.4, h, h + 3.4, d - 2, d + 2, 'fblr'); w.box(SURFACE.concrete, GREY, a - 2.7, a + 2.7, h + 3.4, h + 3.6, d - 2.3, d + 2.3, 'fblrtu'); waterTank(w, a - 1, d, h + 3.5, r); waterTank(w, a + 1.1, d, h + 3.5, r);
  }
  roofClutter(w, pts, h, r, st);
  return h;
}

// Low house of the lanes behind the road: plaster or laterite walls, tiled gable or flat roof.
function smallHouse(pts, r, near = true) {
  const w = new Wall(pts[0], pts[1]), L = w.len, depth = Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]), floors = r() < .45 ? 2 : 1, eave = GROUND + floors * 3, tiled = r() < .72, lat = r() < .15;
  const layer = lat ? SURFACE.laterite : SURFACE.plaster, col = lat ? dim(WHITE, .9) : tint(pick(r, HOMES), .9), win = r() < .5 ? 'win0' : 'win5', rise = depth / 2 * .55, roofCol = dim(WHITE, .75 + r() * .35), back = new Wall(pts[2], pts[3]);
  pts.forEach((p, i) => {
    const e = new Wall(p, pts[(i + 1) % 4]), n = Math.max(1, Math.round(e.len / 3.6)), b = e.len / n; e.face(layer, col, 0, e.len, GROUND, eave + (tiled ? 0 : .8)); if (near) { e.stain(2, 0, e.len, GROUND, 1.3); e.stain(0, 0, e.len, eave - 1.6, eave + (tiled ? 0 : .8)); }
    for (let f = 0; f < floors; f++) for (let k = 0; k < n; k++) { const c = (k + .5) * b, y = GROUND + f * 3 + .95; if (i === 0 && !f && k === (n >> 1)) e.pic('doorplain', WHITE, c - .55, c + .55, GROUND, GROUND + 2.15, .02); else { e.pic(win, dim(WHITE, .85), c - .6, c + .6, y, y + 1.2, .02); if (near && (!tiled || f < floors - 1)) chajja(e, col, c - .8, c + .8, y + 1.25, .45); } }
    if (tiled && i % 2) { const o = layer * 1000 + 500, m = e.len / 2; out.tri(out.now.surface, e.at(0, eave), e.at(e.len, eave), e.at(m, eave + rise), [o, eave], [o + e.len, eave], [o + m, eave + rise], col); }
  });
  if (tiled) for (const e of [w, back]) e.slope(SURFACE.tiles, roofCol, -.5, L + .5, eave + rise + .08, -depth / 2, eave - .3, .7, dim(tint('#4a3323'), .8));
  else { flatRoof(pts, eave, tint('#99958a')); for (const e of pts.map((p, i) => new Wall(p, pts[(i + 1) % 4]))) e.box(layer, col, 0, e.len, eave, eave + .8, -.13, 0, 'bt'); if (L > 5) waterTank(w, 1.6, -1.8, eave, r); }
}

// Garden tree or banana clump for lanes and open plots. Crossed alpha cards, no shadow.
function gardenTree(x, z, r, banana) {
  const card = (cx, cy, cz, yaw, w, h, name, k) => { const dx = Math.cos(yaw) * w / 2, dz = Math.sin(yaw) * w / 2, A = [cx - dx, cy, cz - dz], B = [cx + dx, cy, cz + dz], C = [cx + dx, cy + h, cz + dz], D = [cx - dx, cy + h, cz - dz], c = dim(WHITE, k); out.atlasQuad(name, c, A, B, C, D); out.atlasQuad(name, c, B, A, D, C); };
  if (banana) { for (let i = 0; i < 4; i++) { const a = r() * 6.3, q = r() * .9; card(x + Math.cos(a) * q, GROUND, z + Math.sin(a) * q, r() * 3.1, 2.6 + r(), 3 + r() * 1.4, 'frond', .75 + r() * .35); } return; }
  if (banana === null) { const s = 5 + r() * 3.5; for (let i = 0; i < 6; i++) card(x + range(r, -1.6, 1.6), .3 + r() * s * .45, z + range(r, -1.6, 1.6), i * .9 + r(), s * (.7 + r() * .4), s * (.6 + r() * .35), 'leaves', .6 + r() * .4); return; } // background canopy
  const h = 2.2 + r() * 1.6, t = .13, spread = 1.5 + r(), trunk = new Wall([x - t, z + t], [x + t, z + t]); trunk.box(SURFACE.concrete, tint('#6b5a47'), 0, t * 2, 0, h + .8, -t * 2, 0, 'fblr');
  for (let i = 0; i < 20; i++) { const a = r() * 6.3, q = Math.sqrt(r()) * spread * 1.25, s = 1.5 + r() * 1.7; card(x + Math.cos(a) * q, h - .9 + r() * 2.6 * (1 - q / spread / 2), z + Math.sin(a) * q, r() * 3.1, s, s, 'leaves', .6 + r() * .45); }
}

// ---------------------------------------------------------------- layout

const segmentDistance = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); };
const crosses = (a, b, c, d) => { const k = (p, q, s) => (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]); return k(a, b, c) * k(a, b, d) < 0 && k(c, d, a) * k(c, d, b) < 0; };
function polygonGap(A, B) { // 0 when they overlap
  if (inside(A, ...B[0]) || inside(B, ...A[0])) return 0; let best = Infinity;
  for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) { const a = A[i], a2 = A[(i + 1) % A.length], b = B[j], b2 = B[(j + 1) % B.length]; if (crosses(a, a2, b, b2)) return 0; best = Math.min(best, segmentDistance(a, b, b2), segmentDistance(b, a, a2)); }
  return best;
}
function lineGap(A, line) { let best = Infinity; for (let i = 1; i < line.length; i++) { const p = line[i - 1], q = line[i]; if (inside(A, ...p)) return 0; for (let k = 0; k < A.length; k++) { if (crosses(p, q, A[k], A[(k + 1) % A.length])) return 0; best = Math.min(best, segmentDistance(A[k], p, q), segmentDistance(p, A[k], A[(k + 1) % A.length])); } } return best; }

export async function build(ctx) {
  const { spine, data, colliders } = ctx, materials = { surface: await surfaceMaterial(), atlas: buildAtlas(), stain: stainMaterial() };
  const skip = new Set([...LANDMARKS.south.ids, ...LANDMARKS.north.ids]), end = spine.length;
  let walls = []; try { walls = (await import('./footpath.mjs')).WALL_INTERVALS?.(ctx) || []; } catch (e) { console.info('buildings: no footpath walls yet'); }
  const at = (s, u) => { const p = spine.at(s, u); return [p.x, p.z]; };
  const footprints = ctx.buildings.map(b => outward(b.pts)), sideRoads = data.side.filter(w => w.pts.length > 1).map(w => ({ line: w.pts, half: /primary/.test(w.kind) ? 6 : /secondary|tertiary/.test(w.kind) ? 5 : 3.4 }));
  const { branch } = ctx; for (const w of branch ? data.branch.lanes : []) sideRoads.push({ line: w.pts, half: 2.4 });
  if (branch) for (const b of data.branch.buildings) footprints.push(outward(b.pts));
  const { bejai } = ctx; if (bejai) {
    for (const b of bejai.buildings) footprints.push(outward(b.pts)); for (const pts of [bejai.stand, bejai.mall, bejai.yard, bejai.forecourt]) footprints.push(outward(pts));
    for (const w of bejai.lanes) if (!/^(104190210|109776891)/.test(w.id)) sideRoads.push({ line: w.pts, half: /primary|secondary/.test(w.kind) ? 6 : 2.8 });
  }
  const { yey } = ctx; if (yey) {
    for (const pts of [...yey.buildings.map(b => b.pts), ...yey.kpt.map(b => b.pts), yey.anmol, yey.yard, yey.plot, yey.entry, ...yey.shelters.map(q => q.pts)]) footprints.push(outward(pts));
    for (const w of yey.lanes) if (!/primary|trunk/.test(w.kind)) sideRoads.push({ line: w.pts, half: /tertiary/.test(w.kind) ? 5 : 3.2 });
    for (const a of yey.arms) sideRoads.push({ line: a.pts, half: a.width / 2 + 1 }); for (const c of yey.circles) sideRoads.push({ line: [[c.x - 1, c.z], [c.x + 1, c.z]], half: c.r });
    for (const [half, step] of [[9.8, 6]]) sideRoads.push({ line: yey.pts.filter((_, i) => i % step === 0), half });
  }
  const { more } = ctx, onMore = pts => more.some(r => pts.some((p, i) => { const q = pts[(i + 1) % pts.length]; return r.near(...p) && (r.locate(...p).far < 10.8 || r.locate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2).far < 10.8); }));
  for (const r of more) {
    for (const pts of [...r.buildings.map(b => b.pts), ...r.lots, ...r.shelters.map(q => q.pts)]) footprints.push(outward(pts));
    for (const w of r.lanes) sideRoads.push({ line: w.pts, half: /primary|secondary|tertiary/.test(w.kind) ? 5 : 3.2 }); for (const a of r.arms) sideRoads.push({ line: a.pts, half: a.width / 2 + 1 }); for (const c of r.circles) sideRoads.push({ line: [[c.x - 1, c.z], [c.x + 1, c.z]], half: c.r });
    const P = r.pts.filter((_, i) => i % 6 === 0); for (let i = 0; i < P.length - 1; i += 20) sideRoads.push({ line: P.slice(i, i + 21), half: 9.8 });
  }
  const { town } = ctx, rise = (road, pts) => { if (!road.town) return 0; const [x, z] = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]); return Math.min(road.ground(x, z), ...pts.map(p => road.ground(...p))) - .02; };
  for (const r of town) {
    for (const b of [...r.buildings, ...r.temples]) footprints.push(outward(b.pts)); if (r.temples.length) footprints.push(outward([[-300, 1213], [-272, 1215], [-272, 1226], [-300, 1226]])); for (const w of r.lanes) sideRoads.push({ line: w.pts, half: 2.6 }); for (const a of r.arms) sideRoads.push({ line: a.pts, half: a.half + .6 });
    const P = r.pts.map((p, i) => [p, i]).filter(([, i]) => i % 6 === 0); for (let i = 0; i < P.length - 1; i += 20) sideRoads.push({ line: P.slice(i, i + 21).map(q => q[0]), half: r.half(r.cum[P[i][1]]) + 1.7 });
  }
  // Hampankatta and Milagres Church, the part of K S Rao Road that this level builds itself.
  const tail = ctx.ksr?.tail; if (tail) {
    for (const pts of [ctx.ksr.church, ctx.ksr.porch, ctx.ksr.jos, ctx.ksr.hall, tail.yard, ...tail.buildings.map(b => b.pts), ...ctx.ksr.info.buildings.map(b => b.pts)]) footprints.push(outward(pts));
    for (const w of tail.lanes) if (w.pts.every(([x, z]) => tail.locate(x, z).far > 9) || !/primary|secondary/.test(w.kind)) sideRoads.push({ line: w.pts, half: /primary|secondary|tertiary/.test(w.kind) ? 5.5 : 3.2 }); sideRoads.push({ line: tail.hill, half: 7 }, { line: tail.pts.filter((_, i) => i % 6 === 0), half: 10.4 });
  }
  const drivable = []; // the roads added last run through places where an older road used to end
  // Roads that come with imported land also run where that land has gaps, such as the foot of Light House Hill Road.
  for (const q of ctx.oss || []) for (const r of q.roads) { const P = r.pts.filter((_, i) => i % 6 === 0); for (let i = 0; i < P.length - 1; i += 20) drivable.push({ line: P.slice(i, i + 21), half: 7 }); }
  for (const r of town) { const P = r.pts.filter((_, i) => i % 6 === 0); for (let i = 0; i < P.length - 1; i += 20) drivable.push({ line: P.slice(i, i + 21), half: r.half(r.back) + 1.7 }); }
  sideRoads.push(...drivable.filter(q => q.half === 7));
  const placed = [], blocks = placed;
  // East corner of PVS Circle: the wooded plot (trees.mjs) and the crackers shop (landmarks-south.mjs) stand here.
  const wooded = outward([at(-20, 7), at(57, 7), at(57, 60), at(-20, 60)]);
  const covered = poly => ctx.land && poly.some(p => ctx.land.covered(...p)); // KRR Road and K S Rao Road bring their own buildings
  // Outlines whose surrounding circles lie apart need no exact test; there are thousands of them.
  const rings = new WeakMap(), ring = pts => { let r = rings.get(pts); if (!r) { const x = pts.reduce((a, p) => a + p[0], 0) / pts.length, z = pts.reduce((a, p) => a + p[1], 0) / pts.length; rings.set(pts, r = { x, z, r: Math.max(...pts.map(p => Math.hypot(p[0] - x, p[1] - z))) }); } return r; };
  const apartBy = (A, B, gap) => { const a = ring(A), b = ring(B); return Math.hypot(a.x - b.x, a.z - b.z) > a.r + b.r + gap; };
  // Outlines and roads by 64 m squares, so that a question about one lot looks only at its neighbours.
  const store = () => { const cells = new Map(); return { put(item, pts) { const { x, z, r } = ring(pts); for (let i = Math.floor((x - r - 12) / 64); i <= Math.floor((x + r + 12) / 64); i++) for (let j = Math.floor((z - r - 12) / 64); j <= Math.floor((z + r + 12) / 64); j++) { const k = i * 4096 + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(item); } }, every(pts, test) { const { x, z, r } = ring(pts); for (let i = Math.floor((x - r) / 64); i <= Math.floor((x + r) / 64); i++) for (let j = Math.floor((z - r) / 64); j <= Math.floor((z + r) / 64); j++) if (!(cells.get(i * 4096 + j) || []).every(test)) return false; return true; } }; };
  const mapped = store(), added = store(), ways = store(); let inMapped = 0, inAdded = 0, inWays = 0;
  const clear = (poly, margin, roadMargin = 1.5) => {
    for (; inMapped < footprints.length; inMapped++) mapped.put(footprints[inMapped], footprints[inMapped]); for (; inAdded < placed.length; inAdded++) added.put(placed[inAdded], placed[inAdded]); for (; inWays < sideRoads.length; inWays++) ways.put(sideRoads[inWays], sideRoads[inWays].line);
    return !covered(poly) && polygonGap(poly, wooded) > 0 && mapped.every(poly, f => apartBy(poly, f, margin) || polygonGap(poly, f) > margin) && added.every(poly, f => apartBy(poly, f, margin) || polygonGap(poly, f) > margin * .3) && ways.every(poly, q => apartBy(poly, q.line, q.half + roadMargin) || lineGap(poly, q.line) > q.half + roadMargin);
  };

  // B S Road: the two buildings that have a name, and the mapped ones beside it.
  const branchS = branch ? Math.max(0, spine.locate(...branch.pts[0]).s) : 0, nearBranch = new Set();
  if (branch) {
    out.open(branchS);
    for (const b of branch.landmarks) { const pts = outward(b.pts); if (pts !== b.pts) throw new Error('landmark lot is wound the wrong way'); blockBuilding(pts, [0], [1, 3], b.type, b.floors, rng(b.seed), { clutter: true }); placed.push(pts); colliders.push({ pts }); }
    const beside = (pts, id) => besideRoad(branch, pts, id);
    for (const b of data.branch.buildings) { const pts = outward(b.pts); if (!beside(pts, b.id)) { const r = rng(b.id % 99991); farBlock(pts, 2 + Math.floor(r() * 3), r); colliders.push({ pts }); } }
    ctx.buildings.forEach((b, i) => { if (!skip.has(b.id) && b.uMin > 45 && beside(footprints[i], b.id)) nearBranch.add(b.id); });
  }
  function besideRoad(road, pts, id) {
    {
      const edges = pts.map((p, i) => { const q = pts[(i + 1) % pts.length], w = new Wall(p, q), m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], l = road.locate(...m); return { i, len: w.len, far: l.far, faces: (w.nx * (l.x - m[0]) + w.nz * (l.z - m[1])) / (l.far || 1) }; });
      const front = edges.filter(e => e.faces > .75 && e.len > 4).sort((a, b) => a.far - b.far)[0]; if (!front || front.far > 24) return false;
      const r = rng(id % 99991); blockBuilding(pts, [front.i], edges.filter(e => e.i !== front.i && e.len > 4).map(e => e.i), pick(r, ['plaster', 'apartment', 'office']), 2 + Math.floor(r() * 3), r); colliders.push({ pts }); return true;
    }
  }
  const hillRoad = tail && roadLine(tail.hill, 236);
  // Bejai Main Road: the mapped buildings beside it.
  if (bejai) for (const b of bejai.buildings) { const pts = outward(b.pts), at = bejai.locate(...pts[0]); out.open(bejai.base + Math.min(bejai.length, at.d)); if (!besideRoad(bejai, pts, b.id)) { const r = rng(b.id % 99991); farBlock(pts, 3 + Math.floor(r() * 5), r); colliders.push({ pts }); } }

  // George Fernandes Road beyond the bus stand, and Airport Road. The polytechnic has low, long buildings without shops.
  if (yey) {
    for (const b of yey.buildings) { if (onMore(b.pts)) continue; const pts = outward(b.pts), at = yey.locate(...pts[0]); out.open(yey.base + clamp(at.d, 0, yey.length)); if (!besideRoad(yey, pts, b.id)) { const r = rng(b.id % 99991); farBlock(pts, at.d > yey.marks.industrial ? 2 + Math.floor(r() * 2) : 2 + Math.floor(r() * 5), r); colliders.push({ pts }); } }
    for (const b of yey.kpt) { const pts = outward(b.pts), all = pts.map((_, i) => i), longest = all.reduce((a, i) => { const l = k => Math.hypot(pts[k][0] - pts[(k + 1) % pts.length][0], pts[k][1] - pts[(k + 1) % pts.length][1]); return l(i) > l(a) ? i : a; }, 0); out.open(yey.base + clamp(yey.locate(...pts[0]).d, 0, yey.length)); blockBuilding(pts, [longest], all.filter(i => i !== longest), 'plaster', Math.abs(area(pts)) > 1200 ? 3 : 2, rng(b.id % 99991), { noShops: true }); colliders.push({ pts }); }
  }

  // The mapped buildings beside the four further roads.
  for (const r of more) for (const b of r.buildings) { const pts = outward(b.pts), at = r.locate(...pts[0]); if (covered(pts) || ctx.ksr?.info.buildings.some(q => !apartBy(pts, q.pts, 1) && polygonGap(pts, outward(q.pts)) < .3) || more.some(o => o !== r && o.near(...pts[0]) && pts.some(p => o.locate(...p).far < 10.8))) continue; out.open(r.base + clamp(at.d, 0, r.length)); if (!besideRoad(r, pts, b.id)) { const q = rng(b.id % 99991); farBlock(pts, 2 + Math.floor(q() * 5), q, at.far < 60); colliders.push({ pts }); } }

  // The mapped buildings beside the town streets.
  const known = new Set([...ctx.buildings, ...more.flatMap(r => r.buildings), ...(bejai?.buildings || []), ...(yey?.buildings || []), ...(tail?.buildings || []), ...(data.branch?.buildings || [])].map(b => b.id));
  for (const r of town) for (const b of r.buildings) { const pts = outward(b.pts), at = r.locate(...pts[0]); if (known.has(b.id) || covered(pts) || onMore(pts)) continue; out.open(r.base + clamp(at.d, 0, r.length), rise(r, pts)); if (!besideRoad(r, pts, b.id)) { const q = rng(b.id % 99991); farBlock(pts, 2 + Math.floor(q() * 4), q, at.far < 50); colliders.push({ pts }); } }

  // Around Hampankatta the mapped buildings that the baked part does not bring itself.
  if (tail) for (const b of [...tail.buildings, { id: 160154976, name: 'Milagres Church Hall', pts: ctx.ksr.hall }]) {
    const pts = outward(b.pts); if (onMore(pts) || covered(pts) || ctx.ksr.info.buildings.some(q => polygonGap(pts, outward(q.pts)) < .3) || tail.pts.some((p, i) => i % 8 === 0 && polygonGap(pts, [p, [p[0] + .1, p[1]], [p[0], p[1] + .1]]) < 9)) continue;
    const at = tail.locate(...pts[0]), r = rng(b.id % 99991); out.open(tail.base + clamp(at.d, 0, tail.length)); if (!besideRoad(tail, pts, b.id) && !besideRoad(hillRoad, pts, b.id)) { farBlock(pts, 3 + Math.floor(r() * 5), r); colliders.push({ pts }); } placed.push(pts);
  }

  // Mapped buildings on their true outlines.
  ctx.buildings.forEach((b, index) => {
    if (skip.has(b.id) || nearBranch.has(b.id) || covered(b.pts) || onMore(b.pts)) return; const pts = footprints[index].filter((p, i, all) => { const q = all[(i + 1) % all.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > .3; }), mid = (b.s0 + b.s1) / 2, r = rng(b.id % 99991), size = Math.abs(area(pts));
    out.open(Math.max(0, Math.min(end - 1, mid)));
    if (b.uMin > 60) return farBlock(pts, b.name ? 9 : size > 700 ? 4 + Math.floor(r() * 4) : 6 + Math.floor(r() * 5), r);
    const fronts = [], sides = []; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], w = new Wall(p, q), m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], l = spine.locate(...m), f = spine.frame(l.s), facing = -(w.nx * f.nx + w.nz * f.nz) * Math.sign(l.u); if (facing > .6 && Math.abs(l.u) < b.uMin + 26 && w.len > 3) fronts.push(i); else if (facing > -.7 && Math.abs(l.u) < 60) sides.push(i); });
    if (!fronts.length) fronts.push(pts.reduce((best, p, i) => Math.hypot(p[0] - pts[(i + 1) % pts.length][0], p[1] - pts[(i + 1) % pts.length][1]) > Math.hypot(pts[best][0] - pts[(best + 1) % pts.length][0], pts[best][1] - pts[(best + 1) % pts.length][1]) ? i : best, 0));
    fronts.sort((x, y) => new Wall(pts[y], pts[(y + 1) % pts.length]).len - new Wall(pts[x], pts[(x + 1) % pts.length]).len);
    const small = size < 420, far = b.uMin > 30, type = small ? 'plaster' : pick(r, far ? ['apartment', 'plaster'] : ['plaster', 'office', 'plaster', 'apartment']);
    blockBuilding(pts, fronts, sides, type, size > 2000 ? 4 : small ? 2 : 3 + Math.floor(r() * 3), r, { noShops: far });
    if (b.uMin < 45) colliders.push({ pts });
  });

  // Rectangle beside the road. Corners start at the road front, left to right as seen from the road.
  const lotAt = (s, width, side, u0, depth) => { const u = side * u0, a = at(s, u), b = at(s + width, u), f = spine.frame(s + width / 2), k = side * depth, c = [b[0] + f.nx * k, b[1] + f.nz * k], d = [a[0] + f.nx * k, a[1] + f.nz * k]; return side < 0 ? [a, b, c, d] : [b, a, d, c]; };

  // Frontage infill on both sides.
  const types = ['tile', 'plaster', 'glass', 'plaster', 'apartment', 'shed', 'office', 'tile', 'plaster', 'apartment', 'glass', 'plaster', 'raw', 'office'];
  for (const side of [-1, 1]) {
    const r = rng(side < 0 ? 5101 : 7207), blocked = [];
    ctx.buildings.forEach(b => { if (b.side === side && b.uMin < (skip.has(b.id) ? 32 : 20)) blocked.push([b.s0 - 1.5, b.s1 + 1.5]); });
    ctx.reserved.forEach(q => { if (q.side === side) blocked.push([q.s0 - 1, q.s1 + 1]); });
    walls.forEach(q => { if (Math.sign(q.side) === side) blocked.push([q.s0 - .5, q.s1 + .5]); });
    const free = (s0, s1) => { if (blocked.some(([a, b]) => s0 < b && s1 > a)) return false; for (let s = s0; s <= s1; s += 1) if (ctx.isOpen(s, side, 2)) return false; return !ctx.isOpen(s1, side, 2); };
    let s = 15, turn = Math.floor(r() * types.length), openPlots = 0;
    while (s < end - 22) {
      let width = range(r, 9, 23), type = types[turn % types.length]; if (type === 'tile') width = range(r, 8, 15); if (type === 'shed') width = range(r, 8, 17);
      while (width > 7.9 && !free(s, s + width)) width -= 1; if (width < 7.9) { s += 1; continue; }
      let depth = type === 'shed' ? range(r, 10, 11.5) : type === 'tile' ? range(r, 10, 12) : range(r, 11, 18); const u = side * range(r, 12, 13.5);
      // Corner order: seen from the road, left to right along the front, then the rear.
      const lot = () => lotAt(s, width, side, Math.abs(u), depth);
      let pts = lot(); while (!clear(pts, 1.2) && depth > 10) { depth -= 1; pts = lot(); }
      if (!clear(pts, 1.2)) { s += 1.5; continue; }
      const oriented = outward(pts), start = oriented === pts ? 0 : -1; if (start < 0) throw new Error('infill lot is wound the wrong way');
      out.open(s + width / 2);
      if (r() < .1 && openPlots < 9 && width > 9 && s > 150) { // open plot with trees behind a low wall and gate
        openPlots++; const w = new Wall(pts[0], pts[1]), g = 3.2; const lat = r() < .5 ? [SURFACE.laterite, dim(WHITE, .9)] : [SURFACE.plaster, tint(pick(r, PAINTS), .8)];
        for (const [a, b] of [[0, w.len / 2 - g / 2], [w.len / 2 + g / 2, w.len]]) { w.box(lat[0], lat[1], a, b, 0, 1.55, -.2, 0, 'fbtlr'); w.box(SURFACE.concrete, GREY, a - .04, b + .04, 1.55, 1.64, -.25, .05, 'fbtulr'); w.stain(0, a, b, .5, 1.55); w.stain(2, a, b, GROUND, .9); }
        for (const a of [w.len / 2 - g / 2 - .35, w.len / 2 + g / 2]) w.box(SURFACE.plaster, lat[1], a, a + .35, 0, 2, -.3, .06, 'fbtlr'); w.pic('gate', WHITE, w.len / 2 - g / 2, w.len / 2 + g / 2, GROUND + .05, 1.75, -.12); w.picBack('gate', WHITE, w.len / 2 - g / 2, w.len / 2 + g / 2, GROUND + .05, 1.75, -.13);
        for (let i = 0; i < 4 + width / 5; i++) { const p = w.at(1 + r() * (w.len - 2), 0, -1.8 - r() * (depth - 3)); gardenTree(p[0], p[2], r, r() < .35); }
        colliders.push({ pts: [pts[0], pts[1], ...[w.at(w.len, 0, -.3), w.at(0, 0, -.3)].map(p => [p[0], p[2]])] }); placed.push(pts); s += width + 1; continue;
      }
      turn += 1 + (r() < .25 ? 1 : 0);
      const seed = rng(9000 + side * 3000 + Math.floor(s * 7));
      if (type === 'tile') tiledHouse(pts, seed, seed() < .55 ? 2 : 1);
      else if (type === 'shed') shedRow(pts, seed);
      else blockBuilding(pts, [0], [1, 3], type, { plaster: 2 + Math.floor(seed() * 3), glass: 3 + Math.floor(seed() * 3), apartment: 4 + Math.floor(seed() * 3), office: 2 + Math.floor(seed() * 3), raw: 2 + Math.floor(seed() * 2) }[type], seed);
      const front = new Wall(pts[0], pts[1]); front.up(SURFACE.concrete, tint(pick(seed, ['#aaa393', '#b3a48f', '#9d9a92']), .85), .1, front.len - .1, 0, Math.abs(u) - 10.1, .135 + seed() * .02); front.stain(2, .1, front.len - .1, .1, .14, Math.abs(u) - 10.1);
      placed.push(pts); colliders.push({ pts });
      const lane = r(); let gap = lane < .5 ? range(r, .5, 1.4) : lane < .8 ? range(r, 1.5, 3) : range(r, 4, 8);
      if (gap > 3.5 && free(s + width, s + width + gap)) { // lane between buildings
        const m = s + width + gap / 2; for (let i = 0; i < 3; i++) { const p = at(m + range(r, -gap / 3, gap / 3), side * range(r, 17, 27)); if (clear([[p[0] - .5, p[1] - .5], [p[0] + .5, p[1] - .5], [p[0] + .5, p[1] + .5], [p[0] - .5, p[1] + .5]], .5, 0)) gardenTree(p[0], p[1], r, r() < .4); }
      }
      s += width + gap;
    }
  }
  // Shops and houses along B S Road, wherever the map shows none.
  if (branch) for (const side of [-1, 1]) {
    const r = rng(side < 0 ? 4409 : 4421); let d = 24, turn = Math.floor(r() * types.length); out.open(branchS);
    while (d < branch.length - 12) {
      const width = range(r, 8, 15), type = types[turn % types.length]; let pts = null;
      for (let depth = 13; depth >= 9 && !pts; depth -= 2) for (const u of [7.7, 8.8, 10.4]) { const a = branch.at(d, side * u), b = branch.at(d + width, side * u), f = branch.frame(d + width / 2), k = side * depth, c = [b[0] + f.nx * k, b[1] + f.nz * k], e = [a[0] + f.nx * k, a[1] + f.nz * k], q = side < 0 ? [a, b, c, e] : [b, a, e, c]; if (Math.abs(spine.locate(...a).u) > 27 && clear(q, 1.4)) { pts = q; break; } }
      if (!pts) { d += 2; continue; }
      const seed = rng(7000 + side * 900 + Math.floor(d)); turn++; if (outward(pts) !== pts) throw new Error('branch lot is wound the wrong way');
      if (type === 'tile') tiledHouse(pts, seed, seed() < .5 ? 2 : 1); else if (type === 'shed') shedRow(pts, seed); else blockBuilding(pts, [0], [1, 3], type, 2 + Math.floor(seed() * 3), seed);
      placed.push(pts); colliders.push({ pts }); d += width + range(r, .8, 4);
    }
  }
  // Bejai Main Road, Hampankatta and Light House Hill Road: shops on both sides, then towers and houses behind them. The map shows few of these buildings.
  const away = q => Math.abs(spine.locate(...q).u), rows = [[33, false], [48, true], [66, false], [84, true], [106, false], [130, true]];
  const yeyRows = [[34, false], [50, true], [70, false], [92, true]];
  for (const road of [bejai && { ...bejai, start: 28, over: yey ? 0 : 40, behind: yey ? 0 : 150, rows, open: () => true, onward: !!yey }, tail && { ...tail, start: 3, over: more.length ? 0 : 30, behind: more.length ? 0 : 90, rows, open: q => q[1] > 1300, onward: more.length > 0 }, tail && { ...hillRoad, base: tail.base + 130, start: 24, over: 30, behind: 40, rows: rows.slice(0, 4), open: () => true }, yey && { ...yey, start: 4, front: 2, over: 0, behind: 60, rows: yeyRows, open: yey.free },
    ...(yey ? yey.highway.map(h => ({ ...h, name: 'nh66', base: yey.base + yey.marks.kpt, file: yey.base + yey.marks.kpt, start: 30, front: 26, over: 0, behind: 30, rows: yeyRows.slice(0, 2), open: yey.free })).concat({ ...yey.vyasa, name: 'vyasa', base: yey.base, file: yey.base + yey.locate(...yey.vyasa.pts[0]).d, start: 24, front: 14, over: 0, behind: 30, rows: [[26, false], [44, true], [64, false]], open: () => true }) : []), ...more.map(r => ({ ...r, start: 4, front: r.front, over: 0, behind: r.onward ? 0 : 60, rows: yeyRows, open: r.free })), ...town.map(r => ({ ...r, start: 4, front: r.front + 6, over: -6, behind: -6, rows: [[27, false], [43, true]], open: q => r.free(q) && Math.abs(spine.locate(...q).u) > 22 }))].filter(Boolean)) {
    const onHill = road.start === 24, apart = road.base >= 4000 ? () => 1e3 : away;
    const lot = (d, width, side, u0, depth) => { const a = road.at(d, side * u0), b = road.at(d + width, side * u0), f = road.frame(d + width / 2), k = side * depth, c = [b[0] + f.nx * k, b[1] + f.nz * k], e = [a[0] + f.nx * k, a[1] + f.nz * k]; return side < 0 ? [a, b, c, e] : [b, a, e, c]; };
    for (const side of [-1, 1]) {
      const r = rng(side < 0 ? 6203 : 6229); let d = road.front ?? 28, turn = Math.floor(r() * types.length);
      while (d < road.length + road.over) {
        const type = types[turn % types.length], width = type === 'tile' || type === 'shed' ? range(r, 8, 14) : range(r, 10, 20); let pts = null;
        for (let depth = 15; depth >= 9 && !pts; depth -= 2) for (const u of road.town ? [2.6, 4, 6].map(k => road.half(d) + k) : onHill ? [8, 9.5, 12] : [11.6, 13, 15]) { const q = lot(d, width, side, u, depth); if (road.open(q[0]) && apart(q[0]) > 24 && apart(q[1]) > 24 && clear(q, 1.2)) { pts = q; break; } }
        if (!pts) { d += 2; continue; }
        const seed = rng(8000 + side * 700 + Math.floor(d)); turn += 1 + (r() < .3 ? 1 : 0); out.open(road.file ?? road.base + Math.min(road.length + 40, d + width / 2), rise(road, pts)); if (outward(pts) !== pts) throw new Error('side road lot is wound the wrong way');
        if (type === 'tile') tiledHouse(pts, seed, 2); else if (type === 'shed') shedRow(pts, seed); else blockBuilding(pts, [0], [1, 3], type, { glass: 4, apartment: 5, office: 4 }[type] || 2 + Math.floor(seed() * 3), seed);
        const front = new Wall(pts[0], pts[1]); front.up(SURFACE.concrete, tint('#a39c8d', .85), .1, front.len - .1, 0, road.town ? road.locate(...pts[0]).far - road.half(d) - 1.65 : road.locate(...pts[0]).far - (onHill ? 6 : 10.5), .13);
        placed.push(pts); colliders.push({ pts }); d += width + range(r, .8, 5);
      }
      for (const [row, tower] of road.rows) for (let q = road.start - 4 + r() * 10; q < road.length + road.behind;) {
        const width = tower ? range(r, 14, 24) : range(r, 8, 13), pts = lot(q, width, side, row + r() * 5, tower ? range(r, 12, 17) : 9); out.open(road.file ?? road.base + Math.min(road.length + (road.town ? 0 : 100), q), rise(road, pts));
        if (road.open(pts[0]) && apart(pts[0]) > 40 && clear(pts, 2.5, 2)) { if (tower && r() < .75) farBlock(pts, 4 + Math.floor(r() * 8), r, row < 60); else smallHouse(pts, r, row < 60); placed.push(pts); }
        const p = road.at(q - 3, side * (row + r() * 10)), t = [[-2, -2], [2, -2], [2, 2], [-2, 2]].map(([i, j]) => [p[0] + i, p[1] + j]); if (road.open(p) && clear(t, .6, 1)) gardenTree(p[0], p[1], r, r() < .8 ? null : true); q += width + range(r, 6, 16);
      }
    }
    // Bejai Kavoor Road runs on past the part that is open; blocks and trees close its view.
    if (road.name === 'bejai') { const kr = rng(6311), [ax, az] = bejai.arms[0].pts.find(p => p[1] < -645) || bejai.arms[0].pts.at(-1); out.open(bejai.base + 260);
    for (let row = 0; row < 2; row++) for (let x = ax - 95; x < ax + 95;) { const width = range(kr, 11, 17), z = az - 45 - row * 26 - kr() * 4, pts = outward([[x, z], [x + width, z], [x + width, z + 12], [x, z + 12]]); if (clear(pts, 1, .5)) { farBlock(pts, 3 + row * 2 + Math.floor(kr() * 3), kr, false); placed.push(pts); } if (!row) gardenTree(x + width + 2, z + 17, kr, kr() < .7 ? null : true); x += width + range(kr, 4, 9); } }
    // Close the view at the far end of the road.
    if (road.onward) continue; const r = rng(6301); out.open(road.file ?? road.base + road.length); for (let row = 0; row < 3; row++) for (let u = -80 + r() * 8; u < 80;) { const f = road.frame(road.length + 48 + row * 24), width = range(r, 9, 16), p = (a, o) => [f.x + f.nx * (u + a) + f.tx * o, f.z + f.nz * (u + a) + f.tz * o], pts = outward([p(0, 0), p(width, 0), p(width, 11), p(0, 11)]); if (row ? footprints.every(q => polygonGap(pts, q) > 1) && placed.every(q => polygonGap(pts, q) > .5) && drivable.every(q => apartBy(pts, q.line, q.half + 1) || lineGap(pts, q.line) > q.half + 1) : Math.abs(u + width / 2) > 14 && clear(pts, 1.5, 1)) { farBlock(pts, 3 + row * 2 + Math.floor(r() * 3), r, false); placed.push(pts); } u += width + range(r, 1, 6); }
  }
  // Houses and towers behind the baked part of K S Rao Road, where its own land ends.
  if (ctx.ksr) {
    const { ksr } = ctx, r = rng(6421), baked = ksr.info.buildings.map(b => outward(b.pts)), taken = (pts, gap) => pts.some(([x, z]) => z > 1135 || z < 596 || ksr.locate(x, z).far < 62 || Math.abs(spine.locate(x, z).s) > 0 && Math.abs(spine.locate(x, z).u) < 70 && z < 700) || baked.some(q => polygonGap(pts, q) < gap);
    for (const side of [-1, 1]) for (const [row, tower] of [[92, false], [112, true], [132, false], [152, true], [180, true]]) for (let d = 150 + r() * 12; d < ksr.join - 150;) {
      const width = tower ? range(r, 14, 24) : range(r, 8, 13), u = row + r() * 6, depth = tower ? 15 : 9, f = ksr.frame(d), c = ksr.at(d, side * u), p = (a, o) => [c[0] + f.tx * a + f.nx * side * o, c[1] + f.tz * a + f.nz * side * o], pts = outward([p(0, 0), p(width, 0), p(width, depth), p(0, depth)]); out.open(ksr.back + d);
      if (!taken(pts, 2) && clear(pts, 2.5, 2)) { if (tower && r() < .7) farBlock(pts, 4 + Math.floor(r() * 7), r, false); else smallHouse(pts, r, false); placed.push(pts); }
      const q = p(-4, r() * 8), t = [[-2, -2], [2, -2], [2, 2], [-2, 2]].map(([i, j]) => [q[0] + i, q[1] + j]); if (!taken(t, 1) && clear(t, .6, 1)) gardenTree(q[0], q[1], r, r() < .8 ? null : true); d += width + range(r, 6, 15);
    }
  }
  // The approaches past both circles, set back wherever the real side roads leave room.
  for (const side of [-1, 1]) { const r = rng(side < 0 ? 811 : 823); for (const [from, to] of [[-125, 13], [end - 12, end + 120]]) for (let s = from; s < to;) {
    const width = range(r, 10, 18), depth = range(r, 10.5, 14); let done = false;
    for (let u = 13; u < 46 && !done; u += 2) { const pts = lotAt(s, width, side, u, depth); if (!clear(pts, 2, 4.5)) continue; out.open(s + width / 2 < 0 ? 0 : Math.min(end - 1, s + width / 2)); const type = pick(r, ['plaster', 'tile', 'office', 'plaster', 'apartment']); if (type === 'tile') tiledHouse(pts, r, 2); else blockBuilding(pts, [0], [1, 2, 3], type, type === 'apartment' ? 4 : 2 + Math.floor(r() * 2), r); placed.push(pts); colliders.push({ pts }); done = true; }
    s += done ? width + range(r, 1, 5) : 4;
  } }
  const front = placed.length, paiGrounds = [[562, -13], [606, -13], [606, -65], [562, -65]].map(q => at(...q)), // T.M.A. Pai convention centre, drawn by landmarks-north
    inGrounds = pts => polygonGap(pts, paiGrounds) < 1 || data.areas.some(a => polygonGap(pts, a.pts) < 2);

  // Skyline: taller blocks behind, never on a mapped outline or side road.
  for (const side of [-1, 1]) {
    const r = rng(side < 0 ? 61 : 67); let s = -100;
    while (s < end + 90) {
      const width = range(r, 15, 27), depth = range(r, 13, 20), u = range(r, 45, 88), yaw = range(r, -.12, .12), f = spine.frame(s + width / 2), c = at(s + width / 2, side * (u + depth / 2)), co = Math.cos(yaw), si = Math.sin(yaw);
      const tx = f.tx * co - f.tz * si, tz = f.tx * si + f.tz * co, nx = -tz * side, nz = tx * side, P = (a, d) => [c[0] + tx * a + nx * d, c[1] + tz * a + nz * d];
      const pts = outward([P(-width / 2, -depth / 2), P(width / 2, -depth / 2), P(width / 2, depth / 2), P(-width / 2, depth / 2)]);
      if (!inGrounds(pts) && clear(pts, 4, 2)) { out.open(Math.max(0, Math.min(end - 1, s + width / 2))); farBlock(pts, r() < .3 ? 9 + Math.floor(r() * 6) : 4 + Math.floor(r() * 5), r, u < 64); placed.push(pts); s += width + range(r, 6, 30); } else s += 5;
    }
  }
  const towers = placed.length;
  // Lanes behind: low houses among trees, so gaps between buildings never show empty ground.
  for (const side of [-1, 1]) { const r = rng(side < 0 ? 301 : 307); for (const row of [31, 47, 64, 84, 108, 136]) for (let s = -120 + r() * 9; s < end + 100;) {
    const width = range(r, 7.5, 13), depth = range(r, 7, 10), pts = lotAt(s, width, side, row + r() * 5, depth); out.open(Math.max(0, Math.min(end - 1, s)));
    if (inGrounds(pts)) { s += 8; continue; }
    if (r() < .8 && clear(pts, 2.5, 1)) { smallHouse(pts, r, row < 60); placed.push(pts); }
    const p = at(s - range(r, 2, 4), side * (row + r() * 12)), q = [[-2, -2], [2, -2], [2, 2], [-2, 2]].map(([i, j]) => [p[0] + i, p[1] + j]); if (clear(q, .6, .8)) gardenTree(p[0], p[1], r, r() < .75 ? null : true);
    s += width + range(r, 5, 12);
  } }
  // Close the view past each circle: houses, canopy and a few towers across the line of the road.
  for (const [from, dir] of [[-135, -1], [end + 128, 1]]) { const r = rng(dir < 0 ? 911 : 919); out.open(dir < 0 ? 0 : end - 1); for (let row = 0; row < 3; row++) for (let u = -165 + r() * 10; u < 165;) {
    const width = row === 2 ? range(r, 16, 24) : range(r, 8, 13), s = from + dir * row * 24, p = (a, d) => at(s + dir * d, u + a), deep = row === 2 ? 15 : 9, pts = outward([p(0, 0), p(width, 0), p(width, deep), p(0, deep)]), tower = row === 2;
    if (clear(pts, 2, 1)) { if (tower) farBlock(pts, 5 + Math.floor(r() * 7), r, false); else smallHouse(pts, r, row < 1); placed.push(pts); }
    const q = at(s - dir * 4, u + width + 3); if (clear([[-2, -2], [2, -2], [2, 2], [-2, 2]].map(([i, j]) => [q[0] + i, q[1] + j]), .6, .8)) gardenTree(q[0], q[1], r, null); u += width + (tower ? range(r, 14, 34) : range(r, 5, 9));
  } }
  out.finish(ctx, materials);
  ctx.buildingLots = placed; // footprints of the added buildings, for modules built later
  ctx.buildingStats = { front, skyline: towers - front, houses: placed.length - towers };
}
