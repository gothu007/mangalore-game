// Boots the MG Road level. ?only=road,trees loads selected modules. ?cam=s,u,y&look=s,u,y holds a fixed test camera.
// ?time=day|evening|night, ?rain=1 and ?quality=0..6 (6 is the plainest) choose the look.
import { THREE, createContext } from './core.mjs';
import { createAtmosphere } from './atmosphere.mjs';
import { joinRoads, loadRoute } from './krr.mjs';
import { createStream } from './stream.mjs';
import { loadKsr } from './ksr.mjs';
import { loadOss } from './oss.mjs';
import { joinTown, levelTown } from './town.mjs';
import { createEffects } from './effects.mjs';

const MODULES = ['road', 'footpath', 'landmarks-south', 'landmarks-north', 'buildings', 'furniture', 'branch', 'bejai', 'yey', 'more', 'ksr', 'trees', 'krr', 'roadwear', 'streetlife', 'horizon', 'traffic', 'people', 'player'];
const query = new URLSearchParams(location.search), only = query.get('only')?.split(','), nums = k => query.get(k)?.split(',').map(Number);
const errors = window.__errors = [];

async function boot() {
  const canvas = document.getElementById('game');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(innerWidth, innerHeight);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, .15, 1400);
  const data = await (await fetch('mg-road-data.json')).json(), ctx = createContext(data, scene);
  Object.assign(ctx, { renderer, camera, testCamera: !!query.get('cam') });
  if (!only || only.includes('krr')) try { ctx.krr = await loadRoute(ctx); } catch (e) { errors.push('krr route: ' + e); console.error('KRR Road could not be read, so the drive starts at PVS Circle', e); }
  if (ctx.krr) try { ctx.ksr = await loadKsr(ctx); } catch (e) { errors.push('ksr route: ' + e); console.error('K S Rao Road could not be read, so PVS Circle has no road south', e); }
  ctx.oss = []; if (ctx.krr) for (const name of ['jyoti']) try { ctx.oss.push(await loadOss(ctx, name)); } catch (e) { errors.push(`${name}: ${e}`); console.error('A part of the city could not be read, so its roads are missing', e); }
  ctx.roads.push(...ctx.oss.flatMap(q => q.roads));
  // The land that comes with the baked roads, asked as one.
  const sets = [ctx.krr, ctx.ksr?.land, ...ctx.oss.map(q => q.land)].filter(Boolean); if (sets.length) ctx.land = { covered: (x, z) => sets.some(q => q.covered(x, z)), ground: (x, z) => sets.find(q => q.covered(x, z))?.ground(x, z) || 0, solid(x, z, r, hit) { for (const q of sets) q.solid(x, z, r, hit); } };
  if (ctx.yey) ctx.strips.push({ base: ctx.yey.base, frame: ctx.yey.frame, y: 0 });
  for (const road of ctx.more) ctx.strips.push({ base: road.base, frame: road.frame, y: road.level }); // bases go up
  for (const road of [...ctx.town, ...ctx.oss.flatMap(q => q.roads).filter(r => r.tar)]) ctx.strips.push({ base: road.base, frame: road.frame, y: 0 });
  // The town streets run into the baked land, so its heights are read once before anything is built.
  if (ctx.land && ctx.town.length) try {
    joinTown(ctx); const baked = [[ctx.krr, new URL('./krr/', import.meta.url)], [ctx.ksr?.land, ctx.ksr?.files], ...ctx.oss.map(q => [q.land, q.files])].filter(q => q[0]);
    const felt = await Promise.all(baked.map(async ([set, files]) => { const b = await (await fetch(new URL('ground.bin', files))).arrayBuffer(), B = set.info.bounds, n = B.w * B.h; const heights = new Int16Array(b, n * 2, n); set.setGrids(heights, null); return { set, felt: heights }; })); levelTown(ctx, felt); for (const [set] of baked) set.setGrids(null, null);
  } catch (e) { errors.push('town heights: ' + e); console.error('The heights where the town streets meet the baked land could not be read', e); }
  ctx.route = joinRoads(ctx.spine, ctx.krr);
  const atmosphere = createAtmosphere(ctx), effects = ctx.effects = createEffects(ctx, atmosphere);
  const loading = document.getElementById('loading'), bar = loading?.querySelector('b'), times = window.__times = {};
  // Lets the browser draw the progress before the next long step. The timer covers hidden tabs, where frames stop.
  const breathe = () => new Promise(done => { const t = setTimeout(done, 60); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); done(); })); });
  for (const [i, name] of MODULES.entries()) {
    if (only && !only.includes(name)) continue;
    if (bar) bar.style.transform = `scaleX(${(i + .3) / (MODULES.length + 1)})`; await breathe(); const began = performance.now();
    if (name === 'player') { ctx.flush(); effects.finish(); } // the player compiles the shaders, so everything else has to stand by then
    try { await (await import(`./${name}.mjs`)).build(ctx); } catch (e) { errors.push(`${name}: ${e.stack || e}`); console.error(name, e); }
    times[name] = Math.round(performance.now() - began);
  }
  ctx.flush(); effects.finish(); effects.upgrade();
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
  const cam = nums('cam'), look = nums('look');
  // On KRR Road s is below -30, and y counts from the ground there.
  const spot = ([s, u = 0, y = 0]) => { if (s > -30 || !ctx.krr) return ctx.spine.at(s, u, y); const f = ctx.krr.frame(s), x = f.x + f.nx * u, z = f.z + f.nz * u; return new THREE.Vector3(x, y + ctx.krr.ground(x, z), z); };
  if (cam) { camera.position.copy(spot(cam)); camera.lookAt(spot(look || [cam[0] + 40, cam[1], cam[2]])); }
  // Draw everything near the start once now. stream.mjs sends the rest little by little during the drive.
  if (bar) bar.style.transform = 'scaleX(.95)'; await breathe();
  // The browser builds shaders side by side as long as nobody asks for one of them, so wait until all are ready.
  const asked = performance.now(), slow = asked + 90000; effects.compile(); const made = renderer.info.programs.length;
  if (renderer.extensions.has('KHR_parallel_shader_compile')) while (performance.now() < slow && renderer.info.programs.some(p => !p.isReady())) await new Promise(r => setTimeout(r, 40));
  times.shaders = Math.round(performance.now() - asked);
  const stream = ctx.stream = createStream(ctx); stream.update(true);
  const culled = []; scene.traverseVisible(o => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
  const sent = performance.now(), target = effects.post.target; target.scissorTest = true; target.scissor.set(0, 0, 1, 1); renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(null); target.scissorTest = false; target.scissor.set(0, 0, target.width, target.height);
  for (const o of culled) o.frustumCulled = true; times.send = Math.round(performance.now() - sent); times.programs = [made, renderer.info.programs.length];
  const focus = { x: 0, z: 0, s: 0 }; let last = performance.now(), frames = 0;
  function tick(now) {
    const dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now; // a frame can be stamped earlier than the end of loading
    for (const f of ctx.updaters) f(dt, now / 1000, ctx.player);
    focus.x = camera.position.x; focus.z = camera.position.z; focus.s = ctx.spine.locate(focus.x, focus.z).s;
    stream.update();
    effects.update(dt, now / 1000); atmosphere.update();
    effects.render();
    if (++frames === 5) { times.total = Math.round(performance.now()); window.__ready = true; if (loading) loading.hidden = true; document.documentElement.dataset.ready = 'true'; }
    requestAnimationFrame(tick);
  }
  renderer.domElement.addEventListener('webglcontextlost', () => { errors.push('graphics context lost'); const text = loading?.querySelector('span'); if (text) { loading.hidden = false; text.textContent = 'The graphics card stopped. Reload the page to go on.'; } });
  requestAnimationFrame(tick);
  window.__mg = { ctx, renderer, scene, camera, THREE };
}
boot().catch(e => { errors.push(String(e.stack || e)); console.error(e); window.__ready = true; const text = document.querySelector('#loading span'); if (text) text.textContent = 'The street could not be loaded. Reload the page to try again.'; });
