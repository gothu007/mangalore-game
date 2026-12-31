// Keeps on the graphics card only what lies near the camera. The whole map needs about 1.4 GB of shapes and 2 GB of pictures, and a browser that asks for so much loses its graphics context.
// A piece is sent some way before it comes into view and released once it lies well behind. Its data stays in main memory as long as krr.mjs keeps it, so it can be sent again.
// Pieces: the 80 m groups of our own roads (ctx.chunks) and the single meshes of the imported land (ctx.krrMeshes: [mesh, x, z, reach, afar], later add and remove).
import { THREE } from './core.mjs';
import { filed, swaps } from './fetch.mjs';

const AHEAD = 90, BEHIND = 190, RATE = 1.2e5, URGENT = 3, JUMP = 60; // metres before and after the distance at which a piece shows; bytes sent for each millisecond that a frame takes, about 2 MB in a sixtieth of a second, and how many times as much when pieces should show already; a camera move that counts as a jump
const STRIP = 262144; // dots of a large drawn picture that go in one step
// From AFAR metres on, counted from the nearest edge, a mesh leaves out its small parts and a tree some of its leaves (afar: { lo, all, r }). A shadow does so sooner. SLACK keeps it from flickering at the border.
const AFAR = 130, SLACK = 12, DARK = 55;

const attributes = g => [...Object.values(g.attributes), g.index].filter(Boolean);
const bytes = m => attributes(m.geometry).reduce((n, a) => n + ((a.array || a.data?.array)?.byteLength || 0), 0) + (m.isInstancedMesh ? m.instanceMatrix.array.byteLength + (m.instanceColor?.array.byteLength || 0) : 0);
const pictures = mesh => { const out = new Set(); for (const m of [mesh.material, mesh.customDepthMaterial].flat()) if (m) for (const k in m) if (m[k]?.isTexture && !m[k].userData.lazy) out.add(m[k]); return out; }; // lazy ones come and go with the pieces of krr.mjs
const pixels = t => (t.image?.width || 0) * (t.image?.height || 0) * (t.generateMipmaps ? 5.33 : 4);

export function createStream(ctx) {
  const uses = new Map(), weight = new Map(), fresh = [], pieces = [], known = new Map(); let last = null, sent = 0, then = 0;
  const take = (thing, size) => { const n = uses.get(thing) || 0; uses.set(thing, n + 1); if (!n) { sent += size; weight.set(thing, size); } return n ? 0 : size; };
  const drop = thing => { const n = uses.get(thing) - 1; if (n) return uses.set(thing, n); uses.delete(thing); sent -= weight.get(thing); weight.delete(thing); thing.dispose(); };
  const draw = (m, n) => { if (m.isInstancedMesh) m.count = n; else m.geometry.drawRange.count = n; };
  const add = (root, x, z, reach, afar = null) => {
    const meshes = []; root.traverse(o => { if (o.isMesh || o.isPoints || o.isLine) meshes.push(o); }); if (!meshes.length) return;
    const p = { root, x, z, reach, afar, at: pieces.length, held: false, thin: false, near: 0, meshes: meshes.map(m => ({ m, g: m.geometry, size: bytes(m), culled: m.frustumCulled, art: [...pictures(m)] })) }; pieces.push(p); known.set(root, p);
    if (afar) { root.onBeforeShadow = () => { if (!p.thin && p.near > DARK) draw(root, afar.lo); }; root.onAfterShadow = () => { if (!p.thin) draw(root, afar.all); }; }
  };
  for (const g of ctx.chunks.values()) { const c = g.userData.at ||= ctx.spine.at(g.userData.s); add(g, c.x, c.z, 420); }
  for (const [m, x, z, reach, afar] of ctx.krrMeshes || []) add(m, x, z, reach + 40, afar); ctx.krrMeshes = [];
  // What stands outside the pieces, such as vehicles, is always there, and so are the shapes and pictures it shares with them.
  const inside = new Set(pieces.flatMap(p => p.meshes.map(q => q.m))); ctx.scene.traverse(o => { if (!o.geometry || inside.has(o)) return; take(o.geometry, 0); for (const t of pictures(o)) take(t, 0); });
  // Groups out of sight need no new places in the world.
  for (const g of ctx.chunks.values()) { const move = g.updateMatrixWorld; g.updateMatrixWorld = function (force) { if (this.visible) move.call(this, force); }; }

  const hold = p => { let n = 0; p.held = true; for (const q of p.meshes) { n += take(q.g, q.size); for (const t of q.art) n += take(t, pixels(t)); q.m.frustumCulled = false; fresh.push(q); } return n; };
  // During a drive the pictures and shapes of a piece go one after the other. Until its turn a mesh is on no layer, so nothing draws it. busy: pictures that are only partly there.
  let files = new Map(); // drawn pictures as files, see filed()
  const jobs = [], busy = new Set(), R = ctx.renderer, gl = R.getContext(), form = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  const open = p => { p.held = true; for (const q of p.meshes) { q.mask = q.m.layers.mask; q.m.layers.mask = 0; take(q.g, q.size); for (const t of q.art) if (take(t, pixels(t))) jobs.push({ p, t }); jobs.push({ p, q }); } };
  const bare = q => { if (q.mask !== undefined) { q.m.layers.mask = q.mask; q.mask = undefined; } };
  const large = t => t.image instanceof HTMLCanvasElement && t.isTexture && t.flipY && !t.premultiplyAlpha && t.format === THREE.RGBAFormat && t.type === THREE.UnsignedByteType && !t.mipmaps.length && t.image.width * t.image.height > STRIP * 2;
  // One step of a job. Gives the bytes it sent, or null while it has to wait. j.done: nothing is left of it.
  const step = j => {
    if (j.q) { const { q } = j; if (q.art.some(t => busy.has(t))) return null; bare(q); q.m.frustumCulled = false; fresh.push(q); j.done = true; return q.size; }
    const { t } = j, file = files.get(t.image); if (!file || !large(t) || t.version !== t.userData.filed) { R.initTexture(t); j.done = true; return pixels(t); }
    const { width: w, height: h } = t.image; if (!j.rows) { j.rows = Math.floor(STRIP / w); j.from = j.asked = 0; j.strips = []; t.source.dataReady = false; R.initTexture(t); t.source.dataReady = true; j.id = R.properties.get(t).__webglTexture; j.version = t.version; busy.add(t); createImageBitmap(file, { ...form, imageOrientation: 'flipY' }).then(b => { j.whole = b; if (j.gone) b.close(); }, () => { j.failed = true; }); return 0; }
    while (j.whole && j.asked < h && j.strips.length < 6) { const at = { y: j.asked, n: Math.min(j.rows, h - j.asked) }; j.asked += at.n; j.strips.push(at); createImageBitmap(j.whole, 0, at.y, w, at.n, form).then(b => { at.b = b; if (j.gone) b.close(); }, () => { j.failed = true; }); }
    if (j.failed || t.version !== j.version || R.properties.get(t).__webglTexture !== j.id) { quit(j); t.needsUpdate = true; R.initTexture(t); j.done = true; return pixels(t); } // drawn anew by its owner, or not to be cut: all of it at once
    const s = j.strips[0]; if (!s?.b) return null; j.strips.shift(); R.state.bindTexture(gl.TEXTURE_2D, j.id); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, s.y, gl.RGBA, gl.UNSIGNED_BYTE, s.b); s.b.close(); j.from += s.n;
    if (j.from >= h) { if (t.generateMipmaps) gl.generateMipmap(gl.TEXTURE_2D); busy.delete(t); j.whole.close(); j.done = true; } return w * s.n * 4;
  };
  const quit = j => { j.gone = true; if (j.t) busy.delete(j.t); j.whole?.close(); j.strips?.forEach(s => s.b?.close()); };
  const release = p => { p.held = false; for (const q of p.meshes) { bare(q); drop(q.g); for (const t of q.art) drop(t); if (q.m.isInstancedMesh) q.m.dispose(); }
    for (let i = jobs.length - 1; i >= 0; i--) { const j = jobs[i]; if (j.q ? j.p === p : !uses.has(j.t)) { quit(j); jobs.splice(i, 1); } } }; // a picture that another piece waits for stays in the line
  const api = {
    // While the loading page still shows.
    async prepare() { const list = [...new Set(pieces.flatMap(p => p.meshes.flatMap(q => q.art)))].filter(t => weight.get(t) !== 0 && large(t)); for (const t of list) t.userData.filed = t.version; files = await filed([...new Set(list.map(t => t.image))]); },
    get held() { return sent + swaps.bytes; }, pieces,
    // A piece of the imported land that was built during the game, and one that is taken down.
    add(mesh, x, z, reach, afar) { mesh.visible = false; add(mesh, x, z, reach + 40, afar); },
    remove(mesh) { const p = known.get(mesh); if (!p) return; known.delete(mesh); if (p.held) release(p); const end = pieces.pop(); if (end !== p) { pieces[p.at] = end; end.at = p.at; } },
    // Called before every picture. A new piece is drawn once even if it lies out of view: that sends it.
    update(all = false) {
      for (const q of fresh) q.m.frustumCulled = q.culled; fresh.length = 0;
      const now = performance.now(), took = Math.min(100, now - (then || now - 16)); then = now;
      const { x, z } = ctx.camera.position, jump = all || !last || Math.hypot(x - last.x, z - last.z) > JUMP, wanted = []; last = { x, z };
      for (const p of pieces) {
        const d = p.far = Math.hypot(p.x - x, p.z - z) - p.reach; if (p.held && d > BEHIND) release(p); else if (!p.held && d < AHEAD) wanted.push(p); p.root.visible = p.held && d < 0;
        if (p.afar && p.held) { p.near = d + p.reach - p.afar.r; const thin = p.near > AFAR + (p.thin ? -SLACK : 0); if (thin !== p.thin) { p.thin = thin; draw(p.root, thin ? p.afar.lo : p.afar.all); } }
      }
      wanted.sort((a, b) => a.far - b.far);
      if (jump) { while (jobs.length) { const j = jobs[0]; if (j.t) { quit(j); j.t.needsUpdate = true; } else { bare(j.q); j.q.m.frustumCulled = false; fresh.push(j.q); } jobs.shift(); } for (const p of wanted) if (p.far <= 0 || all) { hold(p); p.root.visible = true; } return; }
      let left = RATE * took * (jobs.some(j => j.p?.far < 0) || wanted[0]?.far < 0 ? URGENT : 1), i = 0;
      while (left > 0) {
        if (!jobs.length) { if (i === wanted.length) break; open(wanted[i++]); if (!jobs.length) continue; }
        const j = jobs[0], n = step(j); if (n === null) break; left -= n; if (j.done) jobs.shift(); if (j.q) j.p.root.visible = true; // drawn once even beyond its distance
      }
    },
  };
  return api;
}
