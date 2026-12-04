import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { World } from '../world/collide';
import { Gun, WEAPONS, wAds, type WDef } from './weapons';

export type Fx = 'human' | 'hero' | 'ghost' | 'red' | 'mother' | 'merc';

export const FX: Record<Fx, { hp: number; speed: number; jump: number; scale: number; hunch: number; r: number; faction: 'human' | 'ghost'; label: string }> = {
  human: { hp: 100, speed: 5.1, jump: 5.1, scale: 1, hunch: 0, r: .38, faction: 'human', label: '佣兵' },
  hero: { hp: 1400, speed: 5.9, jump: 6.4, scale: 1.12, hunch: .1, r: .42, faction: 'human', label: '幽灵猎手' },
  ghost: { hp: 3200, speed: 6.2, jump: 6.6, scale: 1.1, hunch: .28, r: .42, faction: 'ghost', label: '绿色幽灵' },
  red: { hp: 2400, speed: 7.4, jump: 7.4, scale: 1.04, hunch: .22, r: .4, faction: 'ghost', label: '红色幽灵' },
  mother: { hp: 5400, speed: 5.6, jump: 6.0, scale: 1.26, hunch: .34, r: .48, faction: 'ghost', label: '幽灵母体' },
  // 团队竞技：潜伏者（穿红衣的人类兵种，阵营仍记为 ghost 以复用敌我判定）
  merc: { hp: 100, speed: 5.1, jump: 5.1, scale: 1, hunch: 0, r: .38, faction: 'ghost', label: '潜伏者' }
};

/** 人形（拿枪、有头盔战术背心）而非变异体 */
export const SOLDIER: Record<Fx, boolean> = { human: true, hero: true, merc: true, ghost: false, red: false, mother: false };

const PAL: Record<Fx, { skin: number; cloth: number; acc: number; glow: number }> = {
  human: { skin: 0xc9a07a, cloth: 0x3c4a3a, acc: 0x22282e, glow: 0x000000 },
  hero: { skin: 0xd8b489, cloth: 0x2b2f52, acc: 0xffd25a, glow: 0x6a4fd0 },
  ghost: { skin: 0x6fd85c, cloth: 0x2f4a2a, acc: 0x1d2a18, glow: 0x35ff5a },
  red: { skin: 0xd4483f, cloth: 0x4a1c18, acc: 0x2a0f0c, glow: 0xff3b2a },
  mother: { skin: 0x9a4fd0, cloth: 0x35174a, acc: 0x1c0c28, glow: 0xc25aff },
  merc: { skin: 0xbf9570, cloth: 0x6b2a24, acc: 0x2a1d18, glow: 0x000000 }
};

/** 各形态的发光/血液色 */
export const GLOW: Record<Fx, number> = { human: 0xff6a5a, hero: 0xffd25a, ghost: 0x7ee36a, red: 0xff5a4a, mother: 0xc25aff, merc: 0xff6a5a };

type Rig = {
  head: THREE.Object3D;
  torso: THREE.Object3D;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  foreL: THREE.Group;
  foreR: THREE.Group;
  /** 手部挂点：武器只挂这里，避免随前臂枢轴翻转而被上臂挡住 */
  handL: THREE.Group;
  handR: THREE.Group;
  /** syncHeld：当前挂在手上的类别模板 + 共用材质 */
  held: string;
  litMat: THREE.Material;
  shinL: THREE.Group;
  shinR: THREE.Group;
  acc: THREE.Object3D;
  glow: THREE.PointLight | null;
};

let uid = 1;

interface Spot2 { x: number; y: number; z: number }

export class Actor {
  readonly id = uid++;
  name: string;
  fx: Fx;
  faction: 'human' | 'ghost';
  isLocal = false;
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  punchY = 0;
  punchP = 0;
  hp: number;
  maxHp: number;
  alive = true;
  crouch = false;
  onGround = true;
  speedNow = 0;
  /** 本帧真实位移速度（m/s）：撞墙时 vel 很大但这个为 0 */
  realSpeed = 0;
  /** realSpeed 的指数平均：抗“一步一停”抖动，AI 防卡用它判断是否真在前进 */
  moveAvg = 0;
  walkPhase = 0;
  guns: Gun[] = [];
  private _slot = 0;
  get slot() { return this._slot; }
  /** 切枪要顺手换掉第三人称手里那把，所以 slot 走 setter */
  set slot(v: number) {
    this._slot = v;
    if (this.parts) this.syncHeld();
  }
  ads = false;
  /**
   * 开镜进度 0~1。`ads` 只是「玩家按住了右键」这个意图，
   * 真正对准要花时间 —— 之前 ADS 是布尔量，AWM 和手枪开镜一样快，
   * 重量属性在瞄准这件事上等于没生效。
   */
  adsT = 0;
  /**
   * 水平后坐的持续漂移（随机游走，不是每发独立随机）。
   * 这是「弹道模式可学习」的来源：AK 会往一边漂，压枪才有意义；
   * 每发独立随机只会得到一团没有形状的噪声。
   */
  sway = 0;
  scoped = false;
  heroEnergy = 0;
  burst = 0;
  respawnAt = 0;
  kills = 0;
  deaths = 0;
  damage = 0;
  score = 0;
  infection = 0;
  lastHitBy = 0;
  slow = 0;
  root = new THREE.Group();
  parts!: Rig;
  private mats: THREE.MeshLambertMaterial[] = [];

  // ---- AI / 战斗状态（由 Game 读写）----
  camp: Spot2 = { x: 0, y: 0, z: 0 };
  /** AI：下次换巡逻点的时间（this.now） */
  roam = 0;
  think = 0;
  path: THREE.Vector3[] = [];
  repath = 0;
  skill = 0;
  skillCd = 0;
  leap = 0;
  strafe = 1;
  react = 0;
  target: Actor | null = null;
  regen = 0;
  armor = 0;
  nextShot = 0;
  nextSwing = 0;
  nextMelee = 0;
  nadeT = 0;
  wish = new THREE.Vector3();
  wantJump = false;
  scan = 0;
  infBy = 0;
  /** 挥击动画剩余时间（melee 时置为 .22） */
  swingT = 0;
  /** 飞扑剩余时间：期间爪击距离更远、双臂张开 */
  leapT = 0;
  /** 无敌剩余时间（猎手觉醒、重生保护） */
  iframe = 0;
  /**
   * 出生保护截止时刻（this.now 时间轴）。参考 cf.html：复活后短暂无敌，
   * **开火立即解除** —— 否则玩家可以躲在保护里偷人，这条比时长更重要。
   */
  shield = 0;
  /** 感染成功次数（结算用） */
  infections = 0;
  streak = 0;
  bestStreak = 0;
  /** 侧倾（跑动转向 / 落地），姿态里做滚转 */
  lean = 0;
  /** 受击硬直剩余时间（damage() 置 .12），姿态里做后仰 */
  hitT = 0;
  /** 落地缓冲剩余时间 */
  landT = 0;
  /** 待机呼吸偏移（只作用于头部位置） */
  breath = 0;
  /** AI 防卡：想走却没走动的累计时间 */
  stuckT = 0;
  /** 躯干中点落在实体盒子里的持续时长：超过阈值说明被挤进几何体，需要自救 */
  embedT = 0;
  /** AI 防卡：当前航点已耗费的时间 */
  wayT = 0;
  /** AI 防卡：临时绕行目标（走到或超时后清空） */
  detour: THREE.Vector3 | null = null;
  /** AI 防卡：绕行目标过期时刻（this.now） */
  detourT = 0;
  /** AI 防卡：侧移方向 ±1 */
  side = 1;
  private wasGround = true;

  constructor(name: string, fx: Fx) {
    this.name = name;
    this.fx = fx;
    this.faction = FX[fx].faction;
    this.maxHp = FX[fx].hp;
    this.hp = this.maxHp;
    this.parts = buildRig(this.root, fx, this.mats);
    // buildRig 只挂默认的步枪/双刀模板，要按当前武器再同步一次
    this.syncHeld();
    const g = PAL[fx].glow;
    this.parts.glow = g ? new THREE.PointLight(g, 3, 6, 2) : null;
    if (this.parts.glow) {
      this.parts.glow.position.set(0, 1.5, 0);
      this.root.add(this.parts.glow);
    }
  }

  get def(): WDef {
    return this.guns[this.slot].def;
  }
  get gun(): Gun {
    return this.guns[this.slot];
  }

  /**
   * 携行重量对机动性的影响。以步枪 3.0kg 为基准（基准即原手感，不动平衡），
   * 近战最轻所以更快，重狙 / 加特林明显拖慢。
   * 幽灵的爪是身体的一部分、不是背着的装备，所以不计重——
   * 否则三种形态的速度曲线会被悄悄改掉。
   */
  spMul() {
    if (!SOLDIER[this.fx]) return 1;
    return THREE.MathUtils.clamp(1 - (this.def.weight - 3) * .05, .7, 1.1);
  }

  /**
   * 换枪时同步第三人称手里那把。以前角色不管拿什么都握着同一坨「步枪形状」：
   * 补给箱捡了巴雷特还是它，切到军刀还是它，第三人称和观战视角一眼假。
   * 模板按类别常驻缓存，clone 只复制变换，几何与材质共用一份。
   */
  syncHeld() {
    if (!SOLDIER[this.fx] || !this.guns?.length) return;
    const key = heldKeyFor(this.def, this.fx);
    const p = this.parts;
    if (key === p.held) return;
    p.held = key;
    const hands: [THREE.Group, string][] = [[p.handR, key], [p.handL, key === 'blade2' ? 'blade2' : 'none']];
    for (const [hand, hk] of hands) {
      const old = hand.getObjectByName('held');
      if (old) hand.remove(old);
      const m = heldMesh(hk, p.litMat);
      if (m) {
        m.name = 'held';
        m.position.set(0, .02, -.09);
        hand.add(m);
      }
    }
  }

  load(ids: string[]) {
    this.guns = ids.map(i => new Gun(i));
    this.slot = 0;
  }

  setFx(fx: Fx) {
    this.fx = fx;
    this.faction = FX[fx].faction;
    const keep = Math.max(1, Math.round(FX[fx].hp * (this.hp / Math.max(1, this.maxHp))));
    this.maxHp = FX[fx].hp;
    this.hp = fx === 'hero' ? this.maxHp : keep;
    this.root.clear();
    this.mats.length = 0;
    this.parts = buildRig(this.root, fx, this.mats);
    // buildRig 只挂默认的步枪/双刀模板，要按当前武器再同步一次
    this.syncHeld();
    const g = PAL[fx].glow;
    this.parts.glow = g ? new THREE.PointLight(g, 3, 6, 2) : null;
    if (this.parts.glow) {
      this.parts.glow.position.set(0, 1.5, 0);
      this.root.add(this.parts.glow);
    }
  }

  eye(out: THREE.Vector3) {
    return out.set(this.pos.x, this.pos.y + (this.crouch ? 1.12 : 1.62) * FX[this.fx].scale, this.pos.z);
  }

  forward(out: THREE.Vector3) {
    const p = this.pitch + this.punchP, y = this.yaw + this.punchY;
    return out.set(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
  }

  right(out: THREE.Vector3) {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  kick(pitch: number, yaw: number) {
    this.punchP += pitch;
    this.punchY += yaw;
  }

  /** 位移积分：愿望方向 + 重力 + 跳跃 */
  step(dt: number, wish: THREE.Vector3, world: World, jump: boolean) {
    const f = FX[this.fx];
    // 开镜进度：线性逼近比指数平滑手感更干脆，收镜快于开镜
    const adsRate = 1 / Math.max(.06, wAds(this.gun.def));
    this.adsT = this.ads
      ? Math.min(1, this.adsT + adsRate * dt)
      : Math.max(0, this.adsT - adsRate * 2.4 * dt);
    // 不打了漂移才归零，否则连点会累积成固定偏一侧（heat>0 = 刚开过火）
    if (this.gun.heat <= 0) this.sway *= Math.max(0, 1 - dt * 2.2);
    const wm = this.spMul();
    const sp = f.speed * wm * (1 - this.slow) * (this.crouch ? .48 : 1);
    const acc = this.onGround ? 34 : 9;
    const w = wish.clone();
    if (w.lengthSq() > 1) w.normalize();
    w.multiplyScalar(sp);
    const cur = new THREE.Vector3(this.vel.x, 0, this.vel.z);
    const add = w.sub(cur);
    const max = acc * dt;
    if (add.length() > max) add.setLength(max);
    this.vel.x += add.x;
    this.vel.z += add.z;
    if (this.onGround) {
      const fr = Math.max(0, 1 - dt * 9);
      if (wish.lengthSq() < .01) {
        this.vel.x *= fr;
        this.vel.z *= fr;
      }
    }
    if (jump && this.onGround) {
      // 重枪抬不起腿：跳跃初速随重量衰减，但保留 86% 下限免得重狙跳不起来
      this.vel.y = f.jump * (0.86 + .14 * wm);
      this.onGround = false;
    }
    this.vel.y -= 19 * dt;
    if (this.vel.y < -34) this.vel.y = -34;
    const d = new THREE.Vector3(this.vel.x * dt, this.vel.y * dt, this.vel.z * dt);
    const r = f.r, h = (this.crouch ? 1.3 : 1.75) * f.scale;
    const lx = this.pos.x, lz = this.pos.z;
    const res = world.move(this.pos, d, r, h, .55);
    this.onGround = res.onGround;
    if (res.onGround && this.vel.y < 0) this.vel.y = 0;
    this.speedNow = Math.hypot(this.vel.x, this.vel.z);
    // 真实位移速度：撞墙时 vel 不为零但位置不动，AI 防卡必须看这个而不是 speedNow
    this.realSpeed = Math.hypot(this.pos.x - lx, this.pos.z - lz) / Math.max(dt, 1e-4);
    // 单帧速度会被“动一下、磨三下”的抖动骗过去（防卡阶梯永远不触发），
    // 所以再维护一个指数平均，AI 判断是否真的在前进时用它。
    this.moveAvg = this.moveAvg * .88 + this.realSpeed * .12;
    this.walkPhase += this.realSpeed * dt * 1.9;
    this.punchP *= Math.max(0, 1 - dt * 6.5);
    this.punchY *= Math.max(0, 1 - dt * 6.5);
    this.slow = Math.max(0, this.slow - dt * .8);
    this.swingT = Math.max(0, this.swingT - dt);
    this.leapT = Math.max(0, this.leapT - dt);
    this.iframe = Math.max(0, this.iframe - dt);
    this.hitT = Math.max(0, this.hitT - dt);
    this.landT = Math.max(0, this.landT - dt);
    if (res.onGround && !this.wasGround) {
      const fall = Math.max(0, -d.y / Math.max(dt, .0001));
      this.landT = THREE.MathUtils.clamp((fall - 5) * .02, .06, .3);
    }
    this.wasGround = res.onGround;
    // 侧倾：把速度投到右手方向，跑动/平移时身体自然外倾
    const lat = this.vel.x * Math.cos(this.yaw) - this.vel.z * Math.sin(this.yaw);
    const lt = THREE.MathUtils.clamp(lat * .035, -.2, .2);
    this.lean += (lt - this.lean) * Math.min(1, dt * 7);
    return res;
  }

  /** 视觉姿态 */
  pose(dt: number) {
    const f = FX[this.fx];
    const sol = SOLDIER[this.fx];
    const p = this.parts;
    this.root.position.copy(this.pos);
    // 模型正面是局部 -z（枪口/面部细节都在 -z），Ry(yaw) 把 -z 转到逻辑前方 (-sin yaw, -cos yaw)
    this.root.rotation.set(0, this.yaw, 0);
    const s = f.scale;
    this.root.scale.set(s, s, s);
    const spd = Math.min(1, this.speedNow / (f.speed * .8));
    const raw = this.speedNow / f.speed;
    const sw = Math.sin(this.walkPhase * 2) * spd;
    const air = !this.onGround ? 1 : 0;
    const cr = this.crouch ? 1 : 0;
    const land = this.landT > 0 ? this.landT / .3 : 0;
    const hit = this.hitT > 0 ? this.hitT / .12 : 0;
    const rush = raw > 1.06 ? 1 : 0;
    const rl = this.guns.length && this.gun.reloading ? 1 : 0;
    const pitch = THREE.MathUtils.clamp(this.pitch, -1, 1);
    // 挥击进度 0→1（swingT 由 melee() 置 .22）
    const sg = this.swingT > 0 ? 1 - this.swingT / .22 : 0;

    // 蹲伏 / 落地只压低上半身（髋部枢轴基准 .82），脚不能跟着下沉，否则整只模型陷进地里
    p.torso.position.y = .82 - cr * .24 - land * .1;

    // 约定：绕 x 正角 = 肢体向前摆（局部 -z 为模型正前方）
    // 因此「向下」的腿/臂正角抬起向前；「向上」的躯干/头正角会后仰，前倾要用负角。
    p.legL.rotation.x = sw * .62 + air * .45 - cr * .3 + land * .25;
    p.legR.rotation.x = -sw * .62 - air * .25 - cr * .3 + land * .25;
    p.shinL.rotation.x = -(Math.max(0, -sw * .5) + air * .8 + cr * .6 + land * .55 + .06);
    p.shinR.rotation.x = -(Math.max(0, sw * .5) + air * .5 + cr * .6 + land * .55 + .06);

    // 躯干前倾（驼背 / 蹲伏 / 跑动 / 落地），受击时后仰
    const leanF = -(f.hunch * 1.5 + cr * .28 + spd * (sol ? .12 : .22) + land * .3 + rush * .14) + hit * .26;
    p.torso.rotation.x = leanF;
    p.torso.rotation.z = this.lean * (sol ? .55 : .3) + hit * .12;
    p.torso.rotation.y = this.fx === 'hero' ? Math.sin(performance.now() / 500) * .03 : hit * .1;
    // 待机呼吸放在头部位置（torso.position 是髋部枢轴 .82，不能拿来当偏移用）
    this.breath = spd < .05 && !air ? Math.sin(performance.now() / 900) * .01 : 0;

    if (sol) {
      // 双手据枪：上臂前抬 + 肘弯把手送到胸前，手部再抵消整条手臂的旋转，
      // 这样枪身始终水平并跟随俯仰，而不是像之前那样竖起来朝天。
      const aim = (this.ads || this.scoped) ? 1 : .45;
      const kick = this.guns.length ? Math.min(1, this.gun.heat) * .16 : 0;
      const aR = .42 + aim * .26 + rl * .5 - sg * .3;
      const fR = 1.0 + aim * .22 - sg * .8 + rl * .45;
      p.armR.rotation.x = aR;
      p.armR.rotation.z = .12 - aim * .05 + rl * .18;
      p.foreR.rotation.x = fR;
      p.handR.rotation.x = -(aR + fR) + .06 + pitch * .55 - kick * 1.4;
      p.handR.rotation.z = rl * .3;
      const aL = .52 + aim * .3 - rl * .25;
      const fL = .92 + aim * .18 - rl * .5;
      p.armL.rotation.x = aL;
      p.armL.rotation.z = -.26 + aim * .1 + rl * .45;
      p.foreL.rotation.x = fL;
      p.handL.rotation.x = -(aL + fL) + .12 + pitch * .45;
    } else {
      // 幽灵：双臂前伸探抓，挥击时整条手臂劈下，飞扑时张开
      const spread = this.leapT > 0 ? .95 : 0;
      p.armR.rotation.x = 1.05 + pitch * .3 - sg * .95 - spread * .35 - rush * .15;
      p.armR.rotation.z = .26 + spread * .8;
      p.foreR.rotation.x = .35 + sg * 1.15 - spread * .3;
      p.armL.rotation.x = .95 + pitch * .3 - sg * .5 - spread * .3 - rush * .15;
      p.armL.rotation.z = -.26 - spread * .8;
      p.foreL.rotation.x = .3 + sg * .8 - spread * .3;
      p.handR.rotation.x = sg * .4;
      p.handL.rotation.x = sg * .3;
    }

    p.head.rotation.x = -leanF * .55 + pitch * .5 + (sol ? 0 : .08) + rl * .2 - hit * .12;
    p.head.position.y = .6 + this.breath;
    p.head.rotation.y = THREE.MathUtils.clamp(this.lean * .7, -.3, .3);
    if (p.glow) p.glow.intensity = (this.fx === 'hero' ? 4.4 : 2.4) + Math.sin(performance.now() / 260) * .8;
    void dt;
  }

  hide() {
    this.root.visible = false;
  }
}

// ---------------------------------------------------------------- 建模：几何烘焙
type Piece = { g: THREE.BufferGeometry; m: THREE.Matrix4; c: number };

function at(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1)
  );
}

/** 一批带颜色的方块 → 一个带顶点色的网格：细节翻倍，draw call 反而更少 */
function bake(pieces: Piece[], mat: THREE.Material): THREE.Mesh {
  const gs: THREE.BufferGeometry[] = [];
  for (const p of pieces) {
    const g = p.g.applyMatrix4(p.m);
    const n = g.attributes.position.count;
    const col = new THREE.Color(p.c);
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    gs.push(g);
  }
  const merged = gs.length > 1 ? (mergeGeometries(gs, false) || gs[0]) : gs[0];
  for (const g of gs) if (g !== merged) g.dispose();
  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = true;
  return mesh;
}

function parts() {
  const ps: Piece[] = [];
  return {
    b(w: number, h: number, d: number, x: number, y: number, z: number, c: number, rx = 0, ry = 0, rz = 0) {
      ps.push({ g: new THREE.BoxGeometry(w, h, d), m: at(x, y, z, rx, ry, rz), c });
      return this;
    },
    take(parent: THREE.Object3D, mat: THREE.Material) {
      const m = bake(ps, mat);
      parent.add(m);
      ps.length = 0;
      return m;
    },
    get n() { return ps.length; }
  };
}

const DK = 0x1b1f24, MT = 0x2b2f34, WOOD = 0x3a2f26, GOLD = 0xffd25a, BONE = 0xf2eee2;

/**
 * 第三人称手持武器模板。以前角色不管拿什么都握着同一坨「步枪形状」：
 * 从补给箱捡了巴雷特还是它，切到军刀还是它，第三人称和观战视角一眼假。
 * 每类合并成一个 mesh 常驻缓存，Actor 之间 clone —— 几何和材质是同一份，
 * 只有变换矩阵各自一份，所以 12 个 bot 换枪不会多出 12 份顶点数据。
 */
const HELD: Record<string, THREE.Mesh> = {};
function heldMesh(key: string, mat: THREE.Material): THREE.Mesh | null {
  let t = HELD[key];
  if (!t) {
    if (key === 'none') return null;
    const P = parts();
    switch (key) {
      case 'rifle':
        P.b(.07, .12, .22, 0, .01, .2, WOOD).b(.08, .11, .44, 0, 0, -.08, MT)
         .b(.07, .08, .22, 0, .01, -.3, 0x22262a).b(.045, .05, .34, 0, .015, -.5, DK)
         .b(.05, .05, .07, 0, .015, -.68, 0x111417).b(.075, .2, .11, 0, -.15, -.06, DK, .12)
         .b(.05, .13, .06, 0, -.11, .06, 0x22262a, .35).b(.05, .12, .05, 0, -.1, -.34, 0x22262a)
         .b(.05, .06, .16, 0, .1, -.14, DK).b(.03, .045, .4, 0, .07, -.28, MT);
        break;
      case 'smg':
        P.b(.075, .11, .4, 0, 0, -.06, MT).b(.05, .05, .26, 0, .01, -.36, DK)
         .b(.055, .26, .09, 0, -.16, -.02, DK, -.12).b(.05, .13, .06, 0, -.11, .08, 0x22262a, .3)
         .b(.05, .05, .12, 0, .075, -.16, DK).b(.03, .03, .1, 0, .06, -.44, 0x111417);
        break;
      case 'pistol':
        P.b(.06, .1, .26, 0, .01, -.08, MT).b(.035, .035, .1, 0, .02, -.24, DK)
         .b(.055, .16, .07, 0, -.1, .02, 0x22262a, .22).b(.02, .03, .04, 0, .07, -.02, DK)
         .b(.016, .02, .03, 0, .068, -.2, DK);
        break;
      case 'sniper':
        P.b(.07, .11, .5, 0, 0, .04, MT).b(.035, .035, .7, 0, .01, -.5, DK)
         .b(.06, .07, .3, 0, .11, -.12, 0x111417).b(.05, .05, .04, 0, .11, -.28, 0x9fe8ff)
         .b(.06, .05, .05, 0, .11, .04, 0x111417).b(.07, .12, .2, 0, -.01, .28, WOOD)
         .b(.05, .14, .06, 0, -.11, .1, 0x22262a, .3).b(.03, .09, .03, 0, -.06, -.62, DK, .5)
         .b(.03, .09, .03, 0, -.06, -.62, DK, -.5);
        break;
      case 'shotgun':
        P.b(.07, .11, .34, 0, 0, .12, WOOD).b(.06, .06, .62, 0, .03, -.24, DK)
         .b(.055, .05, .58, 0, -.035, -.22, 0x2b2f33).b(.07, .08, .16, 0, -.04, -.26, WOOD)
         .b(.05, .12, .06, 0, -.1, .12, 0x22262a, .3).b(.045, .045, .06, 0, .03, -.56, 0x111417);
        break;
      case 'mg':
        P.b(.09, .13, .46, 0, 0, -.02, MT).b(.05, .05, .5, 0, .02, -.44, DK)
         .b(.045, .045, .54, 0, -.05, -.4, 0x2b2f33).b(.14, .16, .2, -.02, -.14, .12, 0x33383d)
         .b(.05, .14, .07, 0, -.12, .2, 0x22262a, .3).b(.06, .06, .14, 0, .09, -.1, DK)
         .b(.03, .12, .03, 0, -.07, -.6, DK, .45).b(.03, .12, .03, 0, -.07, -.6, DK, -.45);
        break;
      case 'knife':
        P.b(.05, .09, .16, 0, -.02, .06, WOOD).b(.12, .028, .05, 0, -.03, -.03, MT)
         .b(.035, .05, .3, 0, -.02, -.2, 0xc9ced4, 0, 0, .04);
        break;
      case 'machete':
        P.b(.05, .09, .18, 0, -.02, .07, 0x2b2f33).b(.13, .03, .05, 0, -.04, -.02, MT)
         .b(.04, .062, .46, 0, -.02, -.26, 0xd6dbe0, 0, 0, .06)
         .b(.02, .02, .44, .022, .012, -.27, 0xeef2f6);
        break;
      case 'blade2':
        P.b(.05, .09, .16, 0, -.02, .04, WOOD).b(.13, .03, .05, 0, -.04, -.04, GOLD)
         .b(.045, .06, .6, 0, -.03, -.34, GOLD);
        break;
      default:
        return null;
    }
    t = P.take(new THREE.Group(), mat);
    HELD[key] = t;
  }
  const m = t.clone() as THREE.Mesh;
  m.material = mat;
  return m;
}
/** 武器类别 → 手持模板 key。手雷没有手持模型（扔出去就空手，切回来再挂）。 */
export function heldKeyFor(d: WDef, fx: Fx): string {
  if (!SOLDIER[fx]) return 'none';
  if (fx === 'hero') return 'blade2';
  if (d.type === 'grenade') return 'none';
  if (d.type === 'melee') {
    // 按 id 而不是 slay 分：尼泊尔军刀的 slay 是 false，用 slay 判会退回 knife 模板，
    // 结果近战两把刀在第三人称里长得一模一样（实测包围盒完全相同才发现）。
    if (d.id === 'machete') return 'machete';
    return 'knife';
  }
  return d.type;
}

function buildRig(root: THREE.Group, fx: Fx, mats: THREE.MeshLambertMaterial[]) {
  const c = PAL[fx];
  const sol = SOLDIER[fx];
  const hero = fx === 'hero';
  const mother = fx === 'mother';
  const red = fx === 'red';
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true });
  const emis = new THREE.MeshBasicMaterial({ vertexColors: true });
  mats.push(lit);
  const SK = c.skin, CL = c.cloth, AC = c.acc, GL = c.glow;

  const body = new THREE.Group();
  root.add(body);

  // ---- 躯干（枢轴在髋部：驼背 / 前倾 / 侧倾 / 呼吸都绕这里）----
  const torso = new THREE.Group();
  torso.position.set(0, .82, 0);
  body.add(torso);
  const T = parts(), E = parts();
  if (sol) {
    const pad = hero ? GOLD : AC;
    T.b(.46, .42, .28, 0, .38, 0, CL)          // 胸腔
     .b(.5, .32, .34, 0, .4, -.005, AC)        // 背心
     .b(.3, .2, .05, 0, .46, -.19, hero ? GOLD : DK)   // 防弹插板
     .b(.1, .14, .07, -.15, .21, -.19, CL)     // 弹匣袋
     .b(.1, .14, .07, 0, .21, -.19, CL)
     .b(.1, .14, .07, .15, .21, -.19, CL)
     .b(.4, .2, .28, 0, -.08, 0, CL)           // 腰
     .b(.52, .09, .34, 0, .02, 0, DK)          // 腰带
     .b(.11, .13, .1, -.19, .02, .16, AC)      // 侧包
     .b(.11, .13, .1, .19, .02, .16, AC)
     .b(.36, .3, .16, 0, .36, .22, CL)          // 背包
     .b(.36, .08, .1, 0, .54, .23, AC)          // 睡垫
     .b(.3, .09, .26, 0, .6, 0, CL)             // 领口
     .b(.13, .16, .26, -.3, .52, 0, pad)        // 肩甲
     .b(.13, .16, .26, .3, .52, 0, pad)
     .b(.08, .12, .06, .2, .5, .14, DK);        // 电台
    if (hero) {
      T.b(.09, .3, .06, -.24, .48, .2, GOLD, -.25, 0, .3)
       .b(.09, .3, .06, .24, .48, .2, GOLD, -.25, 0, -.3)
       .b(.14, .1, .3, 0, .56, .26, GOLD);
      E.b(.34, .04, .02, 0, .3, -.185, GOLD).b(.06, .3, .02, 0, .3, -.185, GOLD);
    }
  } else {
    const thin = red ? .88 : 1;
    T.b(.44 * thin, .44, .3, 0, .32, -.02, SK)
     .b(.34 * thin, .2, .24, 0, 0, .01, SK)
     .b(.3, .12, .22, 0, .54, .06, SK)
     .b(.2, .1, .18, -.18, .48, .04, SK)
     .b(.2, .1, .18, .18, .48, .04, SK);
    for (let i = 0; i < 4; i++) {              // 背脊骨刺
      const h = mother ? .2 : .12;
      T.b(.08, h, .13, 0, .18 + i * .13 + h / 2, .15, SK, -.4);
    }
    if (mother) {
      T.b(.1, .34, .1, -.16, .68, .1, SK, -.3, 0, .25)
       .b(.1, .34, .1, .16, .68, .1, SK, -.3, 0, -.25);
    }
    for (let i = 0; i < 3; i++) E.b(.32 * thin, .035, .03, 0, .22 + i * .12, -.16, GL);
    E.b(.1, .1, .03, 0, .42, -.16, GL);
  }
  T.take(torso, lit);
  if (E.n) E.take(torso, emis);

  // ---- 头（挂在躯干上，枢轴在脖子；驼背时头会跟着前探）----
  const head = new THREE.Group();
  head.position.set(0, .6, 0);
  torso.add(head);
  const H = parts(), HE = parts();
  if (sol) {
    const lens = hero ? GOLD : 0x8fd0ff;
    H.b(.26, .26, .26, 0, .08, 0, SK)
     .b(.22, .08, .22, 0, -.05, -.01, SK)       // 下颌
     .b(.32, .15, .34, 0, .18, -.01, AC)        // 头盔
     .b(.26, .13, .1, 0, .15, .16, AC)          // 后脑
     .b(.3, .045, .08, 0, .11, -.18, AC)        // 帽檐
     .b(.045, .09, .24, -.165, .15, -.02, AC)   // 侧轨
     .b(.045, .09, .24, .165, .15, -.02, AC)
     .b(.08, .06, .05, 0, .19, -.2, DK)         // 夜视仪座
     .b(.28, .07, .02, 0, .05, -.15, DK);       // 护目镜带
    HE.b(.07, .05, .02, -.06, .05, -.17, lens).b(.07, .05, .02, .06, .05, -.17, lens);
    if (hero) HE.b(.05, .04, .02, 0, .19, -.22, GOLD);
  } else {
    H.b(.24, .24, .26, 0, .04, -.04, SK)
     .b(.2, .11, .18, 0, -.09, -.1, SK)          // 前突下颚
     .b(.26, .1, .24, 0, .16, -.02, SK);         // 眉骨
    for (let i = -1; i <= 1; i++) H.b(.03, .06, .03, i * .06, -.12, -.16, BONE);
    if (mother) {
      H.b(.07, .22, .07, -.12, .2, -.02, SK, 0, 0, .35)
       .b(.07, .22, .07, .12, .2, -.02, SK, 0, 0, -.35);
    }
    HE.b(.07, .05, .04, -.07, .08, -.18, GL).b(.07, .05, .04, .07, .08, -.18, GL);
  }
  H.take(head, lit);
  if (HE.n) HE.take(head, emis);

  // ---- 手臂（挂在躯干肩上，两段可弯肘）----
  const mkArm = (side: number) => {
    const arm = new THREE.Group();
    arm.position.set(side * (sol ? .3 : .32), .52, 0);
    torso.add(arm);
    const U = parts(), F = parts(), FE = parts();
    if (sol) {
      U.b(.16, .12, .2, 0, -.02, 0, AC).b(.15, .4, .15, 0, -.22, 0, CL).b(.14, .1, .14, 0, -.42, 0, AC);
      F.b(.13, .32, .13, 0, -.16, 0, CL).b(.13, .09, .13, 0, -.34, 0, AC).b(.12, .11, .14, 0, -.44, -.01, DK);
      // 手指：四根绕握把卷过去 + 一根拇指。原来只有那块「手套馒头」，
      // 据枪姿势明明已经把左手送到护木了，看着却像隔着手套挥空拳。
      for (let i = -1; i <= 2; i++) F.b(.028, .032, .1, i * .034, -.5, -.07, DK, -.62);
      F.b(.028, .03, .075, .058, -.465, -.02, DK, -.5, 0, -.38);
    } else {
      U.b(.15, .14, .15, 0, -.03, 0, SK).b(.14, .56, .14, 0, -.3, 0, SK).b(.13, .1, .13, 0, -.6, 0, SK);
      F.b(.12, .5, .12, 0, -.27, 0, SK).b(.15, .1, .2, 0, -.56, -.05, SK);
      for (let i = -1; i <= 1; i++) {
        // 预先把爪子向后压（-1.25），抵消手臂前伸的旋转，静止时爪尖基本朝前
        FE.b(.035, .04, .3, i * .055, -.6, -.2, GL, -1.25 + i * .06, 0, i * .12);
      }
    }
    U.take(arm, lit);
    const fore = new THREE.Group();
    fore.position.set(0, -.44, 0);
    arm.add(fore);
    F.take(fore, lit);
    if (FE.n) FE.take(fore, emis);
    // 手部挂点：武器只挂这里，不与前臂几何同枢轴，避免枪身被上臂挡住
    const hand = new THREE.Group();
    hand.position.set(0, sol ? -.44 : -.6, side > 0 || !sol ? -.02 : -.14);
    fore.add(hand);
    return { arm, fore, hand };
  };
  const LA = mkArm(-1), RA = mkArm(1);

  // ---- 手持武器：走类别模板，换枪时 syncHeld 负责换掉（见 Actor.syncHeld）----
  if (sol) {
    const hm = heldMesh(hero ? 'blade2' : 'rifle', lit);
    if (hm) {
      hm.name = 'held';
      hm.position.set(0, .02, -.09);   // 让握把正好落入手腕挂点
      RA.hand.add(hm);
      if (hero) {
        const l = heldMesh('blade2', lit)!;
        l.name = 'held';
        l.position.copy(hm.position);
        LA.hand.add(l);
      }
    }
  }

  // ---- 腿（髋 .84 → 膝 .42 → 脚底 ≈ 0）----
  const mkLeg = (side: number) => {
    const leg = new THREE.Group();
    leg.position.set(side * (sol ? .13 : .15), .84, 0);
    body.add(leg);
    const U = parts(), S = parts();
    if (sol) {
      U.b(.19, .4, .19, 0, -.2, 0, CL).b(.18, .1, .18, 0, -.42, 0, AC);
      S.b(.17, .12, .1, 0, .02, -.09, AC).b(.16, .36, .16, 0, -.18, 0, CL).b(.19, .14, .3, 0, -.34, -.05, DK).b(.2, .05, .32, 0, -.4, -.05, AC);
    } else {
      U.b(.17, .42, .17, 0, -.21, 0, SK);
      S.b(.14, .42, .14, 0, -.22, .02, SK).b(.15, .1, .34, 0, -.4, -.1, SK);
      for (let i = -1; i <= 1; i++) S.b(.03, .04, .1, i * .045, -.44, -.26, BONE);
    }
    U.take(leg, lit);
    const shin = new THREE.Group();
    shin.position.set(0, -.42, 0);
    leg.add(shin);
    S.take(shin, lit);
    return { leg, shin };
  };
  const LL = mkLeg(-1), LR = mkLeg(1);

  return {
    head, torso,
    armL: LA.arm, armR: RA.arm, legL: LL.leg, legR: LR.leg,
    foreL: LA.fore, foreR: RA.fore, handL: LA.hand, handR: RA.hand,
    shinL: LL.shin, shinR: LR.shin,
    acc: RA.hand, glow: null as THREE.PointLight | null,
    /** syncHeld 换手持模型要用同一份 lit 材质（顶点色已烘进几何） */
    litMat: lit as THREE.Material, held: hero ? 'blade2' : sol ? 'rifle' : 'none'
  };
}

