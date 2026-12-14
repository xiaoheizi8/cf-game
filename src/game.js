export const modes = [
  {
    title: "团队竞技",
    en: "TEAM DEATHMATCH",
    size: "4 V 4",
    goal: "20 击杀",
    desc: "与队友并肩作战，率先拿下 20 次击杀的队伍获胜。",
  },
  {
    title: "个人竞技",
    en: "FREE FOR ALL",
    size: "8 人混战",
    goal: "12 击杀",
    desc: "全员皆敌，率先完成 12 次击杀或在时间结束时排名第一。",
  },
  {
    title: "生化模式",
    en: "OUTBREAK",
    size: "单人生存",
    goal: "3 波入侵",
    desc: "抵御三波感染者，波次之间恢复生命和弹药。阵亡即失败。",
  },
];
export const maps = ["雾港码头", "赤沙工厂", "零号实验场"];
export const levels = ["休闲", "标准", "挑战"];
export const slots = ["主武器", "副武器", "近战"];
export const claw = {
  id: 11,
  name: "裂变爪",
  code: "Ω",
  slot: 2,
  cap: 0,
  damage: 50,
  delay: 0.65,
  range: 2.25,
  color: 0x84ff41,
};
export const effects = {
  8: "电弧可跳向附近两名敌人，造成一半伤害。",
  9: "命中后使敌人减速 35%，持续 1.5 秒。",
  10: "一次挥击可命中前方范围内的多个敌人。",
};
export const supplies = [
  { name: "医疗", color: "#52edac", effect: "恢复 50 生命" },
  { name: "超载", color: "#ffc33d", effect: "伤害提升 50% · 10 秒" },
  { name: "能源", color: "#53ceff", effect: "弹药补满且不消耗 · 12 秒" },
];
export const newDrops = () =>
  [
    [-5, 12],
    [0, 0],
    [5, -12],
  ].map(([x, z], type) => ({ x, z, type, ready: 0 }));
export const gear = [
  ["疾风", "VX-7", "突击步枪", 0, 34, 0.11, 30, 1.6, 0xffae2b],
  ["极光", "AR-09", "脉冲狙击枪", 0, 115, 1.05, 6, 2.1, 0x48d4ff],
  ["蜂鸟", "P-36", "冲锋枪", 0, 23, 0.065, 42, 1.4, 0xf5614a],
  ["夜枭", "K-12", "能量手枪", 1, 38, 0.2, 15, 1, 0x5ec1f5],
  ["黑曜", "H-6", "重型手枪", 1, 68, 0.42, 7, 1.3, 0xb294ff],
  ["流影", "E-1", "战术匕首", 2, 60, 0.31, 0, 0, 0x54f8cf, 2.6],
  ["断界", "T-9", "光刃长刀", 2, 125, 0.77, 0, 0, 0xff9c39, 3.4],
  ["霜牙", "F-2", "双刃短刀", 2, 48, 0.22, 0, 0, 0x97bfff, 2.3],
  ["雷涌", "L-88", "电弧发射器", 0, 39, 0.21, 22, 1.75, 0xb999ff],
  ["凝霜", "S-04", "冰晶手炮", 1, 30, 0.24, 16, 1.2, 0x52fafa],
  ["星环", "R-5", "回旋刃", 2, 76, 0.53, 0, 0, 0xfa5c9a, 3],
].map(
  (
    [name, code, type, slot, damage, delay, cap, load, color, range = 80],
    id,
  ) => ({ name, code, type, slot, damage, delay, cap, load, color, range, id }),
);
export const initial = {
  name: "孤狼",
  mode: 0,
  map: 0,
  level: 1,
  sens: 1,
  volume: true,
  loadout: [0, 3, 5],
  records: [],
  xp: 0,
  quality: 1,
};
const plans = [
  [
    [-11, 9, 8, 3],
    [6, 10, 4, 3],
    [-3, 5, 3, 4],
    [12, 0, 3, 7],
    [-6, 0, 4, 2],
  ],
  [
    [-8, 11, 3, 5],
    [10, 10, 5, 3],
    [-1, 7, 5, 2],
    [-9, 2, 6, 3],
    [4, 1, 2, 6],
  ],
  [
    [-10, 10, 5, 5],
    [10, 10, 5, 5],
    [0, 8, 3, 3],
    [-9, 0, 3, 4],
    [-3, 2, 3, 2],
  ],
];
export const layout = (i) =>
  plans[i].flatMap(([x, z, w, d]) => [
    { x, z, w, d },
    { x: -x, z: -z, w, d },
  ]);
export const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
export const dist = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
const free = (a, boxes) =>
  Math.max(Math.abs(a.x), Math.abs(a.z)) < 17.55 &&
  !boxes.some(
    (b) =>
      Math.abs(a.x - b.x) < b.w / 2 + 0.43 &&
      Math.abs(a.z - b.z) < b.d / 2 + 0.43,
  );
export function clear(a, b, boxes, pad = 0) {
  const dx = b.x - a.x || 1e-8,
    dz = b.z - a.z || 1e-8;
  return !boxes.some((o) => {
    const x = (o.x - a.x) / dx,
      z = (o.z - a.z) / dz,
      u = (o.w * 0.5 + pad) / Math.abs(dx),
      v = (o.d * 0.5 + pad) / Math.abs(dz);
    return Math.max(x - u, z - v, 0) < Math.min(x + u, z + v, 1);
  });
}
// Shortest routes around cover, shared by all bots in this match.
function graph(boxes) {
  const points = boxes
    .flatMap((o) =>
      [-1, 1].flatMap((i) =>
        [-1, 1].map((j) => ({
          x: o.x + (o.w / 2 + 0.58) * i,
          z: o.z + (o.d / 2 + 0.58) * j,
        })),
      ),
    )
    .filter((p) => free(p, boxes));
  const routes = points.map((a) =>
    points.map((b) => (clear(a, b, boxes, 0.44) ? dist(a, b) : Infinity)),
  );
  for (let k = 0; k < points.length; k++)
    for (const row of routes)
      for (let i = 0; i < points.length; i++)
        row[i] = Math.min(row[i], row[k] + routes[k][i]);
  return (a, b) => {
    if (clear(a, b, boxes, 0.44)) return b;
    const tails = points.map((p) =>
      clear(p, b, boxes, 0.43) ? dist(p, b) : Infinity,
    );
    let best = Infinity,
      next = b;
    points.forEach((p, i) => {
      if (dist(a, p) < 0.12 || !clear(a, p, boxes, 0.425)) return;
      const score =
        dist(a, p) + Math.min(...routes[i].map((v, j) => v + tails[j]));
      if (score < best) {
        best = score;
        next = p;
      }
    });
    return next;
  };
}
const names = ["玩家", "雨燕", "方舟", "折光", "雷鸣", "暮色", "零度", "逆流"];
const starts = [
  [0, 15],
  [-6, 15],
  [6, 15],
  [15, 7],
  [0, -15],
  [6, -15],
  [-6, -15],
  [-15, -7],
];
export class Match {
  constructor(opts, emit = () => {}) {
    this.opts = opts;
    this.emit = emit;
    this.boxes = layout(opts.map);
    this.guide = graph(this.boxes);
    this.bio = opts.mode === 2;
    this.ffa = opts.mode === 1;
    this.wave = 0;
    this.time = 180;
    this.clock = 0;
    this.score = [0, 0];
    this.feed = [];
    this.all = [];
    this.slot = 0;
    this.cool = 0;
    this.reload = 0;
    this.pitch = 0;
    this.jump = 0;
    this.vy = 0;
    this.aim = false;
    this.kit = opts.loadout.map((i) => gear[i]);
    this.drops = newDrops();
    this.me = this.add(0);
    if (opts.online) return;
    if (this.bio) this.nextWave();
    else for (let i = 1; i < 8; i++) this.add(i);
  }
  add(id) {
    const unit = {
      id,
      team: this.ffa ? id : this.bio ? Number(id > 0) : Number(id > 3),
      name: id ? (this.bio ? "感染者 " + id : names[id]) : this.opts.name,
      k: 0,
      d: 0,
      dead: 0,
    };
    this.all.push(unit);
    this.spawn(unit, true);
    return unit;
  }
  spawn(a, first) {
    let [x, z] = starts[a.id % 8];
    if (this.bio && a.id) {
      x = -15 + ((a.id * 7) % 31);
      z = a.id % 2 ? -16 : -6;
      if (!free({ x, z }, this.boxes)) z = -16;
    } else if (!first) {
      const foes = this.all.filter((b) => b.team !== a.team && !b.dead);
      const safety = ([x, z]) =>
        Math.min(
          ...foes.map(
            (b) => dist({ x, z }, b) - (clear({ x, z }, b, this.boxes) ? 4 : 0),
          ),
        ) +
        Math.random() * 3;
      const spots = starts
        .map((p) => ({ p, v: safety(p) }))
        .sort((a, b) => b.v - a.v);
      [x, z] = spots[0].p;
    }
    const hp = this.bio && a.id ? 55 + this.wave * 24 : 100;
    Object.assign(a, {
      x,
      z,
      hp,
      max: hp,
      yaw: Math.atan2(-x, z),
      dead: 0,
      shield: first ? 0 : 1.1,
      wait: 1,
      think: 0,
      target: null,
    });
    a.slow = a.power = a.energy = 0;
    if (!a.id) {
      this.ammo = this.kit.map((w) => w.cap);
      this.reload = this.pitch = this.jump = this.vy = 0;
      this.aim = false;
    }
  }
  nextWave() {
    this.wave++;
    this.all.length = 1;
    this.me.hp = 100;
    this.spawn(this.me, true);
    for (let i = 1; i <= 3 + this.wave * 2; i++) this.add(i);
    this.intermission = 0;
    this.emit("wave");
  }
  get gun() {
    return this.opts.online && this.me.team ? claw : this.kit[this.slot];
  }
  switch(s) {
    if (this.slot !== s && !(this.opts.online && this.me.team)) {
      this.slot = s;
      this.aim = false;
      this.reload = 0;
      this.cool = Math.max(0.17, this.cool);
      this.emit("switch");
    }
  }
  load() {
    if (!this.reload && this.ammo[this.slot] < this.gun.cap && !this.me.dead) {
      this.reload = this.gun.load;
      this.emit("load");
    }
  }
  collect() {
    const p = this.me;
    if (p.dead || (this.opts.online && p.team)) return;
    for (const drop of this.drops) {
      if (
        drop.ready > this.clock ||
        dist(drop, p) > 1.45 ||
        !clear(p, drop, this.boxes)
      )
        continue;
      if (drop.type === 0) {
        if (p.hp >= p.max) continue;
        p.hp = Math.min(p.max, p.hp + 50);
      } else if (drop.type === 1) p.power = this.clock + 10;
      else {
        p.energy = this.clock + 12;
        this.reload = 0;
        this.ammo = this.kit.map((w) => w.cap);
      }
      drop.ready = this.clock + 22;
      p.pickup = drop.type;
      p.picked = this.clock + 2.2;
      this.emit("supply", drop);
    }
  }
  move(a, x, z) {
    if (free({ x: a.x + x, z: a.z }, this.boxes)) a.x += x;
    if (free({ x: a.x, z: a.z + z }, this.boxes)) a.z += z;
  }
  hurt(a, b, n) {
    if (b.shield > 0 || this.done || b.dead) return;
    b.hp = Math.max(0, b.hp - n);
    if (b === this.me) this.emit("hurt", a);
    if (!b.hp) {
      b.d++;
      a.k++;
      b.dead = this.bio ? 999 : 2.5;
      if (!this.ffa) this.score[a.team]++;
      this.feed.unshift({
        a: a.name,
        b: b.name,
        t: this.clock,
        me: a === this.me,
      });
      this.feed.length = Math.min(4, this.feed.length);
      if (a === this.me) this.emit("kill", b);
      if (this.bio) {
        if (b === this.me) this.finish(false);
        else if (this.all.slice(1).every((c) => c.dead)) {
          if (this.wave === 3) this.finish(true);
          else this.intermission = 3;
        }
      } else if (this.ffa ? a.k >= 12 : this.score[a.team] >= 20)
        this.finish(a.team === 0);
    } else if (a === this.me) this.emit("hit", b);
  }
  finish(win) {
    this.done = {
      win,
      k: this.me.k,
      d: this.me.d,
      mode: this.opts.mode,
      map: this.opts.map,
      seconds: Math.ceil(this.clock),
      date: new Date().toLocaleDateString("zh-CN"),
    };
    this.emit("end", this.done);
  }
  fire() {
    if (this.cool > 0 || this.reload || this.me.dead || this.done) return;
    const w = this.gun,
      p = this.me;
    if (w.cap && !this.ammo[this.slot]) return this.load();
    if (!(p.energy > this.clock)) this.ammo[this.slot] -= Number(!!w.cap);
    this.cool = w.delay;
    p.shield = 0;
    this.emit(w.cap ? "shot" : "slice");
    let target,
      near = w.range,
      head = false;
    for (const b of this.all) {
      if (b.dead || b.team === p.team || b.shield > 0) continue;
      const d = dist(p, b),
        dx = b.x - p.x,
        dz = b.z - p.z;
      const side = Math.abs(dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw));
      const y = 1.58 + this.jump + Math.tan(this.pitch) * d - (b.jump || 0);
      if (
        d > near ||
        dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw) < 0 ||
        !clear(p, b, this.boxes)
      )
        continue;
      if (
        w.cap
          ? side > 0.49 + d * (this.opts.touch ? 0.014 : 0.003) ||
            y < 0 ||
            y > 2.04
          : side > d * 0.8
      )
        continue;
      if (w.id === 10) {
        this.hurt(
          p,
          b,
          Math.round(w.damage * (p.power > this.clock ? 1.5 : 1)),
        );
        continue;
      }
      target = b;
      near = d;
      head = y > 1.68 && !!w.cap;
    }
    if (target) {
      const damage = Math.round(w.damage * (p.power > this.clock ? 1.5 : 1));
      if (w.id === 9) target.slow = this.clock + 1.5;
      this.hurt(p, target, damage * (head ? 2 : 1));
      if (w.id === 8) {
        const chain = this.all
          .filter(
            (b) =>
              b !== target &&
              !b.dead &&
              b.team !== p.team &&
              b.shield <= 0 &&
              dist(target, b) < 5 &&
              clear(target, b, this.boxes),
          )
          .sort((a, b) => dist(target, a) - dist(target, b))
          .slice(0, 2);
        for (const b of chain) {
          this.hurt(p, b, Math.round(damage / 2));
          b.arc = this.clock + 0.2;
        }
      }
    }
  }
  bot(a, dt) {
    const lv = this.opts.level;
    a.wait -= dt;
    a.think -= dt;
    if (a.think <= 0 || a.target?.dead) {
      a.think = 0.23 + Math.random() * 0.12;
      let nearest = Infinity;
      for (const b of this.all) {
        if (b.team === a.team || b.dead) continue;
        const v = dist(a, b) + (clear(a, b, this.boxes) ? 0 : 18);
        if (v < nearest) {
          nearest = v;
          a.target = b;
        }
      }
      if (nearest === Infinity) {
        a.target = null;
        return;
      }
      a.node = this.guide(a, a.target);
    }
    const b = a.target;
    if (!b || b.dead) return;
    const visible = clear(a, b, this.boxes),
      d = dist(a, b),
      goal = clear(a, b, this.boxes, 0.425) ? b : a.node;
    a.yaw = Math.atan2(goal.x - a.x, a.z - goal.z);
    const speed =
      dt *
      (a.slow > this.clock ? 0.65 : 1) *
      (this.bio ? 1.42 + 0.3 * this.wave + 0.36 * lv : 2.85);
    const step =
      goal !== b || !visible || d > (this.bio ? 1.2 : 7)
        ? Math.min(dist(a, goal), speed)
        : 0;
    const side =
      this.bio || !visible || goal !== b
        ? 0
        : Math.sin(this.clock * 2 + a.id) * speed * 0.7;
    let sx = 0,
      sz = 0;
    for (const other of this.all) {
      if (other === a || other.dead) continue;
      const space = dist(other, a);
      if (space < 0.84 && space > 0.001) {
        const factor = (dt * 6 * (0.84 - space)) / space;
        sx += (a.x - other.x) * factor;
        sz += (a.z - other.z) * factor;
      }
    }
    this.move(
      a,
      Math.sin(a.yaw) * step + Math.cos(a.yaw) * side + sx,
      -Math.cos(a.yaw) * step + Math.sin(a.yaw) * side + sz,
    );
    if (visible && a.wait <= 0 && d < (this.bio ? 1.55 : 28)) {
      a.wait = this.bio ? 0.83 : 0.43 + Math.random() * 0.35;
      this.emit("enemy", a);
      if (this.bio || Math.random() < (b.id ? 0.46 : 0.27 + 0.135 * lv))
        this.hurt(a, b, this.bio ? 9 + lv * 4 : b.id ? 21 : 11 + lv * 4);
    }
  }
  step(dt, input = {}) {
    if (this.done) return;
    this.clock += dt;
    this.time -= dt;
    if (!this.bio && this.time <= 0) {
      const diff = this.ffa
        ? this.me.k - Math.max(...this.all.slice(1).map((b) => b.k))
        : this.score[0] - this.score[1];
      return this.finish(diff === 0 ? null : diff > 0);
    }
    if (this.intermission > 0 && (this.intermission -= dt) <= 0)
      this.nextWave();
    this.control(dt, input);
    for (const a of this.all) {
      if (this.done) break;
      a.shield -= dt;
      if (a.dead) {
        if (!this.bio && (a.dead -= dt) <= 0) this.spawn(a, false);
        continue;
      }
      if (a.id) this.bot(a, dt);
    }
  }
  control(dt, input) {
    const a = this.me;
    if (a.dead) return;
    this.cool = Math.max(0, this.cool - dt);
    if (this.reload > 0 && (this.reload = Math.max(0, this.reload - dt)) === 0)
      this.ammo[this.slot] = this.gun.cap;
    const x = input.x || 0,
      z = input.z || 0,
      s =
        (dt *
          (a.slow > this.clock ? 0.65 : 1) *
          (this.opts.online && a.team
            ? 7.65
            : this.aim
              ? 3
              : input.run
                ? 7
                : 5.2)) /
        Math.max(1, Math.hypot(x, z));
    this.move(
      a,
      (x * Math.cos(a.yaw) + z * Math.sin(a.yaw)) * s,
      (x * Math.sin(a.yaw) - z * Math.cos(a.yaw)) * s,
    );
    if (input.jump && !this.jump) this.vy = 5;
    this.vy -= dt * 15;
    this.jump = Math.max(0, this.jump + this.vy * dt);
    this.collect();
    if (input.fire) this.fire();
  }
}
