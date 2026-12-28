// The picture is first drawn with its full range of light, then gets contact shadow, bloom, tone curve and grading.
import { THREE } from './core.mjs';

const VERT = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
export function createPost(renderer) {
  const HF = THREE.HalfFloatType, size = new THREE.Vector2(), make = (w, h, o) => new THREE.WebGLRenderTarget(w, h, { type: HF, depthBuffer: false, ...o }), LEVELS = 5;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false;
  const pass = (fragmentShader, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const down = pass(`varying vec2 vUv;uniform sampler2D map;uniform vec2 px;uniform float cut;
    vec3 g(vec2 o){vec3 c=min(texture2D(map,vUv+o*px).rgb,vec3(24.));if(cut>0.){float b=max(c.r,max(c.g,c.b));c*=smoothstep(cut,cut*2.2,b);c/=1.+b*.06;}return c;}
    void main(){gl_FragColor=vec4(g(vec2(0))*.25+(g(vec2(-1,-1))+g(vec2(1,-1))+g(vec2(-1,1))+g(vec2(1,1)))*.125+(g(vec2(-2,0))+g(vec2(2,0))+g(vec2(0,-2))+g(vec2(0,2)))*.0625,1.);}`, { map: null, px: new THREE.Vector2(), cut: 0 });
  const upward = pass(`varying vec2 vUv;uniform sampler2D map;uniform vec2 px;uniform float gain;
    void main(){vec3 c=texture2D(map,vUv).rgb*4.;for(int i=0;i<4;i++){vec2 o=i==0?vec2(1,0):i==1?vec2(-1,0):i==2?vec2(0,1):vec2(0,-1);c+=texture2D(map,vUv+o*px).rgb*2.;}
    c+=texture2D(map,vUv+px).rgb+texture2D(map,vUv-px).rgb+texture2D(map,vUv+px*vec2(1,-1)).rgb+texture2D(map,vUv+px*vec2(-1,1)).rgb;gl_FragColor=vec4(c/16.*gain,1.);}`, { map: null, px: new THREE.Vector2(), gain: 1 }, { blending: THREE.AdditiveBlending, transparent: true });
  // Contact shadow from the depth of the picture: how much of the space just above a point is taken by something else.
  const contact = pass(`varying vec2 vUv;uniform sampler2D depth;uniform mat4 inv;uniform vec2 px;uniform float scale;
    vec3 at(vec2 u){float z=textureLod(depth,u,0.).r*2.-1.;return vec3((u*2.-1.)*vec2(inv[0][0],inv[1][1]),-1.)/(inv[2][3]*z+inv[3][3]);}
    void main(){float z=texture2D(depth,vUv).r;vec3 p=at(vUv);if(z>=1.||-p.z>80.){gl_FragColor=vec4(1.,90.,0.,1.);return;}
      vec3 a=at(vUv+vec2(px.x,0.))-p,b=p-at(vUv-vec2(px.x,0.)),c=at(vUv+vec2(0.,px.y))-p,e=p-at(vUv-vec2(0.,px.y));
      vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(e.z)?c:e));float r=1.1,dark=0.,turn=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832;
      float reach=min(r*scale/-p.z,.16);for(int i=0;i<8;i++){float k=(float(i)+.6)/8.,t=turn+float(i)*2.39996;vec2 o=vec2(cos(t)*px.x/px.y,sin(t))*k*reach;vec3 v=at(vUv+o)-p;float l=length(v);dark+=max(0.,dot(v,n)-.025+p.z*.0009)/(l+.01)*smoothstep(r,r*.3,l);}
      gl_FragColor=vec4(mix(clamp(1.-dark*.28,.32,1.),1.,smoothstep(35.,80.,-p.z)),-p.z,0.,1.);}`, { depth: null, inv: new THREE.Matrix4(), px: new THREE.Vector2(), scale: 1 });
  const soften = pass(`varying vec2 vUv;uniform sampler2D map;uniform vec2 px;void main(){vec2 c=texture2D(map,vUv).rg;float s=0.,w=0.;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec2 q=textureLod(map,vUv+vec2(i,j)*1.4*px,0.).rg;float k=exp(-abs(q.g-c.g)*4./(1.+c.g*.12));s+=q.r*k;w+=k;}gl_FragColor=vec4(s/w,c.g,0.,1.);}`, { map: null, px: new THREE.Vector2() });
  const last = pass(`varying vec2 vUv;uniform sampler2D map,bloom,shade;uniform float glow,useShade,time;
    void main(){vec3 c=min(texture2D(map,vUv).rgb,vec3(60.));if(useShade>.5)c*=mix(vec3(.05,.035,.03)+.95*texture2D(shade,vUv).r,vec3(1.),smoothstep(.7,2.6,max(c.r,max(c.g,c.b))));
      c+=texture2D(bloom,vUv).rgb*glow;vec2 q=vUv-.5;c*=1.-dot(q,q)*.34;gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      vec3 g=gl_FragColor.rgb;float l=dot(g,vec3(.2126,.7152,.0722));g=mix(vec3(l),g,1.07);gl_FragColor.rgb=max(g,0.);
      #include <colorspace_fragment>
      gl_FragColor.rgb+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;}`, { map: null, bloom: null, shade: null, glow: .1, useShade: 1, time: 0 }, { toneMapped: true });
  let target = null, chain = [], ao = null, aoSoft = null, w = 0, h = 0;
  const draw = (material, to, clear = true) => { quad.material = material; renderer.setRenderTarget(to); const auto = renderer.autoClear; renderer.autoClear = clear; renderer.render(quad, flat); renderer.autoClear = auto; };
  const api = {
    bloom: true, contact: true, glow: .1, cut: 1.3,
    get target() { api.fit(); return target; },
    fit() {
      renderer.getDrawingBufferSize(size); if (size.x === w && size.y === h) return; w = Math.max(2, size.x); h = Math.max(2, size.y); for (const t of [target, ao, aoSoft, ...chain]) t?.dispose();
      target = make(w, h, { depthBuffer: true, samples: 4, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); const a = Math.ceil(w / 2), b = Math.ceil(h / 2); ao = make(a, b); aoSoft = make(a, b); chain = Array.from({ length: LEVELS }, (_, i) => make(Math.max(2, w >> i + 1), Math.max(2, h >> i + 1)));
    },
    render(scene, camera) {
      api.fit(); renderer.setRenderTarget(target); renderer.render(scene, camera); const calls = { ...renderer.info.render };
      if (api.contact) { const U = contact.uniforms; U.depth.value = target.depthTexture; U.inv.value.copy(camera.projectionMatrixInverse); U.px.value.set(1 / w, 1 / h); U.scale.value = camera.projectionMatrix.elements[5] / 2; draw(contact, ao); soften.uniforms.map.value = ao.texture; soften.uniforms.px.value.set(2 / w, 2 / h); draw(soften, aoSoft); }
      if (api.bloom) {
        let from = target; chain.forEach((t, i) => { down.uniforms.map.value = from.texture; down.uniforms.px.value.set(1 / from.width, 1 / from.height); down.uniforms.cut.value = i ? 0 : api.cut > 1.2 ? api.cut * 2 : api.cut; /* sunlit white walls reach about 2.5 */ draw(down, t); from = t; });
        for (let i = LEVELS - 1; i > 0; i--) { upward.uniforms.map.value = chain[i].texture; upward.uniforms.px.value.set(1 / chain[i].width, 1 / chain[i].height); draw(upward, chain[i - 1], false); }
      }
      const U = last.uniforms; U.map.value = target.texture; U.bloom.value = chain[0].texture; U.glow.value = api.bloom ? api.glow : 0; U.shade.value = aoSoft.texture; U.useShade.value = api.contact ? 1 : 0; draw(last, null); api.calls = calls;
    },
  };
  return api;
}
