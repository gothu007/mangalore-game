// Everything that moves in the air or shines: street light, headlights, rain, dust, smoke, leaves, birds, grass, water. Also the choice of time and weather.
import { THREE } from './core.mjs';
import { FX, enrich } from './fx.mjs';
import { createPost } from './post.mjs';
import { LOOKS } from './atmosphere.mjs';
import { floorAt } from './fxkit.mjs';
import { buildPosts, buildLight } from './streetlight.mjs';
import { buildDust, buildRain, buildBirds } from './air.mjs';
import { buildGrass } from './grass.mjs';
import { buildWater } from './water.mjs';
import { buildFestival } from './festival.mjs';

const TIMES = Object.keys(LOOKS), plain = THREE.Object3D.prototype.updateMatrixWorld;
// Places of everything that shows, as three.js works them out, but without the thousands of hidden pieces of the map. A piece gets its place in the frame that shows it.
function settle(o, force) {
  if (!o.visible) { if (force) o.matrixWorldNeedsUpdate = true; return; } if (o.updateMatrixWorld !== plain) { o.updateMatrixWorld(force); return; } if (o.matrixAutoUpdate) o.updateMatrix();
  if (o.matrixWorldNeedsUpdate || force) { if (o.matrixWorldAutoUpdate) { if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); else o.matrixWorld.copy(o.matrix); } o.matrixWorldNeedsUpdate = false; force = true; }
  const { children } = o; for (let i = 0; i < children.length; i++) settle(children[i], force);
}

export function createEffects(ctx, atmosphere) {
  const { scene, camera, renderer } = ctx, post = createPost(renderer), state = { time: 'day', rain: false, festive: true }, systems = [];
  ctx.lamps ||= []; // { x, z, y: ground, heads: [[x, y, z], …] }, filled by the modules that build lamp posts
  const api = {
    post, state, atmosphere,
    // Before the first picture: every material gets the shared shader, and the systems that need the finished street are built.
    finish() { if (api.done) return; api.done = true; systems.push(...[buildPosts, buildLight, buildFestival, buildDust, buildRain, buildBirds, buildGrass, buildWater].map(f => f(ctx, api)).filter(Boolean)); api.upgrade(); api.set(state); },
    upgrade() { scene.traverse(o => { for (const m of [].concat(o.material || [])) enrich(m); }); },
    // Shaders depend on where the picture goes, so they are built for the picture's own buffer.
    compile() { api.upgrade(); renderer.setRenderTarget(post.target); renderer.compile(scene, camera); renderer.setRenderTarget(null); },
    set(next) { Object.assign(state, next); atmosphere.set(state.time, state.rain); post.glow = state.time === 'night' ? .16 : state.time === 'evening' ? .13 : .07; post.cut = state.time === 'night' ? .9 : 1.5; for (const f of api.listeners) f(state); },
    listeners: [],
    nextTime() { api.set({ time: TIMES[(TIMES.indexOf(state.time) + 1) % TIMES.length] }); }, toggleRain() { api.set({ rain: !state.rain }); }, toggleLights() { api.set({ festive: !state.festive }); },
    update(dt, time) { FX.uTime.value = time % 3600; const p = ctx.player; if (p) { const by = floorAt(ctx, p.x, p.z) - FX.uFloor.value; FX.uFloor.value += by * Math.min(1, dt * 4 + (Math.abs(by) > 3 ? 1 : 0)); } for (const s of systems) s(dt, time, state); quality(dt); },
    // On a slow computer the shadows are drawn for every second picture only.
    render() { if (!renderer.shadowMap.autoUpdate) renderer.shadowMap.needsUpdate = turn = !turn; settle(scene, false); scene.matrixWorldAutoUpdate = false; post.render(scene, camera); scene.matrixWorldAutoUpdate = true; },
  };
  // Lowers the finish in steps when the computer cannot keep up, and never raises it again in the middle of a drive.
  let slow = 0, wait = 0, step = 0, turn = false; const params = new URLSearchParams(location.search), fixed = params.has('cam') || params.has('quality');
  const scale = k => { if (renderer.getPixelRatio() <= k) return true; renderer.setPixelRatio(k); renderer.setSize(innerWidth, innerHeight); };
  const steps = [() => { post.contact = false; }, () => scale(1), () => { atmosphere.sun.shadow.mapSize.set(2048, 2048); atmosphere.sun.shadow.map?.dispose(); atmosphere.sun.shadow.map = null; renderer.shadowMap.autoUpdate = false; }, () => { api.thin = true; post.bloom = false; }, () => scale(.8), () => scale(.65)];
  // Gives true when a step changes nothing on this screen.
  api.lower = () => { const none = step < steps.length && steps[step++](); api.step = step; return none; };
  for (let i = 0; i < Math.min(steps.length, +params.get('quality') || 0); i++) api.lower();
  // The first seconds after the start, a pause, a hidden tab or a change of light do not count: shaders and pictures are still being made ready.
  const rest = ms => { slow = 0; wait = Math.max(wait, performance.now() + ms); }; api.listeners.push(() => rest(3000)); document.addEventListener('visibilitychange', () => rest(4000));
  function quality(dt) { if (fixed) return; if (!ctx.drive?.running || document.hidden) return rest(4000); if (performance.now() < wait) return; slow = Math.max(0, slow + (dt > 1 / 25 ? 2 : dt > 1 / 38 ? 1 : -.7)); if (slow > 70) { rest(2500); while (api.lower()); } }
  const asked = params.get('time'); if (LOOKS[asked]) state.time = asked; if (params.has('rain')) state.rain = params.get('rain') !== '0'; if (params.has('lights')) state.festive = params.get('lights') !== '0';
  return api;
}
