import { cancelMelee } from "./slash.js";
import { health, regen, rushCost } from "./balance.js";
import { coolScale } from "./mutation.js";
import { PREP, END, hunterLimit } from "./rules.js";
// Combat rules shared by the offline simulation and the authoritative room.
export const edge = {
  id: -2,
  name: "星潮双弧",
  code: "Σ",
  slot: 2,
  cap: 0,
  damage: 102,
  delay: 0.51,
  range: 3.65,
  color: 0x59f8ff,
};
export const skills = {
  human: {
    label: "屏障",
    icon: "shield",
    cool: 18,
    detail: "获得 40 点护盾，持续 6 秒",
  },
  hunter: {
    label: "星潮",
    icon: "pulse",
    cool: 10,
    detail: "震退 6 米内的敌人，造成 90 伤害",
  },
  infected: {
    label: "狂奔",
    icon: "rush",
    cool: 12,
    detail: "消耗 25 生命，加速 3 秒",
  },
};
export const role = (p) =>
  p.team ? "infected" : p.hunter ? "hunter" : "human";
export const roleName = (p) =>
  p.team ? (p.carrier ? "母体" : "感染者") : p.hunter ? "裂隙猎手" : "人类";
export function skillFor(p) {
  const base = skills[role(p)];
  if (!p.full || (!p.team && !p.hunter)) return base;
  return {
    ...base,
    detail: p.team
      ? "消耗 250 生命，加速 3 秒"
      : "震退 6 米内的敌人，造成 900 基础伤害",
  };
}
export function unlock(g) {
  const p = g.me;
  if (!g.bio || p.hunter || p.team || p.dead || g.done) return false;
  if (!g.opts.online) return !g.intermission && p.k >= 6;
  const left = g.all.filter((a) => !a.team).length;
  return (
    g.clock >= PREP + 15 &&
    (left <= hunterLimit(g.all.length) || g.clock >= END - 25)
  );
}
export function activate(g, reward = false) {
  const p = g.me;
  if (!reward && !unlock(g)) return false;
  const enemies = g.opts.online
    ? g.all.filter((a) => a.team && !a.out).length
    : 3;
  const hp = p.full
    ? health({ ...p, hunter: true, hunts: 0 })
    : 220 + 25 * Math.min(15, enemies);
  Object.assign(p, {
    hunter: true,
    hunts: 0,
    hp,
    max: hp,
    armor: p.full ? 500 : 50,
    armorUntil: 0,
    shield: 1,
    energy: 0,
    slow: 0,
    skillAt: 0,
    awakening: g.clock + 1.4,
  });
  cancelMelee(g);
  g.reload = 0;
  g.cool = 0;
  g.aim = false;
  g.emit("awaken");
  return true;
}
export function skillReady(g) {
  const p = g.me;
  return (
    g.bio &&
    !p.dead &&
    !g.done &&
    !g.intermission &&
    (!g.opts.online || g.clock >= PREP) &&
    !(p.skillAt > g.clock) &&
    (!p.team || p.hp > rushCost(p))
  );
}
export function cast(g, clear, dist) {
  if (!skillReady(g)) return false;
  const p = g.me,
    now = g.clock;
  p.skillAt = now + skillFor(p).cool * coolScale(p);
  if (p.team) {
    p.hp -= rushCost(p);
    p.healing = 0;
    p.rush = now + 3;
    p.healAt = now + 5;
    p.slow = 0;
    g.emit("rush", { amount: rushCost(p) });
  } else if (p.hunter) {
    p.pulse = now + 0.55;
    p.origin = { x: p.x, z: p.z, y: p.y };
    p.shield = 0;
    g.emit("pulse");
    for (const target of g.all) {
      const d = dist(p, target);
      if (
        !target.team ||
        target.dead ||
        target.shield > 0 ||
        d > 6 ||
        !clear(p, target, g.boxes)
      )
        continue;
      g.hurt(p, target, p.elite === "blaze" ? 135 : 90, false, "pulse");
      if (!target.dead) {
        const dx = (target.x - p.x) / Math.max(d, 0.01),
          dz = (target.z - p.z) / Math.max(d, 0.01);
        for (let i = 0; i < 9; i++) g.move(target, 0.19 * dx, 0.19 * dz);
        target.slow = now + 1.2;
      }
    }
  } else {
    p.armor = 40;
    p.armorUntil = now + 6;
    g.emit("barrier");
  }
  return true;
}
export function vitals(p, now) {
  if (p.armorUntil && p.armorUntil <= now) {
    p.armor = p.armorUntil = 0;
  }
  if (p.team && p.healAt && p.healAt <= now && p.hp < p.max && !p.dead) {
    p.hp = Math.min(p.max, p.hp + regen(p));
    p.healAt = now + 1;
    p.healing = now + 0.65;
  }
}
export function strike(a, b, damage, now, critical = false) {
  const blocked = Math.min(b.armor || 0, damage);
  const lost = Math.min(b.hp, damage - blocked);
  b.hp -= lost;
  b.armor = (b.armor || 0) - blocked;
  b.hitUntil = now + 0.14;
  b.healAt = now + 5;
  b.healing = 0;
  b.taken = (b.taken || 0) + lost;
  b.absorbed = (b.absorbed || 0) + blocked;
  a.dealt = (a.dealt || 0) + lost;
  if (critical) a.crit = (a.crit || 0) + 1;
  return {
    attacker: a.name,
    targetId: b.id,
    armor: b.armor,
    amount: lost,
    blocked,
    critical,
    name: b.name,
    x: b.x,
    y: b.y || 0,
    z: b.z,
    angle: Math.atan2(a.x - b.x, b.z - a.z),
    hp: b.hp,
    max: b.max,
  };
}
export function recordKill(p, t) {
  p.combo = p.chainUntil > t ? p.combo + 1 : 1;
  p.chainUntil = t + 3.5;
  p.best = Math.max(p.best || 0, p.combo);
}
