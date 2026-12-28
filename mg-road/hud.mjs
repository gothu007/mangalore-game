// HUD for the MG Road level: place, minimap, speed, hints, start and pause panels, touch buttons.
import { createTravel } from './travel.mjs';

const PLACES = [
  // [ends at s, English, Kannada], read off the mapped landmarks along the road.
  [-470, 'Bunts Hostel', 'ಬಂಟ್ಸ್ ಹಾಸ್ಟೆಲ್'],
  [-80, 'KRR Road', 'ಕೆ.ಆರ್.ಆರ್. ರಸ್ತೆ'],
  [130, 'PVS Circle', 'ಪಿ.ವಿ.ಎಸ್. ವೃತ್ತ'],
  [400, 'Kodialbail', 'ಕೊಡಿಯಾಲ್‌ಬೈಲ್'],
  [490, 'Empire Mall', 'ಎಂಪೈರ್ ಮಾಲ್'],
  [930, 'Ballalbagh', 'ಬಲ್ಲಾಳ್‌ಬಾಗ್'],
  [1190, 'Lalbagh', 'ಲಾಲ್‌ಬಾಗ್'],
  [1580, 'Mannagudda', 'ಮಣ್ಣಗುಡ್ಡ'],
  [Infinity, 'Ladyhill', 'ಲೇಡಿಹಿಲ್'],
];
export const placeAt = s => PLACES.find(p => s < p[0])[1];

const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONS = {
  soundOff: icon('<path d="M11 5 6 9H3v6h3l5 4zM16 9l5 6M21 9l-5 6"/>'),
  soundOn: icon('<path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>'),
  pause: icon('<path d="M8 5v14M16 5v14"/>'),
  left: icon('<path d="m15 5-7 7 7 7"/>'), right: icon('<path d="m9 5 7 7-7 7"/>'),
  up: icon('<path d="m5 15 7-7 7 7"/>'), down: icon('<path d="m5 9 7 7 7-7"/>'),
  lights: icon('<path d="M2 5c5 6 15 6 20 0"/><circle cx="6" cy="12.5" r="2.2"/><circle cx="12" cy="14.5" r="2.2"/><circle cx="18" cy="12.5" r="2.2"/><path d="M6 8.2v2.1M12 9.5v2.8M18 8.2v2.1"/>'),
  door: icon('<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M4 21h16M14 12v1"/>'),
  brake: icon('<circle cx="12" cy="12" r="6"/><path d="M12 9v4M12 15.5v.01M4 6a10 10 0 0 0 0 12M20 6a10 10 0 0 1 0 12"/>'),
};
// Time of day and weather, the same group of choices in both panels.
const MARKS = { 'Canara High School Urwa': 'Canara School', 'The Ocean Pearl': 'Ocean Pearl', 'T V Raman Pai Convention Center': 'T V Raman Pai Hall', 'B.E.M School': 'B.E.M School' };
const choices = id => `<fieldset class="mg-choice"><legend>Time of day</legend>${[['day', 'Day'], ['evening', 'Evening'], ['night', 'Night']].map(([v, l]) => `<label><input type="radio" name="time-${id}" value="${v}"><span>${l}</span></label>`).join('')}</fieldset><fieldset class="mg-choice"><legend>Weather</legend>${[['dry', 'Dry'], ['rain', 'Rain']].map(([v, l]) => `<label><input type="radio" name="rain-${id}" value="${v}"><span>${l}</span></label>`).join('')}</fieldset><fieldset class="mg-choice"><legend>Navaratri</legend>${[['on', 'On'], ['off', 'Off']].map(([v, l]) => `<label><input type="radio" name="lights-${id}" value="${v}"><span>${l}</span></label>`).join('')}</fieldset>`;
// Where each road leads, one short sentence for each turning.
const ways = ctx => [
  `Go straight on for Ladyhill${ctx.more.some(r => r.name === 'north') ? ' and Kottara' : ''}.`,
  ctx.branch && 'Turn left at Ballalbagh for Hotel Janatha Deluxe.',
  ctx.bejai && `Turn right at Lalbagh for the KSRTC bus stand and Bharath Mall${ctx.yey ? ', then KPT and Yeyyadi' : ''}.`,
  ctx.town.length && 'At Ladyhill take Mannagudda Road for Urwa, Alake and Car Street, and on to K S Rao Road. Nehru Avenue, Lokayya Shetty Road, B S Road, Bhagavathi Nagar and Kudmul Road cross over to it.',
  ctx.more.some(r => r.name === 'kadri') && 'Turn off the Yeyyadi road for Kadri Manjunath Temple.',
  ctx.krr && 'Turn round for KRR Road and Bunts Hostel.',
  ctx.ksr && 'Turn round and take K S Rao Road at PVS Circle for City Centre, Hampankatta and Milagres Church.',
  ctx.oss?.some(q => q.name === 'jyoti') && 'At Bunts Hostel take Balmatta Road for Jyoti Circle and Kankanady, or come up Light House Hill Road from Hampankatta.',
  ctx.more.some(r => r.name === 'mangala') && 'From Hampankatta, go on to the Clock Tower, State Bank and Mangaladevi Temple. Come back through Kankanady and Falnir.',
].filter(Boolean);
const escapeHtml = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const keys = list => list.map(([k, label]) => `<span>${k.split(' ').map(x => `<kbd>${x}</kbd>`).join('')}${label}</span>`).join('');
const DRIVE_KEYS = [['W A S D', 'Drive'], ['Space', 'Handbrake'], ['E', 'Get out'], ['C', 'Camera'], ['R', 'Back to lane'], ['H', 'Horn'], ['T', 'Time of day'], ['V', 'Rain'], ['N', 'Navaratri lights'], ['M', 'Go to a place']];
const WALK_KEYS = [['W A S D', 'Walk'], ['Shift', 'Run'], ['E', 'Get in'], ['R', 'Back to the car'], ['M', 'Go to a place']];

async function creditsLine() {
  const osm = 'Map data <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';
  const crash = `<a href="https://github.com/Mangalore-OSS/Mangalore-OSS.github.io" target="_blank" rel="noopener">Streets from Mangalore OSS</a> (KRR Road, K S Rao Road, Jyoti Circle, Balmatta Road, Light House Hill Road; also the crash effects), <a href="${new URL('../vendor/MANGALORE-OSS-LICENSE.txt', import.meta.url)}" target="_blank" rel="noopener">MIT licence</a>`;
  try {
    const list = await (await fetch(new URL('../textures/mg-road/credits.json', import.meta.url))).json(), groups = new Map();
    for (const c of list) { const k = c.author + '|' + c.license; if (!groups.has(k)) groups.set(k, { ...c, sources: new Set() }); groups.get(k).sources.add(c.source); }
    const photos = [...groups.values()].map(g => {
      const links = [...g.sources].map((url, i) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">photo ${i + 1}</a>`).join(', ');
      return `Photo textures by ${escapeHtml(g.author)} (${links}), <a href="${escapeHtml(g.licenseUrl)}" target="_blank" rel="noopener">${escapeHtml(g.license)}</a>, cropped and straightened`;
    });
    return [osm, ...photos, crash].join('<br>');
  } catch { return osm + '<br>Photo textures by Aviator423, <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a><br>' + crash; }
}

// actions: start(), pause(on), sound(on), press(code), release(code), map(on), nearest(x, z), travel(road, d)
export function createHud(ctx, actions) {
  const root = document.getElementById('hud') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'hud' }));
  const both = !!ctx.krr;
  root.innerHTML = `
    <div class="mg-place"><strong></strong><span lang="kn"></span><div class="mg-kerb" role="img" aria-label="Distance to Ladyhill"><i></i></div></div>
    <div class="mg-tools"><button type="button" data-do="lights">${ICONS.lights}</button><button type="button" data-do="sound"></button><button type="button" data-do="pause" aria-label="Pause" title="Pause (Esc)">${ICONS.pause}</button></div>
    <div class="mg-map"><button type="button" data-do="map" aria-label="Open the map to go to a place" title="Go to a place (M)"><canvas></canvas></button><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a></div>
    <div class="mg-speed"><b>0</b><small>km/h</small></div>
    <div class="mg-hints"></div><div class="mg-prompt" hidden><kbd>E</kbd>Get in</div>
    <div class="mg-touch">
      <button type="button" data-key="KeyA" aria-label="Left" style="left:24px;bottom:24px">${ICONS.left}</button>
      <button type="button" data-key="KeyD" aria-label="Right" style="left:96px;bottom:24px">${ICONS.right}</button>
      <button type="button" data-key="KeyW" aria-label="Forward" style="right:24px;bottom:96px">${ICONS.up}</button>
      <button type="button" data-key="KeyS" aria-label="Brake and reverse" style="right:24px;bottom:24px">${ICONS.down}</button>
      <button type="button" data-key="Space" aria-label="Handbrake" style="right:96px;bottom:24px">${ICONS.brake}</button>
      <button type="button" data-key="KeyE" aria-label="Get in or out" style="right:96px;bottom:96px">${ICONS.door}</button>
    </div>
    <section class="mg-panel" data-panel="start" aria-label="Start">
      <h1>MG Road, Mangaluru</h1><div lang="kn">ಎಂ.ಜಿ. ರಸ್ತೆ, ಮಂಗಳೂರು</div>
      <p>Drive the real roads at true size, starting at PVS Circle. Building heights are estimates.</p>
      <div class="mg-actions"><button type="button" class="main" data-do="start">Drive</button><button type="button" class="other" data-do="map">Choose a place</button></div>
      ${choices('start')}
      <label class="mg-toggle"><input type="checkbox" data-do="sound">Sound</label>
      <h2>Where the roads go</h2>
      <ul class="mg-ways">${ways(ctx).map(w => `<li>${w}</li>`).join('')}</ul>
      <p class="mg-credits"></p>
    </section>
    <section class="mg-panel" data-panel="pause" aria-label="Paused" hidden>
      <h1>Paused</h1>
      <dl class="mg-keys">${[...DRIVE_KEYS.map(([k, l]) => [k, k === 'E' ? 'Get in or out' : l]), ['Shift', 'Run on foot'], ['Drag', 'Look around']].map(([k, l]) => `<dt>${k.split(' ').map(x => `<kbd>${x}</kbd>`).join('')}</dt><dd>${l}</dd>`).join('')}</dl>
      ${choices('pause')}
      <div class="mg-actions"><button type="button" class="main" data-do="resume">Resume</button><button type="button" class="other" data-do="map">Go to a place</button></div>
      <p class="mg-credits"></p>
    </section>`;
  const $ = q => root.querySelector(q);
  const el = { place: $('.mg-place strong'), kn: $('.mg-place span'), kerb: $('.mg-kerb i'), speed: $('.mg-speed'), kmh: $('.mg-speed b'), hints: $('.mg-hints'), prompt: $('.mg-prompt'), start: $('[data-panel=start]'), pause: $('[data-panel=pause]'), sound: $('.mg-tools [data-do=sound]'), soundBox: $('.mg-toggle input'), tools: $('.mg-tools'), map: $('.mg-map'), canvas: $('.mg-map canvas') };
  creditsLine().then(html => root.querySelectorAll('.mg-credits').forEach(p => { p.innerHTML = html; }));

  root.addEventListener('click', e => {
    const what = e.target.closest('[data-do]')?.dataset.do; if (!what) return;
    if (what === 'start') actions.start();
    if (what === 'pause') actions.pause(true);
    if (what === 'resume') actions.pause(false);
    if (what === 'map') actions.map(true);
    if (what === 'lights') ctx.effects?.toggleLights();
    if (what === 'sound') actions.sound(e.target === el.soundBox ? el.soundBox.checked : undefined);
    e.target.closest('button')?.blur(); // so Space stays the handbrake
  });
  root.addEventListener('change', e => { const [what] = (e.target.name || '').split('-'); if (what === 'time') ctx.effects?.set({ time: e.target.value }); if (what === 'rain') ctx.effects?.set({ rain: e.target.value === 'rain' }); if (what === 'lights') ctx.effects?.set({ festive: e.target.value === 'on' }); });
  const lights = $('.mg-tools [data-do=lights]');
  const showLook = s => { lights.title = (s.festive ? 'Turn Navaratri lights off' : 'Turn Navaratri lights on') + ' (N)'; lights.setAttribute('aria-label', lights.title); lights.classList.toggle('lit', s.festive); for (const i of root.querySelectorAll('.mg-choice input')) i.checked = i.value === (i.name.startsWith('time') ? s.time : i.name.startsWith('lights') ? s.festive ? 'on' : 'off' : s.rain ? 'rain' : 'dry'); };
  if (ctx.effects) { ctx.effects.listeners.push(showLook); showLook(ctx.effects.state); }
  if (matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch')) root.classList.add('touch');
  for (const b of root.querySelectorAll('[data-key]')) {
    const up = () => { if (b.classList.contains('held')) { b.classList.remove('held'); actions.release(b.dataset.key); } };
    b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} b.classList.add('held'); actions.press(b.dataset.key); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, up);
  }

  // Minimap. World +x is east and +z is south, so x and z map straight to the canvas with north up.
  const spine = ctx.spine, brush = el.canvas.getContext('2d'), line = spine.points.filter((_, i) => i % 3 === 0);
  let size = 0;
  const sides = ctx.junctions.map(j => ({ pts: j.pts, width: j.width })), blocks = [...ctx.buildings, ...(ctx.branch ? [...ctx.data.branch.buildings, ...ctx.branch.landmarks] : [])].map(b => b.pts), labels = [...(ctx.branch ? [{ name: 'Janatha Deluxe', pts: ctx.branch.landmarks[1].pts, at: ctx.branch.landmarks[1].pts[3] }] : []), ...[...(ctx.bejai ? [['KSRTC', ctx.bejai.stand], ['Bharath Mall', ctx.bejai.mall]] : []), ...(ctx.ksr ? [['City Centre', 'citycentre'], ['Zudio', 'excelmall'], ['Joyalukkas', 'joyshowroom']].map(([name, id]) => [name, ctx.ksr.info.buildings.find(b => b.id === id)?.pts]).concat([['Jos Alukkas', ctx.ksr.jos], ['Milagres Church', ctx.ksr.church]]).filter(q => q[1]) : []), ...(ctx.yey ? [['KPT', ctx.yey.kpt.reduce((a, b) => b.pts.length > a.pts.length ? b : a).pts], ['Vishwas Anmol', ctx.yey.anmol]] : []), ...[...ctx.more.flatMap(r => r.name === 'mangala' ? [['Town Hall', r.site.hall], ['Nehru Maidan', r.site.maidan], ['Fiza', r.site.mall], ['Mangaladevi', r.site.main]] : r.name === 'kadri' ? [['Kadri Temple', r.site.shrine]] : r.buildings.filter(b => b.name === 'Unity Hospital').map(b => [b.name, b.pts])), ...ctx.town.flatMap(r => [...r.temples.filter(b => /923678733/.test(b.id)).map(b => ['Car Street Temple', b.pts]), ...r.buildings.filter(b => MARKS[b.name]).map(b => [MARKS[b.name], b.pts])])].filter(q => q[1]?.length)].map(([name, pts]) => ({ name, pts, at: [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length] }))], wide = [ctx.bejai, ctx.yey, ctx.ksr, ...ctx.more].filter(Boolean).map(r => r.pts.filter((_, i) => i % 6 === 0));
  if (ctx.bejai) { blocks.push(...ctx.bejai.buildings.map(b => b.pts)); for (const a of ctx.bejai.arms) sides.push({ pts: a.pts, width: a.width }); }
  if (ctx.yey) { blocks.push(...[...ctx.yey.buildings, ...ctx.yey.kpt].map(b => b.pts)); for (const a of ctx.yey.arms) sides.push({ pts: a.pts, width: a.width }); }
  for (const r of ctx.more) { blocks.push(...r.buildings.map(b => b.pts), ...r.lots.slice(r.yards.length)); for (const a of r.arms) sides.push({ pts: a.pts, width: a.width }); for (const c of r.circles) if (c.island) sides.push({ pts: [[c.x - .1, c.z], [c.x + .1, c.z]], width: 30 }); }
  if (ctx.ksr) { blocks.push(...ctx.ksr.info.buildings.map(b => b.pts), ...ctx.ksr.tail.buildings.map(b => b.pts), ctx.ksr.hall); for (const r of ctx.ksr.sides) sides.push({ pts: r.pts, width: r.left + r.right }); for (const a of ctx.ksr.tail.arms) sides.push({ pts: a.pts, width: a.width }); }
  for (const r of ctx.town) { blocks.push(...r.buildings.map(b => b.pts)); sides.push({ pts: r.pts.filter((_, i) => i % 8 === 0), width: 12 }); for (const a of r.arms) sides.push({ pts: a.pts, width: 5 }); }
  for (const q of ctx.oss || []) { blocks.push(...q.info.buildings.map(b => b.pts)); for (const r of q.strips) if (r.id !== 'join') sides.push({ pts: r.pts, width: r.left + r.right }); for (const r of q.roads) wide.push(r.pts.filter((_, i) => i % 6 === 0)); }
  if (both) {
    for (const r of ctx.krr.sides) sides.push({ pts: r.pts, width: r.left + r.right }); blocks.push(...ctx.krr.info.buildings.map(b => b.pts));
    const join = []; for (let s = ctx.krr.start; s <= 10; s += 4) { const f = ctx.route.frame(s); join.push([f.x, f.z]); } line.unshift(...ctx.krr.line, ...join);
  }
  function sizeMap() {
    const small = innerWidth <= 560 || innerHeight <= 480; size = small ? 112 : 168;
    const dpr = Math.min(2, devicePixelRatio || 1); el.canvas.width = el.canvas.height = size * dpr; el.canvas.style.width = el.canvas.style.height = size + 'px'; brush.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  addEventListener('resize', sizeMap); sizeMap();
  function trace(pts) { brush.beginPath(); pts.forEach(([x, z], i) => i ? brush.lineTo(x, z) : brush.moveTo(x, z)); }
  function drawMap(p) {
    const scale = .72, reach = size / scale * .75;
    brush.clearRect(0, 0, size, size); brush.save(); brush.translate(size / 2, size / 2); brush.scale(scale, scale); brush.translate(-p.x, -p.z);
    brush.fillStyle = '#4c4f4e';
    for (const b of blocks) { if (Math.abs(b[0][0] - p.x) > reach + 90 || Math.abs(b[0][1] - p.z) > reach + 90) continue; trace(b); brush.closePath(); brush.fill(); }
    brush.lineCap = brush.lineJoin = 'round'; brush.strokeStyle = '#7c7f7c';
    for (const j of sides) { brush.lineWidth = Math.max(j.width, 3 / scale); trace(j.pts); brush.stroke(); }
    brush.strokeStyle = '#d6d4ca'; brush.lineWidth = 17; trace(line); brush.stroke(); for (const w of wide) { trace(w); brush.stroke(); }
    for (const spot of labels) { brush.fillStyle = '#e3b126'; trace(spot.pts); brush.closePath(); brush.fill(); brush.save(); brush.translate(...spot.at); brush.scale(1 / scale, 1 / scale); brush.font = '500 11px Bahnschrift, system-ui, sans-serif'; brush.textAlign = 'center'; brush.fillStyle = '#f0eee6'; brush.lineWidth = 3; brush.strokeStyle = '#1c1e1e'; brush.strokeText(spot.name, 0, -6); brush.fillText(spot.name, 0, -6); brush.restore(); }
    brush.translate(p.x, p.z); brush.scale(1 / scale, 1 / scale); brush.rotate(Math.PI - p.yaw); // yaw 0 faces south
    brush.beginPath(); brush.moveTo(0, -9); brush.lineTo(6.5, 7); brush.lineTo(0, 3.5); brush.lineTo(-6.5, 7); brush.closePath();
    brush.fillStyle = '#e3b126'; brush.strokeStyle = '#1c1e1e'; brush.lineWidth = 2; brush.stroke(); brush.fill();
    brush.restore();
    brush.font = '500 12px Bahnschrift, system-ui, sans-serif'; brush.textAlign = 'center'; brush.fillStyle = '#f0eee6'; brush.fillText('N', size - 14, 26);
    brush.beginPath(); brush.moveTo(size - 14, 7); brush.lineTo(size - 10, 14); brush.lineTo(size - 18, 14); brush.fill();
  }

  const atlas = createTravel(ctx, root, { blocks, sides, wide, line }, { nearest: actions.nearest, travel: actions.travel, close: () => actions.map(false) });

  let hintsLeft = 0, sinceDraw = 1, shownPlace = '', shownCar = null, shownKmh = -1;
  const hud = {
    setStarted(on) { el.start.hidden = on; el.tools.hidden = el.map.hidden = !on; el.speed.hidden = !on; $('.mg-touch').hidden = !on; if (on) hintsLeft = 14; },
    setPaused(on) { el.pause.hidden = !on; el.tools.hidden = el.map.hidden = $('.mg-place').hidden = on; $('.mg-touch').hidden = on; if (on) el.prompt.hidden = true; if (on) $('[data-do=resume]').focus({ preventScroll: true }); },
    setSound(on) { el.sound.innerHTML = on ? ICONS.soundOn : ICONS.soundOff; el.sound.title = on ? 'Turn sound off' : 'Turn sound on'; el.sound.setAttribute('aria-label', el.sound.title); el.soundBox.checked = on; },
    atlas,
    // Everything else steps aside while the full map is open.
    showMap(on, player) { root.classList.toggle('mapped', on); if (on) atlas.open(player); else atlas.close(); },
    update(dt, p, { started, canEnter }) {
      const place = p.place ? ['', ...p.place] : PLACES.find(q => p.s < q[0]);
      if (place[1] !== shownPlace) { shownPlace = el.place.textContent = place[1]; el.kn.textContent = place[2]; }
      if (!started) { el.speed.hidden = true; return; }
      if (p.inCar !== shownCar) { shownCar = p.inCar; el.speed.hidden = !p.inCar; el.hints.innerHTML = keys(p.inCar ? DRIVE_KEYS : WALK_KEYS); hintsLeft = Math.max(hintsLeft, 8); }
      hintsLeft -= dt; el.hints.classList.toggle('on', hintsLeft > 0 && !canEnter);
      el.prompt.hidden = !canEnter;
      const kmh = Math.round(Math.abs(p.speed) * 3.6); if (kmh !== shownKmh) { shownKmh = kmh; el.kmh.textContent = kmh; }
      if ((sinceDraw += dt) > .06) { sinceDraw = 0; drawMap(p); el.kerb.style.clipPath = `inset(0 ${(100 - Math.max(1, Math.min(100, (p.s - ctx.route.start) / (ctx.route.end - ctx.route.start) * 100))).toFixed(1)}% 0 0)`; }
    },
  };
  hud.setSound(false); hud.setStarted(false);
  if (ctx.testCamera) root.hidden = true; // fixed test cameras show the street only
  return hud;
}
