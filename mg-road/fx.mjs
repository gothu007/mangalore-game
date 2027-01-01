// What every lit surface of the level shares: fine relief for plain paint and plaster, rain, street light at night, lit windows and signs.
import * as THREE from '../vendor/three.module.js';

// One object for all materials. night and wet go from 0 to 1. lightMap holds the street light around the camera, seen from above.
export const FX = { uNight: { value: 0 }, uWet: { value: 0 }, uTime: { value: 0 }, uFloor: { value: 0 }, uLightMap: { value: null }, uLightBox: { value: new THREE.Vector3(0, 0, 320) },
  uLamps: { value: Array.from({ length: 20 }, () => new THREE.Vector4()) }, uLampC: { value: Array.from({ length: 20 }, () => new THREE.Vector3()) }, uLampN: { value: 0 } };
// Marks a material whose picture gives its own light after dark, such as a sign.
export const glowing = (material, strength = 1) => { material.userData.glow = strength; return material; };

// Keeps the lamps and vehicle lights around the camera in the list that wet ground mirrors: 12 lamp heads, 8 vehicles.
export function wetLights(ctx) {
  const at = FX.uLamps.value, tint = FX.uLampC.value, best = Array.from({ length: 20 }, () => ({ d: 0, o: null })); let heads = [], known = -1;
  const nearest = (list, from, n, x, z, reach, skip) => { // the n nearest, in order, without making new objects
    let k = 0; for (const o of list) {
      if (skip && skip(o)) continue; const ox = o.x ?? o[0], oz = o.z ?? o[2], d = (ox - x) ** 2 + (oz - z) ** 2; if (d > reach * reach || (k === n && d >= best[from + n - 1].d)) continue;
      let i = Math.min(k, n - 1); const last = best[from + i]; for (; i > 0 && best[from + i - 1].d > d; i--) best[from + i] = best[from + i - 1]; best[from + i] = last; last.d = d; last.o = o; if (k < n) k++;
    } return k;
  }, idle = c => c.parked || c.taken;
  return () => {
    if (FX.uWet.value < .01 || FX.uNight.value < .01) { FX.uLampN.value = 0; return; }
    if (known !== (ctx.lamps?.length || 0)) { known = ctx.lamps?.length || 0; heads = (ctx.lamps || []).flatMap(l => l.old ? [] : l.heads); }
    const e = ctx.camera.matrixWorld.elements, p = ctx.camera.position, x = p.x - e[8] * 25, z = p.z - e[10] * 25; let n = 0;
    const a = nearest(heads, 0, 12, x, z, 110), edge = a === 12 ? Math.sqrt(best[11].d) : 110;
    for (let i = 0; i < a; i++) { const h = best[i].o, fade = Math.min(1, (edge - Math.sqrt(best[i].d)) / (edge * .25)); at[n].set(h[0], h[1], h[2], 150 * fade); tint[n++].set(1, .68, .36); }
    const b = nearest(ctx.traffic || [], 12, 8, x, z, 90, idle), far = b === 8 ? Math.sqrt(best[19].d) : 90;
    for (let i = 12; i < 12 + b; i++) {
      const c = best[i].o, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), dx = p.x - c.x, dz = p.z - c.z, l = Math.hypot(dx, dz) || 1, face = (dx * fx + dz * fz) / l, k = (c.length || 4) / 2 * Math.sign(face), fade = Math.min(1, (far - Math.sqrt(best[i].d)) / (far * .25));
      at[n].set(c.x + fx * k, (c.y ?? ctx.groundAt?.(c.x, c.z) ?? 0) + .75, c.z + fz * k, (face > 0 ? 26 * face * face : 9) * fade); face > 0 ? tint[n++].set(1, .92, .78) : tint[n++].set(1, .05, .03);
    }
    FX.uLampN.value = n;
  };
}

const HEAD = `
uniform float uNight,uWet,uTime,uFloor; uniform sampler2D uLightMap; uniform vec3 uLightBox; uniform vec4 uLamps[20]; uniform vec3 uLampC[20]; uniform int uLampN; varying vec3 vFx; float fxSky=1.,fxGleam=1.;
float fxH(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float fxN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(fxH(i),fxH(i+vec2(1,0)),f.x),mix(fxH(i+vec2(0,1)),fxH(i+vec2(1,1)),f.x),f.y);}
// Slope of the rings that drops leave, along x and z.
vec2 fxRipple(vec2 p,float t){vec2 c=floor(p),f=fract(p)-.5;float h=fxH(c),k=fract(t*1.1+h);vec2 v=f-(vec2(fxH(c+7.),fxH(c+13.))-.5)*.2;float d=length(v),r=d-k*.3;return v/max(d,.01)*cos(r*46.)*smoothstep(.1,0.,abs(r))*(1.-k);}
// A room behind glass, traced from the pane. p: place on the wall in metres, d: direction of view (along, up, into the wall), on: share of rooms with light.
vec3 fxRoom(vec2 p,vec3 d,vec2 size,float seed,float on){
  vec2 id=floor(p/size),f=p-id*size; float h=fxH(id+seed),b=fxH(id+seed+31.),q=fxH(id+seed+57.); if(h>on) return vec3(0.);
  d.z=max(d.z,.08); vec2 s=vec2(d.x<0.?-1.:1.,d.y<0.?-1.:1.); vec2 e=(mix(vec2(0.),size,step(0.,s))-f)/(s*max(abs(d.xy),1e-4)); float back=3.+3.*q,k=min(back/d.z,min(e.x,e.y)); vec3 hit=vec3(f,0.)+d*k;
  float up=hit.y/size.y,tone=.16+.3*up,fine=1.-smoothstep(.12,.5,max(fwidth(p.x),fwidth(p.y)));
  if(k==e.y) tone=d.y>0.?.42+2.6*fine*step(abs(fract(hit.x/1.6)-.5),.3)*step(abs(fract(hit.z/1.5)-.5),.12)+.4*(1.-fine):.12;
  else if(k<back/d.z) tone*=.8; else { float shelf=step(up,.3+.35*fxH(vec2(floor(hit.x*1.4),seed+h*9.))); tone*=1.-.5*shelf*fine; }
  tone*=1./(1.+hit.z*.12); float drop=b>.55?(b-.5)*1.7*size.y:0.; if(size.y-f.y<drop) tone=.3+.1*fine*sin(f.y*70.); // a blind let down from the top
  vec2 side=min(f,size-f); tone*=mix(.35,1.,smoothstep(0.,.35,min(side.x,side.y)));
  return tone*(.45+.9*fxH(id+seed+71.))*mix(vec3(1.,.74,.44),vec3(.82,.93,1.),step(.38,q));
}
`;
// kind: '' normal, 'atlas' the sheet of windows, shops and signs, 'glass' window panes, 'sign' its own picture, 'tail' painted lamps.
const body = ({ kind, relief, glow, standard }) => `
{
  vec3 fxUp=inverseTransformDirection(normal,viewMatrix); float fxFar=length(vViewPosition),level_=0.,pool=0.;
  ${relief ? `if(fxFar<45.){ // relief of brushed paint and plaster
    vec2 q=abs(fxUp.y)>.7?vFx.xz:vec2(vFx.x*.8+vFx.z*.8,vFx.y); float dot_=max(length(dFdx(q)),length(dFdy(q))),n=.5+(fxN(q*9.)-.5)*.6*(1.-smoothstep(.2,.7,dot_*9.))+(fxN(q*31.)-.5)*.4*(1.-smoothstep(.2,.7,dot_*31.)),b=fxN(q*1.3)*.65+fxN(q*.37)*.35,fade=1.-smoothstep(18.,45.,fxFar);
    vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition),r1=cross(dy,normal),r2=cross(normal,dx); float det=dot(dx,r1),hx=dFdx(n)*.005,hy=dFdy(n)*.005;
    normal=normalize(mix(normal,normalize(abs(det)*normal-sign(det)*(hx*r1+hy*r2)),fade*.8));
    diffuseColor.rgb*=mix(1.,.86+.22*b+.12*(n-.5),fade); roughnessFactor=clamp(roughnessFactor*(.8+.2*b+.24*n),.05,1.); }` : ''}
  ${standard ? `if(uWet>.001){ // a film of water everywhere, still pools in the low places
    vec2 w=vFx.xz; float flat_=smoothstep(.55,.95,fxUp.y),soak=smoothstep(.2,.7,roughnessFactor),low=fxN(w*.17)*.5+fxN(w*.53+9.)*.32+fxN(w*2.1)*.18,soft=.018+fxFar*.0009;
    float run=uWet*mix(.2+.5*smoothstep(.4,.72,fxN(vec2((w.x+w.y)*2.3,vFx.y*.22))),1.,flat_); pool=smoothstep(.555-soft,.555+soft,low)*flat_*uWet; level_=flat_*uWet;
    diffuseColor.rgb*=mix(1.,.36,run*soak)*mix(1.,.45,pool*soak); roughnessFactor=mix(roughnessFactor,min(roughnessFactor,mix(.34-.14*smoothstep(.4,.54,low),.045,pool)),run);
    if(flat_>.01){ float close=1.-smoothstep(9.,28.,fxFar); vec2 g=vec2(0.); if(close>0.) g=(fxRipple(w*2.3,uTime)+fxRipple(w*3.9+5.,uTime*1.2)*.6)*.13*close; g+=(vec2(fxN(w*2.6+uTime*.7),fxN(w*2.6+31.-uTime*.6))-.5)*.03*close;
      vec3 still=normalize((viewMatrix*vec4(normalize(vec3(-g.x,1.,-g.y)),0.)).xyz); normal=normalize(mix(normal,still,flat_*uWet*mix(.55,.97,pool)));
      // What stands beside the road hides the low sky in the mirror.
      vec3 r=reflect(normalize(vFx-cameraPosition),inverseTransformDirection(normal,viewMatrix)); float l=max(length(r.xz),.03); vec2 q=w+r.xz/l*17.; float tall=1.+9.*fxN(q*.11)*fxN(q*.05+3.); fxSky=mix(1.,mix(.3,1.,smoothstep(-.8,.8,r.y/l*17.-tall))*mix(.95,1.7,pool)*mix(1.,.62,smoothstep(8.,45.,fxFar)),level_); }
    fxGleam=1.-.93*uWet; }` : ''}
  if(uNight>.001){
    vec2 at=(vFx.xz-uLightBox.xy)/uLightBox.z+.5; vec3 lit=vec3(0.);
    if(at.x>0.&&at.y>0.&&at.x<1.&&at.y<1.){ float up=vFx.y-uFloor,edge=smoothstep(0.,.08,min(min(at.x,1.-at.x),min(at.y,1.-at.y))); lit=texture2D(uLightMap,vec2(at.x,1.-at.y)).rgb*edge*(1.-smoothstep(5.,11.,up))*mix(.34,1.,smoothstep(-.1,.9,fxUp.y)); }
    vec3 give=diffuseColor.rgb*lit;
    ${standard ? `{ vec3 v=normalize(vViewPosition); float sheen=pow(1.-saturate(dot(normal,v)),4.)*(1.-roughnessFactor); give+=lit*sheen*.35*(1.-level_); }
    if(level_>.01&&uLampN>0){ // lamps and headlights mirrored in the wet ground, drawn out towards the eye
      vec3 v=normalize(cameraPosition-vFx),n=inverseTransformDirection(normal,viewMatrix),sum=vec3(0.); float a=max(roughnessFactor*roughnessFactor,.012),a2=a*a,nv=max(dot(n,v),.02);
      for(int i=0;i<20;i++){ if(i>=uLampN) break; vec3 l=uLamps[i].xyz-vFx; float far2=dot(l,l),power=uLamps[i].w/far2; l*=inversesqrt(far2); float nl=dot(n,l); if(power<.002||nl<=0.) continue;
        vec3 h=normalize(l+v); float nh=saturate(dot(n,h)),k=nh*nh*(a2-1.)+1.,f=.025+.975*pow(1.-saturate(dot(v,h)),5.); sum+=uLampC[i]*min(4.,power*nl*f*a2/(3.1416*k*k)*.5/mix(2.*nl*nv,nl+nv,a)); }
      give+=sum*level_; }` : ''}
    ${kind === 'atlas' || kind === 'glass' ? `vec3 face=normalize(vec3(fxUp.x,0.,fxUp.z)+1e-5),along=vec3(face.z,0.,-face.x),eye=normalize(vFx-cameraPosition),into=vec3(dot(eye,along),eye.y,-dot(eye,face));` : ''}
    ${kind === 'atlas' ? `{ // whole numbers in uv.x tell one quad from the next; e counts picture dots from the top left
      float seed=floor(vMapUv.x),s=fxH(vec2(seed*1.37+3.,11.)),s2=fxH(vec2(seed*2.11+5.,23.)),pane=1.-smoothstep(.14,.3,texture2D(roughnessMap,vRoughnessMapUv).g); vec2 e=vec2(fract(vMapUv.x),1.-vMapUv.y)*4096.; vec3 lampC=mix(vec3(1.,.68,.36),vec3(.82,.93,1.),step(.6,s2)),own=diffuseColor.rgb;
      if(e.x>=2048.){ // boards: lit from behind, by lamps on arms above, or dark
        bool small=e.y>=3520.; vec2 f=small?fract(vec2(e.x,e.y-3520.)/vec2(512.,288.)):fract(vec2(e.x,e.y)/vec2(1024.,160.)); float share=small?.3:.52,spots=pow(.5+.5*cos(f.x*6.2832*(small?2.:4.)+3.1416),2.);
        give+=own*(s<share?vec3((.95+.75*s2)*(.78+.3*sin(f.y*3.1416))):s<share+.26?vec3(1.,.84,.6)*(.12+1.5*spots*exp(-f.y*1.5)):vec3(.025)); }
      else if(e.y<512.){ // windows of homes: a lamp in the room, a curtain or not
        vec2 f=fract(e/256.); if(s>.6) give+=pane*lampC*(.3+.8*s2)*(.12+2.*own)*mix(1.15,.4,smoothstep(.1,1.,f.y))*(s2>.45&&f.x<.2+.5*fract(s*7.)?1.5:.85); }
      else if(e.y<1024.){ float x=fract(e.x/170.67); if(e.x>=1024.&&s>.16) give+=own*pane*mix(vec3(1.,.8,.56),vec3(1.,.95,.88),s2)*(2.2+2.6*exp(-pow((x-.5)*3.2,2.))*(1.-fract(e.y/512.)*.6)); }
      else if(e.y<2048.){ vec2 f=fract(e/512.); if(s>.1) give+=own*mix(vec3(1.,.86,.64),vec3(.88,.96,1.),step(.4,s2))*(1.5+2.4*exp(-f.y*1.6))*(1.+3.*step(f.y,.066)*step(.05,f.y)*step(abs(f.x-.5),.27)); }
      else if(e.y<2560.){ vec2 f=fract(e/512.); if(e.x<1536.) give+=pane*fxRoom(vec2(f.x*3.999,(1.-f.y)*3.5),into,vec2(2.,3.501),seed,.2); else if(e.y<2304.) give+=pane*fxRoom(vec2(f.x*4.99,2.75-f.y*3.8),into,vec2(5.,3.),seed,.3); }
      else if(e.y<3072.){ vec2 id=floor(e/256.); float t=fxH(id+seed*3.1); if(t>.66) give+=pane*mix(vec3(1.,.7,.4),vec3(.84,.94,1.),step(.86,t))*(.25+.7*fxH(id+seed+9.))*mix(1.1,.55,fract(e.y/256.)); } }` : ''}
    ${kind === 'glass' ? `if(abs(fxUp.y)<.5){ float shop=1.-smoothstep(3.6,4.4,vFx.y-uFloor); give+=fxRoom(vec2(dot(vFx,along)+400.,vFx.y+40.),into,vec2(3.2,3.4),floor(face.x*3.+.5)*5.,mix(.2,.85,shop))*mix(.8,1.25,shop); }` : ''}
    ${kind === 'sign' ? `give+=diffuseColor.rgb*${glow.toFixed(2)}*1.4;` : ''}
    ${kind === 'tail' ? 'give+=vColor.rgb*vColor.rgb*1.6;' : ''}
    totalEmissiveRadiance+=give*uNight;
  }
}`;

// Adds all of that to a material. What the material already does to its shader stays.
export function enrich(m) {
  if (m.userData.fx || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial)) return m;
  const standard = !!m.isMeshStandardMaterial, own = m.customProgramCacheKey(), before = m.onBeforeCompile, vehicle = own === 'mg-vehicle', { glow = 0, still = false, atlas = false, tail = false } = m.userData;
  const kind = atlas ? 'atlas' : tail ? 'tail' : glow ? 'sign' : standard && !vehicle && !still && !m.roughnessMap && m.roughness <= .3 && !m.normalMap ? 'glass' : '';
  const relief = standard && !vehicle && !still && !m.normalMap && !m.roughnessMap && m.roughness > .5 && !m.transparent && kind !== 'sign', code = body({ kind, relief, glow, standard }), key = 'fx' + [kind, relief, glow, standard].join() + '|' + own;
  m.onBeforeCompile = function (s, renderer) {
    before.call(this, s, renderer); Object.assign(s.uniforms, FX);
    s.vertexShader = 'varying vec3 vFx;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n{vec4 q=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nq=instanceMatrix*q;\n#endif\nvFx=(modelMatrix*q).xyz;}');
    if (standard) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', 'radiance*=fxSky; reflectedLight.directSpecular*=fxGleam;\n#include <lights_fragment_end>');
    s.fragmentShader = s.fragmentShader.replace('void main() {', HEAD + 'void main() {').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + code);
  };
  m.customProgramCacheKey = () => key; m.userData.fx = true; m.needsUpdate = true; return m;
}
