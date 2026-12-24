// Costumes attach to existing joints, including the wings of custom bodies. No replacement controller.
import * as THREE from 'three';
import { signalOf } from './presentation.js';
import { coversRaider } from './healthbar.js';

const round = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 12);
const wool = () => new THREE.SphereGeometry(1, 12, 8);
function add(parent, geometry, color, x, y, z) {
  const m = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color, flatShading: true }));
  m.position.set(x, y, z); parent.add(m); return m;
}

// Capture the bind pose before the player's first animation. This avoids an offset if the user
// first enables the costume during an attack or after travelling across the map.
export function traveller(rig) {
  const bind = (name) => {
    const bone = rig.B(name);
    const matrix = bone.matrixWorld.clone().invert().multiply(new THREE.Matrix4().setPosition(rig.rest[name]));
    const joint = new THREE.Group(); matrix.decompose(joint.position, joint.quaternion, joint.scale);
    return () => { bone.add(joint); return joint; };
  };
  const head = bind('Head'), spine = bind('spine_03'), neck = bind('neck_01');
  // Wearing an item can add/remove materials. Only ever restore the original body parts.
  const base = rig.mats.map((m) => [m, m.color.clone()]);
  let clothing;
  function make() {
    const face = head(), chest = spine(), collar = neck();
    const hair = add(face, wool(), '#422e30', 0, 0.125, -0.038);
    hair.scale.set(0.172, 0.16, 0.17);
    for (const side of [-1, 1]) {
      const braid = add(face, wool(), '#542e26', side * 0.108, 0.055, -0.084);
      braid.scale.set(0.058, 0.108, 0.07);
    }
    const brim = add(face, round(0.28, 0.32, 0.045), '#493239', 0, 0.216, 0);
    brim.rotation.z = -0.08;
    const cap = add(face, round(0.132, 0.213, 0.155), '#ba6f35', 0, 0.298, 0);
    add(face, round(0.204, 0.216, 0.034), '#4b3735', 0, 0.249, 0);
    const pin = add(face, wool(), '#fbc861', -0.19, 0.267, -0.048);
    pin.scale.set(0.035, 0.043, 0.032);
    const feather = add(face, wool(), '#fff3ca', -0.19, 0.344, -0.09);
    feather.scale.set(0.026, 0.122, 0.04); feather.rotation.x = -0.55; feather.rotation.z = 0.39;
    const poncho = add(chest, round(0.176, 0.294, 0.37), '#257364', 0, 0, -0.019);
    poncho.scale.z = 0.72;
    add(chest, round(0.29, 0.302, 0.034), '#eeb458', 0, -0.186, -0.019).scale.z = 0.72;
    const scarf = add(collar, round(0.185, 0.217, 0.106), '#dc4b2c', 0, 0, 0);
    const tail = add(collar, new THREE.BoxGeometry(0.092, 0.32, 0.036), '#dc4b2c', -0.09, -0.122, -0.212);
    tail.rotation.x = 0.16; tail.rotation.z = -0.27;
    return (s) => {
      face.visible = chest.visible = collar.visible = !!s;
      if (s) {
        cap.material.color.set(s.hat); poncho.material.color.set(s.coat);
        for (const m of [scarf, tail]) m.material.color.set(s.scarf);
      }
    };
  }
  return (s) => {
    if (s) clothing ??= make();
    clothing?.(s);
    base.forEach(([m, original]) => {
      m.color.copy(original);
      if (s && original.getHex() === 0xeeeeee) m.color.set(s.coat);
      if (s && original.getHex() === 0xd9dde2) m.color.set('#5b4650');
    });
  };
}

// The authored face, attack motion and blink of damage stay visible. Wings keep their original
// pivots and beat, even when the skin is locked and the rest of the world changes season.
function plumage(actor) {
  const { lift, wings } = actor.m.rig;
  if (!lift || actor.body.move !== 'fly' || wings?.length !== 2) return null;
  const r = actor.body.collider.radius;
  const layer = new THREE.Group(); lift.add(layer);
  const crest = new THREE.Group(); layer.add(crest);
  for (const side of [-1, 1]) {
    const tuft = add(crest, wool(), side > 0 ? '#ffffde' : '#68e9ec', r * side * 0.14, r * 2.29, r * 0.13);
    tuft.scale.set(r * 0.155, r * (side > 0 ? 0.39 : 0.29), r * 0.16);
    tuft.rotation.z = -side * 0.49; tuft.rotation.x = -0.38;
  }
  const bell = add(crest, wool(), '#ffb530', 0, r * 0.45, r * 0.91);
  bell.scale.setScalar(r * 0.204);
  add(crest, round(r * 0.2, r * 0.2, r * 0.049), '#ffe499', 0, r * 0.44, r * 0.91);
  const scarf = add(layer, round(r * 1.03, r * 0.92, r * 0.25), '#ee6938', 0, r * 0.59, 0);
  const tail = add(layer, wool(), '#ee6938', r * 0.6, r * 0.43, r * 0.52);
  tail.scale.set(r * 0.19, r * 0.5, r * 0.12); tail.rotation.z = 0.54;
  const stars = new THREE.Group(); layer.add(stars);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    add(stars, new THREE.OctahedronGeometry(r * 0.2), '#ffca39', Math.sin(a) * r, r * 2.94, Math.cos(a) * r)
      .material.emissive.set('#995316');
  }
  const diadem = new THREE.Group(); crest.add(diadem);
  const sail = add(diadem, round(.43*r,.61*r,.25*r), '#fff5cf',0,2.13*r,0);
  const brim = add(diadem,round(.68*r,.7*r,.056*r),'#162e56',0,2.04*r,0);
  const gem = add(diadem,new THREE.OctahedronGeometry(.17*r),'#ff7f36',0,2.16*r,.51*r);
  const hoop = add(diadem,new THREE.TorusGeometry(r*.59,r*.043,5,22),'#ffe5a9',0,2.49*r,0);
  hoop.rotation.x = Math.PI*.44;
  hoop.material.emissive.set('#aa7449');
  const feathers = wings.map(({ joint, side }) => {
    const plain = joint.children[0], fan = new THREE.Group(); joint.add(fan);
    const width = plain.geometry.parameters.width || r * 1.45;
    for (let i = 0; i < 3; i++) {
      const m = add(fan, wool(), '#deffff', side * width * (0.53 - i * 0.095), -r * i * 0.09, r * (0.27 - i * 0.34));
      m.scale.set(width * (0.59 - i * 0.055), r * 0.19, r * 0.282); m.rotation.z = side * (0.17 - 0.19 * i);
    }
    return { plain, fan };
  });
  return {
    set(s) {
      layer.visible = !!s;
      crest.visible = !!s?.pack;
      diadem.visible = !!s?.edition;
      hoop.visible = s?.edition === 'lunar';
      sail.visible = brim.visible = s?.edition === 'coast';
      gem.position.y = (hoop.visible ? 2.39 : 2.16) * r;
      gem.material.color.set(s?.accent || '#ff7f36');
      for (const { plain, fan } of feathers) {
        plain.visible = !s; fan.visible = !!s;
        if (s) { fan.children[0].material.color.set(s.pet); fan.children[2].material.color.set(s.accent); }
      }
      if (s) { scarf.material.color.set(s.scarf); tail.material.color.set(s.scarf); }
    },
    pose(state, t, nod) {
      // Read the same state as the whitebox. Animate the ornaments only.
      stars.visible = state === 'dazed';
      stars.rotation.y = t * (actor.f.dazed < 1 ? 7 : 3);
      crest.rotation.x = state === 'asleep' ? 0.13 : state === 'alert' ? -0.07 : nod * 0.16;
    },
  };
}

// Soften only solid body blocks with no role of their own. An eye, a leg, a wing or a tool
// must keep its author's proportions and pivot. Reuse the original material for damage cues.
function softBody(actor) {
  const replacements = [];
  actor.m.rig.lift?.traverse(m => {
    const box = m.geometry;
    if (box?.type !== 'BoxGeometry' || m.userData.role || !actor.m.rig.mats.includes(m.material)) return;
    const { width, height, depth } = box.parameters;
    if (Math.min(width, height, depth) < actor.body.collider.radius * 0.77) return;
    const shape = new THREE.SphereGeometry(1, 16, 10);
    const pos = shape.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const f = n => Math.sign(n) * Math.abs(n) ** 0.72;
      pos.setXYZ(i, f(pos.getX(i)) * width / 2, f(pos.getY(i)) * height / 2, f(pos.getZ(i)) * depth / 2);
    }
    shape.computeVertexNormals();
    replacements.push({ m, box, shape });
  });
  return on => { for (const { m, box, shape } of replacements) m.geometry = on ? shape : box; };
}

export function companions(actors, mods, scene, makeLabel, play) {
  let pets = mods.find((m) => m.id === 'pets');
  let catching = mods.find((m) => m.id === 'catch');
  if (!pets) return null;
  const views = [];
  function add(actor) {
    if (actor.f.pet || actor.f.side === 'ally') views.push({actor, state:null, nod:0});
  }
  actors.forEach(add);
  const textures = new Map();
  let theme = null;
  function badge(v, label) {
    if (v.label === label) return;
    v.label = label;
    if (v.badge) v.badge.visible = false;
    if (!label) return;
    const f = v.actor.f;
    const accent = f.side === 'ally' ? '#a4ffdb' : f.dazed > 0 ? '#ffdf77' : '#ffc99a';
    const key = [f.name, label, accent].join('|');
    if (!textures.has(key)) textures.set(key, makeLabel(f.name || label, { detail: f.name ? label : '', accent }));
    const original = textures.get(key);
    if (!v.badge) { v.badge = new THREE.Sprite(original.material); scene.add(v.badge); }
    v.badge.material = original.material;
    v.badge.onBeforeRender = original.onBeforeRender;
    v.ratio = original.scale.x / original.scale.y;
    v.badge.visible = true;
  }
  return {
    add,
    rebind(mods) {
      pets=mods.find(m=>m.id==='pets');
      catching=mods.find(m=>m.id==='catch');
      for(const v of views) {badge(v,null);v.state=null;v.nod=0;v.quiet=0;}
    },
    set(s) {
      theme = s;
      for (const v of views) {
        if (s && v.skin === undefined) v.skin = plumage(v.actor);
        if (s?.pack && !v.soften && v.actor.m.made) v.soften = softBody(v.actor);
        v.soften?.(s?.pack);
        v.skin?.set(s);
        if (!s) { badge(v, null); v.state = null; v.nod = 0; }
      }
    },
    frame(t, dt, camera, above, defending=false, focus=null) {
      if (!theme) return;
      const candidate = catching?.candidate();
      for (const v of views) {
        const { f, m, bar } = v.actor;
        const state = m.root.visible ? pets.presentation(f) : null;
        const cue = signalOf(state, f.dazed, candidate === f.id);
        if (state !== v.state) {
          // Starting a preview, switching styles or unmasking a hidden actor isn't an order.
          if (v.state && cue?.sound && (state !== 'follow' || v.state === 'wait')) {
            v.nod = 0.46;
            play(cue.sound, theme.pitch);
          }
          v.state = state;
        }
        v.nod = Math.max(0, v.nod - dt);
        v.skin?.pose(state, t, Math.sin(Math.PI * v.nod / 0.46));
        const dist = camera.position.distanceTo(m.root.position);
        const size = THREE.MathUtils.clamp(dist * 0.05, 0.12, 0.64);
        const label=!above && bar.mesh.visible && dist<15 && cue ? cue.label : null;
        badge(v,label);
        if(label){
          // Keep the centre clear on a narrow screen. Retain the health
          // bar and all capture prompts, even in a crowded melee.
          const inSight=camera.aspect<.86 && Math.abs(bar.rect?.x)<bar.rect?.w &&
            Math.abs(bar.rect?.y)<bar.rect?.w*1.6;
          if((defending || focus) && f.side==='ally' && (inSight || coversRaider(actors,bar,size,v.ratio,focus)))v.quiet=.2;
          else v.quiet=Math.max(0,(v.quiet || 0)-dt);
          v.badge.visible=!v.quiet;
        }
        if (v.badge?.visible) {
          v.badge.position.copy(bar.mesh.position).applyMatrix4(camera.matrixWorldInverse);
          v.badge.position.y += size * 0.73 + bar.mesh.scale.y / 2;
          v.badge.position.applyMatrix4(camera.matrixWorld);
          v.badge.scale.set(v.ratio * size, size, 1);
        }
      }
    },
    caption(id) { return views.find(v=>v.badge?.visible && v.actor.f.id===id)?.badge; },
    read() { return views.map((v) => ({ id: v.actor.f.id, state: v.state, label: v.badge?.visible ? v.label : null })); },
  };
}
