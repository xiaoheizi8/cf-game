import { canStand, ground, liftAt } from "./world.js";
// One-metre walkable cells. Portals connect adjacent heights, lifts and launch pads.
export function meshRoutes(w) {
  const columns = new Map(),
    nodes = [],
    cache = new WeakMap();
  const key = (x, z) => x + z * 80;
  // Followers round corners before reaching a node. Do not put a route
  // exactly on an exposed roof edge where that turn drops a whole floor.
  const supported = (x, z, y) =>
    w.floors.some(
      (f) =>
        Math.abs(f.x - x) <= f.w / 2 &&
        Math.abs(f.z - z) <= f.d / 2 &&
        Math.abs(ground(f, x, z) - y) <= 0.22,
    );
  // A ramp's plane is infinite in the formula, but its walkable edge is not.
  const onRamp = (f, n) =>
    Math.abs(n.x - f.x) <= f.w / 2 &&
    Math.abs(n.z - f.z) <= f.d / 2 &&
    Math.abs(ground(f, n.x, n.z) - n.y) < 0.01;
  const add = (x, z, y, lift = false) => {
    const k = key(x, z),
      column = columns.get(k) || [];
    if (column.some((n) => Math.abs(n.y - y) < 0.01)) return;
    const n = { x, z, y, id: nodes.length, edges: [], lift };
    if (!canStand(n, w, y, true)) return;
    nodes.push(n);
    column.push(n);
    columns.set(k, column);
  };
  for (const o of w.floors)
    for (let x = Math.ceil(o.x - o.w / 2); x <= o.x + o.w / 2; x++)
      for (let z = Math.ceil(o.z - o.d / 2); z <= o.z + o.d / 2; z++) {
        if (Math.max(Math.abs(x), Math.abs(z)) >= 30) continue;
        if (
          !o.grade &&
          o.y > 0 &&
          w.floors.some(
            (f) =>
              f.kind === "stairs" &&
              Math.abs(x - f.x) < f.w / 2 &&
              Math.abs(z - f.z) <= f.d / 2,
          )
        )
          continue;
        if (
          o.grade &&
          (Math.abs(x - o.x) >= o.w / 2 || Math.abs(z - o.z) >= o.d / 2)
        )
          continue;
        const y = ground(o, x, z);
        if (
          y > 0 &&
          (!supported(x - 0.4, z, y) ||
            !supported(x + 0.4, z, y) ||
            !supported(x, z - 0.4, y) ||
            !supported(x, z + 0.4, y))
        )
          continue;
        if (
          !w.floors.some((f) => {
            const d = ground(f, x, z) - y;
            return (
              d > 0.01 &&
              d < 2.1 &&
              Math.abs(x - f.x) <= f.w / 2 &&
              Math.abs(z - f.z) <= f.d / 2
            );
          })
        )
          add(x, z, y);
      }
  // A half-metre platform centre still needs integer portals to the deck.
  for (const l of w.lifts)
    for (let x = Math.ceil(l.x - l.w / 2); x <= l.x + l.w / 2; x++)
      for (let z = Math.ceil(l.z - l.d / 2); z <= l.z + l.d / 2; z++)
        add(x, z, 4, true);
  for (const n of nodes) {
    for (const [i, j] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      for (const v of columns.get(key(n.x + i, n.z + j)) || []) {
        if (
          Math.abs(n.y - v.y) <= 0.56 &&
          (n.y === v.y ||
            w.floors.some((f) => f.grade && onRamp(f, n) && onRamp(f, v)))
        )
          n.edges.push(v);
      }
    // A node on the seam can connect to adjacent deck cells, but must not
    // be used to ride down: the fixed floor would keep supporting the bot.
    if (
      n.lift &&
      w.lifts.some(
        (l) =>
          Math.abs(l.x - n.x) < l.w / 2 - 0.4 &&
          Math.abs(l.z - n.z) < l.d / 2 - 0.4,
      ) &&
      !w.floors.some(
        (f) =>
          f.y === 4 &&
          !f.grade &&
          Math.abs(f.x - n.x) <= f.w / 2 + 0.4 &&
          Math.abs(f.z - n.z) <= f.d / 2 + 0.4,
      )
    ) {
      const base = columns.get(key(n.x, n.z)).find((v) => v.y === 0);
      if (base) {
        base.edges.push(n);
        n.edges.push(base);
      }
    }
    if (w.pads.some((p) => n.x === p.x && n.z === p.z && n.y === 0)) {
      const top = nodes
        .filter((v) => v.y === 4 && Math.hypot(v.x - n.x, v.z - n.z) < 5)
        .sort(
          (a, b) =>
            Math.hypot(a.x - n.x, a.z - n.z) - Math.hypot(b.x - n.x, b.z - n.z),
        )[0];
      if (top) n.edges.push(top);
    }
  }
  function nearest(p) {
    let best = Infinity,
      node;
    for (let d = 0; d <= 4; d++) {
      for (let i = -d; i <= d; i++)
        for (let j = -d; j <= d; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== d) continue;
          for (const v of columns.get(
            key(Math.round(p.x) + i, Math.round(p.z) + j),
          ) || []) {
            const cost =
              (v.x - p.x) ** 2 + (v.z - p.z) ** 2 + 2 * (v.y - (p.y || 0)) ** 2;
            if (cost < best) {
              best = cost;
              node = v;
            }
          }
        }
      if (best < (d + 0.5) ** 2) break;
    }
    return node;
  }
  // A pad triggers before reaching its centre. A walking route must either
  // take its launch edge or skirt the whole trigger instead of crossing it.
  for (const node of nodes) {
    const pad =
      node.y === 0 &&
      w.pads.find((p) => Math.hypot(p.x - node.x, p.z - node.z) < 1.36);
    if (pad) node.pad = pad;
  }
  const prev = new Int32Array(nodes.length),
    q = new Int32Array(nodes.length);
  function route(start, end, avoidPads = true) {
    if (!start || !end) return [];
    prev.fill(-1);
    prev[start.id] = start.id;
    q[0] = start.id;
    let tail = 1;
    for (let i = 0; i < tail && prev[end.id] < 0; i++)
      for (const v of nodes[q[i]].edges) {
        if (prev[v.id] >= 0) continue;
        const n = nodes[q[i]];
        if (
          avoidPads &&
          n.pad &&
          n !== start &&
          v !== end &&
          v.y === 0 &&
          (v.x !== n.pad.x || v.z !== n.pad.z)
        )
          continue;
        q[tail++] = v.id;
        prev[v.id] = q[i];
      }
    if (prev[end.id] < 0) return avoidPads ? route(start, end, false) : [];
    const path = [];
    for (let i = end.id; i !== start.id; i = prev[i]) path.push(nodes[i]);
    return path.reverse();
  }
  const guide = (p, b) => {
    let path = cache.get(p);
    if (
      !path?.length ||
      (!p.air &&
        !path[0].lift &&
        Math.abs(path[0].y - (p.y || 0)) > 2.6 &&
        !w.lifts.some(
          (l) => Math.abs(p.x - l.x) < 2 && Math.abs(p.z - l.z) < 2,
        )) ||
      Math.hypot(
        path.at(-1).x - b.x,
        path.at(-1).z - b.z,
        path.at(-1).y - (b.y || 0),
      ) > 3 ||
      Math.hypot(path[0].x - p.x, path[0].z - p.z) > 4
    ) {
      path = route(nearest(p), nearest(b));
      cache.set(p, path);
    }
    for (let i = Math.min(4, path.length - 1); i > 0; i--) {
      const n = path[i];
      if (
        Math.hypot(n.x - p.x, n.z - p.z) < 0.5 &&
        Math.abs(n.y - (p.y || 0)) < 0.66
      ) {
        path.splice(0, i);
        break;
      }
    }
    while (
      path.length &&
      Math.hypot(p.x - path[0].x, p.z - path[0].z) < 0.38 &&
      Math.abs((p.y || 0) - path[0].y) < 0.66
    )
      path.shift();
    // A pad fires before the runner reaches the target cell. Continue
    // steering at the destination instead of circling above that cell.
    if (p.air && p.dy > 0 && p.y > 2.1) {
      for (let i = 0; i < Math.min(3, path.length - 1); i++) {
        const from = path[i],
          to = path[i + 1];
        if (
          from.y === 0 &&
          to.y === 4 &&
          !to.lift &&
          Math.hypot(from.x - p.x, from.z - p.z) < 1.6
        ) {
          path.splice(0, i + 1);
          break;
        }
      }
    }
    const n = path[0];
    if (!n) return b;
    if (
      n.lift &&
      Math.abs(liftAt(w.t || 0) - 4) > 0.35 &&
      Math.abs((p.y || 0) - 4) < 0.3 &&
      !w.lifts.some(
        (l) => Math.abs(p.x - l.x) < 1.5 && Math.abs(p.z - l.z) < 1.5,
      )
    )
      return p;
    if (
      n.lift &&
      Math.abs((p.y || 0) - 4) > 0.5 &&
      Math.hypot(p.x - n.x, p.z - n.z) < 0.3
    )
      return p;
    return n;
  };
  guide.reset = (p) => cache.delete(p);
  guide.snap = (p) => {
    const n = nearest(p);
    if (
      !n ||
      n.lift ||
      n.pad ||
      Math.abs(n.y - p.y) > 1.25 ||
      Math.hypot(n.x - p.x, n.z - p.z) > 2.25
    )
      return null;
    return { x: n.x, y: n.y, z: n.z };
  };
  guide.path = (a, b) => route(nearest(a), nearest(b));
  return guide;
}
