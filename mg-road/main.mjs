// Boots the MG Road level. ?only=road,trees loads selected modules. ?cam=s,u,y&look=s,u,y holds a fixed test camera.
// ?time=day|evening|night, ?rain=1 and ?quality=0..6 (6 is the plainest) choose the look.
import { THREE, createContext } from './core.mjs';
import { createAtmosphere } from './atmosphere.mjs';
import { bakedSets, joinLand, joinRoads, loadRoute, openSets, readLand } from './krr.mjs';
import { json, net, swaps } from './fetch.mjs';
import { createStream } from './stream.mjs';
import { loadKsr } from './ksr.mjs';
import * as oss from './oss.mjs';
import { joinTown, levelTown } from './town.mjs';
import { createEffects } from './effects.mjs';

const MODULES = ['road', 'footpath', 'landmarks-south', 'landmarks-north', 'buildings', 'furniture', 'branch', 'bejai', 'yey', 'more', 'ksr', 'trees', 'krr', 'roadwear', 'streetlife', 'horizon', 'traffic', 'people', 'player', 'goals', 'kalasha'];
// What the loading page says while a module is built, and its share of the work, measured in seconds on a slow computer.
const STEPS = { road: ['Laying MG Road', 4], footpath: ['Laying the footpaths', 1.5], 'landmarks-south': ['Building Empire Mall and its neighbours', .5], 'landmarks-north': ['Building Lalbagh and Ladyhill', 1.4], buildings: ['Building shops and houses', 9], furniture: ['Setting up signs and shelters', .8], branch: ['Building the side roads', .1], bejai: ['Building Bejai', .3], yey: ['Building the road to Yeyyadi', .6], more: ['Building Kadri and Kottara', 1.6], ksr: ['Building Milagres Church', 1], trees: ['Planting trees', 3], krr: ['Laying the land around PVS Circle', 1], roadwear: ['Wearing down the road', .5], streetlife: ['Filling the street', .5], horizon: ['Drawing the hills', .3], traffic: ['Sending out the traffic', 3], people: ['Calling the people', 1], player: ['Parking your car', 1], goals: ['Parking your car', .2], kalasha: ['Parking your car', .1] };
const query = new URLSearchParams(location.search), only = query.get('only')?.split(','), nums = k => query.get(k)?.split(',').map(Number);
const errors = window.__errors = [];

// The page itself draws the bar, so that it can also offer to try again when this file never arrives.
const progress = (text, share) => window.__loading?.(text, share, net.moved); window.__moved = () => net.moved;
// Waits for a step, but not for ever: gives up when the page has been idle for 55 s, longer than three tries of one file take, and no byte has come in either.
const patient = (work, what) => { let idle = 0, seen = 0, timer; return Promise.race([work, new Promise((_, no) => { timer = setInterval(() => { if (seen !== net.moved) { seen = net.moved; idle = 0; } if (++idle > 110) no(new Error(what + ' took too long')); }, 500); })]).finally(() => clearInterval(timer)); };

// A file that does not arrive is asked for twice more. goals.mjs may be missing altogether.
const fetchCode = (name, tries = 0) => import(`./${name}.mjs`).then(m => ({ m }), async e => { if (!(e instanceof TypeError)) return { e }; if (name === 'goals') return {}; if (tries > 1) return { e }; await new Promise(r => setTimeout(r, 1000)); return fetchCode(name, tries + 1); });

async function boot() {
  const canvas = document.getElementById('game');
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch (e) { throw Object.assign(e, { say: ['This browser could not start 3D graphics.', 'Try another browser, or turn on hardware acceleration.'] }); }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(innerWidth, innerHeight);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, .15, 1400);
  const listed = MODULES.filter(n => !only || only.includes(n)), code = new Map(listed.map(n => [n, fetchCode(n)])); // all files at once, not one after the other
  progress('Reading the map', .02); const data = await json('mg-road-data.json'), ctx = createContext(data, scene);
  Object.assign(ctx, { renderer, camera, progress, testCamera: !!query.get('cam') });
  if (!only || only.includes('krr')) try { ctx.krr = await loadRoute(ctx); } catch (e) { errors.push('krr route: ' + e); console.error('KRR Road could not be read, so the drive starts at PVS Circle', e); }
  if (ctx.krr) try { ctx.ksr = await loadKsr(ctx); } catch (e) { errors.push('ksr route: ' + e); console.error('K S Rao Road could not be read, so PVS Circle has no road south', e); }
  ctx.oss = []; if (ctx.krr) for (const name of oss.SET_NAMES || ['jyoti']) try { ctx.oss.push(await oss.loadOss(ctx, name)); } catch (e) { errors.push(`${name}: ${e}`); console.error('A part of the city could not be read, so its roads are missing', e); }
  ctx.roads.push(...ctx.oss.flatMap(q => q.roads));
  // The land that comes with the baked roads, asked as one.
  const sets = [ctx.krr, ctx.ksr?.land, ...ctx.oss.map(q => q.land)].filter(Boolean); if (sets.length) ctx.land = joinLand(sets);
  if (ctx.yey) ctx.strips.push({ base: ctx.yey.base, frame: ctx.yey.frame, y: 0 });
  for (const road of ctx.more) ctx.strips.push({ base: road.base, frame: road.frame, y: road.level }); // bases go up
  for (const road of [...ctx.town, ...ctx.oss.flatMap(q => q.roads).filter(r => r.tar)]) ctx.strips.push({ base: road.base, frame: road.frame, y: 0 });
  ctx.strips.sort((a, b) => a.base - b.base); // chunkGroup takes the last one that begins before s
  // Heights and walls of all the baked land stand before anything is built, so there is firm ground wherever the player can go.
  progress('Reading the heights of the land', .05); await readLand(ctx);
  if (ctx.land && ctx.town.length) try {
    joinTown(ctx); const lands = bakedSets(ctx).map(q => q.land).filter(q => q.heights); for (const set of lands) set.setGrids(set.heights.felt, null); levelTown(ctx, lands.map(set => ({ set, felt: set.heights.felt }))); for (const set of lands) set.setGrids(null, null);
  } catch (e) { errors.push('town heights: ' + e); console.error('The heights where the town streets meet the baked land could not be read', e); }
  ctx.route = joinRoads(ctx.spine, ctx.krr);
  const atmosphere = createAtmosphere(ctx), effects = ctx.effects = createEffects(ctx, atmosphere);
  const loading = document.getElementById('loading'), times = window.__times = {}, cam = nums('cam'), look = nums('look');
  // On KRR Road s is below -30, and y counts from the ground there.
  const spot = ([s, u = 0, y = 0]) => { if (s > -30 || !ctx.krr) return ctx.spine.at(s, u, y); const f = ctx.krr.frame(s), x = f.x + f.nx * u, z = f.z + f.nz * u; return new THREE.Vector3(x, y + ctx.krr.ground(x, z), z); };
  // What stands near the start is on its way while the street is built. All else comes during the game.
  const { x, z } = spot(cam || [24]), begin = { x, z }, baked = openSets(ctx); ctx.ready = baked.ready; ctx.ensure = baked.ensure; let asked = false; baked.start(begin).then(() => { asked = true; });
  // Builds what stands near the start as its shapes arrive. When none has come for 12 s, the game starts without the rest, which follows later.
  async function near() {
    const all = baked.open(begin).length; let open = all, last = performance.now();
    while (open) { baked.first(begin); const n = baked.open(begin).length; if (n < open) { open = n; last = performance.now(); } if (!n || asked || performance.now() - last > 12000) break; progress('Loading the streets around PVS Circle', .1 + .65 * (done - STEPS.krr[1] * n / all) / total); await new Promise(r => setTimeout(r, 60)); }
  }
  // Lets the browser draw the progress before the next long step. The timer covers hidden tabs, where frames stop.
  const breathe = () => new Promise(done => { const t = setTimeout(done, 60); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); done(); })); });
  const total = listed.reduce((n, name) => n + (STEPS[name]?.[1] ?? .5), 0); let done = 0;
  for (const name of listed) {
    const [text, cost] = STEPS[name] || ['Building the street', .5]; progress(text, .1 + .65 * done / total); done += cost; swaps.run(); await breathe(); const began = performance.now();
    if (name === 'player') { ctx.flush(); effects.finish(); } // the player compiles the shaders, so everything else has to stand by then
    try { await patient((async () => { const file = await code.get(name); if (file.e) throw file.e; await file.m?.build(ctx); })(), name); if (name === 'krr') await near(); } catch (e) { errors.push(`${name}: ${e.stack || e}`); console.error(name, e); if (name === 'player') throw e; } // without the player there is nothing to drive
    times[name] = Math.round(performance.now() - began);
  }
  ctx.flush(); effects.finish(); effects.upgrade();
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
  if (cam) { camera.position.copy(spot(cam)); camera.lookAt(spot(look || [cam[0] + 40, cam[1], cam[2]])); }
  // Draw everything near the start once now. stream.mjs sends the rest little by little during the drive.
  progress('Preparing light and shadow', .8); await breathe();
  // The browser builds shaders side by side as long as nobody asks for one of them, so wait until all are ready.
  const compiled = performance.now(), slow = compiled + 90000; const samples = listed.includes('krr') ? baked.sets.map(q => q.samples()) : []; if (samples.length) scene.add(...samples); effects.compile(); const made = renderer.info.programs.length;
  if (renderer.extensions.has('KHR_parallel_shader_compile')) while (performance.now() < slow && renderer.info.programs.some(p => !p.isReady())) { progress('Preparing light and shadow', .8 + .15 * renderer.info.programs.filter(p => p.isReady()).length / made); await new Promise(r => setTimeout(r, 100)); }
  for (const p of renderer.info.programs) { p.getUniforms(); p.getAttributes(); } /* asks the graphics card, which costs time at the first use */ times.shaders = Math.round(performance.now() - compiled);
  progress('Sending the street to the graphics card', .96); swaps.run(); await breathe();
  const stream = ctx.stream = createStream(ctx); stream.update(true);
  const culled = []; scene.traverseVisible(o => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
  const sent = performance.now(), target = effects.post.target; target.scissorTest = true; target.scissor.set(0, 0, 1, 1); renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(null); target.scissorTest = false; target.scissor.set(0, 0, target.width, target.height);
  scene.remove(...samples); for (const q of baked.sets) q.spare?.(); for (const o of culled) o.frustumCulled = true; times.send = Math.round(performance.now() - sent); times.programs = [made, renderer.info.programs.length]; await stream.prepare();
  const focus = { x: 0, z: 0, s: 0 }; let last = performance.now(), frames = 0; const broken = new Set();
  function tick(now) {
    const dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now; // a frame can be stamped earlier than the end of loading
    for (const f of ctx.updaters) try { f(dt, now / 1000, ctx.player); } catch (e) { if (!broken.has(f)) { broken.add(f); errors.push(String(e.stack || e)); console.error(e); } } // one broken part must not stop the game
    focus.x = camera.position.x; focus.z = camera.position.z; focus.s = ctx.spine.locate(focus.x, focus.z).s;
    if (listed.includes('krr')) baked.update(); else swaps.run(1e6);
    stream.update();
    effects.update(dt, now / 1000); atmosphere.update();
    effects.render();
    if (++frames === 5) { times.total = Math.round(performance.now()); progress('Ready', 1); window.__ready = true; if (loading) loading.hidden = true; document.documentElement.dataset.ready = 'true'; }
    requestAnimationFrame(tick);
  }
  renderer.domElement.addEventListener('webglcontextlost', () => { errors.push('graphics context lost'); if (loading) loading.hidden = false; window.__loading?.('The graphics card stopped.', null, 0, 'Load the street again to go on.'); });
  requestAnimationFrame(tick);
  window.__mg = { ctx, renderer, scene, camera, THREE };
}
boot().catch(e => { errors.push(String(e.stack || e)); console.error(e); window.__ready = true; window.__loading?.(e.say?.[0] || 'The street could not be loaded.', null, 0, e.say?.[1] || 'Check your connection.'); });
