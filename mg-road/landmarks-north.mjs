// Landmarks from SDM college north to Ladyhill, each modelled on its OpenStreetMap footprint.
// Heights and unphotographed facades are estimates. Every advert and small shop name is invented.
import { THREE, canvasTexture, photo, rng } from './core.mjs';

const SOLID_M = 16;          // metres covered by one repeat of the plaster texture
const KN_FONT = '"Nirmala UI", "Noto Sans Kannada", Arial, sans-serif';
const lin = new Map();
const rgb = c => { if (Array.isArray(c)) return c; if (!lin.has(c)) { const k = new THREE.Color(c); lin.set(c, [k.r, k.g, k.b]); } return lin.get(c); };
const mix = (a, b, k) => { a = rgb(a); b = rgb(b); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
const shade = (c, k) => rgb(c).map(v => v * k);
const lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

// ---------------------------------------------------------------- textures

// Near-white plaster. The top of the image carries rain streaks: walls map v = 1 to their parapet line.
function plasterTexture() {
  const S = 1024, r = rng(71);
  return canvasTexture(S, S, c => {
    c.fillStyle = '#e9e7e2'; c.fillRect(0, 0, S, S);
    const wrap = (x, w, draw) => { draw(x); if (x + w > S) draw(x - S); if (x < 0) draw(x + S); };
    for (let i = 0; i < 260; i++) { // broad blotches
      const R = 20 + r() * 110, y = r() * S, dark = r() < .6, a = .02 + r() * .045;
      wrap(r() * S - R, R * 2, x => { const g = c.createRadialGradient(x + R, y, 0, x + R, y, R); const k = dark ? '88,78,62' : '255,255,250'; g.addColorStop(0, `rgba(${k},${a})`); g.addColorStop(1, `rgba(${k},0)`); c.fillStyle = g; c.fillRect(x, y - R, R * 2, R * 2); });
    }
    for (let i = 0; i < 400; i++) { // rain streaks from the parapet
      const long = r() ** 2.6, h = 20 + long * 330, w = 1.5 + r() ** 2 * 24, a = .03 + r() ** 2 * .3;
      wrap(r() * S, w, x => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, `rgba(58,54,46,${a})`); g.addColorStop(.35, `rgba(66,62,52,${a * .55})`); g.addColorStop(1, 'rgba(70,66,56,0)'); c.fillStyle = g; c.fillRect(x, 0, w, h); });
    }
    for (let i = 0; i < 230; i++) { // fainter runs lower down
      const y = 200 + r() * 700, h = 40 + r() * 170, w = 1 + r() * 7, a = .03 + r() * .11;
      wrap(r() * S, w, x => { const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, `rgba(74,68,56,${a})`); g.addColorStop(1, 'rgba(80,72,58,0)'); c.fillStyle = g; c.fillRect(x, y, w, h); });
    }
    for (let i = 0; i < 26; i++) { // black algae hanging from the parapet in clumps
      const R = 26 + r() * 60, a = .1 + r() * .16; wrap(r() * S - R, R * 2, x => { c.save(); c.translate(x + R, 0); c.scale(1, 1 + r() * 1.2); const g = c.createRadialGradient(0, 0, 0, 0, 0, R); g.addColorStop(0, `rgba(44,44,38,${a})`); g.addColorStop(1, 'rgba(44,44,38,0)'); c.fillStyle = g; c.fillRect(-R, 0, R * 2, R); c.restore(); });
    }
    c.lineWidth = 1; // hairline cracks
    for (let i = 0; i < 22; i++) { let x = r() * S, y = 150 + r() * 800; c.strokeStyle = `rgba(70,62,52,${.12 + r() * .15})`; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (r() - .5) * 26; y += r() * 18; c.lineTo(x, y); } c.stroke(); }
    const px = c.getImageData(0, 0, S, S), d = px.data;
    for (let i = 0; i < d.length; i += 4) { const n = (r() - .5) * 13; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    c.putImageData(px, 0, 0);
  }, { repeat: true });
}

// 4 x 4 cells of window and shopfront images. All of them sit behind real recesses and frames.
const CELL = { dark: 0, curtain: 1, half: 2, grille: 3, tint: 4, shopA: 5, shopB: 6, jewel: 7, vent: 8, void: 9, bars: 10, curtain2: 11, shopC: 12, tint2: 13, bronze: 14, door: 15 };
function glassTexture() {
  const N = 256, r = rng(19);
  return canvasTexture(N * 4, N * 4, c => {
    const cell = (i, draw) => { c.save(); c.translate((i % 4) * N, Math.floor(i / 4) * N); c.beginPath(); c.rect(0, 0, N, N); c.clip(); draw(); c.restore(); };
    const fill = (a, b) => { const g = c.createLinearGradient(0, 0, 0, N); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, N, N); };
    const drape = (x, w, tone) => { for (let k = 0; k < w; k += 7) { const v = tone * (.72 + .28 * Math.sin(k * .55) + (r() - .5) * .08); c.fillStyle = `rgb(${v * 1.0 | 0},${v * .95 | 0},${v * .84 | 0})`; c.fillRect(x + k, 0, 7, N); } };
    cell(0, () => { fill('#1b2225', '#0e1213'); c.fillStyle = 'rgba(120,130,125,.12)'; c.fillRect(20, 120, 90, 136); });
    cell(1, () => { fill('#20272a', '#12181a'); drape(0, 84, 150); drape(182, 74, 145); });
    cell(2, () => { fill('#1a2023', '#0c0f10'); drape(0, 128, 120); c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, 0, N, 60); });
    const bars = (step, col, w) => { c.fillStyle = col; for (let x = step / 2; x < N; x += step) c.fillRect(x - w / 2, 0, w, N); for (const y of [40, 88, 168, 216]) c.fillRect(0, y, N, w); };
    cell(3, () => { fill('#171b1c', '#0b0d0e'); bars(24, '#d8d4c8', 4); c.strokeStyle = '#d8d4c8'; c.lineWidth = 4; for (let x = 24; x < N; x += 48) { c.beginPath(); c.arc(x, 128, 19, 0, 7); c.stroke(); } });
    cell(4, () => { fill('#2c4450', '#182830'); c.fillStyle = 'rgba(200,220,225,.10)'; c.beginPath(); c.moveTo(0, 200); c.lineTo(N, 20); c.lineTo(N, 110); c.lineTo(0, N); c.fill(); });
    const shelves = (hues, dim) => { fill('#4a443a', '#2a2622'); c.fillStyle = '#8d8778'; c.fillRect(0, 0, N, 22); for (let i = 0; i < 4; i++) { c.fillStyle = '#d9d3c2'; c.fillRect(24 + i * 60, 8, 34, 6); }
      for (let row = 0; row < 4; row++) { const y = 40 + row * 46; for (let x = 6; x < N - 8;) { const w = 6 + r() * 16, h = 18 + r() * 20; c.fillStyle = `hsl(${hues[(r() * hues.length) | 0]},${25 + r() * 35}%,${(22 + r() * 34) * dim}%)`; c.fillRect(x, y + 40 - h, w, h); x += w + 1 + r() * 4; } c.fillStyle = '#6b6354'; c.fillRect(0, y + 40, N, 4); } c.fillStyle = 'rgba(20,20,20,.55)'; c.fillRect(0, 226, N, 30); };
    cell(5, () => shelves([350, 20, 45, 200, 280], 1)); cell(6, () => shelves([190, 210, 40, 100], .9)); cell(12, () => shelves([10, 30, 40, 55], .75));
    cell(7, () => { fill('#8a7752', '#3c3020'); c.fillStyle = '#e8d9ae'; c.fillRect(0, 0, N, 16); for (let i = 0; i < 4; i++) { c.fillStyle = '#5a1420'; c.fillRect(14 + i * 62, 60, 44, 74); c.strokeStyle = '#e0b551'; c.lineWidth = 3; c.beginPath(); c.arc(36 + i * 62, 82, 14, .2, 2.95); c.stroke(); } c.fillStyle = '#c9b88e'; c.fillRect(0, 170, N, 10); c.fillStyle = '#5f4a2a'; c.fillRect(0, 180, N, 76); });
    cell(8, () => { for (let y = 0; y < N; y += 22) { const g = c.createLinearGradient(0, y, 0, y + 22); g.addColorStop(0, '#8c9290'); g.addColorStop(.7, '#4a5050'); g.addColorStop(1, '#101313'); c.fillStyle = g; c.fillRect(0, y, N, 22); } });
    cell(9, () => fill('#0b0c0c', '#17140f'));
    cell(10, () => { fill('#1a1e1f', '#0d0f10'); bars(20, '#33383a', 5); });
    cell(11, () => { fill('#20272a', '#12181a'); for (let y = 0; y < 150; y += 9) { c.fillStyle = y % 18 ? '#8f8a7d' : '#b0aa9a'; c.fillRect(0, y, N, 8); } });
    cell(13, () => { fill('#33505c', '#13222a'); c.fillStyle = 'rgba(255,255,255,.06)'; c.fillRect(0, 60, N, 70); });
    cell(14, () => { fill('#3c2c1f', '#1d1510'); c.fillStyle = 'rgba(255,230,190,.08)'; c.fillRect(30, 0, 60, N); });
    cell(15, () => { fill('#5a3a22', '#432a18'); c.strokeStyle = '#2b1a0e'; c.lineWidth = 6; for (const x of [16, 136]) for (const y of [16, 136]) c.strokeRect(x, y, 104, 104); });
  });
}

// Packs drawings into one sheet so that every sign in a stretch shares a material.
class Atlas {
  constructor(size) { this.size = size; this.x = this.y = this.row = 0; this.map = canvasTexture(size, size, c => { this.c = c; }); this.material = new THREE.MeshStandardMaterial({ map: this.map, roughness: .6, alphaTest: .4 }); this.material.userData.glow = .7; }
  add(w, h, draw) {
    const pad = 4; if (this.x + w + pad > this.size) { this.x = 0; this.y += this.row + pad; this.row = 0; }
    if (this.y + h > this.size) throw new Error('sign atlas full');
    const { x, y, c } = this; c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); draw(c, w, h); c.restore();
    this.x += w + pad; this.row = Math.max(this.row, h); const i = .75, S = this.size;
    return [(x + i) / S, 1 - (y + h - i) / S, (x + w - i) / S, 1 - (y + i) / S];
  }
}
function text(c, str, x, y, px, color, { max = 1e9, weight = 700, align = 'center', font = KN_FONT, stroke } = {}) {
  c.textAlign = align; c.textBaseline = 'middle'; do { c.font = `${weight} ${px}px ${font}`; px--; } while (c.measureText(str).width > max && px > 7);
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = px * .16; c.lineJoin = 'round'; c.strokeText(str, x, y); } c.fillStyle = color; c.fillText(str, x, y);
}
const letters = (atlas, str, w, h, color, opt) => atlas.add(w, h, c => text(c, str, w / 2, h * .54, h * .8, color, { max: w * .97, ...opt }));
function shopSign(atlas, en, kn, bg, fg, accent = fg, w = 256, h = 60) {
  return atlas.add(w, h, c => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,.16)'; c.fillRect(0, h - 3, w, 3); text(c, kn, w / 2, h * .3, h * .36, accent, { max: w * .9 }); text(c, en, w / 2, h * .72, h * .42, fg, { max: w * .92 }); });
}
const SHOPS = [
  ['Malpe Fashions', 'ಮಲ್ಪೆ ಫ್ಯಾಷನ್ಸ್', '#7c1530', '#fff', '#f2c65a'], ['Sharada Medicals', 'ಶಾರದಾ ಮೆಡಿಕಲ್ಸ್', '#f4f4ee', '#0d7a3e', '#c0211f'],
  ['Udupi Thindi', 'ಉಡುಪಿ ತಿಂಡಿ', '#e7a51c', '#5a1a08', '#8a1f0c'], ['City Optics', 'ಸಿಟಿ ಆಪ್ಟಿಕ್ಸ್', '#143a72', '#fff', '#9fd0ff'],
  ['Vidya Book House', 'ವಿದ್ಯಾ ಬುಕ್ ಹೌಸ್', '#f1ead2', '#1d2f6e', '#a31f22'], ['Coastal Footwear', 'ಕೋಸ್ಟಲ್ ಫುಟ್‌ವೇರ್', '#b4201f', '#fff', '#ffe08a'],
  ['Ganesh Electronics', 'ಗಣೇಶ್ ಇಲೆಕ್ಟ್ರಾನಿಕ್ಸ್', '#173f8f', '#ffd83a', '#fff'], ['Royal Watch Co.', 'ರಾಯಲ್ ವಾಚ್ ಕಂಪನಿ', '#17191c', '#e3c680', '#e3c680'],
  ['Sagar Bakery', 'ಸಾಗರ್ ಬೇಕರಿ', '#f6d7a4', '#7a2712', '#b03216'], ['Digital Xerox', 'ಡಿಜಿಟಲ್ ಜೆರಾಕ್ಸ್', '#0f7f86', '#fff', '#ffef8a'],
  ['Sri Durga Travels', 'ಶ್ರೀ ದುರ್ಗಾ ಟ್ರಾವೆಲ್ಸ್', '#e2571d', '#fff', '#fff3c0'], ['Coral Bar & Restaurant', 'ಕೋರಲ್ ಬಾರ್', '#a5121c', '#fff', '#ffd34a'],
];
function leaves(atlas, w, h, seed, { base = h, tone = 78, spread = .5, dense = 420 } = {}) {
  const r = rng(seed);
  return atlas.add(w, h, c => { for (let i = 0; i < dense; i++) {
    const a = r() * 6.283, k = Math.sqrt(r()), x = w / 2 + Math.cos(a) * k * w * spread * .94, y = base * .52 + Math.sin(a) * k * base * .46, up = 1 - y / h;
    c.save(); c.translate(x, y); c.rotate(r() * 6.28); c.fillStyle = `hsl(${tone - 14 + r() * 26},${30 + r() * 24}%,${11 + up * 15 + r() * 13}%)`; c.beginPath(); c.ellipse(0, 0, 5 + r() * 9, 2 + r() * 3.4, 0, 0, 7); c.fill(); c.restore();
  } });
}

// Invented local adverts, drawn without people.
const ADS = {
  silk: (c, w, h) => { const cols = ['#7d1232', '#a51f3f', '#c4912f', '#5b0d2a']; for (let i = 0; i < 26; i++) { c.fillStyle = cols[i % 4]; c.beginPath(); c.moveTo(i * w / 44, 0); c.quadraticCurveTo(i * w / 60 + 30, h / 2, i * w / 40 - 8, h); c.lineTo((i + 1) * w / 40 - 8, h); c.quadraticCurveTo((i + 1) * w / 60 + 30, h / 2, (i + 1) * w / 44, 0); c.fill(); } c.fillStyle = '#5a0f22'; c.fillRect(w * .6, 0, w, h); c.fillStyle = '#d6a545'; c.fillRect(w * .6 - 6, 0, 6, h); text(c, 'ಕರಾವಳಿ ಸಿಲ್ಕ್ಸ್', w * .8, h * .26, h * .17, '#f4d489', { max: w * .36 }); text(c, 'Karavali Silks', w * .8, h * .5, h * .19, '#fff', { max: w * .37, font: 'Georgia, serif' }); text(c, 'Wedding sarees and handloom', w * .8, h * .69, h * .08, '#f0d9b0', { max: w * .36, weight: 500 }); text(c, 'Hampankatta, Mangaluru', w * .8, h * .84, h * .08, '#fff', { max: w * .36, weight: 500 }); },
  ply: (c, w, h) => { c.fillStyle = '#7fb51f'; c.fillRect(0, 0, w, h); c.fillStyle = '#9ccb35'; c.beginPath(); c.moveTo(0, h); c.lineTo(w * .5, 0); c.lineTo(w * .75, 0); c.lineTo(w * .2, h); c.fill(); for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#c99a5b' : '#a97838'; c.fillRect(w * .06, h * (.28 + i * .075), w * .33, h * .075); } c.fillStyle = '#e2bd84'; c.beginPath(); c.moveTo(w * .06, h * .28); c.lineTo(w * .13, h * .17); c.lineTo(w * .46, h * .17); c.lineTo(w * .39, h * .28); c.fill(); text(c, 'ಹಸಿರು ಪ್ಲೈವುಡ್', w * .7, h * .28, h * .2, '#123a12', { max: w * .5 }); text(c, 'Hasiru Plywood', w * .7, h * .55, h * .2, '#fff', { max: w * .5 }); text(c, 'Boards that last the monsoon', w * .7, h * .78, h * .09, '#123a12', { max: w * .5, weight: 600 }); },
  gold: (c, w, h) => { const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#0d4a48'); g.addColorStop(1, '#062b30'); c.fillStyle = g; c.fillRect(0, 0, w, h); for (let k = 0; k < 3; k++) for (let i = 0; i <= 26; i++) { const a = .25 + i / 26 * 2.64, R = h * (.5 + k * .12), x = w * .22 + Math.cos(a) * R * .5, y = h * .12 + Math.sin(a) * R; c.fillStyle = i % 2 ? '#e7bf5a' : '#b98524'; c.beginPath(); c.arc(x, y, h * .024, 0, 7); c.fill(); } c.fillStyle = '#b81c3a'; c.beginPath(); c.arc(w * .22, h * .9, h * .055, 0, 7); c.fill(); text(c, 'ತುಳುನಾಡು ಜ್ಯುವೆಲ್ಲರ್ಸ್', w * .72, h * .3, h * .17, '#f0cf7c', { max: w * .5 }); text(c, 'Tulunad Jewellers', w * .72, h * .56, h * .18, '#fff', { max: w * .5, font: 'Georgia, serif' }); text(c, 'Temple jewellery, hallmarked', w * .72, h * .78, h * .085, '#cfe3dc', { max: w * .5, weight: 500 }); },
  coffee: (c, w, h) => { c.fillStyle = '#3a1d10'; c.fillRect(0, 0, w, h); const r = rng(5); for (let i = 0; i < 150; i++) { c.save(); c.translate(r() * w * .46, h * (.45 + r() * .6)); c.rotate(r() * 6); c.fillStyle = r() < .5 ? '#5e3318' : '#24110a'; c.beginPath(); c.ellipse(0, 0, 13, 8, 0, 0, 7); c.fill(); c.strokeStyle = '#1a0b05'; c.beginPath(); c.moveTo(-10, 0); c.quadraticCurveTo(0, 5, 10, 0); c.stroke(); c.restore(); } c.fillStyle = '#c9ccce'; c.fillRect(w * .15, h * .3, w * .15, h * .48); c.fillRect(w * .13, h * .28, w * .19, h * .05); c.fillStyle = '#c98d55'; c.fillRect(w * .15, h * .2, w * .15, h * .09); text(c, 'ಗುರುಪುರ ಕಾಫಿ', w * .71, h * .32, h * .22, '#f6d9a0', { max: w * .5 }); text(c, 'Gurupura Coffee', w * .71, h * .6, h * .18, '#fff', { max: w * .5 }); text(c, 'Fresh filter powder', w * .71, h * .8, h * .1, '#e0b27a', { max: w * .45, weight: 500 }); },
  sofa: (c, w, h) => { c.fillStyle = '#dfe7ea'; c.fillRect(0, 0, w, h); c.fillStyle = '#c2b7a2'; c.fillRect(0, h * .78, w, h); c.fillStyle = '#23508f'; c.beginPath(); c.roundRect(w * .06, h * .36, w * .42, h * .3, 16); c.fill(); c.fillStyle = '#2f64ae'; c.beginPath(); c.roundRect(w * .1, h * .54, w * .17, h * .16, 8); c.roundRect(w * .275, h * .54, w * .17, h * .16, 8); c.fill(); c.fillStyle = '#1b4079'; c.beginPath(); c.roundRect(w * .03, h * .5, w * .07, h * .28, 10); c.roundRect(w * .44, h * .5, w * .07, h * .28, 10); c.fill(); c.fillRect(w * .08, h * .69, w * .38, h * .08); text(c, 'ಕೊಡಿಯಾಲ್ ಫರ್ನಿಚರ್', w * .75, h * .24, h * .15, '#a5181f', { max: w * .44 }); text(c, 'Kodial Furniture', w * .75, h * .45, h * .16, '#1b2c47', { max: w * .44 }); c.fillStyle = '#c4211f'; c.fillRect(w * .57, h * .58, w * .36, h * .2); text(c, 'Up to 40% off', w * .75, h * .685, h * .13, '#fff', { max: w * .34 }); },
  soap: (c, w, h) => { const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#4b2f84'); g.addColorStop(1, '#8b6cc0'); c.fillStyle = g; c.fillRect(0, 0, w, h); const r = rng(8); for (let i = 0; i < 44; i++) { const x = w * .6 + r() * w * .42, y = r() * h, R = 9 + r() * 11; for (let p = 0; p < 6; p++) { c.fillStyle = p % 2 ? '#fdfdf6' : '#ecebdc'; c.beginPath(); c.ellipse(x + Math.cos(p * 1.047) * R * .7, y + Math.sin(p * 1.047) * R * .7, R * .62, R * .32, p * 1.047, 0, 7); c.fill(); } c.fillStyle = '#e8d56a'; c.beginPath(); c.arc(x, y, R * .18, 0, 7); c.fill(); } text(c, 'ಮಲ್ಲಿಗೆ ಸೋಪ್', w * .28, h * .34, h * .22, '#fff', { max: w * .46 }); text(c, 'Mallige Soap', w * .28, h * .62, h * .18, '#ffe9a8', { max: w * .46, font: 'Georgia, serif' }); text(c, 'Jasmine from Udupi', w * .28, h * .82, h * .09, '#fff', { max: w * .44, weight: 500 }); },
  stay: (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f3a65a'); g.addColorStop(.5, '#f7d49a'); g.addColorStop(.51, '#2f7f92'); g.addColorStop(.78, '#1d5f74'); g.addColorStop(.79, '#d9bd88'); g.addColorStop(1, '#c9a86e'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#fff1cf'; c.beginPath(); c.arc(w * .3, h * .47, h * .09, 0, 7); c.fill(); c.strokeStyle = '#2b2014'; c.lineWidth = 8; for (const x of [.08, .16]) { c.beginPath(); c.moveTo(w * x, h); c.quadraticCurveTo(w * (x + .01), h * .5, w * (x + .05), h * .22); c.stroke(); c.lineWidth = 6; c.strokeStyle = '#173a1e'; for (let a = 0; a < 7; a++) { c.beginPath(); c.moveTo(w * (x + .05), h * .22); c.quadraticCurveTo(w * (x + .05) + Math.cos(a) * 34, h * .22 + Math.sin(a) * 26 - 16, w * (x + .05) + Math.cos(a) * 58, h * .22 + Math.sin(a) * 40 + 14); c.stroke(); } c.strokeStyle = '#2b2014'; c.lineWidth = 7; } text(c, 'ಕಡಲ ತೀರ', w * .68, h * .2, h * .19, '#7a1f12', { max: w * .5 }); text(c, 'Kadala Theera Homestay', w * .68, h * .4, h * .13, '#23180e', { max: w * .56 }); text(c, 'Someshwara beach', w * .7, h * .66, h * .1, '#fff', { max: w * .5 }); },
  paint: (c, w, h) => { const cols = ['#e2951b', '#1c1a19']; for (let i = -2; i < 16; i++) { c.fillStyle = cols[((i % 2) + 2) % 2]; c.beginPath(); c.moveTo(i * w * .045, 0); c.bezierCurveTo(i * w * .045 + 30, h * .3, i * w * .045 - 30, h * .7, i * w * .045 + 10, h); c.lineTo((i + 1) * w * .045 + 10, h); c.bezierCurveTo((i + 1) * w * .045 - 30, h * .7, (i + 1) * w * .045 + 30, h * .3, (i + 1) * w * .045, 0); c.fill(); } c.fillStyle = '#f7f2e6'; c.beginPath(); c.moveTo(w * .38, 0); c.lineTo(w, 0); c.lineTo(w, h); c.lineTo(w * .32, h); c.fill(); text(c, 'ಪಿಲಿ ಪೇಂಟ್ಸ್', w * .68, h * .28, h * .22, '#c4541a', { max: w * .54 }); text(c, 'Pili Paints', w * .68, h * .55, h * .22, '#1c1a19', { max: w * .54 }); text(c, 'Seven year exterior emulsion', w * .68, h * .79, h * .09, '#444', { max: w * .54, weight: 500 }); },
  tiles: (c, w, h) => { const r = rng(3); for (let x = 0; x < 9; x++) for (let y = 0; y < 6; y++) { const s = h / 6, v = 52 + r() * 22; c.fillStyle = `hsl(${188 + r() * 22},38%,${v}%)`; c.fillRect(x * s, y * s, s - 2, s - 2); c.strokeStyle = `hsl(200,45%,${v - 24}%)`; c.lineWidth = 3; c.beginPath(); c.arc(x * s, y * s, s * .72, 0, 1.57); c.arc((x + 1) * s, (y + 1) * s, s * .72, 3.14, 4.71); c.stroke(); } c.fillStyle = '#17395a'; c.fillRect(w * .48, 0, w, h); text(c, 'ನೇತ್ರಾವತಿ ಟೈಲ್ಸ್', w * .74, h * .28, h * .19, '#ffd36b', { max: w * .47 }); text(c, 'Nethravathi Tiles', w * .74, h * .53, h * .17, '#fff', { max: w * .47 }); text(c, 'Floor, wall and roof. Kottara', w * .74, h * .77, h * .09, '#c6dcec', { max: w * .47, weight: 500 }); },
  oil: (c, w, h) => { c.fillStyle = '#f2e9c9'; c.fillRect(0, 0, w, h); c.fillStyle = '#2f7a3a'; c.fillRect(0, h * .82, w, h); c.fillStyle = '#f0dc8a'; c.beginPath(); c.roundRect(w * .12, h * .24, w * .14, h * .62, 12); c.fill(); c.fillStyle = '#2f7a3a'; c.fillRect(w * .16, h * .1, w * .06, h * .15); c.fillRect(w * .12, h * .44, w * .14, h * .22); c.fillStyle = '#5b3a1e'; c.beginPath(); c.arc(w * .36, h * .7, h * .17, 0, 7); c.fill(); c.fillStyle = '#fffdf2'; c.beginPath(); c.ellipse(w * .36, h * .66, h * .15, h * .1, 0, 0, 7); c.fill(); text(c, 'ಕಲ್ಪವೃಕ್ಷ ತೆಂಗಿನ ಎಣ್ಣೆ', w * .73, h * .28, h * .16, '#1f5a2a', { max: w * .48 }); text(c, 'Kalpavriksha', w * .73, h * .5, h * .18, '#7a2a12', { max: w * .48, font: 'Georgia, serif' }); text(c, 'Pure coconut oil', w * .73, h * .68, h * .1, '#333', { max: w * .45, weight: 500 }); },
  ice: (c, w, h) => { c.fillStyle = '#e8578a'; c.fillRect(0, 0, w, h); c.fillStyle = '#f59ab9'; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(i * w / 8, h, h * .2, 0, 7); c.fill(); } c.fillStyle = '#d79b4e'; c.beginPath(); c.moveTo(w * .14, h * .5); c.lineTo(w * .3, h * .5); c.lineTo(w * .22, h * .97); c.fill(); for (const [x, y, k] of [[.18, .4, '#f7efd2'], [.26, .4, '#7a4022'], [.22, .24, '#9fd3a8']]) { c.fillStyle = k; c.beginPath(); c.arc(w * x, h * y, h * .14, 0, 7); c.fill(); } text(c, 'ಸಮುದ್ರ ಐಸ್ ಕ್ರೀಮ್', w * .67, h * .3, h * .2, '#fff', { max: w * .56 }); text(c, 'Samudra Ice Cream', w * .67, h * .56, h * .17, '#fff7c9', { max: w * .56 }); text(c, 'Tender coconut, gadbad, mango', w * .67, h * .77, h * .09, '#fff', { max: w * .54, weight: 500 }); },
};

// ---------------------------------------------------------------- geometry

class Painter {
  constructor(materials) { this.m = materials; this.reset(); }
  reset() { this.b = {}; for (const k in this.m) this.b[k] = { p: [], n: [], t: [], c: [] }; }
  tri(k, P, N, T, C) { const b = this.b[k]; for (let i = 0; i < 3; i++) { b.p.push(...P[i]); b.n.push(...N[i]); b.t.push(...T[i]); b.c.push(...C[i]); } }
  flush(ctx, s) {
    for (const k in this.b) { const b = this.b[k]; if (!b.p.length) continue; const g = new THREE.BufferGeometry(); for (const [name, a, size] of [['position', b.p, 3], ['normal', b.n, 3], ['uv', b.t, 2], ['color', b.c, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, size)); ctx.add(g, this.m[k].material, s, { cast: this.m[k].cast, receive: true }); }
    this.reset();
  }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Local frame on a wall: x runs left to right as seen from outside, y up, z outward from the wall.
class Frame {
  constructor(P, x, z, dx, dz, W = 0, y = 0) { Object.assign(this, { P, ox: x, oz: z, dx, dz, W, oy: y }); }
  static between(P, a, b, y = 0) { const W = Math.hypot(b[0] - a[0], b[1] - a[1]); return new Frame(P, a[0], a[1], (b[0] - a[0]) / W, (b[1] - a[1]) / W, W, y); }
  w(p) { return [this.ox + this.dx * p[0] - this.dz * p[2], this.oy + p[1], this.oz + this.dz * p[0] + this.dx * p[2]]; }
  // Child frame at (x, z), turned by quarter turns: 0 same way, 1 faces right, 2 faces back, 3 faces left.
  child(x, z, turn = 0, W = 0, y = 0) { const o = this.w([x, y, z]), d = [[this.dx, this.dz], [this.dz, -this.dx], [-this.dx, -this.dz], [-this.dz, this.dx]][turn]; return new Frame(this.P, o[0], o[2], d[0], d[1], W, o[1]); }
  rotated(x, z, a, W = 0, y = 0) { const o = this.w([x, y, z]), c = Math.cos(a), s = Math.sin(a); return new Frame(this.P, o[0], o[2], this.dx * c - this.dz * s, this.dz * c + this.dx * s, W, o[1]); }
  // Four outward walls of the box x0..x1, z0..z1.
  walls(x0, x1, z0, z1) { return [this.child(x0, z1, 0, x1 - x0), this.child(x1, z1, 1, z1 - z0), this.child(x1, z0, 2, x1 - x0), this.child(x0, z0, 3, z1 - z0)]; }
  // Corners run counter-clockwise from bottom left. col is one colour or four.
  quad(k, a, b, c, d, col = '#fff', uv, normal) {
    const W = [a, b, c, d].map(p => this.w(p)), n = normal || unit(cross(sub(W[1], W[0]), sub(W[3], W[0]))), n4 = [n, n, n, n];
    let T; if (uv && uv.length === 4 && !Array.isArray(uv[0])) T = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
    else T = uv || W.map(p => Math.abs(n[1]) > .7 ? [p[0] / SOLID_M, (p[2] / SOLID_M) % 1 * .6] : [(p[0] * 1.13 + p[2]) / SOLID_M, .08 + p[1] / SOLID_M * .42]);
    const C = Array.isArray(col) && col.length === 4 ? col.map(rgb) : Array(4).fill(rgb(col));
    for (const t of [[0, 1, 2], [0, 2, 3]]) this.P.tri(k, t.map(i => W[i]), t.map(i => n4[i]), t.map(i => T[i]), t.map(i => C[i]));
  }
  // faces: subset of f(ront) b(ack) l r t(op) u(nder)
  box(x0, x1, y0, y1, z0, z1, col, faces = 'fblrtu', k = 'solid') {
    const q = (...p) => this.quad(k, ...p);
    if (faces.includes('f')) q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col);
    if (faces.includes('b')) q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col);
    if (faces.includes('l')) q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col);
    if (faces.includes('r')) q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col);
    if (faces.includes('t')) q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col);
    if (faces.includes('u')) q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col);
  }
  beam(a, b, t, col) { // square bar between two points
    const d = unit(sub(b, a)), s = unit(cross(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), u = cross(s, d), h = t / 2, at = (p, i, j) => [0, 1, 2].map(k => p[k] + s[k] * i * h + u[k] * j * h);
    for (const [i, j, k, l] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) this.quad('solid', at(a, i, j), at(a, k, l), at(b, k, l), at(b, i, j), col);
  }
  // Smooth surface through rows of points; outward is up when rows go from eave to top and points run left to right.
  surface(k, rows, col, uvScale = SOLID_M, closed = false) {
    const m = rows[0].length, W = rows.map(r => r.map(p => this.w(p))), N = rows.map((_, i) => rows[0].map((_, j) => {
      const l = closed ? (j + m - 1) % m : Math.max(0, j - 1), r = closed ? (j + 1) % m : Math.min(m - 1, j + 1), d = Math.max(0, i - 1), u = Math.min(rows.length - 1, i + 1);
      return unit(cross(sub(W[i][r], W[i][l]), sub(W[u][j], W[d][j])));
    }));
    const pick = typeof col === 'function' ? col : () => col, e = closed ? m : m - 1;
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < e; j++) {
      const q = [[i, j], [i, (j + 1) % m], [i + 1, (j + 1) % m], [i + 1, j]], uv = [[j, i], [j + 1, i], [j + 1, i + 1], [j, i + 1]].map(v => [v[0] * 1.5 / uvScale, .1 + v[1] * .8 / uvScale]);
      for (const t of [[0, 1, 2], [0, 2, 3]]) this.P.tri(k, t.map(x => W[q[x][0]][q[x][1]]), t.map(x => N[q[x][0]][q[x][1]]), t.map(x => uv[x]), t.map(x => rgb(pick(...q[x]))));
    }
  }
  cyl(x, z, y0, y1, r0, r1, col, seg = 10, k = 'solid') { const ring = (r, y) => Array.from({ length: seg }, (_, i) => [x + Math.sin(i / seg * 6.2832) * r, y, z + Math.cos(i / seg * 6.2832) * r]); this.surface(k, [ring(r0, y0), ring(r1, y1)], col, SOLID_M, true); if (r1 > .12) this.surface(k, [ring(r1, y1), ring(.001, y1)], col, SOLID_M, true); }
  sign(rect, x0, x1, y0, y1, z, back = '#4b4b49', depth = .12) { this.quad('sign', [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], '#fff', rect); if (back) this.box(x0, x1, y0, y1, z - depth, z - .012, back, 'fblrtu'); }
  // Crossed leaf cards. Normals lean up, so the light on them is soft.
  plant(rect, x, z, y, w, h, tint = '#fff', n = 3, turn = 0) { for (let i = 0; i < n; i++) { const a = turn + i / n * Math.PI, c = Math.cos(a) * w / 2, s = Math.sin(a) * w / 2, N = unit([-this.dz * .3, 1, this.dx * .3]); const p = [[x - c, y, z - s], [x + c, y, z + s], [x + c, y + h, z + s], [x - c, y + h, z - s]]; this.quad('sign', p[0], p[1], p[2], p[3], tint, rect, N); this.quad('sign', p[1], p[0], p[3], p[2], tint, [rect[2], rect[1], rect[0], rect[3]], N); } }

  // Wall with real holes. Rain dirt darkens the top, laterite splash reddens the foot.
  wall(y0, y1, holes, col, { x0 = 0, x1 = this.W, splash = true, top = y1 } = {}) {
    const ys = new Set([y0, y1]); if (splash) { ys.add(Math.min(y1, y0 + .22)); ys.add(Math.min(y1, y0 + .9)); } if (y1 - y0 > 2.4) ys.add(y1 - .5); for (const h of holes) { ys.add(h.y0); ys.add(h.y1); }
    const Y = [...ys].filter(y => y >= y0 && y <= y1).sort((a, b) => a - b), tall = Math.max(SOLID_M, top - y0), base = rgb(col), foot = mix(shade(base, .62), '#7a4a32', .32), high = shade(base, .8);
    const at = y => { if (splash && y < y0 + .9) { const k = (y - y0) / .9; return mix(foot, base, Math.min(1, k * k * .5 + k * .5)); } return y1 - y0 > 2.4 && y > y1 - .5 ? mix(high, base, (y1 - y) / .5) : base; };
    for (let i = 0; i < Y.length - 1; i++) {
      const a = Y[i], b = Y[i + 1]; if (b - a < .001) continue; let x = x0; const mid = (a + b) / 2, ca = at(a), cb = at(b);
      const put = (l, r) => { if (r - l > .001) { const u = l / SOLID_M + this.ox * .037, u2 = u + (r - l) / SOLID_M; this.quad('solid', [l, a, 0], [r, a, 0], [r, b, 0], [l, b, 0], [ca, ca, cb, cb], [[u, 1 - (top - a) / tall], [u2, 1 - (top - a) / tall], [u2, 1 - (top - b) / tall], [u, 1 - (top - b) / tall]]); } };
      for (const h of holes.filter(h => h.y0 < mid && h.y1 > mid).sort((p, q) => p.x0 - q.x0)) { put(x, h.x0); x = Math.max(x, h.x1); } put(x, x1);
    }
  }
  // Fills one hole: reveals, glazing, frame, mullions, sunshade, sill.
  opening(o, col) {
    const { x0, x1, y0, y1, depth = .2, cell = 'dark', frame = '#d9d7cf', mull = 1, trans = 0, bar = .06, chajja = 0, chajjaCol = col, sill = .06, tint = '#fff', repeat = 1 } = o, r = shade(col, .74), z = -depth;
    this.quad('solid', [x0, y0, 0], [x0, y0, z], [x0, y1, z], [x0, y1, 0], r); this.quad('solid', [x1, y0, z], [x1, y0, 0], [x1, y1, 0], [x1, y1, z], r);
    this.quad('solid', [x0, y1, z], [x1, y1, z], [x1, y1, 0], [x0, y1, 0], shade(col, .55)); this.quad('solid', [x0, y0, 0], [x1, y0, 0], [x1, y0, z], [x0, y0, z], r);
    const i = CELL[cell], e = .006, u0 = (i % 4) / 4 + e, v0 = 1 - (Math.floor(i / 4) + 1) / 4 + e, d = .25 - 2 * e, w = (x1 - x0) / repeat;
    for (let k = 0; k < repeat; k++) this.quad('glass', [x0 + k * w, y0, z], [x0 + (k + 1) * w, y0, z], [x0 + (k + 1) * w, y1, z], [x0 + k * w, y1, z], tint, [u0, v0, u0 + d, v0 + d]);
    if (frame) { const f = z + .05, q = (a, b, c, e2) => this.quad('solid', [a, c, f], [b, c, f], [b, e2, f], [a, e2, f], frame); q(x0, x0 + bar, y0, y1); q(x1 - bar, x1, y0, y1); q(x0 + bar, x1 - bar, y0, y0 + bar); q(x0 + bar, x1 - bar, y1 - bar, y1); for (let k = 1; k <= mull; k++) { const x = x0 + (x1 - x0) * k / (mull + 1); q(x - bar / 2, x + bar / 2, y0 + bar, y1 - bar); } for (let k = 1; k <= trans; k++) { const y = y0 + (y1 - y0) * k / (trans + 1); q(x0 + bar, x1 - bar, y - bar / 2, y + bar / 2); } }
    if (chajja) this.box(x0 - .18, x1 + .18, y1 + .06, y1 + .14, 0, chajja, shade(chajjaCol, .9), 'flrtu');
    if (sill) this.box(x0 - .08, x1 + .08, y0 - .07, y0, 0, sill, shade(col, .86), 'flrtu');
  }
  facade(y0, y1, holes, col, opt) { this.wall(y0, y1, holes, col, opt); for (const h of holes) if (!h.empty) this.opening(h, opt?.reveal || col); }
  // Window holes on a regular bay rhythm.
  bays(y, h, w, pitch, o = {}, margin = 1) { const n = Math.max(1, Math.floor((this.W - margin * 2 + pitch - w) / pitch)), start = (this.W - (n - 1) * pitch) / 2; return Array.from({ length: n }, (_, i) => { const c = start + i * pitch, extra = typeof o === 'function' ? o(i, n, c) : o; return extra && { x0: c - w / 2, x1: c + w / 2, y0: y, y1: y + h, ...extra }; }).filter(Boolean); }
  // Hipped tile roof over x0..x1, z0..z1 (already including the overhang), with a slab under the eaves.
  hip(x0, x1, z0, z1, y, rise, { slab = '#d8cdb2', tint = [1.5, 1.25, 1.15], seed = 1, gable = false } = {}) {
    const r = rng(seed), alongX = x1 - x0 >= z1 - z0, half = Math.min(x1 - x0, z1 - z0) / 2, inset = gable ? 0 : half, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (slab) this.box(x0, x1, y - .2, y, z0, z1, slab);
    const A = alongX ? [x0 + inset, y + rise, cz] : [cx, y + rise, z1 - inset], B = alongX ? [x1 - inset, y + rise, cz] : [cx, y + rise, z0 + inset];
    const slope = (l, rt, tr, tl) => { const n = Math.max(1, Math.round(Math.hypot(...sub(rt, l)) / 3.5)), m = 3, len = Math.hypot(...sub(rt, l)), up = Math.hypot(half, rise), g = Array.from({ length: (n + 1) * (m + 1) }, () => { const k = .72 + r() * .5; return [tint[0] * k, tint[1] * k * (.9 + r() * .2), tint[2] * k]; });
      const p = (i, j) => lerp3(lerp3(l, rt, i / n), lerp3(tl, tr, i / n), j / m), uvAt = (i, j) => { const top0 = Math.hypot(tl[0] - l[0], tl[2] - l[2]) > half + .01 ? inset : 0, sh = gable ? 0 : top0; return [(sh * j / m + (len - 2 * sh) * 0 + i / n * (len - 2 * sh * j / m)) / 5, up * j / m / 5]; };
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const id = (a, b) => g[b * (n + 1) + a]; this.quad('tile', p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)], [uvAt(i, j), uvAt(i + 1, j), uvAt(i + 1, j + 1), uvAt(i, j + 1)], this.normalOf(l, rt, tl === tr ? tl : lerp3(tl, tr, .5))); } };
    const a = [x0, y, z1], b = [x1, y, z1], c = [x1, y, z0], d = [x0, y, z0];
    if (alongX) { slope(a, b, B, A); slope(c, d, A, B); if (!gable) { slope(b, c, B, B); slope(d, a, A, A); } } else { slope(b, c, B, A); slope(d, a, A, B); if (!gable) { slope(a, b, A, A); slope(c, d, B, B); } }
    const ridge = '#8a4a30'; this.beam(lerp3(A, B, .001), B, .24, ridge); if (!gable) for (const [e, t] of alongX ? [[a, A], [d, A], [b, B], [c, B]] : [[a, A], [b, A], [c, B], [d, B]]) this.beam(e, t, .2, ridge);
    return [A, B];
  }
  normalOf(a, b, c) { const [p, q, r] = [a, b, c].map(v => this.w(v)); return unit(cross(sub(q, p), sub(r, p))); }
  ac(x, y, z = 0) { this.box(x - .42, x + .42, y, y + .58, z + .06, z + .38, '#c9c8c0', 'flrtu'); this.cylFace(x + .1, y + .29, z + .385, .22, '#4a4b49'); this.box(x - .4, x - .36, y - .2, y, z, z + .36, '#555', 'flr'); this.box(x + .36, x + .4, y - .2, y, z, z + .36, '#555', 'flr'); }
  cylFace(x, y, z, r, col, seg = 8) { for (let i = 0; i < seg; i += 2) { const p = k => [x + Math.cos(k / seg * 6.2832) * r, y + Math.sin(k / seg * 6.2832) * r, z]; this.quad('solid', [x, y, z], p(i), p(i + 1), p(i + 2), col); } }
  tank(x, z, y, col = '#1d1e20', r = .75, h = 1.5) { this.box(x - .7, x + .7, y, y + .5, z - .7, z + .7, '#9a978e', 'fblr'); this.cyl(x, z, y + .5, y + .5 + h, r, r, col, 10); this.cyl(x, z, y + .5 + h, y + .75 + h, r, .25, shade(col, 1.2), 10); }
  pipe(x, y0, y1, col = '#b9b2a0', z = .07) { this.box(x - .05, x + .05, y0, y1, z - .05, z + .05, col, 'flr'); }
}

// Outward-facing wall frames of a world-space footprint, keeping the OSM edge order when possible.
function edges(P, pts) {
  let a = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; });
  const list = a > 0 ? [...pts].reverse() : pts; return list.map((p, i) => Frame.between(P, p, list[(i + 1) % list.length]));
}
function flatRoof(P, pts, y, col = '#8d8a80') {
  const v = pts.map(p => new THREE.Vector2(p[0], p[1])), n = [0, 1, 0], c = rgb(col);
  for (const t of THREE.ShapeUtils.triangulateShape(v, [])) { let q = t.map(i => [pts[i][0], y, pts[i][1]]); if (cross(sub(q[1], q[0]), sub(q[2], q[0]))[1] < 0) q = [q[0], q[2], q[1]]; P.tri('solid', q, [n, n, n], q.map(p => [p[0] / SOLID_M, (p[2] / SOLID_M % 1) * .6]), [c, c, c]); }
}

// ---------------------------------------------------------------- build

export function build(ctx) {
  const { spine, colliders } = ctx;
  const plaster = new THREE.MeshStandardMaterial({ map: plasterTexture(), vertexColors: true, roughness: .92 });
  const glass = new THREE.MeshStandardMaterial({ map: glassTexture(), vertexColors: true, roughness: .13, metalness: .1, envMapIntensity: .8 });
  const tile = new THREE.MeshStandardMaterial({ map: photo('clay_roof_tiles_color.jpg'), normalMap: photo('clay_roof_tiles_normal.jpg'), vertexColors: true, roughness: .95 });
  for (const t of [tile.map, tile.normalMap]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const main = new Atlas(2048), north = new Atlas(2048);
  const painter = atlas => new Painter({ solid: { material: plaster, cast: true }, glass: { material: glass, cast: false }, tile: { material: tile, cast: true }, sign: { material: atlas.material, cast: false } });
  const P = painter(main), Q = painter(north);
  const su = (s, u) => { const v = spine.at(s, u); return [v.x, v.z]; };
  const between = (pen, s0, u0, s1, u1) => Frame.between(pen, su(s0, u0), su(s1, u1));
  const find = id => ctx.buildings.find(b => b.id === id);
  const solidPoly = pts => colliders.push({ pts });
  const local = (f, list) => list.map(([x, z]) => { const p = f.w([x, 0, z]); return [p[0], p[2]]; });
  // Forecourt paving between the footpath and a facade, following the road.
  const apron = (pen, s0, s1, side, u0, u1, col, y = .13, step = 8) => { for (let s = s0; s < s1 - .01; s += step) { const e = Math.min(s1, s + step), a = su(s, side * u0), b = su(e, side * u0), c = su(e, side * u1), d = su(s, side * u1), q = side > 0 ? [b, a, d, c] : [a, b, c, d]; const f = new Frame(pen, 0, 0, 1, 0), k = shade(col, .93 + ((s * 7) % 5) * .03); f.quad('solid', ...q.map(p => [p[0], y, p[1]]), k, null, [0, 1, 0]); f.box(0, 0, 0, 0, 0, 0, col, ''); } };
  // Compound wall on the building line, in short pieces that follow the curve. gaps: [[s0, s1], ...]
  const compound = (pen, s0, s1, side, u, { h = 1.5, col = '#d6c39c', cope = '#9c8f78', rail = 0, gaps = [], pitch = 4, pillar = .36 }) => {
    const cuts = []; let from = s0; for (const g of [...gaps].sort((a, b) => a[0] - b[0])) { cuts.push([from, g[0]]); from = g[1]; } cuts.push([from, s1]);
    for (const [a, b] of cuts) { if (b - a < .6) continue; const n = Math.max(1, Math.round((b - a) / pitch)); for (let i = 0; i <= n; i++) {
      const s = a + (b - a) * i / n; if (i < n) { const e = a + (b - a) * (i + 1) / n, f = side < 0 ? between(pen, s, -u, e, -u) : between(pen, e, u, s, u); f.wall(.1, h, [], col, { top: h + 2.6 }); const bk = f.child(f.W, -.2, 2, f.W); bk.wall(.1, h, [], col, { top: h + 2.6 }); f.box(-.02, f.W + .02, h, h + .09, -.26, .06, cope);
        if (rail) { for (let x = .15; x < f.W; x += .16) f.box(x - .012, x + .012, h + .09, h + rail, -.112, -.088, '#26282a', 'fblr'); f.box(0, f.W, h + rail, h + rail + .04, -.12, -.08, '#26282a'); }
        solidPoly(local(f, [[0, .05], [f.W, .05], [f.W, -.25], [0, -.25]])); }
      const p = side < 0 ? between(pen, s - .5, -u, s + .5, -u) : between(pen, s + .5, u, s - .5, u), k = pillar / 2, x = p.W / 2; p.box(x - k, x + k, .1, h + rail + .25, -.1 - k, -.1 + k, shade(col, .96), 'fblr'); p.box(x - k - .06, x + k + .06, h + rail + .25, h + rail + .35, -.16 - k, -.04 + k, cope);
    } }
  };
  const gate = (pen, s0, s1, side, u, h, col, open = 1.1) => { for (const [s, dir] of [[s0, 1], [s1, -1]]) { const w = (s1 - s0) / 2 - .1, base = side < 0 ? between(pen, s, -u, s + dir, -u) : between(pen, s, u, s + dir, u), a = open * (side < 0 ? 1 : -1) * dir * (1), f = base.rotated(0, 0, a * (side < 0 ? 1 : 1)); f.box(0, w, .25, .32, -.03, .03, col); f.box(0, w, h - .07, h, -.03, .03, col); f.box(0, w, .9, .96, -.025, .025, col); for (let x = .04; x <= w; x += .15) f.box(x - .015, x + .015, .25, h, -.015, .015, col, 'fblr'); } };

  const leaf = { bush: leaves(main, 192, 128, 4), pot: leaves(main, 96, 128, 9, { tone: 86, dense: 200 }), tall: leaves(main, 128, 256, 6, { tone: 76, dense: 520, spread: .42 }) };
  const rolled = atlas => atlas.add(128, 128, (c, w, h) => { for (let y = 0; y < h; y += 8) { const g = c.createLinearGradient(0, y, 0, y + 8); g.addColorStop(0, '#a9adab'); g.addColorStop(.6, '#7d8281'); g.addColorStop(1, '#4c5050'); c.fillStyle = g; c.fillRect(0, y, w, 8); } c.fillStyle = 'rgba(120,70,40,.25)'; c.fillRect(0, h - 18, w, 18); });
  const shutter = rolled(main);
  const signs = SHOPS.map(s => shopSign(main, ...s));
  const pot = (f, x, z, y, k, r) => { const c = ['#9c4a2c', '#8a3f28', '#b5b0a4', '#a85636'][(r() * 4) | 0]; f.cyl(x, z, y, y + .34 * k, .13 * k, .19 * k, c, 7); f.plant(leaf.pot, x, z, y + .28 * k, .62 * k + r() * .2, .6 * k + r() * .5, '#fff', 2, r() * 3); };
  // Row of shops in a facade: shopfront holes with signs over them.
  const shopRow = (f, y0, top, n, r, { list = signs, signH = .8, col = '#cfc8b8', start = 0, x0 = .4, x1 = f.W - .4, step = 0, cells = ['shopA', 'shopB', 'shopC'], roll = shutter } = {}) => {
    const holes = [], w = (x1 - x0) / n; for (let i = 0; i < n; i++) { const a = x0 + i * w + .12, b = x0 + (i + 1) * w - .12, shut = r() < .16; holes.push({ x0: a, x1: b, y0: y0 + step, y1: top - signH, depth: .55, cell: cells[(r() * cells.length) | 0], frame: r() < .5 ? '#8f9494' : '#3a3a38', mull: 2, trans: 0, sill: 0, empty: false, repeat: Math.max(1, Math.round((b - a) / 2.6)) });
      if (shut) f.sign(roll, a, b, y0 + step, top - signH, -.2, null); const k = (start + i) % list.length; f.sign(list[k], a - .06, b + .06, top - signH + .03, top - .02, .2 + r() * .1, '#55534e', .2); }
    return holes;
  };

  // ---------- SDM colleges (east, 336 to 402): cream blocks, tiled hips, chajjas over every window
  {
    const cream = '#e6d6ab', trim = '#f3ecd8', r = rng(336), H = 11.4;
    const college = (id, roofs) => {
      const b = find(id); solidPoly(b.pts);
      for (const f of edges(P, b.pts)) {
        const holes = []; for (let fl = 0; fl < 3; fl++) holes.push(...f.bays(1.35 + fl * 3.6, 1.55, 1.7, 3.3, i => ({ cell: ['dark', 'half', 'bars', 'dark', 'curtain2'][(r() * 5) | 0], frame: '#7b6a50', mull: 2, trans: 1, chajja: .55, chajjaCol: trim }), .8));
        f.facade(.1, H, holes, cream); for (let fl = 1; fl < 3; fl++) f.box(0, f.W, .1 + fl * 3.6, .32 + fl * 3.6, 0, .08, trim, 'ftu'); f.box(0, f.W, .1, .75, 0, .06, '#8e4b36', 'ft');
        for (let x = 0; x <= f.W + .01; x += Math.max(3.3, f.W)) f.box(x - .2, x + .2, .1, H, 0, .12, trim, 'flr'); if (f.W > 12) { f.pipe(f.W * .33, .2, H); f.ac(f.W * .62, 5.2); }
      }
      roofs();
    };
    const hipSU = (s0, s1, u0, u1, seed) => { const f = between(P, s1, u0, s0, u0); f.hip(-.9, f.W + .9, -(u1 - u0) - .9, .9, H + .2, Math.min(s1 - s0, u1 - u0) * .29, { seed, slab: trim }); };
    college(103738568, () => { hipSU(336, 381, 38.7, 57.8, 4); hipSU(336, 348, 52, 78, 5); hipSU(336, 388, 65, 80, 6); });
    college(103738570, () => { hipSU(386.3, 402.3, 41.8, 58.2, 7); hipSU(395, 402.3, 52, 82.9, 8); });
    // Entrance porch, name boards, yard and compound wall.
    const f = between(P, 381, 38.45, 336, 39.45), m = f.W / 2; f.box(m - 4, m + 4, 3.5, 3.95, 0, 4.2, trim); for (const x of [-3.6, 3.6]) for (const z of [3.8]) f.box(m + x - .25, m + x + .25, .1, 3.5, z - .25, z + .25, trim, 'fblr'); f.box(m - 4.6, m + 4.6, .1, .3, 0, 5, '#a8a296'); f.hip(m - 4.4, m + 4.4, -.1, 4.6, 4, 1.4, { seed: 9, slab: null });
    f.sign(letters(main, 'SDM College of Business Management', 512, 48, '#6b1d18'), m - 7.5, m + 7.5, 7.55, 8.5, .2, trim, .12);
    apron(P, 336, 402, 1, 12.6, 38.6, '#9b8a74'); compound(P, 335, 402.5, 1, 12.4, { h: 1.75, col: '#dccb9f', cope: '#8e4b36', gaps: [[362, 369]] }); gate(P, 362, 369, 1, 12.5, 2, '#3b2a22');
    const g = between(P, 381.5, 12.4, 369.9, 12.4); g.box(1, 9.4, 1.8, 3.1, -.35, -.05, trim); g.sign(shopSign(main, 'SDM Law College, Mangaluru', 'ಎಸ್.ಡಿ.ಎಂ. ಕಾನೂನು ಕಾಲೇಜು', '#6b1d18', '#fff', '#f3d58a', 512, 80), 1.1, 9.3, 1.88, 3.02, -.03, null);
    for (let i = 0; i < 16; i++) { const s = 337 + i * 4.1; if (s > 359 && s < 372) continue; const p = between(P, s + 1, 14, s, 14); p.plant(leaf.bush, 0, -r() * .5, .1, 2.2 + r(), 1.4 + r() * .9, '#fff', 3, r() * 3); }
    P.flush(ctx, 372);
  }

  // ---------- Empire Mall (west, 413 to 468). Exterior is an approximation: only the inside is photographed.
  {
    const b = find(143832344), r = rng(41), H = 19.6, front = Frame.between(P, su(412.9, -12.4), su(468, -10.4)), W = front.W, silver = '#b9bcbc', wine = '#6f2130', stone = '#cfc6b4'; solidPoly(b.pts);
    const es = edges(P, b.pts), isFront = f => { const q = spine.locate(f.ox, f.oz), e = spine.locate(...[f.ox + f.dx * f.W, f.oz + f.dz * f.W]); return Math.max(Math.abs(q.u), Math.abs(e.u)) < 14; };
    for (const f of es) { if (isFront(f)) continue; const holes = []; for (let fl = 1; fl < 5; fl++) holes.push(...f.bays(1 + fl * 3.9, 1.5, 2, 5.6, () => r() < .3 ? null : { cell: 'tint2', frame: '#5a5f60', chajja: .4 }, 2)); f.facade(.1, H, holes, stone); f.box(0, f.W, H - .5, H, 0, .15, silver, 'flru'); f.pipe(3, .2, H - 1); f.pipe(f.W - 4, .2, H - 1); for (let k = 0; k < 4; k++) f.ac(6 + k * 5.6 + 2.6, 4 + ((r() * 3) | 0) * 3.9); }
    flatRoof(P, b.pts, H - .02);
    // Ground floor: recessed shops behind square columns. First to fourth: cladding towers around a curtain wall.
    const shopY = 4.4, inner = front.child(0, -2.2, 0, W); inner.facade(.32, shopY, shopRow(inner, .32, shopY, 11, r, { step: 0, signH: .95 }), stone, { splash: false });
    front.box(0, W, .1, .32, -2.2, .05, '#8b8880', 'ft'); front.quad('solid', [0, shopY, -2.2], [W, shopY, -2.2], [W, shopY, 0], [0, shopY, 0], '#8c8980'); for (let i = 0; i <= 11; i++) { const x = .35 + i * (W - .7) / 11; front.box(x - .35, x + .35, .3, shopY, -.75, -.03, '#8f8a80', 'fblr'); front.box(x - .37, x + .37, .3, .8, -.77, -.01, '#4e4a45', 'fblrt'); }
    for (const [x, t] of [[0, 3], [W, 1]]) front.child(x, t === 3 ? -2.2 : 0, t, 2.2).wall(.1, shopY, [], stone);
    front.box(0, W, shopY, shopY + 1.1, 0, .28, silver, 'flrtu');
    const panel = (x0, x1, y0, y1, col, nx, ny, z = .12) => { front.box(x0, x1, y0, y1, 0, z, col, 'flrtu'); for (let i = 0; i <= nx; i++) { const x = x0 + (x1 - x0) * i / nx; front.quad('solid', [x - .012, y0, z + .004], [x + .012, y0, z + .004], [x + .012, y1, z + .004], [x - .012, y1, z + .004], '#4c4c4a'); } for (let i = 0; i <= ny; i++) { const y = y0 + (y1 - y0) * i / ny; front.quad('solid', [x0, y - .012, z + .004], [x1, y - .012, z + .004], [x1, y + .012, z + .004], [x0, y + .012, z + .004], '#4c4c4a'); } };
    const y0 = shopY + 1.1; panel(0, 9, y0, H, silver, 6, 12); panel(W - 13, W, y0, H + 1.4, wine, 9, 13, .3); panel(9, W - 13, H - 1.5, H, silver, 22, 1, .2);
    const glassW = W - 22, rows = 4, cols = 15, cw = glassW / cols, ch = (H - 1.5 - y0) / rows; // curtain wall, slightly uneven panes
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const x = 9 + i * cw, y = y0 + j * ch, k = .75 + r() * .5, c = CELL[r() < .72 ? 'tint' : r() < .5 ? 'tint2' : 'curtain2'], u = (c % 4) / 4 + .006, v = 1 - (Math.floor(c / 4) + 1) / 4 + .006, t = (r() - .5) * .02; front.quad('glass', [x, y + .75, t], [x + cw, y + .75, -t], [x + cw, y + ch, t], [x, y + ch, -t], [k, k, k], [u, v, u + .238, v + .238]); front.quad('solid', [x, y, .01], [x + cw, y, .01], [x + cw, y + .75, .01], [x, y + .75, .01], shade('#5f6f74', .85 + r() * .2)); }
    for (let i = 0; i <= cols; i++) front.box(9 + i * cw - .04, 9 + i * cw + .04, y0, H - 1.5, 0, .14, '#c9cccc', 'flr'); for (let j = 0; j <= rows; j++) { front.box(9, W - 13, y0 + j * ch - .04, y0 + j * ch + .04, 0, .1, '#c9cccc', 'ftu'); front.box(9, W - 13, y0 + j * ch + .72, y0 + j * ch + .78, 0, .08, '#c9cccc', 'ftu'); }
    front.sign(letters(main, 'EMPIRE MALL', 512, 96, '#f4f1ea', { font: 'Arial, sans-serif', weight: 800 }), W - 12.2, W - .8, 16.2, 18.4, .42, null); front.sign(letters(main, 'ಎಂಪೈರ್ ಮಾಲ್', 320, 80, '#f0d9a0'), W - 9.8, W - 3.2, 18.45, 20.1, .42, null);
    const ads = ['coffee', 'sofa'].map(k => main.add(512, 272, ADS[k])); front.sign(ads[0], W - 11.6, W - 1.4, 8.4, 13.8, .5, '#3b3b3a'); front.sign(ads[1], .6, 8.4, 12.4, 16.6, .32, '#3b3b3a');
    for (const [k, y] of [[1, 6.3], [6, 8.1], [9, 9.9]]) front.sign(signs[k], .9, 8.1, y, y + 1.6, .26, '#55534e');
    front.box(20, 27, H, H + 3, -16, -8, stone); front.tank(12, -6, H); front.tank(14.4, -6.4, H, '#d8d6cc'); front.tank(W - 5, -9, H + .2); for (let k = 0; k < 5; k++) front.box(29 + k * 2.2, 30.5 + k * 2.2, H, H + 1.3, -7, -5.4, '#a9aba6', 'fblrt');
    P.flush(ctx, 440);
  }

  // ---------- T.M.A. Pai Convention Centre (west, 493 to 608): two tent-roofed pavilions and a link block
  {
    const b = find(131709939), pts = b.pts, r = rng(55), white = '#e9e7df', tent = '#3a302b', pick = (a, z) => { const o = []; for (let i = a; i <= z; i++) o.push(pts[i % pts.length]); return o; };
    solidPoly(pts);
    const pavilion = (poly, eave, rise) => {
      const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cz = poly.reduce((s, p) => s + p[1], 0) / poly.length, R = poly.map(p => Math.hypot(p[0] - cx, p[1] - cz)), lo = Math.min(...R), hi = Math.max(...R), f0 = new Frame(P, cx, cz, 1, 0), lift = d => 2 * ((d - lo) / (hi - lo));
      for (const f of edges(P, poly)) {
        const n = Math.max(1, Math.round(f.W / 4.2)), w = f.W / n, holes = []; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) holes.push({ x0: i * w + .42, x1: (i + 1) * w - .42, y0: .7 + k * 3.65, y1: 3.75 + k * 3.65, depth: .5, cell: k ? ['dark', 'tint2', 'dark'][(r() * 3) | 0] : 'dark', frame: '#3b3f40', mull: 2, trans: k ? 1 : 0, sill: 0, tint: [.8, .85, .88] });
        f.facade(.1, eave, holes, white); for (let i = 0; i <= n; i++) f.box(i * w - .28, i * w + .28, .1, eave + .3, 0, .5, i % n ? white : '#d8d6ce', 'flrt'); // white fins between the bays
        for (let k = 1; k < 3; k++) f.quad('solid', [.3, k * 3.65 + .42, .02], [f.W - .3, k * 3.65 + .42, .02], [f.W - .3, k * 3.65 + .46, .02], [.3, k * 3.65 + .46, .02], '#8f8d86');
      }
      // Roof edge: subdivide, push out 1.3 m, lift the corners.
      const rim = []; let a = 0; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; for (let k = 0; k < 4; k++) rim.push([p[0] + (q[0] - p[0]) * k / 4 - cx, p[1] + (q[1] - p[1]) * k / 4 - cz]); }); if (a > 0) rim.reverse();
      const rows = [], M = 11; for (let i = 0; i <= M; i++) { const t = 1 - i / M * .87; rows.push(rim.map(([x, z]) => { const d = Math.hypot(x, z), round = (i / M) ** 1.6, k = (d + 1.3 + ((lo + hi) / 2 - d) * round) / d * t, e = eave + .35 + lift(d); return [x * k, e + (eave + rise - e) * Math.pow(1 - t, 1.75) / Math.pow(.87, 1.75), z * k]; })); }
      f0.surface('solid', rows, (i, j) => shade(tent, (.85 + ((j * 7 + i * 3) % 5) * .05) * (i % 3 === 0 ? 1.12 : 1)), 6, true);
      const low = rim.map(([x, z]) => { const d = Math.hypot(x, z), k = (d + 1.3) / d; return [x * k, eave + .02 + lift(d), z * k]; }), soff = rim.map(([x, z]) => [x * .93, eave - .1, z * .93]); f0.surface('solid', [low, rows[0]], white, SOLID_M, true); f0.surface('solid', [soff, low], shade(white, .8), SOLID_M, true);
      const dr = rows[M], drum = Math.max(...dr.map(p => Math.hypot(p[0], p[2]))), top = eave + rise; f0.cyl(0, 0, top - .5, top + .5, drum + .12, drum + .02, '#c9c8c1', 20); // drum and ribbed dome
      const dome = Array.from({ length: 6 }, (_, i) => { const p = i / 5 * 1.53; return Array.from({ length: 20 }, (_, j) => [Math.sin(j / 20 * 6.2832) * drum * Math.cos(p), top + .5 + Math.sin(p) * drum * .62, Math.cos(j / 20 * 6.2832) * drum * Math.cos(p)]); }); f0.surface('solid', dome, (i, j) => j % 2 ? '#9ea6a6' : '#c8ccca', SOLID_M, true); f0.beam([drum * .4, top, 0], [drum * .4, top + 6, 0], .07, '#777');
      poly.forEach((p, i) => { if (R[i] < (lo + hi) / 2) return; const k = (R[i] + 1.3) / R[i], x = (p[0] - cx) * k, z = (p[1] - cz) * k, y = eave + lift(R[i]); f0.cyl(x, z, y - .9, y + .05, .16, .5, white, 8); f0.beam([x, y - .9, z], [x * .955, y - 2, z * .955], .12, '#c4c2ba'); }); // rain heads at the corners
    };
    pavilion(pick(6, 22), 11.6, 11.5); pavilion([...pick(26, 37), pts[0], pts[1], pts[2]], 11.6, 10.6);
    const link = [pts[2], pts[3], pts[4], pts[5], pts[6], ...pick(22, 26)]; for (const f of edges(P, link)) { const holes = f.W > 5 ? [{ x0: f.W * .16, x1: f.W * .84, y0: 5.2, y1: 7.9, cell: 'tint2', frame: '#2f3233', mull: 4, depth: .3 }, { x0: f.W * .1, x1: f.W * .9, y0: .3, y1: 3.4, cell: 'void', frame: '#6a6d6d', mull: 5, depth: .6, sill: 0 }] : []; f.facade(.1, 9.4, holes, white); for (const y of [4.4, 8.6]) f.quad('solid', [0, y, .012], [f.W, y, .012], [f.W, y + .04, .012], [0, y + .04, .012], '#8f8d86'); } flatRoof(P, link, 9.38);
    // Porch: a white butterfly canopy on four columns.
    const p = between(P, 553, -45, 569, -45), W = p.W; for (const side of [0, 1]) { const x0 = side ? W / 2 : 0, x1 = side ? W : W / 2, ya = side ? 4.1 : 5.2, yb = side ? 5.2 : 4.1; p.quad('solid', [x0, ya, 0], [x1, yb, 0], [x1, yb, -12], [x0, ya, -12], '#f1f0ea'); p.quad('solid', [x0, ya - .25, -12], [x1, yb - .25, -12], [x1, yb - .25, 0], [x0, ya - .25, 0], '#d2d0c8'); p.quad('solid', [x0, ya - .25, 0], [x1, yb - .25, 0], [x1, yb, 0], [x0, ya, 0], '#f1f0ea'); }
    for (const x of [4, W - 4]) for (const z of [-2, -10]) p.cyl(x, z, .1, 4.55, .26, .22, white, 12); p.box(2, W - 2, .1, .26, -13, -1, '#8f8b82', 'fblrt');
    // Garden, drive, brick compound wall and black steel gate.
    apron(P, 495, 549.5, -1, 13, 19.5, '#5d6e36', .13); apron(P, 560.5, 606, -1, 13, 42, '#5d6e36', .13); apron(P, 549.5, 560.5, -1, 12.2, 46, '#8a8781', .15);
    compound(P, 494.5, 607, -1, 12.6, { h: .95, col: '#8c4a35', cope: '#c9c2b2', rail: 1.05, gaps: [[550, 560]], pitch: 4.5, pillar: .5 }); gate(P, 550.3, 559.7, -1, 12.7, 2.1, '#1b1c1e', 1.25);
    for (const s of [549.2, 560.8]) { const g = between(P, s - .5, -12.6, s + .5, -12.6); g.box(0, 1, .1, 2.5, -.6, .4, '#a5583f', 'fblr'); g.box(-.08, 1.08, 2.5, 2.65, -.68, .48, '#d6d0c0'); g.cyl(.5, -.1, 2.65, 2.95, .06, .06, '#222', 6); g.cyl(.5, -.1, 2.95, 3.3, .13, .22, '#e6e2d0', 8); }
    const nm = between(P, 562, -12.4, 574, -12.4); nm.box(0, nm.W, .1, 2.75, -.5, .02, '#d9d5c9'); nm.sign(main.add(640, 128, (c, w, h) => { text(c, 'ಡಾ. ಟಿ.ಎಂ.ಎ. ಪೈ ಅಂತರರಾಷ್ಟ್ರೀಯ ಸಮಾವೇಶ ಕೇಂದ್ರ', w / 2, h * .28, h * .3, '#5b1f1b', { max: w * .96 }); text(c, 'Dr. T.M.A. PAI INTERNATIONAL CONVENTION CENTRE', w / 2, h * .7, h * .3, '#2a2a2c', { max: w * .96 }); }), .3, nm.W - .3, .75, 2.6, .035, null);
    for (let i = 0; i < 30; i++) { const s = 497 + i * 3.7; if (s > 546 && s < 576) continue; const f = between(P, s, -14.4, s + 1, -14.4); f.plant(r() < .3 ? leaf.tall : leaf.bush, 0, -r() * 1.6, .1, 1.7 + r() * 1.1, 1.2 + r() * 1.5, '#fff', 3, r() * 3); }
    for (let i = 0; i < 9; i++) { const f = between(P, 566 + i * 4.4, -22 - r() * 16, 567 + i * 4.4, -30); f.plant(leaf.bush, 0, 0, .1, 2.4, 1.7 + r(), '#fff', 3, r() * 3); }
    P.flush(ctx, 550);
  }

  // ---------- Kalyan Jewellers (east, 824 to 845)
  {
    const b = find(159316083), H = 14.2, r = rng(83), f = between(P, 845.1, 28.2, 824.5, 26.9), W = f.W, cream = '#e8dfca', gold = '#b48a3c', red = '#7d1420'; solidPoly(b.pts); flatRoof(P, b.pts, H - .02);
    for (const e of edges(P, b.pts)) { if (Math.abs(spine.locate(e.ox, e.oz).u) < 30 && Math.abs(spine.locate(e.ox + e.dx * e.W, e.oz + e.dz * e.W).u) < 30) continue; const holes = []; for (let k = 0; k < 4; k++) holes.push(...e.bays(1.2 + k * 3.4, 1.4, 1.6, 4, { cell: 'half', chajja: .45, frame: '#666' })); e.facade(.1, H, holes, '#d9cdb4'); e.pipe(1.4, .2, H - .5); e.ac(5.8, 5); e.ac(9.8, 8.4); }
    f.facade(.1, 4.6, [{ x0: 1.2, x1: W / 2 - 2.2, y0: .5, y1: 3.7, cell: 'jewel', depth: .35, repeat: 2, mull: 1, frame: gold, sill: 0 }, { x0: W / 2 - 1.8, x1: W / 2 + 1.8, y0: .25, y1: 3.7, cell: 'tint', depth: .8, mull: 1, frame: gold, sill: 0 }, { x0: W / 2 + 2.2, x1: W - 1.2, y0: .5, y1: 3.7, cell: 'jewel', depth: .35, repeat: 2, mull: 1, frame: gold, sill: 0 }], cream);
    f.box(-.1, W + .1, 4.6, 7, 0, .7, red, 'flrtu'); for (const y of [4.6, 6.9]) f.box(-.14, W + .14, y, y + .12, 0, .76, gold, 'flrtu');
    f.sign(main.add(768, 96, (c, w, h) => { text(c, 'ಕಲ್ಯಾಣ್ ಜ್ಯುವೆಲ್ಲರ್ಸ್', w * .24, h * .54, h * .56, '#f3d58a', { max: w * .4 }); text(c, 'KALYAN JEWELLERS', w * .72, h * .54, h * .62, '#fbf3dc', { max: w * .52, font: 'Georgia, serif' }); }), .6, W - .6, 4.85, 6.8, .72, null);
    const holes = []; for (let k = 0; k < 2; k++) for (let i = 0; i < 5; i++) { const w = (W - 2) / 5; holes.push({ x0: 1 + i * w + .35, x1: 1 + (i + 1) * w - .35, y0: 7.5 + k * 3, y1: 10 + k * 3, cell: r() < .3 ? 'bronze' : 'tint', depth: .4, frame: gold, mull: 1, trans: 1, sill: 0 }); } f.facade(7, H, holes, cream, { splash: false }); for (let i = 0; i <= 5; i++) { const x = 1 + i * (W - 2) / 5; f.box(x - .16, x + .16, 7, H, 0, .3, '#f3ecda', 'flrt'); } f.box(-.2, W + .2, H - .45, H + .2, 0, .5, '#f3ecda', 'flrtu');
    f.box(W / 2 - 2.6, W / 2 + 2.6, .1, .25, 0, 1.8, '#8d8a85', 'flrt'); f.box(2, 6, H, H + 2.6, -9, -5, '#d9cdb4'); f.tank(9, -5, H); f.tank(11.4, -5, H, '#e4e2d8');
    apron(P, 820, 847, 1, 10, 27.5, '#a29d92'); compound(P, 820, 847, 1, 12.6, { h: .7, col: '#bdb4a0', gaps: [[824, 834], [837, 844]], pitch: 3 }); for (const x of [2, W - 2]) pot(f, x, 1.4, .13, 1.7, r);
    P.flush(ctx, 834);
  }

  // ---------- Mangaluru City Corporation (west, 971 to 1104), after the 2007 photographs
  {
    const b = find(132060060), r = rng(97), f = between(Q, 971.2, -22.4, 1103.8, -20.7), W = f.W, mid = W / 2, wall = '#dcca94', trim = '#eadfb8', brown = '#4a3a30', H = 10.9, D = 21.5; solidPoly(b.pts);
    const bigSolid = f, stairs = [mid - 34, mid + 34, mid - 60.5, mid + 60.5], porticoL = mid - 12.5, porticoR = mid + 12.5;
    const inStair = x => stairs.slice(0, 2).some(s => Math.abs(x - s) < 2.9), rowY = [[1.25, 1.5], [4.85, 1.35], [8.45, 1.55]];
    const holes = []; for (let k = 0; k < 3; k++) for (let x = 2.1; x < W - 2; x += 3.02) { if (inStair(x) || (x > porticoL - 1.3 && x < porticoR + 1.3)) continue; if (k === 1 && r() < .12) continue; holes.push({ x0: x - 1.18, x1: x + 1.18, y0: rowY[k][0], y1: rowY[k][0] + rowY[k][1], cell: ['dark', 'dark', 'half', 'tint2', 'curtain2'][(r() * 5) | 0], frame: r() < .7 ? '#c9c5b6' : '#8b8a80', mull: 3, trans: 0, depth: .24, sill: .1, tint: [.9, .95, 1] }); }
    for (const s of stairs.slice(0, 2)) holes.push({ x0: s - 1.7, x1: s + 1.7, y0: .4, y1: H - .7, cell: 'void', depth: .9, frame: brown, mull: 1, trans: 5, sill: 0, bar: .22 });
    f.facade(.1, H, holes, wall); // long horizontal bands at each floor, pink plinth at the foot
    for (const [a, z] of [[0, stairs[0] - 2], [stairs[0] + 2, porticoL], [porticoR, stairs[1] - 2], [stairs[1] + 2, W]]) { for (const y of [3.75, 4.45, 7.35, 8.05]) f.box(a, z, y, y + (y === 3.75 || y === 7.35 ? .34 : .16), 0, y === 3.75 || y === 7.35 ? .5 : .16, trim, 'flrtu'); f.box(a, z, .1, .95, 0, .1, '#9a5a48', 'flrt'); f.box(a, z, H - .42, H, 0, .3, trim, 'flru'); }
    for (const s of stairs.slice(0, 2)) { for (const x of [s - 2.1, s + 1.7]) f.box(x, x + .4, .1, H + .3, 0, .55, brown, 'flrt'); }
    for (const x of [7.6, 19.7, 44, W - 44, W - 19.7, W - 7.6, W - 52]) { f.pipe(x, .2, H - .4, '#c9b98a'); if (r() < .8) f.ac(x + .9 + r(), r() < .5 ? 3.95 : 7.55, .3); }
    // Remaining outer walls and the rear wing.
    const [, right, , left] = f.walls(0, W, -D, 0); for (const e of [right, left]) e.facade(.1, H, [0, 1, 2].flatMap(k => e.bays(rowY[k][0], rowY[k][1], 1.9, 3.6, { cell: 'dark', mull: 2, chajja: .45 })), wall); const back = f.child(W, -D, 2, W); back.facade(.1, H, [0, 1, 2].flatMap(k => back.bays(rowY[k][0], 1.4, 1.8, 6.4, { cell: 'dark', mull: 1 })), wall);
    for (const e of f.walls(45, 87.6, -39.5, -D)) if (e.W > 10) e.facade(.1, H, [0, 1, 2].flatMap(k => e.bays(rowY[k][0], 1.4, 1.8, 6.4, { cell: 'dark', mull: 1 })), wall);
    f.hip(-1.1, W + 1.1, -D - 1.1, 1.1, H + .2, 4.6, { seed: 12, slab: trim, tint: [1.45, .95, .95] }); f.hip(44, 88.6, -40.6, -14, H + .2, 4.4, { seed: 13, slab: trim, tint: [1.4, .95, .95] });
    // Small gablets over the stair bays.
    const gablet = (x, w, y, h, z, zBack, col, depth = .35) => { f.quad('solid', [x - w, y, z], [x + w, y, z], [x, y + h, z], [x, y + h, z], col, null, f.normalOf([0, 0, 0], [1, 0, 0], [0, 1, 0])); for (const d of [-1, 1]) { f.quad('tile', ...(d < 0 ? [[x - w - .5, y - .2, z + depth], [x, y + h + .12, z + depth], [x, y + h + .12, zBack], [x - w - .5, y - .2, zBack]] : [[x, y + h + .12, z + depth], [x + w + .5, y - .2, z + depth], [x + w + .5, y - .2, zBack], [x, y + h + .12, zBack]]), [1.6, 1, 1], [[0, 0], [w / 4, 0], [w / 4, (z - zBack) / 5], [0, (z - zBack) / 5]]); f.quad('solid', ...(d < 0 ? [[x, y + h + .08, z + depth], [x - w - .5, y - .24, z + depth], [x - w - .5, y - .24, z - .1], [x, y + h + .08, z - .1]] : [[x + w + .5, y - .24, z + depth], [x, y + h + .08, z + depth], [x, y + h + .08, z - .1], [x + w + .5, y - .24, z - .1]]), shade(trim, .8)); f.beam([x + d * (w + .45), y - .12, z + depth - .1], [x, y + h + .02, z + depth - .1], .34, trim); f.beam([x + d * (w * .78), y + .32, z + .04], [x, y + h * .78, z + .04], .12, trim); } f.box(x - w - .5, x + w + .5, y - .36, y, z - .3, z + depth, trim); };
    for (const s of stairs.slice(0, 2)) gablet(s, 3.4, H + .35, 1.75, .7, -6, wall);
    // Portico: broad paired piers, three window bays on two floors, emblem, names, pediment and red porch roof.
    const pz = 3.2, top = 12.1, front = f.child(porticoL, pz, 0, 25), names = '#28306e'; for (const [x, t] of [[porticoL, 3], [porticoR, 1]]) f.child(x, t === 3 ? 0 : pz, t, pz).wall(.1, top, [], wall);
    const ph = []; for (const y of [5.25, 8.75]) for (let i = 0; i < 3; i++) ph.push({ x0: 6.15 + i * 4.35, x1: 6.15 + i * 4.35 + 4, y0: y, y1: y + 1.5, cell: i === 1 ? 'half' : 'dark', frame: '#c9c5b6', mull: 3, depth: .3, sill: .1 }); for (const x of [2.55, 20.35]) ph.push({ x0: x, x1: x + 2.1, y0: .4, y1: 11, cell: 'void', depth: 1.1, frame: null, sill: 0, tint: [2.2, 1.7, 1.3] }); ph.push({ x0: 6.6, x1: 18.4, y0: .3, y1: 3.5, cell: 'void', depth: 2.4, frame: '#7a7264', mull: 5, sill: 0 });
    front.facade(.1, top, ph, wall); for (const x of [.15, 4.75, 18.45, 23.05]) { front.box(x, x + 1.8, .1, 11.15, 0, .5, trim, 'flrt'); front.box(x - .15, x + 1.95, 10.8, 11.2, 0, .68, trim, 'flrtu'); front.box(x - .1, x + 1.9, .1, 1, 0, .6, '#9a5a48', 'flrt'); }
    front.box(-.5, 25.5, 11.2, 11.65, 0, .75, trim, 'flrtu'); front.box(-.9, 25.9, 11.95, 12.25, -.2, 1.05, trim, 'flrtu'); front.box(5.9, 19.1, 6.8, 6.98, 0, .3, trim, 'flrtu');
    gablet(mid, 13.1, 12.6, 4.3, pz, -10, wall, .95); for (const [k, q] of [[.8, .14], [.62, .1]]) { front.beam([12.5 - 13 * k, 12.6 + 4.3 * (1 - k) * .28 + .3, .06], [12.5, 12.6 + 4.3 * k, .06], q, trim); front.beam([12.5 + 13 * k, 12.6 + 4.3 * (1 - k) * .28 + .3, .06], [12.5, 12.6 + 4.3 * k, .06], q, trim); front.beam([12.5 - 13 * k, 12.6 + 4.3 * (1 - k) * .28 + .3, .06], [12.5 + 13 * k, 12.6 + 4.3 * (1 - k) * .28 + .3, .06], q, trim); }
    const emblem = north.add(160, 176, (c, w, h) => { c.fillStyle = '#20307c'; c.beginPath(); c.moveTo(w * .08, h * .1); c.lineTo(w * .92, h * .1); c.lineTo(w * .92, h * .6); c.quadraticCurveTo(w * .88, h * .84, w * .5, h * .98); c.quadraticCurveTo(w * .12, h * .84, w * .08, h * .6); c.fill(); c.strokeStyle = '#d8dcef'; c.lineWidth = 6; c.stroke(); c.beginPath(); c.arc(w / 2, h * .46, w * .22, 0, 7); c.stroke(); c.fillStyle = '#d8dcef'; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(w * .28, h * (.7 + i * .06)); c.quadraticCurveTo(w * .4, h * (.65 + i * .06), w * .5, h * (.7 + i * .06)); c.quadraticCurveTo(w * .6, h * (.75 + i * .06), w * .72, h * (.7 + i * .06)); c.lineTo(w * .7, h * (.725 + i * .06)); c.quadraticCurveTo(w * .5, h * (.76 + i * .06), w * .28, h * (.725 + i * .06)); c.fill(); } });
    front.box(11.6, 13.4, 8.3, 10.6, 0, .28, trim, 'flrtu'); front.sign(emblem, 11.65, 13.35, 8.45, 10.4, .3, null);
    front.box(6, 19, 6.98, 8.3, 0, .2, wall, 'flrtu'); front.sign(letters(north, 'ಮಂಗಳೂರು ಮಹಾನಗರ ಪಾಲಿಕೆ', 1024, 104, names), 6.75, 18.25, 7.05, 8.25, .23, null);
    front.box(3.6, 21.4, 4.1, 5.05, 0, .55, trim, 'flrtu'); front.sign(letters(north, 'MANGALURU CITY CORPORATION', 1024, 72, names, { font: 'Arial, sans-serif', weight: 800 }), 4, 21, 4.18, 5.0, .57, null);
    const porch = [[4.2, 4.05, .5], [20.8, 4.05, .5], [22.6, 2.95, 6], [2.4, 2.95, 6]], red = [2, .85, .8]; front.quad('tile', porch[3], porch[2], porch[1], porch[0], red, [0, 0, 4, 1.2]); front.quad('tile', [2.4, 2.95, .3], porch[3], porch[0], [4.2, 4.05, .3], red, [0, 0, 1.1, .4]); front.quad('tile', porch[2], [22.6, 2.95, .3], [20.8, 4.05, .3], porch[1], red, [0, 0, 1.1, .4]);
    front.box(2.4, 22.6, 2.68, 2.95, .3, 6, trim); for (const x of [3.2, 8.6, 16.4, 21.8]) { front.cyl(x, 5.4, .2, 2.7, .24, .2, trim, 12); front.box(x - .32, x + .32, .1, .5, 5.08, 5.72, '#9a5a48', 'fblrt'); } front.box(3, 22, .1, .3, 0, 6.4, '#a8a093', 'flrt'); front.box(3.6, 21.4, .3, .45, 0, 3, '#b3ab9d', 'flrt');
    f.beam([mid + 21, 15, -9], [mid + 23, 21, -9], .09, '#d8d8d4'); f.tank(mid - 20, -28, H + 2); // roof mast from the photographs
    // Forecourt with kerbed shrub beds.
    apron(Q, 971, 1090, -1, 10, 23, '#8f8a80'); for (const [a, z] of [[974, 1018], [1055, 1088]]) { for (let s = a; s < z; s += 5.5) { const e = Math.min(z, s + 5.5), g = between(Q, s, -14.2, e, -14.2); g.box(0, g.W, .1, .36, -2.6, 0, '#a39c8e', 'fblrt'); g.box(.12, g.W - .12, .36, .4, -2.45, -.15, '#5e4630', 't'); for (let k = 0; k < 3; k++) g.plant(leaf2(r), .9 + k * 1.7, -1.3 + r() * .6, .38, 1.5 + r() * .8, .8 + r() * .9, '#fff', 3, r() * 3); } }
    Q.flush(ctx, 1037);
  }
  function leaf2(r) { leaf2.set ||= [leaves(north, 192, 128, 14), leaves(north, 192, 128, 15, { tone: 70 }), leaves(north, 128, 160, 16, { tone: 88, spread: .44 })]; return leaf2.set[(r() * 3) | 0]; }

  // ---------- Saibeen Complex (east, 1043 to 1078), after p1 and p6: folded canopy and two tiers of hoardings
  {
    const b = find(132060059), r = rng(61), grey = '#a9a69c', dark = '#35373a', base = .95, H = 8.6; solidPoly(b.pts);
    const boards = Object.fromEntries(['silk', 'ply', 'gold', 'coffee', 'sofa', 'soap', 'stay', 'paint', 'tiles', 'oil', 'ice'].map(k => [k, north.add(504, 268, ADS[k])])), shops = SHOPS.map(s => shopSign(north, ...s)), hood = north.add(160, 48, (c, w, h) => { c.fillStyle = dark; c.fillRect(0, 0, w, h); text(c, 'SAIBEEN', w / 2, h * .54, h * .55, '#d9b765', { max: w * .84, font: 'Arial, sans-serif' }); });
    const roll = rolled(north), plan = { front: [['gold', 'ice'], ['silk', 'soap']], side: [['oil', 'ply', 'stay', 'sofa', 'paint'], ['coffee', 'tiles', 'silk', 'gold', 'ice']], alt: [['tiles', 'sofa', 'coffee', 'soap', 'ply'], ['paint', 'stay', 'oil', 'silk', 'tiles']] };
    flatRoof(Q, b.pts, H - .02, '#77746b'); let k = 0;
    for (const f of edges(Q, b.pts)) {
      const mu = Math.abs(spine.locate(...f.w([f.W / 2, 0, 0]).filter((_, i) => i !== 1)).u), ms = spine.locate(...f.w([f.W / 2, 0, 0]).filter((_, i) => i !== 1)).s, W = f.W;
      if (mu > 70) { f.facade(.1, H, [0, 1].flatMap(j => f.bays(1.6 + j * 4, 1.4, 1.8, 4, { cell: 'bars', chajja: .4 })), '#bdb6a4'); continue; }
      const n = Math.round(W / 4.6), bw = W / n; k++;
      f.box(0, W, .1, base, 0, 2, '#7d7a72', 'flrt'); for (let x = 3; x < W - 3; x += 9.2) for (let j = 0; j < 4; j++) f.box(x, x + 3.4, .1, base - j * .21, 2, 2.3 + j * .3, shade('#99958b', 1 - j * .04), 'flrt'); // raised arcade with steps
      for (let x = .2; x < W; x += .92) { const m = ((x - 3) % 9.2 + 9.2) % 9.2; if (x > 3 && m < 3.4) continue; f.box(x - .02, x + .02, base, base + .85, 1.9, 1.94, '#b9bcbb', 'flr'); }
      f.facade(base, 4.9, shopRow(f, base, 4.9, n, r, { list: shops, roll, start: k * 4, signH: .95, col: grey }), grey, { splash: false });
      for (let i = 0; i <= n; i++) f.box(i * bw - .2, i * bw + .2, base, 7.4, 1.35, 1.75, '#c4c1b6', 'fblr'); f.box(-.1, W + .1, 4.9, 5.12, 0, 1.95, '#b7b4a9', 'flrtu');
      const up = []; for (let i = 0; i < n; i++) up.push({ x0: i * bw + .3, x1: (i + 1) * bw - .3, y0: 5.5, y1: 7.35, cell: ['tint2', 'shopB', 'dark', 'curtain2'][(r() * 4) | 0], frame: '#33363a', mull: 3, depth: .25, sill: 0 }); f.facade(4.9, H, up, '#8f8d86', { splash: false });
      for (let i = 0; i < n; i++) if (r() < .85) { const w = bw * (.6 + r() * .36), x = i * bw + (bw - w) * r(), h = .7 + r() * .45; f.sign(shops[(k * 5 + i * 7) % shops.length], x, x + w, 5.14, 5.14 + h, 1.98, '#3d3d3b', .15); } // upper tenants hang their boards on the gallery rail
      const hoods = Math.round(W / 1.75), hw = W / hoods, z = 2.15, y = 7.35; for (let i = 0; i < hoods; i++) { // folded canopy: a row of small gabled hoods
        const a = i * hw, c = a + hw / 2, e = a + hw; f.quad('solid', [a, y, z], [e, y, z], [e, y + .62, z], [a, y + .62, z], dark); f.quad('solid', [a, y + .62, z], [e, y + .62, z], [c, y + 1.3, z], [c, y + 1.3, z], dark, null, f.normalOf([0, 0, 0], [1, 0, 0], [0, 1, 0]));
        if (i % 2) f.sign(hood, a + .1, e - .1, y + .12, y + .6, z + .012, null); f.quad('solid', [a, y + .66, z + .12], [c, y + 1.4, z + .12], [c, y + 1.4, 0], [a, y + .66, 0], '#b5b4ad'); f.quad('solid', [c, y + 1.4, z + .12], [e, y + .66, z + .12], [e, y + .66, 0], [c, y + 1.4, 0], '#a2a19a'); f.beam([a, y + .62, z + .08], [c, y + 1.36, z + .08], .09, '#cfcec6'); f.beam([c, y + 1.36, z + .08], [e, y + .62, z + .08], .09, '#cfcec6'); }
      f.quad('solid', [0, y, 0], [W, y, 0], [W, y, z], [0, y, z], '#77756d');
      // Hoardings: two tiers of boards on a lattice of steel angle.
      const isFront = mu < 30, set = isFront ? plan.front : ms > 1060 ? plan.side : plan.alt, cnt = isFront ? 2 : 5, len = isFront ? W : Math.min(W, 54), pw = len / cnt, off = isFront || f.w([0, 0, 0]) === 0 ? 0 : (Math.abs(spine.locate(f.ox, f.oz).u) < 30 ? 0 : W - len);
      const tiers = [[9.15, 14.35, 1.1], [14.75, 19.6, .85]]; tiers.forEach(([a, c, zz], t) => { for (let i = 0; i < cnt; i++) { if (!isFront && t === 1 && (ms > 1060 ? i === cnt - 1 : i === 0)) continue; const x = off + i * pw; f.sign(boards[set[t][i]], x + .1, x + pw - .1, a, c, zz, '#5d5c57', .1); for (let q = 0; q < 3; q++) { const lx = x + pw * (q + .5) / 3; f.beam([lx, c, zz - .05], [lx, c + .35, zz + 1], .05, '#8b8b87'); f.box(lx - .16, lx + .16, c + .27, c + .38, zz + .85, zz + 1.15, '#6e6e6b'); } } f.box(off, off + len, a - .28, a - .2, zz - .5, zz + .45, '#6a675f'); });
      for (let x = off; x <= off + len + .01; x += pw / 2) { f.beam([x, H, .75], [x, 19.4, .65], .12, '#6b5a4c'); f.beam([x, H, -2.4], [x, 14.6, -1.6], .1, '#6b5a4c'); for (const [p, q] of [[9.3, 14], [14, 9.3]]) f.beam([x, p, .7], [x, q, -1.8], .07, '#6b5a4c'); f.beam([x, 14.6, -1.6], [x, 19, .6], .08, '#6b5a4c'); }
    }
    // Sheet-roofed shed behind the boards, on tubular posts.
    const c = b.pts.map(p => spine.locate(...p)), g = between(Q, 1077, 31, 1051, 30); for (let i = 0; i < 26; i++) { const w = g.W / 26, col = shade('#7b5a46', .8 + (i % 3) * .14); g.quad('solid', [i * w, 20.2, 3], [(i + 1) * w, 20.2, 3], [(i + 1) * w, 22.3, -11], [i * w, 22.3, -11], col); g.quad('solid', [(i + 1) * w, 20.15, 3], [i * w, 20.15, 3], [i * w, 22.25, -11], [(i + 1) * w, 22.25, -11], shade(col, .7)); }
    for (const x of [.5, g.W / 3, g.W * 2 / 3, g.W - .5]) for (const z of [2, -10]) g.cyl(x, z, H, z > 0 ? 20.3 : 22, .1, .1, '#8d8a84', 6); void c;
    apron(Q, 1046, 1088, 1, 10, 25, '#97928a');
    Q.flush(ctx, 1062);
  }

  // ---------- Shree Krishna Prasad Building (west, 1186 to 1245): four floors, shops below, faded pink
  {
    const b = find(330376862), r = rng(118), H = 14.6, pink = '#d9ab98', trim = '#e9e2d2'; solidPoly(b.pts); flatRoof(P, b.pts, H - .02);
    const name = shopSign(main, 'Shree Krishna Prasad', 'ಶ್ರೀ ಕೃಷ್ಣ ಪ್ರಸಾದ್', '#e9e2d2', '#7a1b1b', '#7a1b1b', 384, 72); let k = 0;
    for (const f of edges(P, b.pts)) {
      const w = f.w([f.W / 2, 0, 3]), road = Math.abs(spine.locate(w[0], w[2]).u) < 27; const holes = [];
      for (let fl = 1; fl < 4; fl++) holes.push(...f.bays(1.1 + fl * 3.5, 1.35, 1.7, 3.1, i => ({ cell: ['grille', 'curtain', 'half', 'grille', 'dark'][(r() * 5) | 0], frame: r() < .5 ? '#7a5a40' : '#d9d7cf', mull: 2, chajja: .6, chajjaCol: trim }), .7));
      if (road) { const n = Math.max(1, Math.round(f.W / 3.7)); f.box(0, f.W, .1, .4, 0, .9, '#8d887d', 'flrt'); f.facade(.1, 3.7, shopRow(f, .4, 3.7, n, r, { start: k, signH: .8 }), '#c6b9a4'); k += n; f.box(0, f.W, 3.7, 3.85, 0, 1.3, trim, 'flrtu'); f.facade(3.7, H, holes, pink, { splash: false }); if (f.W > 20) f.sign(name, f.W / 2 - 4.4, f.W / 2 + 4.4, H - 1.35, H + .3, .26, trim, .1); }
      else f.facade(.1, H, [...f.bays(1.2, 1.3, 1.5, 3.6, { cell: 'bars', chajja: .4 }), ...holes], pink);
      for (let fl = 1; fl < 4; fl++) f.box(0, f.W, .25 + fl * 3.5, .43 + fl * 3.5, 0, .1, trim, 'ftu'); f.box(-.05, f.W + .05, H - .2, H, 0, .18, trim, 'flrtu'); f.pipe(.5, .3, H - .3); for (let x = 2.2; x < f.W - 1; x += 3.1) if (r() < .32) f.ac(x + .9, 4.1 + ((r() * 3) | 0) * 3.5);
    }
    const c = b.pts.reduce((a, p) => [a[0] + p[0] / b.pts.length, a[1] + p[1] / b.pts.length], [0, 0]), t = new Frame(P, c[0], c[1], 1, 0); t.box(-3, 2, H, H + 2.8, -2.5, 2.5, trim); t.tank(-1.6, 0, H + 2.8); t.tank(.6, 0, H + 2.8, '#dedcd2'); t.tank(5, 1, H);
    apron(P, 1188, 1245, -1, 10, 21, '#8f897e'); P.flush(ctx, 1215);
  }

  // ---------- Food Lands hotel (west, 1313 to 1347; position approximate), after q3
  {
    const r = rng(133), f = between(P, 1313, -14.8, 1347, -14.8), W = f.W, D = 13, H = 14.1, yellow = '#dbbd7c', white = '#e8e2d4', step = 9.9; solidPoly(local(f, [[0, 0], [W, 0], [W, -D], [0, -D]])); solidPoly(local(f, [[1, 2.3], [W - 5, 2.3], [W - 5, 0], [1, 0]]));
    const corner = W - 4.6, bay = corner / 6, main3 = []; // six bays, then the entrance bay at the near corner
    for (const y of [4.95, 7.9]) for (let i = 0; i < 6; i++) main3.push({ x0: i * bay + 1.35, x1: (i + 1) * bay - 1.35 + .4, y0: y, y1: y + 1.3, cell: 'grille', frame: white, mull: 2, depth: .22, sill: .09 }); for (const y of [5, 7.95]) main3.push({ x0: corner + 1.4, x1: corner + 3.1, y0: y, y1: y + 1.35, cell: 'grille', frame: white, mull: 1, sill: .09 });
    const low = []; for (let i = 0; i < 6; i++) low.push({ x0: i * bay + .5, x1: (i + 1) * bay - .5, y0: .5, y1: 2.95, cell: i === 3 ? 'door' : i % 2 ? 'dark' : 'shopC', frame: '#6b3b25', mull: 2, trans: 1, depth: .3, sill: 0 }); low.push({ x0: corner + 1.2, x1: corner + 3.3, y0: .35, y1: 2.9, cell: 'door', frame: white, depth: .5, sill: 0 });
    f.facade(.1, step, [...low, ...main3], yellow, { top: step + 3 }); for (let i = 0; i <= 6; i++) f.box(i * bay - .09, i * bay + .09, 3.7, step - .2, 0, .07, white, 'flr'); f.box(corner - .2, corner + .1, .1, step, 0, .16, '#e0c078', 'flr');
    f.box(-.35, W + .35, step - .2, step + .12, -.2, .3, white, 'flrtu'); f.box(-.55, W + .55, step + .12, step + .55, -.2, .55, white, 'flrtu'); f.box(-.4, W + .4, step + .55, step + .7, -.4, .38, white, 'flrt');
    const upper = f.child(0, -.35, 0, W), uh = []; for (let i = 0; i < 6; i++) uh.push({ x0: i * bay + 1.2, x1: (i + 1) * bay - 1.1, y0: step + 1.35, y1: step + 2.75, cell: i % 3 ? 'half' : 'dark', frame: white, mull: 2, depth: .22, sill: .08 }); uh.push({ x0: corner + 1.2, x1: corner + 3.2, y0: step + 1.35, y1: step + 2.75, cell: 'dark', frame: white }); upper.facade(step + .4, H, uh, yellow, { splash: false, top: H + 1.6 }); for (let i = 0; i <= 6; i++) upper.box(i * bay - .07, i * bay + .07, step + .6, H - .3, 0, .05, white, 'flr');
    const [, right, back, left] = f.walls(0, W, -D, 0); for (const e of [right, back, left]) { // plain ends with pipes and small bathroom windows
      const h = []; for (let y = 1.8; y < H - 2; y += 3.1) for (const x of [D * .55, D * .82]) h.push({ x0: x, x1: x + .65, y0: y, y1: y + .75, cell: 'vent', frame: '#8c8a80', mull: 0, sill: 0, depth: .15 }); e.facade(.1, H, e === back ? [0, 1, 2, 3].flatMap(j => e.bays(1.3 + j * 3.3, 1.2, 1.5, 4.2, { cell: 'grille' })) : h, yellow, { top: H + 1.6 }); for (const x of [.6, D * .5, D * .78]) e.pipe(x, .2, H - .4, '#cdb27a'); e.box(-.1, e.W + .1, step - .1, step + .4, 0, .2, white, 'flrtu'); if (e !== back) { e.ac(D * .68, 6.4); e.ac(D * .4, 9); } }
    f.box(-.5, W + .5, H, H + .5, -D - .5, .25, white); f.box(4, 10, H + .5, H + 3, -11, -6, yellow); f.tank(14, -7, H + .5); f.tank(16.2, -7.3, H + .5);
    // Verandah: tiled lean-to with a scalloped white edge on round white columns, plinth, plants.
    const vz = 2.5, v1 = W - 5.2; f.box(.4, v1, .1, .42, 0, vz + .1, '#8f4a35', 'flrt'); f.box(-.2, v1 + .3, .1, .26, vz + .1, vz + .5, '#a29b8c', 'flrt'); const n = 14; for (let i = 0; i < n; i++) { const a = .1 + i * v1 / n, c = .1 + (i + 1) * v1 / n, q = () => { const m = .8 + r() * .4; return [2 * m, 1.05 * m, .95 * m]; }; f.quad('tile', [a, 2.95, vz + .45], [c, 2.95, vz + .45], [c, 3.85, 0], [a, 3.85, 0], [q(), q(), q(), q()], [a / 5, 0, c / 5, .55]); } f.quad('solid', [.1, 2.9, 0], [v1 + .1, 2.9, 0], [v1 + .1, 2.9, vz + .45], [.1, 2.9, vz + .45], '#b7a788'); f.box(.1, v1 + .1, 2.78, 2.95, vz + .37, vz + .45, white, 'flru');
    for (let x = .2; x < v1; x += .3) f.quad('solid', [x + .14, 2.62, vz + .43], [x + .14, 2.62, vz + .43], [x + .28, 2.79, vz + .43], [x, 2.79, vz + .43], white, null, f.normalOf([0, 0, 0], [1, 0, 0], [0, 1, 0]));
    for (let i = 0; i <= 6; i++) { const x = .6 + i * (v1 - .9) / 6; f.cyl(x, vz - .1, .42, 2.8, .15, .13, white, 10); f.box(x - .22, x + .22, .42, .62, vz - .32, vz + .12, white, 'fblrt'); f.box(x - .2, x + .2, 2.62, 2.8, vz - .3, vz + .1, white, 'fblr'); }
    // Entrance: small gabled, tiled porch with an arch, beside the vertical name board.
    const ex = corner + 2.25; for (const x of [-1.45, 1.45]) f.box(ex + x - .2, ex + x + .2, .1, 2.9, 1.3, 1.7, white, 'fblr'); const arc = Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI; return [ex - Math.cos(a) * 1.25, 2.55 + Math.sin(a) * .85, 1.7]; }); for (let i = 0; i < 8; i++) f.quad('solid', arc[i], arc[i + 1], [arc[i + 1][0], 3.75, 1.7], [arc[i][0], 3.75, 1.7], white); f.box(ex - 1.65, ex + 1.65, 3.6, 3.75, 0, 1.75, white, 'lrtu');
    f.quad('solid', [ex - 1.65, 3.75, 1.7], [ex + 1.65, 3.75, 1.7], [ex, 4.65, 1.7], [ex, 4.65, 1.7], white, null, f.normalOf([0, 0, 0], [1, 0, 0], [0, 1, 0])); f.quad('tile', [ex - 1.95, 3.6, 2], [ex, 4.8, 2], [ex, 4.8, 0], [ex - 1.95, 3.6, 0], [2, 1, .9], [0, 0, .5, .4]); f.quad('tile', [ex, 4.8, 2], [ex + 1.95, 3.6, 2], [ex + 1.95, 3.6, 0], [ex, 4.8, 0], [2, 1, .9], [0, 0, .5, .4]); f.box(ex - 1.9, ex + 1.9, .1, .35, 0, 2.1, '#8f4a35', 'flrt');
    const tallSign = main.add(96, 448, (c, w, h) => { c.fillStyle = '#efece2'; c.fillRect(0, 0, w, h); c.strokeStyle = '#a3231c'; c.lineWidth = 5; c.strokeRect(4, 4, w - 8, h - 8); ['ಫು', 'ಡ್', 'ಲ್ಯಾಂ', 'ಡ್ಸ್'].forEach((t, i) => text(c, t, w / 2, 62 + i * 104, 62, '#a3231c', { max: w - 18 })); }), arm = f.child(corner + .35, .15, 1, 1.05); arm.quad('sign', [-1.05, 5.1, 0], [0, 5.1, 0], [0, 9.6, 0], [-1.05, 9.6, 0], '#fff', tallSign); const arm2 = f.child(corner + .2, 1.2, 3, 1.05); arm2.quad('sign', [-1.05, 5.1, 0], [0, 5.1, 0], [0, 9.6, 0], [-1.05, 9.6, 0], '#fff', tallSign); f.box(corner + .21, corner + .34, 5.05, 9.65, .13, 1.22, '#8b8779'); for (const y of [5.6, 9]) f.box(corner + .24, corner + .3, y, y + .05, 0, .2, '#444');
    right.sign(shopSign(main, 'Food Lands', 'ಫುಡ್ ಲ್ಯಾಂಡ್ಸ್', '#17191c', '#fff', '#d63a2c', 320, 110), .5, 5.6, 1.7, 3.35, .2, '#222');
    for (let i = 0; i < 26; i++) { const x = .8 + i * (v1 - 1) / 25; if (x > 13 && x < 16.5) continue; pot(f, x + r() * .3, vz + .3 + r() * .12, .26, .85 + r() * .5, r); } for (const x of [corner + .3, W - .4]) pot(f, x, 2, .14, 1.6, r);
    apron(P, 1310, 1350, -1, 10, 15, '#989186'); P.flush(ctx, 1330);
  }

  // ---------- Divya Deepa Towers (east, 1630 to 1667): stilt parking and seven floors of flats
  {
    const b = find(486953662), r = rng(167), fh = 3.05, stilt = 3.2, H = stilt + 7 * fh + 1, cream = '#dfd3b8', rust = '#a9674a', white = '#ece8dd'; solidPoly(b.pts); flatRoof(P, b.pts, H - .02);
    for (const f of edges(P, b.pts)) {
      const n = Math.max(3, Math.round(f.W / 4.4)), bw = f.W / n, holes = [], road = f.W > 20; for (let i = 0; i < n; i++) holes.push({ x0: i * bw + .35, x1: (i + 1) * bw - .35, y0: .2, y1: 2.75, cell: 'void', depth: 2.2, frame: null, sill: 0, tint: [2.6, 2.4, 2.2] });
      const balc = i => (i % 4 === 1 || i % 4 === 2); for (let k = 0; k < 7; k++) for (let i = 0; i < n; i++) { const y = stilt + k * fh; holes.push(balc(i) ? { x0: i * bw + .3, x1: (i + 1) * bw - .3, y0: y + .16, y1: y + 2.55, cell: ['curtain', 'dark', 'half'][(r() * 3) | 0], frame: '#6e5a45', mull: 2, depth: 1.1, sill: 0 } : { x0: (i + .5) * bw - .85, x1: (i + .5) * bw + .85, y0: y + .95, y1: y + 2.3, cell: ['grille', 'curtain', 'half', 'dark'][(r() * 4) | 0], frame: '#d9d7cf', mull: 1, chajja: .5, chajjaCol: white }); }
      f.facade(.1, H, holes, cream); for (let i = 0; i < n; i++) if (balc(i)) for (let k = 0; k < 7; k++) { const y = stilt + k * fh, x0 = i * bw + .12, x1 = (i + 1) * bw - .12; f.box(x0, x1, y, y + .16, 0, 1, white, 'flrtu'); f.box(x0, x1, y + .16, y + .55, .9, 1, rust, 'fblrt'); f.box(x0, x1, y + 1.05, y + 1.1, .92, .97, '#4a4a48', 'fbtu'); for (let x = x0 + .1; x < x1; x += .3) f.box(x - .012, x + .012, y + .55, y + 1.05, .935, .955, '#4a4a48', 'f'); if (r() < .4) { const c = ['#b8c6d4', '#c46a5a', '#d8c15e', '#5f7f9a', '#e2e0d8'][(r() * 5) | 0], a = x0 + .4 + r() * 1.4; f.quad('solid', [a, y + .5, 1.02], [a + .8, y + .46, 1.02], [a + .8, y + 1.11, 1.0], [a, y + 1.11, 1.0], c); } } else if (r() < .9) f.ac((i + .5) * bw + (r() < .5 ? -1.5 : 1.5), stilt + ((r() * 7) | 0) * fh + .5);
      for (let k = 0; k <= 7; k++) f.box(0, f.W, stilt + k * fh - .12, stilt + k * fh + .06, 0, .07, white, 'ftu'); for (const i of [0, n]) f.box(i * bw - .35, i * bw + .35, .1, H, 0, .14, rust, 'flr'); f.pipe(bw - .1, .3, H - .6); f.pipe(f.W - bw + .1, .3, H - .6); f.box(-.1, f.W + .1, H - .16, H, 0, .2, white, 'flrtu');
      if (road && Math.abs(spine.locate(f.ox, f.oz).u) < 45) f.sign(shopSign(main, 'Divya Deepa Towers', 'ದಿವ್ಯ ದೀಪ ಟವರ್ಸ್', '#ece8dd', '#5a2418', '#5a2418', 384, 72), f.W / 2 - 4, f.W / 2 + 4, H - .95, H + .55, .28, white, .1);
    }
    // Keep the forecourt open: modules built later leave reserved frontage free.
    ctx.reserved.push({ name: 'Divya Deepa Towers forecourt', owner: 'north', side: 1, s: 1647.5, length: 41, s0: 1627, s1: 1668 });
    const f = between(P, 1666, 41.8, 1629.8, 40.3); f.box(13, 19, H, H + 3, -14, -7, cream); f.box(14, 18, H + 3, H + 5, -13, -9, white); f.tank(8, -8, H); f.tank(24, -8, H, '#dedcd2'); f.tank(26.2, -8.3, H);
    apron(P, 1628, 1667, 1, 12.6, 41.5, '#9a958a'); compound(P, 1627, 1667.5, 1, 12.4, { h: 1.6, col: '#cfc2a4', cope: '#a9674a', rail: .5, gaps: [[1644, 1651]] }); gate(P, 1644, 1651, 1, 12.5, 2, '#5b4636'); for (let i = 0; i < 10; i++) { const s = 1629 + i * 3.8; if (s > 1641 && s < 1653) continue; between(P, s + 1, 13.8, s, 13.8).plant(leaf.bush, 0, 0, .1, 2 + r(), 1.5 + r(), '#fff', 3, r() * 3); }
    P.flush(ctx, 1648);
  }
}
