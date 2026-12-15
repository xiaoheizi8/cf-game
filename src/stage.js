import { PREP } from "./rules.js";
import { height } from "./world.js";
import { level } from "./mutation.js";

export function lastStand(game) {
  if (
    !game.opts.online ||
    game.clock < PREP ||
    game.done ||
    game.me.team ||
    game.me.dead
  )
    return false;
  return !game.all.some((p) => p.id !== game.me.id && !p.team && !p.dead);
}

// Keep the hit pause on the view model. The room clock, movement and attack
// recovery are never paused, and the view catches up before the next attack.
export function bladeTime(t, m, h) {
  if (!m || !h || m.id !== h.id || h.t < m.start || t < h.t || m.wind) return t;
  const elapsed = t - h.t;
  const hold = Math.min(
    m.heavy ? 0.056 : 0.032,
    (m.start + m.duration - h.t) * 0.24,
  );
  if (hold <= 0 || elapsed >= hold * 3) return t;
  return elapsed < hold ? h.t : t - (hold * 3 - elapsed) * 0.5;
}

export function transition(g, a, t, infected) {
  const role = infected ? 1 + level(a) : a.hunter ? 10 : 0;
  if (g.role != null && role !== g.role && role && !a.dead) g.shift = t;
  g.role = role;
  const age = t - (g.shift ?? -2);
  g.morph = age >= 0 && age < 0.78 ? Math.sin((Math.PI * age) / 0.78) : 0;
  if (a.dead) g.down ??= t;
  else g.down = null;
}

// Retain a detailed rig across small depth changes at the crowd cutoff.
// Actors inside the guaranteed radius stay ahead of the optional slots.
export function detailRank(gait, a, t, frame) {
  const d = gait.distance;
  if (d < 8) return d;
  const retained = gait.detailFrame === frame - 1;
  const m = a.motion;
  const active = m && t >= m.start && t < m.start + m.duration;
  return Math.max(
    8,
    d - (retained ? 1.35 : 0) - (active ? 1.8 : 0) - (gait.morph > 0 ? 1 : 0),
  );
}

export function delivery(drop, t, online, ceiling = 10) {
  const eta = (drop.ready || (online ? PREP : 0)) - t;
  if (eta > 2.4) return null;
  const u = Math.max(0, eta / 2.4);
  return {
    height: ceiling * u * (0.44 + 0.56 * u),
    flying: u > 0,
    land: eta <= 0 ? Math.max(0, 1 + eta / 0.48) : 0,
  };
}

// Only cull when one opaque wall covers the whole padded silhouette.
// Compute the two extreme projections on its mid-plane. Transparent panes,
// openable doors and partial cover must keep the character visible.
export function opaqueWalls(boxes) {
  return boxes.filter(
    (o) =>
      !["glass", "door", "car"].includes(o.kind) &&
      (o.h ?? 3) > 1.65 &&
      Math.max(o.w, o.d) > 1.8,
  );
}
export function covered(eye, a, walls) {
  const dx = a.x - eye.x,
    dz = a.z - eye.z;
  const foot = height(a),
    r = a.boss || a.carrier ? 1.48 : 1.15;
  for (const o of walls) {
    const alongX = o.d > o.w;
    const depth = alongX ? dx : dz;
    const offset = alongX ? o.x - eye.x : o.z - eye.z;
    if (offset * depth <= 0 || Math.abs(offset) >= Math.abs(depth) - r)
      continue;
    const lo = offset / (depth + Math.sign(depth) * r);
    const hi = offset / (depth - Math.sign(depth) * r);
    const x = alongX ? eye.z : eye.x,
      mid = alongX ? o.z : o.x;
    const delta = alongX ? dz : dx;
    const width = (alongX ? o.d : o.w) * 0.5;
    if (
      Math.abs(x + lo * delta - mid) + r * lo > width ||
      Math.abs(x + hi * delta - mid) + r * hi > width
    )
      continue;
    const z0 = foot - 0.1 - eye.y,
      z1 = foot + 2.55 - eye.y;
    const base = o.y || 0;
    if (
      eye.y + Math.min(z0 * lo, z0 * hi) > base &&
      eye.y + Math.max(z1 * lo, z1 * hi) < base + (o.h ?? 2.85)
    )
      return true;
  }
  return false;
}
