// World-space samples from the actual posed weapon, including scale, draw and IK.
// Each attack owns its strip. No connection across a weapon change or a cut.
import { Vector3 } from 'three';

export function bladeEnds(parts) {
  let tip, base = Infinity;
  for (const { at, size } of parts) {
    const y = at[1] + size[1] / 2;
    if (y < 0.22) continue;
    if (!tip || y > tip[1]) tip = [at[0], y, at[2]];
    base = Math.min(base, Math.max(0.1, at[1] - size[1] / 2));
  }
  return tip ? [[0, base, 0], tip] : null;
}

export function bladeTrack(reduced) {
  let hand, edge, swing, now = 0, samples = [];
  const v = new Vector3(), previous = new Vector3();
  return (rig, action, phase, dt) => {
    now += dt;
    const mesh = rig.inHand;
    if (!mesh?.visible || !rig.root.visible || !rig.edge || !action || action.kind !== 'swing' ||
        action.spec.shot || hand !== mesh || edge !== rig.edge || action !== swing) {
      samples = []; hand = mesh; edge = rig.edge; swing = action;
    }
    if (!mesh?.visible || !rig.root.visible || !edge || action?.kind !== 'swing' || action.spec.shot) return null;
    mesh.updateWorldMatrix(true, false);
    const [root, tip] = edge.map(p => v.fromArray(p).applyMatrix4(mesh.matrixWorld).toArray());
    const last = samples.at(-1);
    const distance = last ? previous.fromArray(last.tip).distanceTo(v.fromArray(tip)) : 0;
    if (distance > 2.8 || (last && now - last.time > 0.21)) samples.length = 0;
    const speed = dt > 0 ? Math.min(1, distance / (dt * 9)) : 0;
    if (!samples.length || distance > 0.002) samples.push({ root, tip, time: now, speed });
    const life = reduced || phase === 'recover' ? 0.045 : 0.065 + 0.085 * speed;
    while (samples.length > 2 && (samples.length > 14 || now - samples[0].time > life)) samples.shift();
    return { samples, life, now, speed };
  };
}

// Nearest point on the struck body's surface. Gameplay already decided the hit.
export function contactPoint(edge, feet, radius, height, attacker) {
  const p = new Vector3(...feet);
  p.y += height * 0.54;
  const a = new Vector3(...(edge?.root || attacker));
  const b = new Vector3(...(edge?.tip || attacker)).sub(a);
  const k = Math.min(1, Math.max(0, p.clone().sub(a).dot(b) / (b.lengthSq() || 1)));
  const q = a.addScaledVector(b, k);
  const dx = q.x - p.x, dz = q.z - p.z;
  const r = radius / (Math.hypot(dx, dz) || 1);
  return [p.x + r * dx, edge ? Math.max(feet[1] + radius, Math.min(feet[1] + height, q.y)) : p.y, p.z + r * dz];
}
