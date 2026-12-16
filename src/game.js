import { relayAt, rotation, tickRelay, insideRelay } from "./relay.js";
import { stats } from "./balance.js";
import {
  canStand,
  trace,
  height,
  fall,
  walk,
  updateWorld,
  breakPane,
} from "./world.js";
import { meshRoutes } from "./navigation.js";
import { special, meteor, has } from "./mutation.js";
import { fields, layout, newDrops } from "./maps.js";
import { swing, contactDelay } from "./melee.js";
import { beginSlash, advanceSlash, cancelMelee, inArc } from "./slash.js";
import { PREP, pace, defaults } from "./rules.js";
import { activate, cast, edge, strike, vitals, recordKill } from "./combat.js";
export function earnedXP(result) {
  return (
    result.k * 10 + (result.win ? 100 : 30) + (result.hot ? result.hold * 2 : 0)
  );
}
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
    size: "16 / 32 人",
    goal: "20 秒准备",
    desc: "全员以人类身份入场。20 秒后随机出现母体，幸存者坚持 100 秒获胜。",
  },
];
export { maps, layout, newDrops } from "./maps.js";
export const levels = ["休闲", "标准", "挑战", "专家"];
export const slots = ["主武器", "副武器", "近战"];
export const claw = {
  id: -1,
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
  12: "持续输出的六联星束，拥有大容量能源仓。",
  13: "命中释放半径 4.5 米的引力波，波及伤害为 65%。",
  14: "镜像双刃可同时命中扇形区域内的多个目标。",
  15: "重击命中时，目标减速 35%，持续 1.5 秒。",
  16: "大范围横扫，近身同时命中多个目标。",
  17: "高速连打，重击前摇较短。",
  8: "电弧可跳向附近两名敌人，造成一半伤害。",
  9: "命中后使敌人减速 35%，持续 1.5 秒。",
  10: "一次挥击可命中前方范围内的多个敌人。",
  11: "两档变倍，裂变脉冲可贯穿两名敌人，第二个目标承受 60% 伤害。",
};
export const supplies = [
  { tier: "基础", name: "医疗", color: "#52edac", effect: "恢复 50 生命" },
  {
    tier: "稀有",
    name: "超载",
    color: "#ffc33d",
    effect: "伤害提升 50% · 10 秒",
  },
  {
    tier: "史诗",
    name: "能源",
    color: "#53ceff",
    effect: "弹药补满且不消耗 · 12 秒",
  },
];
const optics = { 1: [3, 5], 11: [2, 4] };
export const gear = [
  ["疾风", "VX-7", "突击步枪", 0, 34, 0.11, 40, 1.6, 0xffae2b],
  ["极光", "AR-09", "脉冲狙击枪", 0, 115, 1.05, 8, 2.1, 0x48d4ff],
  ["蜂鸟", "P-36", "冲锋枪", 0, 23, 0.065, 54, 1.4, 0xf5614a],
  ["夜枭", "K-12", "能量手枪", 1, 38, 0.2, 20, 1, 0x5ec1f5],
  ["黑曜", "H-6", "重型手枪", 1, 68, 0.42, 10, 1.3, 0xb294ff],
  ["流影", "E-1", "战术匕首", 2, 60, 0.31, 0, 0, 0x54f8cf, 2.6],
  ["断界", "T-9", "光刃长刀", 2, 125, 0.77, 0, 0, 0xff9c39, 3.4],
  ["霜牙", "F-2", "双刃短刀", 2, 48, 0.22, 0, 0, 0x97bfff, 2.3],
  ["雷涌", "L-88", "电弧发射器", 0, 39, 0.21, 28, 1.75, 0xb999ff],
  ["凝霜", "S-04", "冰晶手炮", 1, 30, 0.24, 22, 1.2, 0x52fafa],
  ["星环", "R-5", "回旋刃", 2, 76, 0.53, 0, 0, 0xfa5c9a, 3],
  ["巴雷特", "B-90", "赤曜重狙", 0, 185, 1.48, 7, 2.65, 0xff4d35],
  ["星旋", "VX-90", "聚束阵列", 0, 25, 0.062, 110, 2.9, 0xffa433],
  ["引潮", "T-03", "重力脉冲", 0, 86, 0.88, 9, 2.3, 0x50cfff],
  ["双月", "D-3", "镜像双刃", 2, 63, 0.38, 0, 0, 0x69ffda, 2.7],
  ["永冻", "Z-8", "晶体巨剑", 2, 144, 0.91, 0, 0, 0x87cdff, 3.6],
  ["熔心", "R-7", "赤焰战斧", 2, 109, 0.73, 0, 0, 0xff623d, 3.15],
  ["震星", "M-2", "动力拳套", 2, 43, 0.197, 0, 0, 0xc085ff, 2.1],
].map(
  (
    [name, code, type, slot, damage, delay, cap, load, color, range = 80],
    id,
  ) => ({
    name,
    code,
    type,
    slot,
    damage,
    delay,
    cap,
    load,
    color,
    range,
    id,
    optics: optics[id],
  }),
);
export const barrett = gear[11];
export const initial = {
  name: "孤狼",
  mode: 0,
  zone: 0,
  map: 0,
  level: 1,
  sens: 1,
  scopeSens: 1,
  shake: 0.7,
  volume: true,
  loadout: [0, 3, 5],
  packs: defaults,
  pack: 0,
  tempo: 1,
  size: 16,
  variant: 0,
  trinket: 0,
  strain: 0,
  records: [],
  xp: 0,
  quality: 1,
  bladeFx: 1,
};
export const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
export const dist = (a, b) =>
  Math.hypot(b.x - a.x, b.z - a.z, (b.y || 0) - (a.y || 0));
export const free = (a, boxes, radius = 18) =>
  Math.max(Math.abs(a.x), Math.abs(a.z)) < radius - 0.45 &&
  (boxes.world
    ? canStand(a, boxes.world)
    : !boxes.some(
        (b) =>
          Math.abs(a.x - b.x) < b.w / 2 + 0.43 &&
          Math.abs(a.z - b.z) < b.d / 2 + 0.43,
      ));
export function clear(a, b, boxes, pad = 0) {
  if (boxes.world) {
    if (pad > 0) {
      if (Math.abs((a.y || 0) - (b.y || 0)) > 0.46) return false;
      const low = (p) => ({ x: p.x, z: p.z, y: (p.y || 0) - 1.14 });
      if (trace(boxes.world, low(a), low(b), pad)) return false;
    }
    return !trace(boxes.world, a, b, pad);
  }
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
function graph(boxes, radius) {
  const points = boxes
    .flatMap((o) =>
      [-1, 1].flatMap((i) =>
        [-1, 1].map((j) => ({
          x: o.x + (o.w / 2 + 0.58) * i,
          z: o.z + (o.d / 2 + 0.58) * j,
        })),
      ),
    )
    .filter((p) => free(p, boxes, radius));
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
export function guideFor(boxes, radius) {
  return boxes.world ? meshRoutes(boxes.world) : graph(boxes, radius);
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
    this.boxes = opts.world?.walls || layout(opts.map);
    this.world = this.boxes.world;
    this.radius = fields[opts.map].radius;
    this.starts =
      opts.map === 7
        ? [
            [0, -11],
            [-9, -21],
            [9, -21],
            [20, -19],
            [0, 25],
            [-11, 24],
            [11, 24],
            [-20, 20],
          ]
        : starts.map((pair) => pair.map((n) => (n * this.radius) / 18));
    this.guide = opts.presentation
      ? null
      : opts.navigation || guideFor(this.boxes, this.radius);
    this.bio = opts.mode === 2;
    this.ffa = opts.mode === 1;
    this.wave = 0;
    this.time = 180;
    this.clock = 0;
    this.hot = !this.bio && opts.zone === 1;
    if (this.hot) this.relay = relayAt(opts.map, 0, 0, rotation);
    this.score = this.ffa && this.hot ? Array(8).fill(0) : [0, 0];
    this.feed = [];
    this.all = [];
    this.slot = 0;
    this.cool = 0;
    this.reload = 0;
    this.pitch = 0;
    this.jump = 0;
    this.vy = 0;
    this.aim = false;
    this.pack = opts.pack ?? 0;
    this.packs = (opts.packs || defaults).map((kit, i) =>
      i === this.pack ? opts.loadout : kit,
    );
    this.kit = this.packs[this.pack].map((id) => gear[id]);
    this.charge = 0;
    this.packUntil = opts.online ? PREP : 8;
    this.drops = newDrops(opts.map);
    this.me = this.add(0);
    if (opts.online) return;
    if (this.bio) this.nextWave();
    else for (let i = 1; i < 8; i++) this.add(i);
  }
  add(id) {
    const unit = {
      id,
      team: this.ffa ? id : this.bio ? Number(id > 0) : Number(id > 3),
      hold: 0,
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
    let [x, z] = this.starts[a.id % 8];

    if (this.bio && a.id) {
      x = ((-15 + ((a.id * 7) % 31)) * this.radius) / 18;
      z =
        this.opts.map === 7
          ? a.id % 2
            ? 24
            : 8
          : a.id % 2
            ? 2 - this.radius
            : -6;
      if (!free({ x, z }, this.boxes, this.radius))
        z = this.opts.map === 7 ? 25 : 2 - this.radius;
    } else if (!first) {
      const foes = this.all.filter((b) => b.team !== a.team && !b.dead);
      const safety = ([x, z]) =>
        Math.min(
          ...foes.map(
            (b) => dist({ x, z }, b) - (clear({ x, z }, b, this.boxes) ? 4 : 0),
          ),
        ) +
        Math.random() * 3;
      const spots = this.starts
        .map((p) => ({ p, v: safety(p) }))
        .sort((a, b) => b.v - a.v);
      [x, z] = spots[0].p;
    }
    const boss = this.bio && !this.opts.online && this.wave === 3 && a.id === 9;
    const runner =
      this.bio &&
      !this.opts.online &&
      this.wave >= 2 &&
      a.id > 0 &&
      a.id % 3 === 0 &&
      !boss;
    if (boss) a.name = "裂隙巨兽";
    if (runner) a.name = "疾行者 " + a.id;
    const hp = a.hunter
      ? a.max
      : boss
        ? 420
        : runner
          ? 75
          : this.bio && a.id
            ? 55 + this.wave * 24
            : 100;
    Object.assign(a, {
      x,
      z,
      hp,
      y:
        this.opts.map === 7 && z === -11 && x === 0 && !this.opts.online
          ? 4
          : 0,
      dy: 0,
      air: false,
      jump: 0,
      max: hp,
      crouch: false,
      motion: null,
      clawAt: 0,
      boss,
      runner,
      armor: a.hunter ? 50 : 0,
      armorUntil: 0,
      skillAt: 0,
      hitUntil: 0,
      chainUntil: 0,
      yaw: Math.atan2(-x, z),
      dead: 0,
      shield: first ? 0 : 1.1,
      wait: 1,
      think: 0,
      target: null,
      vx: 0,
      vz: 0,
    });
    a.surge = a.slow = a.power = a.energy = 0;
    if (!a.id) {
      cancelMelee(this);
      this.packUntil = this.opts.online ? PREP : this.clock + (first ? 8 : 5);
      this.stock = new Map();
      this.ammo = [0, 0, 0];
      this.reserve = [0, 0, 0];
      this.refill();
      this.reload = this.pitch = this.jump = this.vy = 0;
      this.clearJump();
      this.aim = false;
    }
  }
  nextWave() {
    this.wave++;
    this.beaconAt = this.clock + 4;
    this.relay = null;
    this.all.length = 1;
    this.me.hp = 100;
    this.spawn(this.me, true);
    for (let i = 1; i <= 3 + this.wave * 2; i++) this.add(i);
    this.intermission = 0;
    this.emit("wave");
  }
  transform() {
    return activate(this);
  }
  ability() {
    return cast(this, clear, dist);
  }
  get canPack() {
    return (
      !this.me.team &&
      !this.me.hunter &&
      !this.me.dead &&
      !this.done &&
      this.clock < this.packUntil
    );
  }
  changePack(index) {
    if (
      !this.canPack ||
      !Number.isInteger(index) ||
      !this.packs[index] ||
      index === this.pack
    )
      return false;
    this.kit.forEach((w, i) =>
      this.stock.set(w.id, [this.ammo[i], this.reserve[i]]),
    );
    this.pack = index;
    this.kit = this.packs[index].map((id) => gear[id]);
    this.kit.forEach((w, i) => {
      [this.ammo[i], this.reserve[i]] = this.stock.get(w.id) ?? [
        w.cap,
        this.capacity(w),
      ];
    });
    this.slot = 0;
    this.aim = false;
    this.reload = 0;
    cancelMelee(this);
    this.cool = 0.22;
    this.emit("switch");
    return true;
  }
  heavy() {
    return beginSlash(this, true);
  }
  get canScope() {
    return !!this.gun.optics && !this.me.dead && !this.done;
  }
  get aim() {
    return this._aim && this.canScope && this._optic === this.gun;
  }
  set aim(request) {
    this._aim = !!request && this.canScope;
    this._optic = this._aim ? this.gun : null;
    if (!this._aim) this.deepZoom = false;
  }
  get scoped() {
    return this.aim;
  }
  get canZoom() {
    return this.scoped && this.gun.optics.length > 1;
  }
  get zoom() {
    return this.scoped
      ? this.gun.optics[this.deepZoom && this.canZoom ? 1 : 0]
      : 1;
  }
  toggleZoom() {
    if (!this.canScope) return;
    if (!this.aim) {
      this.deepZoom = false;
      this.aim = true;
    } else if (this.canZoom && !this.deepZoom) this.deepZoom = true;
    else this.aim = false;
  }
  get gun() {
    if (this.me.hunter) return edge;
    if (this.opts.online && this.me.team) return claw;
    if (this.opts.online && this.slot === 0)
      return special(this.me, this.clock) || this.kit[0];
    return this.kit[this.slot];
  }
  switch(s) {
    if (
      !this.me.hunter &&
      this.slot !== s &&
      !(this.opts.online && this.me.team)
    ) {
      cancelMelee(this);
      this.slot = s;
      this.aim = false;
      this.reload = 0;
      this.cool = Math.max(0.17, this.cool);
      this.emit("switch");
    }
  }
  capacity(w) {
    if (w.id < 0) return w.cap * 2;
    return w.cap * (w.slot === 1 ? 3 : this.bio ? 6 : 4);
  }
  refill() {
    this.kit.forEach((w, i) => {
      const item =
        i === 0 && this.me && this.opts.online
          ? special(this.me, this.clock) || w
          : w;
      this.ammo[i] = item.cap;
      this.reserve[i] = this.capacity(item);
    });
  }
  // Temporary equipment has its own pool. Keep the previous primary intact.
  equipPrimary(w) {
    if (w !== this.kit[0] && !this.stowed)
      this.stowed = [this.ammo[0], this.reserve[0]];
    this.ammo[0] = w.cap;
    this.reserve[0] = this.capacity(w);
  }
  restorePrimary() {
    const w = special(this.me, this.clock);
    if (w) this.equipPrimary(w);
    else if (this.stowed) {
      [this.ammo[0], this.reserve[0]] = this.stowed;
      this.stowed = null;
    }
  }
  load() {
    if (
      !this.reload &&
      this.reserve[this.slot] > 0 &&
      this.ammo[this.slot] < this.gun.cap &&
      !this.me.dead
    ) {
      this.reload = this.gun.load;
      this.emit("load");
    }
  }
  collect() {
    const p = this.me;
    if (p.dead || (this.opts.online && (p.team || this.clock < PREP))) return;
    for (const drop of this.drops) {
      if (
        drop.ready > this.clock ||
        dist(drop, p) > 1.45 ||
        !clear(p, drop, this.boxes)
      )
        continue;
      if (drop.type === 0) {
        if (p.hp >= p.max) continue;
        p.hp = Math.min(p.max, p.hp + (p.full && p.hunter ? 1000 : 50));
      } else if (drop.type === 1) p.power = this.clock + 10;
      else if (p.hunter) {
        const limit = p.full ? 500 : 50;
        if (p.armor >= limit) continue;
        p.armor = limit;
      } else {
        p.energy = this.clock + 12;
        this.reload = 0;
        this.refill();
        if (this.stowed)
          this.stowed = [this.kit[0].cap, this.capacity(this.kit[0])];
      }
      drop.ready = this.clock + 22;
      p.pickup = drop.type;
      p.picked = this.clock + 2.2;
      this.emit("supply", drop);
    }
  }
  move(a, x, z) {
    if (this.world) return walk(this.world, a, x, z, this.clock, this.radius);
    if (free({ x: a.x + x, z: a.z }, this.boxes, this.radius)) a.x += x;
    if (free({ x: a.x, z: a.z + z }, this.boxes, this.radius)) a.z += z;
  }
  hurt(a, b, n, critical = false) {
    if (b.shield > 0 || this.done || b.dead) return;
    const info = strike(a, b, n, this.clock, critical);
    if (b === this.me) this.emit("hurt", info);
    if (!b.hp) {
      if (b === this.me) {
        this.aim = false;
        cancelMelee(this);
      }
      b.d++;
      a.k++;
      recordKill(a, this.clock);
      b.dead = this.bio ? 999 : 2.5;
      if (!this.ffa && !this.hot) this.score[a.team]++;
      this.feed.unshift({
        a: a.name,
        b: b.name,
        t: this.clock,
        me: a === this.me,
        id: a.id,
        victim: b.id,
        critical,
        finisher: !this.gun.cap && a === this.me,
      });
      this.feed.length = Math.min(4, this.feed.length);
      if (a === this.me) this.emit("kill", info);
      if (this.bio) {
        if (b === this.me) this.finish(false);
        else if (this.all.slice(1).every((c) => c.dead)) {
          if (this.wave === 3) this.finish(true);
          else this.intermission = 3;
        }
      } else if (!this.hot && (this.ffa ? a.k >= 12 : this.score[a.team] >= 20))
        this.finish(a.team === 0);
    } else if (a === this.me) this.emit("hit", info);
  }
  finish(win) {
    this.done = {
      win,
      ...(this.hot
        ? {
            hot: true,
            hold: this.me.hold,
            score: [this.score[0], Math.max(...this.score.slice(1))],
          }
        : {}),
      dealt: this.me.dealt || 0,
      taken: this.me.taken || 0,
      absorbed: this.me.absorbed || 0,
      best: this.me.best || 0,
      crit: this.me.crit || 0,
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
    if (!this.gun.cap) return beginSlash(this, false);
    if (
      this.charge ||
      this.cool > 0 ||
      this.reload ||
      this.me.dead ||
      this.done
    )
      return;
    const w = this.gun,
      p = this.me;
    if (!(p.energy > this.clock) && !has(p, "flux")) {
      if (!this.ammo[this.slot]) return this.load();
      this.ammo[this.slot]--;
    }
    const hit = w.damage;
    const boost = !this.opts.online && p.power > this.clock ? 1.5 : 1;
    p.veil = 0;
    this.cool = w.delay;
    if (!this.opts.online) this.packUntil = 0;
    p.shield = 0;
    p.flash = this.clock + 0.1;
    this.emit(w === barrett ? "nova" : "shot");
    if (breakPane(this.world, p, this.pitch, w.range)) this.emit("glass");
    const line = [];
    let target,
      near = w.range,
      head = false;
    for (const b of this.all) {
      if (b.dead || b.team === p.team || b.shield > 0) continue;
      const d = dist(p, b),
        dx = b.x - p.x,
        dz = b.z - p.z;
      const side = Math.abs(dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw));
      const y =
        (p.crouch ? 1.16 : 1.58) +
        (p.y || 0) +
        this.jump +
        Math.tan(this.pitch) * Math.hypot(dx, dz) -
        height(b) +
        (b.crouch ? 0.42 : 0);
      if (
        d > near ||
        dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw) < 0 ||
        !clear(p, b, this.boxes)
      )
        continue;
      if (
        side > 0.49 + d * (this.opts.touch ? 0.014 : 0.003) ||
        y < 0 ||
        y > 2.04
      )
        continue;
      if (w === barrett) {
        line.push({ unit: b, d, critical: y > 1.68 });
        continue;
      }
      target = b;
      near = d;
      head = y > 1.68;
    }
    const device = this.objective?.objective;
    if (device?.type === "device") {
      const dx = device.x - p.x,
        dz = device.z - p.z,
        d = dist(device, p);
      const side = Math.abs(dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw));
      const y =
        (p.crouch ? 1.16 : 1.58) +
        (p.y || 0) +
        this.jump +
        Math.tan(this.pitch) * Math.hypot(dx, dz);
      if (
        d <= near &&
        !line.some((b) => b.d < d) &&
        (d < 1 || dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw) > 0) &&
        side < 1.05 &&
        y > 0 &&
        y < 2.65 &&
        clear(p, device, this.boxes)
      ) {
        this.objective.hitDevice(this, hit);
        return;
      }
    }
    if (line.length) {
      // Only unobstructed hits qualify. Resolve the nearest two in depth order.
      const hits = line.sort((a, b) => a.d - b.d).slice(0, 2);
      if (hits.length === 2) this.emit("pierce");
      for (const [i, { unit, critical }] of hits.entries()) {
        const n = Math.round(hit * (i ? 0.6 : 1) * boost);
        this.hurt(p, unit, n * (critical ? 2 : 1), critical);
      }
    }
    if (target) {
      const damage = Math.round(hit * boost);
      if (w.id === 9) target.slow = this.clock + 1.5;
      this.hurt(p, target, damage * (head ? 2 : 1), head);
      if (w === meteor || w.id === 13) {
        target.burst = this.clock + 0.42;
        for (const b of this.all)
          if (
            b !== target &&
            !b.dead &&
            b.team !== p.team &&
            dist(target, b) < 4.5 &&
            clear(target, b, this.boxes)
          )
            this.hurt(p, b, Math.round(damage * 0.65));
      }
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
    const tempo = pace(this.opts.tempo);
    a.wait -= dt;
    a.think -= dt;
    if (a.push && a.node !== a && dist(a, a.node) < 0.43) a.think = 0;
    if (a.think <= 0 || a.target?.dead) {
      a.think = (0.17 + 0.055 * (2 - lv) + Math.random() * 0.11) / tempo;
      if (!(a.changeAt > this.clock)) {
        a.changeAt = this.clock + (0.48 + Math.random() * 0.92) / tempo;
        a.strafe = Math.random() < 0.18 ? 0 : Math.random() < 0.5 ? -1 : 1;
        a.preferred = [6, 9, 4, 7][a.id % 4] + Math.random() * 1.6;
      }
      let nearest = Infinity;
      for (const b of this.all) {
        if (b.team === a.team || b.dead) continue;
        const visible = clear(a, b, this.boxes);
        const focus =
          visible && !this.bio
            ? (b === a.target ? 2 : 0) + (b.hp <= 35 ? 1.5 : 0)
            : 0;
        const v =
          dist(a, b) + (visible ? 0 : 18) + (b.shield > 0 ? 9 : 0) - focus;
        if (v < nearest) {
          nearest = v;
          a.target = b;
        }
      }
      if (nearest === Infinity) {
        a.target = null;
        if (!this.hot) return;
      }
      // Injured competitors break contact to reach an available medical crate.
      const medical = this.drops[0];
      a.recover =
        !this.bio &&
        a.hp < (this.hot ? 20 : 35) &&
        medical.ready <= this.clock &&
        dist(a, medical) < 12;
      if (
        a.recover &&
        dist(a, medical) < 1.45 &&
        clear(a, medical, this.boxes)
      ) {
        a.hp = Math.min(a.max, a.hp + 50);
        medical.ready = this.clock + 22;
        a.recover = false;
      }
      // Two runners per side. One extra teammate retakes a lost site.
      // In survival, one pursuing unit may break away to power the beacon.
      const r = this.relay;
      const slot = a.id % 4;
      a.push = this.bio
        ? !!r &&
          r.claimed == null &&
          a.id === this.wave &&
          nearest > 3 &&
          dist(a, r) < 18
        : this.hot &&
          !a.recover &&
          (!a.target ||
            (this.ffa
              ? (a.id + Math.floor(this.clock / rotation)) % 3 !== 0
              : slot === 1 ||
                slot === 2 ||
                (slot === 3 && r.team != null && r.team !== a.team)));
      if (a.push && insideRelay(a, r, this.boxes, clear)) {
        a.node = a;
      } else
        a.node = this.guide(a, a.recover ? medical : a.push ? r : a.target);
    }
    const b = a.target;
    if ((!b || b.dead) && !a.push) return;
    const visible = b && !b.dead && clear(a, b, this.boxes),
      d = b ? dist(a, b) : Infinity,
      goal = a.push
        ? a.node
        : !a.recover && clear(a, b, this.boxes, 0.425)
          ? b
          : a.node;
    const angle = Math.atan2(goal.x - a.x, a.z - goal.z);
    const face =
      a.push && visible
        ? Math.atan2(b.x - a.x, a.z - b.z)
        : goal === a
          ? a.yaw
          : angle;
    const delta = face - a.yaw;
    a.yaw += clamp(
      Math.atan2(Math.sin(delta), Math.cos(delta)),
      -dt * 6,
      dt * 6,
    );
    const speed =
      dt *
      (1 + Math.max(-0.08, Math.min(0.1, (this.me.k - this.me.d) * 0.016))) *
      (a.slow > this.clock ? 0.65 : 1) *
      (a.surge > this.clock ? 1.12 : 1) *
      (this.bio ? 1.42 + 0.3 * this.wave + 0.36 * lv : a.push ? 4.85 : 2.85) *
      (a.runner ? 1.6 : a.boss ? 0.88 : 1) *
      Math.sqrt(tempo);
    if (this.bio && a.clawAt && this.clock >= a.clawAt) {
      a.clawAt = 0;
      if (visible && d <= 1.79 && inArc(a, b, claw, false, a.yaw, 0)) {
        a.flash = this.clock + 0.085;
        this.hurt(a, b, (a.boss ? 24 : a.runner ? 7 : 9) + lv * 4);
      }
    }
    if (a.boss) {
      if (a.windup) {
        if (this.clock < a.windup) return;
        a.windup = 0;
        swing(a, claw, this.clock, true);
        a.blast = this.clock + 0.55;
        a.nextBlast = this.clock + 5;
        if (visible && d <= 4) this.hurt(a, b, 42 + lv * 6);
        return;
      }
      if (!a.clawAt && d <= 3.6 && visible && !(a.nextBlast > this.clock)) {
        swing(a, claw, this.clock, true, true);
        a.windup = this.clock + a.motion.duration;
        this.emit("alarm");
        return;
      }
    }
    const step =
      goal !== b || !visible || d > (this.bio ? 1.2 : a.preferred)
        ? Math.min(dist(a, goal), speed)
        : !this.bio && d < 3
          ? -speed * 0.72
          : 0;
    a.crouch =
      !this.bio &&
      visible &&
      a.id % 4 === 1 &&
      d > 6 &&
      d < 13 &&
      !a.recover &&
      (!a.push || goal === a);
    const side =
      !visible || goal !== b
        ? 0
        : this.bio
          ? a.runner && d > 3 && d < 10
            ? (a.id === 3 ? 1 : -1) * speed * 0.36
            : 0
          : a.strafe * speed * 0.78;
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
    const k = 1 - Math.exp(-dt * 15);
    const crawl = a.crouch ? 0.55 : 1;
    a.vx =
      (a.vx || 0) * (1 - k) +
      (k * crawl * (Math.sin(angle) * step + Math.cos(angle) * side)) / dt;
    a.vz =
      (a.vz || 0) * (1 - k) +
      (k * crawl * (-Math.cos(angle) * step + Math.sin(angle) * side)) / dt;
    this.move(a, a.vx * dt + sx, a.vz * dt + sz);
    if (
      (goal !== a || a.push) &&
      !a.recover &&
      visible &&
      Math.cos(delta) > 0.82 &&
      a.wait <= 0 &&
      d < (this.bio ? 1.55 : a.push && goal !== a ? 7.5 : this.hot ? 15 : 28)
    ) {
      a.wait = this.bio ? 0.83 : 0.43 + Math.random() * 0.35;
      a.shield = 0;
      this.emit("enemy", a);
      if (this.bio) {
        swing(a, claw, this.clock);
        a.clawAt = this.clock + contactDelay(claw);
      } else {
        a.flash = this.clock + 0.085;
        if (Math.random() < (b.id ? 0.46 : 0.27 + 0.135 * lv))
          this.hurt(a, b, b.id ? 21 : 11 + lv * 4);
      }
    }
  }
  step(dt, input = {}) {
    if (this.done) return;
    this.clock += dt;
    updateWorld(this.world, this.clock, this.all);
    this.time -= dt;
    if (!this.bio && this.time <= 1e-8) {
      if (this.hot) {
        this.clock += this.time;
        dt = Math.max(0, dt + this.time);
        this.time = 0;
        tickRelay(this, dt, clear);
        if (this.done) return;
      }
      const diff = this.hot
        ? this.score[0] - Math.max(...this.score.slice(1))
        : this.ffa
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
      if (a.id) {
        this.bot(a, dt);
        if (this.world) fall(this.world, a, this.clock, dt, false);
      }
    }
    if (!this.done && (this.hot || this.bio)) tickRelay(this, dt, clear);
  }
  clearJump() {
    this.jumpHeld = false;
    this.jumpBuffer = this.ledgeGrace = 0;
  }
  control(dt, input) {
    const a = this.me;
    if (a.dead) return;
    this.cool = Math.max(0, this.cool - dt);
    if (
      this.reload > 0 &&
      (this.reload = Math.max(0, this.reload - dt)) === 0
    ) {
      const n = Math.min(
        this.reserve[this.slot],
        this.gun.cap - this.ammo[this.slot],
      );
      this.ammo[this.slot] += n;
      this.reserve[this.slot] -= n;
    }
    a.crouch = !!input.crouch && !a.air && !this.jump;
    const x = input.x || 0,
      z = input.z || 0,
      s =
        (dt *
          (a.crouch ? 0.52 : 1) *
          (a.surge > this.clock ? 1.12 : 1) *
          (a.slow > this.clock ? 0.65 : 1) *
          (a.buff === 1 ? 1.12 : 1) *
          (a.full
            ? stats(a)[1] *
              (a.team || a.hunter
                ? 7 * (a.rush > this.clock ? 1.4 : 1)
                : this.aim
                  ? 3
                  : input.run
                    ? 7
                    : 5.2)
            : a.hunter
              ? 7.1
              : this.opts.online && a.team
                ? a.rush > this.clock
                  ? 10.5
                  : 7.65
                : this.aim
                  ? 3
                  : input.run
                    ? 7
                    : 5.2)) /
        Math.max(1, Math.hypot(x, z));
    const oldX = a.x,
      oldZ = a.z;
    this.move(
      a,
      (x * Math.cos(a.yaw) + z * Math.sin(a.yaw)) * s,
      (x * Math.sin(a.yaw) - z * Math.cos(a.yaw)) * s,
    );
    const scale = a.full ? Math.sqrt(stats(a)[2]) : 1;
    // A tap may start and finish between two simulation frames. Keep one
    // press for the next landing and allow a small step off a ledge.
    if (input.hop || (input.jump && !this.jumpHeld)) this.jumpBuffer = 0.125;
    this.jumpHeld = !!input.jump;
    const jump = this.jumpHeld || this.jumpBuffer > 0;
    if (this.world) {
      if (!a.air) this.ledgeGrace = 0.085;
      if (a.air && a.dy <= 0 && this.ledgeGrace > 0 && jump) a.dy = 5.7 * scale;
      fall(this.world, a, this.clock, dt, jump, scale);
      if (a.air && a.dy > 0) this.ledgeGrace = this.jumpBuffer = 0;
      this.ledgeGrace = Math.max(0, this.ledgeGrace - dt);
    } else {
      if (jump && !this.jump) {
        this.vy = 5 * scale;
        this.jumpBuffer = 0;
      }
      this.vy -= dt * 15;
      this.jump = Math.max(0, this.jump + this.vy * dt);
      a.jump = this.jump;
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (
      a.team &&
      (a.x !== oldX || a.z !== oldZ || a.air || this.jump || input.jump)
    ) {
      a.healAt = this.clock + 5;
      a.healing = 0;
    }
    vitals(a, this.clock);
    this.collect();
    if (!this.gun.cap) advanceSlash(this, dt, input, clear);
    else if (input.fire) this.fire();
  }
}
