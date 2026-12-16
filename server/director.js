import { hidden, fogged, canCast } from "../src/mutation.js";
import { clear, dist } from "../src/game.js";
import { pace, PREP } from "../src/rules.js";
import { unlock } from "../src/combat.js";

// 8 positions per side. Opposite sides alternate so the first seats are separated.
export const spawnPoints = (radius) =>
  Array.from({ length: 32 }, (_, id) => {
    const lane = [0, -8, 8, -4, 4, -12, 12, 15][Math.floor(id / 4)];
    const edge = (radius - 1.5) * (id % 2 ? -1 : 1);
    const pos = (lane * radius) / 18;
    return id % 4 < 2 ? { x: pos, z: edge } : { x: edge, z: -pos };
  });
export function fillRoster(roster, size, tempo = 1, level = 1) {
  const kits = [
    [0, 3, 5],
    [2, 4, 7],
    [8, 9, 6],
    [0, 4, 10],
    [12, 3, 16],
    [13, 4, 15],
    [11, 9, 14],
  ];
  for (let id = 0; id < size; id++) {
    if (roster.has(id)) continue;
    roster.set(id, {
      name: "AI·" + String(id + 1).padStart(2, "0"),
      loadout: kits[id % kits.length],
      bot: true,
      skin: id % 4,
      trinket: id % 3,
      strain: id % 6,
      level,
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
  const style = p.id % 4;
  const leader = match.units.find((u) => !u.bot);
  const edge = leader ? leader.k - leader.d : 0;
  const rank = Math.min(
    3,
    Math.max(
      0,
      sim.opts.level +
        (match.started && t > 36
          ? Math.max(-0.36, Math.min(0.36, edge * 0.07))
          : 0),
    ),
  );
  const instinct = [0.94, 1.07, 1, 0.91][style];
  const rate = pace(sim.opts.tempo) * (0.84 + 0.16 * rank) * instinct;
  if (
    t >= brain.next ||
    brain.team !== p.team ||
    brain.foe?.team === p.team ||
    brain.foe?.dead
  ) {
    brain.team = p.team;
    brain.next = t + (0.17 + Math.random() * 0.2) / rate;
    if (!brain.checked || t >= brain.checked) {
      brain.checked = t + 1.1 + match.random() * 0.65;
      brain.mate = null;
      let score = Infinity;
      for (const mate of match.units) {
        if (mate === p || mate.dead || mate.team !== p.team) continue;
        const d = dist(mate, p);
        const priority = d + (mate.bot ? 2 : 0) - (mate.hunter ? 4 : 0);
        if (d > 3 && d < 16 && priority < score) {
          score = priority;
          brain.mate = mate;
        }
      }
      brain.look = (match.random() - 0.5) * 0.82;
      if (!match.started && style === 3 && match.random() < 0.3)
        brain.rest = t + 0.36 + match.random() * 0.48;
    }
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
          (p.team ? (match.focus?.get(a.id) || 0) * 0.9 : 0) +
          (clear(a, p, sim.boxes) ? 0 : 11) +
          (a.shield > 0 ? 4 : 0) -
          (a.hp < a.max * 0.28 ? rank : 0) -
          (a === brain.foe ? 1 : 0);
        if (cost < best) {
          target = a;
          best = cost;
        }
      }
    const o = match.progress.objective;
    if (o?.type === "device" && p.id % 4 === 1 && best > 4) target = o;
    if (target !== brain.foe)
      brain.shot = t + (0.14 + Math.random() * 0.27) / rate;
    if (brain.focusId != null) {
      match.focus.set(
        brain.focusId,
        Math.max(0, (match.focus.get(brain.focusId) || 0) - 1),
      );
      brain.focusId = null;
    }
    if (p.team && target && !target.type) {
      match.focus ??= new Map();
      brain.focusId = target.id;
      match.focus.set(target.id, (match.focus.get(target.id) || 0) + 1);
    }
    brain.foe = target;
    if (t > brain.roam || !brain.goal || dist(p, brain.goal) < 1.6) {
      const climb = sim.world && !match.started && p.id % 3 === 0 && t < 15;
      brain.goal = climb
        ? sim.world.perches[Math.floor(p.id / 3) % 3]
        : match.spawns[Math.floor(Math.random() * match.spawns.length)];
      brain.roam = t + (climb ? 18 : (2 + Math.random() * 3) / rate);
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
      if (!p.team && !p.hunter && !sim.ammo[sim.slot] && !(p.energy > t)) {
        const usable = (i) => sim.ammo[i] + sim.reserve[i] > 0;
        if (sim.reserve[sim.slot]) sim.load();
        else sim.switch(usable(0) ? 0 : usable(1) ? 1 : 2);
      }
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
    const beacon = match.relay;
    if (
      beacon &&
      beacon.claimed == null &&
      p.id % 3 === 1 &&
      dist(p, beacon) < 21 &&
      best > 2.5 &&
      !(p.veil > t)
    )
      brain.pickup = beacon;
    const mate = brain.mate;
    const regroup =
      !p.team &&
      !p.hunter &&
      style === 0 &&
      mate &&
      !mate.dead &&
      !mate.team &&
      best > 6 &&
      dist(p, mate) > 5;
    if (style === 1 && !p.team && best > 6 && !brain.pickup)
      brain.pickup = sim.drops.find(
        (d) => d.ready <= t && dist(d, p) < 12 && d.type !== 0,
      );
    const goal =
      brain.pickup || (regroup ? mate : null) || target || brain.goal;
    brain.gather = !!regroup;
    brain.crouch =
      style === 3 &&
      target &&
      best > 8 &&
      best < 17 &&
      !p.team &&
      !p.hunter &&
      clear(p, target, sim.boxes) &&
      !brain.pickup;
    if (t > (brain.stuckAt || 0)) {
      if (
        brain.last &&
        dist(p, brain.last) < 0.35 &&
        dist(p, goal) > 2 &&
        brain.node !== p
      ) {
        sim.guide.reset?.(p);
        brain.escape = t + 0.55;
        brain.sign *= -1;
        brain.roam = 0;
      }
      brain.last = { x: p.x, z: p.z, y: p.y };
      brain.stuckAt = t + 1.6;
    }
    brain.node =
      beacon &&
      goal === beacon &&
      dist(p, beacon) < 1.25 &&
      clear(p, beacon, sim.boxes)
        ? p
        : sim.guide(p, goal);
  }
  if (sim.world && brain.node && brain.node !== p && dist(p, brain.node) < 0.67)
    brain.next = 0;
  const b = brain.foe,
    seen =
      b &&
      !b.dead &&
      !hidden(p, b, t) &&
      (!b.type || (b.type === "device" && b.hp > 0)) &&
      p.team !== b.team &&
      clear(p, b, sim.boxes);
  const melee = !sim.gun.cap,
    d = seen ? dist(p, b) : Infinity;
  const aim = seen ? b : brain.node;
  const heading =
    Math.atan2(aim.x - p.x, p.z - aim.z) + (seen ? 0 : (brain.look || 0) * 0.6);
  const angle = turn(p.yaw, heading);
  const yaw =
    p.yaw +
    Math.sign(angle) * Math.min(Math.abs(angle), dt * (melee ? 6 : 4) * rate);
  let goal = brain.node;
  const directly =
    !brain.gather && !brain.pickup && seen && clear(p, b, sim.boxes, 0.42);
  if (directly) goal = b;
  const path = Math.atan2(goal.x - p.x, p.z - goal.z) - yaw;
  const step =
    goal === p
      ? 0
      : !directly
        ? 1
        : melee
          ? d > 1.4
            ? 1
            : 0
          : d < [6, 7, 5, 9][style]
            ? -1
            : d > [13, 15, 10, 16][style]
              ? 0.64
              : 0;
  const side = directly
    ? melee
      ? d > 3 && d < 9 && style === 2
        ? 0.4 * brain.sign
        : 0
      : brain.crouch
        ? 0.12 * brain.sign
        : 0.64 * brain.sign
    : 0;
  let dx =
      Math.sin(path) * step +
      side +
      (brain.escape > t && !directly ? brain.sign * 0.65 : 0),
    dz = Math.cos(path) * step;
  for (const other of match.units) {
    if (other === p || other.dead || Math.abs(other.y - p.y) > 1.5) continue;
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
  // On compact maps six initial carriers start almost within reach.
  // Ease pursuit for five seconds and ramp back up over the next fifteen.
  const entry =
    match.units.length >= 32 && sim.radius < 26
      ? Math.min(1, Math.max(0, (PREP + 20 - t) / 15))
      : 0;
  const speed =
    (p.team ? infectedPace * (1 - 0.27 * entry) : p.hunter ? 0.88 : 0.96) *
    Math.sqrt(rate);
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
        (large ? 0.52 : 0.54) *
          (0.82 + 0.18 * rank) *
          (match.progress.variant === 1 ? 0.81 : 1));
  if (attempt)
    brain.shot =
      t +
      (p.team
        ? 0.86 + 0.42 * entry + Math.random() * 0.26
        : melee
          ? 0.4
          : 0.14 + Math.random() * 0.13);
  if (fire && melee && d < 1.95 && Math.random() < 0.23) c.heavy = true;
  const ease = 1 - Math.exp(-dt * (melee ? 16 : 12));
  if (brain.rest > t && !seen) dx = dz = 0;
  brain.dx = (brain.dx || 0) + (dx - (brain.dx || 0)) * ease;
  brain.dz = (brain.dz || 0) + (dz - (brain.dz || 0)) * ease;
  c.at = t;
  c.input = {
    jump: !directly && brain.escape > t,
    yaw,
    x: brain.dx * speed,
    z: brain.dz * speed,
    crouch: !!brain.crouch,
    fire,
    pitch: seen
      ? Math.atan2(
          (b.y || 0) - (p.y || 0),
          Math.max(0.05, Math.hypot(b.x - p.x, b.z - p.z)),
        )
      : 0,
  };
}
