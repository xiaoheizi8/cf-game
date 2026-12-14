import { hidden, fogged, canCast } from "../src/mutation.js";
import { clear, dist } from "../src/game.js";
import { pace } from "../src/rules.js";
import { unlock } from "../src/combat.js";

// 8 positions per side. Opposite sides alternate so the first seats are separated.
export const spawnPoints = (radius) =>
  Array.from({ length: 32 }, (_, id) => {
    const lane = [0, -8, 8, -4, 4, -12, 12, 15][Math.floor(id / 4)];
    const edge = (radius - 1.5) * (id % 2 ? -1 : 1);
    const pos = (lane * radius) / 18;
    return id % 4 < 2 ? { x: pos, z: edge } : { x: edge, z: -pos };
  });
export function fillRoster(roster, size, tempo = 1) {
  const kits = [
    [0, 3, 5],
    [2, 4, 7],
    [8, 9, 6],
    [0, 4, 10],
  ];
  for (let id = 0; id < size; id++) {
    if (roster.has(id)) continue;
    roster.set(id, {
      name: "AI·" + String(id + 1).padStart(2, "0"),
      loadout: kits[id % kits.length],
      bot: true,
      trinket: id % 3,
      strain: id % 3,
      tempo,
    });
  }
  return roster;
}
const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

// Make decisions at irregular intervals. Integrate movement at the normal room tick rate.
export function direct(c, match, dt) {
  const { sim } = c,
    p = sim.me,
    t = match.clock,
    brain = (c.brain ??= { next: 0, roam: 0, shot: 0 });
  const rate = pace(sim.opts.tempo);
  if (
    t >= brain.next ||
    brain.team !== p.team ||
    brain.foe?.team === p.team ||
    brain.foe?.dead
  ) {
    brain.team = p.team;
    brain.next = t + (0.17 + Math.random() * 0.2) / rate;
    let target = null,
      best = Infinity;
    const mist = fogged(p, match.progress.clouds, t);
    if (match.started)
      for (const a of match.units) {
        if (
          a.dead ||
          a.team === p.team ||
          hidden(p, a, t) ||
          (mist && dist(a, p) > 4)
        )
          continue;
        const cost =
          dist(a, p) +
          (clear(a, p, sim.boxes) ? 0 : 11) +
          (a.shield > 0 ? 4 : 0);
        if (cost < best) {
          target = a;
          best = cost;
        }
      }
    const o = match.progress.objective;
    if (o?.type === "device" && p.id % 4 === 1 && best > 4) target = o;
    if (target !== brain.foe) brain.shot = t + 0.14 + Math.random() * 0.27;
    brain.foe = target;
    if (t > brain.roam || !brain.goal || dist(p, brain.goal) < 1.6) {
      brain.goal =
        match.spawns[Math.floor(Math.random() * match.spawns.length)];
      brain.roam = t + (2 + Math.random() * 3) / rate;
    }
    if (!(brain.weave > t)) {
      brain.sign = Math.random() < 0.5 ? 1 : -1;
      brain.weave = t + (0.6 + Math.random()) / rate;
    }
    if (target && !(p.team && p.shield > 0)) {
      const d = dist(p, target);
      if (canCast(p, t) && d < 11 && Math.random() < 0.35)
        match.progress.cast(sim);
      if (unlock(sim) && Math.random() < 0.2) sim.transform();
      if (
        (p.team && d > 7 && d < 12 && p.hp > 90 && Math.random() < 0.23) ||
        (p.hunter && d < 5.5) ||
        (!p.team && !p.hunter && d < 4.5)
      )
        sim.ability();
      if (!p.team && !p.hunter && !sim.ammo[sim.slot]) sim.load();
    }
    const med = sim.drops[0];
    const loot =
      p.team &&
      match.progress.remains.find((a) => a.id !== p.id && dist(a, p) < 6);
    brain.pickup =
      best > 3 &&
      (o &&
      (o.type === "chest" || (o.type === "air" && !p.team && !p.hunter)) &&
      p.id % 3 === 1
        ? o
        : loot ||
          (!p.team && p.hp < 50 && med?.ready <= t && dist(p, med) < 8
            ? med
            : null));
    const goal = brain.pickup || target || brain.goal;
    brain.node = sim.guide(p, goal);
  }
  const b = brain.foe,
    seen =
      b &&
      !b.dead &&
      !hidden(p, b, t) &&
      (!b.type || (b.type === "device" && b.hp > 0)) &&
      p.team !== b.team &&
      clear(p, b, sim.boxes);
  const melee = !!(p.team || p.hunter),
    d = seen ? dist(p, b) : Infinity;
  const aim = seen ? b : brain.node;
  const heading = Math.atan2(aim.x - p.x, p.z - aim.z);
  const angle = turn(p.yaw, heading);
  const yaw =
    p.yaw +
    Math.sign(angle) * Math.min(Math.abs(angle), dt * (melee ? 6 : 4) * rate);
  let goal = brain.node;
  const directly = !brain.pickup && seen && clear(p, b, sim.boxes, 0.42);
  if (directly) goal = b;
  const path = Math.atan2(goal.x - p.x, p.z - goal.z) - yaw;
  const step = !directly
    ? 1
    : melee
      ? d > 1.4
        ? 1
        : 0
      : d < 7
        ? -1
        : d > 14
          ? 0.64
          : 0;
  const side = directly && !melee ? 0.64 * brain.sign : 0;
  let dx = Math.sin(path) * step + side,
    dz = Math.cos(path) * step;
  for (const other of match.units) {
    if (other === p || other.dead) continue;
    const x = p.x - other.x,
      z = p.z - other.z;
    if (Math.abs(x) > 1 || Math.abs(z) > 1) continue;
    const len = Math.hypot(x, z) || 0.01,
      k = Math.max(0, 1 - len) / len;
    dx += (x * Math.cos(yaw) + z * Math.sin(yaw)) * k;
    dz += (x * Math.sin(yaw) - z * Math.cos(yaw)) * k;
  }
  // Reduce crowd pressure in large classic rooms. Potential builds give humans earlier ranged upgrades.
  const large = match.units.length > 20;
  const infectedPace =
    match.progress.variant === 1 ? (large ? 0.79 : 0.84) : large ? 0.7 : 0.76;
  const speed =
    (p.team ? infectedPace : p.hunter ? 0.88 : 0.96) * Math.sqrt(rate);
  const attempt =
    seen &&
    t >= brain.shot &&
    Math.abs(angle) < 0.2 &&
    d < (melee ? sim.gun.range : 26) &&
    !sim.cool &&
    !sim.charge;
  const fire =
    attempt &&
    (melee ||
      Math.random() <
        (large ? 0.52 : 0.54) * (match.progress.variant === 1 ? 0.81 : 1));
  if (attempt)
    brain.shot =
      t +
      (p.team
        ? 0.86 + Math.random() * 0.26
        : melee
          ? 0.4
          : 0.14 + Math.random() * 0.13);
  if (fire && melee && d < 1.95 && Math.random() < 0.23) sim.heavy();
  c.at = t;
  c.input = { yaw, x: dx * speed, z: dz * speed, fire, pitch: 0 };
}
