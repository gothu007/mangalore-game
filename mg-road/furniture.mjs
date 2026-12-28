// Street furniture for MG Road: lamps and their adverts, power poles and wires, signals, signs, shelters, carts, hoardings.
import { THREE, CHUNK, rng, mergeGeometries, litSheet } from './core.mjs';
import { FX } from './fx.mjs';

// Signals that control traffic along MG Road. s = centre of the junction, stop = distance from s to the stop line.
export const SIGNALS = [
  { name: 'PVS Circle', s: 0, stop: 14, offset: 0 },
  { name: 'Junction by T.M.A. Pai centre', s: 482, stop: 14, offset: 17 },
  { name: 'Lalbagh', s: 1102, stop: 14, offset: 31 },
];
const CYCLE = { green: 26, amber: 3, red: 21 }, PERIOD = CYCLE.green + CYCLE.amber + CYCLE.red;
const phase = (signal, shift = 0) => { const t = (performance.now() / 1000 + signal.offset + shift) % PERIOD; return t < CYCLE.green ? 'green' : t < CYCLE.green + CYCLE.amber ? 'amber' : 'red'; };

// 'red' | 'amber' | 'green' for traffic along MG Road at the signal nearest to s. More than 90 m from any signal: 'green'.
export function signalState(ctx, s) {
  let best = null; for (const g of SIGNALS) if (!best || Math.abs(g.s - s) < Math.abs(best.s - s)) best = g;
  return Math.abs(best.s - s) > 90 ? 'green' : phase(best);
}

// ---------------------------------------------------------------- texture atlas
// One atlas for every painted, printed and bare surface, so each 80 m chunk of furniture is a single draw call.
const ATLAS_W = 2048, ATLAS_H = 4096, PAD = 8;
const KN = '"Nirmala UI", "Noto Sans Kannada", Arial, sans-serif', SANS = '"Segoe UI", Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif', HEAVY = 'Impact, "Arial Black", sans-serif', SCRIPT = '"Segoe Script", "Brush Script MT", cursive';

// Draws text shrunk to fit maxWidth. align: 'center' | 'left' | 'right'.
function text(c, str, x, y, maxWidth, px, color, face = SANS, weight = 700, align = 'center') {
  c.textAlign = align; c.textBaseline = 'middle';
  do { c.font = `${weight} ${px}px ${face}`; px -= 1; } while (c.measureText(str).width > maxWidth && px > 6);
  c.fillStyle = color; c.fillText(str, x, y);
}
const fill = (c, color, x, y, w, h) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
const disc = (c, color, x, y, r) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
const shape = (c, color, pts) => { c.fillStyle = color; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); c.fill(); };
const shade = (c, w, h, a, b) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, w, h); };

// Sun-faded print, rain streaks and dust gathered along the bottom edge.
function weather(c, w, h, r, amount = 1) {
  fill(c, `rgba(214,206,190,${.1 * amount})`, 0, 0, w, h);
  for (let i = 0; i < 16 * amount; i++) { const x = r() * w, y = r() * h * .5, g = c.createLinearGradient(0, y, 0, y + h * .5); g.addColorStop(0, 'rgba(60,46,32,0)'); g.addColorStop(.3, `rgba(60,46,32,${.05 + r() * .07})`); g.addColorStop(1, 'rgba(60,46,32,0)'); c.fillStyle = g; c.fillRect(x, y, 2 + r() * 9, h * .5); }
  const g = c.createLinearGradient(0, h * .8, 0, h); g.addColorStop(0, 'rgba(92,66,44,0)'); g.addColorStop(1, `rgba(92,66,44,${.22 * amount})`); c.fillStyle = g; c.fillRect(0, h * .8, w, h * .2);
}

// Invented local businesses. No people and no real brands.
const POLE_ADS = {
  coffee(c, w, h) { shade(c, w, h, '#5b2b16', '#2f150b'); text(c, 'ಕರಾವಳಿ ಕಾಫಿ', w / 2, 44, w * .86, 36, '#f3d9a4', KN); text(c, 'KARAVALI', w / 2, 88, w * .8, 40, '#fff4dc', SERIF); text(c, 'filter coffee', w / 2, 122, w * .8, 25, '#e7b867', SERIF, 'italic 400');
    shape(c, '#c9ccd0', [[80, 190], [176, 190], [164, 300], [92, 300]]); shape(c, '#eef0f1', [[92, 190], [112, 190], [114, 300], [100, 300]]); c.fillStyle = '#8a5230'; c.beginPath(); c.ellipse(128, 190, 48, 13, 0, 0, 7); c.fill(); c.fillStyle = '#e9cfa6'; c.beginPath(); c.ellipse(128, 189, 40, 9, 0, 0, 7); c.fill(); fill(c, '#a5a9ad', 62, 300, 132, 14); text(c, 'Fresh ground daily', w / 2, 350, w * .86, 22, '#f3d9a4'); },
  sarees(c, w, h) { shade(c, w, h, '#8c1238', '#5c0a28'); fill(c, '#d9a63a', 0, 0, 26, h); fill(c, '#d9a63a', w - 26, 0, 26, h); for (let y = 8; y < h; y += 26) for (const x of [13, w - 13]) { shape(c, '#8c1238', [[x, y], [x + 9, y + 11], [x, y + 22], [x - 9, y + 11]]); }
    text(c, 'ನೇತ್ರಾವತಿ', w / 2, 76, 180, 44, '#ffe6a6', KN); text(c, 'Nethravathi', w / 2, 134, 180, 38, '#fff', SERIF); text(c, 'SILKS & SAREES', w / 2, 170, 176, 21, '#f0cf83'); fill(c, '#d9a63a', 60, 196, 136, 3); text(c, 'Wedding', w / 2, 238, 180, 36, '#fff', SERIF, 'italic 700'); text(c, 'collection', w / 2, 276, 180, 32, '#fff', SERIF, 'italic 400'); text(c, 'Car Street', w / 2, 342, 170, 23, '#ffe6a6'); },
  icecream(c, w, h) { fill(c, '#f7c8d3', 0, 0, w, h); fill(c, '#fff6ec', 0, h * .72, w, h * .28); text(c, 'Kudla', w / 2, 48, w * .8, 58, '#a11d4b', SCRIPT); text(c, 'ICE CREAM', w / 2, 98, w * .84, 37, '#a11d4b', HEAVY, 400);
    shape(c, '#c98a45', [[92, 210], [164, 210], [128, 306]]); c.strokeStyle = '#a66b2c'; c.lineWidth = 2; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(96 + i * 18, 212); c.lineTo(124 + i * 5, 290 - i * 14); c.stroke(); } disc(c, '#fdf3d7', 108, 188, 32); disc(c, '#7a3f24', 150, 188, 32); disc(c, '#e8648a', 128, 156, 32); disc(c, '#b3122e', 128, 122, 9); text(c, 'Gadbad ₹ 90', w / 2, 344, w * .84, 32, '#a11d4b'); },
  college(c, w, h) { fill(c, '#f4f1e6', 0, 0, w, h); fill(c, '#123a7a', 0, 0, w, 122); text(c, 'PHALGUNI', w / 2, 42, w * .86, 44, '#fff', SERIF); text(c, 'PU COLLEGE', w / 2, 88, w * .8, 28, '#ffd34d'); shape(c, '#c8202c', [[0, 142], [w, 132], [w, 214], [0, 224]]); text(c, 'ADMISSIONS', w / 2, 164, w * .84, 32, '#fff'); text(c, 'OPEN', w / 2, 197, w * .84, 30, '#fff');
    ['Science PCMB', 'Science PCMC', 'Commerce CEBA'].forEach((t, i) => text(c, t, w / 2, 254 + i * 31, w * .84, 24, '#123a7a')); text(c, '0824 555 0136', w / 2, 356, w * .84, 26, '#c8202c'); },
  dental(c, w, h) { fill(c, '#e9f6f6', 0, 0, w, h); fill(c, '#0f8a8c', 0, h - 92, w, 92); c.fillStyle = '#fff'; c.strokeStyle = '#0f8a8c'; c.lineWidth = 6; c.beginPath(); c.moveTo(78, 74); c.bezierCurveTo(90, 34, 122, 54, 128, 58); c.bezierCurveTo(134, 54, 166, 34, 178, 74); c.bezierCurveTo(186, 112, 160, 124, 154, 172); c.bezierCurveTo(148, 184, 140, 170, 128, 130); c.bezierCurveTo(116, 170, 108, 184, 102, 172); c.bezierCurveTo(96, 124, 70, 112, 78, 74); c.fill(); c.stroke();
    text(c, 'ಪಣಂಬೂರು', w / 2, 212, w * .84, 32, '#0b5f61', KN); text(c, 'Panambur', w / 2, 246, w * .8, 32, '#0b5f61'); text(c, 'DENTAL CARE', w / 2, 275, w * .84, 22, '#0b5f61'); text(c, '1st floor, near signal', w / 2, 320, w * .86, 22, '#fff'); text(c, 'Open 9 to 8', w / 2, 354, w * .84, 26, '#fff'); },
  homes(c, w, h) { shade(c, w, h, '#f0a03c', '#fbe3b6'); shape(c, '#24465a', [[0, 384], [0, 236], [34, 236], [34, 196], [82, 196], [82, 262], [104, 262], [104, 158], [164, 158], [164, 232], [198, 232], [198, 188], [238, 188], [238, 250], [256, 250], [256, 384]]); for (let y = 176; y < 320; y += 18) for (let x = 112; x < 158; x += 15) fill(c, '#ffe3a1', x, y, 8, 9); for (let y = 212; y < 320; y += 18) for (let x = 42; x < 78; x += 13) fill(c, '#c9dce4', x, y, 7, 9);
    text(c, 'Coast & Palm', w / 2, 46, w * .88, 40, '#24465a', SERIF); text(c, '2 & 3 BHK FLATS', w / 2, 92, w * .84, 28, '#fff'); text(c, 'Site visit: Kottara', w / 2, 346, w * .86, 25, '#fff'); },
  fish(c, w, h) { fill(c, '#0c5fa0', 0, 0, w, h); fill(c, '#f6d21f', 0, 0, w, 84); text(c, 'ಮೀನು ಊಟ', w / 2, 44, w * .84, 46, '#a11313', KN); c.fillStyle = '#e8eef2'; c.beginPath(); c.ellipse(120, 176, 82, 34, 0, 0, 7); c.fill(); shape(c, '#e8eef2', [[190, 176], [236, 142], [236, 210]]); disc(c, '#173a52', 66, 168, 6); c.strokeStyle = '#9db3c0'; c.lineWidth = 3; for (let x = 96; x < 180; x += 16) { c.beginPath(); c.arc(x, 176, 20, -.9, .9); c.stroke(); }
    text(c, 'KADALU', w / 2, 250, w * .8, 50, '#fff', HEAVY, 400); text(c, 'Fish Meals', w / 2, 296, w * .84, 32, '#f6d21f'); text(c, 'Lunch from ₹ 120', w / 2, 348, w * .86, 26, '#fff'); },
  phones(c, w, h) { fill(c, '#f2f2f0', 0, 0, w, h); fill(c, '#d7281f', 0, 0, w, 106); text(c, 'BEACHLINE', w / 2, 40, w * .88, 42, '#fff'); text(c, 'MOBILES', w / 2, 80, w * .8, 32, '#fff'); for (const [x, col] of [[56, '#23262b'], [104, '#3a5a86'], [152, '#8b8f94']]) { c.fillStyle = col; c.beginPath(); c.roundRect(x, 140, 46, 96, 8); c.fill(); fill(c, '#b8d4e6', x + 4, 148, 38, 78); } text(c, 'EXCHANGE', w / 2, 272, w * .84, 38, '#d7281f', HEAVY, 400); text(c, 'any old phone', w / 2, 306, w * .84, 26, '#222', SANS, 600); text(c, 'EMI from ₹ 899', w / 2, 350, w * .84, 27, '#222'); },
  tiles(c, w, h) { fill(c, '#e9dfcf', 0, 0, w, h); for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) { c.fillStyle = ['#b4482a', '#a53d23', '#c25a38'][(x * 7 + y * 5) % 3]; c.beginPath(); c.roundRect(x * 44 - (y % 2) * 22, 118 + y * 30, 42, 44, [0, 0, 20, 20]); c.fill(); } text(c, 'ತುಳುನಾಡು', w / 2, 40, w * .84, 40, '#7c2a15', KN); text(c, 'Tulunad Roof Tiles', w / 2, 84, w * .88, 30, '#7c2a15'); text(c, 'Clay tiles since 1962', w / 2, 296, w * .86, 23, '#4a3a2c', SANS, 600); text(c, '0824 555 0171', w / 2, 344, w * .84, 29, '#7c2a15'); },
};
const STANDING_ADS = {
  gold(c, w, h) { shade(c, w, h, '#14262c', '#0b1518'); c.strokeStyle = '#dcae4c'; for (let k = 0; k < 3; k++) { c.lineWidth = 7 - k * 2; c.beginPath(); c.arc(128, 170 - k * 6, 84 - k * 15, .25, Math.PI - .25); c.stroke(); } for (let i = 0; i < 13; i++) { const a = .3 + i * .21; disc(c, i % 2 ? '#f0cf7d' : '#b3243c', 128 + Math.cos(a) * 84, 170 + Math.sin(a) * 84, 7); } shape(c, '#f0cf7d', [[128, 252], [146, 280], [128, 312], [110, 280]]); text(c, 'Suvarna', w / 2, 364, w * .84, 52, '#f0cf7d', SERIF, 'italic 400'); text(c, 'ಸುವರ್ಣ ಜ್ಯುವೆಲ್ಸ್', w / 2, 412, w * .84, 26, '#fff', KN); text(c, 'No wastage on bangles', w / 2, 460, w * .84, 20, '#cfd8da', SANS, 400); },
  mango(c, w, h) { shade(c, w, h, '#fdd55c', '#f39a1f'); c.fillStyle = '#ee7d1a'; c.beginPath(); c.ellipse(128, 220, 72, 94, .5, 0, 7); c.fill(); c.fillStyle = '#f8a92f'; c.beginPath(); c.ellipse(110, 200, 38, 62, .5, 0, 7); c.fill(); shape(c, '#2f7a32', [[168, 128], [232, 92], [214, 150], [176, 148]]); text(c, 'Mango', w / 2, 52, w * .84, 64, '#8c2a08', SCRIPT); text(c, 'FRESH JUICE', w / 2, 366, w * .86, 44, '#8c2a08', HEAVY, 400); text(c, 'ತಾಜಾ ಹಣ್ಣಿನ ರಸ', w / 2, 416, w * .84, 28, '#5c1c06', KN); text(c, '₹ 40', w / 2, 466, w * .8, 46, '#fff', HEAVY, 400); },
  festival(c, w, h) { fill(c, '#5a1846', 0, 0, w, h); for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12; shape(c, i % 2 ? '#e7912c' : '#f2c84b', [[128 + Math.cos(a - .1) * 40, 170 + Math.sin(a - .1) * 40], [128 + Math.cos(a) * 104, 170 + Math.sin(a) * 104], [128 + Math.cos(a + .1) * 40, 170 + Math.sin(a + .1) * 40]]); } disc(c, '#fff0c8', 128, 170, 42); disc(c, '#b3243c', 128, 170, 28); text(c, 'KARAVALI', w / 2, 316, w * .84, 46, '#f2c84b', SERIF); text(c, 'UTSAVA', w / 2, 364, w * .84, 46, '#f2c84b', SERIF); text(c, 'ಕರಾವಳಿ ಉತ್ಸವ', w / 2, 414, w * .84, 30, '#fff', KN); text(c, 'Food, crafts, music', w / 2, 464, w * .84, 23, '#f4d9e6', SANS, 400); },
  optics(c, w, h) { fill(c, '#f6f4ef', 0, 0, w, h); c.strokeStyle = '#1b2a3a'; c.lineWidth = 12; for (const x of [78, 178]) { c.fillStyle = '#9cc6d8'; c.beginPath(); c.roundRect(x - 40, 128, 80, 62, 26); c.fill(); c.stroke(); } c.beginPath(); c.moveTo(118, 150); c.quadraticCurveTo(128, 138, 138, 150); c.stroke(); text(c, 'Drishti', w / 2, 60, w * .8, 62, '#1b2a3a', SERIF); text(c, 'OPTICALS', w / 2, 252, w * .8, 38, '#1b2a3a'); fill(c, '#e0592a', 0, 306, w, 116); text(c, 'Frames', w / 2, 340, w * .8, 38, '#fff'); text(c, 'from ₹ 499', w / 2, 388, w * .84, 40, '#fff'); text(c, 'Free eye test', w / 2, 466, w * .84, 30, '#1b2a3a', SANS, 600); },
};
const HOARDING_ADS = {
  monsoon(c, w, h) { shade(c, w, h, '#1c6e74', '#0b3c46'); for (let i = 0; i < 90; i++) { fill(c, 'rgba(200,230,235,.25)', (i * 97) % w, (i * 53) % h, 2, 22); } shape(c, '#f2b632', [[404, 176], [430, 110], [506, 84], [582, 110], [608, 176], [574, 162], [540, 176], [506, 162], [472, 176], [438, 162]]); fill(c, '#e9e4d6', 503, 160, 6, 106); c.strokeStyle = '#e9e4d6'; c.lineWidth = 6; c.beginPath(); c.arc(494, 266, 12, 0, 3.14); c.stroke(); text(c, 'Monsoon Sale', 34, 92, 350, 62, '#fff', SERIF, 'italic 700', 'left'); text(c, 'ಮಳೆಗಾಲದ ಮಾರಾಟ', 34, 158, 340, 38, '#f2d389', KN, 700, 'left'); text(c, 'Umbrellas, raincoats, school bags', 34, 212, 350, 26, '#dff0f0', SANS, 400, 'left'); text(c, 'Shetty & Rao Stores, Lalbagh', 34, 270, 350, 28, '#fff', SANS, 600, 'left'); },
  rice(c, w, h) { fill(c, '#c61f26', 0, 0, w, h); shape(c, '#f6e6bd', [[380, 0], [640, 0], [640, 320], [300, 320]]); shape(c, '#e9dcc0', [[436, 70], [572, 70], [590, 286], [418, 286]]); fill(c, '#1f6b34', 424, 132, 160, 92); text(c, 'GURUPURA', 504, 160, 146, 30, '#fff'); text(c, 'boiled rice', 504, 196, 146, 27, '#f7dc6a', SERIF, 'italic 400'); text(c, 'ಊರಿನ ಅಕ್ಕಿ', 32, 84, 310, 64, '#fff', KN, 700, 'left'); text(c, 'Rice from', 32, 156, 290, 44, '#ffe08a', SERIF, 400, 'left'); text(c, 'our own fields', 32, 204, 290, 44, '#ffe08a', SERIF, 400, 'left'); text(c, '5 kg, 10 kg, 25 kg', 32, 272, 270, 30, '#fff', SANS, 600, 'left'); },
  cement(c, w, h) { shade(c, w, h, '#f3b51b', '#e48a12'); shape(c, '#2b2f36', [[0, 320], [0, 236], [640, 196], [640, 320]]); text(c, 'GHAT', 30, 74, 250, 92, '#2b2f36', HEAVY, 400, 'left'); text(c, 'CEMENT', 30, 158, 330, 88, '#2b2f36', HEAVY, 400, 'left'); text(c, 'Stands up to four months of rain', 30, 272, 560, 34, '#fff', SANS, 600, 'left'); shape(c, '#e8e4da', [[430, 40], [580, 34], [594, 206], [422, 212]]); shape(c, '#b9271c', [[426, 92], [585, 88], [589, 142], [424, 148]]); text(c, 'GHAT 53', 506, 118, 140, 34, '#fff', HEAVY, 400); },
  resort(c, w, h) { shade(c, w, h, '#7cc1df', '#dff0ee'); fill(c, '#2b86a5', 0, 176, w, 60); shape(c, '#e8cf9a', [[0, 236], [640, 212], [640, 320], [0, 320]]); for (const [x, y, k] of [[520, 226, 1], [580, 236, .8]]) { c.strokeStyle = '#6b4c2e'; c.lineWidth = 9 * k; c.beginPath(); c.moveTo(x, y + 40); c.quadraticCurveTo(x - 18 * k, y - 60 * k, x + 8 * k, y - 130 * k); c.stroke(); c.lineWidth = 7 * k; c.strokeStyle = '#2d6b35'; for (let i = 0; i < 9; i++) { const a = Math.PI * (.95 + i * .14); c.beginPath(); c.moveTo(x + 8 * k, y - 130 * k); c.quadraticCurveTo(x + Math.cos(a) * 50 * k, y - 160 * k + Math.sin(a) * 24 * k, x + Math.cos(a) * 78 * k, y - 96 * k + Math.sin(a) * 30 * k); c.stroke(); } } text(c, 'Someshwara Sands', 30, 66, 430, 52, '#0e4257', SERIF, 700, 'left'); text(c, 'Beach cottages, 14 km', 30, 122, 400, 32, '#0e4257', SANS, 600, 'left'); text(c, 'ಸೋಮೇಶ್ವರ ಕಡಲ ತೀರ', 30, 274, 420, 38, '#7a4a1c', KN, 700, 'left'); },
  furniture(c, w, h) { fill(c, '#efe9df', 0, 0, w, h); fill(c, '#243c2c', 0, 0, 250, h); c.fillStyle = '#a8552f'; c.beginPath(); c.roundRect(296, 150, 300, 84, 18); c.fill(); c.fillStyle = '#bf683d'; for (const x of [312, 450]) { c.beginPath(); c.roundRect(x, 176, 130, 52, 10); c.fill(); } c.fillStyle = '#8e4526'; for (const x of [282, 580]) { c.beginPath(); c.roundRect(x, 172, 32, 74, 12); c.fill(); } fill(c, '#3a2a1e', 304, 244, 12, 20); fill(c, '#3a2a1e', 576, 244, 12, 20); text(c, 'Teak', 124, 84, 200, 74, '#efe9df', SERIF, 'italic 400'); text(c, '& CANE', 124, 146, 200, 46, '#d6a552', SERIF); text(c, 'Bejai Main Road', 124, 268, 210, 27, '#efe9df', SANS, 400); text(c, 'Sofa weeks: 30% off', 448, 74, 340, 40, '#243c2c', SANS, 700); },
};

// Karnataka-style green direction signs. rows: [arrow, Kannada, English, distance]
const PLACE = { lalbagh: ['ಲಾಲ್‌ಬಾಗ್', 'Lalbagh'], ladyhill: ['ಲೇಡಿಹಿಲ್', 'Ladyhill'], hampankatta: ['ಹಂಪನಕಟ್ಟೆ', 'Hampankatta'], bejai: ['ಬಿಜೈ', 'Bejai'], kottara: ['ಕೊಟ್ಟಾರ', 'Kottara'] };
const DIRECTIONS = [
  { s: 74, side: -1, rows: [['up', 'lalbagh', '1.0'], ['up', 'ladyhill', '1.6']] },
  { s: 612, side: -1, rows: [['up', 'lalbagh', '0.5'], ['up', 'kottara', '']] },
  { s: 1046, side: -1, rows: [['up', 'ladyhill', '0.7'], ['right', 'bejai', '']] },
  { s: 1660, side: 1, rows: [['up', 'lalbagh', '0.6'], ['up', 'hampankatta', '']] },
  { s: 1166, side: 1, rows: [['up', 'hampankatta', ''], ['left', 'bejai', '']] },
  { s: 560, side: 1, rows: [['up', 'hampankatta', '']] },
];
function drawDirection(c, w, h, rows) {
  fill(c, '#f2f2ea', 0, 0, w, h); c.fillStyle = '#0c5c39'; c.beginPath(); c.roundRect(7, 7, w - 14, h - 14, 12); c.fill();
  const rh = (h - 20) / rows.length;
  rows.forEach(([dir, place, km], i) => {
    const y = 10 + rh * (i + .5), [kn, en] = PLACE[place], right = dir === 'right', ax = right ? w - 48 : 48, tx = right ? 28 : 92, size = Math.min(rh, 124);
    c.save(); c.translate(ax, y); c.rotate({ up: 0, right: Math.PI / 2, left: -Math.PI / 2 }[dir]); shape(c, '#f6f6ee', [[0, -38], [25, -6], [9, -10], [9, 38], [-9, 38], [-9, -10], [-25, -6]]); c.restore();
    text(c, kn, tx, y - size * .23, km ? 240 : 300, size * .4, '#f6f6ee', KN, 700, 'left'); text(c, en, tx, y + size * .24, km ? 240 : 300, size * .37, '#f6f6ee', SANS, 600, 'left');
    if (km) text(c, km + ' km', w - 24, y, 96, 36, '#f6f6ee', SANS, 600, 'right');
    if (i) fill(c, 'rgba(246,246,238,.75)', 20, 10 + rh * i, w - 40, 3);
  });
}

// Bare material swatches, 256 x 512 px for about 2 x 4 m. Light ones are tinted by vertex colour.
const speckle = (c, w, h, r, n, colors, size) => { for (let i = 0; i < n; i++) { c.fillStyle = colors[Math.floor(r() * colors.length)]; const k = size * (.3 + r() * r() * 1.6); c.beginPath(); c.ellipse(r() * w, r() * h, k, k * (.5 + r()), r() * 3, 0, 7); c.fill(); } };
const SWATCHES = {
  paint(c, w, h, r) { fill(c, '#e9e8e4', 0, 0, w, h); speckle(c, w, h, r, 240, ['rgba(110,100,86,.1)', 'rgba(255,255,255,.16)', 'rgba(80,70,60,.08)'], 13); speckle(c, w, h, r, 90, ['rgba(112,62,34,.45)', 'rgba(70,56,46,.4)'], 2.2); for (let i = 0; i < 26; i++) fill(c, `rgba(86,66,48,${.05 + r() * .08})`, r() * w, r() * h, 1 + r() * 5, 60 + r() * 150); },
  steel(c, w, h, r) { fill(c, '#c9ccce', 0, 0, w, h); speckle(c, w, h, r, 700, ['rgba(255,255,255,.12)', 'rgba(96,104,110,.13)', 'rgba(150,156,160,.18)'], 9); for (let i = 0; i < 34; i++) fill(c, `rgba(104,74,50,${.05 + r() * .1})`, r() * w, r() * h, 1 + r() * 4, 40 + r() * 170); },
  rust(c, w, h, r) { fill(c, '#7a4a30', 0, 0, w, h); speckle(c, w, h, r, 900, ['rgba(56,32,22,.35)', 'rgba(158,88,44,.32)', 'rgba(112,60,34,.4)', 'rgba(130,120,108,.2)'], 12); speckle(c, w, h, r, 500, ['rgba(186,104,50,.4)', 'rgba(34,22,17,.4)'], 2.4); },
  concrete(c, w, h, r) { fill(c, '#a7a297', 0, 0, w, h); speckle(c, w, h, r, 420, ['rgba(66,62,54,.12)', 'rgba(224,218,204,.14)', 'rgba(98,86,68,.12)'], 15); speckle(c, w, h, r, 900, ['rgba(60,56,50,.35)', 'rgba(226,222,210,.35)'], 1.1); for (let i = 0; i < 30; i++) fill(c, `rgba(42,42,38,${.05 + r() * .11})`, r() * w, r() * h * .6, 2 + r() * 9, 90 + r() * 260); },
  wood(c, w, h, r) { fill(c, '#8d6a47', 0, 0, w, h); for (let i = 0; i < 260; i++) fill(c, ['rgba(52,34,20,.2)', 'rgba(196,158,110,.18)', 'rgba(120,112,100,.2)'][i % 3], r() * w, r() * h, 1 + r() * 2.5, 60 + r() * 260); for (let x = 0; x < w; x += 64) fill(c, 'rgba(26,17,10,.8)', x, 0, 3, h); },
  sheet(c, w, h, r) { for (let x = 0; x < w; x += 16) { const g = c.createLinearGradient(x, 0, x + 16, 0); g.addColorStop(0, '#8f9496'); g.addColorStop(.5, '#e2e4e3'); g.addColorStop(1, '#8f9496'); c.fillStyle = g; c.fillRect(x, 0, 16, h); } speckle(c, w, h, r, 130, ['rgba(120,66,36,.28)', 'rgba(70,60,50,.18)'], 13); },
  cloth(c, w, h, r) { fill(c, '#e6e3dc', 0, 0, w, h); for (let i = 0; i < 40; i++) fill(c, i % 2 ? 'rgba(60,50,40,.07)' : 'rgba(255,255,255,.12)', 0, r() * h, w, 3 + r() * 12); speckle(c, w, h, r, 60, ['rgba(90,66,44,.13)', 'rgba(50,50,46,.09)'], 24); },
  bills(c, w, h, r) { fill(c, '#6d6f6e', 0, 0, w, h); for (let i = 0; i < 44; i++) { const pw = 44 + r() * 58, ph = 50 + r() * 66; c.save(); c.translate(r() * w, r() * h); c.rotate((r() - .5) * .3); fill(c, ['#ddd8c8', '#e2c94e', '#d98f9d', '#a9cbb4', '#d9d4c6', '#c7473b', '#b5c9da'][Math.floor(r() * 7)], -pw / 2, -ph / 2, pw, ph); for (let k = 0; k < 6; k++) fill(c, k ? 'rgba(38,34,40,.6)' : 'rgba(160,20,24,.8)', -pw * .4, -ph * .38 + k * ph * .14, pw * (.4 + r() * .4), k ? 2.5 : ph * .1); c.restore(); } speckle(c, w, h, r, 130, ['rgba(109,111,110,.85)', 'rgba(82,72,60,.4)'], 9); },
};
// [roughness, metalness] of each bare swatch. Printed panels use the default.
const FINISH = { paint: [.62, .12], steel: [.5, .45], rust: [.92, .15], concrete: [.95, 0], wood: [.88, 0], sheet: [.5, .4], cloth: [.95, 0], bills: [.9, 0] };

const loadImage = name => new Promise(done => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = new URL('../textures/mg-road/' + name, import.meta.url).href; });

async function createAtlas() {
  const photos = await Promise.all(['pole-damro-v.jpg', 'pole-damro-sale.jpg', 'pole-damro-blue.jpg'].map(loadImage));
  const canvas = document.createElement('canvas'); canvas.width = ATLAS_W; canvas.height = ATLAS_H; const c = canvas.getContext('2d');
  const surface = document.createElement('canvas'); surface.width = ATLAS_W / 8; surface.height = ATLAS_H / 8; const sc = surface.getContext('2d');
  sc.fillStyle = 'rgb(0,150,0)'; sc.fillRect(0, 0, surface.width, surface.height);
  const regions = {}, r = rng(77); let x = PAD, y = PAD, row = 0;
  const put = (name, w, h, draw, wear = 1) => {
    if (x + w + PAD > ATLAS_W) { x = PAD; y += row + PAD * 2; row = 0; }
    if (y + h + PAD > ATLAS_H) throw new Error('furniture atlas is full at ' + name);
    const tile = document.createElement('canvas'); tile.width = w; tile.height = h; const t = tile.getContext('2d');
    draw(t, w, h, r); if (wear) { t.setTransform(1, 0, 0, 1, 0, 0); weather(t, w, h, r, wear); }
    c.drawImage(tile, x - PAD, y - PAD, w + PAD * 2, h + PAD * 2); c.drawImage(tile, x, y); // bleed, so mipmaps stay clean
    const f = FINISH[name]; if (f) { sc.fillStyle = `rgb(0,${Math.round(f[0] * 255)},${Math.round(f[1] * 255)})`; sc.fillRect((x - PAD) / 8, (y - PAD) / 8, (w + PAD * 2) / 8, (h + PAD * 2) / 8); }
    regions[name] = { x: x / ATLAS_W, y: 1 - (y + h) / ATLAS_H, w: w / ATLAS_W, h: h / ATLAS_H, bare: !!f };
    x += w + PAD * 2; row = Math.max(row, h);
  };
  for (const [name, draw] of Object.entries(SWATCHES)) put(name, 256, 512, draw, 0);
  for (const [name, draw] of Object.entries(STANDING_ADS)) put(name, 256, 512, draw, .8);
  photos.forEach((img, i) => { if (img) put('damro' + i, 256, 384, (t, w, h) => t.drawImage(img, 0, 0, w, h), .5); });
  for (const [name, draw] of Object.entries(POLE_ADS)) put(name, 256, 384, draw, 1);
  for (const [name, draw] of Object.entries(HOARDING_ADS)) put(name, 640, 320, draw, 1);
  DIRECTIONS.forEach((d, i) => put('dir' + i, 448, 256, (t, w, h) => drawDirection(t, w, h, d.rows), .5));
  put('noparking', 128, 128, (t, w) => { fill(t, '#c4161c', 0, 0, w, w); disc(t, '#1c4fa0', 64, 64, 49); t.strokeStyle = '#c4161c'; t.lineWidth = 12; t.beginPath(); t.moveTo(28, 28); t.lineTo(100, 100); t.stroke(); }, .6);
  put('nostopping', 128, 128, (t, w) => { fill(t, '#c4161c', 0, 0, w, w); disc(t, '#1c4fa0', 64, 64, 49); t.strokeStyle = '#c4161c'; t.lineWidth = 12; for (const k of [1, -1]) { t.beginPath(); t.moveTo(64 - 36, 64 - 36 * k); t.lineTo(64 + 36, 64 + 36 * k); t.stroke(); } }, .6);
  put('speed', 128, 128, (t, w) => { fill(t, '#c4161c', 0, 0, w, w); disc(t, '#f2f0e8', 64, 64, 48); text(t, '40', 64, 67, 80, 62, '#17181a'); }, .6);
  put('stripes', 64, 256, (t, w, h) => { fill(t, '#e2b21c', 0, 0, w, h); for (let k = 0; k < 4; k++) fill(t, '#1d1d1c', 0, k * 64, w, 32); }, 1.4);
  put('police', 384, 128, (t, w, h) => { fill(t, '#f0ede2', 0, 0, w, h); fill(t, '#1d3f8c', 0, 0, w, 62); fill(t, '#b91f27', 0, 62, w, 8); text(t, 'ಮಂಗಳೂರು ನಗರ ಪೊಲೀಸ್', w / 2, 34, w * .9, 34, '#fff', KN); text(t, 'GO SLOW', w / 2, 100, w * .8, 44, '#b91f27'); }, 1.4);
  put('danger', 128, 128, (t, w) => { fill(t, '#e8c21d', 0, 0, w, w); shape(t, '#b51d1d', [[70, 14], [44, 62], [64, 62], [52, 98], [90, 48], [68, 48], [82, 14]]); text(t, 'DANGER 11 kV', 64, 112, 116, 20, '#b51d1d'); }, 1);
  put('busstop', 960, 96, (t, w, h) => { fill(t, '#17508e', 0, 0, w, h); fill(t, '#e8b62a', 0, h - 9, w, 9); text(t, 'ಬಸ್ ನಿಲ್ದಾಣ', 250, 44, 420, 58, '#fff', KN); text(t, 'BUS STOP', 690, 44, 400, 54, '#fff'); }, 1);
  put('tea', 448, 128, (t, w, h) => { fill(t, '#f1e4c0', 0, 0, w, h); fill(t, '#a01f1f', 0, 0, w, 12); fill(t, '#a01f1f', 0, h - 12, w, 12); text(t, 'ಚಹಾ, ಕಾಫಿ', 130, 66, 210, 46, '#a01f1f', KN); text(t, 'TEA STALL', 336, 66, 200, 42, '#1d3b2c'); }, 1.5);
  put('coconut', 448, 128, (t, w, h) => { fill(t, '#2f7a3a', 0, 0, w, h); text(t, 'ಎಳನೀರು', 130, 66, 210, 56, '#fdf4c8', KN); text(t, 'Tender coconut', 334, 66, 200, 32, '#fff'); }, 1.5);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const finish = new THREE.CanvasTexture(surface);
  // After dark: boards on the lamp posts shine from inside, hoardings stand under lamps, road signs only return a little light.
  const SHINE = { busstop: .8, tea: .55, coconut: .25, college: .45, dental: .45, phones: .5, icecream: .6, tiles: .3, homes: .6, optics: .5 }, spots = Object.entries(regions).filter(([, q]) => !q.bare).map(([name, q]) => [q.x, q.y, q.x + q.w, q.y + q.h, SHINE[name] ?? (HOARDING_ADS[name] ? .62 : POLE_ADS[name] || STANDING_ADS[name] || name.startsWith('damro') ? .8 : .06), !!HOARDING_ADS[name]]);
  const material = new THREE.MeshStandardMaterial({ name: 'furniture', map, roughnessMap: finish, metalnessMap: finish, roughness: 1, metalness: 1, vertexColors: true, side: THREE.DoubleSide });
  return { regions, material: litSheet(material, spots, 512, 1024) };
}

// ---------------------------------------------------------------- modelling kit
// Builds one object from textured parts in local space: +y up, +z the front, metres. Colour tints the swatch.
const UP = new THREE.Vector3(0, 1, 0);
class Kit {
  constructor(regions, seed) { this.regions = regions; this.r = rng(seed); this.parts = []; }
  // Maps a run of vertices into a region. Bare swatches use a random window sized in metres, so texture scale stays constant.
  uv(g, from, count, name, mu = 1, mv = 1) {
    const R = this.regions[name], a = g.attributes.uv, wu = R.bare ? Math.min(1, mu / 2) : 1, wv = R.bare ? Math.min(1, mv / 4) : 1, ou = this.r() * (1 - wu), ov = this.r() * (1 - wv);
    for (let i = from; i < from + count; i++) a.setXY(i, R.x + (ou + a.getX(i) * wu) * R.w, R.y + (ov + a.getY(i) * wv) * R.h);
  }
  push(g, color) {
    const n = g.attributes.position.count, C = new THREE.Color(color), arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([C.r, C.g, C.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); this.parts.push(g); return g;
  }
  box(w, h, d, x, y, z, { c = '#fff', t = 'paint', front, back, rx = 0, ry = 0, rz = 0 } = {}) {
    const g = new THREE.BoxGeometry(w, h, d), dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    dims.forEach((m, i) => this.uv(g, i * 4, 4, (i === 4 && front) || (i === 5 && back) || t, ...m));
    this.push(g, c); const a = g.attributes.color;
    if (front) for (let i = 16; i < 20; i++) a.setXYZ(i, 1, 1, 1);
    if (back) for (let i = 20; i < 24; i++) a.setXYZ(i, 1, 1, 1);
    if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
    g.translate(x, y, z); return this;
  }
  // Tapered round bar from a to b.
  rod(a, b, r0, r1 = r0, { c = '#fff', t = 'paint', n = 6, caps = false } = {}) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), len = d.length(), g = new THREE.CylinderGeometry(r1, r0, len, n, 1, !caps);
    this.uv(g, 0, g.attributes.uv.count, t, Math.max(.3, r0 * 6.3), len); g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); g.translate(...a); this.push(g, c); return this;
  }
  tube(pts, r0, r1 = r0, o = {}) { for (let i = 1; i < pts.length; i++) this.rod(pts[i - 1], pts[i], r0 + (r1 - r0) * (i - 1) / (pts.length - 1), r0 + (r1 - r0) * i / (pts.length - 1), o); return this; }
  ring(x, y, z, r, tube, { c = '#222', t = 'paint', n = 12, m = 4, rx = 0, ry = 0, rz = 0 } = {}) { const g = new THREE.TorusGeometry(r, tube, m, n); this.uv(g, 0, g.attributes.uv.count, t, .5, .5); g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz))); g.translate(x, y, z); this.push(g, c); return this; }
  ball(x, y, z, r, c, sy = 1, detail = 0) { const g = new THREE.IcosahedronGeometry(r, detail); this.uv(g, 0, g.attributes.uv.count, 'paint', .4, .4); g.scale(1, sy, 1); g.rotateY(this.r() * 6); g.translate(x, y, z); this.push(g, c); return this; }
  // Round sign plate facing +z.
  plate(x, y, z, r, region) { const g = new THREE.CircleGeometry(r, 20); this.uv(g, 0, g.attributes.uv.count, region); g.translate(x, y, z + .012); this.push(g, '#fff'); return this.rod([x, y, z - .008], [x, y, z + .01], r, r, { c: '#a9adaf', t: 'steel', n: 20, caps: true }); }
  // Arching leaves in a pot.
  plant(x, y, z, size, count, colors) {
    for (let i = 0; i < count; i++) {
      const a = i * 2.4 + this.r(), lean = .25 + this.r() * .7, L = size * (.65 + this.r() * .5), w = L * (.09 + this.r() * .06), dx = Math.cos(a), dz = Math.sin(a), g = new THREE.PlaneGeometry(1, 1, 1, 3), p = g.attributes.position;
      for (let k = 0; k < p.count; k++) { const f = p.getY(k) + .5, side = p.getX(k) * 2 * w * Math.sin(Math.min(1, f * .9 + .12) * Math.PI), out = lean * L * f * f, up = L * (f - f * f * lean * .55); p.setXYZ(k, x + dx * out - dz * side, y + up, z + dz * out + dx * side); }
      g.computeVertexNormals(); this.uv(g, 0, p.count, 'cloth', .3, .3); this.push(g, colors[i % colors.length]);
    }
    return this;
  }
  done() {
    const g = mergeGeometries(this.parts), p = g.attributes.position, c = g.attributes.color;
    // Road dust and splash darken the lowest half metre.
    for (let i = 0; i < p.count; i++) { const k = Math.min(1, .7 + Math.max(0, p.getY(i)) * .6); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k * .985, c.getZ(i) * k * .96); }
    return g;
  }
}

// ---------------------------------------------------------------- objects
const GREY = '#8d9496', DARK = '#26292b';
const adBoard = (k, w, h, y, front, back, frame = '#5d6264', depth = .17) => { // two-sided board clamped round a pole
  k.box(w, h, depth, 0, y, 0, { c: '#d8d6cf', front, back }); const e = .035;
  for (const s of [-1, 1]) { k.box(e, h + e, depth + .05, s * w / 2, y, 0, { c: frame, t: 'steel' }); k.box(w + e, e, depth + .05, 0, y + s * h / 2, 0, { c: frame, t: 'steel' }); }
};
function lamp(k, { ads, rusty, bills, mode }) {
  const paint = rusty ? { c: '#a39a90', t: 'rust' } : { c: GREY, t: 'steel' };
  k.box(.42, .05, .42, 0, .025, 0, { c: '#7d8080', t: 'steel' }).box(.3, .1, .3, 0, .08, 0, { c: '#9b968a', t: 'concrete' });
  k.rod([0, .05, 0], [0, rusty ? 1.5 : 1.1, 0], .115, .108, { ...paint, n: 8 }).rod([0, 1.1, 0], [0, 8.55, 0], .1, .055, { c: GREY, t: 'steel', n: 8 });
  k.box(.12, .34, .03, 0, .62, .115, { c: '#767c7e', t: 'steel' });
  if (bills) k.rod([0, 1.0, 0], [0, 1.0 + bills, 0], .109, .106, { t: 'bills', n: 8 });
  for (const s of [-1, 1]) {
    k.tube([[0, 8.35, 0], [s * .5, 8.72, 0], [s * 1.25, 9.05, 0], [s * 2.05, 9.24, 0]], .045, .03, { c: GREY, t: 'steel', n: 6 });
    k.box(.74, .06, .27, s * 2.36, 9.28, 0, { c: '#83898b', t: 'steel', rz: s * .12 }).box(.5, .025, .2, s * 2.42, 9.245, 0, { c: '#d9dcd6', rz: s * .12 }).box(.2, .05, .16, s * 2.12, 9.31, 0, { c: '#6a7072', rz: s * .12 });
  }
  k.rod([0, 8.5, 0], [0, 8.68, 0], .07, .05, { c: GREY, t: 'steel', n: 8, caps: true });
  if (mode === 'board') adBoard(k, .92, 1.4, 4.25, ads[0], ads[1]);
  if (mode === 'double') { adBoard(k, .92, 1.4, 4.35, ads[0], ads[1]); adBoard(k, .92, .62, 3.2, 'police', 'police'); }
  if (mode === 'frame') { for (const s of [-1, 1]) { k.box(.035, 1.4, .035, s * .46, 4.25, 0, { t: 'rust', c: '#c9b7a8' }).box(.95, .035, .035, 0, 4.25 + s * .7, 0, { t: 'rust', c: '#c9b7a8' }); } k.box(.95, .03, .03, 0, 4.25, 0, { t: 'rust', c: '#c9b7a8' }); }
}
const insulator = (k, x, y, z, c = '#4a2a1c') => k.rod([x, y, z], [x, y + .1, z], .015, .015, { c: '#555', n: 4 }).rod([x, y + .08, z], [x, y + .15, z], .055, .04, { c, n: 6, caps: true }).rod([x, y + .15, z], [x, y + .22, z], .042, .025, { c, n: 6, caps: true });
const HV = { y: 8.55, xs: [-.95, .12, .95] }, LV = { y: 7.35, xs: [-.7, -.3, .3, .7] }, TELECOM = 5.7;
// Electricity pole. Cross-arms run along local x (across the road).
function electricPole(k, { kind, box, coils, light, bills }) {
  if (kind === 'concrete') { const n = 5; for (let i = 0; i < n; i++) { const w = .24 - i * .02, h = 8.7 / n; k.box(w, h, w * .8, 0, h * (i + .5), 0, { t: 'concrete', c: i % 2 ? '#cfcabf' : '#d8d3c8' }); } }
  else if (kind === 'rail') { k.box(.13, 8.7, .018, 0, 4.35, .06, { t: 'rust' }).box(.13, 8.7, .018, 0, 4.35, -.06, { t: 'rust' }).box(.018, 8.7, .12, 0, 4.35, 0, { t: 'rust', c: '#d8cfc6' }).box(.42, .5, .42, 0, .2, 0, { t: 'concrete' }); }
  else { k.rod([0, 0, 0], [0, 4.6, 0], .1, .1, { t: 'rust', c: '#d3cbc2', n: 8 }).rod([0, 4.6, 0], [0, 8.7, 0], .075, .07, { t: 'rust', c: '#c5bcb2', n: 8, caps: true }).box(.46, .45, .46, 0, .18, 0, { t: 'concrete' }); }
  const arm = { t: 'rust', c: '#a49a92' };
  k.box(2.1, .075, .06, 0, HV.y - .06, .1, arm).box(1.6, .07, .055, 0, LV.y - .05, .1, arm);
  for (const s of [-1, 1]) k.rod([0, HV.y - .75, .1], [s * .72, HV.y - .08, .1], .018, .018, { ...arm, n: 4 });
  for (const x of HV.xs) insulator(k, x, HV.y, .1); for (const x of LV.xs) insulator(k, x, LV.y, .1, '#cfcac0');
  if (box) { k.box(.42, .6, .24, 0, 1.75, .24, { c: box }).box(.36, .52, .012, 0, 1.75, .368, { c: box }).box(.46, .03, .3, 0, 2.07, .25, { c: '#777', t: 'steel' }).box(.13, .13, .01, .08, 1.86, .378, { front: 'danger' }); for (const x of [-.12, 0, .1]) k.rod([x, 2.05, .2], [x * .4, TELECOM - .5, .13], .014, .014, { c: DARK, n: 4 }); }
  for (let i = 0; i < coils; i++) { const y = TELECOM - .35 - i * .42, a = k.r() * .5 - .25; for (let j = 0; j < 2; j++) k.ring(.16 * (i % 2 ? -1 : 1) + a * .2, y + j * .04, .16 + j * .035, .19 + k.r() * .06, .016, { c: j ? '#1c1d1f' : '#303236', n: 10, m: 3, rx: a, ry: a * 2, rz: k.r() }); k.box(.24, .16, .1, (i % 2 ? .1 : -.1), y + .3, .16, { c: i % 2 ? '#d5d3cc' : '#2c2e31' }); }
  if (light) k.tube([[0, 6.3, .1], [0, 6.7, .7], [0, 6.85, 1.5]], .028, .022, { c: GREY, t: 'steel', n: 5 }).box(.24, .07, .6, 0, 6.86, 1.8, { c: '#8a9092', t: 'steel' });
  if (bills) k.box(.27, .75, .24, 0, 1.45, 0, { t: 'bills' });
}
function transformer(k) { // two-pole mounted, local x runs along the footpath
  for (const x of [-1.15, 1.15]) { k.box(.16, 7.6, .13, x, 3.8, 0, { t: 'rust', c: '#cfc6bc' }).box(.5, .5, .5, x, .2, 0, { t: 'concrete' }); }
  const steel = { t: 'rust', c: '#b4aaa0' };
  for (const z of [-.42, .42]) k.box(2.7, .12, .07, 0, 3.05, z, steel); for (const x of [-.7, 0, .7]) k.box(.08, .06, 1, x, 3.13, 0, steel);
  k.box(1.05, .95, .55, 0, 3.72, 0, { c: '#8c9595' }).box(1.16, .06, .66, 0, 4.22, 0, { c: '#788181' });
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) k.box(.022, .74, .17, -.44 + i * .11, 3.7, s * .36, { c: '#7f8888' });
  k.rod([-.42, 4.42, -.1], [.42, 4.42, -.1], .11, .11, { c: '#858e8e', n: 8, caps: true });
  for (const x of [-.32, 0, .32]) { k.rod([x, 4.24, .16], [x, 4.6, .2], .05, .025, { c: '#5a2f1e', n: 6 }); k.rod([x, 4.6, .2], [x * 2.6, 6.2, .02], .008, .008, { c: DARK, n: 3 }); }
  k.box(2.6, .09, .07, 0, 6.2, 0, steel).box(2.6, .09, .07, 0, 7.4, 0, steel); for (const x of [-.85, 0, .85]) { insulator(k, x, 7.44, 0); insulator(k, x, 6.24, 0); k.box(.07, .4, .07, x, 5.95, .05, { c: '#cfc9bd' }); }
  k.box(.7, 1, .32, -.35, 1.55, .1, { c: '#77827b' }).box(.64, .92, .012, -.35, 1.55, .268, { c: '#838e87' }).box(.26, .26, .012, -.35, 1.75, .28, { front: 'danger' });
  for (const x of [-.55, -.4, -.2]) k.rod([x, 2.05, .1], [x * .4, 3.3, .15], .022, .022, { c: DARK, n: 4 });
}
// Three-lamp signal head. Returns lamp centres; the lit discs are separate instances.
function signalHead(k, x, y, z) {
  k.box(.34, 1.02, .2, x, y, z, { c: '#232624' }).box(.5, 1.2, .02, x, y, z - .06, { c: '#17191a' });
  for (const i of [1, 0, -1]) { const g = new THREE.CylinderGeometry(.142, .152, .13, 9, 1, true, -Math.PI * .44, Math.PI * .88); k.uv(g, 0, g.attributes.uv.count, 'paint', .3, .3); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI); g.translate(x, y + i * .315, z + .163); k.push(g, '#1c1f1e'); }
  return [1, 0, -1].map(i => [x, y + i * .315, z + .116]);
}
function signalMast(k) {
  const post = { c: '#8b9294', t: 'steel', n: 8 };
  k.box(.5, .14, .5, 0, .05, 0, { t: 'concrete' }).rod([0, .1, 0], [0, 6.1, 0], .12, .085, { ...post, caps: true }).rod([0, .15, 0], [0, 1.6, 0], .127, .124, { t: 'stripes', n: 8 });
  k.tube([[0, 5.75, 0], [1.4, 6.05, 0], [6.6, 6.2, 0]], .075, .045, post).rod([0, 5.0, 0], [1.5, 6.02, 0], .03, .03, post);
  k.box(.55, 1.15, .4, -.02, 1.0, -.42, { c: '#9aa19b' }).box(.5, 1.05, .012, -.02, 1.0, -.63, { c: '#a9b0aa' });
  for (const x of [3.3, 6.3]) k.box(.05, .4, .05, x, 5.98, .0, { c: '#444' });
  return [...signalHead(k, 3.3, 5.45, .05), ...signalHead(k, 6.3, 5.5, .05), ...signalHead(k, .02, 3.1, .2)];
}
function signalPost(k) { k.rod([0, 0, 0], [0, 3.5, 0], .06, .055, { t: 'stripes', n: 8, caps: true }).box(.34, .1, .34, 0, .04, 0, { t: 'concrete' }); return signalHead(k, 0, 2.95, .12); }
function directionSign(k, region) {
  const post = { c: '#9aa0a1', t: 'steel', n: 8 };
  k.box(.5, .12, .5, 0, .05, 0, { t: 'concrete' }).rod([0, .1, 0], [0, 6.1, 0], .1, .08, { ...post, caps: true });
  for (const y of [4.75, 5.75]) k.rod([0, y, 0], [2.55, y, 0], .04, .035, post);
  k.box(2.5, 1.43, .04, 1.5, 5.25, .07, { c: '#8f9596', t: 'steel', front: region }); for (const x of [.6, 1.5, 2.4]) k.box(.04, 1.35, .03, x, 5.25, .035, { c: '#7a8081', t: 'steel' });
}
const roundSign = (k, region) => { k.rod([0, 0, 0], [0, 2.75, 0], .032, .032, { c: '#a4a9aa', t: 'steel', n: 6 }).plate(0, 2.45, .05, .3, region); if (region === 'noparking') k.box(.5, .2, .015, 0, 2.02, .045, { c: '#e9e6da' }); };
function busShelter(k, ads) {
  const pipe = { c: '#9aa1a3', t: 'steel', n: 6 };
  for (const x of [-2.4, -.8, .8, 2.4]) k.rod([x, 0, -.55], [x, 2.6, -.55], .045, .045, pipe); for (const x of [-2.4, 2.4]) k.rod([x, 0, .4], [x, 2.75, .4], .04, .04, pipe);
  for (const x of [-2.4, -.8, .8, 2.4]) k.rod([x, 2.55, -.6], [x, 2.86, .8], .03, .03, pipe);
  k.box(5.3, .035, 1.65, 0, 2.74, .05, { t: 'sheet', c: '#c4d0d8', rx: -.215 }).box(5.3, .42, .05, 0, 2.98, .86, { c: '#2a5d97', front: 'busstop', back: 'busstop' });
  k.box(1.5, 1.35, .05, -1.6, 1.4, -.55, { c: '#c9ccc9', front: ads[0] }).box(1.5, 1.35, .05, 1.6, 1.4, -.55, { c: '#c9ccc9', front: ads[1] }).box(1.5, 1.35, .03, 0, 1.4, -.57, { c: '#b9c2c4', t: 'sheet' });
  for (let i = 0; i < 3; i++) k.box(4.2, .035, .09, 0, .48, -.36 + i * .12, { c: '#b7bcbd', t: 'steel' }); for (const x of [-1.8, 0, 1.8]) k.box(.05, .46, .3, x, .23, -.25, { c: '#7c8283', t: 'steel' });
}
function barricade(k) {
  const y = { c: '#dcae22' }; for (const x of [-.75, .75]) { k.rod([x, .1, 0], [x, 1.15, 0], .024, .024, { ...y, n: 5 }).rod([x, .1, -.3], [x, .1, .3], .02, .02, { ...y, n: 5 }); for (const z of [-.27, .27]) k.rod([x - .02, .06, z], [x + .02, .06, z], .055, .055, { c: DARK, n: 7, caps: true }); }
  for (const h of [.25, 1.13]) k.rod([-.75, h, 0], [.75, h, 0], .022, .022, { ...y, n: 5 }); for (const x of [-.45, -.15, .15, .45]) k.rod([x, .25, 0], [x, .55, 0], .012, .012, { ...y, n: 4 });
  k.box(1.44, .5, .02, 0, .84, 0, { c: '#e6e2d6', front: 'police', back: 'police' });
}
const bollard = k => k.rod([0, 0, 0], [0, .85, 0], .075, .075, { t: 'stripes', n: 8, caps: true }).ball(0, .85, 0, .075, '#d9ab22', .5);
const wheel = (k, x, y, z, r) => { k.ring(x, y, z, r, .022, { n: 14, m: 4, c: '#1d1c1b' }).rod([x, y, z - .05], [x, y, z + .05], .035, .035, { c: '#666', n: 6, caps: true }); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; k.rod([x - Math.cos(a) * r, y - Math.sin(a) * r, z], [x + Math.cos(a) * r, y + Math.sin(a) * r, z], .006, .006, { c: '#8a8d8e', n: 3 }); } };
function cartBase(k, paint) {
  k.box(2, .06, 1.05, 0, .82, 0, { t: 'wood' }).box(2, .16, .05, 0, .9, .52, { c: paint }).box(2, .16, .05, 0, .9, -.52, { c: paint }).box(.05, .16, 1.05, 1, .9, 0, { c: paint }).box(.05, .16, 1.05, -1, .9, 0, { c: paint });
  for (const x of [-.65, .65]) { for (const z of [-.46, .46]) { wheel(k, x, .33, z, .31); k.box(.05, .5, .05, x, .57, z * .9, { t: 'wood', c: '#c9bfae' }); } k.rod([x, .33, -.46], [x, .33, .46], .018, .018, { c: '#555', n: 5 }); }
}
function umbrella(k, x, z, c1, c2, r = 1.25) {
  k.rod([x, .85, z], [x, 2.5, z], .02, .02, { c: '#b9bcbb', n: 5 }); const n = 10, y0 = 2.2, y1 = 2.66;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, g = new THREE.BufferGeometry(), P = (ang, rad, y) => [x + Math.cos(ang) * rad, y, z + Math.sin(ang) * rad];
    g.setAttribute('position', new THREE.Float32BufferAttribute([...P(a, r, y0), ...P(0, 0, y1), ...P(b, r, y0), ...P(a, r, y0), ...P(b, r, y0), ...P(b, r * .99, y0 - .13), ...P(a, r, y0), ...P(b, r * .99, y0 - .13), ...P(a, r * .99, y0 - .13)], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, .5, 1, 1, 0, 0, .2, 1, .2, 1, 0, 0, .2, 1, 0, 0, 0], 2)); g.computeVertexNormals(); k.uv(g, 0, 9, 'cloth', .8, 1.2); k.push(g, i % 2 ? c1 : c2); }
}
function fruitCart(k, seed) {
  cartBase(k, seed % 2 ? '#3f7fae' : '#4b8a55'); const heaps = [['#d9762a', .062], ['#b9282a', .055], ['#8aa83a', .06], ['#e0b32c', .06]];
  heaps.forEach(([c, r], h) => { const cx = -.72 + h * .48; for (let layer = 0; layer < 3; layer++) { const n = 3 - layer; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) k.ball(cx + (i - (n - 1) / 2) * r * 2.05, .93 + layer * r * 1.5, (j - (n - 1) / 2) * r * 2.3 + (h % 2 ? .12 : -.08), r, c); } });
  k.box(.34, .2, .3, .8, 1.02, -.3, { c: '#c8c9c4', t: 'steel' }); umbrella(k, 0, -.3, seed % 2 ? '#2f62a8' : '#c23a32', '#e6dfcc');
}
function coconutCart(k) {
  cartBase(k, '#c28a2e'); for (let i = 0; i < 34; i++) { const L = i < 18 ? 0 : i < 29 ? 1 : 2, n = [18, 11, 5][L], j = i - [0, 18, 29][L], row = Math.floor(j / 6); k.ball(-.75 + (j % 6) * .28 + L * .1, .97 + L * .17, -.28 + row * .26 + L * .08, .125, ['#5f8a35', '#7a9a3f', '#4f7a30'][i % 3], 1.15); void n; }
  k.box(1.3, .37, .02, 0, .62, .56, { front: 'coconut', back: 'coconut' }); umbrella(k, .3, -.3, '#3d7d46', '#d9b33a');
}
function teaCart(k) {
  const post = { c: '#a9adad', t: 'steel', n: 5 }; k.box(1.9, .95, .85, 0, .72, 0, { c: '#4f86a0', t: 'sheet' }).box(2, .04, .98, 0, 1.22, 0, { c: '#c9ccca', t: 'steel' });
  for (const x of [-.7, .7]) for (const z of [-.44, .44]) wheel(k, x, .2, z, .19);
  for (const x of [-.93, .93]) for (const z of [-.42, .42]) k.rod([x, 1.2, z], [x, 2.3, z], .018, .018, post);
  k.box(2.35, .03, 1.5, 0, 2.36, .1, { t: 'sheet', c: '#c7c2b8', rx: .09 }).box(1.9, .42, .02, 0, 2.08, .52, { front: 'tea', back: 'tea' });
  k.rod([-.55, 1.24, 0], [-.55, 1.56, 0], .15, .15, { c: '#c9c9c4', t: 'steel', n: 9, caps: true }).ball(-.55, 1.57, 0, .14, '#b9b9b3', .4).rod([-.05, 1.24, .1], [-.05, 1.42, .1], .11, .13, { c: '#a7a8a4', t: 'steel', n: 9, caps: true });
  for (let i = 0; i < 4; i++) k.rod([.28 + i * .15, 1.24, -.22], [.28 + i * .15, 1.46, -.22], .055, .055, { c: ['#b98b4e', '#d9c08c', '#8b4b2a', '#cfa65a'][i], n: 7, caps: true }).rod([.28 + i * .15, 1.46, -.22], [.28 + i * .15, 1.5, -.22], .057, .057, { c: '#b32a24', n: 7, caps: true });
  for (let i = 0; i < 6; i++) k.rod([.25 + (i % 3) * .1, 1.24, .15 + (i > 2 ? .1 : 0)], [.25 + (i % 3) * .1, 1.32, .15 + (i > 2 ? .1 : 0)], .028, .034, { c: '#dfe3df', n: 6 });
  for (const x of [-1.35, 1.4]) { k.box(.32, .04, .32, x, .44, .5, { c: x < 0 ? '#b5322a' : '#2f5f9c' }); for (const a of [-.13, .13]) for (const b of [-.13, .13]) k.box(.03, .44, .03, x + a, .22, .5 + b, { c: x < 0 ? '#9c2a24' : '#28528a' }); }
}
function bins(k) {
  for (const [x, c] of [[-.33, '#2f7a3c'], [.33, '#2a5a9c']]) { k.rod([x, .16, 0], [x, .86, 0], .2, .25, { c, n: 10, caps: true }).rod([x, .85, 0], [x, .9, 0], .265, .265, { c, n: 10, caps: true }).ball(x, .92, 0, .2, '#3a3a38', .3).box(.2, .2, .01, x, .56, .238, { c: '#dcd9cd' }); }
  for (const x of [-.68, 0, .68]) k.rod([x, 0, 0], [x, 1, 0], .02, .02, { c: '#777d7e', t: 'steel', n: 5 }); k.rod([-.68, 1, 0], [.68, 1, 0], .02, .02, { c: '#777d7e', t: 'steel', n: 5 });
}
function rubbish(k) { for (let i = 0; i < 5; i++) k.ball((k.r() - .5) * 1.1, .14 + k.r() * .1, (k.r() - .5) * .5, .2 + k.r() * .1, ['#1f2022', '#26282b', '#b9b6aa', '#2e4a7a', '#1f2022'][i], .75, 1); k.box(.42, .28, .34, .5, .14, .2, { c: '#a57f55', ry: .5 }); }
function pot(k, v) {
  const R = .17 + k.r() * .06, H = .3 + k.r() * .1, c = ['#a9512f', '#b5613c', '#8f4327', '#c9c3b4'][v % 4]; k.rod([0, 0, 0], [0, H, 0], R * .68, R, { c, t: 'concrete', n: 10 }).rod([0, H - .05, 0], [0, H, 0], R * 1.12, R * 1.12, { c, t: 'concrete', n: 10 }).rod([0, H - .05, 0], [0, H - .03, 0], R, R, { c: '#3b2a1e', t: 'concrete', n: 10, caps: true });
  k.plant(0, H - .04, 0, .5 + k.r() * .35, 16, v % 3 ? ['#3f6b2c', '#55823a', '#2f5626', '#6b8f42'] : ['#6e2f3a', '#8a3d3a', '#476b2f', '#54762f']); if (v % 2) for (let i = 0; i < 6; i++) k.ball((k.r() - .5) * .4, H + .25 + k.r() * .22, (k.r() - .5) * .4, .035, v % 4 === 1 ? '#c22f4a' : '#e3b52f');
}
function standingAd(k, front, back) { k.box(.62, 1.5, .1, 0, .98, 0, { c: '#1d1f20', front, back }); for (const s of [-1, 1]) k.box(.05, 1.66, .13, s * .33, .9, 0, { c: '#1b1c1d' }).box(.09, .05, .5, s * .27, .03, 0, { c: '#2a2c2d' }); k.box(.7, .06, .13, 0, 1.75, 0, { c: '#1b1c1d' }).box(.7, .05, .13, 0, .21, 0, { c: '#1b1c1d' }); }
const reflector = k => k.box(.03, .16, .03, 0, .08, 0, { c: '#4a4a48' }).box(.1, .1, .018, 0, .18, 0, { c: '#c4551f', rz: Math.PI / 4 });
// Hoarding on a braced steel frame, front +z.
function hoarding(k, w, h, clear, region) {
  const top = clear + h, legs = Math.round(w / 2.4), st = { t: 'rust', c: '#b7aea6' };
  k.box(w, h, .06, 0, clear + h / 2, 0, { c: '#8f8f88', t: 'sheet', front: region }); for (const s of [-1, 1]) { k.box(.07, h + .1, .12, s * w / 2, clear + h / 2, 0, { c: '#4c5052' }).box(w + .1, .07, .12, 0, clear + h / 2 + s * h / 2, 0, { c: '#4c5052' }); }
  for (let i = 0; i <= legs; i++) { const x = -w / 2 + .15 + i * (w - .3) / legs; k.box(.1, top, .1, x, top / 2, -.12, st).rod([x, top * .82, -.15], [x, .05, -1.5], .035, .035, { ...st, n: 4 }).rod([x, top * .45, -.15], [x, top * .38, -.98], .025, .025, { ...st, n: 4 }).box(.34, .25, .34, x, .05, -.12, { t: 'concrete' });
    if (i < legs) { const x1 = x + (w - .3) / legs; k.rod([x, .4, -.14], [x1, clear, -.14], .022, .022, { ...st, n: 4 }).rod([x1, .4, -.14], [x, clear, -.14], .022, .022, { ...st, n: 4 }); } }
  for (const f of [.02, .35, .68, 1]) k.box(w, .06, .06, 0, clear + h * f, -.1, st);
  for (let i = 0; i < legs; i++) { const x = -w / 2 + (i + .5) * w / legs; k.rod([x, top, 0], [x, top + .28, .75], .018, .018, { c: '#777', n: 4 }).box(.26, .1, .16, x, top + .28, .82, { c: '#4a4d4e' }); }
}

// ---------------------------------------------------------------- layout
// Hoardings in open frontage: s, side, |u| of the centre, size, clearance, advert, turn towards oncoming drivers (radians).
export const HOARDINGS = [
  { s: 366, side: 1, u: 11.4, w: 9, h: 4.5, clear: 2.6, ad: 'monsoon', turn: .16 },
  { s: 1599, side: 1, u: 11.9, w: 9, h: 4.5, clear: 2.4, ad: 'rice', turn: .24 },
  { s: 1140, side: 1, u: 11.9, w: 8, h: 4, clear: 2.4, ad: 'furniture', turn: .28 },
  { s: 1168, side: -1, u: 11.9, w: 8, h: 4, clear: 3, ad: 'cement', turn: .25 },
  { s: 1400, side: -1, u: 12.6, w: 10, h: 5, clear: 2.6, ad: 'resort', turn: .25 },
];
// Old trees that stand on the footpath line (fixed positions in trees.mjs). Furniture keeps clear, because trees give way to colliders.
const OLD_TREES = { '-1': [656, 716, 762, 914, 1258, 1297, 1309, 1422, 1537, 1640], 1: [111, 117, 122.5, 411, 456, 724, 865, 1136, 1370, 1508, 1606] };
const SHELTERS = [{ s: 372, side: -1 }, { s: 1020, side: 1 }, { s: 1452, side: -1 }];
const CARTS = [{ s: 118, side: -1, kind: 'coconut' }, { s: 214, side: 1, kind: 'fruit' }, { s: 398, side: 1, kind: 'tea' }, { s: 716, side: -1, kind: 'fruit' }, { s: 1056, side: 1, kind: 'fruit' }, { s: 1084, side: -1, kind: 'tea' }, { s: 1312, side: 1, kind: 'coconut' }, { s: 1432, side: -1, kind: 'tea' }, { s: 1640, side: -1, kind: 'fruit' }];

export async function build(ctx) {
  const { regions, material } = await createAtlas(), { spine } = ctx, r = rng(4021), stock = new Map(), Y = { path: .16, median: .22, ground: .1 };
  // Prefabs are modelled once and stamped in world space.
  const prefab = (name, make) => { if (!stock.has(name)) { const k = new Kit(regions, stock.size + 11), extra = make(k); stock.set(name, { geometry: k.done(), extra }); } return stock.get(name); };
  // rot 0 puts local +z north and local +x west.
  const matrix = (s, u, y, rot) => { const f = spine.frame(s); return new THREE.Matrix4().makeRotationY(f.yaw + rot).setPosition(f.x + f.nx * u, y, f.z + f.nz * u); };
  const stamp = (item, s, u, y, rot = 0, opt) => { const m = matrix(s, u, y, rot); ctx.add(item.geometry.clone().applyMatrix4(m), material, s, opt); return m; };
  const solid = (s, u, radius) => { const p = spine.at(s, u); ctx.colliders.push({ x: p.x, z: p.z, r: radius }); };
  const faceRoad = side => side * Math.PI / 2, faceTraffic = side => side < 0 ? Math.PI : 0; // traffic nearest that side
  // Side-road mouths flare out over the footpath line, so ask the road module what is underfoot. Without it, isOpen alone decides.
  let surfaceAt = null; try { ({ surfaceAt } = await import('./road.mjs')); } catch { /* road module missing */ }
  const onRoad = (s, u) => { if (!surfaceAt) return false; const p = spine.at(s, u); return surfaceAt(ctx, p.x, p.z) === 'road'; };
  const paved = (side, s, half) => [-half, 0, half].every(d => !onRoad(s + d, side * 8.95) && !onRoad(s + d, side * 9.7));
  // Footpath space already taken, so poles, carts and shelters never overlap.
  const taken = { '-1': [], 1: [] }; for (const side of [-1, 1]) for (const s of OLD_TREES[side]) taken[side].push({ s, half: 1.1 });
  const free = (side, s, half) => !ctx.isOpen(s, side, half + .8) && taken[side].every(t => Math.abs(t.s - s) > t.half + half) && paved(side, s, half), claim = (side, s, half) => { taken[side].push({ s, half }); };
  const findFree = (side, s, half, reach = 9) => { for (let d = 0; d <= reach; d += .75) for (const k of [1, -1]) if (free(side, s + d * k, half)) return s + d * k; return null; };

  // Traffic signals
  const lampGeometry = new THREE.CircleGeometry(.125, 14), lampMaterial = new THREE.MeshBasicMaterial({ name: 'signal lamps' }), systems = [];
  for (const signal of SIGNALS) {
    const lamps = [], place = (item, s, u, rot, cross) => { const m = stamp(item, s, u, Y.path, rot); item.extra.forEach((p, i) => lamps.push({ m: m.clone().multiply(new THREE.Matrix4().makeTranslation(...p)), slot: i % 3, cross })); solid(s, u, .2); if (Math.abs(u) > 1) claim(Math.sign(u), s, 1); };
    const mast = prefab('mast', signalMast), post = prefab('post', signalPost), d = signal.stop + 1.5;
    place(mast, signal.s + d, -9.25, Math.PI); place(post, signal.s + d, 8.95, 0);
    if (signal.s > 0) { place(mast, signal.s - d, 9.25, 0); place(post, signal.s - d, -8.95, Math.PI); }
    else place(mast, 10.6, 9.7, 0); // south of here is the open carriageway of the circle, so southbound's mast stands on the near corner
    for (const j of ctx.junctions) if (Math.abs(j.s - signal.s) < 4) { // for the side road, on its driver's left corner
      let s = j.s + (j.width / 2 + 2) * j.side; for (let i = 0; i < 16 && (onRoad(s, j.side * 9.7) || !taken[j.side].every(t => Math.abs(t.s - s) > t.half + .3)); i++) s += .5 * j.side;
      place(post, s, j.side * 9.7, -faceRoad(j.side), true);
    }
    const mesh = new THREE.InstancedMesh(lampGeometry, lampMaterial, lamps.length); lamps.forEach((l, i) => { mesh.setMatrixAt(i, l.m); mesh.setColorAt(i, new THREE.Color('#111')); }); mesh.computeBoundingSphere(); ctx.chunkGroup(signal.s).add(mesh);
    systems.push({ signal, lamps, mesh, shown: '' });
  }
  const LIT = [new THREE.Color(3.4, .12, .07), new THREE.Color(3.2, 1.2, .05), new THREE.Color(.06, 2.2, .7)], UNLIT = ['#2b0c0a', '#2c1d08', '#08241a'].map(c => new THREE.Color(c)), SLOT = { red: 0, amber: 1, green: 2 };
  // By day the lamps stay below the level that makes the picture glow.
  ctx.updaters.push(() => { lampMaterial.color.setScalar(.4 + .6 * FX.uNight.value); for (const y of systems) { const main = phase(y.signal), side = main === 'red' ? 'green' : 'red', key = main; if (key === y.shown) continue; y.shown = key; y.lamps.forEach((l, i) => y.mesh.setColorAt(i, (l.slot === SLOT[l.cross ? side : main] ? LIT : UNLIT)[l.slot])); y.mesh.instanceColor.needsUpdate = true; } });

  // Bus shelters, hoardings, direction signs
  for (const [i, b] of SHELTERS.entries()) { const s = findFree(b.side, b.s, 3.2); if (s === null) continue; const ads = [['resort', 'rice'], ['furniture', 'monsoon'], ['cement', 'resort']][i]; stamp(prefab('shelter' + i, k => busShelter(k, ads)), s, b.side * 9.55, Y.path, faceRoad(b.side)); claim(b.side, s, 3.2); ctx.colliders.push({ pts: [[-2.5, 9.95], [2.5, 9.95], [2.5, 10.3], [-2.5, 10.3]].map(([ds, u]) => { const p = spine.at(s + ds, u * b.side); return [p.x, p.z]; }) }); for (const e of [-2.4, 2.4]) solid(s + e, b.side * 9.15, .1); }
  for (const h of HOARDINGS) { stamp(prefab(`hoarding${h.ad}${h.w}`, k => hoarding(k, h.w, h.h, h.clear, h.ad)), h.s, h.side * h.u, Y.ground, faceRoad(h.side) - h.turn); for (let x = -h.w / 2; x <= h.w / 2; x += h.w / 4) solid(h.s + x * Math.cos(h.turn), h.side * (h.u + Math.sin(h.turn) * x * h.side * (h.side > 0 ? 1 : -1)), .2); }
  DIRECTIONS.forEach((d, i) => { const s = findFree(d.side, d.s, .8); if (s === null) return; stamp(prefab('dir' + i, k => directionSign(k, 'dir' + i)), s, d.side * 9.2, Y.path, faceTraffic(d.side)); claim(d.side, s, .8); solid(s, d.side * 9.2, .16); });
  for (const [i, c] of CARTS.entries()) { const s = findFree(c.side, c.s, 1.7); if (s === null) continue; const make = { fruit: k => fruitCart(k, i), coconut: coconutCart, tea: teaCart }[c.kind]; stamp(prefab(c.kind + (c.kind === 'fruit' ? i % 2 : ''), make), s, c.side * 9.35, Y.path, faceRoad(c.side) + (r() - .5) * .16); claim(c.side, s, 1.7); solid(s - .5, c.side * 9.35, .55); solid(s + .5, c.side * 9.35, .55); }

  // Median lamps with advertising boards, standing boards and reflectors
  const boards = ['damro0', 'damro1', 'damro2', ...Object.keys(POLE_ADS)].filter(n => regions[n]), standing = Object.keys(STANDING_ADS), lampAt = [];
  let order = 0;
  for (let s = 19; s < spine.length - 15; s += 28 + r() * 4) {
    let at = s; for (let d = 0; ctx.medianOpen(at, 1.2) && d < 6; d += 1) at = s + d; if (ctx.medianOpen(at, 1.2)) continue;
    const n = order++, x = r(), mode = x < .1 ? 'none' : x < .17 ? 'frame' : x < .27 ? 'double' : 'board', rusty = r() < .3, bills = r() < .42 ? .5 + r() * .5 : 0, a = boards[(n * 5) % boards.length], b = r() < .7 ? a : boards[(n * 7 + 3) % boards.length];
    stamp(prefab('lamp' + n, k => lamp(k, { ads: [a, b], rusty, bills, mode })), at, 0, Y.median - .02, (r() - .5) * .05); lampAt.push(at); solid(at, 0, .2); { const p = u => spine.at(at, u), [a, b, c] = [p(-2.4), p(2.4), p(0)]; (ctx.lamps ||= []).push({ x: c.x, z: c.z, y: 0, heads: [[a.x, 9.2, a.z], [b.x, 9.2, b.z]] }); }
  }
  for (let i = 1; i < lampAt.length; i++) { const gap = lampAt[i] - lampAt[i - 1], s = lampAt[i - 1] + gap * (.4 + r() * .2); if (i % 3 !== 1 || gap > 40 || ctx.medianOpen(s, 2)) continue; const n = (i / 3 | 0) % standing.length; stamp(prefab('stand' + n, k => standingAd(k, standing[n], standing[(n + 1) % standing.length])), s, 0, Y.median, (r() - .5) * .12); solid(s, 0, .3); }
  for (let s = 16; s < spine.length - 15; s += 4.5) { if (ctx.medianOpen(s, .6) || r() < .22) continue; for (const e of [1, -1]) if ((e > 0) === (Math.floor(s / 4.5) % 2 > 0)) stamp(prefab('reflector', reflector), s + r(), e * .24, Y.median, (r() - .5) * .3); }
  for (let s = 14; s < spine.length - 14; s += .5) for (const e of [1, -1]) if (!ctx.medianOpen(s) && ctx.medianOpen(s - e * .5)) { stamp(prefab('bollard', bollard), s + e * .5, 0, Y.median); solid(s + e * .5, 0, .12); }

  // Electricity poles and transformers on both sides
  const poles = { '-1': [], 1: [] }, boxes = ['#8b9490', '#7f8f9c', '#a7a08c', 0, 0];
  for (const side of [-1, 1]) for (let s = side < 0 ? 23 : 36, n = 0; s < spine.length - 14; s += 30 + r() * 7, n++) {
    const at = findFree(side, s, .5); if (at === null) continue;
    const v = Math.floor(r() * 9), kinds = ['concrete', 'rail', 'tube'];
    stamp(prefab('pole' + v, k => electricPole(k, { kind: kinds[v % 3], box: boxes[v % 5], coils: [2, 0, 3, 1, 2, 0, 1, 3, 2][v], light: v === 4 || v === 7, bills: v % 3 === 0 })), at, side * 9.3, Y.path - .04, side < 0 ? Math.PI : 0, {});
    claim(side, at, .5); poles[side].push(at); solid(at, side * 9.3, .18);
  }
  for (const [side, target] of [[-1, 146], [1, 420], [1, 760], [-1, 905], [1, 1268], [-1, 1500]]) { const s = findFree(side, target, 1.6); if (s === null) continue; stamp(prefab('transformer', transformer), s, side * 9.6, Y.path, faceRoad(side)); claim(side, s, 1.6); solid(s - 1.15, side * 9.6, .22); solid(s + 1.15, side * 9.6, .22); solid(s - .35, side * 9.5, .35); }

  // Wires. Power lines are one-pixel lines so they stay visible far away; phone cable bundles are thin tubes.
  const strands = new Map();
  const wire = (a, b, sag, color = '#25282b', thick = 0) => { // a, b: [s, u, y]
    const A = spine.at(...a), B = spine.at(...b), pts = []; sag = Math.max(0, Math.min(sag, Math.min(a[2], b[2]) - 4.5)); // never hangs low over people or cars
    for (let i = 0; i <= 8; i++) { const t = i / 8, p = A.clone().lerp(B, t); p.y -= sag * 4 * t * (1 - t); pts.push(p); }
    if (thick) { const k = new Kit(regions, 5); k.tube(pts.map(p => p.toArray()), thick, thick, { c: color, n: 3 }); ctx.add(mergeGeometries(k.parts), material, (a[0] + b[0]) / 2); return; }
    const key = Math.floor((a[0] + b[0]) / 2 / CHUNK); if (!strands.has(key)) strands.set(key, { s: (a[0] + b[0]) / 2, list: [] }); const { list } = strands.get(key); for (let i = 0; i < 8; i++) list.push(...pts[i].toArray(), ...pts[i + 1].toArray());
  };
  const facade = (s, side) => { const b = ctx.buildings.find(x => x.side === side && s > x.s0 && s < x.s1 && x.uMin < 40); return b ? (b.uMin < 17 ? b.uMin + .2 : null) : side < 0 && s > 1285 && s < 1585 ? null : 12.6; };
  for (const side of [-1, 1]) for (let i = 0; i < poles[side].length; i++) {
    const s = poles[side][i], next = poles[side][i + 1], y = Y.path - .04, u = x => side * 9.3 + x; // both ends use the same arm
    if (next && next - s < 75) {
      const sag = (next - s) ** 2 * .0006;
      for (const x of HV.xs) wire([s, u(x), y + HV.y + .22], [next, u(x), y + HV.y + .22], sag + r() * .08); for (const x of LV.xs) wire([s, u(x), y + LV.y + .22], [next, u(x), y + LV.y + .22], sag * 1.2 + r() * .15);
      wire([s, u(-side * .13), TELECOM], [next, u(-side * .13), TELECOM], sag * 1.6 + r() * .3, '#1d1e20', .021); wire([s, u(-side * .1), TELECOM - .3], [next, u(-side * .13), TELECOM - .2], sag * 2 + r() * .5, '#26282c', .012); if (r() < .6) wire([s, u(0), TELECOM + .5], [next, u(0), TELECOM + .3], sag * 1.4 + r() * .5);
    }
    const drops = 1 + Math.floor(r() * 3); for (let d = 0; d < drops; d++) { const to = s + (r() - .5) * 22, wall = facade(to, side); if (wall !== null && !ctx.isOpen(to, side, 2)) wire([s, u(side * .1), TELECOM + r() * 1.6], [to, side * wall, 4.2 + r() * 3], .15 + r() * .35); }
    if (i % 3 === 1) { const other = poles[-side].reduce((b, p) => Math.abs(p - s) < Math.abs(b - s) ? p : b, 1e9); if (Math.abs(other - s) < 26) { for (let c = 0, n = 1 + Math.floor(r() * 2); c < n; c++) wire([s, u(0), 7.1 + c * .35], [other, -side * 9.3, 7 + c * .3], .35 + r() * .35); } }
    if (i % 5 === 2 && next) { const to = s + 6 + r() * 6, wall = facade(to, -side); if (wall !== null && !ctx.isOpen(to, -side, 2)) wire([s, u(0), 7.6], [to, -side * wall, 7.4 + r()], .55); }
  }
  const lineMaterial = new THREE.LineBasicMaterial({ name: 'wires', color: '#2a2d31', transparent: true, opacity: .8 });
  for (const { s, list } of strands.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3)); g.computeBoundingSphere(); ctx.chunkGroup(s).add(new THREE.LineSegments(g, lineMaterial)); }

  // Small signs, bins, barricades, bollards, pots
  const small = (side, target, half, item, u, y, rot, radius) => { const s = findFree(side, target, half, 6); if (s === null) return; stamp(item, s, side * u, y, rot); claim(side, s, half); if (radius) solid(s, side * u, radius); };
  for (const side of [-1, 1]) for (let s = 50 + r() * 30, n = 0; s < spine.length - 30; s += 75 + r() * 45, n++) { const kind = ['noparking', 'speed', 'noparking', 'nostopping'][(n + (side > 0 ? 1 : 0)) % 4]; small(side, s, .4, prefab(kind, k => roundSign(k, kind)), 9, Y.path, faceTraffic(side) + (r() - .5) * .25, .08); }
  for (const side of [-1, 1]) for (let s = 90 + r() * 60, n = 0; s < spine.length - 40; s += 120 + r() * 70, n++) small(side, s, .9, n % 3 === 2 ? prefab('rubbish', rubbish) : prefab('bins', bins), 9.75, Y.path, faceRoad(side), .4);
  for (const { s: at } of SIGNALS) for (const [ds, side] of [[-24, -1], [-26.2, -1], [24, 1], [26.1, 1]]) { const s = at + ds; if (s < 16 || ctx.isOpen(s, side, 1)) continue; stamp(prefab('barricade', barricade), s, side * (7.95 + r() * .15), 0, (side < 0 ? Math.PI : 0) + Math.PI / 2 + (r() - .5) * .5); solid(s - .4, side * 8, .25); solid(s + .4, side * 8, .25); }
  for (const j of ctx.junctions) if (j.width >= 10) for (const e of [-1, 1]) { let edge = j.width / 2 + 1.6; while (edge < 16 && onRoad(j.s + e * edge, j.side * 8.98)) edge += .4; for (let i = 0; i < 3; i++) { const s = j.s + e * (edge + .3 + i * 1.35); if (!taken[j.side].every(t => Math.abs(t.s - s) > .45)) continue; stamp(prefab('bollard', bollard), s, j.side * 8.98, Y.path, 0); solid(s, j.side * 8.98, .11); } }
  for (const [side, start, count] of [[-1, 98, 6], [1, 176, 7], [-1, 428, 6], [1, 838, 6], [-1, 1206, 8], [-1, 1356, 7], [1, 1500, 5], [1, 1602, 5]]) for (let i = 0; i < count; i++) { const v = Math.floor(r() * 7), s = start + i * (.8 + r() * .5); if (free(side, s, .25)) stamp(prefab('pot' + v, k => pot(k, v)), s, side * (9.72 + r() * .14), Y.path, r() * 6); }
}
