import { clear, free, guideFor } from "./game.js";
import { routePoints } from "./routeView.js";
import { focusSignal, signals } from "./signals.js";

export const layerName = (y) =>
  y < 0 ? "地下" : y === 0 ? "地面" : 1 + y / 4 + " 层";
export function describeRoute(path) {
  let length = 0,
    via = "";
  if (!path?.length) return null;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    const d = Math.hypot(a.x - b.x, a.z - b.z),
      dy = b.y - a.y;
    length += Math.hypot(d, dy);
    if (!via && Math.abs(dy) > 0.15)
      via =
        Math.abs(dy) > 2
          ? d < 0.25
            ? "乘升降机"
            : "使用跳台"
          : dy > 0
            ? "沿坡道上行"
            : "沿坡道下行";
  }
  return { via, length: Math.round(length) };
}
export function layers(g) {
  if (!g.world) return [0];
  const top = Math.max(...g.world.floors.map((f) => f.y));
  return Array.from({ length: Math.floor(top / 4) + 2 }, (_, i) => (i - 1) * 4);
}
export function rallyWait(g) {
  return Math.max(
    0,
    Math.ceil(
      Math.max(g.rallyAt || 0, g.rally ? g.rally.start + 4 : 0) - g.clock,
    ),
  );
}
export function callReady(g) {
  const p = g.me;
  return (
    g.opts.online &&
    !p.dead &&
    !p.out &&
    !p.air &&
    !p.jump &&
    !g.done &&
    !g.stalled &&
    !rallyWait(g)
  );
}
// Only personal waypoints accept map coordinates. Team calls always use
// the caller's actual position, chosen by the authoritative simulation.
export function pinAt(g, x, y, z) {
  if (
    ![x, y, z].every(Number.isFinite) ||
    !layers(g).includes(y) ||
    Math.max(Math.abs(x), Math.abs(z)) > g.radius
  )
    return false;
  const guide = g.guide || (g.mapGuide ??= guideFor(g.boxes, g.radius));
  let point = { x, y, z };
  if (guide.snap) point = guide.snap(point);
  else if (!free(point, g.boxes, g.radius)) {
    point = null;
    for (let step = 1; step <= 5 && !point; step++)
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8,
          tryPoint = {
            x: x + Math.cos(a) * step * 0.4,
            y: 0,
            z: z + Math.sin(a) * step * 0.4,
          };
        if (free(tryPoint, g.boxes, g.radius)) {
          point = tryPoint;
          break;
        }
      }
  }
  if (!point || !free(point, g.boxes, g.radius)) return false;
  const path = routePoints(guide, g.me, point, g.boxes);
  if (!path.length && !arrived(g, point)) return false;
  g.pin = point;
  g.focusKey = "pin";
  g.relayPath = path;
  g.routeKey = "pin";
  return true;
}
export function arrived(g, p) {
  return (
    !g.me.air &&
    !g.me.jump &&
    Math.abs((g.me.y || 0) - (p.y || 0)) < 0.5 &&
    Math.hypot(g.me.x - p.x, g.me.z - p.z) < 1.25 &&
    clear(g.me, p, g.boxes)
  );
}
export function choosePoint(g, key) {
  if (key == null) g.pin = null;
  g.focusKey = key;
  const s = focusSignal(signals(g), key);
  g.routeKey = s?.key;
  g.relayPath =
    s && key
      ? routePoints(
          g.guide || (g.mapGuide ??= guideFor(g.boxes, g.radius)),
          g.me,
          s.point,
          g.boxes,
        )
      : null;
}
