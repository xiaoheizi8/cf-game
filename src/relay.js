// Each site is an authored, walkable floor. Keep the height: several sites
// share horizontal coordinates with a tunnel, a room or a roof.
const routes = [
  [
    [0, 0],
    [-7, -5],
    [7, 5],
  ],
  [
    [0, 0],
    [-9, -5],
    [9, 5],
  ],
  [
    [-2, -3],
    [-14, -1],
    [14, 1],
  ],
  [
    [-1, -4],
    [-17, -1],
    [17, 1],
  ],
  [
    [-5, 3],
    [-15, 7],
    [15, -7],
  ],
  [
    [-3, -2],
    [-19, 0, 4],
    [0, 16, -4],
  ],
  [
    [-3, -2],
    [17, 0, 4],
    [-17, 0, 4],
  ],
  [
    [-3, -2],
    [0, -15, -4],
    [17, -1, 4],
  ],
  [
    [-3, -2],
    [-17, 0, 4],
    [17, 0, 4],
  ],
  [
    [4, 0],
    [-17, -1, 4],
    [17, 8, 4],
  ],
];
export const sites = routes.map((row) =>
  row.map(([x, z, y = 0], i) => ({ x, z, y, letter: "ABC"[i], radius: 2.5 })),
);
export const rotation = 30;
export function nextSite(g) {
  if (!g.hot || !g.relay) return null;
  const remaining = g.relay.end - g.clock;
  if (remaining > 5 || g.time <= remaining + 1e-6) return null;
  return sites[g.opts.map][Math.round(g.relay.end / rotation) % 3];
}
export const targetScore = (ffa) => (ffa ? 18 : 45);
export const titleFor = (ffa) => (ffa ? "个人热区" : "团队热区");
export function relayAt(map, index, start, end, supply = false) {
  return {
    ...sites[map][index % 3],
    start,
    end,
    supply,
    team: null,
    contested: false,
    charge: 0,
    owner: null,
    claimed: null,
  };
}
export function insideRelay(a, r, boxes, clear) {
  if (
    !r ||
    a.dead ||
    a.out ||
    a.shield > 0 ||
    a.air ||
    a.jump > 0 ||
    Math.abs((a.y || 0) - r.y) > 0.45
  )
    return false;
  return (
    (a.x - r.x) ** 2 + (a.z - r.z) ** 2 <= r.radius ** 2 && clear(a, r, boxes)
  );
}
// Ties freeze the current charge. Leaving drains it. A challenger must
// start their own charge instead of taking the previous team's last tick.
export function advanceRelay(r, units, boxes, clear, dt) {
  if (r.claimed != null) return false;
  r.team = null;
  r.contested = false;
  for (const a of units) {
    if (!insideRelay(a, r, boxes, clear)) continue;
    if (r.team != null && r.team !== a.team) {
      r.contested = true;
      r.team = null;
      return false;
    }
    r.team = a.team;
  }
  if (r.team == null) {
    r.charge = Math.max(0, r.charge - dt);
    return false;
  }
  if (r.owner !== r.team) {
    r.charge = 0;
    r.owner = r.team;
  }
  r.charge += dt / (r.supply ? 2 : 1);
  if (r.charge + 1e-7 < 1) return false;
  if (r.supply) {
    r.claimed = r.team;
    r.charge = 1;
  } else r.charge = Math.max(0, r.charge - 1);
  return true;
}
export function relayColor(r, me) {
  const side = r.claimed ?? r.team;
  return r.contested
    ? "#ffc356"
    : side == null
      ? "#82f7df"
      : side === me.team
        ? "#57c9ff"
        : "#ff8062";
}
export function relayLabel(r, me) {
  if (r.claimed != null)
    return r.claimed === me.team ? "补给已接通" : "对方已接通";
  if (r.contested) return "争夺中";
  if (r.team == null) return r.supply ? "补给信标" : "等待占领";
  return r.team === me.team ? (r.supply ? "接通中" : "我方占领") : "对方占领";
}
function restore(p, t) {
  p.hp = Math.min(p.max, p.hp + Math.ceil(p.max * 0.15));
  p.surge = Math.max(p.surge || 0, t + 6);
}
export function grantRelay(sim, t) {
  const p = sim.me;
  restore(p, t);
  if (!p.team && !p.hunter) {
    const w = sim.kit[0];
    if (sim.stowed)
      sim.stowed[1] = Math.min(sim.capacity(w), sim.stowed[1] + w.cap);
    else sim.reserve[0] = Math.min(sim.capacity(w), sim.reserve[0] + w.cap);
  }
}
// The server and offline simulation own all objective state.
export function tickRelay(g, dt, clear) {
  const t = g.clock;
  if (g.hot) {
    if (t + 1e-8 >= g.relay.end) {
      // Split the step at the boundary. Count the last fraction at the old site.
      const previous = Math.max(0, Math.min(dt, g.relay.end - t + dt));
      if (previous > 0) scoreRelay(g, previous, clear);
      if (g.done || g.time <= 0) return;
      const turn = Math.floor((t + 1e-8) / rotation);
      dt = Math.max(0, t - turn * rotation);
      g.relay = relayAt(
        g.opts.map,
        turn,
        turn * rotation,
        (turn + 1) * rotation,
      );
      for (const a of g.all) {
        g.guide?.reset?.(a);
        a.think = 0;
      }
      g.emit("rotate");
    }
  } else if (
    g.bio &&
    !g.opts.online &&
    !g.intermission &&
    t >= g.beaconAt &&
    !g.relay
  ) {
    g.relay = relayAt(g.opts.map, g.wave - 1, t, t + 22, true);
    g.beaconAt = Infinity;
    g.emit("rotate");
  }
  const r = g.relay;
  if (!r) return;
  if (t >= r.end || g.intermission > 0) {
    g.relay = null;
    return;
  }
  if (dt > 1e-8) scoreRelay(g, dt, clear);
}
function scoreRelay(g, dt, clear) {
  const r = g.relay,
    t = g.clock;
  if (!advanceRelay(r, g.all, g.boxes, clear, dt)) return;
  if (r.supply) {
    r.end = t + 1.6;
    if (!r.claimed) {
      grantRelay(g, t);
      g.emit("relay");
    } else {
      for (const a of g.all)
        if (a.team === r.claimed && insideRelay(a, r, g.boxes, clear))
          restore(a, t);
    }
    return;
  }
  for (const a of g.all)
    if (a.team === r.team && insideRelay(a, r, g.boxes, clear)) a.hold++;
  g.score[r.team]++;
  if (g.score[r.team] >= targetScore(g.ffa)) g.finish(r.team === g.me.team);
}
export function relayRanks(units) {
  return units
    .map((a) => ({
      id: a.id,
      name: a.name,
      k: a.k,
      d: a.d,
      damage: Math.floor(a.dealt || 0),
      points: a.hold || 0,
    }))
    .sort(
      (a, b) => b.points - a.points || b.k - a.k || a.d - b.d || a.id - b.id,
    );
}
