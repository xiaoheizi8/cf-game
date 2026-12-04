import * as THREE from 'three';
import type { World } from '../world/collide';
import { Gun, WEAPONS, type WDef } from './weapons';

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
  head: THREE.Mesh;
  torso: THREE.Mesh;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  acc: THREE.Mesh;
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
  walkPhase = 0;
  guns: Gun[] = [];
  slot = 0;
  ads = false;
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

  constructor(name: string, fx: Fx) {
    this.name = name;
    this.fx = fx;
    this.faction = FX[fx].faction;
    this.maxHp = FX[fx].hp;
    this.hp = this.maxHp;
    this.parts = buildRig(this.root, fx, this.mats);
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
    const sp = f.speed * (1 - this.slow) * (this.crouch ? .48 : 1);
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
      this.vel.y = f.jump;
      this.onGround = false;
    }
    this.vel.y -= 19 * dt;
    if (this.vel.y < -34) this.vel.y = -34;
    const d = new THREE.Vector3(this.vel.x * dt, this.vel.y * dt, this.vel.z * dt);
    const r = f.r, h = (this.crouch ? 1.3 : 1.75) * f.scale;
    const res = world.move(this.pos, d, r, h, .55);
    this.onGround = res.onGround;
    if (res.onGround && this.vel.y < 0) this.vel.y = 0;
    this.speedNow = Math.hypot(this.vel.x, this.vel.z);
    this.walkPhase += this.speedNow * dt * 1.9;
    this.punchP *= Math.max(0, 1 - dt * 6.5);
    this.punchY *= Math.max(0, 1 - dt * 6.5);
    this.slow = Math.max(0, this.slow - dt * .8);
    return res;
  }

  /** 视觉姿态 */
  pose(dt: number) {
    const f = FX[this.fx];
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw + Math.PI;
    const s = f.scale;
    this.root.scale.set(s, s, s);
    const sw = Math.sin(this.walkPhase) * Math.min(1, this.speedNow / 4.5);
    const air = !this.onGround ? .5 : 0;
    const p = this.parts;
    p.legL.rotation.x = sw * .8 + air * .5;
    p.legR.rotation.x = -sw * .8 - air * .3;
    p.armL.rotation.x = -sw * .6 + air * .8 + (SOLDIER[this.fx] ? -.3 : -.9);
    p.armR.rotation.x = sw * .6 + air * .8 + (SOLDIER[this.fx] ? -.35 : -1.1);
    p.torso.rotation.x = f.hunch + (this.crouch ? .28 : 0);
    p.head.rotation.x = -f.hunch * .8 + THREE.MathUtils.clamp(this.pitch, -1, 1) * .35;
    this.root.position.y -= 0.0;
    if (p.glow) p.glow.intensity = 2.4 + Math.sin(performance.now() / 260) * .8;
  }

  hide() {
    this.root.visible = false;
  }
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, parent: THREE.Object3D) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

function buildRig(root: THREE.Group, fx: Fx, mats: THREE.MeshLambertMaterial[]) {
  const c = PAL[fx];
  const mk = (col: number, emissive = 0) => {
    const m = new THREE.MeshLambertMaterial({ color: col, emissive, emissiveIntensity: emissive ? .55 : 0 });
    mats.push(m);
    return m;
  };
  const skin = mk(c.skin), cloth = mk(c.cloth), acc = mk(c.acc);
  const glowMat = c.glow ? mk(c.glow, c.glow) : acc;
  const body = new THREE.Group();
  root.add(body);
  const head = box(.26, .28, .26, 0, 1.5, 0, SOLDIER[fx] ? skin : glowMat, body);
  const helm = box(.3, .16, .3, 0, 1.62, 0, acc, body);
  if (!SOLDIER[fx]) helm.visible = false;
  const torso = box(.5, .6, .3, 0, 1.12, 0, cloth, body);
  box(.52, .12, .32, 0, .8, 0, acc, body);
  const vest = box(.52, .34, .34, 0, 1.2, 0, SOLDIER[fx] ? acc : glowMat, body);
  vest.visible = SOLDIER[fx];
  const armL = new THREE.Group();
  armL.position.set(-.32, 1.36, 0);
  body.add(armL);
  box(.15, .58, .15, 0, -.28, 0, cloth, armL);
  box(.16, .12, .16, 0, -.6, 0, skin, armL);
  const armR = new THREE.Group();
  armR.position.set(.32, 1.36, 0);
  body.add(armR);
  box(.15, .58, .15, 0, -.28, 0, cloth, armR);
  box(.16, .12, .16, 0, -.6, 0, skin, armR);
  const legL = new THREE.Group();
  legL.position.set(-.13, .78, 0);
  body.add(legL);
  box(.18, .74, .18, 0, -.36, 0, SOLDIER[fx] ? acc : cloth, legL);
  box(.2, .1, .26, 0, -.74, .03, acc, legL);
  const legR = new THREE.Group();
  legR.position.set(.13, .78, 0);
  body.add(legR);
  box(.18, .74, .18, 0, -.36, 0, SOLDIER[fx] ? acc : cloth, legR);
  box(.2, .1, .26, 0, -.74, .03, acc, legR);
  // 武器块（跟随右手）
  const acc2 = box(.09, .09, .7, .06, -.62, -.3, mk(0x2b2f34), armR);
  if (!SOLDIER[fx]) {
    acc2.visible = false;
    box(.08, .5, .08, -.02, -.75, -.2, glowMat, armL);
    box(.08, .55, .08, .02, -.8, -.22, glowMat, armR);
  }
  return { head, torso, armL, armR, legL, legR, acc: acc2, glow: null as THREE.PointLight | null };
}

