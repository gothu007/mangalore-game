// Small helpers the effects share.
import { THREE } from './core.mjs';

export const dummy = new THREE.Object3D(), clampN = (v, a, b) => Math.max(a, Math.min(b, v));
export const FOGGY = { v: '\n#include <fog_pars_vertex>\n', V: '\n#include <fog_vertex>\n', f: '\n#include <fog_pars_fragment>\n', F: '\n#include <fog_fragment>\n' };
export const shader = (o, uniforms = {}) => new THREE.ShaderMaterial({ fog: true, transparent: true, depthWrite: false, toneMapped: false, ...o, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms } });
// Height of the ground. The player brings the full answer; what is built before it asks the land and the roads themselves.
export const floorAt = (ctx, x, z) => (ctx.groundAt ? ctx.groundAt(x, z) : ctx.land?.covered(x, z) ? ctx.land.ground(x, z) : ctx.more?.find(r => r.level && r.holds(x, z))?.level) || 0;
// The ground round the camera as a leaning plane: height under the camera and the rise per metre along x and z.
export function groundPlane(ctx) {
  const plane = new THREE.Vector3(), R = 5; let x0 = 1e9, z0 = 1e9;
  const follow = dt => { const { x, z } = ctx.camera.position, a = floorAt(ctx, x + R, z), b = floorAt(ctx, x - R, z), c = floorAt(ctx, x, z + R), d = floorAt(ctx, x, z - R), lean = v => clampN(v / 2 / R, -.2, .2), y = Math.min(floorAt(ctx, x, z), (a + b + c + d) / 4 + .03), k = Math.hypot(x - x0, z - z0) > 6 ? 1 : Math.min(1, dt * 6); plane.x += (y - plane.x) * k; plane.y += (lean(a - b) - plane.y) * k; plane.z += (lean(c - d) - plane.z) * k; x0 = x; z0 = z; };
  return { plane, follow };
}
export function within(pts, x, z) { let hit = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [a, b] = pts[i], [c, d] = pts[j]; if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) hit = !hit; } return hit; }
export function nearLine(pts, x, z) { let best = 1e9; for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, t = clampN(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return best; }
