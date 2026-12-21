// Move with keyboard or touch using the current heading, including on slow frames.
export async function walkTo(p, touch, x, z, catchTarget = null) {
  const cdp = touch && await p.context().newCDPSession(p);
  const stick = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ id: 1, x, y }],
  });
  let held = [];
  if (touch) await stick('touchStart', 68, 550);
  try {
    for (let i = 0; i < 120; i++) {
      const { right, forward, d, reached } = await p.evaluate(async ([x, z, target]) => {
        await new Promise(requestAnimationFrame);
        const { ch, cam } = window.__act;
        const dx = x - ch.feet[0], dz = z - ch.feet[2];
        const dot = (axis) => {
          const v = cam.toWorld(axis);
          return v[0] * dx + v[1] * dz;
        };
        const reached = target && window.__act.mods.find((m) => m.id === 'catch').candidate() === target;
        return { right: dot([1, 0]), forward: dot([0, 1]), d: Math.hypot(dx, dz), reached };
      }, [x, z, catchTarget]);
      if (reached || d < 0.56) return;
      if (touch) {
        const k = Math.min(34, 14 * d) / d;
        await stick('touchMove', 68 + right * k, 550 - forward * k);
      } else {
        const next = [];
        if (Math.abs(right) > 0.38 * d) next.push(right > 0 ? 'd' : 'a');
        if (Math.abs(forward) > 0.38 * d) next.push(forward > 0 ? 'w' : 's');
        await Promise.all([
          ...held.filter((k) => !next.includes(k)).map((k) => p.keyboard.up(k)),
          ...next.filter((k) => !held.includes(k)).map((k) => p.keyboard.down(k)),
        ]);
        held = next;
      }
    }
    throw new Error('没走到指定地点 ' + [x, z]);
  } finally {
    if (touch) await stick('touchEnd');
    else await Promise.all(held.map((k) => p.keyboard.up(k)));
  }
}
