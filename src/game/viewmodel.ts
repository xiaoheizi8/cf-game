import * as THREE from 'three';

/**
 * 第一人称枪模 + 动作。
 * 这里的动画曲线（上膛弹簧、切枪 draw、换弹分段、挥砍/突刺、拔销投掷、检视）
 * 是从最初的 cf.html ViewModel 逐段移植过来的，参数保持一致。
 */

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** 原版的 Oe(i,a,b)：区间归一化 */
const seg = (i: number, a: number, b: number) => clamp01((i - a) / (b - a));
/** 原版的 ti()：smoothstep */
const ease = (v: number) => v * v * (3 - 2 * v);

type Vec3 = [number, number, number];

/** 每把枪的静置位姿（相机空间） */
const REST: Record<string, { p: Vec3; r: Vec3 }> = {
  ak47: { p: [.165, -.175, -.55], r: [.045, .165, .02] },
  m4a1: { p: [.16, -.18, -.54], r: [.045, .165, .02] },
  mp5: { p: [.155, -.165, -.5], r: [.05, .17, .02] },
  awm: { p: [.17, -.185, -.6], r: [.04, .15, .02] },
  deagle: { p: [.085, -.115, -.4], r: [.05, .1, 0] },
  knife: { p: [.17, -.15, -.34], r: [.35, -.25, .55] },
  machete: { p: [.17, -.15, -.36], r: [.32, -.22, .5] },
  hero: { p: [.18, -.16, -.36], r: [.3, -.2, .42] },
  claw: { p: [.16, -.14, -.32], r: [.42, -.3, .5] },
  redclaw: { p: [.16, -.14, -.32], r: [.42, -.3, .5] },
  mother: { p: [.15, -.13, -.34], r: [.46, -.32, .54] },
  he: { p: [.13, -.12, -.3], r: [.1, -.2, .2] },
};
/** [位移 kick, 旋转 kick] */
const KICK: Record<string, [number, number]> = {
  ak47: [.04, .07], m4a1: [.032, .05], mp5: [.024, .035], awm: [.09, .2],
  deagle: [.05, .13], knife: [0, 0], machete: [0, 0], hero: [0, 0],
  claw: [0, 0], redclaw: [0, 0], mother: [0, 0], he: [0, 0],
  scar: [.036, .058], p90: [.02, .03], aa12: [.07, .16], barrett: [.12, .26], m134: [.028, .05],
};

/** 枪口焰基准大小 */
const FLASH: Record<string, number> = {
  awm: 1.8, barrett: 2.2, m134: 1.5, aa12: 1.7, scar: 1.05, ak47: 1.05,
  m4a1: 1, mp5: .8, p90: .78, deagle: 1.2, he: .9
};

type Anim =
  | { type: 'reload'; t: number; dur: number; empty: boolean }
  | { type: 'slash' | 'throw' | 'inspect' | 'bolt'; t: number; dur: number; dir?: number }
  | { type: 'stab'; t: number; dur: number };

export interface VmState {
  speed: number;
  onGround: boolean;
  crouch: boolean;
  ads: number;          // 0~1 平滑后的瞄准系数
  lookDX: number;       // 本帧视角变化（弧度）
  lookDY: number;
  /** Actor.spMul()：0.7（巴雷特）~1.1（军刀），驱动甩枪滞后与摆动的沉度 */
  weight: number;
}

export class ViewModel {
  readonly rig = new THREE.Group();
  readonly holder = new THREE.Group();
  /** id -> 模型（缓存，切枪不重建） */
  private guns: Record<string, THREE.Group> = {};
  cur: THREE.Group | null = null;
  id = '';
  parts: Record<string, THREE.Object3D> = {};
  private partRest: Record<string, { p: THREE.Vector3; r: THREE.Euler }> = {};
  private muzzle: THREE.Object3D | null = null;

  visible = true;
  private t = 0;
  private kick = 0; private kickV = 0;
  private kickRot = 0; private kickRotV = 0;
  private sway = new THREE.Vector2();
  private bobT = 0; private bobK = 0;
  private land = 0;
  private drawT = 1; private drawDur = .5;
  private slideT = 0;
  anim: Anim | null = null;

  private flashT = 0;
  private flashMesh: THREE.Mesh;
  private team = 'global';
  private mats: Record<string, THREE.Material>;
  /** 抛壳（世界空间，挂在场景里） */
  private shells: { mesh: THREE.Mesh; life: number; v: THREE.Vector3; w: THREE.Vector3 }[] = [];
  private shellIdx = 0;
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene, camera: THREE.Camera) {
    this.scene = scene;
    camera.add(this.rig);
    this.rig.add(this.holder);
    // 枪模单独打光：相机跟着走，场景的太阳光角度对枪模不友好
    const sun = new THREE.DirectionalLight(0xfff2dc, 2.1);
    sun.position.set(.6, 1, .4);
    const fill = new THREE.DirectionalLight(0x9fb8d6, 1.1);
    fill.position.set(-.8, -.2, .6);
    this.rig.add(sun, fill, new THREE.AmbientLight(0x8899aa, 1.1));
    this.mats = {
      steel: new THREE.MeshLambertMaterial({ color: 0x2b2f34 }),
      blue: new THREE.MeshLambertMaterial({ color: 0x171a1e }),
      light: new THREE.MeshLambertMaterial({ color: 0x55606a }),
      wood: new THREE.MeshLambertMaterial({ color: 0x8a5a2b }),
      woodDark: new THREE.MeshLambertMaterial({ color: 0x5f3d1d }),
      poly: new THREE.MeshLambertMaterial({ color: 0x3a3f45 }),
      tan: new THREE.MeshLambertMaterial({ color: 0x8b8062 }),
      green: new THREE.MeshLambertMaterial({ color: 0x2f4a3a }),
      gold: new THREE.MeshLambertMaterial({ color: 0xb0a487 }),
      blade: new THREE.MeshLambertMaterial({ color: 0xcfd6dc }),
      edge: new THREE.MeshLambertMaterial({ color: 0xeef3f7 }),
      // 手套/袖子以前是深灰蓝，和黑色枪身同色系 —— 只提亮度没用，色相不分
      // 就糊成一块铁。改成沙色手套 + 橄榄袖：暖色对手上的冷灰金属，
      // 一眼就能看出「这是两只手抓着枪」而不是「一坨深色几何」。
      glove: new THREE.MeshLambertMaterial({ color: 0xb08d5f }),
      gloveDark: new THREE.MeshLambertMaterial({ color: 0x876842 }),
      sleeve: new THREE.MeshLambertMaterial({ color: 0x4d5a41 }),
      cuff: new THREE.MeshLambertMaterial({ color: 0x39432f }),
    } as Record<string, THREE.Material>;
    this.flashMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(.34, .34),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.flashMesh.visible = false;
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .05, 5), new THREE.MeshLambertMaterial({ color: 0xd8b45a }));
      m.visible = false;
      scene.add(m);
      this.shells.push({ mesh: m, life: 0, v: new THREE.Vector3(), w: new THREE.Vector3() });
    }
  }

  setTeam(team: string) {
    if (team === this.team) return;
    this.team = team;
    const gr = team === 'global' || team === 'human';
    (this.mats.sleeve as THREE.MeshLambertMaterial).color.set(gr ? 0x3b4a5a : 0x4a3b34);
    (this.mats.cuff as THREE.MeshLambertMaterial).color.set(gr ? 0x223040 : 0x2f2018);
  }

  setVisible(v: boolean) {
    this.visible = v;
    this.rig.visible = v;
  }

  /** 换枪：dur = 上膛/取出时间（切枪动画） */
  equip(id: string, dur = .5) {
    if (!this.guns[id]) this.guns[id] = this.build(id);
    if (this.cur) this.holder.remove(this.cur);
    this.cur = this.guns[id];
    this.cur.visible = true;
    this.id = id;
    this.holder.add(this.cur);
    this.parts = {};
    this.cur.traverse(o => { if (o.name) this.parts[o.name] = o; });
    this.partRest = {};
    for (const n of ['mag', 'bolt', 'slide', 'pin', 'lever']) {
      const p = this.parts[n];
      if (p) this.partRest[n] = { p: p.position.clone(), r: p.rotation.clone() };
    }
    this.muzzle = this.parts.muzzle || null;
    if (this.muzzle && !this.flashMesh.parent) this.muzzle.add(this.flashMesh);
    this.drawT = 0;
    this.drawDur = dur;
    this.kick = this.kickV = this.kickRot = this.kickRotV = 0;
    this.anim = null;
  }

  fire() {
    const k = KICK[this.id] || [.03, .05];
    this.kickV += k[0] * 38;
    this.kickRotV += k[1] * 38;
    this.flashT = .05;
    this.flashMesh.visible = true;
    // 枪口焰按枪分档：大炮和加特林是火球，冲锋枪短促，霰弹宽
    const s = (FLASH[this.id] ?? 1) * (.8 + Math.random() * .45);
    this.flashMesh.scale.set(s * (this.id === 'aa12' ? 1.5 : 1), s, s);
    this.flashMesh.rotation.z = Math.random() * Math.PI;
    if (this.id === 'awm') this.anim = { type: 'bolt', t: 0, dur: 1.3 };
    else this.ejectShell();
    if (this.id === 'deagle' && this.parts.slide) this.slideT = .09;
  }

  reload(dur: number, empty: boolean) {
    this.anim = { type: 'reload', t: 0, dur, empty };
  }

  melee(stab: boolean) {
    this.anim = stab
      ? { type: 'stab', t: 0, dur: .85 }
      : { type: 'slash', t: 0, dur: .38, dir: Math.random() > .5 ? 1 : -1 };
  }

  throwNade() { this.anim = { type: 'throw', t: 0, dur: .75 }; }
  inspect() { if (!this.anim) this.anim = { type: 'inspect', t: 0, dur: 2.6 }; }

  cancelAnim() {
    if (this.anim && this.anim.type !== 'bolt') this.anim = null;
    this.resetParts();
  }

  private resetParts() {
    for (const n in this.partRest) {
      const p = this.parts[n];
      if (!p) continue;
      p.position.copy(this.partRest[n].p);
      p.rotation.copy(this.partRest[n].r);
      p.visible = true;
    }
  }

  private ejectShell() {
    const port = this.parts.eject;
    if (!port) return;
    const s = this.shells[this.shellIdx++ % this.shells.length];
    port.getWorldPosition(s.mesh.position);
    s.mesh.visible = true;
    s.life = .9;
    s.v.set(.9 + Math.random() * .6, .9 + Math.random() * .5, .25 + Math.random() * .3);
    s.w.set(Math.random() * 20, Math.random() * 20, Math.random() * 20);
    s.mesh.rotation.set(0, Math.random(), 0);
  }

  update(dt: number, st: VmState) {
    this.t += dt;
    // 抛壳：世界空间自由落体
    for (const s of this.shells) {
      if (s.life <= 0) continue;
      s.life -= dt;
      s.v.y -= 9.8 * dt;
      s.mesh.position.addScaledVector(s.v, dt);
      s.mesh.rotation.x += s.w.x * dt;
      s.mesh.rotation.z += s.w.z * dt;
      if (s.life <= 0 || s.mesh.position.y < -1) s.mesh.visible = false;
    }
    if (!this.cur) return;
    const rest = REST[this.id] || REST.ak47;
    // 后坐弹簧（k=260 c=26，和原版一致）
    const K = 260, C = 26;
    this.kickV += (-K * this.kick - C * this.kickV) * dt;
    this.kick += this.kickV * dt;
    this.kickRotV += (-K * this.kickRot - C * this.kickRotV) * dt;
    this.kickRot += this.kickRotV * dt;
    // 甩枪惯性（lookDX/lookDY 为本帧视角弧度）。
    // 携行重量越大滞后越明显：.7 → 1.54 倍沉，1.1（军刀）→ 0.82 倍跟手。
    // 老调用方（含调试脚本）不传 weight，按步枪基准处理，别让 NaN 污染整条链。
    const lag = 1 + (1 - (Number.isFinite(st.weight) ? st.weight : 1)) * 1.8;
    const ox = THREE.MathUtils.clamp(-st.lookDX * 1.6 * lag, -.05 * lag, .05 * lag);
    const oy = THREE.MathUtils.clamp(st.lookDY * 1.6 * lag, -.04 * lag, .04 * lag);
    this.sway.x += (ox - this.sway.x) * Math.min(1, dt * 9 / lag);
    this.sway.y += (oy - this.sway.y) * Math.min(1, dt * 9 / lag);
    // 走路摆动：重枪摆得慢而沉，轻的近战碎步明显
    const moving = st.onGround && st.speed > .5;
    this.bobK += (((moving ? Math.min(1, st.speed / 6) : 0)) - this.bobK) * Math.min(1, dt * 6);
    this.bobT += dt * (5 + st.speed * 1.2 * (2 - lag)) * (moving ? 1 : .3);
    const h = Math.sin(this.bobT) * .011 * this.bobK / lag;
    const v = -Math.abs(Math.cos(this.bobT)) * .009 * this.bobK / lag;
    const idle = Math.sin(this.t * 1.6) * .0018 * lag;
    this.land *= Math.exp(-dt * 8);
    this.drawT = Math.min(1, this.drawT + dt / this.drawDur);
    const f = 1 - ease(this.drawT);

    let p = rest.p[0] + h + this.sway.x;
    let x = rest.p[1] + v + idle + this.sway.y - f * .22 - this.land * .03 - (st.crouch ? .006 : 0);
    let m = rest.p[2] + this.kick;
    let g = rest.r[0] + this.kickRot - f * .9 + this.sway.y * 1.5;
    let y = rest.r[1] + this.sway.x * 2;
    let S = rest.r[2] + (st.crouch ? -.03 : 0) + h * 2;

    const _ = this.parts, w = this.partRest;
    if (this.slideT > 0 && _.slide) {
      this.slideT -= dt;
      _.slide.position.z = w.slide.p.z + Math.max(0, this.slideT) * .5;
    }
    const M = this.anim;
    if (M) {
      M.t += dt;
      const I = Math.min(1, M.t / M.dur);
      if (M.type === 'reload') {
        const N = ease(seg(I, 0, .15)) * (1 - ease(seg(I, .85, 1)));
        S += N * .45; g += N * .18; x -= N * .03; p -= N * .02;
        if (_.mag && w.mag) {
          const B = ease(seg(I, .15, .3));
          const D = seg(I, .3, .42);
          const z2 = ease(seg(I, .42, .62));
          const $ = seg(I, .62, .7);
          const W = w.mag.p;
          if (I < .3) { _.mag.position.set(W.x, W.y - B * .12, W.z + B * .02); _.mag.visible = true; }
          else if (I < .42) { _.mag.position.set(W.x, W.y - .12 - D * .4, W.z); _.mag.visible = D < .95; }
          else { _.mag.visible = true; _.mag.position.set(W.x, W.y - (1 - z2) * .3 - (1 - $) * .015, W.z + (1 - z2) * .05); }
        }
        if (M.empty && _.bolt && w.bolt && I > .74 && I < .92) {
          const B = seg(I, .74, .92);
          const D = Math.sin(B * Math.PI);
          _.bolt.position.z = w.bolt.p.z + D * .07;
          S -= D * .1;
          if (I > .62 && I < .7) this.kickRot -= dt * .8;
        } else if (_.bolt && w.bolt) _.bolt.position.z = w.bolt.p.z;
        if (this.id === 'deagle' && _.slide && w.slide && M.empty && I > .8 && I < .9) _.slide.position.z = w.slide.p.z + .03;
      } else if (M.type === 'bolt' && _.bolt && w.bolt) {
        const N = seg(I, .15, .85);
        const B = ease(seg(N, 0, .2)) * (1 - ease(seg(N, .8, 1)));
        const D = ease(seg(N, .2, .45)) * (1 - ease(seg(N, .55, .8)));
        _.bolt.rotation.z = B * 1.2;
        _.bolt.position.z = w.bolt.p.z + D * .09;
        S -= D * .12;
      } else if (M.type === 'slash') {
        const N = Math.sin(I * Math.PI);
        const B = M.dir || 1;
        y += B * (I - .5) * -2.2;
        S += B * N * -.6;
        p += B * (.5 - I) * .12;
        m -= N * .08;
        g += N * .3;
      } else if (M.type === 'stab') {
        const N = ease(seg(I, 0, .35));
        const B = ease(seg(I, .35, .55));
        const D = ease(seg(I, .65, 1));
        m += N * .08 - B * .22 + D * .14;
        g += N * -.4 + B * .9 - D * .5;
        x += N * .05 - B * .04;
      } else if (M.type === 'throw') {
        const N = seg(I, 0, .3);
        const B = ease(seg(I, .3, .55));
        const D = ease(seg(I, .55, .8));
        if (_.pin) _.pin.visible = N < .6;
        x += B * .08 - D * .12;
        m += B * .1 - D * .3;
        g += B * .8 - D * 1.6;
        if (I > .72) this.cur.visible = false;
      } else if (M.type === 'inspect') {
        const N = ease(seg(I, 0, .25)) * (1 - ease(seg(I, .8, 1)));
        const B = ease(seg(I, .4, .6)) * (1 - ease(seg(I, .8, 1)));
        y += N * .9 - B * 1.1;
        S += N * .5;
        p -= N * .08;
        x += N * .04;
        g += B * .3;
      }
      if (I >= 1) {
        this.anim = null;
        this.resetParts();
        // 投掷动画结束把手雷重新掏出来（打光了由游戏切回主武器）
        this.cur.visible = true;
      }
    }
    // 机瞄：把枪收到屏幕中央并压平
    const A = st.ads;
    if (A > 0) {
      const sightX = this.id === 'deagle' ? .045 : .02;
      p += (sightX - p) * A * .92;
      x += (-.075 - x) * A * .92;
      m += (-.42 - m) * A * .6;
      g += (0 - g) * A * .85;
      y += (0 - y) * A * .9;
      S += (0 - S) * A * .9;
    }
    this.holder.position.set(p, x, m);
    this.holder.rotation.set(g, y, S);
    this.holder.updateMatrixWorld(true);
    // 枪口火光
    if (this.flashT > 0) {
      this.flashT -= dt;
      const fm = this.flashMesh.material as THREE.MeshBasicMaterial;
      fm.opacity = Math.max(0, this.flashT / .05) * .95;
      if (this.flashT <= 0) this.flashMesh.visible = false;
    }
  }

  /** 检视时把枪移到屏幕中间，供截图/展示 */
  dispose() {
    for (const id in this.guns) {
      this.guns[id].traverse(o => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    }
    this.guns = {};
    for (const s of this.shells) this.scene.remove(s.mesh);
  }

  // ---------------------------------------------------------------- 建模

  private build(id: string): THREE.Group {
    const g = new THREE.Group();
    const M = this.mats;
    const bx = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, name?: string) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      if (name) m.name = name;
      g.add(m);
      return m;
    };
    const cyl = (r: number, len: number, x: number, y: number, z: number, mat: THREE.Material, name?: string, axis: 'x' | 'y' | 'z' = 'z') => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
      m.position.set(x, y, z);
      if (axis === 'z') m.rotation.x = Math.PI / 2;
      if (axis === 'x') m.rotation.z = Math.PI / 2;
      if (name) m.name = name;
      g.add(m);
      return m;
    };
    /** 六角截面：比方块更像机加工金属，也避免“一坨黑砖” */
    const hex = (r: number, len: number, x: number, y: number, z: number, mat: THREE.Material, axis: 'x' | 'y' | 'z' = 'z') => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), mat);
      m.position.set(x, y, z);
      if (axis === 'z') m.rotation.x = Math.PI / 2;
      if (axis === 'x') m.rotation.z = Math.PI / 2;
      g.add(m);
      return m;
    };
    /** 倾斜摆放的盒子（握把、弹匣、枪托这类都要有倾角才不像砖） */
    const tilt = (w: number, h: number, d: number, x: number, y: number, z: number, rx: number, mat: THREE.Material, name?: string) => {
      const m = bx(w, h, d, x, y, z, mat, name);
      m.rotation.x = rx;
      return m;
    };
    // 双手 + 袖子：所有枪共用，位置随枪身微调。
    // 手不再是「一个拳头条 + 一根指节」：四根手指各自绕握把卷起来，
    // 食指单独搭在扳机方向，右手握 pistol grip、左手托护木。
    const fingers = (x: number, y: number, z: number, side: number, curl: number, idx = true) => {
      for (let i = 0; i < 4; i++) {
        const s = idx && i === 3 ? .55 : 1;                 // 食指伸向扳机，卷得少
        const m = bx(.016, .026 * s, .05, x + (i - 1.5) * .021 * side, y - .008, z - .052, M.glove);
        m.rotation.x = -curl * (idx && i === 3 ? .5 : 1);
        const t = bx(.014, .022, .042, 0, -.028, .012, M.gloveDark);
        t.rotation.x = -curl * .9;
        m.add(t);
      }
      const th = bx(.019, .02, .055, x + .036 * side, y + .012, z - .03, M.glove);
      th.rotation.x = -curl * .55;
      th.rotation.z = .3 * side;
    };
    const hands = (gx: number, gy: number, gz: number, fx: number, fy: number, fz: number, wide = 1) => {
      bx(.07, .085, .1, gx, gy, gz, M.glove);                          // 握枪手（右）
      fingers(gx, gy, gz, 1, .95);
      bx(.022, .022, .06, gx - .03, gy - .02, gz - .05, M.gloveDark);  // 拇指压扳机
      bx(.078, .08, .12, fx, fy, fz, M.glove);                          // 托护木手（左）
      fingers(fx, fy, fz, -1, 1.15, false);
      // 小臂：整条画出来一定翻车 —— 低模方杆无论怎么转都像吊着的电线杆。
      // 而且绝对不能往 +z（相机方向）伸：透视会把它吹成画面里最大的一块，
      // 比枪本身还显眼。正确做法是近乎垂直地下坠、深度基本不变，
      // 让它被画面下缘干脆裁掉，玩家自己脑补出整条手臂。
      const arm = (hx: number, hy: number, hz: number, side: number) => {
        bx(.068, .034, .066, hx, hy - .046, hz - .004, M.cuff);                       // 腕口
        const a = bx(.054, .11, .05, hx + .01 * side, hy - .104, hz - .008, M.sleeve);
        a.rotation.x = .22;                                                             // 只微微前倾，主体垂直下坠
        a.rotation.z = .16 * side;                                                      // 内八，肩比枪窄
        bx(.06, .026, .056, hx + .016 * side, hy - .162, hz - .012, M.cuff);            // 袖口边
      };
      arm(gx, gy, gz, 1);
      arm(fx, fy, fz, -1);
    };
    const muzzle = (x: number, y: number, z: number) => {
      const m = new THREE.Object3D();
      m.position.set(x, y, z);
      m.name = 'muzzle';
      g.add(m);
    };
    const eject = (x: number, y: number, z: number) => {
      const m = new THREE.Object3D();
      m.position.set(x, y, z);
      m.name = 'eject';
      g.add(m);
    };

    switch (id) {
      case 'ak47': {
        hex(.046, .36, 0, 0, -.1, M.blue);                            // 机匣（六角截面）
        bx(.05, .022, .3, 0, .05, -.1, M.steel);                      // 机匣盖
        hex(.045, .18, 0, -.005, -.33, M.wood);                        // 木质护木
        cyl(.012, .24, 0, .045, -.46, M.blue);                         // 导气管
        cyl(.016, .3, 0, .005, -.56, M.blue);                          // 枪管
        bx(.012, .05, .014, 0, .055, -.7, M.blue);                     // 准星
        cyl(.019, .05, 0, .005, -.73, M.steel);                        // 枪口
        bx(.014, .014, .05, 0, .055, .04, M.steel);                    // 照门
        tilt(.042, .11, .07, 0, -.1, -.02, .32, M.wood);               // 握把
        bx(.03, .012, .06, 0, -.055, -.06, M.steel);                   // 扳机护圈
        tilt(.044, .16, .075, 0, -.13, -.13, -.3, M.tan, 'mag');       // 弹匣（前弯）
        bx(.016, .026, .075, .052, .028, -.1, M.light, 'bolt');        // 拉机柄
        tilt(.034, .05, .22, 0, -.03, .2, .07, M.wood);                // 枪托颈
        tilt(.04, .11, .045, 0, -.055, .32, .07, M.woodDark);          // 托底
        hands(.014, -.09, .01, -.005, -.045, -.32);
        muzzle(0, .01, -.76);
        eject(.052, .04, -.08);
        break;
      }
      case 'm4a1': {
        hex(.04, .34, 0, 0, -.1, M.poly);                              // 下机匣
        bx(.044, .024, .32, 0, .045, -.12, M.poly);                    // 上机匣/导轨
        bx(.018, .05, .1, 0, .08, -.16, M.poly);                       // 提把
        bx(.024, .03, .024, 0, .105, -.1, M.light);                    // 后照门
        bx(.014, .036, .014, 0, .075, -.62, M.light);                  // 前准星
        // 护木改深色：手套已经是沙色，护木再是沙色就和手糊成一坨，
        // 「看得见手」的前提是手和它抓的东西色相不同。CF 的 M4 本来就是全黑。
        hex(.04, .2, 0, .005, -.34, M.poly);                           // 护木
        cyl(.012, .3, 0, .01, -.56, M.blue);                           // 枪管
        cyl(.017, .07, 0, .01, -.72, M.steel);                         // 消焰器
        tilt(.04, .11, .07, 0, -.1, -.02, .3, M.poly);                 // 握把
        bx(.028, .012, .06, 0, -.055, -.06, M.steel);
        tilt(.04, .15, .065, 0, -.12, -.13, .06, M.poly, 'mag');       // 直弹匣
        bx(.014, .026, .07, .048, .03, -.08, M.light, 'bolt');
        cyl(.019, .16, 0, -.02, .16, M.poly);                          // 伸缩托管
        bx(.038, .09, .035, 0, -.045, .25, M.poly);                    // 托底
        hands(.014, -.09, .02, -.005, -.04, -.34);
        muzzle(0, .01, -.76);
        eject(.05, .035, -.06);
        break;
      }
      case 'mp5': {
        hex(.038, .3, 0, 0, -.06, M.poly);
        hex(.034, .16, 0, 0, -.24, M.blue);                            // 前护木
        cyl(.011, .16, 0, .005, -.38, M.blue);
        bx(.02, .04, .02, 0, .05, -.3, M.light);                       // 环形准星座
        bx(.016, .03, .016, 0, .05, -.02, M.light);                    // 照门
        tilt(.04, .11, .07, 0, -.1, -.02, .3, M.poly);
        tilt(.042, .16, .06, 0, -.13, -.1, -.12, M.blue, 'mag');        // 略前倾弹匣
        bx(.014, .026, .06, .046, .03, -.05, M.light, 'bolt');
        bx(.03, .04, .18, 0, -.015, .14, M.poly);                       // 折叠托
        hands(.014, -.09, .02, -.005, -.045, -.24);
        muzzle(0, .005, -.47);
        eject(.048, .03, -.04);
        break;
      }
      case 'awm': {
        hex(.036, .46, 0, 0, -.12, M.green);                            // 枪身
        cyl(.014, .42, 0, .012, -.56, M.blue);                          // 长枪管
        cyl(.021, .09, 0, .012, -.79, M.steel);                         // 制退器
        cyl(.026, .3, 0, .085, -.12, M.blue);                           // 镜筒
        cyl(.031, .03, 0, .085, -.27, M.light);                         // 物镜
        cyl(.031, .03, 0, .085, .03, M.light);                          // 目镜
        bx(.016, .016, .08, 0, .055, -.2, M.steel);                     // 镜座
        bx(.016, .016, .08, 0, .055, 0, M.steel);
        bx(.011, .05, .03, .045, .02, -.06, M.light, 'bolt');           // 枪栓柄
        cyl(.014, .026, .062, .02, -.06, M.light, undefined, 'x');      // 栓头
        tilt(.04, .11, .07, 0, -.1, -.02, .28, M.green);
        tilt(.038, .09, .07, 0, -.09, -.1, .04, M.steel, 'mag');
        tilt(.032, .05, .24, 0, -.025, .2, .05, M.green);               // 托
        bx(.036, .04, .12, 0, .015, .16, M.green);                      // 腮托
        bx(.04, .11, .04, 0, -.045, .32, M.blue);                       // 托底
        tilt(.01, .13, .012, -.02, -.09, -.5, .5, M.steel);             // 脚架
        tilt(.01, .13, .012, .02, -.09, -.5, -.5, M.steel);
        hands(.016, -.09, .02, -.005, -.04, -.42, 1.05);
        muzzle(0, .012, -.85);
        eject(.05, .03, -.04);
        break;
      }
      case 'deagle': {
        bx(.038, .05, .26, 0, .02, -.1, M.gold, 'slide');               // 套筒
        bx(.04, .03, .24, 0, -.02, -.1, M.light);                       // 底把
        bx(.012, .03, .012, 0, .05, -.21, M.blue);                      // 前准星
        bx(.02, .028, .012, 0, .05, -.01, M.blue);                      // 后照门
        cyl(.013, .05, 0, .01, -.25, M.gold);                           // 枪管口
        tilt(.038, .13, .07, 0, -.09, .01, .22, M.blue);                // 握把
        tilt(.032, .09, .05, 0, -.1, -.04, .22, M.gold, 'mag');
        bx(.026, .012, .05, 0, -.045, -.04, M.steel);                   // 扳机护圈
        hands(.01, -.11, .02, -.005, -.1, -.05, .8);
        muzzle(0, .01, -.29);
        eject(.042, .04, -.06);
        break;
      }
      case 'knife': {
        tilt(.012, .042, .32, 0, .008, -.2, .05, M.blade);              // 刀身
        bx(.014, .01, .3, 0, -.014, -.2, M.edge);                       // 刃口
        tilt(.012, .05, .07, 0, .006, -.38, .8, M.blade);               // 刀尖
        bx(.022, .045, .022, 0, 0, -.02, M.blue);                       // 护手
        hex(.016, .11, 0, 0, .05, M.poly);                              // 刀柄
        cyl(.018, .025, 0, 0, .11, M.light);                            // 柄头
        hands(.01, -.045, .05, -.005, -.025, -.02, .7);
        break;
      }
      case 'machete': {
        tilt(.014, .06, .2, 0, .005, -.15, .08, M.blade);               // 近柄段
        tilt(.014, .085, .17, 0, .03, -.33, .42, M.blade);              // 反曲宽刃
        bx(.016, .012, .3, 0, -.026, -.24, M.edge);
        tilt(.014, .05, .06, 0, .055, -.44, .9, M.blade);               // 刀尖
        bx(.024, .05, .024, 0, 0, -.02, M.blue);
        hex(.017, .13, 0, -.005, .07, M.woodDark);
        hands(.01, -.045, .06, -.005, -.025, -.02, .7);
        break;
      }
      case 'he': {
        cyl(.045, .1, 0, 0, -.03, M.green, undefined, 'y');             // 弹体
        cyl(.047, .02, 0, .05, -.03, M.steel, undefined, 'y');          // 上盖
        cyl(.047, .02, 0, -.05, -.03, M.steel, undefined, 'y');
        bx(.026, .026, .05, .03, .06, -.03, M.blue, 'pin');             // 引信
        tilt(.016, .05, .016, .045, .03, -.03, .2, M.light, 'lever');   // 压片
        hands(.012, -.06, .01, -.01, -.045, -.01, .7);
        break;
      }
      case 'claw':
      case 'redclaw':
      case 'mother': {
        // 幽灵爪：拳套 + 三根上翘弯爪，颜色按形态（绿/猩红/母体紫）
        const col = id === 'redclaw' ? 0xe0524a : id === 'mother' ? 0xb45ae0 : 0x7ee36a;
        const bone = new THREE.MeshLambertMaterial({ color: col });
        bx(.095, .1, .13, 0, -.02, .03, M.gloveDark);                  // 拳背
        bx(.07, .045, .08, 0, .045, -.04, M.glove);                    // 指节
        for (let i = -1; i <= 1; i++) {
          const bl = tilt(.018, .05, .28, i * .034, .006 - Math.abs(i) * .012, -.15, .16, bone);
          bl.rotation.y = i * .2;
          const tip = tilt(.013, .028, .1, i * .048, .018 - Math.abs(i) * .01, -.3, .52, bone);
          tip.rotation.y = i * .26;
        }
        bx(.088, .05, .085, .005, -.085, .07, M.cuff);
        bx(.072, .22, .078, .01, -.19, .09, M.sleeve);
        break;
      }
      case 'hero': {
        // 幽灵猎手双持砍刀
        const gold = new THREE.MeshLambertMaterial({ color: 0xffd25a });
        for (const side of [-1, 1]) {
          const h = new THREE.Group();
          h.position.set(side * .075, -.035, .02);
          h.rotation.y = side * .3;
          const b = new THREE.Mesh(new THREE.BoxGeometry(.014, .06, .32), gold);
          b.position.set(0, .012, -.19);
          b.rotation.x = .14;
          const e = new THREE.Mesh(new THREE.BoxGeometry(.016, .012, .3), M.edge);
          e.position.set(0, -.014, -.19);
          const gd = new THREE.Mesh(new THREE.BoxGeometry(.026, .05, .022), M.blue);
          gd.position.set(0, 0, -.01);
          const hg = new THREE.Mesh(new THREE.BoxGeometry(.024, .028, .11), M.poly);
          hg.position.set(0, 0, .06);
          h.add(b, e, gd, hg);
          g.add(h);
        }
        // 两只手分别握住各自的刀柄：掌心贴柄、四指卷过去，不是两个漂浮的方块
        for (const side of [-1, 1]) {
          const hx = side * .075, hy = -.05, hz = .075;
          bx(.072, .08, .09, hx, hy, hz, M.glove);
          fingers(hx, hy, hz, side, 1.15, false);
          bx(.078, .05, .085, hx, hy - .075, hz + .02, M.cuff);
          bx(.072, .22, .078, hx, hy - .19, hz + .04, M.sleeve);
        }
        break;
      }
      default: {
        hex(.042, .34, 0, 0, -.1, M.poly);
        tilt(.04, .11, .07, 0, -.1, -.02, .3, M.poly);
        hands(.014, -.09, .02, -.005, -.045, -.3);
        muzzle(0, .015, -.5);
      }
    }
    g.traverse(o => { o.frustumCulled = false; });
    // 实测未缩放时全长 1.14~1.31m、宽 0.37m，枪尾离眼睛只有 0.17m 会被透视放大成黑墙。
    // 收 0.82 并整体前移，让枪尾留在 0.3m 外、全长接近真实尺寸。
    g.scale.setScalar(.82);
    g.position.z = -.14;
    return g;
  }
}
