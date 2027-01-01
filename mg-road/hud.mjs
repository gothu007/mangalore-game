// HUD for the MG Road level: place, minimap, speed, hints, start and pause panels, touch buttons.
import { createTravel, findPlaces, moreSign, MORE } from './travel.mjs';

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
  camera: icon('<path d="M4 8h3l1.6-2h6.8L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/>'),
  lane: icon('<path d="M4 20 8 4M20 20 16 4M12 19v-9M9 12.5l3-3 3 3"/>'),
  horn: icon('<path d="M3 10.5h8l8-4.5v12l-8-4.5H3zM6 13.5v3h3.5v-3"/>'),
  run: icon('<circle cx="14.5" cy="4.5" r="1.8"/><path d="m6 10.5 3.5-3.2 4 1.4-2.5 5 3.5 2.8v4.5M10.7 14.5 9 18H4.5M13.5 8.7l2.3 3h3.4"/>'),
  left: icon('<path d="m15 5-7 7 7 7"/>'), right: icon('<path d="m9 5 7 7-7 7"/>'),
  up: icon('<path d="m5 15 7-7 7 7"/>'), down: icon('<path d="m5 9 7 7 7-7"/>'),
  lights: icon('<path d="M2 5c5 6 15 6 20 0"/><circle cx="6" cy="12.5" r="2.2"/><circle cx="12" cy="14.5" r="2.2"/><circle cx="18" cy="12.5" r="2.2"/><path d="M6 8.2v2.1M12 9.5v2.8M18 8.2v2.1"/>'),
  door: icon('<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M4 21h16M14 12v1"/>'),
  brake: icon('<circle cx="12" cy="12" r="6"/><path d="M12 9v4M12 15.5v.01M4 6a10 10 0 0 0 0 12M20 6a10 10 0 0 1 0 12"/>'),
};
// Time of day, weather, lights and sound, the same group of choices in both panels.
const MARKS = { 'Canara High School Urwa': 'Canara School', 'The Ocean Pearl': 'Ocean Pearl', 'T V Raman Pai Convention Center': 'T V Raman Pai Hall', 'B.E.M School': 'B.E.M School' };
const choices = id => `<fieldset class="mg-choice"><legend>Time of day</legend>${[['day', 'Day'], ['evening', 'Evening'], ['night', 'Night']].map(([v, l]) => `<label><input type="radio" name="time-${id}" value="${v}"><span>${l}</span></label>`).join('')}</fieldset><fieldset class="mg-choice"><legend>Weather</legend>${[['dry', 'Dry'], ['rain', 'Rain']].map(([v, l]) => `<label><input type="radio" name="rain-${id}" value="${v}"><span>${l}</span></label>`).join('')}</fieldset><fieldset class="mg-choice"><legend>Navaratri</legend>${[['on', 'On'], ['off', 'Off']].map(([v, l]) => `<label><input type="radio" name="lights-${id}" value="${v}"><span>${l}</span></label>`).join('')}</fieldset><fieldset class="mg-choice"><legend>Sound</legend>${[['on', 'On'], ['off', 'Off']].map(([v, l]) => `<label><input type="radio" name="sound-${id}" value="${v}"><span>${l}</span></label>`).join('')}</fieldset>`;
// Where each road leads, one short sentence for each turning.
const ways = (ctx, groups) => [
  `Go straight on for Ladyhill${ctx.more.some(r => r.name === 'north') ? ' and Kottara' : ''}.`,
  ctx.branch && 'Turn left at Ballalbagh for Hotel Janatha Deluxe.',
  groups.some(g => g[0] === 'NH 66') && `Go on past Kottara for NH 66 north: ${groups.find(g => g[0] === 'NH 66')[1].map(p => p.name).join(', ')}.`,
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
// The first ones, shown before the drive and for some seconds after its start. The pause panel lists them all.
const DRIVE_KEYS = [['W A S D', 'Drive'], ['Space', 'Handbrake'], ['E', 'Walk'], ['C', 'Camera'], ['R', 'Back to lane'], ['M', 'Map'], ['Esc', 'Controls']];
const WALK_KEYS = [['W A S D', 'Walk'], ['Shift', 'Run'], ['E', 'Get in'], ['R', 'Back to the car'], ['M', 'Map'], ['Esc', 'Controls']];
const ALL_KEYS = [['W A S D', 'Drive or walk'], ['Space', 'Handbrake'], ['E', 'Get in or out'], ['Shift', 'Run on foot'], ['C', 'Camera'], ['Drag', 'Look around'], ['R', 'Back to lane'], ['H', 'Horn'], ['F', 'Auto fare'], ['X', 'Cancel fare'], ['M', 'Map'], ['T', 'Time of day'], ['V', 'Rain'], ['N', 'Navaratri lights'], ['K', 'Old circle at Pumpwell'], ['Esc', 'Pause']];

async function creditsLine() {
  const osm = 'Map data <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';
  const crash = `<a href="https://github.com/Mangalore-OSS/Mangalore-OSS.github.io" target="_blank" rel="noopener">Streets from Mangalore OSS</a> (KRR Road, K S Rao Road, Jyoti Circle, Balmatta Road, Light House Hill Road, L C Pai Road, Kodialguttu Road, Jail Road, Bejai Kavoor Road, Anegundi Road, NH 66 from Kuntikan to Honnakatte, Pumpwell flyover and the roads around it, the old Kalasha circle; also the crash effects), <a href="${new URL('../vendor/MANGALORE-OSS-LICENSE.txt', import.meta.url)}" target="_blank" rel="noopener">MIT licence</a>`;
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
  const both = !!ctx.krr, groups = findPlaces(ctx);
  root.innerHTML = `
    <div class="mg-place"><strong></strong><span lang="kn"></span><div class="mg-kerb" role="img" aria-label="Distance to Ladyhill"><i></i></div></div>
    <div class="mg-tools"><button type="button" data-do="lights">${ICONS.lights}</button><button type="button" data-do="sound"></button><button type="button" data-do="pause" aria-label="Pause" title="Pause (Esc)">${ICONS.pause}</button></div>
    <div class="mg-map"><button type="button" data-do="map" aria-label="Open the map to go to a place" title="Go to a place (M)"><canvas></canvas></button><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a></div>
    <div class="mg-speed"><b>0</b><small>km/h</small></div>
    <div class="mg-hints"></div><div class="mg-prompt" hidden><kbd>E</kbd>Get in</div><div class="mg-notice" role="status"><span></span><span lang="kn"></span></div>
    <div class="mg-touch">
      <div class="mg-thumbs">
        <button type="button" data-key="KeyR" aria-label="Back to lane">${ICONS.lane}<small>Lane</small></button><button type="button" data-key="KeyC" aria-label="Camera">${ICONS.camera}<small>View</small></button><button type="button" data-key="KeyE" aria-label="Get in or out">${ICONS.door}<small>Get out</small></button>
        <div class="mg-steer" role="img" aria-label="Steer: slide left or right">${ICONS.left}<i></i>${ICONS.right}</div>
      </div>
      <div class="mg-pedals">
        <button type="button" data-key="Space" aria-label="Handbrake">${ICONS.brake}<small>Handbrake</small></button><button type="button" data-key="KeyH" aria-label="Horn">${ICONS.horn}<small>Horn</small></button><button type="button" data-key="ShiftLeft" aria-label="Run" aria-pressed="false">${ICONS.run}<small>Run</small></button>
        <button type="button" data-key="KeyS" aria-label="Brake and reverse">${ICONS.down}<small>Brake</small></button><button type="button" data-key="KeyW" aria-label="Forward">${ICONS.up}<small>Go</small></button>
      </div>
    </div>
    <section class="mg-panel" data-panel="start" aria-label="Start"><div class="mg-scroll"><div class="mg-halves">
      <div>
        <h1>MG Road, Mangaluru</h1><div lang="kn">ಎಂ.ಜಿ. ರಸ್ತೆ, ಮಂಗಳೂರು</div>
        <p>Drive the real roads at true size, starting at PVS Circle. Building heights are estimates.</p>
        <div class="mg-actions"><button type="button" class="main" data-do="start">Drive</button><button type="button" class="other" data-do="map">Choose a place</button></div>
        ${choices('start')}
      </div>
      <div>
        <div class="mg-help"><h2>Keys</h2><div class="mg-few">${keys(DRIVE_KEYS)}</div></div>
        <details class="mg-roads"><summary>Where the roads go</summary><ul class="mg-ways">${ways(ctx, groups).map(w => `<li>${w}</li>`).join('')}</ul></details>
        <p class="mg-credits"></p>
      </div></div></div>${MORE}
    </section>
    <section class="mg-panel" data-panel="pause" aria-label="Paused" hidden><div class="mg-scroll"><div class="mg-halves">
      <div>
        <h1>Paused</h1>
        <div class="mg-actions"><button type="button" class="main" data-do="resume">Resume</button><button type="button" class="other" data-do="map">Go to a place</button></div>
        ${choices('pause')}
      </div>
      <div>
        <div class="mg-help"><h2>Keys</h2><dl class="mg-keys">${ALL_KEYS.map(([k, l]) => `<dt>${k.split(' ').map(x => `<kbd>${x}</kbd>`).join('')}</dt><dd>${l}</dd>`).join('')}</dl></div>
        <p class="mg-credits"></p>
      </div></div></div>${MORE}
    </section>`;
  const $ = q => root.querySelector(q);
  const el = { place: $('.mg-place strong'), kn: $('.mg-place span'), kerb: $('.mg-kerb i'), speed: $('.mg-speed'), kmh: $('.mg-speed b'), hints: $('.mg-hints'), prompt: $('.mg-prompt'), start: $('[data-panel=start]'), pause: $('[data-panel=pause]'), sound: $('.mg-tools [data-do=sound]'), tools: $('.mg-tools'), touch: $('.mg-touch'), steer: $('.mg-steer'), knob: $('.mg-steer i'), door: $('[data-key=KeyE] small'), run: $('[data-key=ShiftLeft]'), notice: $('.mg-notice'), map: $('.mg-map'), canvas: $('.mg-map canvas') };
  creditsLine().then(html => root.querySelectorAll('.mg-credits').forEach(p => { p.innerHTML = html; }));

  for (const p of [el.start, el.pause]) moreSign(p.querySelector('.mg-scroll'), p.querySelector('.mg-more'));
  $('.mg-roads').open = innerHeight >= 900;

  root.addEventListener('click', e => {
    const what = e.target.closest('[data-do]')?.dataset.do; if (!what) return;
    if (what === 'start') actions.start();
    if (what === 'pause') actions.pause(true);
    if (what === 'resume') actions.pause(false);
    if (what === 'map') actions.map(true);
    if (what === 'lights') ctx.effects?.toggleLights();
    if (what === 'sound') actions.sound();
    if (e.detail) e.target.closest('button')?.blur(); // the mouse leaves no focus behind; from the keyboard it stays, and player.mjs keeps Space for the handbrake
  });
  root.addEventListener('change', e => { const [what] = (e.target.name || '').split('-'); if (what === 'time') ctx.effects?.set({ time: e.target.value }); if (what === 'rain') ctx.effects?.set({ rain: e.target.value === 'rain' }); if (what === 'lights') ctx.effects?.set({ festive: e.target.value === 'on' }); if (what === 'sound') actions.sound(e.target.value === 'on'); });
  addEventListener('keydown', e => { if (e.code === 'Enter' && !e.repeat && window.__ready && !el.start.hidden && !atlas.isOpen && !document.activeElement?.closest('button,a,summary')) actions.start(); });
  const lights = $('.mg-tools [data-do=lights]');
  const showLook = s => { lights.title = (s.festive ? 'Turn Navaratri lights off' : 'Turn Navaratri lights on') + ' (N)'; lights.setAttribute('aria-label', lights.title); lights.classList.toggle('lit', s.festive); for (const i of root.querySelectorAll('.mg-choice input:not([name^=sound])')) i.checked = i.value === (i.name.startsWith('time') ? s.time : i.name.startsWith('lights') ? s.festive ? 'on' : 'off' : s.rain ? 'rain' : 'dry'); };
  if (ctx.effects) { ctx.effects.listeners.push(showLook); showLook(ctx.effects.state); }
  // Touch buttons. Phones that ask for the desktop page, pens and laptops with a touch screen may call the mouse their main pointer, so the first real touch shows the buttons whatever the browser says. A game key hides them again.
  const down = new Map(); // finger -> its button, or the steering pad
  const drop = b => { if (b === el.steer) return steer(0); b.classList.remove('held'); actions.release(b.dataset.key); }, letGo = () => { for (const b of down.values()) drop(b); down.clear(); if (el.run.classList.contains('held')) { drop(el.run); el.run.setAttribute('aria-pressed', 'false'); } };
  let side = 0;
  // v runs from -1, right, to 1, left. The keys go down too, for walking.
  function steer(v) {
    ctx.touchSteer = Math.abs(v) < .1 ? 0 : Math.sign(v) * Math.min(1, ((Math.abs(v) - .1) / .9) ** 1.3); el.knob.style.transform = `translateX(${-v * 48}px)`; el.steer.classList.toggle('held', v !== 0);
    const now = Math.abs(v) < .2 ? 0 : Math.sign(v); if (now === side) return; if (side) actions.release(side > 0 ? 'KeyA' : 'KeyD'); side = now; if (side) actions.press(side > 0 ? 'KeyA' : 'KeyD');
  }
  const thumb = e => { const b = el.steer.getBoundingClientRect(); steer(Math.max(-1, Math.min(1, (b.left + b.width / 2 - e.clientX) / 52)) || 1e-6); };
  const take = (id, b) => { if ([...down.values()].includes(b)) return; down.set(id, b); b.classList.add('held'); actions.press(b.dataset.key); };
  el.touch.addEventListener('pointerdown', e => {
    const b = e.target.closest('button, .mg-steer'); if (!b) return; e.preventDefault(); try { el.touch.setPointerCapture(e.pointerId); } catch {}
    if (b === el.steer) { if (![...down.values()].includes(b)) { down.set(e.pointerId, b); thumb(e); } return; }
    if (b === el.run) { const on = b.classList.toggle('held'); b.setAttribute('aria-pressed', on); return on ? actions.press('ShiftLeft') : actions.release('ShiftLeft'); } // the thumb is on Go while running, so this one stays down
    take(e.pointerId, b);
  });
  el.touch.addEventListener('pointermove', e => {
    const b = down.get(e.pointerId); if (!b) return; if (b === el.steer) return thumb(e); if (!/KeyW|KeyS|Space/.test(b.dataset.key)) return;
    const next = document.elementFromPoint(e.clientX, e.clientY)?.closest('button'); if (next && next !== b && /KeyW|KeyS|Space/.test(next.dataset.key)) { down.delete(e.pointerId); drop(b); take(e.pointerId, next); } // a thumb may slide from one pedal to the next
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.touch.addEventListener(t, e => { const b = down.get(e.pointerId); if (b) { down.delete(e.pointerId); drop(b); } });
  addEventListener('blur', letGo); el.touch.addEventListener('contextmenu', e => e.preventDefault());
  // A screen reader or a switch gives only a click.
  el.touch.addEventListener('click', e => { const b = e.target.closest('button'); if (b && e.detail === 0) { actions.press(b.dataset.key); setTimeout(() => actions.release(b.dataset.key), 300); } });
  let wanted = 0; const setTouch = on => { ctx.touching = on; if (root.classList.contains('touch') === on) return; root.classList.toggle('touch', on); if (!on) letGo(); };
  setTouch(matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch') || navigator.maxTouchPoints > 0 && !matchMedia('(any-pointer: fine)').matches);
  // In a panel the change waits for the tap to end, so that nothing moves away from under the finger.
  const touched = e => { if (ctx.touching || wanted || e.type === 'pointerdown' && e.pointerType !== 'touch') return; if (e.target.closest?.('.mg-panel, .mg-atlas')) wanted = setTimeout(() => { wanted = 0; setTouch(true); }, 400); else setTouch(true); };
  for (const t of ['pointerdown', 'touchstart']) addEventListener(t, touched, { capture: true, passive: true });
  addEventListener('keydown', e => { if (/^(Key[WASDERCHM]|Arrow|Space|Shift)/.test(e.code) && !e.ctrlKey && !e.metaKey) { clearTimeout(wanted); wanted = 0; setTouch(false); } }, true);
  for (const t of ['gesturestart', 'dblclick']) addEventListener(t, e => e.preventDefault(), { passive: false }); // Safari zooms the page with these
  const view = document.querySelector('meta[name=viewport]'); if (view && !/viewport-fit/.test(view.content)) view.content += ',viewport-fit=cover'; // gives hud.css the safe areas

  // Minimap. World +x is east and +z is south, so x and z map straight to the canvas with north up.
  const spine = ctx.spine, brush = el.canvas.getContext('2d'), line = spine.points.filter((_, i) => i % 3 === 0);
  let size = 0;
  const boxes = new Map(), boxOf = pts => { let b = boxes.get(pts); if (!b) { b = [1e9, 1e9, -1e9, -1e9]; for (const [x, z] of pts) { if (x < b[0]) b[0] = x; if (z < b[1]) b[1] = z; if (x > b[2]) b[2] = x; if (z > b[3]) b[3] = z; } boxes.set(pts, b); } return b; };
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
    const small = matchMedia('(max-width:560px),(max-height:480px)').matches; size = small ? 112 : 168;
    const dpr = Math.min(2, devicePixelRatio || 1); el.canvas.width = el.canvas.height = size * dpr; el.canvas.style.width = el.canvas.style.height = size + 'px'; brush.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  addEventListener('resize', sizeMap); sizeMap();
  function trace(pts) { brush.beginPath(); pts.forEach(([x, z], i) => i ? brush.lineTo(x, z) : brush.moveTo(x, z)); }
  function drawMap(p) {
    const scale = .72, reach = size / scale * .75, seen = (pts, r) => { const b = boxOf(pts); return b[0] < p.x + reach + r && b[2] > p.x - reach - r && b[1] < p.z + reach + r && b[3] > p.z - reach - r; };
    brush.clearRect(0, 0, size, size); brush.save(); brush.translate(size / 2, size / 2); brush.scale(scale, scale); brush.translate(-p.x, -p.z);
    brush.fillStyle = '#4c4f4e';
    for (const b of blocks) { if (Math.abs(b[0][0] - p.x) > reach + 90 || Math.abs(b[0][1] - p.z) > reach + 90) continue; trace(b); brush.closePath(); brush.fill(); }
    brush.lineCap = brush.lineJoin = 'round'; brush.strokeStyle = '#7c7f7c';
    for (const j of sides) { if (!seen(j.pts, j.width)) continue; brush.lineWidth = Math.max(j.width, 3 / scale); trace(j.pts); brush.stroke(); }
    brush.strokeStyle = '#d6d4ca'; brush.lineWidth = 17; trace(line); brush.stroke(); for (const w of wide) { if (!seen(w, 20)) continue; trace(w); brush.stroke(); }
    for (const spot of labels) { if (!seen(spot.pts, 80)) continue; brush.fillStyle = '#e3b126'; trace(spot.pts); brush.closePath(); brush.fill(); brush.save(); brush.translate(...spot.at); brush.scale(1 / scale, 1 / scale); brush.font = '500 11px Bahnschrift, system-ui, sans-serif'; brush.textAlign = 'center'; brush.fillStyle = '#f0eee6'; brush.lineWidth = 3; brush.strokeStyle = '#1c1e1e'; brush.strokeText(spot.name, 0, -6); brush.fillText(spot.name, 0, -6); brush.restore(); }
    brush.translate(p.x, p.z); brush.scale(1 / scale, 1 / scale); brush.rotate(Math.PI - p.yaw); // yaw 0 faces south
    brush.beginPath(); brush.moveTo(0, -9); brush.lineTo(6.5, 7); brush.lineTo(0, 3.5); brush.lineTo(-6.5, 7); brush.closePath();
    brush.fillStyle = '#e3b126'; brush.strokeStyle = '#1c1e1e'; brush.lineWidth = 2; brush.stroke(); brush.fill();
    brush.restore();
    brush.font = '500 12px Bahnschrift, system-ui, sans-serif'; brush.textAlign = 'center'; brush.fillStyle = '#f0eee6'; brush.fillText('N', size - 14, 26);
    brush.beginPath(); brush.moveTo(size - 14, 7); brush.lineTo(size - 10, 14); brush.lineTo(size - 18, 14); brush.fill();
  }

  const atlas = createTravel(ctx, root, { blocks, sides, wide, line }, { nearest: actions.nearest, travel: actions.travel, close: () => actions.map(false) }, groups);

  let hintsLeft = 0, noticeLeft = 0, sinceDraw = 1, shownPlace = '', shownCar = null, shownKmh = -1;
  // One short line at the top. A new one takes the place of the old one.
  ctx.notice = (text, { kn = '', time = 3 } = {}) => { const [a, b] = el.notice.children; a.textContent = text; b.textContent = kn; b.hidden = !kn; noticeLeft = time; el.notice.classList.add('on'); };
  // While a panel or the map is open, the rest steps aside.
  const clear = () => { root.classList.toggle('paneled', !el.start.hidden || !el.pause.hidden); if (root.classList.contains('paneled') || root.classList.contains('mapped')) letGo(); };
  const hud = {
    setStarted(on) { el.start.hidden = on; if (on) hintsLeft = 12; clear(); },
    setPaused(on) { el.pause.hidden = !on; if (on) { el.pause.querySelector('.mg-scroll').scrollTop = 0; $('[data-do=resume]').focus({ preventScroll: true }); } clear(); },
    setSound(on) { el.sound.innerHTML = on ? ICONS.soundOn : ICONS.soundOff; el.sound.title = on ? 'Turn sound off' : 'Turn sound on'; el.sound.setAttribute('aria-label', el.sound.title); for (const i of root.querySelectorAll('[name^=sound-]')) i.checked = (i.value === 'on') === on; },
    atlas,
    showMap(on, player) { root.classList.toggle('mapped', on); clear(); if (on) return atlas.open(player); atlas.close(); const panel = [el.start, el.pause].find(p => !p.hidden); if (panel && !ctx.touching) panel.querySelector('[data-do=map]').focus({ preventScroll: true }); },
    update(dt, p, { started, canEnter }) {
      const place = p.place ? ['', ...p.place] : PLACES.find(q => p.s < q[0]);
      if (place[1] !== shownPlace) { shownPlace = el.place.textContent = place[1]; el.kn.textContent = place[2]; }
      if (noticeLeft > 0 && (noticeLeft -= dt) <= 0) el.notice.classList.remove('on');
      if (!started) return;
      if (p.inCar !== shownCar) { shownCar = p.inCar; el.speed.hidden = !p.inCar; root.classList.toggle('walking', !p.inCar); el.door.textContent = p.inCar ? 'Get out' : 'Get in'; if (el.run.classList.contains('held')) { drop(el.run); el.run.setAttribute('aria-pressed', 'false'); } el.hints.innerHTML = keys(p.inCar ? DRIVE_KEYS : WALK_KEYS); hintsLeft = Math.max(hintsLeft, 8); }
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
