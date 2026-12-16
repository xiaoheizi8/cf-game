import { hidden } from "./mutation.js";

// Small pose-only history, never rewinds the simulation or its input clock.
export class Echo {
  frames = [];
  death = false;
  step(g, dt) {
    const me = g.me,
      t = g.clock;
    if (this.clip && !me.dead) this.skip();
    if (!me.dead || (me.out && this.death && !this.clip)) {
      this.death = !!me.dead;
      if (t - (this.last ?? -1) < 1 / 15) return;
      this.last = t;
      const sample = g.all
        .filter((a) => a === me || !hidden(me, a, t))
        .map((a) => {
          const {
            id,
            team,
            hunter,
            carrier,
            name,
            x,
            y,
            z,
            yaw,
            jump,
            air,
            flash,
            dead,
            boss,
            runner,
            elite,
            strain,
            evo,
            crouch,
            bot,
            motion,
            hp,
            max,
            held,
            hunts,
          } = a;
          return {
            id,
            name,
            skin: a.skin,
            team,
            hunter,
            carrier,
            x,
            y: y || 0,
            z,
            yaw,
            jump: jump || 0,
            air,
            dead,
            boss,
            runner,
            elite,
            strain,
            evo,
            crouch,
            bot,
            motion,
            hp,
            max,
            flash,
            hunts,
            pitch: a === me ? g.pitch : a.pitch || 0,
            held: a === me ? g.gun.id : held,
          };
        });
      this.frames.push({ t, sample, relay: g.relay ? { ...g.relay } : null });
      while (this.frames.length > 48 || this.frames[0].t < t - 3.1)
        this.frames.shift();
    } else if (!this.death) {
      this.death = true;
      this.start(g, false);
    }
    if (me.dead && this.clip) this.play(dt);
  }
  start(g, full) {
    const killer = g.feed.find(
      (a) => a.victim === g.me.id && g.clock - a.t < 3.4,
    );
    const frames = this.frames.filter(
      (f) => f.t >= this.last - (full ? 3 : 2.05),
    );
    if (frames.length < 3) return;
    const focus = killer?.id ?? (g.me.out ? observe(g)?.id : g.me.id);
    const observer = frames.at(-1).sample.find((a) => a.id === focus);
    this.clip = {
      frames,
      time: frames[0].t,
      focus: observer?.id ?? g.me.id,
      name: observer?.name ?? g.me.name,
      progress: 0,
    };
    this.play(0);
  }
  play(dt) {
    const c = this.clip;
    if (!c) return;
    c.time += dt;
    const last = c.frames.at(-1);
    if (c.time >= last.t) {
      this.clip = null;
      return;
    }
    const i = c.frames.findIndex((f) => f.t > c.time);
    const a = c.frames[Math.max(0, i - 1)],
      b = c.frames[i];
    c.relay = a.relay;
    c.progress = (c.time - c.frames[0].t) / (last.t - c.frames[0].t);
    const f = (c.time - a.t) / (b.t - a.t || 1);
    const map = new Map(b.sample.map((u) => [u.id, u]));
    c.actors = a.sample.map((u) => {
      const v = map.get(u.id);
      if (!v || v.dead || u.dead || Math.hypot(v.x - u.x, v.z - u.z) > 2)
        return u;
      const yaw = v.yaw - u.yaw;
      return {
        ...u,
        pitch: u.pitch + (v.pitch - u.pitch) * f,
        x: u.x + (v.x - u.x) * f,
        z: u.z + (v.z - u.z) * f,
        y: u.y + (v.y - u.y) * f,
        jump: u.jump + (v.jump - u.jump) * f,
        yaw: u.yaw + Math.atan2(Math.sin(yaw), Math.cos(yaw)) * f,
      };
    });
    c.watch = c.actors.find((a) => a.id === c.focus) || c.actors[0];
  }
  skip() {
    this.clip = null;
  }
}

export function observe(g, advance = false) {
  const living = g.all.filter(
    (a) =>
      !a.dead &&
      a.id !== g.me.id &&
      a.team === g.me.team &&
      !hidden(g.me, a, g.clock),
  );
  const i = living.findIndex((a) => a.id === g.watchId);
  const target = living.length
    ? living[i < 0 ? 0 : (i + Number(advance)) % living.length]
    : null;
  g.watchId = target?.id;
  return target;
}
export function award(g, b) {
  if (!b) return;
  const labels = [];
  if (g.lastNemesis === b.name) {
    labels.push("复仇");
    g.lastNemesis = null;
  }
  if (b.critical) labels.push("爆头");
  if (!g.gun.cap && g.bio && !g.me.team) labels.push("近战终结");
  g.chain = g.chainAt > g.clock ? g.chain + 1 : 1;
  g.chainAt = g.clock + 3.5;
  if (g.chain > 1) labels.push(g.chain + " 连杀");
  g.medal = { text: labels.join(" · ") || "击破", t: g.clock };
}
