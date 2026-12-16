// Scale the whole disc together so diagonals retain the thumb's angle.
export function stickAxes(dx, forward, scale = 1, running = false) {
  const radius = 42 * scale;
  const length = Math.hypot(dx, forward);
  const extent = length / radius;
  if (extent <= 0.11) return { x: 0, z: 0, run: false };
  const gain = Math.min(1, (extent - 0.11) / 0.89) / length;
  return {
    x: dx * gain,
    z: forward * gain,
    run:
      extent >= (running ? 0.74 : 0.91) &&
      forward / length >= (running ? 0.62 : 0.72),
  };
}

// Pointer capture may be lost after the next touch has already started.
export function touchButtons(input, trigger, turn, canTurn) {
  const held = new Map();
  let aiming = null;
  function release(key, id) {
    if (!held.has(key) || held.get(key).id !== id) return;
    held.delete(key);
    if (aiming === id) aiming = null;
    input[key] = false;
  }
  function clear(...keys) {
    for (const key of keys.length ? keys : held.keys())
      release(key, held.get(key)?.id);
  }
  function press(key) {
    const end = (e) => release(key, e.pointerId);
    return {
      onPointerDown(e) {
        if (held.has(key)) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        held.set(key, { id: e.pointerId, x: e.clientX, y: e.clientY });
        input[key] = true;
        if (key === "jump") input.hop = true;
        if (key === "fire" || key === "alt") {
          if (aiming == null && e.pointerType !== "mouse") aiming = e.pointerId;
          trigger(key);
        }
      },
      onPointerMove(e) {
        const point = held.get(key);
        if (aiming !== e.pointerId || point?.id !== aiming) return;
        const dx = e.clientX - point.x,
          dy = e.clientY - point.y;
        if (!point.moving && dx * dx + dy * dy < 9) return;
        point.moving = true;
        point.x = e.clientX;
        point.y = e.clientY;
        if (canTurn()) turn(dx, dy);
      },
      onPointerCancel: end,
      onLostPointerCapture: end,
      onPointerUp: end,
    };
  }
  return { press, clear };
}
