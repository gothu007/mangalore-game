// What lies beyond the drivable streets: hills and the far tree line round the whole view, and the Gurupura river with its boats west of State Bank.
import { THREE, rng } from './core.mjs';
import { FX } from './fx.mjs';
import { FOGGY, shader } from './fxkit.mjs';
import { model } from './streetlife.mjs';

// The far edge moves with the camera, so it needs one mesh only. Hills stand to the east; the sea side in the west stays flat.
function skyline(ctx) {
  const ring = new THREE.CylinderGeometry(1000, 1000, 190, 96, 1, true), U = { uNight: FX.uNight, tint: { value: ctx.scene.fog.color }, wet: FX.uWet };
  const m = new THREE.Mesh(ring, new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false, uniforms: U, vertexShader: 'varying vec3 p;void main(){p=position;p.y+=88.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 p;uniform vec3 tint;uniform float uNight,wet;
      float h(float n){return fract(sin(n*127.1)*43758.5453);}float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h(i),h(i+1.),f);}
      float loopN(float a,float k){float x=(a/6.28318+.5)*k,i=floor(x),f=x-i;f=f*f*(3.-2.*f);return mix(h(mod(i,k)),h(mod(i+1.,k)),f);}
      void main(){float a=atan(p.z,p.x),east=.5+.5*cos(a),e=fwidth(p.y)*.8;
        float hill=east*east*(18.+34.*loopN(a,11.)+12.*loopN(a+1.,31.))+3.*loopN(a,140.),tree=5.+7.*loopN(a,90.)+7.*loopN(a+2.,310.)*loopN(a,37.)+3.*loopN(a,1300.);
        float A=smoothstep(hill+e,hill-e,p.y),B=smoothstep(tree+e,tree-e,p.y);if(max(A,B)<.01)discard;
        vec3 far=tint*vec3(.80,.87,.90),near=tint*vec3(.60,.72,.66);vec3 c=mix(far,near,B);c=mix(c,tint,clamp(.9-p.y/14.,0.,.9)*.8+wet*.6);
        vec2 g=vec2((a/6.28318+.5)*900.,p.y/2.4),i=floor(g),f=fract(g)-.5;float on=step(.90,h(i.x*7.3+i.y*131.))*smoothstep(.34,.1,length(f))*step(p.y,max(hill,tree)-1.)*step(1.,p.y);c+=on*uNight*vec3(1.,.72,.4)*.5*(1.-wet*.7);
        gl_FragColor=vec4(c,max(A,B));}` }));
  m.frustumCulled = false; m.renderOrder = -.5; m.name = 'far edge'; ctx.scene.add(m); return m;
}

// The bank is an estimate: it follows the west side of the mapped Fishing Port area, because the river itself is not in the map data.
const BANK = [[-700, 1900], [-737, 2100], [-790, 2380], [-840, 2700], [-885, 3000], [-880, 3155], [-900, 3500]], WEST = -2100, WATER = .32;
function river(ctx, look) {
  const pos = [], bank = [], group = new THREE.Group(), r = rng(77); group.name = 'river';
  for (let i = 1; i < BANK.length; i++) { const [ax, az] = BANK[i - 1], [bx, bz] = BANK[i]; for (const [x0, x1, k0, k1] of [[0, -14, 0, 1], [-14, WEST, 1, 1]]) { const at = (x, z, o) => [o === WEST ? WEST : x + o, WATER, z]; const q = [at(ax, az, x0), at(ax, az, x1), at(bx, bz, x1), at(bx, bz, x0)], k = [k0, k1, k1, k0]; for (const j of [0, 2, 1, 0, 3, 2]) { pos.push(...q[j]); bank.push(k[j]); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('bank', new THREE.Float32BufferAttribute(bank, 1));
  const water = new THREE.Mesh(g, shader({ side: THREE.DoubleSide, vertexShader: `attribute float bank;varying float k;varying vec3 w;${FOGGY.v} void main(){k=bank;w=position;vec4 mvPosition=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;${FOGGY.V}}`,
    fragmentShader: `varying float k;varying vec3 w;uniform float uTime,uWet;uniform vec3 sun,low,high,glow;${FOGGY.f}
      float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float wave(vec2 p,float px){float t=uTime;return n(p*.35+t*vec2(.12,.3))*.09+n(mat2(.8,.6,-.6,.8)*p*1.1-t*vec2(.3,.45))*.035*smoothstep(1.2,.2,px)+n(p*3.1+t*vec2(.8,-.5))*.012*smoothstep(.4,.08,px);}
      void main(){vec3 v=normalize(cameraPosition-w);vec2 p=w.xz;float px=length(fwidth(p)),e=.12,a=wave(p,px);vec3 N=normalize(vec3((a-wave(p+vec2(e,0.),px))/e,1.,(a-wave(p+vec2(0.,e),px))/e)),r=reflect(-v,N);r.y=abs(r.y);
        float f=.02+.98*pow(1.-max(dot(N,v),0.),5.);vec3 l=low+high;vec3 deep=mix(vec3(.07,.075,.05),vec3(.03,.055,.05),k)*dot(l,vec3(.33))*1.3,c=mix(deep,mix(low,high,pow(r.y,.55)),f)+glow*pow(max(dot(r,sun),0.),260.)*3.*(1.-uWet);
        gl_FragColor=vec4(c,smoothstep(0.,.25,k));${FOGGY.F}}` }, { uTime: FX.uTime, uWet: FX.uWet, sun: look.sun, low: look.low, high: look.high, glow: look.glow })); group.add(water);
  // Wooden trawlers moored in rows, as at the Old Port.
  const boat = model(({ add, box, rod }) => {
    const hull = new THREE.CylinderGeometry(1, .72, 1, 14, 1).toNonIndexed(), P = hull.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), bow = Math.max(0, z); P.setXYZ(i, x * 2.1 * (1 - bow * .35), y * 1.7 + .5 + bow * bow * .7, z * 6.6); } hull.computeVertexNormals(); add(hull, '#1f6f8f'); const rim = new THREE.TorusGeometry(1, .035, 5, 28).rotateX(Math.PI / 2), Q = rim.attributes.position; for (let i = 0; i < Q.count; i++) { const z = Q.getZ(i), bow = Math.max(0, z); Q.setXYZ(i, Q.getX(i) * 2.1 * (1 - bow * .35), 1.38 + Q.getY(i) + bow * bow * .7, z * 6.6); } add(rim, '#d2682a');
    box(2.3, 1.9, 2.8, '#e8e2d0', 0, 2.3, -2.9); box(2.7, .12, 3.3, '#c04a30', 0, 3.3, -2.9); for (const x of [-.6, 0, .6]) box(.4, .55, .03, '#26333a', x, 2.6, -1.49); rod(.07, 6, '#8a6a42', 0, 4.2, .4); rod(.05, 4.5, '#8a6a42', 0, 4.6, 2, .9); rod(.012, 8, '#333', 0, 4.6, 3.1, -.75); box(1.5, .5, 1.8, '#2f7a4f', 0, 1.6, 2);
  }), paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, side: THREE.DoubleSide }), boats = new THREE.InstancedMesh(boat, paint, 34), d = new THREE.Object3D(), tint = new THREE.Color();
  for (let i = 0; i < 34; i++) { const z = 1990 + i * 38 + r() * 14; let j = 1; while (j < BANK.length - 1 && BANK[j][1] < z) j++; const [ax, az] = BANK[j - 1], [bx, bz] = BANK[j], x = ax + (bx - ax) * (z - az) / (bz - az); d.position.set(x - 11 - r() * 12, WATER, z); d.rotation.set(0, Math.PI / 2 + (r() - .5) * .5, (r() - .5) * .05); d.scale.setScalar(.8 + r() * .5); d.updateMatrix(); boats.setMatrixAt(i, d.matrix); boats.setColorAt(i, tint.setHSL(r(), .25, .75 + r() * .2)); }
  boats.computeBoundingSphere(); group.add(boats); ctx.scene.add(group); return group;
}

export function build(ctx) {
  const edge = skyline(ctx), far = ctx.effects && ctx.more.length ? river(ctx, ctx.effects.atmosphere.uniforms) : null;
  ctx.updaters.push(() => { const c = ctx.camera.position; edge.position.set(c.x, FX.uFloor.value + 88, c.z); if (far) far.visible = c.x < 0 && c.z > 1400; });
}
