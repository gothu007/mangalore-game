// Crash physics shared by the player and the traffic. No three.js in here, so node can test it (tools/test-physics.mjs).
// A body is { kind, x, z, yaw, vx, vz, yawRate, length, width }. Forward is (sin yaw, cos yaw); a growing yaw turns left, towards +x at yaw 0.
// Units: metres, seconds, kilograms, radians.

export const G = 9.81;

// Three weight classes. push: how much of a shove the class shows on top of plain momentum. wreckAt / flipAt: change of speed (m/s) from one blow
// that ends the drive, and that turns the body over. grip: deceleration of a body that slides out of control, m/s².
export const CLASSES = {
  small: { label: 'Small', wreckAt: 5, flipAt: 7, spinEase: 1.6, grip: 5.2 },
  medium: { label: 'Medium', wreckAt: 12, flipAt: 17, spinEase: 2.2, grip: 6.4 },
  heavy: { label: 'Heavy', wreckAt: 17, flipAt: 26, spinEase: 3.2, grip: 6.8 },
};
// Mass with people or load. fall: the rider comes off instead of the body rolling over with the driver inside.
export const VEHICLES = {
  scooter: { cls: 'small', mass: 180, fall: true }, motorbike: { cls: 'small', mass: 230, fall: true },
  auto: { cls: 'small', mass: 620 }, autoElectric: { cls: 'small', mass: 600 },
  hatchback: { cls: 'medium', mass: 1050 }, sedan: { cls: 'medium', mass: 1350 }, suv: { cls: 'medium', mass: 1950 },
  minitruck: { cls: 'heavy', mass: 3200 }, bus: { cls: 'heavy', mass: 11500 },
};
const FALLBACK = { cls: 'medium', mass: 1200 };
export const specOf = kind => VEHICLES[kind] || FALLBACK;
export const classOf = kind => CLASSES[specOf(kind).cls];
const inertia = b => specOf(b.kind).mass * (b.length ** 2 + b.width ** 2) / 12;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Speed of the point (px, pz) of a body.
export const pointSpeed = (b, px, pz) => { const w = b.yawRate || 0; return [(b.vx || 0) + w * (pz - b.z), (b.vz || 0) - w * (px - b.x)]; };

// One blow between a and b at (px, pz). n points from b to a. b = null stands for a wall, a kerb or anything else that never moves.
// bounce: 0 is a dead stop against each other. Changes the speeds and turning of both and returns { closing, dva, dvb } in m/s, or null if they part already.
export function collide(a, b, nx, nz, px, pz, { bounce = .12, rub = .35 } = {}) {
  const [ax, az] = pointSpeed(a, px, pz), [bx, bz] = b ? pointSpeed(b, px, pz) : [0, 0], rx = ax - bx, rz = az - bz, closing = -(rx * nx + rz * nz);
  if (closing <= 0) return null;
  const parts = [[a, 1], ...(b ? [[b, -1]] : [])], arm = (q, dx, dz) => (pz - q.z) * dx - (px - q.x) * dz;
  const soft = (dx, dz) => parts.reduce((n, [q]) => n + 1 / specOf(q.kind).mass + arm(q, dx, dz) ** 2 / inertia(q), 0);
  const tx = -nz, tz = nx, slide = rx * tx + rz * tz, jn = (1 + bounce) * closing / soft(nx, nz), jt = clamp(-slide / soft(tx, tz), -rub * jn, rub * jn);
  const jx = nx * jn + tx * jt, jz = nz * jn + tz * jt, out = { closing, dva: 0, dvb: 0 };
  for (const [q, sign] of parts) {
    const m = specOf(q.kind).mass, dx = sign * jx / m, dz = sign * jz / m;
    q.vx = (q.vx || 0) + dx; q.vz = (q.vz || 0) + dz; q.yawRate = clamp((q.yawRate || 0) + sign * arm(q, jx, jz) / inertia(q), -7, 7);
    out[q === a ? 'dva' : 'dvb'] = Math.hypot(dx, dz);
  }
  return out;
}

// What one blow does to a vehicle: 'none' (a touch), 'bump' (goes on, shaken), 'spin' (loses control), 'wreck' (drives no more), 'flip' (turns over, or the rider falls).
export function outcome(kind, dv) {
  const c = classOf(kind); return dv < .8 ? 'none' : dv >= c.flipAt ? 'flip' : dv >= c.wreckAt ? 'wreck' : dv >= c.wreckAt * .5 ? 'spin' : 'bump';
}

// Moves a body that slides without a driver. Tyres roll easily forwards and scrub sideways. Returns true while it still moves.
export function slideFree(b, dt, { rolling = false } = {}) {
  const c = classOf(b.kind), fx = Math.sin(b.yaw), fz = Math.cos(b.yaw); let v = b.vx * fx + b.vz * fz, side = b.vx * fz - b.vz * fx;
  const less = (n, by) => Math.sign(n) * Math.max(0, Math.abs(n) - by * dt); v = less(v, rolling ? 1.6 : c.grip * .55); side = less(side, c.grip);
  b.vx = fx * v + fz * side; b.vz = fz * v - fx * side; b.yawRate = less((b.yawRate || 0) * Math.exp(-c.spinEase * dt), .4);
  b.x += b.vx * dt; b.z += b.vz * dt; b.yaw += b.yawRate * dt;
  return Math.hypot(b.vx, b.vz) > .05 || Math.abs(b.yawRate) > .02;
}

// Turning over. tip = { angle, rate, to } with angle the roll in radians and to the resting roll (a quarter turn, or a half for a hard blow).
export const startTip = (side, dv, kind) => ({ angle: 0, rate: Math.sign(side || 1) * clamp(dv * .32, 1.6, 5), to: Math.sign(side || 1) * (specOf(kind).fall ? 1.35 : dv > classOf(kind).flipAt * 1.5 ? Math.PI : Math.PI / 2) });
export function stepTip(tip, dt) {
  if (tip.done) return false; const s = Math.sign(tip.to); tip.rate += s * (Math.abs(tip.angle) < .5 ? 1.5 : 7) * dt; tip.angle += tip.rate * dt;
  if (tip.angle * s >= Math.abs(tip.to)) { tip.angle = tip.to; if (Math.abs(tip.rate) < 1.2) { tip.rate = 0; tip.done = true; } else tip.rate *= -.22; }
  return !tip.done;
}
