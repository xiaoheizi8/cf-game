import { supplyWindow } from "./relay.js";
import { cancelMelee } from "../src/slash.js";
import { combatScale, promote, profiles } from "../src/balance.js";
import { updateWorld } from "../src/world.js";
import { Progression, notify, grow } from "./progression.js";
import { selectCarriers } from "../src/series.js";
import { level, powerBonus, carrierHP, has, attack } from "../src/mutation.js";
import { fields } from "../src/maps.js";
import { PREP, END, mothers } from "../src/rules.js";
import { direct, spawnPoints } from "./director.js";
import { strike, recordKill } from "../src/combat.js";
import { Match, initial, newDrops, gear, clamp } from "../src/game.js";
const number = (x, max) => (Number.isFinite(x) ? clamp(x, -max, max) : 0);
export const validKit = (v) =>
  Array.isArray(v) &&
  v.length === 3 &&
  v.every((id, i) => Number.isInteger(id) && gear[id]?.slot === i);
export class Infection {
  constructor(roster, map, random = Math.random, variant = 0) {
    this.random = random;
    this.full = (roster.size ?? roster.length) >= 16;
    this.clock = 0;
    this.map = map;
    this.progress = new Progression(this, variant);
    this.drops =
      variant === 1
        ? []
        : newDrops(map).filter((d) => variant !== 2 || d.type !== 1);
    this.spawns = spawnPoints(fields[map].radius);
    this.feed = [];
    this.players = new Map();
    let navigation;
    for (const [id, profile] of roster) {
      const events = [];
      const sim = new Match(
        {
          ...initial,
          ...profile,
          world: this.world,
          navigation,
          online: true,
          map,
          mode: 2,
        },
        (type, obj) => {
          if (!profile.bot && events.length < 20)
            events.push([
              type,
              type === "rush" || type === "bladeHit" || type === "surface"
                ? obj
                : null,
            ]);
        },
      );
      navigation = sim.guide;
      this.world = sim.world;
      Object.assign(sim.me, this.spawns[id], {
        id,
        bot: !!profile.bot,
        skin: profile.skin || 0,
      });
      sim.me.yaw = Math.atan2(-sim.me.x, sim.me.z);
      this.progress.init(sim.me, profile);
      sim.hurt = (a, b, n, critical, kind) =>
        this.damage(a, b, n, critical, kind);
      sim.objective = this.progress;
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
    for (const c of this.players.values()) if (c.brain) c.brain.next = 0;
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
      alt: !!m.alt,
      run: !!m.run,
      jump: !!m.jump,
    };
    if (m.tap) c.tap = true;
    c.input.crouch = !!m.crouch;
    if (m.heavy) c.heavy = true;
    if (Number.isInteger(m.pack)) sim.changePack(m.pack);
    if (m.transform) c.transform = true;
    if (m.skill) c.skill = true;
    if (m.advanced) c.advanced = true;
    if (typeof m.pick === "string") c.pick = m.pick;
    if (Number.isInteger(m.slot) && m.slot >= 0 && m.slot <= 2)
      sim.switch(m.slot);
    if (m.load) sim.load();
  }
  convert(a, first = false, source) {
    const { sim, events } = this.players.get(a.id);
    const copy = this.progress.variant === 2 && source && level(source) === 3;
    const buff = this.progress.buffs[1];
    const base = first
      ? carrierHP(this.units.length)
      : Math.max(
          this.full ? profiles.newborn[0] : 165,
          Math.round((source?.max || 330) * 0.5),
        );
    const hp =
      (copy ? source.max : Math.round(base * (buff === 0 ? 1.2 : 1))) +
      (a.trinket === 1 && !copy ? (this.full ? 1000 : 120) : 0);
    const inherited = powerBonus(a, this.clock);
    if (!first) this.progress.infect(a);

    Object.assign(a, {
      team: 1,
      inherited,
      buff,
      suit: false,
      rally: 0,
      strain: copy ? source.strain : a.strain,
      evo: copy ? source.evo : 0,
      elite: copy ? source.elite : null,
      prize: false,
      specialAt: 0,
      arsenalUntil: 0,
      veil: 0,
      frenzy: 0,
      healAt: 0,
      healing: 0,
      hunter: false,
      armor: 0,
      armorUntil: 0,
      skillAt: 0,
      rush: 0,
      pulse: 0,
      awakening: 0,
      slash: 0,
      motion: null,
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
    cancelMelee(sim);
    sim.aim = false;
    sim.reload = 0;
    sim.cool = 1.4;
    events.push(["infect"]);
    notify(
      a,
      copy ? "复制进化 · " + hp + " HP" : "继承增伤 +" + inherited + "%",
      this.clock,
    );
  }
  check() {
    if (this.winner != null || !this.started) return;
    if (!this.units.some((a) => !a.team)) this.winner = 1;
    else if (!this.units.some((a) => a.team && !a.out) || this.clock >= END)
      this.winner = 0;
  }
  damage(a, b, n, critical = false, kind = "") {
    if (
      !this.started ||
      a.dead ||
      this.winner != null ||
      a.team === b.team ||
      b.dead ||
      b.shield > 0
    )
      return;
    const ap = this.players.get(a.id),
      bp = this.players.get(b.id);
    const crush = kind === "heavy" && level(a) === 3;
    const raw = crush ? Math.max(50, Math.ceil(n / 2)) : n;
    const scale = combatScale(a, b);
    const loss = Math.round(
      scale *
        ((raw * attack(a, this.clock)) / 100) *
        (has(b, "shell") ? 0.75 : 1),
    );
    const first = strike(a, b, loss, this.clock, critical);
    if (crush && b.hp) {
      const second = strike(a, b, loss, this.clock);
      first.amount += second.amount;
      first.blocked += second.blocked;
      first.hp = b.hp;
    }
    const info = first;
    this.progress.gain(a, (info.amount * 0.18) / scale);
    if (!b.hp && b.suit && !b.team && !crush) {
      b.suit = false;
      b.hp = 40;
      b.shield = 1.2;
      info.hp = 40;
      notify(b, "防化服破裂 · 抵挡感染", this.clock);
      notify(a, "防化服抵挡了感染", this.clock);
    }
    if (!b.bot) bp.events.push(["hurt", info]);
    if (!a.bot) ap.events.push([b.hp ? "hit" : "kill", info]);
    if (b.hp) return;
    a.k++;
    recordKill(a, this.clock);
    b.d++;
    this.feed.unshift({
      a: a.name,
      b: b.name,
      t: this.clock,
      id: a.id,
      victim: b.id,
      critical,
      finisher: !!b.team && kind !== "pulse" && !ap.sim.gun.cap,
    });
    this.feed.length = Math.min(this.feed.length, 4);
    this.progress.gain(a, 40);
    if (!b.team) {
      a.infections++;
      this.convert(b, false, a);
      grow(a, this.clock);
      ap.sim.emit("evolve");
    } else {
      if (a.hunter && a.full) {
        a.hunts++;
        if (promote(a)) {
          a.awakening = this.clock + 1.4;
          notify(a, "猎手晋阶 · 生命上限 " + a.max, this.clock);
        }
      }
      a.stacks = Math.min(30, a.stacks + 5);
      b.out = kind !== "pulse" && !ap.sim.gun.cap;
      b.dead = b.out ? 9999 : this.units.length >= 32 ? 4 : 3;
      cancelMelee(bp.sim);
      b.veil = b.rush = b.frenzy = 0;
      this.progress.remains.push({
        id: b.id,
        x: b.x,
        y: b.y,
        z: b.z,
        end: this.clock + 9,
      });
      if (b.out) notify(a, "近战终结 · " + b.name, this.clock);
    }
    this.check();
  }
  step(dt) {
    if (this.winner != null) return;
    this.clock = Math.round((this.clock + dt) * 1e6) / 1e6;
    if (!this.started && this.clock >= PREP) {
      this.started = true;
      const picked = selectCarriers(
        this.units,
        mothers(this.units.length),
        this.previousCarriers || [],
        this.random,
      );
      this.initialCarriers = picked.map((p) => p.id);
      for (const p of picked) this.convert(p, true);
      this.check();
    }
    updateWorld(this.world, this.clock, this.units);
    this.progress.update();
    if (this.clock >= PREP + 32 && !this.anomaly) {
      this.anomaly = {
        kind: this.random() < 0.5 ? "surge" : "repair",
        until: this.clock + 12,
      };
      if (this.anomaly.kind === "repair")
        for (const p of this.units)
          if (!p.dead) p.hp = Math.min(p.max, p.hp + Math.ceil(0.15 * p.max));
    }
    if (this.anomaly?.kind === "surge" && this.anomaly.until > this.clock)
      for (const a of this.units) if (!a.dead) a.surge = this.anomaly.until;
    for (const c of this.players.values()) {
      const { sim } = c,
        p = sim.me;
      sim.clock = this.clock;
      if (p.dead) {
        c.heavy = c.skill = c.transform = c.tap = c.advanced = false;
        c.pick = null;
        if (p.out) continue;
        p.dead = Math.max(0, p.dead - dt);
        if (!p.dead) {
          const spots = this.spawns.map((s) => [s.x, s.z]);
          const safe = ([x, z]) =>
            Math.min(
              ...this.units
                .filter((a) => !a.dead && a !== p)
                .map((a) => Math.hypot(a.x - x, a.z - z) * (a.team ? 4 : 1)),
            );
          [p.x, p.z] = spots.sort((a, b) => safe(b) - safe(a))[0];
          p.hp = p.max;
          p.hitUntil = p.healing = p.chainUntil = 0;
          p.jump = p.y = p.dy = 0;
          p.air = false;
          p.shield = 1;
          p.slow = 0;
          sim.jump = sim.vy = 0;
        }
        continue;
      }
      p.shield = Math.max(0, p.shield - dt);
      this.progress.tick(c, dt);
      if (p.bot) direct(c, this, dt);
      const input = c.input;
      p.yaw = input.yaw;
      sim.pitch = input.pitch || 0;
      const active = this.clock - c.at < 0.45;
      sim.aim = active && input.aim;

      if (active && this.started) {
        if (c.pick) this.progress.choose(sim, c.pick);
        if (c.advanced) this.progress.cast(sim);
        if (c.transform) sim.transform();
        else if (c.skill) sim.ability();
      }
      c.pick = null;
      // Preparation permits weapon use. Damage is gated in damage(), skills above.
      sim.control(dt, {
        ...(active ? input : {}),
        fire: active && (input.fire || c.tap),
        alt: active && input.alt,
        tap: active && c.tap,
        pressHeavy: active && c.heavy,
      });
      c.tap = c.heavy = c.skill = c.transform = c.advanced = false;
      p.jump = sim.jump;

      if (this.winner != null) break;
    }
    supplyWindow(this, dt);
    this.check();
  }
  // Share a compact view of other players across every socket for this tick.
  publicUnits() {
    if (
      this.frame?.clock === this.clock &&
      this.frame.count === this.units.length
    )
      return this.frame.units;
    const units = this.units.map((a) => {
      const unit = {
        id: a.id,
        held: this.players.get(a.id).sim.gun.id,
        name: a.name,
        x: +a.x.toFixed(3),
        z: +a.z.toFixed(3),
        yaw: +a.yaw.toFixed(3),
        pitch: +this.players.get(a.id).sim.pitch.toFixed(3),
        team: a.team,
        strain: a.strain,
        hp: a.hp,
        max: a.max,
        k: a.k,
        d: a.d,
      };
      for (const field of [
        "skin",
        "crouch",
        "dead",
        "y",
        "air",
        "full",
        "hunts",
        "jump",
        "bot",
        "hunter",
        "carrier",
        "armor",
        "elite",
        "evo",
        "out",
      ])
        if (a[field]) unit[field] = a[field];
      for (const field of [
        "flash",
        "veil",
        "frenzy",
        "burst",
        "awakening",
        "rush",
        "arc",
        "slow",
        "hitUntil",
        "pulse",
        "smash",
      ])
        if (a[field] > this.clock) unit[field] = a[field];
      if (a.motion && a.motion.start + a.motion.duration > this.clock)
        unit.motion = a.motion;
      if (unit.pulse) unit.origin = a.origin;
      if (a.shield > 0) unit.shield = a.shield;
      return unit;
    });
    this.frame = { clock: this.clock, count: units.length, units };
    return units;
  }
  // Only the receiver gets private stats. Encode each public player once per
  // simulation tick, then substitute a single private entry for each socket.
  encode(id) {
    const units = this.publicUnits();
    const shared = (this.frame.encoded ??= units.map((a) => JSON.stringify(a)));
    const rows = shared.slice();
    rows[units.findIndex((a) => a.id === id)] = JSON.stringify(
      this.players.get(id).sim.me,
    );
    const envelope = JSON.stringify(this.snapshot(id, false));
    return envelope.slice(0, -1) + ',"units":[' + rows.join(",") + "]}";
  }
  snapshot(id, includeUnits = true) {
    const { sim, events } = this.players.get(id);
    return {
      op: "state",
      round: this.round,
      anomaly: this.anomaly,
      relay: this.relay,
      broken: this.world?.broken,
      open: this.world?.open,
      variant: this.progress.variant,
      buffs: this.progress.buffs,
      clouds: this.progress.clouds,
      remains: this.progress.remains,
      objective: this.progress.objective,
      options: this.progress.options(sim.me),
      attack: attack(sim.me, this.clock),
      units: includeUnits
        ? this.publicUnits().map((a) => (a.id === id ? sim.me : a))
        : undefined,
      clock: this.clock,
      time: Math.max(0, END - this.clock),
      pack: sim.pack,
      charge: sim.charge,
      feed: this.feed,
      drops: this.drops,
      slot: sim.slot,
      cool: sim.cool,
      reload: sim.reload,
      ammo: sim.ammo,
      reserve: sim.reserve,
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
