// Summer daylight. Keep the real terrain, paint, waterline, weather and collision geometry.
// A small static texture stores soft contact shade, shore depth and reflected silhouettes.
// All randomness is local to the renderer.
import * as T from 'three';
import { furnish } from './artkit.js';
import { scatter } from './wildflowers.js';

function field(t, level) {
  const n = 384, data = new Uint8Array(n * n * 4);
  const w = (t.nx - 1) * t.cell, d = (t.nz - 1) * t.cell;
  const area = new T.Vector4(t.x0, t.z0, 1 / w, 1 / d);
  const lakes = level.waters.filter(v => !v.tide);
  const shore = (x, z) => lakes.find(v => x > v.min[0] && x < v.max[0] && z > v.min[2] && z < v.max[2]);
  for (const lake of lakes) {
    const left = Math.max(0, Math.floor((lake.min[0] - t.x0) * n / w));
    const top = Math.max(0, Math.floor((lake.min[2] - t.z0) * n / d));
    for (let j = top; j < n && j < (lake.max[2] - t.z0) * n / d; j++) {
      for (let i = left; i < n && i < (lake.max[0] - t.x0) * n / w; i++) {
        const y = t.heightAt(t.x0 + (i + 0.5) * w / n, t.z0 + (j + 0.5) * d / n);
        data[4 * (j * n + i) + 1] = Math.max(0, Math.min(255, (lake.max[1] - y) * 340));
      }
    }
  }
  function shade(x, z, a, b, strength, channel = 0) {
    const u = (x - t.x0) * n / w, v = (z - t.z0) * n / d;
    const r = Math.max(1, a * n / w), s = Math.max(1, b * n / d);
    for (let j = Math.max(0, Math.floor(v - s)); j < Math.min(n, v + s); j++) {
      for (let i = Math.max(0, Math.floor(u - r)); i < Math.min(n, u + r); i++) {
        const k = (i + j * n) * 4 + channel;
        const f = Math.min(1, (1 - ((i - u) / r) ** 2 - ((j - v) / s) ** 2) * 2.6);
        data[k] = Math.max(data[k], 255 * strength * f);
      }
    }
  }
  for (const p of level.props) {
    const [x, , z] = p.at, [a, h, b] = p.size;
    if (p.kind === 'lantern') shade(x, z, 4.2, 4.2, 0.8, 3);
    shade(x, z, a * 0.73, b * 0.73, 0.72);
    shade(x - h * 0.46, z - h * 0.24, a * 0.84, b * 0.73, 0.79);
  }
  if (level.line?.guard?.at) {
    const [x, z] = level.line.guard.at;
    shade(x, z, 5.5, 5.5, 1, 3);
  }
  for (const r of level.rooms || []) {
    shade(r.at[0] - 1, r.at[2] - 0.81, r.w, r.d, 0.85);
  }
  for (const s of level.solids) {
    if (s.prop || s.shape === 'mesh' || s.fn) continue;
    const a = s.r || s.half?.[0], b = s.r || s.half?.[2], h = s.h || (s.half?.[1] * 2);
    if (!a || !b || !h) continue;
    const [x, , z] = s.at;
    shade(x, z, a + 0.48, b + 0.42, 0.84);
    for (let j = 1; j < 7; j++) shade(x - h * j * 0.086, z - h * j * 0.045, a + 0.15, b + 0.15, 0.68);
    shade(x, z, a + 0.26, b + 0.26, 1, 2);
  }
  const map = new T.DataTexture(data, n, n);
  map.magFilter = map.minFilter = T.LinearFilter; map.needsUpdate = true;
  return { map, area, shore, shade };
}

const vertex = `
  varying vec3 p, norm;
  #ifdef GROUND
    attribute vec2 trail;
    varying vec2 paint;
  #endif
  void main(){
    #ifdef GROUND
      paint=trail;
    #endif
    p=(modelMatrix*vec4(position,1.)).xyz;
    norm=normal;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`;
const common = `
  uniform float time;
  uniform sampler2D stamps;
  uniform vec4 area;
  uniform vec3 feet;
  varying vec3 p, norm;
  float hash(vec2 p) {
    vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z);
  }
  float noise2(vec2 p){
    vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
  }
  vec3 stamp(vec2 v){return texture2D(stamps,(v-area.xy)*area.zw).rgb;}
  vec3 haze(vec3 c,float d){
    #ifdef SNOW
      return mix(c,vec3(.49,.61,.83),smoothstep(14.,75.,d)*.76);
    #else
      return mix(c,vec3(.60,.823,.936),smoothstep(10.,75.,d)*.83);
    #endif
  }
`;
// Art-directed sRGB ramp in the display shader. World-space brush marks follow sloped paths.
const ground = common + `
  varying vec2 paint;
  #ifdef SHADOWS
  uniform highp sampler2DShadow depth;
  uniform mat4 sunlight;
  float projected(vec3 p){
    vec3 q=(sunlight*vec4(p,1.)).xyz;
    float edge=max(abs(q.x-.5),abs(q.y-.5));
    if(edge>.499 || q.z<0. || q.z>1.) return 0.;
    q.z-=.001;
    vec2 b=vec2(.00073,.00021);
    float shadow=texture(depth,q+vec3(b,0.))+texture(depth,q-vec3(b,0.))
      +texture(depth,q+vec3(-b.y,b.x,0.))+texture(depth,q+vec3(b.y,-b.x,0.));
    return (1.-.25*shadow)*(1.-smoothstep(.39,.49,edge));
  }
  #endif
  void main(){
    vec2 x=p.xz;
    float dist=distance(cameraPosition,p);
    float broad=noise2(x*.28);
    float dab=noise2(x*.86)*.5+noise2(x*2.7)*.32+noise2(x*7.)*.18;
    float flakes=noise2(x*vec2(11.,17.));
    vec3 grass=mix(vec3(.13,.48,.36),vec3(.61,.834,.325),smoothstep(.16,.91,broad*.48+dab*.6));
    grass+=.015*step(.58,dab)+.043*(flakes-.5);
    vec3 sand=mix(vec3(.78,.52,.32),vec3(1.,.86,.62),dab*.9+broad*.23);
    #ifdef SNOW
    grass=mix(vec3(.32,.47,.71),vec3(.81,.91,1.),broad*.36+dab*.66);
    grass+=step(.82,flakes)*.13;
    sand=mix(vec3(.19,.31,.59),vec3(.47,.72,.87),dab*.91+broad*.19);
    #endif
    float trail=smoothstep(.33,.68,paint.x+(dab-.5)*.96);
    vec3 c=mix(grass,sand+step(.8,flakes)*.07,trail);
    float steep=smoothstep(.19,.66,1.-normalize(norm).y);
    vec3 rock=mix(vec3(.145,.294,.44),vec3(.54,.69,.75),dab*.54+broad*.46);
    c=mix(c,rock,max(steep,paint.y));
    float sun=dot(normalize(norm),normalize(vec3(.52,1.,.37)));
    float cloud=noise2(x*.076+vec2(.017*time,1.8));
    float shadow=max(stamp(x+(dab-.5)*.32).r, (1.-smoothstep(.31,.55,cloud))*.65);
    #ifdef SHADOWS
    shadow=max(shadow,projected(p)*.94);
    #else
    vec2 a=x-feet.xz;
    float h=dot(a,vec2(-.88,-.48));
    float body=length(vec2(dot(a,vec2(.48,-.88))*2.8,(h-.41)*1.42));
    shadow=max(shadow,(1.-smoothstep(.58,1.,body))*.78*(1.-smoothstep(.11,.52,abs(p.y-feet.y))));
    #endif
    c*=mix(vec3(.8,.90,1.),vec3(1.09,1.04,1.),smoothstep(.22,.9,sun));
    c*=mix(vec3(1.),vec3(.39,.56,.84),shadow);
    float pool=texture2D(stamps,(x-area.xy)*area.zw).a;
    #ifdef SNOW
      c=mix(c,c*vec3(1.23,.94,.78)+vec3(.36,.19,.045),pool*.8);
      c+=vec3(.085,.12,.15)*smoothstep(.84,.96,flakes)*smoothstep(.28,.72,dab);
    #else
      c+=vec3(.078,.036,.004)*pool;
      c+=vec3(.042,.023,.004)*smoothstep(.57,.82,noise2(x*2.1))*(1.-shadow);
    #endif
    c=mix(c,vec3(.22,.46,.63)+dab*.15,smoothstep(28.,58.,dist)*.77);
    gl_FragColor=vec4(haze(c,dist),1.);
  }`;
const water = common + `
  void main(){
    vec3 eye=normalize(cameraPosition-p);
    vec2 uv=p.xz*vec2(.68,2.9);
    float wave=noise2(uv+vec2(time*.37,-time*.42));
    float small=noise2(uv*vec2(4.3,1.8)+vec2(-time*.46,time*.51));
    float depth=stamp(p.xz).g;
    float shoal=depth+wave*.094+small*.04;
    float rim=1.-smoothstep(.10,.19,shoal);
    rim+=.66*(1.-smoothstep(.008,.026,abs(shoal-.286-.035*sin(time*1.74))))*smoothstep(.28,.69,wave);
    vec3 c=mix(vec3(.43,.99,.84),vec3(.018,.48,.60),smoothstep(.05,.87,shoal));
    float fresnel=pow(1.-abs(eye.y),3.);
    c=mix(c,vec3(.35,.85,.95),fresnel*(.47+.57*wave));
    float forest=smoothstep(.0,.12,(.34+.08*noise2(vec2(eye.x*60.,3.)))-abs(eye.y)-.08*small);
    c=mix(c,vec3(.06,.39,.52),forest*.72);
    vec2 drift=vec2((small-.5)*.4,wave*.2);
    float reflection=stamp(p.xz-eye.xz*1.1+drift).b+stamp(p.xz-eye.xz*2.1+drift).b;
    c=mix(c,vec3(.02,.35,.44),min(.61,reflection*.52));
    c+=.11*(wave-.5)+.027*step(.57,small);
    float sparkle=smoothstep(.738,.86,wave*.49+small*.51);
    c=mix(c,vec3(.914,1.,1.),min(1.,rim+sparkle));
    gl_FragColor=vec4(haze(c,distance(cameraPosition,p)),.95);
  }`;
const sky = common + `
  void main(){
    vec3 dir=normalize(p-cameraPosition);
    vec2 uv=dir.xz/max(.07,dir.y+.034);
    vec3 c=mix(vec3(.89,.976,1.),vec3(.144,.555,.902),smoothstep(.01,.43,dir.y));
    uv.x+=time*.016;
    float a=noise2(uv*.84)*.58+noise2(uv*1.82)*.27+noise2(uv*4.4)*.11+noise2(uv*10.)*.04;
    vec3 clouds=mix(vec3(.78,.9,1.),vec3(1.,.995,.916),smoothstep(.48,.645,a));
    c=mix(c,clouds,smoothstep(.485,.517,a));
    float glow=distance(dir,normalize(vec3(.52,.31,1.)));
    c+=vec3(.96,.68,.34)*(.44*exp(-6.*glow)+1.-smoothstep(.041,.047,glow));
    #ifdef SNOW
    vec2 night=dir.xz/max(.13,dir.y+.18);
    float r=smoothstep(-.03,.54,dir.y);
    c=mix(vec3(.93,.67,.55),vec3(.31,.39,.65),smoothstep(-.03,.19,dir.y));
    c=mix(c,vec3(.044,.092,.23),r);
    c+=vec3(.12,.34,.26)*smoothstep(.32,.78,a)*r;
    vec2 grid=night*28.;
    c+=vec3(.87,.98,1.)*(1.-smoothstep(.02,.085,length(fract(grid)-.5)))*
      step(.972,hash(floor(grid)))*smoothstep(.12,.42,dir.y);
    float moon=distance(dir,normalize(vec3(.34,.37,1.)));
    c+=vec3(.77,.89,1.)*(.57*exp(-9.*moon)+1.-smoothstep(.048,.051,moon));
    #endif
    gl_FragColor=vec4(c,1.);
  }`;

export function valley(entry, kit, level, pieces, grounds, sun, low) {
  entry.kit = kit;
  furnish(entry, kit, level, pieces);
  if (!entry.sky.visible) return;
  const snow = level.theme?.weather === 'snow';
  const feet = { value: new T.Vector3(0, -1e4, 0) };
  const uniforms = { time: entry.time, feet };
  const shader = (fragmentShader, extra = {}) => new T.ShaderMaterial({ vertexShader: vertex, fragmentShader, uniforms, ...extra });
  entry.sky.material = shader(sky, { side: T.BackSide, depthWrite: false, defines: snow ? { SNOW: 1 } : {} });
  entry.grounds = grounds.map(({ s, geo }) => {
    const t = s.terrain;
    const sheet = field(t, level);
    const local = { ...uniforms, stamps: { value: sheet.map }, area: { value: sheet.area } };
    const trail = new Float32Array(t.h.length * 2);
    if (t.paint) t.h.forEach((_, i) => trail.set([t.paint.path[i], t.paint.stone[i]], i * 2));
    geo.setAttribute('trail', new T.BufferAttribute(trail, 2));
    if (!snow) scatter(entry, t, sheet, low);
    if (grounds.length === 1) entry.lagoon = shader(water, { uniforms: local, transparent: true, depthWrite: false, side: T.FrontSide });
    if (!low) {
      local.sunlight = { value: sun.shadow.matrix };
      local.depth = { value: null };
      entry.shadows = true;
    }
    const defines = { GROUND: 1 };
    if (!low) defines.SHADOWS = 1;
    if (snow) defines.SNOW = 1;
    const material = shader(ground, { defines, uniforms: local });
    if (!low) material.onBeforeRender = () => { local.depth.value = sun.shadow.map.depthTexture; };
    return material;
  });
  entry.feet = feet;
}

// Only the rendered free camera moves. Check clearance from the lens and back to the hero.
// No changes to aim rays, lock-on, fog-of-war, first person, fixed views or movement axes.
export function shoulder(camera, feet, phys, collider) {
  const offset = new T.Vector3(-Math.min(1.1, camera.aspect * 0.9), 0.51, 0).applyQuaternion(camera.quaternion);
  const at = camera.position, f = new T.Vector3(...feet); f.y += 1.4;
  const space = Math.min(1, Math.max(0, (at.distanceTo(f) - 2.15) * 0.4));
  const step = Math.min(space * offset.length(), phys.sweepBall(at.toArray(), offset.clone().normalize().toArray(), offset.length(), 0.22, collider) - 0.06);
  if (step <= 0) return;
  offset.normalize().multiplyScalar(step);
  const line = at.clone().add(offset).sub(f), length = line.length();
  if (phys.sweepBall(f.toArray(), line.normalize().toArray(), length, 0.18, collider) >= length) at.add(offset);
}
