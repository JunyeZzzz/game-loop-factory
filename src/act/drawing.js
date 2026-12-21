// One colour/depth pass shared between the optional drawing techniques.
// The camera, held weapon and every cue are still projected in world space.
import * as T from 'three';
import { pixelTraveller } from './pixel-traveller.js';

const vertexShader = `
varying vec2 at;
void main(){ at=uv; gl_Position=vec4(position.xy,0.,1.); }
`;
const fragmentShader = `
uniform sampler2D paint, depthMap;
uniform vec2 texel;
uniform float nearPlane, farPlane, focus, screenScale;
varying vec2 at;
float z(vec2 p) {
  return nearPlane*farPlane / max(.0001,farPlane-texture2D(depthMap,p).x*(farPlane-nearPlane));
}
vec3 ink(vec2 p) { return sRGBTransferOETF(texture2D(paint,p)).rgb; }
float lum(vec3 c){return dot(c,vec3(.26,.61,.13));}
void main() {
  vec2 uv=at;
  vec2 dx=vec2(texel.x,0.),dy=vec2(0.,texel.y);
  float depth=z(uv);
  vec3 c=ink(uv);
  #ifdef PIXEL
    // A miniature stage. Blur only distant planes, retain the sprite grid around the player.
    float outOfFocus=smoothstep(focus+3.9,focus+13.,depth)+1.-smoothstep(1.,focus*.48,depth);
    vec3 spread=vec3(0.);
    for (int i=0;i<8;i++) {
      float a=float(i)*.785398;
      vec2 dir=vec2(cos(a),sin(a))*texel;
      spread+=ink(uv+dir*(1.24+outOfFocus*1.1));
    }
    spread*=.125;
    float glow=smoothstep(.62,1.,lum(spread));
    vec3 quant=floor(c*18.+.45)/18.;
    c=mix(quant,spread,.62*clamp(outOfFocus,0.,1.));
    c=c*vec3(1.09,1.04,.98)+vec3(.138,.084,.04)*glow+vec3(.028,.02,.061);
    c*=1.-.42*dot(uv-.5,uv-.5);
  #else
    #ifdef INK
      dx*=screenScale*1.5;dy*=screenScale*1.5;
    #endif
    vec3 l=ink(uv-dx),r=ink(uv+dx),t=ink(uv+dy),b=ink(uv-dy);
    float jump=max(abs(z(uv-dx)+z(uv+dx)-2.*depth),abs(z(uv-dy)+z(uv+dy)-2.*depth))/max(depth,.1);
    float edge=length(c-.25*(l+r+t+b));
    float y=lum(c);
    #ifdef INK
      // Two inks and a warm paper base. Halftone and tapered hatch density follow the value.
      vec2 p=gl_FragCoord.xy/max(screenScale,1.);
      vec2 grid=fract((mat2(.866,.5,-.5,.866)*p)/5.6)-.5;
      float dotScreen=1.-smoothstep(.11,.25,length(grid));
      float stroke=1.-smoothstep(.07,.22,abs(fract((p.x+.49*p.y)/6.5)-.5));
      float dark=1.-smoothstep(.21,.47,y);
      vec3 paper=vec3(1.,.931,.768), carbon=vec3(.062,.044,.091);
      vec3 printColor=floor((c-.42)*1.11*7.+3.68)/7.;
      printColor=clamp(mix(vec3(lum(printColor)),printColor,1.14),0.,1.);
      c=mix(carbon,paper*printColor+vec3(.11,.063,.028),smoothstep(.011,.208,y));
      float weight=1.-smoothstep(17.,58.,depth)*.65;
      float border=max(smoothstep(.024,.105,jump)*weight,smoothstep(.166,.344,edge)*.83*weight);
      float tone=dotScreen*( .124+.231*dark)+stroke*dark*.41;
      c=mix(c,carbon,max(tone,border));
    #else
      float border=smoothstep(.036,.18,jump)*(1.-smoothstep(9.,27.,depth));
      vec3 lift=mix(vec3(.115,.111,.215),vec3(.98,1.,1.022),c);
      vec3 dye=mix(vec3(lum(lift)),lift,1.105);
      vec3 sun=vec3(1.,.89,.64)*smoothstep(.73,.94,y)*.112;
      c=mix(dye+sun,vec3(.133,.087,.206),border*.46);
    #endif
  #endif
  gl_FragColor=vec4(c,1.);
}`;

// Keep horizontal aim. Never back the camera through a wall or replace first-person,
// deliberate targeting, the strategic view or the arrival close-up.
export function miniature(camera, feet, phys, collider) {
  const axis = camera.getWorldDirection(new T.Vector3());
  axis.y=0;axis.normalize();
  const anchor = new T.Vector3(...feet);anchor.y+=.87;
  const offset=axis.clone().multiplyScalar(-8.1);offset.y=8.65;
  const length=offset.length();
  const dir=offset.normalize();
  const reach=phys ? Math.min(length,phys.sweepBall(anchor.toArray(),dir.toArray(),length+.09,.23,collider)-.09) : length;
  if (reach<2.2) return false;
  camera.position.copy(anchor).addScaledVector(dir,reach);
  camera.lookAt(anchor.addScaledVector(axis,reach*.18));
  return T.MathUtils.clamp(2*Math.atan(4.66/reach)*180/Math.PI,39,76);
}

export function drawingPass(renderer, scene, low, foes) {
  // Keep the one-quad bars at native pixel resolution, including the fill and border.
  const overlays = new T.Scene();
  for (const f of foes) overlays.add(f.bar.mesh);
  const sample = {};
  const depth = new T.DepthTexture(1,1,T.UnsignedIntType);
  const target = new T.WebGLRenderTarget(1,1,{depthTexture:depth,magFilter:T.NearestFilter,minFilter:T.NearestFilter});
  const display = new T.Scene(), eye = new T.OrthographicCamera(-1,1,1,-1,0,1);
  const uniforms = {
    paint:{value:target.texture},depthMap:{value:depth},texel:{value:new T.Vector2()},
    nearPlane:{value:0},farPlane:{value:0},focus:{value:0},screenScale:{value:1},
  };
  const shaders = new Map(), quad = new T.Mesh(new T.PlaneGeometry(2,2),null);
  quad.frustumCulled=false;display.add(quad);
  let sprite;
  return {
    sample,
    draw(id,camera,hero,ch,clock,hit,showSprite) {
      const pixel = id==='pixel', el=renderer.domElement;
      const k = Math.min(1,(pixel ? low ? 234 : 300 : low ? 680 : 1120)/Math.max(el.height,el.width*.55));
      const w=Math.max(1,Math.round(el.width*k)), h=Math.max(1,Math.round(el.height*k));
      target.setSize(w,h);
      if(!shaders.has(id)) shaders.set(id,new T.ShaderMaterial({
        uniforms,vertexShader,fragmentShader,defines:{ [id.toUpperCase()]:1 },depthWrite:false,depthTest:false,
      }));
      quad.material=shaders.get(id);
      uniforms.texel.value.set(1/w,1/h);
      uniforms.nearPlane.value=camera.near;uniforms.farPlane.value=camera.far;
      uniforms.screenScale.value=Math.max(1,h/690);
      uniforms.focus.value=camera.position.distanceTo(hero.root.position);
      if (pixel && showSprite) (sprite ??= pixelTraveller(scene)).pose(hero,camera,ch,clock,hit);
      const auto = renderer.autoClear, reset = renderer.info.autoReset;
      renderer.info.autoReset = false;
      renderer.info.reset();
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene,camera);
        renderer.setRenderTarget(null);
        renderer.render(display,eye);
        renderer.autoClear = false;
        if (overlays.children.some(m => m.visible)) renderer.render(overlays,camera);
        const { calls, triangles } = renderer.info.render;
        Object.assign(sample, { calls, triangles, width:w, height:h, sprite: !!(pixel && showSprite && hero.root.visible) });
      } finally {
        renderer.autoClear = auto;
        renderer.info.autoReset = reset;
        renderer.setRenderTarget(null);
        sprite?.restore();
      }
    },
    release() {
      for (const f of foes) scene.add(f.bar.mesh);
      for (const material of shaders.values()) material.dispose();
      quad.geometry.dispose(); target.dispose();sprite?.release();
    },
  };
}
