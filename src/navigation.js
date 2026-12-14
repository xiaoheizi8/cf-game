import { canStand, ground, liftAt } from "./world.js";
// One-metre walkable cells. Portals connect adjacent heights, lifts and launch pads.
export function meshRoutes(w) {
  const columns = new Map(),
    nodes = [],
    cache = new WeakMap();
  const key = (x, z) => x + z * 80;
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
  for (const l of w.lifts)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) add(l.x + i, l.z + j, 4, true);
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
            w.floors.some(
              (f) =>
                f.grade &&
                Math.abs(ground(f, n.x, n.z) - n.y) < 0.01 &&
                Math.abs(ground(f, v.x, v.z) - v.y) < 0.01,
            ))
        )
          n.edges.push(v);
      }
    if (n.lift) {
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
  const prev = new Int32Array(nodes.length),
    q = new Int32Array(nodes.length);
  function route(start, end) {
    if (!start || !end) return [];
    prev.fill(-1);
    prev[start.id] = start.id;
    q[0] = start.id;
    let tail = 1;
    for (let i = 0; i < tail && prev[end.id] < 0; i++)
      for (const v of nodes[q[i]].edges) {
        if (prev[v.id] >= 0) continue;
        q[tail++] = v.id;
        prev[v.id] = q[i];
      }
    if (prev[end.id] < 0) return [];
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
  guide.path = (a, b) => route(nearest(a), nearest(b));
  return guide;
}
