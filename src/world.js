// Shared metres, ground at y=0. A surface is a horizontal rectangle or a linear ramp.
const inside = (p, o, pad = 0) =>
  Math.abs(p.x - o.x) < o.w / 2 + pad && Math.abs(p.z - o.z) < o.d / 2 + pad;
export const height = (p) => (p.y || 0) + (p.jump || 0);
export const liftAt = (t) =>
  Math.min(1, Math.max(0, 0.5 - 0.76 * Math.cos((t * Math.PI) / 4))) * 4;
export function createWorld(id) {
  const walls = [],
    floors = [],
    pads = [],
    lifts = [],
    glass = [],
    doors = [];
  const slab = (x, z, w, d, y, kind = "deck", grade = 0, axis = "x") =>
    floors.push({ x, z, w, d, y, kind, grade, axis });
  const wall = (x, z, w, d, h = 3, y = 0, kind = "stone") =>
    walls.push({ x, z, w, d, h, y, kind });
  const panel = (x, z, w, d, y, kind) => {
    wall(x, z, w, d, 2.8, y, kind);
    const o = walls.at(-1),
      arr = kind === "glass" ? glass : doors;
    o.index = arr.length;
    arr.push(o);
  };
  // Sunken passage with two ramps and a walkable bridge.
  const trench = id === 5 ? 16 : id === 6 ? 10 : -15;
  slab(0, (-30 + trench - 3) / 2, 60, 27 + trench, 0, "ground");
  slab(0, (30 + trench + 3) / 2, 60, 27 - trench, 0, "ground");
  slab(0, trench, 24, 6, -4, "basement");
  slab(0, trench, 24, 6, 0, "bridge");
  for (const s of [-1, 1]) {
    slab(25 * s, trench, 10, 6, 0, "ground");
    slab(16 * s, trench, 8, 6, -2, "ramp", s * 0.5);
    wall(0, trench + s * 3, 40, 0.18, 4, -4, "foundation");
    for (const j of [-1, 1])
      wall(j * 6, trench + s * 2.65, 1, 0.6, 3.9, -4, "column");
  }
  const building = (x, z, w, d, n, style) => {
    for (let i = 0; i < n; i++) {
      const y = 4 * i;
      slab(x, z, w, d, y + 4, style);
      for (const s of [-1, 1]) {
        wall(x + s * (w / 2 - 0.15), z, 0.3, d * 0.58, 4, y, style);
        wall(x + s * (w / 4 + 1), z - d / 2, w / 2 - 2, 0.28, 4, y, style);
        wall(
          x + s * (w / 4 + 1.3),
          z + d / 2 - 1.7,
          w / 2 - 2.6,
          0.32,
          3.8,
          y,
          style,
        );
        wall(x + s * (w / 2 - 0.3), z + d / 2 - 0.25, 0.5, 0.5, 4, y, "column");
        if (w >= 16) wall(x + s * 5, z - 1, 0.22, d * 0.45, 3.8, y, "room");
      }
      if (style === "lab") panel(x, z + d / 2 - 1.7, 5.2, 0.24, y, "door");
      if (i === 0) panel(x, z - d / 2, 4, 0.12, 0, "glass");
    }
  };
  // Overlapping flights run parallel. The return path is on the balcony behind each landing.
  function stairs(x, z, count) {
    for (let i = 0; i < count; i++) {
      slab(x, z, 10, 3, i * 4 + 2, "stairs", 0.4);
      slab(x - 6.5, z, 3, 3, i * 4, "landing");
      slab(x + 6.5, z, 3, 3, i * 4 + 4, "landing");
    }
  }
  if (id === 5) {
    building(0, -16, 28, 10, 5, "hotel");
    stairs(0, -9.5, 5);
    // Four flights around a service core. The landing meets the side entrance at each level.
    wall(-17.5, -18, 2, 2, 20, 0, "column");
    for (let i = 0; i < 5; i++) {
      const y = i * 4;
      slab(-15, -18, 2, 3, y + 0.5, "spiral", -1 / 3, "z");
      slab(-15, -20.5, 2, 2, y + 1);
      slab(-17.5, -20.5, 3, 2, y + 1.5, "spiral", -1 / 3);
      slab(-20, -20.5, 2, 2, y + 2);
      slab(-20, -18, 2, 3, y + 2.5, "spiral", 1 / 3, "z");
      slab(-20, -15.5, 2, 2, y + 3);
      slab(-17.5, -15.5, 3, 2, y + 3.5, "spiral", 1 / 3);
      slab(-15, -15.5, 2, 2, y + 4);
      slab(-15, -12.5, 2, 4, y + 4);
    }
    building(-20, -1, 9, 10, 1, "bar");
    // Pool promenade -> bar roof -> level two of the spiral stair.
    slab(-23, 9, 3, 10, 2, "linkRamp", -0.4, "z");
    slab(-23, -9, 3, 8, 6, "linkRamp", -0.5, "z");
    slab(-23, -14, 3, 2, 8, "linkDeck");
    slab(-18.75, -12.5, 5.5, 3, 8, "linkDeck");
    slab(-14, -6.8, 12, 3, 4);
    slab(-9, -8, 2, 6, 4);
    slab(15, 1, 4, 24, 4);
    slab(10.5, -9.5, 5, 3, 4, "skyglass");
    slab(19, 10, 5, 5, 4);
    slab(21, 4, 3, 8, 2, "slide", 0.5, "z");
    pads.push({ x: 0, z: 6 }, { x: -19, z: 6 });
    lifts.push({ x: 16, z: -13, w: 4, d: 4 });
    for (const s of [-1, 1]) {
      wall(7 * s, 8, 2, 2, 1.45, 0, "planter");
      wall(10 * s, 0, 3, 2, 2, 0, "bar");
    }
    wall(-15, 20, 4, 2, 1.7, 0, "car");
    // Leave a full navigation cell between the car edges and bridge piers.
    wall(5, trench + 0.6, 4, 1.9, 1.45, -4, "car");
    wall(-6, trench + 0.6, 4, 1.9, 1.45, -4, "car");
  } else if (id === 6) {
    building(-5, -15, 18, 10, 2, "church");
    stairs(-5, -8.5, 2);
    for (const s of [-1, 1]) {
      building(18 * s, 0, 8, 8, 1, "house");
      slab(18 * s, -8, 3, 8, 2, "ramp", 0.5, "z");
      wall(7 * s, 3, 4, 2, 1.9, 0, "ruin");
      wall(12 * s, 17, 6, 3, 2.3, 0, "ruin");
      wall(8 * s, trench + 1, 2, 1, 1.7, -4, "ruin");
    }
    slab(-15, -9, 3, 10, 4);
    // Close the east gap between the roof and the first stair landing.
    slab(8, -7.5, 10, 2.25, 4, "linkDeck");
    slab(14.5, -6.3125, 3, 4.625, 4, "linkDeck");
    pads.push({ x: 6, z: -10 }, { x: 17, z: 6 });
    lifts.push({ x: 6, z: -15, w: 4, d: 4 });
    wall(12, -16, 4, 6, 6, 0, "mill");
  } else if (id === 8) {
    // A pair of raised terminals linked above the service road.
    for (const s of [-1, 1]) {
      slab(s * 16, 0, 10, 16, 4, "apron");
      slab(s * 16, 13, 4, 10, 2, "ramp", -0.4, "z");
      slab(s * 16, -13, 4, 10, 2, "ramp", 0.4, "z");
      wall(s * 17, 0, 3.6, 6, 4, 0, "column");
      wall(s * 13, -3.5, 3, 0.5, 1.5, 4, "freight");
      wall(s * 6, 10, 4, 2, 2, 0, "freight");
      wall(s * 7, -8, 3, 4, 2.5, 0, "freight");
      wall(s * 6, 2, 2, 2, 3.7, 0, "column");
      lifts.push({ x: s * 22.5, z: 0, w: 3, d: 4 });
      pads.push({ x: s * 9, z: 6 });
    }
    slab(0, 2, 22, 4, 4, "apron");
    slab(0, -4, 4, 8, 4, "apron");
    // Board from the north service road. The transverse bridge avoids the glass.
    slab(0, -13, 4, 10, 2, "linkRamp", 0.4, "z");
    for (const s of [-1, 1]) slab(6.5 * s, -6.5, 9, 3, 4, "linkDeck");
    panel(0, -5, 3, 0.13, 4, "glass");
  } else if (id === 9) {
    building(-14, -3, 12, 10, 1, "ruin");
    building(14, 9, 12, 8, 1, "ruin");
    slab(-14, 7, 4, 10, 2, "ramp", -0.4, "z");
    slab(14, 18, 4, 10, 2, "ramp", -0.4, "z");
    // Reach the western high road from above the sunken passage.
    slab(-11, -13, 2.5, 8, 2, "linkRamp", 0.5, "z");
    slab(-11, -8.5, 2.5, 1, 4, "linkDeck");
    slab(-4, 0, 8, 3, 4);
    slab(0, 4, 3, 11, 4);
    slab(4, 8, 8, 3, 4);
    wall(0, 5, 1.5, 2, 3.8, 0, "column");
    wall(5, -5, 4, 3, 2, 0, "ruin");
    wall(16, -5, 4, 6, 5, 0, "tank");
    wall(9, -16, 6, 3, 2, -4, "ruin");
    wall(-6, 14, 4, 2, 1.65, 0, "car");
    wall(3, 14, 4, 2, 1.65, 0, "car");
    wall(-19, 14, 3, 4, 3.6, 0, "ruin");
    lifts.push({ x: -22, z: -3, w: 4, d: 4 }, { x: 22, z: 9, w: 4, d: 4 });
    pads.push({ x: -4, z: -3 }, { x: 4, z: 5 });
  } else {
    building(0, 14, 20, 8, 2, "lab");
    stairs(0, 19.5, 2);
    for (const s of [-1, 1]) {
      building(17 * s, -1, 9, 12, 2, "lab");
      slab(17 * s, 10, 3, 10, 2, "ramp", -0.4, "z");
      slab(12 * s, 11, 8, 2, 4);
      slab(9 * s, -4, 2, 16, 4);
      slab(12 * s, -6, 6, 2, 4);
      // Reach both sealed roofs via the exterior switchbacks, then cross
      // to the central roof above the lower inspection galleries.
      slab(23 * s, 4, 3, 2, 4, "linkDeck");
      slab(23 * s, -1, 3, 8, 6, "linkRamp", -0.5, "z");
      slab(23 * s, -6, 3, 2, 8, "linkDeck");
      slab(11.25 * s, 9, 2.5, 12, 8, "linkDeck");
      wall(5 * s, 4, 3, 3, 3, 0, "tank");
      wall(6 * s, -8, 3.6, 3, 5, 0, "tank");
      lifts.push({ x: 11 * s, z: 2, w: 3, d: 4 });
      pads.push({ x: 11 * s, z: -10 });
    }
    slab(0, -11, 18, 2, 4);
  }
  const solids = walls.concat(
    floors
      .filter((o) => !o.grade)
      .map((o) => ({ ...o, h: 0.22, y: o.y - 0.22 })),
  );
  const perches =
    id === 8
      ? [
          { x: -16, z: 0, y: 4 },
          { x: 16, z: 0, y: 4 },
          { x: 0, z: -7, y: 4 },
        ]
      : id === 9
        ? [
            { x: -14, z: -3, y: 4 },
            { x: 14, z: 9, y: 4 },
            { x: 0, z: 5, y: 4 },
          ]
        : id === 5
          ? [
              { x: 0, y: 20, z: -16 },
              { x: 15, z: 8, y: 4 },
              { x: -22, z: 0, y: 4 },
            ]
          : id === 6
            ? [
                { x: 0, z: -13, y: 8 },
                { x: 18, z: 1, y: 4 },
                { x: -18, z: 1, y: 4 },
              ]
            : [
                { x: 0, z: 14, y: 8 },
                { x: 0, z: -11, y: 4 },
                { x: 17, z: 0, y: 4 },
              ];
  const platforms = lifts.map((o) => ({
    ...o,
    y: -0.23,
    h: 0.23,
    kind: "lift",
  }));
  solids.push(...platforms);
  const world = {
    platforms,
    perches,
    id,
    walls,
    floors,
    pads,
    glass,
    lifts,
    doors,
    solids,
    trench,
    broken: 0,
    open: 0,
  };
  Object.defineProperty(walls, "world", { value: world });
  return world;
}
export function ground(o, x, z) {
  return o.y + o.grade * (o.axis === "x" ? x - o.x : z - o.z);
}
export function updateWorld(w, t, units) {
  if (!w || w.t === t) return;
  w.t = t;
  w.open = 0;
  for (const o of w.platforms) o.y = liftAt(t) - o.h;
  for (const o of w.doors) {
    if (
      units.some(
        (p) => !p.dead && Math.abs((p.y || 0) - o.y) < 2 && inside(p, o, 2.3),
      )
    )
      o.until = t + 1;
    if (o.until > t) w.open |= 1 << o.index;
  }
}
export const disabled = (w, o) =>
  (o.kind === "glass" && w.broken & (1 << o.index)) ||
  (o.kind === "door" && w.open & (1 << o.index));
export function canStand(p, w, y = p.y || 0, nav = false) {
  for (const o of w.walls)
    if (
      y < o.y + o.h - 0.01 &&
      y + 1.92 > o.y &&
      inside(p, o, 0.39) &&
      !disabled(w, o) &&
      !(nav && o.kind === "door")
    )
      return false;
  return true;
}
// Horizontal motion can carry a jumping player over a low wall. The same
// footprint used by canStand must support the descent, including trench lips.
function support(w, p, top, base) {
  for (const o of w.walls) {
    const roof = o.y + o.h;
    if (
      roof > base &&
      roof <= top + 0.01 &&
      inside(p, o, 0.39) &&
      !disabled(w, o)
    )
      base = roof;
  }
  return base;
}
function surface(w, p, top, t) {
  let best = -100;
  for (const o of w.floors)
    if (inside(p, o, 0.002)) {
      const h = ground(o, p.x, p.z);
      if (h <= top + 0.0001 && h > best) best = h;
    }
  if (t != null)
    for (const o of w.lifts)
      if (inside(p, o)) {
        const h = liftAt(t);
        if (h <= top + 0.001 && h > best) best = h;
      }
  return best;
}
export function walk(w, p, dx, dz, t, r) {
  if (
    dz < 0 &&
    p.x > 19.5 &&
    p.x < 22.5 &&
    p.z > 0 &&
    p.z < 8 &&
    Math.abs(p.y - p.z * 0.5) < 0.35
  )
    dz *= 1.42;
  const step = (x, z) => {
    if (Math.max(Math.abs(x), Math.abs(z)) >= r - 0.45) return;
    const dest = { x, z },
      y = p.y || 0,
      h = support(w, dest, y, surface(w, dest, y + 0.36, t));
    if (h < -5 || !canStand(dest, w, Math.max(y, h))) return;
    for (const o of w.floors)
      if (inside(dest, o)) {
        const a = ground(o, x, z);
        if (a > y + 0.36 && a < Math.max(h, y) + 2.1) return;
      }
    p.x = x;
    p.z = z;
    if (h > y || (!p.air && h > y - 0.36)) p.y = h;
  };
  if (dx) step(p.x + dx, p.z);
  if (dz) step(p.x, p.z + dz);
}
export function fall(w, p, t, dt, jump, scale = 1) {
  let y = p.y || 0;
  const lift = w.lifts.find((o) => inside(p, o));
  if (lift && !p.air && Math.abs(y - liftAt(t - dt)) < 0.15) y = liftAt(t);
  const base = support(w, p, y, surface(w, p, y + 0.18, t));
  if (!p.air && y - base < 0.22) {
    const pad =
      w.pads.some((o) => Math.hypot(p.x - o.x, p.z - o.z) < 1.36) &&
      y < 0.3 &&
      y >= 0;
    if (pad || jump) {
      p.dy = pad ? 14.6 : 5.7 * scale;
      p.air = true;
    }
  }
  p.dy = (p.dy || 0) - 16 * dt;
  let next = y + p.dy * dt;
  if (p.dy > 0)
    for (const o of w.walls) {
      const ceiling = o.y - 1.92;
      if (
        y <= ceiling &&
        next > ceiling &&
        inside(p, o, 0.39) &&
        !disabled(w, o)
      ) {
        next = ceiling;
        p.dy = 0;
      }
    }
  if (p.dy > 0)
    for (const o of w.floors)
      if (inside(p, o)) {
        const ceiling = ground(o, p.x, p.z) - 2.14;
        if (y <= ceiling && next > ceiling) {
          next = ceiling;
          p.dy = 0;
        }
      }
  if (base < -5) {
    p.y = 0;
    p.dy = 0;
    p.air = false;
    return;
  }
  if (next <= base + 0.005) {
    p.y = base;
    p.dy = 0;
    p.air = false;
  } else {
    p.y = next;
    p.air = true;
  }
}
export function trace(w, a, b, pad = 0, contact = null) {
  const x = b.x - a.x || 1e-9,
    z = b.z - a.z || 1e-9,
    y = height(a) + (a.crouch ? 1.08 : 1.5),
    dy = height(b) + (b.crouch ? 1.08 : 1.5) - y || 1e-9;
  let near = 1,
    obj = null;
  for (const o of w.solids) {
    if (disabled(w, o)) continue;
    const u = (o.x - a.x) / x,
      v = (o.z - a.z) / z,
      du = (o.w / 2 + pad) / Math.abs(x),
      dv = (o.d / 2 + pad) / Math.abs(z);
    const start = Math.max(0, u - du, v - dv),
      end = Math.min(near, u + du, v + dv);
    if (start >= end) continue;
    const lo = (o.y - y) / dy,
      hi = (o.y + o.h - y) / dy;
    const enter = Math.max(start, Math.min(lo, hi));
    if (enter < Math.min(end, Math.max(lo, hi))) {
      near = enter;
      obj = o;
    }
  }
  for (const o of w.floors)
    if (o.grade) {
      const slope = o.grade * (o.axis === "x" ? x : z);
      const u = (ground(o, a.x, a.z) - y) / (dy - slope || 1e-9);
      if (u > 0 && u < near && inside({ x: a.x + u * x, z: a.z + u * z }, o)) {
        near = u;
        obj = o;
      }
    }
  if (contact && obj)
    Object.assign(contact, {
      x: a.x + x * near,
      y: y + dy * near,
      z: a.z + z * near,
    });
  return obj;
}
export function breakPane(w, p, pitch, range) {
  if (!w) return false;
  const end = {
    x: p.x + Math.sin(p.yaw) * range,
    z: p.z - Math.cos(p.yaw) * range,
    y: height(p) + Math.tan(pitch) * range,
  };
  end.crouch = p.crouch;
  const hit = trace(w, p, end);
  if (hit?.kind !== "glass") return false;
  w.broken |= 1 << hit.index;
  return true;
}
