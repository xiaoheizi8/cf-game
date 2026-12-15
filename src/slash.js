import {
  contactDelay,
  comboGap,
  queueWindow,
  styleFor,
  sweeps,
  swing,
} from "./melee.js";
import { PREP, heavyStats } from "./rules.js";
import { height, breakPane, trace } from "./world.js";

export function cancelMelee(g) {
  g.charge = 0;
  g.blade = null;
  g.buffer = null;
  g.streak = null;
  if (g.me) g.me.motion = null;
  g.bladeHit = null;
}

// A single commitment per press. Holding uses the same cooldown but never
// deposits a new tap into the buffer on the last frame before release.
export function beginSlash(g, heavy, press = true) {
  const w = g.gun,
    p = g.me;
  if (
    w.cap ||
    g.done ||
    p.dead ||
    g.reload ||
    g.charge ||
    (g.opts.online && g.clock < PREP)
  )
    return false;
  if (g.cool > 0) {
    if (press && g.cool <= queueWindow && (!g.buffer || heavy))
      g.buffer = { id: w.id, heavy };
    return false;
  }
  const chain =
    g.streak?.id === w.id && g.streak.until >= g.clock
      ? (g.streak.chain % 3) + 1
      : 1;
  const delay = heavy ? heavyStats(w).windup : contactDelay(w);
  g.buffer = null;
  g.blade = {
    id: w.id,
    heavy,
    chain,
    left: delay,
    contacts: new Set(),
    span: sweeps(w.id) ? 0.095 : 0.055,
  };
  swing(p, w, g.clock, heavy, heavy, chain);
  if (heavy) {
    g.charge = delay;
    g.emit("wind");
  } else {
    g.cool = w.delay;
    p.veil = p.shield = 0;
    if (!g.opts.online) g.packUntil = 0;
    g.emit("slice");
  }
  return true;
}

export function inArc(p, b, w, heavy, yaw, pitch) {
  const dx = b.x - p.x,
    dz = b.z - p.z,
    dy = height(b) - height(p);
  const d = Math.hypot(dx, dz);
  if (Math.hypot(d, dy) > w.range + (heavy ? 0.32 : 0)) return false;
  const ahead = dx * Math.sin(yaw) - dz * Math.cos(yaw);
  if (ahead < 0) return false;
  const width = styleFor(w.id, p)[1];
  const side = Math.abs(dx * Math.cos(yaw) + dz * Math.sin(yaw));
  // Include a small body radius so that very close targets remain selectable.
  const cone = Math.min(
    0.91,
    0.29 + 0.43 * width + (heavy ? 0.08 : 0) + (sweeps(w.id) ? 0.08 : 0),
  );
  if (side > cone * d + 0.24) return false;
  const aim = (p.crouch ? 0.95 : 1.36) + Math.tan(pitch) * d - dy;
  return (
    aim >= -0.42 && aim <= (b.type === "device" ? 2.8 : b.crouch ? 1.83 : 2.25)
  );
}

function sample(g, cut, clear) {
  const p = g.me,
    w = g.gun,
    wide = sweeps(w.id);
  const delta = p.yaw - cut.yaw;
  const yaw =
    cut.yaw +
    Math.max(
      -0.19,
      Math.min(0.19, Math.atan2(Math.sin(delta), Math.cos(delta))),
    );
  const candidates = [];
  function consider(b) {
    if (
      cut.contacts.has(b) ||
      !inArc(p, b, w, cut.heavy, yaw, g.pitch) ||
      !clear(p, b, g.boxes)
    )
      return;
    const x = b.x - p.x,
      z = b.z - p.z;
    const score =
      Math.hypot(x, z) + 0.85 * Math.abs(x * Math.cos(yaw) + z * Math.sin(yaw));
    candidates.push({ unit: b, score });
  }
  for (const b of g.all)
    if (!b.dead && b.team !== p.team && !(b.shield > 0)) consider(b);
  const device = g.objective?.objective;
  if (device?.type === "device") consider(device);
  candidates.sort(
    (a, b) => a.score - b.score || (a.unit.id ?? -1) - (b.unit.id ?? -1),
  );
  const before = cut.contacts.size;
  for (const { unit: b } of candidates) {
    if (g.done || (!wide && cut.contacts.size)) break;
    cut.contacts.add(b);
    cut.material ??= b === device ? "metal" : b.armor > 0 ? "shield" : "body";
    if (b === device) g.objective.hitDevice(g, cut.damage);
    else {
      if (w.id === 15 && cut.heavy) b.slow = g.clock + 1.5;
      g.hurt(
        p,
        b,
        Math.round(cut.damage * cut.boost),
        false,
        cut.heavy ? "heavy" : "melee",
      );
      if (p.hunter && b.dead) cut.finisher = true;
    }
  }
  if (cut.contacts.size === before) return;
  if (!before)
    g.streak = {
      id: w.id,
      until: g.clock + g.cool + comboGap,
      chain: cut.chain,
    };
  g.emit("bladeHit", {
    first: before === 0,
    material: cut.material,
    finisher: !!cut.finisher,
    id: w.id,
    count: cut.contacts.size,
    heavy: cut.heavy,
    chain: cut.chain,
  });
}

function surface(g, cut) {
  const p = g.me,
    d = g.gun.range + (cut.heavy ? 0.32 : 0);
  const point = {};
  const w =
    g.world ||
    (g.contactWorld ??= {
      floors: [],
      solids: g.boxes.map((o) => ({ ...o, y: 0, h: 3.05 })),
    });
  const wall = trace(
    w,
    p,
    {
      x: p.x + Math.sin(p.yaw) * d,
      z: p.z - Math.cos(p.yaw) * d,
      y: height(p) + Math.tan(g.pitch) * d,
      crouch: p.crouch,
    },
    0,
    point,
  );
  if (!wall) return;
  const stone =
    [
      "stone",
      "foundation",
      "ruin",
      "house",
      "church",
      "hotel",
      "room",
      "basement",
      "ground",
    ].includes(wall.kind) ||
    (!g.world && [1, 3].includes(g.opts.map));
  g.emit("surface", { ...point, material: stone ? "stone" : "metal" });
}
function contact(g, cut) {
  const p = g.me,
    w = g.gun;
  cut.yaw = p.yaw;
  cut.boost = !g.opts.online && p.power > g.clock ? 1.5 : 1;
  cut.damage = w.damage;
  if (cut.heavy) {
    const stats = heavyStats(w);
    cut.damage = stats.damage;
    g.charge = 0;
    g.cool = stats.recovery;
    swing(p, w, g.clock, true, false, cut.chain);
    p.smash = g.clock + 0.36;
    g.emit("smash");
  }
  if (!g.opts.online) g.packUntil = 0;
  p.veil = p.shield = 0;
  p.flash = g.clock + 0.1;
  if (p.hunter) p.slash = g.clock + 0.28;
  if (breakPane(g.world, p, g.pitch, w.range + (cut.heavy ? 0.32 : 0))) {
    g.emit("glass");
    cut.glass = true;
  }
}

export function advanceSlash(g, dt, input, clear) {
  const p = g.me,
    w = g.gun,
    cut = g.blade;
  if (cut) {
    if (p.dead || cut.id !== w.id || !p.motion) return cancelMelee(g);
    cut.left -= dt;
    if (cut.heavy) g.charge = Math.max(0, cut.left);
    if (cut.left <= 1e-8) {
      // Always take the first sample, even across a long frame.
      const first = cut.yaw == null;
      if (first) contact(g, cut);
      if (first || cut.left >= -cut.span) sample(g, cut, clear);
      if (first && !cut.glass && !cut.contacts.size && !p.bot) surface(g, cut);
      if (cut.left <= -cut.span || (!sweeps(w.id) && cut.contacts.size)) {
        if (!cut.contacts.size) g.streak = null;
        g.blade = null;
      }
    }
  }
  // The fastest gloves can already accept a tap while the last sample
  // of a miss is still pending. Only physical presses enter the queue.
  const press = !!(input.pressHeavy || input.tap);
  if (
    press ||
    (!g.blade &&
      g.cool <= 0 &&
      (g.buffer?.id === w.id || input.alt || input.fire))
  )
    beginSlash(g, !!(g.buffer?.heavy || input.alt || input.pressHeavy), press);
}
