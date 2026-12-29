// Keeps on the graphics card only what lies near the camera. The whole map needs about 1.4 GB of shapes and 2 GB of pictures, and a browser that asks for so much loses its graphics context.
// A piece is sent some way before it comes into view and released once it lies well behind. Its data stays in main memory, so it can be sent again.
// Pieces: the 32 m groups of our own roads (ctx.chunks) and the single meshes of the imported land (ctx.krrMeshes: [mesh, x, z, reach]).
const AHEAD = 90, BEHIND = 190, PER_FRAME = 5e6, JUMP = 60; // metres before and after the distance at which a piece shows; bytes sent in one frame; a camera move that counts as a jump

const attributes = g => [...Object.values(g.attributes), g.index].filter(Boolean);
const bytes = g => attributes(g).reduce((n, a) => n + ((a.array || a.data?.array)?.byteLength || 0), 0);
const pictures = mesh => { const out = new Set(); for (const m of [mesh.material, mesh.customDepthMaterial].flat()) if (m) for (const k in m) if (m[k]?.isTexture) out.add(m[k]); return out; };
const pixels = t => (t.image?.width || 0) * (t.image?.height || 0) * (t.generateMipmaps ? 5.33 : 4);

export function createStream(ctx) {
  const uses = new Map(), weight = new Map(), fresh = [], pieces = []; let last = null, sent = 0;
  const take = (thing, size) => { const n = uses.get(thing) || 0; uses.set(thing, n + 1); if (!n) { sent += size; weight.set(thing, size); } return n ? 0 : size; };
  const drop = thing => { const n = uses.get(thing) - 1; uses.set(thing, n); if (!n) { sent -= weight.get(thing); thing.dispose(); } };
  const add = (root, x, z, reach) => { const meshes = []; root.traverse(o => { if (o.isMesh || o.isPoints || o.isLine) meshes.push(o); }); if (meshes.length) pieces.push({ root, x, z, reach, held: false, meshes: meshes.map(m => ({ m, g: m.geometry, size: bytes(m.geometry), culled: m.frustumCulled, art: [...pictures(m)] })) }); };
  for (const g of ctx.chunks.values()) { const c = g.userData.at ||= ctx.spine.at(g.userData.s); add(g, c.x, c.z, 420); }
  for (const [m, x, z, reach] of ctx.krrMeshes || []) add(m, x, z, reach + 40);
  // What stands outside the pieces, such as vehicles, is always there, and so are the shapes and pictures it shares with them.
  const inside = new Set(pieces.flatMap(p => p.meshes.map(q => q.m))); ctx.scene.traverse(o => { if (!o.geometry || inside.has(o)) return; take(o.geometry, 0); for (const t of pictures(o)) take(t, 0); });

  const hold = p => { let n = 0; p.held = true; for (const q of p.meshes) { n += take(q.g, q.size); for (const t of q.art) n += take(t, pixels(t)); q.m.frustumCulled = false; fresh.push(q); } return n; };
  const release = p => { p.held = false; for (const q of p.meshes) { drop(q.g); for (const t of q.art) drop(t); if (q.m.isInstancedMesh) q.m.dispose(); } };
  const api = {
    get held() { return sent; }, pieces,
    // A piece of the imported land that was built during the game.
    add(mesh, x, z, reach) { mesh.visible = false; add(mesh, x, z, reach + 40); },
    // Called before every picture. A new piece is drawn once even if it lies out of view: that sends it.
    update(all = false) {
      for (const q of fresh) q.m.frustumCulled = q.culled; fresh.length = 0;
      const { x, z } = ctx.camera.position, jump = all || !last || Math.hypot(x - last.x, z - last.z) > JUMP, wanted = []; last = { x, z };
      for (const p of pieces) { const d = p.far = Math.hypot(p.x - x, p.z - z) - p.reach; if (p.held && d > BEHIND) release(p); else if (!p.held && d < AHEAD) wanted.push(p); p.root.visible = p.held && d < 0; }
      if (!wanted.length) return; wanted.sort((a, b) => a.far - b.far); let left = PER_FRAME;
      for (const p of wanted) { if (!jump && left <= 0) break; if (jump && p.far > 0 && !all) continue; left -= hold(p); p.root.visible = true; }
    },
  };
  return api;
}
