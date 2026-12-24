// An isolated copy of the live model with shared geometry and materials. Render
// through the existing WebGL context. Never re-parent or animate a world actor.
import * as T from 'three';

export function modelPreview(renderer, low) {
  const scene = new T.Scene(), pivot = new T.Group();
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 18);
  cam.position.set(0, 0.48, 5); cam.lookAt(0, 0, 0);
  const sun = new T.DirectionalLight(0xffefd0, 1.95), rim = new T.DirectionalLight(0xc8fbff, 2.6);
  sun.position.set(-3, 5, 4); rim.position.set(2, 1, -4);
  scene.add(pivot, sun, rim, new T.HemisphereLight(0xfffaf0, 0xb3ddf3, 2.1));
  const targets = new Map();
  let current, surface, model, wings, lastDrawing;
  function select(actor) {
    pivot.clear();
    current = actor;
    model = actor.m.root.clone();
    model.position.set(0, 0, 0); model.rotation.set(0, 0, 0); model.visible = true;
    model.updateMatrixWorld(true);
    const box = new T.Box3(), tmp = new T.Box3();
    model.traverseVisible(m => {
      if (!m.isMesh) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      box.union(tmp.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld));
    });
    if (box.isEmpty()) return;
    const size = box.getSize(new T.Vector3());
    model.position.sub(box.getCenter(new T.Vector3()));
    pivot.scale.setScalar((actor.fort ? 1.54 : 1.77) / Math.max(0.1, size.x, size.y, size.z));
    const children = [], copy = [];
    actor.m.root.traverse(m => children.push(m)); model.traverse(m => copy.push(m));
    wings = (actor.m.rig?.wings || []).map(w => ({ ...w, joint: copy[children.indexOf(w.joint)] }));
    pivot.add(model);
  }
  return (canvas, actor, { yaw, t, pulse, icon, drawing, deferred = false }) => {
    const pixel = drawing === 'pixel' || drawing === 'retro';
    if (!actor) return;
    if (actor !== current || surface !== canvas || lastDrawing !== drawing) {
      select(actor); surface = canvas; lastDrawing = drawing;
    }
    pivot.rotation.y = yaw;
    pivot.rotation.x = actor.fort ? .38 : pulse * 0.18;
    pivot.position.y = Math.sin(t * 2.5) * 0.045 + pulse * 0.13;
    for (const w of wings || []) if (w.joint) w.joint.rotation.z = w.base + w.side * (Math.sin(5 * t) * 0.23 + pulse * 0.48);
    const n = drawing === 'retro' ? (icon ? 64 : 128) : icon ? 96 : pixel ? 128 : low ? 288 : 448;
    if (!targets.has(n)) {
      const target = new T.WebGLRenderTarget(n, n, { samples: low || icon || pixel ? 0 : 2 });
      target.texture.colorSpace = T.SRGBColorSpace;
      targets.set(n, { target, image: new ImageData(n, n), bytes: new Uint8Array(n * n * 4) });
    }
    const {target,image,bytes} = targets.get(n);
    let pending;
    const before = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
    try {
      renderer.setRenderTarget(target); renderer.setClearAlpha(0);
      renderer.render(scene, cam);
      if (deferred) {
        // WebGL 2 pixel-pack buffer + fence. Each outstanding read owns
        // its destination, so a second card can reuse the same target now.
        pending = renderer.readRenderTargetPixelsAsync(target,0,0,n,n,new Uint8Array(bytes.length));
      } else renderer.readRenderTargetPixels(target,0,0,n,n,bytes);
    } finally {
      renderer.setRenderTarget(before); renderer.setClearAlpha(alpha);
    }
    function paint(pixels) {
      const stride = n * 4;
      for (let i = 0; i < n; i++) image.data.set(pixels.subarray(i * stride, (i + 1) * stride), (n - i - 1) * stride);
      if (canvas.width !== n) canvas.width = canvas.height = n;
      canvas.getContext('2d').putImageData(image, 0, 0);
    }
    if (pending) return pending.then(paint);
    paint(bytes);
  };
}
