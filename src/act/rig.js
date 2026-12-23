// The whitebox figure on a skeleton: the bones of the animation library
// (Universal Animation Library, CC0; 23 of them, no fingers), each carrying a
// plain box between its joint and the next, so the animation clips move it.
// Same look as before: light limbs, a body in the figure's colour, dark hands
// and feet, a dark plate for the face (which way it looks). Faces +z, the
// hero's left is +x, about 1.8 m tall.
// The blade sits in the right fist along the thumb (the hand bone's +z), the
// grip in the palm; sheathed, it hangs across the back with the hilt over the
// right shoulder. An archer holds a bow in the left hand.
import * as THREE from 'three';
import { craft } from './finery.js';
import { LOOKS } from './looks.js';

const BODY = '#eeeeee'; const DARK = '#3a3f45'; const LIMB = '#d9dde2';
// the blade in the fist: along the hand's +z (the thumb), the grip this far along the fingers
export const GRIP = { axis: [0, 0, 1], along: 0.085, length: 0.9 };

/** opts: color (the body), scale, weapon: 'blade' | 'bow' | 'pistol' | 'gun' | null. */
export function createRig(lib, { color = BODY, scale = 1, weapon = null, shield = false } = {}) {
  const root = new THREE.Group();
  const bones = lib.bones.map((b) => { const o = new THREE.Object3D(); o.name = b.name; o.position.fromArray(b.t); o.quaternion.fromArray(b.r); return o; });
  lib.bones.forEach((b, i) => (b.parent >= 0 ? bones[b.parent] : root).add(bones[i]));
  root.updateMatrixWorld(true);
  const B = (n) => bones[lib.index[n]];
  const at = (n) => B(n).getWorldPosition(new THREE.Vector3());
  const fwd = new THREE.Vector3(0, 0, 1);

  const mats = [];
  const material = (c) => { const m = new THREE.MeshLambertMaterial({ color: c }); mats.push(m); return m; };
  // a box from a to b (figure space at rest), w wide and d deep, on bone `bone`
  function seg(bone, a, b, w, d, c, { grow0 = 0, grow1 = 0, front = fwd } = {}) {
    const dir = new THREE.Vector3().subVectors(b, a); const len = dir.length(); dir.normalize();
    const z = front.clone().addScaledVector(dir, -front.dot(dir)); if (z.lengthSq() < 1e-6) z.set(0, 1, 0).addScaledVector(dir, -dir.y);
    z.normalize(); const x = new THREE.Vector3().crossVectors(dir, z);
    const m = new THREE.Matrix4().makeBasis(x, dir, z);
    const mid = a.clone().addScaledVector(dir, (len + grow1 - grow0) / 2);
    m.setPosition(mid);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, len + grow0 + grow1, d), material(c));
    attach(bone, mesh, m);
    return mesh;
  }
  // puts `obj` on `bone` so that at rest it sits at figure-space matrix m
  function attach(bone, obj, m) {
    const local = new THREE.Matrix4().copy(bone.matrixWorld).invert().multiply(m);
    local.decompose(obj.position, obj.quaternion, obj.scale);
    bone.add(obj);
  }
  const box = (bone, center, size, c) => { const m = new THREE.Matrix4().setPosition(center); const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material(c)); attach(bone, mesh, m); return mesh; };

  const P = {}; for (const b of lib.bones) P[b.name] = at(b.name);
  // the trunk: hips, belly, chest, neck and head
  box(B('pelvis'), new THREE.Vector3(0, P.thigh_l.y - 0.01, -0.01), [0.32, 0.17, 0.21], LIMB);
  seg(B('spine_01'), P.spine_01, P.spine_02, 0.33, 0.2, color, { grow0: 0.04 });
  seg(B('spine_03'), P.spine_02, P.neck_01, 0.38, 0.23, color, { grow1: 0.02 });
  seg(B('neck_01'), P.neck_01, P.Head, 0.09, 0.09, LIMB);
  const head = P.Head.clone().add(new THREE.Vector3(0, 0.12, 0.01));
  box(B('Head'), head, [0.22, 0.25, 0.24], color);
  box(B('Head'), head.clone().add(new THREE.Vector3(0, 0.02, 0.125)), [0.17, 0.06, 0.03], DARK);
  // arms and hands
  for (const s of ['l', 'r']) {
    seg(B(`upperarm_${s}`), P[`upperarm_${s}`], P[`lowerarm_${s}`], 0.1, 0.1, LIMB, { grow0: 0.04 });
    seg(B(`lowerarm_${s}`), P[`lowerarm_${s}`], P[`hand_${s}`], 0.09, 0.09, LIMB);
    const h = P[`hand_${s}`]; const out = h.clone().sub(P[`lowerarm_${s}`]).normalize();
    seg(B(`hand_${s}`), h, h.clone().addScaledVector(out, 0.15), 0.05, 0.09, DARK, { front: new THREE.Vector3(0, 1, 0) });
  }
  // legs and feet
  for (const s of ['l', 'r']) {
    seg(B(`thigh_${s}`), P[`thigh_${s}`], P[`calf_${s}`], 0.14, 0.14, LIMB, { grow0: 0.03 });
    seg(B(`calf_${s}`), P[`calf_${s}`], P[`foot_${s}`], 0.12, 0.12, LIMB);
    // the foot: a flat dark box from the heel to the ball, on the ground at rest, and the toes
    // on their own (they bend up at the ball as the foot pushes off)
    const heel = new THREE.Vector3(P[`foot_${s}`].x, 0.035, P[`foot_${s}`].z - 0.06);
    const ball = new THREE.Vector3(P[`ball_${s}`].x, 0.035, P[`ball_${s}`].z);
    const toe = new THREE.Vector3(P[`ball_${s}`].x, 0.03, P[`ball_${s}`].z + 0.07);
    box(B(`foot_${s}`), heel.clone().lerp(ball, 0.5), [0.11, 0.07, ball.z - heel.z], DARK);
    box(B(`ball_${s}`), ball.clone().lerp(toe, 0.5).setY(0.03), [0.105, 0.06, toe.z - ball.z], DARK);
  }

  // Only the mannequin can be replaced. Gear and weapons keep their own sockets and visibility.
  const bodyMeshes = [];
  root.traverse((o) => { if (o.isMesh) bodyMeshes.push(o); });
  // what is held
  let inHand = null; let onBack = null;
  if (weapon === 'blade') {
    inHand = bladeGroup(material);
    const g = new THREE.Vector3(0, GRIP.along, 0); const ax = new THREE.Vector3(...GRIP.axis);
    inHand.position.copy(g); inHand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax);
    B('hand_r').add(inHand);
    // across the back, the hilt up over the right shoulder (the hero's right is -x)
    onBack = bladeGroup(material);
    // the group's +y runs from the hilt toward the tip: down and across to the left hip
    const y = new THREE.Vector3(0.45, -0.89, 0).normalize(); const z = new THREE.Vector3(0, 0, -1);
    const back = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z).setPosition(-0.2, 1.56, -0.17);
    attach(B('spine_03'), onBack, back);
  } else if (weapon === 'bow') {
    // Recurved limbs, binding and bowstring in the hand's resting axes.
    const batch = art => {
      const mat=material('#ffffff'); mat.vertexColors=true;
      return new THREE.Mesh(art.finish(),mat);
    };
    const wood='#673523', brass='#efac4e', hide='#553134', scarf='#95392a';
    const arc=craft();
    arc.box(hide,0,0,0,.062,.08,.34);
    for(const s of [-1,1]){
      arc.box(wood,0,-.034,s*.26,.056,.065,.31,0,s*.26);
      arc.box(brass,0,-.009,s*.149,.065,.085,.049);
      arc.box(wood,0,-.135,s*.495,.047,.054,.266,0,s*.57);
      arc.box(brass,0,-.19,s*.62,.046,.046,.091,0,-s*.25);
    }
    arc.box('#ffdcb0',0,-.183,0,.013,.013,1.25);
    const bow = batch(arc);
    bow.position.set(0, GRIP.along, 0);
    B('hand_l').add(bow);
    const hood=craft();
    hood.petal(hide,0,.123,-.025,.366,.373,.361);
    hood.petal(color,0,.224,.018,.398,.206,.412);
    hood.box(scarf,0,.069,.118,.263,.125,.153);
    hood.box(brass,0,.225,.202,.053,.059,.04,.76);
    hood.gem(brass,.125,.308,-.098,.092,.295,.12,-.27,.35);
    attach(B('Head'),batch(hood),new THREE.Matrix4().setPosition(P.Head));
    const pack=craft();
    pack.box(hide,.13,.02,-.19,.149,.53,.12,-.44);
    for(let i=0;i<3;i++) {
      pack.box(wood,.215+i*.048,.265,-.192,.024,.273,.023,-.44);
      pack.gem('#ffd882',.263+i*.048,.363,-.192,.05,.127,.044,-.44);
    }
    pack.box(wood,0,.032,.124,.069,.483,.049,.76);
    pack.box(brass,0,.038,.157,.068,.069,.034,.74);
    pack.box(scarf,0,.162,0,.407,.075,.276);
    attach(B('spine_03'),batch(pack),new THREE.Matrix4().setPosition(P.spine_03));
  } else if (weapon === 'pistol') {
    // a flintlock pistol in the fist (SR.2: the musketeer on the hero's pistol clips): the grip through the fist,
    // the barrel out over the knuckles; the same boxes as the hero's (looks.js pistol)
    inHand = new THREE.Group();
    for (const p of LOOKS.pistol.parts) { const m = new THREE.Mesh(new THREE.BoxGeometry(...p.size), material(p.color)); m.position.fromArray(p.at); inHand.add(m); }
    inHand.position.set(0, GRIP.along, 0); inHand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...GRIP.axis));
    B('hand_r').add(inHand);
  } else if (weapon === 'gun') {
    // a long gun: a barrel and a stock, held in both hands along the forearm (样板关 SP.16: the musketeer)
    const gun = new THREE.Group();
    gun.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.25), material('#4a4f55')));
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.35), material('#6b4a2f')); stock.position.set(0, -0.03, -0.5); gun.add(stock);
    gun.position.set(0, GRIP.along, 0.25);
    B('hand_r').add(gun);
  }
  if (shield) {
    // a round-ish board on the left forearm, facing out (the shield bearer, the commander)
    const sh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.7, 0.06), material('#7d6a4c'));
    sh.position.set(0.08, GRIP.along, 0.12);
    B('hand_l').add(sh);
  }
  root.scale.setScalar(scale);
  const edge = weapon === 'blade' ? [[0, 0.12, 0], [0, 0.12 + GRIP.length, 0]] : null;
  return { root, bones, B, mats, bodyMeshes, inHand, onBack, rest: P, edge };
}

// a blade: the hilt at the origin, the blade along +y
function bladeGroup(material) {
  const g = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.035, GRIP.length, 0.08), material('#8d969e'));
  blade.position.y = 0.12 + GRIP.length / 2; g.add(blade);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.035), material(DARK)); guard.position.y = 0.1; g.add(guard);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.035), material(DARK)); grip.position.y = 0.0; g.add(grip);
  return g;
}
