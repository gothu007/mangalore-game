// Sky, sun or moon, haze and the light that comes back from them, for day, evening and night, dry or in rain.
import { THREE } from './core.mjs';
import { FX } from './fx.mjs';

// Colours are linear. dir points at the sun (at night, the moon).
export const LOOKS = {
  day: { dir: [-.42, .8, .43], sun: '#fff1da', power: 4.4, low: [.60, .74, .88], high: [.10, .28, .66], glow: [1, .88, .68], disc: 14, cloud: [1.02, 1.01, .99], fog: [.62, .71, .79], near: 60, far: 620, top: '#ebe8df', bottom: '#a3917a', fill: 1.3, env: .6, exposure: 1, night: 0, stars: 0 },
  evening: { dir: [-.88, .2, .3], sun: '#ffa862', power: 3.5, low: [.98, .56, .32], high: [.15, .23, .46], glow: [1, .52, .22], disc: 12, cloud: [1.08, .62, .42], fog: [.66, .45, .34], near: 50, far: 580, top: '#b3b2c4', bottom: '#86705f', fill: 1.05, env: .6, exposure: 1.04, night: .5, stars: .12 },
  night: { dir: [.45, .72, -.4], sun: '#a9c0ea', power: .5, low: [.030, .036, .054], high: [.004, .008, .021], glow: [.5, .62, .85], disc: 2.6, cloud: [.036, .041, .055], fog: [.024, .028, .040], near: 50, far: 520, top: '#4a5670', bottom: '#3d352c', fill: .62, env: 1, exposure: 1.15, night: 1, stars: 1 },
};

// Haze that builds up early and evenly, so the far edge of the ground melts into the sky. Shadows fade out before the shadow picture ends.
const chunk = (name, from, to) => { const s = THREE.ShaderChunk[name]; if (s.includes(from)) THREE.ShaderChunk[name] = s.replace(from, to); else if (!s.includes(to)) console.warn('atmosphere: shader part changed: ' + name); };
chunk('fog_fragment', 'float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );', 'float fogFactor = clamp( ( vFogDepth - fogNear ) / ( fogFar - fogNear ), 0., 1. ); fogFactor *= 1.6 - .6 * fogFactor;');
chunk('shadowmap_pars_fragment', 'return mix( 1.0, shadow, shadowIntensity );', 'vec2 edge = abs( shadowCoord.xy - .5 ) * 2.; return mix( 1.0, shadow, shadowIntensity * ( 1. - smoothstep( .8, .99, max( max( edge.x, edge.y ), shadowCoord.z ) ) ) );');

export function createAtmosphere(ctx) {
  const { scene, renderer } = ctx;
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const v3 = () => ({ value: new THREE.Vector3() }), U = { sun: v3(), low: v3(), high: v3(), glow: v3(), cloudC: v3(), fogC: v3(), disc: { value: 6 }, stars: { value: 0 }, rain: { value: 0 }, time: FX.uTime, grey: { value: 0 } }, sunDir = U.sun.value;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: U,
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}',
    fragmentShader: `varying vec3 d;uniform vec3 sun,low,high,glow,cloudC,fogC;uniform float grey,disc,stars,rain,time;
      float h(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      const mat2 T=mat2(1.62,1.21,-1.21,1.62);
      float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=T*p+7.;a*=.5;}return v;}
      float rough(vec2 p){float v=.047,a=.5;for(int i=0;i<3;i++){v+=a*n(p);p=T*p+7.;a*=.5;}return v;}
      // Few bright stars, many faint ones, each a little warmer or colder. A star is never smaller than a pixel, only fainter.
      vec3 field(vec2 g,float px,float few){vec2 i=floor(g),q=vec2(h(i+3.),h(i+71.));float k=h(i+19.);if(k>few)return vec3(0.);
        float m=h(i+143.),r=.028+.03*m*m*m,w=max(r,px),l=length(fract(g)-.2-.6*q);return mix(vec3(1.,.8,.6),vec3(.68,.8,1.),q.y)*exp(-l*l/(w*w))*r*r/(w*w)*(.1+2.4*pow(m,7.))*(.82+.18*sin(time*(2.+3.*q.x)+k*900.));}
      void main(){vec3 v=normalize(d);float y=max(v.y,0.);
        float s=max(dot(v,sun),0.);vec3 c=mix(low,high,pow(y,.55));float clear=1.-rain,moon=step(.5,stars);
        c+=glow*(smoothstep(.99984,.9999,s)*disc*(1.-moon)+pow(s,900.)*disc*mix(.3,.05,moon)+pow(s,12.)*.16*min(1.,disc*.1))*clear;
        if(stars>0.&&y>.02){vec3 a=abs(v);vec2 f=a.y>max(a.x,a.z)?v.xz/a.y:a.x>a.z?v.zy/a.x+4.:v.xy/a.z+9.;float px=length(fwidth(v))*.62;
          vec3 many=field(f*38.,px*38.,.3)+field(f*83.+31.,px*83.,.42)*.45;
          if(moon>.5){vec3 e=normalize(cross(sun,vec3(0.,1.,0.)));vec2 q=vec2(dot(v,e),dot(v,cross(e,sun)))/.0145;float r=length(q),in_=(1.-smoothstep(1.-px*70.,1.,r))*step(0.,dot(v,sun));
            float sea=smoothstep(.42,.66,rough(q*1.5+vec2(5.3,2.1))),spot=n(q*7.+3.);vec3 face=vec3(1.,.97,.9)*(1.-.42*sea)*(.88+.2*spot)*(.62+.38*sqrt(max(0.,1.-r*r)))*mix(.1,1.,smoothstep(-.95,-.35,q.x*.86+q.y*.3));
            many*=1.-in_;c+=face*disc*in_*clear;}
          c+=many*stars*clear*smoothstep(.02,.3,y);}
        vec2 p=v.xz/(y+.14)*.9+time*.0035,q=p+.42*vec2(n(p*1.6+4.),n(p*1.6+21.));float f=fbm(q),k=smoothstep(mix(.5,.12,rain),mix(.72,.6,rain),f)*smoothstep(.01,.16,y);
        // A cloud is bright where it thins out toward the sun, and grey where more of it lies in between.
        if(k>.002){float lit=clamp(.62+(f-rough(q+normalize(sun.xz)*.2))*mix(3.2,1.6,rain),0.,1.);
          vec3 shade=mix(cloudC*.68+high*.12,cloudC*1.04,lit)*mix(1.,.86,k*k)+glow*pow(s,10.)*(1.-k)*.6*min(1.,disc*.1)*clear;
          c=mix(c,shade*mix(1.,.62+.3*(f-.5),rain),k*mix(.86,.96,rain));}
        c=mix(c,fogC,v.y<=0.?1.:exp(-v.y*mix(15.,9.,rain)));
        c=mix(c,vec3(dot(c,vec3(.3,.59,.11)))*vec3(1.02,1.,.97),grey);gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  sky.frustumCulled = false; sky.renderOrder = 900; /* after everything solid, so only open sky is worked out */ sky.name = 'sky'; scene.add(sky);
  const envScene = new THREE.Scene(), dome = new THREE.Mesh(sky.geometry, sky.material), ground = new THREE.Mesh(new THREE.CircleGeometry(900, 24), new THREE.MeshBasicMaterial({ color: '#8f8778' })); ground.rotation.x = -Math.PI / 2; ground.position.y = -8; envScene.add(dome, ground);
  scene.fog = new THREE.Fog('#c3d2de', 90, 620); const hemi = new THREE.HemisphereLight('#dde3e6', '#8d7a62', .85), sun = new THREE.DirectionalLight('#fff0d6', 4.2); scene.add(hemi, sun, sun.target);
  // The shadow picture covers 200 m, most of it in front of the camera.
  const SIZE = Math.min(4096, renderer.capabilities.maxTextureSize), HALF = 100; sun.castShadow = true; sun.shadow.mapSize.set(SIZE, SIZE);
  Object.assign(sun.shadow.camera, { left: -HALF, right: HALF, top: HALF, bottom: -HALF, near: 10, far: 420 }); sun.shadow.bias = -.00015; sun.shadow.normalBias = .06;
  const env = new Map(), ahead = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), at = new THREE.Vector3(); let look = null;
  const api = {
    sunDir, sky, sun, uniforms: U, get look() { return look; },
    set(name, rain) {
      const L = look = LOOKS[name], k = rain ? 1 : 0, grey = (a, t) => { const g = a[0] * .3 + a[1] * .59 + a[2] * .11; return a.map(q => q + (g - q) * t); };
      sunDir.set(...L.dir).normalize(); U.low.value.set(...grey(L.low, k * .75)).multiplyScalar(1 - k * .3); U.high.value.set(...grey(L.high, k * .6)); U.glow.value.set(...L.glow); U.cloudC.value.set(...grey(L.cloud, k * .7)); U.disc.value = L.disc; U.stars.value = L.stars; U.rain.value = k;
      sun.color.set(L.sun); sun.intensity = L.power * (1 - k * .8); hemi.color.set(L.top); hemi.groundColor.set(L.bottom); hemi.intensity = L.fill * (1 + k * .12);
      const fog = grey(L.fog, k * .7).map(q => q * (1 - k * .32)); scene.fog.color.setRGB(...fog); U.fogC.value.set(...fog); scene.fog.near = k ? 25 : L.near; scene.fog.far = k ? 390 : L.far;
      renderer.toneMappingExposure = L.exposure * (1 + k * .14); FX.uNight.value = Math.min(1, L.night + k * (L.night ? .1 : 0)); FX.uWet.value = k;
      const key = name + k; if (!env.has(key)) { // the sky that lights the scene is greyer than the one you see: haze and bounced light keep shade close to neutral
        const pm = new THREE.PMREMGenerator(renderer); U.grey.value = .7; const disc = U.disc.value; U.disc.value = Math.min(disc, 6); ground.material.color.set('#8f8778').multiplyScalar(name === 'night' ? .03 : name === 'evening' ? .45 : 1); env.set(key, pm.fromScene(envScene, 0, .1, 1500).texture); U.grey.value = 0; U.disc.value = disc; pm.dispose(); }
      scene.environment = env.get(key); scene.environmentIntensity = L.env * (1 + k * .3);
    },
    update() {
      const cam = ctx.camera; sky.position.copy(cam.position); cam.getWorldDirection(ahead); ahead.y = 0; ahead.normalize();
      // Moves in whole dots of the shadow picture, so shadows do not shimmer.
      right.set(0, 1, 0).cross(sunDir).normalize(); up.copy(sunDir).cross(right); at.copy(cam.position).addScaledVector(ahead, HALF * .62); at.y = FX.uFloor.value;
      const size = sun.shadow.mapSize.x, q = 2 * HALF / size; sun.shadow.normalBias = .06 * SIZE / size; const a = Math.round(at.dot(right) / q) * q, b = Math.round(at.dot(up) / q) * q, c = at.dot(sunDir); at.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(sunDir, c);
      sun.target.position.copy(at); sun.position.copy(at).addScaledVector(sunDir, 210);
    },
  };
  api.set('day', false); return api;
}
