import { PREP } from "../src/rules.js";
import { clear, dist, free } from "../src/game.js";
import { activate } from "../src/combat.js";
import {
  canCast,
  advancedCost,
  coolScale,
  level,
  has,
  attack,
  talents,
  special,
  boosts,
  strains,
} from "../src/mutation.js";

export function notify(p, text, t) {
  p.news = text;
  p.newsUntil = t + 2;
}
export function grow(p, t) {
  p.evo++;
  p.max += 40;
  p.hp += 40;
  notify(p, "进化 +40 HP · 攻击 +10%", t);
}

export class Progression {
  constructor(room, variant) {
    this.room = room;
    this.variant = variant;
    this.clouds = [];
    this.remains = [];
    this.rally = 0;
    this.buffs =
      variant === 2
        ? [0, 1].map(() => Math.floor(room.random() * boosts.length))
        : [-1, -1];
    this.next = variant === 2 ? PREP : PREP + 10;
  }
  init(p, profile) {
    const entry = (n) => ([0, 1, 2].includes(n) ? n : 0);
    p.strain = entry(profile.strain);
    p.trinket = entry(profile.trinket);
    p.suit = profile.trinket === 0;
    p.buff = this.buffs[0];
    p.rally = p.evo = p.inherited = p.stacks = p.exp = 0;
    p.perks = [];
    if (p.buff === 0) p.hp = p.max = 120;
  }
  infect(p) {
    this.rally = Math.min(240, this.rally + 10);
    for (const u of this.room.units)
      if (!u.team && u !== p) u.rally = this.rally;
  }
  gain(p, n) {
    if (this.variant === 1) p.exp = Math.min(300, p.exp + n);
  }
  options(p) {
    if (p.dead) return [];
    if (p.prize) return p.team ? ["mist", "phantom"] : ["guard", "blaze"];
    if (this.variant !== 1 || p.exp < 100) return [];
    const spy =
      p.team &&
      !p.carrier &&
      !p.reversed &&
      this.room.units.some((u) => u.team && u !== p && !u.out);
    const list = p.team
      ? [
          ...(spy ? ["spy"] : []),
          "shell",
          "haste",
          "fusion",
          "vitality",
          "might",
        ]
      : ["meteor", "flux", "might", "vitality", "haste", "shell"];
    return list
      .filter(
        (key) =>
          !has(p, key) && !(p.hunter && ["meteor", "flux"].includes(key)),
      )
      .slice(0, 3);
  }
  equip(sim) {
    const p = sim.me;
    sim.reload = sim.charge = 0;
    sim.slot = 0;
    sim.emit("primary");
    sim.aim = false;
    sim.ammo[0] = (special(p, this.room.clock) || sim.kit[0]).cap;
  }
  choose(sim, key) {
    const p = sim.me,
      t = this.room.clock;
    if (!this.options(p).includes(key)) return;
    if (p.prize) {
      p.prize = false;
      if (p.team) {
        p.strain = key === "mist" ? 1 : 0;
        p.evo = Math.max(3, p.evo);
        p.max = Math.max(1050, p.max + 240);
        p.specialAt = 0;
      } else {
        if (!p.hunter) activate(sim, true);
        p.max = Math.max(640, p.max);
        p.armor = key === "guard" ? 240 : 90;
        p.armorUntil = 0;
      }
      p.elite = key;
      p.hp = p.max;
      p.shield = 1;
      p.awakening = t + 1.4;
    } else {
      p.exp -= 100;
      p.perks.push(key);
      if (key === "spy") {
        Object.assign(p, {
          team: 0,
          reversed: true,
          carrier: false,
          hp: 100,
          max: 100,
          shield: 1.5,
          rally: this.rally,
          veil: 0,
          rush: 0,
          frenzy: 0,
          skillAt: 0,
          healAt: 0,
          healing: 0,
          slow: 0,
          evo: 0,
          inherited: 0,
          chainUntil: 0,
        });
        this.equip(sim);
        sim.emit("return");
      }
      if (key === "might" && p.team) p.inherited += 25;
      if (key === "meteor") this.equip(sim);
      if (key === "flux")
        sim.ammo = sim.kit.map((w, i) =>
          i ? w.cap : (special(p, t) || w).cap,
        );
      if (key === "vitality") {
        p.hp += 80;
        p.max += 80;
      }
    }
    notify(p, talents[key][0] + " 已激活", t);
  }
  cast(sim) {
    const p = sim.me,
      t = this.room.clock;
    if (!canCast(p, t) || !this.room.started) return;
    p.hp -= advancedCost;
    p.healAt = t + 5;
    p.healing = 0;
    p.specialAt = t + 16 * coolScale(p);
    const fusion = has(p, "fusion") || level(p) === 3;
    if (p.strain === 0 || fusion) p.veil = t + 4;
    if (p.strain === 1) this.clouds.push({ x: p.x, z: p.z, end: t + 6 });
    if (p.strain === 2 || fusion) p.rush = t + 4;
    if (p.strain === 2) p.frenzy = t + 4;
    notify(p, strains[p.strain][1] + (fusion ? " · 融合" : "") + " −35 HP", t);
    sim.emit("rush", { amount: advancedCost });
  }
  update() {
    const m = this.room,
      t = m.clock;
    this.clouds = this.clouds.filter((d) => d.end > t);
    this.remains = this.remains.filter((d) => d.end > t);
    if (this.variant === 1 || t < this.next) return;
    if (this.variant === 2) {
      this.objective = { x: 0, z: 0, hp: 600, max: 600, type: "device" };
      this.next = Infinity;
    } else {
      const points = [];
      const sim = m.players.values().next().value.sim;
      for (let x = -12; x <= 12; x += 4)
        for (let z = -12; z <= 12; z += 4) {
          const pt = { x, z };
          if (
            free(pt, sim.boxes, sim.radius) &&
            m.drops.every((d) => dist(d, pt) > 3)
          )
            points.push(pt);
        }
      this.objective = {
        ...points[Math.floor(m.random() * points.length)],
        type: "air",
        lands: t + 3,
        loot: m.random() < 0.5 ? 1 : 2,
      };
      this.next = t + 30;
    }
  }
  // The match traces weapon hits. Only the server can resolve a device strike.
  hitDevice(sim, n) {
    const o = this.objective,
      t = this.room.clock;
    if (o?.type !== "device") return;
    o.hp = Math.max(0, o.hp - Math.round((n * attack(sim.me, t)) / 100));
    if (!o.hp) o.type = "chest";
    notify(
      sim.me,
      o.hp ? "装置 " + o.hp + " / " + o.max : "装置击破 · 靠近领取",
      t,
    );
  }
  tick(c, dt) {
    const { sim } = c,
      p = sim.me,
      t = this.room.clock;
    if (!this.room.started || p.dead) return;
    if (p.arsenalUntil && t >= p.arsenalUntil) {
      p.arsenalUntil = 0;
      sim.ammo[0] = sim.kit[0].cap;
      if (!sim.slot) {
        sim.reload = 0;
        sim.aim = false;
      }
    }
    this.gain(p, dt * 8);
    if (p.team) {
      const idx = this.remains.findIndex(
        (d) => d.id !== p.id && dist(p, d) < 1.6 && clear(p, d, sim.boxes),
      );
      if (idx !== -1) {
        this.remains.splice(idx, 1);
        grow(p, t);
        this.gain(p, 25);
      }
    }
    const o = this.objective;
    if (
      o &&
      o.type !== "device" &&
      !(o.lands > t) &&
      dist(p, o) < 1.55 &&
      clear(p, o, sim.boxes)
    ) {
      if (o.type === "chest" && !p.prize) {
        p.prize = true;
        this.objective = null;
        this.next = t + 24;
      } else if (o.type === "air" && !p.team && !p.hunter) {
        p.special = o.loot;
        p.arsenalUntil = t + 18;
        this.equip(sim);
        this.objective = null;
        notify(p, special(p, t).name + " · 18 秒", t);
        sim.emit("supply");
      }
    }
    if (p.bot && !(c.pickAt > t)) {
      c.pickAt = t + 1;
      const opts = this.options(p).filter((k) => k !== "spy");
      if (opts.length)
        this.choose(sim, opts[Math.floor(this.room.random() * opts.length)]);
    }
  }
}
