import { nextSite, relayColor, relayLabel } from "./relay.js";
import { PREP } from "./rules.js";
import { supplies } from "./game.js";

// Only public objectives can be selected. The relay arrow looks ahead to
// the next turn. Distance and elevation always describe the final site.
export function signals(g) {
  const p = g.me,
    t = g.clock,
    online = g.opts.online;
  if (p.dead || g.done) return [];
  const list = [];
  function add(key, point, label, color, priority, ready = 0) {
    const dx = point.x - p.x,
      dz = point.z - p.z;
    const turn =
      key === g.routeKey &&
      g.relayPath?.find(
        (node, i) => i > 0 && Math.hypot(node.x - p.x, node.z - p.z) > 0.85,
      );
    const delta =
      (turn ? Math.atan2(turn.x - p.x, p.z - turn.z) : Math.atan2(dx, -dz)) -
      p.yaw;
    const distance = Math.hypot(dx, dz);
    const wait = Math.max(0, ready - t);
    list.push({
      key,
      next: key === "relay" ? nextSite(g)?.letter : undefined,
      point,
      label,
      color,
      distance,
      angle:
        !turn && distance < 0.1
          ? 0
          : Math.atan2(Math.sin(delta), Math.cos(delta)),
      elevation: (point.y || 0) - (p.y || 0),
      wait: Math.ceil(wait),
      expiry:
        (point.end ?? point.until)
          ? Math.max(0, Math.ceil((point.end ?? point.until) - t))
          : 0,
      score: priority + (wait > 2.4 ? 100 + wait : 0) + distance / 100,
    });
  }
  if (g.pin) add("pin", g.pin, "我的标记", "#ffce65", -1);
  if (g.rally?.until > t)
    add(
      "rally",
      g.rally,
      g.rally.by === p.id ? "已召集" : "队友集合",
      "#70defe",
      g.rally.by === p.id ? 4 : -2,
    );
  if (online && t < PREP - 2.4) return list;
  if (online && p.team) {
    for (const d of g.remains || [])
      if (d.id !== p.id && d.end > t)
        add("rem" + d.id + "-" + d.end, d, "残片", "#ff85cc", 3);
  } else {
    for (const d of g.drops) {
      if (d.type === 0 && p.hp >= p.max) continue;
      if (d.type === 2 && p.hunter && p.armor >= (p.full ? 500 : 50)) continue;
      const info = supplies[d.type];
      const active =
        (d.type === 1 && p.power > t) ||
        (d.type === 2 && !p.hunter && p.energy > t);
      const empty = !p.hunter && g.reserve?.[0] === 0 && !g.ammo?.[0];
      const priority =
        d.type === 0
          ? p.hp <= p.max * 0.5
            ? 0
            : 3
          : active
            ? 7
            : d.type === 2 && empty
              ? 1
              : 5;
      add(
        "box" + d.type,
        d,
        d.type === 2 && p.hunter ? "护盾" : info.name,
        info.color,
        priority,
        Math.max(online ? PREP : 0, d.ready),
      );
    }
  }
  if (g.relay) {
    const r = g.relay;
    add("relay", r, r.letter + " · " + relayLabel(r, p), relayColor(r, p), -3);
  }
  const o = g.objective;
  if (o?.type === "air" && !p.team && !p.hunter)
    add(
      "air" + o.lands,
      o,
      o.rare ? "稀有空投" : "空投",
      "#ffcc72",
      2,
      o.lands,
    );
  if (o?.type === "device" || (o?.type === "chest" && !p.prize))
    add(
      "rift",
      o,
      o.type === "device" ? "裂变装置" : "裂变宝箱",
      "#d7a6ff",
      o.type === "device" ? 4 : 1,
    );
  return list;
}

export function focusSignal(list, key) {
  if (key === "off") return null;
  return (
    list.find((s) => s.key === key) ||
    list.reduce((best, s) => (!best || s.score < best.score ? s : best), null)
  );
}

export function cycleSignal(g) {
  const list = signals(g);
  if (!list.length) return;
  const selected = focusSignal(list, g.focusKey);
  if (!selected) {
    g.focusKey = undefined;
    return;
  }
  const auto = focusSignal(list);
  const options = list.filter((s) => s !== auto);
  const next = options.indexOf(selected) + 1;
  g.focusKey = options[next]?.key ?? "off";
}
