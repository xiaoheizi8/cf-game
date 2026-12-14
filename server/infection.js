import { strike, recordKill } from "../src/combat.js";
import { Match, initial, newDrops, gear, clamp } from "../src/game.js";
const number = (x, max) => (Number.isFinite(x) ? clamp(x, -max, max) : 0);
export const validKit = (v) =>
  Array.isArray(v) &&
  v.length === 3 &&
  v.every((id, i) => Number.isInteger(id) && gear[id]?.slot === i);
export class Infection {
  constructor(roster, map, random = Math.random) {
    this.random = random;
    this.clock = 0;
    this.map = map;
    this.drops = newDrops();
    this.feed = [];
    this.players = new Map();
    for (const [id, profile] of roster) {
      const events = [];
      const sim = new Match(
        { ...initial, ...profile, online: true, map, mode: 2 },
        (type, obj) => {
          if (events.length < 20)
            events.push([type, type === "rush" ? obj : null]);
        },
      );
      sim.me.id = id;
      sim.me.x = [0, -6, 6, 15, 0, 6, -6, -15][id % 8];
      sim.me.z = [15, 15, 15, 7, -15, -15, -15, -7][id % 8];
      sim.me.yaw = Math.atan2(-sim.me.x, sim.me.z);
      sim.hurt = (a, b, n, critical) => this.damage(a, b, n, critical);
      sim.drops = this.drops;
      this.players.set(id, { sim, events, input: { yaw: sim.me.yaw }, at: 0 });
    }
    this.sync();
  }
  sync() {
    this.units = [...this.players.values()].map((o) => o.sim.me);
    for (const { sim } of this.players.values()) sim.all = this.units;
  }
  leave(id) {
    this.players.delete(id);
    this.sync();
    this.check();
  }
  input(id, m) {
    const c = this.players.get(id);
    if (!c) return;
    const { sim } = c;
    c.at = this.clock;
    c.input = {
      x: number(m.x, 1),
      z: number(m.z, 1),
      yaw: number(m.yaw, 1e6),
      pitch: number(m.pitch, 1.15),
      aim: !!m.aim,
      fire: !!m.fire,
      run: !!m.run,
      jump: !!m.jump,
    };
    if (m.tap) c.tap = true;
    if (m.transform) c.transform = true;
    if (m.skill) c.skill = true;
    if (Number.isInteger(m.slot) && m.slot >= 0 && m.slot <= 2)
      sim.switch(m.slot);
    if (m.load) sim.load();
  }
  convert(a, first = false) {
    const { sim, events } = this.players.get(a.id);
    const hp = first ? 240 + 60 * (this.units.length - 2) : 165;
    Object.assign(a, {
      team: 1,
      hunter: false,
      armor: 0,
      armorUntil: 0,
      skillAt: 0,
      rush: 0,
      pulse: 0,
      awakening: 0,
      slash: 0,
      chainUntil: 0,
      carrier: first,
      infections: 0,
      hp,
      max: hp,
      shield: 1.4,
      energy: 0,
      power: 0,
      slow: 0,
      picked: 0,
    });
    sim.aim = false;
    sim.reload = 0;
    sim.cool = 1.4;
    events.push(["infect"]);
  }
  check() {
    if (this.winner != null || !this.started) return;
    if (!this.units.some((a) => !a.team)) this.winner = 1;
    else if (!this.units.some((a) => a.team) || this.clock >= 106)
      this.winner = 0;
  }
  damage(a, b, n, critical = false) {
    if (
      !this.started ||
      a.dead ||
      this.winner != null ||
      a.team === b.team ||
      b.dead ||
      b.shield > 0
    )
      return;
    const info = strike(a, b, n, this.clock, critical);
    this.players.get(b.id).events.push(["hurt", info]);
    this.players.get(a.id).events.push([b.hp ? "hit" : "kill", info]);
    if (b.hp) return;
    a.k++;
    recordKill(a, this.clock);
    b.d++;
    this.feed.unshift({ a: a.name, b: b.name, t: this.clock, id: a.id });
    this.feed.length = Math.min(this.feed.length, 4);
    if (!b.team) {
      a.infections++;
      if (a.infections <= 3) {
        a.max += 40;
        a.hp += 40;
        this.players.get(a.id).events.push(["evolve"]);
      }
      this.convert(b);
    } else {
      b.dead = 3;
      b.rush = 0;
      if (a.hunter && this.units.every((unit) => !unit.team || unit.dead))
        this.winner = 0;
    }
    this.check();
  }
  step(dt) {
    if (this.winner != null) return;
    this.clock += dt;
    if (!this.started && this.clock >= 6) {
      this.started = true;
      this.convert(
        this.units[Math.floor(this.random() * this.units.length)],
        true,
      );
      this.check();
    }
    for (const c of this.players.values()) {
      const { sim, input } = c,
        p = sim.me;
      sim.clock = this.clock;
      if (p.dead) {
        c.skill = c.transform = c.tap = false;
        p.dead = Math.max(0, p.dead - dt);
        if (!p.dead) {
          const spots = [
            [-15, -15],
            [15, 15],
            [-15, 15],
            [15, -15],
          ];
          const safe = ([x, z]) =>
            Math.min(
              ...this.units
                .filter((a) => !a.team)
                .map((a) => Math.hypot(a.x - x, a.z - z)),
            );
          [p.x, p.z] = spots.sort((a, b) => safe(b) - safe(a))[0];
          p.hp = p.max;
          p.hitUntil = p.healing = p.chainUntil = 0;
          p.jump = 0;
          p.shield = 1;
          p.slow = 0;
          sim.jump = sim.vy = 0;
        }
        continue;
      }
      p.shield = Math.max(0, p.shield - dt);
      p.yaw = input.yaw;
      sim.pitch = input.pitch || 0;
      sim.aim = !!(input.aim && sim.gun.cap);
      const active = this.clock - c.at < 0.45;
      if (active && this.started) {
        if (c.transform) sim.transform();
        else if (c.skill) sim.ability();
      }
      c.skill = c.transform = false;
      const fire = active && this.started && (input.fire || c.tap);
      c.tap = false;
      sim.control(dt, { ...(active ? input : {}), fire });
      p.jump = sim.jump;
      if (fire && sim.cool === sim.gun.delay) p.flash = this.clock + 0.1;
      if (this.winner != null) break;
    }
    this.check();
  }
  snapshot(id) {
    const { sim, events } = this.players.get(id);
    return {
      op: "state",
      units: this.units,
      clock: this.clock,
      time: Math.max(0, 106 - this.clock),
      feed: this.feed,
      drops: this.drops,
      slot: sim.slot,
      cool: sim.cool,
      reload: sim.reload,
      ammo: sim.ammo,
      events: events.splice(0),
      winner: this.winner,
      personal:
        this.winner == null
          ? null
          : this.winner === 0
            ? !sim.me.team
            : !!(sim.me.carrier || sim.me.infections),
    };
  }
}
