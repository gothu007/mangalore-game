// Navaratri lights on MG Road, after an evening walk filmed there: strings of warm bulbs from the lamp posts on the divider to poles at both kerbs,
// a coloured string up every pole, and curtains of small lights on some building fronts. The player can switch it all on and off at any time. By day the bulbs are faint.
import { THREE, hash } from './core.mjs';
import { FX } from './fx.mjs';
import { dummy, shader } from './fxkit.mjs';
import { postRoom } from './streetlight.mjs';
import { FACADES } from './buildings.mjs';

const WARM = [2.6, 1.55, .6], COOL = [1.7, 2.1, 2.6], POLES = [[2.6, .12, .08], [.1, 1.9, .35], [.16, .42, 2.9]], CURTAINS = [[.16, .4, 2.9], [2.3, 1.45, .45], [.16, .4, 2.9], [2.3, 1.45, .45], [2.4, .3, 1.5]];
const POLE = 6.7, OUT = 9.25, BULB = .85, SHIFT = [0, 3, -3, 6, -6, 9, -9];

export function buildFestival(ctx, api) {
  const { spine, scene, renderer } = ctx, at = (s, u) => { const p = spine.at(s, u); return [p.x, p.z]; };
  const posts = ctx.lamps.filter(l => l.heads.length === 2 && l.y === 0).map(l => spine.locate(l.x, l.z)).filter(q => Math.abs(q.u) < 1 && q.s > 0 && q.s < spine.length).map(q => q.s).sort((a, b) => a - b);
  if (posts.length < 2) return null;
  const bulbs = [], tints = [], wires = [], poles = [], bulb = (p, c, twinkle = 0) => { bulbs.push(...p); tints.push(...c, twinkle); };
  const string = (a, b, sag, tint) => {
    const n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / BULB)), on = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < n; i++) { wires.push(...on(i / n), ...on((i + 1) / n)); const p = on((i + .5) / n); p[1] -= .09; bulb(p, tint); }
  };
  for (let i = 1; i < posts.length; i++) {
    const from = posts[i - 1], to = posts[i]; if (to - from > 64) continue; const tint = i % 6 === 5 ? COOL : WARM;
    for (const side of [-1, 1]) {
      const s = SHIFT.map(e => (from + to) / 2 + e).find(s => !postRoom(ctx, ...at(s, side * OUT))); if (s === undefined) continue;
      const [x, z] = at(s, side * OUT), top = [x, POLE, z], [ax, az] = at(from, side * .3), [bx, bz] = at(to, side * .3);
      poles.push([x, z]); string([ax, 8.3, az], top, .75, tint); string(top, [bx, 8.3, bz], .75, tint);
      const c = POLES[(i + (side > 0 ? 1 : 0)) % 3]; for (let y = 1.5, k = 0; y < POLE - .1; y += .24, k++) bulb([x + Math.cos(k * 1.3) * .1, y, z + Math.sin(k * 1.3) * .1], c, 1 + k % 5);
    }
  }
  // Curtains hang from the roof edge over the upper floors, on about every third front that looks onto the road.
  FACADES.forEach(({ a, b, top, ground }, n) => {
    const m = spine.locate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (Math.abs(m.u) > 24 || m.s < 0 || m.s > spine.length || len < 7 || top - ground < 3 || hash(n, 11) > .38) return;
    let nx = (b[1] - a[1]) / len, nz = (a[0] - b[0]) / len; const f = spine.frame(m.s), cx = f.x - (a[0] + b[0]) / 2, cz = f.z - (a[1] + b[1]) / 2; if (nx * cx + nz * cz < 0) { nx = -nx; nz = -nz; } if ((nx * cx + nz * cz) / Math.hypot(cx, cz) < .6) return;
    const tint = CURTAINS[Math.floor(hash(n, 12) * CURTAINS.length)], count = Math.floor(len / .95), low = Math.max(ground + .4, top - 6.5);
    for (let i = 0; i <= count; i++) { const t = (i + .5) / (count + 1), x = a[0] + (b[0] - a[0]) * t + nx * .95, z = a[1] + (b[1] - a[1]) * t + nz * .95, end = low + hash(n * 97 + i, 13) * 1.2; for (let y = top + .1; y > end; y -= .5) bulb([x, y, z], tint, 1 + (i * 7 + Math.round(y * 2)) % 5); }
  });

  const pole = new THREE.CylinderGeometry(.035, .05, POLE + .15, 6).translate(0, (POLE + .15) / 2, 0), metal = new THREE.MeshStandardMaterial({ color: '#83827a', roughness: .7, metalness: .2 }), stand = new THREE.InstancedMesh(pole, metal, Math.max(1, poles.length));
  poles.forEach(([x, z], i) => { dummy.position.set(x, 0, z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); stand.setMatrixAt(i, dummy.matrix); }); stand.count = poles.length; stand.computeBoundingSphere(); scene.add(stand);
  const wire = new THREE.BufferGeometry(); wire.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)); const cord = new THREE.LineSegments(wire, new THREE.LineBasicMaterial({ color: '#23241f', transparent: true, opacity: .7 })); scene.add(cord);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(bulbs, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(tints, 4));
  // Far bulbs are smaller than a pixel, so they get dimmer instead of smaller.
  const shine = new THREE.Points(g, shader({ blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `attribute vec4 tint;varying vec3 c;uniform float uNight,uTime,tall;void main(){vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;float far=-v.z,px=.42*tall*projectionMatrix[1][1]/far,w=tint.w<.5?1.:.55+.45*step(.0,sin(uTime*2.4+tint.w*1.257));c=tint.rgb*w*(.3+.7*smoothstep(.0,.5,uNight))*min(1.,px*px/9.)*(1.-smoothstep(330.,520.,far));gl_PointSize=clamp(px,3.,46.);gl_Position.z-=.0004*gl_Position.w;}`,
    fragmentShader: 'varying vec3 c;void main(){vec2 p=gl_PointCoord-.5;float r=length(p)*2.,k=exp(-r*r*16.)*2.2+pow(max(0.,1.-r),3.)*.22;gl_FragColor=vec4(c*k,1.);}' }, { uNight: FX.uNight, uTime: FX.uTime, tall: { value: 720 } }));
  shine.frustumCulled = false; shine.renderOrder = 5; shine.name = 'festival'; scene.add(shine);
  return (dt, time, state) => { shine.visible = cord.visible = stand.visible = state.festive; shine.material.uniforms.tall.value = renderer.domElement.height / 2; };
}
