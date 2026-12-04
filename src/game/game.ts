import * as THREE from 'three';
import type { Engine } from '../core/engine';
import type { World } from '../world/collide';
import type { GameMap, Spot } from '../world/pyramid';
import { Nav } from './nav';
import { Actor, FX, GLOW, SOLDIER, type Fx } from './actor';
import { Gun, WEAPONS, HUMAN_LOADOUT, SUPPLY_WEAPONS, type WDef } from './weapons';
import type { Hud, HudView, Row, SlotInfo } from './hud';
import type { Audio } from '../core/audio';
import type { Input } from '../core/input';

export type Mode = 'bio' | 'tdm';
/** 想变成的幽灵形态：auto = 按名额与概率随机 */
export type GhostPick = 'auto' | 'ghost' | 'red' | 'mother';

export interface GameCfg {
  /** bio=生化模式（感染+猎手），tdm=团队竞技（爆破据点式对枪） */
  mode: Mode;
  team: 'human' | 'ghost';
  size: number;
  diff: 'easy' | 'normal' | 'hard';
  round: number;
  /** 团队竞技击杀目标 */
  limit: number;
  /** 生化：偏好的幽灵形态 */
  ghostPick?: GhostPick;
}

const NAMES = ['雷霆', '飞虎', '猎鹰', '夜莺', '山猫', '铁砧', '白狼', '毒蝎', '黑豹', '红隼', '影狼', '银狐'];
const DIFF: Record<string, { spread: number; react: number; dmg: number; acc: number; hp: number }> = {
  easy: { spread: .055, react: .55, dmg: .7, acc: .55, hp: .85 },
  normal: { spread: .034, react: .34, dmg: 1, acc: .74, hp: 1 },
  hard: { spread: .022, react: .2, dmg: 1.2, acc: .88, hp: 1.15 }
};

interface Crate { mesh: THREE.Mesh; ring: THREE.Mesh; light: THREE.PointLight; spot: Spot; taken: boolean; hold: number; }
interface Nade { mesh: THREE.Mesh; vel: THREE.Vector3; fuse: number; owner: number; }
interface Part { mesh: THREE.Object3D; ttl: number; max: number; kind: string; vel?: THREE.Vector3; }
interface Tracer { line: THREE.Line; ttl: number; }

export class Game {
  cfg: GameCfg = { mode: 'bio', team: 'human', size: 8, diff: 'normal', round: 180, limit: 30 };
  phase: 'prep' | 'infect' | 'play' | 'over' = 'prep';
  actors: Actor[] = [];
  local!: Actor;
  hero: Actor | null = null;
  /** 幽灵形态名额：每局按人数重算，超出的选择自动回退绿幽灵 */
  ghostQuota = { ghost: 99, red: 2, mother: 1 };
  /** 本地玩家被抓，正在倒计时里挑形态 */
  pendingConvert: { id: number; left: number; total: number; fx: GhostPick } | null = null;
  /** 慢镜：剩余真实秒数 / 倍率（用未缩放时间过期，避免吃掉自动化的快进） */
  slowLeft = 0;
  slowK = 1;
  /** 演出相机（觉醒 / 终局）剩余秒数与目标 */
  cineT = 0;
  cineActor: Actor | null = null;
  /** 准备阶段 3-2-1 警告已播到第几秒 */
  prepWarned = 0;
  timeLeft = 180;
  prepLeft = 12;
  paused = false;
  playing = false;
  winner: 'human' | 'ghost' | null = null;
  reason = '';
  /** 团队竞技比分：[保卫者, 潜伏者] */
  score: [number, number] = [0, 0];
  locked = false;
  viewMode = 0;
  private crates: Crate[] = [];
  private nades: Nade[] = [];
  private parts: Part[] = [];
  private tracers: Tracer[] = [];
  private supplyT = 18;
  private camRoll = 0;
  private shake = 0;
  private vm: THREE.Group | null = null;
  private vmGun = '';
  private flash = 0;
  private nav: Nav;
  private g: Record<string, number> = {};
  now = 0;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private rayOut: any = { t: 0, nx: 0, ny: 0, nz: 0, box: null };
  private wish = new THREE.Vector3();
  private campSpots: Spot[] = [];
  private tracerMat = new THREE.LineBasicMaterial({ color: 0xffd07a, transparent: true, opacity: .85 });
  onOver: (win: 'human' | 'ghost', reason: string) => void = () => {};
  onPause: () => void = () => {};

  constructor(private engine: Engine, private world: World, private map: GameMap, private hud: Hud, private audio: Audio, private input: Input) {
    this.nav = new Nav(world, map.bounds.minX, map.bounds.maxX, map.bounds.minZ, map.bounds.maxZ);
    // 防守点必须站得住、而且导航真的走得过去：否则 AI 会一直顶在墙下
    const campPool: Spot[] = [
      ...map.heroSpots, ...map.supply,
      { x: 0, y: 0, z: -30 }, { x: -20, y: 0, z: 24 }, { x: 20, y: 0, z: 24 },
      { x: -34, y: 0, z: -6 }, { x: 34, y: 0, z: -6 }, { x: -8, y: 0, z: 34 }, { x: 8, y: 0, z: 34 }
    ];
    const from = map.humanSpawns[0];
    const taken = new Set<string>();
    this.campSpots = campPool
      .map(s => ({ x: s.x, y: this.nav.groundAt(s.x, s.z, s.y), z: s.z }))
      .filter(s => {
        const k = Math.round(s.x) + '/' + Math.round(s.z);
        if (taken.has(k)) return false;
        const i = this.nav.idx(s.x, s.z);
        if (!this.nav.walkable(i) || !this.nav.path(from.x, from.z, s.x, s.z, .55)) return false;
        taken.add(k);
        return true;
      }).slice(0, 6);
    if (!this.campSpots.length) this.campSpots = map.humanSpawns.slice(0, 4).map(s => ({ x: s.x, y: s.y, z: s.z }));
    engine.scene.add(engine.camera);
    engine.camera.rotation.order = 'YXZ';
  }

  /** 阵营中文名（模式不同叫法不同） */
  sideName(faction: 'human' | 'ghost') {
    return this.cfg.mode === 'tdm' ? (faction === 'human' ? '保卫者' : '潜伏者') : (faction === 'human' ? '人类' : '幽灵');
  }

  // ---------------------------------------------------------------- 生命周期
  start(cfg: GameCfg) {
    this.cfg = cfg;
    const tdm = cfg.mode === 'tdm';
    const d = DIFF[cfg.diff];
    for (const a of this.actors) this.engine.scene.remove(a.root);
    this.actors = [];
    this.clearFx();
    this.phase = tdm ? 'play' : 'prep';
    this.prepLeft = 12;
    this.timeLeft = cfg.round;
    this.winner = null;
    this.hero = null;
    this.score = [0, 0];
    this.paused = false;
    this.playing = true;
    this.viewMode = 0;
    this.prepWarned = 0;
    this.slowLeft = 0;
    this.slowK = 1;
    this.cineT = 0;
    this.cineActor = null;
    this.pendingConvert = null;
    // 名额：人多才允许母体；红幽灵按人数给 2~3 个，保证人类有喘息
    this.ghostQuota = cfg.mode === 'tdm'
      ? { ghost: 99, red: 0, mother: 0 }
      : { ghost: 99, red: cfg.size >= 10 ? 3 : 2, mother: cfg.size >= 8 ? 1 : 0 };
    const n = cfg.size;
    const aPool = this.map.aSpawns || this.map.humanSpawns;
    const bPool = this.map.bSpawns || this.map.ghostSpawns;
    for (let i = 0; i < n; i++) {
      const isLocal = i === 0;
      // 团队竞技：两队对枪（保卫者 faction=human，潜伏者 faction=ghost）；生化：开局全是人类
      const fx: Fx = tdm ? (isLocal ? (cfg.team === 'ghost' ? 'merc' : 'human') : (i % 2 === 0 ? 'human' : 'merc')) : 'human';
      const side = FX[fx].faction;
      const a = new Actor(isLocal ? '你' : NAMES[i % NAMES.length] + '-' + (10 + i), fx);
      a.isLocal = isLocal;
      a.maxHp = Math.round(FX[fx].hp * (isLocal ? 1 : d.hp));
      a.hp = a.maxHp;
      a.load(HUMAN_LOADOUT);
      const pool = tdm ? (side === 'human' ? aPool : bPool) : this.map.humanSpawns;
      const sp = pool[i % pool.length];
      a.pos.set(sp.x + (i * .7 - 2), sp.y + .2, sp.z);
      a.yaw = tdm ? (side === 'human' ? 0 : Math.PI) : Math.PI;
      // AI 状态
      const st = a as any;
      const enemy = side === 'human' ? bPool : aPool;
      st.camp = tdm ? enemy[i % enemy.length] : this.campSpots[i % this.campSpots.length];
      st.think = Math.random() * .3;
      st.path = [] as THREE.Vector3[];
      st.repath = 0;
      st.skill = 0;
      st.leap = 0;
      st.strafe = Math.random() > .5 ? 1 : -1;
      st.react = 0;
      st.target = null;
      st.regen = 0;
      st.armor = 0;
      st.nextShot = 0;
      st.nextSwing = 0;
      st.nadeT = 0;
      st.wish = new THREE.Vector3();
      st.wantJump = false;
      this.actors.push(a);
      this.engine.scene.add(a.root);
      if (isLocal) this.local = a;
    }
    if (!tdm && cfg.team === 'ghost') {
      const g = this.actors[0];
      this.convert(g, null, 'red');
      g.name = '你（幽灵）';
      this.phase = 'infect';
      this.prepLeft = 0;
    }
    if (tdm) {
      this.hud.feed(`${this.map.name} · 团队竞技：先拿 ${cfg.limit} 击杀，或时间到时分高的一方胜`, '');
      const g = this.actors[0];
      if (g.faction === 'ghost') g.name = '你（潜伏者）';
    }
    this.pickViewModel(true);
    this.hud.radar(this.local.pos, this.local.yaw, []);
  }

  quit() {
    this.playing = false;
    this.paused = false;
    for (const a of this.actors) this.engine.scene.remove(a.root);
    this.actors = [];
    this.clearFx();
    document.exitPointerLock?.();
  }

  pause() {
    if (!this.playing || this.paused) return;
    this.paused = true;
    this.input.releaseAll();
    document.exitPointerLock?.();
    this.onPause();
  }

  resume() {
    this.paused = false;
    
  }

  private clearFx() {
    for (const c of this.crates) this.engine.scene.remove(c.mesh, c.ring, c.light);
    this.crates = [];
    for (const p of this.parts) this.engine.scene.remove(p.mesh);
    this.parts = [];
    for (const t of this.tracers) this.engine.scene.remove(t.line);
    this.tracers = [];
    for (const n of this.nades) this.engine.scene.remove(n.mesh);
    this.nades = [];
  }

  // ---------------------------------------------------------------- 主循环
  update(dt: number) {
    if (this.paused) return;
    // 终局演出期间 playing 已经是 false，但镜头与特效仍要推进
    if (!this.playing && this.cineT <= 0) return;
    // 慢镜：slowLeft 用「未缩放」的 dt 过期，只有进模拟的 step 被缩放。
    // 这样自动化里「跑固定帧数 = 推进固定秒数」的断言不会被演出吃掉。
    let step = dt;
    if (this.slowLeft > 0) {
      this.slowLeft -= dt;
      step = dt * this.slowK;
      if (this.slowLeft <= 0) this.slowK = 1;
    }
    this.now += step;
    const inp = this.input;
    if (this.phase !== 'over') {
      if (this.cfg.mode === 'tdm') {
        this.timeLeft -= step;
        if (this.score[0] >= this.cfg.limit) this.finish('human', `保卫者达成 ${this.cfg.limit} 击杀`);
        else if (this.score[1] >= this.cfg.limit) this.finish('ghost', `潜伏者达成 ${this.cfg.limit} 击杀`);
        else if (this.timeLeft <= 0) this.timeOver();
      } else if (this.phase === 'prep') {
        this.prepLeft -= step;
        const w = Math.ceil(this.prepLeft);
        if (this.prepLeft <= 3.2 && w > 0 && w !== this.prepWarned) {
          this.prepWarned = w;
          this.audio.growl(.45 + (4 - w) * .2);
          this.shake = Math.max(this.shake, .22);
          this.hud.toast(`感染倒计时 ${w}`, true);
        }
        if (this.prepLeft <= 0) this.beginInfection();
      } else {
        this.timeLeft -= step;
        if (this.timeLeft <= 0) this.finish('human', '撑过倒计时，人类幸存');
      }
    }
    // 演出期间（觉醒 / 终局）冻结本地操作，只留镜头
    const cine = this.cineT > 0;
    if (cine) this.cineT = Math.max(0, this.cineT - dt);
    // 本地
    if (!cine) {
      if (this.local.alive) this.localControl(step);
      else this.deadControl(step);
    }
    // AI
    const tdm = this.cfg.mode === 'tdm';
    for (const a of this.actors) {
      if (a.isLocal || !a.alive) {
        if (!a.alive && a.respawnAt > 0 && this.now > a.respawnAt) this.respawnActor(a);
        continue;
      }
      if (tdm || a.faction === 'human') this.botHuman(a, step);
      else this.botGhost(a, step);
      a.step(step, this.wish.set(0, 0, 0).copy(a.wish || new THREE.Vector3()), this.world, !!a.wantJump);
      a.wantJump = false;
      a.pose(step);
    }
    this.updateSupply(step);
    this.updateNades(step);
    this.updateFx(step);
    this.updateCamera(dt);
    if (!tdm) this.checkHero();
    this.hud.update(this.view());
    this.hud.radar(this.local.pos, this.local.yaw, this.actors);
    if (inp.keys.has('Tab')) this.showBoard();
    else this.hud.hideBoard();
    // 感染倒计时内：1/2/3 直接锁定形态（指针锁定时卡片点不到，键盘是主路径）
    if (this.pendingConvert) {
      if (inp.pressed.has('Digit1')) this.chooseGhostForm('ghost');
      else if (inp.pressed.has('Digit2')) this.chooseGhostForm('red');
      else if (inp.pressed.has('Digit3')) this.chooseGhostForm('mother');
    }
    inp.pressed.clear();
    inp.mouse.dx = inp.mouse.dy = 0;
    inp.mouse.lp = inp.mouse.rp = false;
    inp.mouse.wheel = 0;
    inp.touch.firePressed = false;
  }

  /** 触发慢镜：secs 按真实时间计 */
  slowmo(k: number, secs: number) {
    this.slowK = Math.min(1, Math.max(.15, k));
    this.slowLeft = Math.max(this.slowLeft, secs);
  }

  // ---------------------------------------------------------------- 幽灵形态名额
  /** 某形态已占用名额（含被击退等待重生的，他们仍是幽灵） */
  ghostUsed(fx: 'ghost' | 'red' | 'mother') {
    return this.actors.filter(a => a.faction === 'ghost' && a.fx === fx).length;
  }

  ghostLeft(fx: 'ghost' | 'red' | 'mother') {
    return Math.max(0, this.ghostQuota[fx] - this.ghostUsed(fx));
  }

  /** 按偏好 → 名额 → 概率 决定最终形态 */
  private resolvePick(pref: GhostPick | undefined): 'ghost' | 'red' | 'mother' {
    if (pref && pref !== 'auto' && this.ghostLeft(pref) > 0) return pref;
    return this.pickGhostFx();
  }

  /** 兜底随机：母体最稀有，红幽灵次之 */
  private pickGhostFx(): 'ghost' | 'red' | 'mother' {
    if (this.ghostLeft('mother') > 0 && Math.random() < .2) return 'mother';
    if (this.ghostLeft('red') > 0 && Math.random() < .45) return 'red';
    return 'ghost';
  }

  /** UI / 键盘（1/2/3）在感染倒计时里锁定形态；名额不足或窗口已关则拒绝 */
  chooseGhostForm(fx: 'ghost' | 'red' | 'mother'): boolean {
    const pc = this.pendingConvert;
    if (!pc) return false;
    const a = this.actors.find(x => x.id === pc.id);
    if (!a || !a.alive || a.infection <= 0) { this.pendingConvert = null; return false; }
    if (this.ghostLeft(fx) <= 0) return false;
    pc.fx = fx;
    this.hud.toast('形态锁定 · ' + FX[fx].label, true);
    this.audio.growl(fx === 'mother' ? 1.6 : fx === 'red' ? 1.2 : .9);
    this.burstFx(a.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), fx === 'mother' ? 0xc25aff : fx === 'red' ? 0xff5a4a : 0x7ee36a, 1.4);
    return true;
  }

  // ---------------------------------------------------------------- 阶段
  private beginInfection() {
    this.phase = 'infect';
    const n = this.cfg.size >= 10 ? 3 : this.cfg.size >= 8 ? 2 : 1;
    const pool = this.actors.filter(a => !a.isLocal || this.cfg.team === 'human');
    const picked: Actor[] = [];
    while (picked.length < n && pool.length > picked.length + 1) {
      const c = pool[Math.floor(Math.random() * pool.length)];
      if (!picked.includes(c)) picked.push(c);
    }
    if (this.cfg.team === 'human' && picked.length === 0) picked.push(this.actors[1]);
    picked.forEach((p, i) => {
      // 首波第 0 个给母体名额（人数够才给）；本地玩家尊重大厅偏好
      const want: Fx = i === 0 && this.cfg.size >= 8 ? 'mother' : this.pickGhostFx();
      this.convert(p, null, p.isLocal ? this.resolvePick(this.cfg.ghostPick) : want);
    });
    this.hud.toast('感染开始 · ' + picked.length + ' 名幽灵出现', true);
    this.hud.feed('<span style="color:#7ee36a">G 病毒泄漏</span>：撑过 ' + Math.round(this.timeLeft / 60) + ' 分钟', 'inf');
    this.audio.growl(.7);
    this.shake = Math.max(this.shake, .5);
  }

  private convert(a: Actor, by: Actor | null, fx: Fx = 'ghost') {
    const was = a.faction;
    a.setFx(fx);
    a.alive = true;
    a.hp = a.maxHp;
    a.infection = 0;
    a.load([fx === 'mother' ? 'mother' : fx === 'red' ? 'redclaw' : 'claw']);
    a.slot = 0;
    if (a.isLocal && this.pendingConvert?.id === a.id) this.pendingConvert = null;
    if (a.isLocal) {
      this.pickViewModel(true);
      this.hud.toast(`你已成为${FX[fx].label}`, true);
    }
    if (was !== a.faction) {
      const inf = a.faction === 'ghost';
      this.hud.feed(`${by ? by.name : '系统'} ${inf ? '感染' : '治愈'}了 <b>${a.name}</b> · ${FX[fx].label}`, inf ? 'inf' : '');
      if (inf && by) { by.score += fx === 'mother' ? 900 : fx === 'red' ? 750 : 600; by.kills++; by.infections++; }
    }
    if (FX[fx].faction === 'ghost') this.burstFx(a.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), GLOW[fx], 2);
  }

  private checkHero() {
    if (this.phase !== 'infect' || this.hero) return;
    const humans = this.actors.filter(a => a.faction === 'human' && a.alive);
    const ghosts = this.actors.filter(a => a.faction === 'ghost');
    if (ghosts.length === 0) {
      this.finish('human', '所有幽灵被猎杀');
      return;
    }
    if (humans.length === 0) {
      this.finish('ghost', '最后的人类倒下了');
      return;
    }
    if (humans.length <= 2) {
      const best = humans.slice().sort((x, y) => (y.isLocal ? 1e6 : 0) + y.damage - ((x.isLocal ? 1e6 : 0) + x.damage))[0];
      this.makeHero(best);
    }
  }

  makeHero(a: Actor) {
    if (this.hero || a.faction !== 'human') return;
    a.setFx('hero');
    a.load(['hero', 'deagle', 'machete']);
    a.slot = 0;
    a.heroEnergy = 0;
    a.hp = a.maxHp;
    a.armor = 100;
    a.guns.forEach(g => { g.reserve = Math.max(g.reserve, WEAPONS[g.def.id].reserve); if (g.def.mag) g.mag = g.def.mag; });
    a.iframe = 1.8;                       // 觉醒无敌，防止刚变身被围杀
    a.vel.set(0, 0, 0);
    this.hero = a;
    // 演出：慢镜 + 第三人称特写 + 金色环 + 横幅
    this.slowmo(.3, .7);
    this.cineT = 1.6;
    this.cineActor = a;
    this.shake = Math.max(this.shake, .8);
    this.flash = Math.max(this.flash, .45);
    for (let i = 0; i < 3; i++) this.burstFx(a.pos.clone().add(new THREE.Vector3(0, 1 + i * .4, 0)), 0xffd25a, 2.4 + i * 1.3);
    this.audio.hero();
    if (a.isLocal) {
      this.pickViewModel(true);
      this.hud.banner('幽灵猎手觉醒', '#ffd25a');
      this.hud.toast('双持砍刀可永久击杀幽灵 · 怒气满按 Shift 爆发', true);
    } else {
      this.hud.feed(`<b>${a.name}</b> 觉醒了 <span style="color:#ffb0d0">幽灵猎手</span>`, 'hero');
      this.hud.banner('队友觉醒 · 幽灵猎手', '#ffb0d0');
    }
    a.root.position.copy(a.pos);
  }

  /** 重生：生化模式回幽灵据点，竞技模式回自己半场 */
  private respawnActor(a: Actor) {
    const tdm = this.cfg.mode === 'tdm';
    const pool = tdm
      ? (a.faction === 'human' ? (this.map.aSpawns || this.map.humanSpawns) : (this.map.bSpawns || this.map.ghostSpawns))
      : this.map.ghostSpawns;
    const s = pool[Math.floor(Math.random() * pool.length)];
    a.pos.set(s.x, s.y + .3, s.z);
    a.vel.set(0, 0, 0);
    a.alive = true;
    a.hp = a.maxHp;
    a.respawnAt = 0;
    a.root.visible = true;
    a.root.rotation.set(0, 0, 0);
    a.root.position.copy(a.pos);
    if (tdm) { a.load(HUMAN_LOADOUT); a.slot = 0; if (a.isLocal) this.pickViewModel(true); }
    this.burstFx(a.pos.clone().add(new THREE.Vector3(0, 1, 0)), GLOW[a.fx], 1.6);
  }

  private timeOver() {
    const [a, b] = this.score;
    if (a === b) this.finish('human', '时间到 · 双方战平');
    else this.finish(a > b ? 'human' : 'ghost', '时间到 · 比分 ' + a + ' : ' + b);
  }

  private finish(win: 'human' | 'ghost', reason: string) {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.winner = win;
    this.reason = reason;
    this.playing = false;
    this.pendingConvert = null;
    // 终局演出：慢镜 + 关键角色特写 + 印章，播完再进结算页
    const side = this.actors.filter(a => a.faction === (win === 'human' ? 'human' : 'ghost') && a.alive);
    let focus: Actor | undefined;
    if (win === 'human') focus = (this.hero && this.hero.alive ? this.hero : side.slice().sort((x, y) => y.hp - x.hp)[0]);
    else focus = side.slice().sort((x, y) => y.damage - x.damage)[0];
    this.cineActor = focus || this.actors.find(a => a.alive) || this.local;
    this.slowmo(.35, 1);
    this.cineT = 1.2;
    this.shake = Math.max(this.shake, .5);
    this.flash = Math.max(this.flash, .3);
    this.hud.banner(win === 'human' ? '胜 利' : '失 败', win === 'human' ? '#7ec8ff' : '#ff8f7a', 'stamp');
    this.audio.growl(win === 'human' ? .5 : 1.8);
    setTimeout(() => {
      document.exitPointerLock?.();
      this.onOver(win, reason);
    }, 1250);
  }

  // ---------------------------------------------------------------- 本地控制
  private localControl(dt: number) {
    const a = this.local, inp = this.input;
    // 视角
    const sens = inp.host.opts.sens, tsens = inp.host.opts.tsens;
    const tk = inp.isTouch ? tsens / sens : 1;
    const n = sens * .0022;
    a.yaw -= (inp.mouse.dx + inp.touchLook.x * tk) * n;
    a.pitch -= (inp.mouse.dy + inp.touchLook.y * tk) * n;
    a.pitch = THREE.MathUtils.clamp(a.pitch, -1.45, 1.45);
    inp.touchLook.x = inp.touchLook.y = 0;
    // 移动
    const fwd = a.forward(this.tmp).clone();
    fwd.y = 0;
    fwd.normalize();
    const rightV = this.tmp2.set(-fwd.z, 0, fwd.x);
    let mx = 0, mz = 0;
    if (inp.isTouch) {
      mx = inp.touch.mx;
      mz = inp.touch.mz;
    } else {
      if (inp.keys.has('KeyW')) mz += 1;
      if (inp.keys.has('KeyS')) mz -= 1;
      if (inp.keys.has('KeyD')) mx += 1;
      if (inp.keys.has('KeyA')) mx -= 1;
    }
    const sprint = inp.isTouch ? true : (inp.keys.has('ShiftLeft') && !a.crouch);
    const wish = this.wish.set(0, 0, 0);
    wish.addScaledVector(fwd, mz).addScaledVector(rightV, mx);
    if (wish.lengthSq() > 1) wish.normalize();
    if (!sprint) wish.multiplyScalar(.62);
    if (inp.isTouch) { if (a.crouch !== inp.touch.crouch) a.crouch = inp.touch.crouch; }
    else if (inp.pressed.has('ControlLeft')) a.crouch = !a.crouch;
    const jump = inp.isTouch ? inp.touch.jump : inp.keys.has('Space');
    // 幽灵冲刺
    const sk = this.skillInfo();
    if (sk.on && inp.keys.has('ShiftLeft') && sk.ready) this.startSkill();
    if (a.faction === 'ghost' && inp.isTouch && inp.touch.jump && sk.ready) this.startSkill();
    a.step(dt, wish, this.world, !!jump);
    a.pose(dt);
    // 开火
    const wantFire = inp.isTouch ? inp.touch.fire : inp.mouse.l;
    const tap = inp.isTouch ? inp.touch.firePressed : inp.mouse.lp;
    if (a.def.auto ? wantFire : (wantFire || tap)) this.tryFire(a);
    // ADS / 开镜（鼠标右键或手机「镜」键按住）
    const ads = inp.mouse.r;
    if (ads !== a.ads) {
      a.ads = ads;
      a.scoped = ads && a.def.scope;
      if (a.scoped && this.viewMode === 1) {
        this.viewMode = 0;
        inp.syncView();
      }
      this.pickViewModel(true);
    }
    // 换弹
    if (inp.pressed.has('KeyR')) this.reload(a);
    // 切枪
    for (let i = 0; i < a.guns.length; i++) if (inp.pressed.has('Digit' + (i + 1))) this.switchTo(a, i);
    if (inp.pressed.has('KeyQ')) this.switchTo(a, (a.slot + 1) % a.guns.length);
    if (inp.mouse.wheel) this.switchTo(a, (a.slot + (inp.mouse.wheel > 0 ? 1 : -1) + a.guns.length) % a.guns.length);
    if (inp.pressed.has('KeyE')) this.trySupply(true);
    if (inp.pressed.has('KeyG') && a.guns.some(g => g.def.type === 'grenade')) {
      const i = a.guns.findIndex(g => g.def.type === 'grenade');
      this.throwNade(a, i);
    }
    if (inp.pressed.has('KeyV')) this.toggleView();
    // 补给箱长按
    if (inp.keys.has('KeyE')) this.trySupply(false);

  }

  private deadControl(dt: number) {
    void dt;
    const a = this.local;
    if (a.respawnAt > 0 && this.now > a.respawnAt) {
      if (this.cfg.mode === 'tdm' || a.faction === 'ghost') this.respawnActor(a);
    }
  }

  private cfgSens() {
    return this.input.host.opts.sens;
  }

  inputViewSync() {
    this.input.syncView();
  }

  toggleView() {
    this.viewMode = this.viewMode === 1 ? 0 : 1;
    this.input.host.opts.view = this.viewMode;
    this.input.syncView();
    this.pickViewModel(true);
    this.hud.hint(this.viewMode ? '第三人称（越肩）· 可看到自己的角色' : '第一人称');
  }

  private switchTo(a: Actor, i: number) {
    if (i < 0 || i >= a.guns.length || i === a.slot) return;
    a.slot = i;
    a.ads = false;
    a.scoped = false;
    a.gun.reloadEnd = -1;
    this.pickViewModel(true);
    this.audio.ui();
  }

  private reload(a: Actor) {
    const g = a.gun;
    if (g.reloading || g.def.type === 'melee' || g.mag >= g.def.mag || g.reserve <= 0) return;
    g.reloadEnd = this.now + g.def.reload;
    this.audio.reload();
  }

  private tryFire(a: Actor) {
    const now = this.now;
    const g = a.gun;
    if (g.reloading) {
      if (now >= g.reloadEnd) this.finishReload(a);
      return;
    }
    if (!g.canFire(now)) {
      if (g.def.type !== 'melee' && g.mag <= 0) {
        this.audio.empty();
        this.reload(a);
      }
      return;
    }
    g.next = now + g.interval();
    g.heat = Math.min(1, g.heat + (g.def.type === 'melee' ? 0 : .18));
    if (g.def.type === 'melee') this.melee(a);
    else if (g.def.type === 'grenade') {
      this.throwNade(a, a.slot);
      return;
    } else {
      if (g.def.type !== 'mg') g.mag--;
      else g.mag = Math.max(0, g.mag - 1);
      this.hitscan(a);
      this.audio.shot(g.def.type as any);
      this.flash = .05;
      const kick = g.def.recoil * (a.ads ? .55 : 1);
      a.kick(kick * .8, (Math.random() - .5) * kick);
      if (a.isLocal) this.shake = Math.min(.5, this.shake + kick * 2.2);
      if (g.def.slow) a.slow = Math.max(a.slow, g.def.slow);
    }
    if (a.isLocal && g.mag === 0 && g.reserve > 0) this.reload(a);
  }

  private finishReload(a: Actor) {
    const g = a.gun;
    const need = g.def.mag - g.mag;
    const take = Math.min(need, g.reserve);
    g.mag += take;
    g.reserve -= take;
    g.reloadEnd = -1;
    g.heat = 0;
  }

  // ---------------------------------------------------------------- 命中判定
  private rayBox(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, min: THREE.Vector3, max: THREE.Vector3) {
    let t0 = 0, t1 = 1e9;
    const o = [ox, oy, oz], d = [dx, dy, dz], lo = [min.x, min.y, min.z], hi = [max.x, max.y, max.z];
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-8) {
        if (o[i] < lo[i] || o[i] > hi[i]) return -1;
        continue;
      }
      const inv = 1 / d[i];
      let ta = (lo[i] - o[i]) * inv, tb = (hi[i] - o[i]) * inv;
      if (ta > tb) { const t = ta; ta = tb; tb = t; }
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) return -1;
    }
    return t0 > 0 ? t0 : -1;
  }

  private actorBox(a: Actor) {
    const s = FX[a.fx].scale;
    const min = new THREE.Vector3(a.pos.x - .34 * s, a.pos.y, a.pos.z - .34 * s);
    const max = new THREE.Vector3(a.pos.x + .34 * s, a.pos.y + 1.78 * s, a.pos.z + .34 * s);
    return { min, max };
  }

  private hitscan(shooter: Actor) {
    const g = shooter.gun, d = g.def;
    const now = this.now;
    if (!shooter.isLocal && shooter.nextShot > now) return;
    shooter.eye(this.tmp);
    const origin = this.tmp.clone();
    const base = shooter.forward(this.tmp2).clone();
    const cone = shooter.isLocal ? g.cone(shooter.ads, shooter.speedNow, shooter.crouch) : this.botCone(shooter);
    let anyHit = false, killed = false;
    for (let p = 0; p < d.pellets; p++) {
      const dir = base.clone();
      if (cone > 0) {
        const up = new THREE.Vector3(0, 1, 0);
        const r = new THREE.Vector3().crossVectors(dir, up).normalize();
        const u = new THREE.Vector3().crossVectors(r, dir).normalize();
        const ang = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * cone;
        dir.addScaledVector(r, Math.cos(ang) * rad).addScaledVector(u, Math.sin(ang) * rad).normalize();
      }
      const wall = this.world.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, d.range);
      let bestT = wall ? wall.t : d.range;
      let bestA: Actor | null = null, part = 'body';
      for (const a of this.actors) {
        if (!a.alive || a === shooter || a.faction === shooter.faction) continue;
        const { min, max } = this.actorBox(a);
        const t = this.rayBox(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, min, max);
        if (t > 0 && t < bestT) {
          bestT = t;
          bestA = a;
          const hy = origin.y + dir.y * t;
          part = hy > a.pos.y + 1.5 * FX[a.fx].scale ? 'head' : hy < a.pos.y + .7 ? 'legs' : 'body';
        }
      }
      const end = origin.clone().addScaledVector(dir, bestT);
      if (bestA) {
        const dmg = g.damageAt(bestT) * (part === 'head' ? d.headMul : part === 'legs' ? d.legMul : 1);
        const k = this.damage(bestA, dmg, shooter, d);
        anyHit = true;
        killed = killed || k;
        this.puff(end, GLOW[bestA.fx], .5);
        if (shooter.isLocal) {
          this.hud.hit(killed);
          this.audio.hit();
          if (killed) this.audio.kill();
        }
      } else if (wall) {
        this.puff(end, 0xffd9a0, .35);
      }
      if (d.type !== 'shotgun' || p === d.pellets - 1) this.tracer(origin, end, shooter.isLocal ? .9 : .5);
    }
    if (!shooter.isLocal) shooter.nextShot = now + g.interval() * (1 + Math.random());
    if (anyHit && shooter.isLocal) this.hud.vignette(.12);
    if (killed && shooter.isLocal) shooter.score += 120;
  }

  private melee(a: Actor) {
    const d = a.def;
    a.swingT = .22;                                  // 挥击动画窗口
    const reach = d.meleeRange + (a.leapT > 0 ? 1.4 : 0);   // 飞扑中爪程更远
    a.eye(this.tmp);
    const origin = this.tmp.clone();
    const dir = a.forward(this.tmp2).clone();
    let hit: Actor | null = null, bt = 1e9;
    for (const t of this.actors) {
      if (!t.alive || t === a || t.faction === a.faction) continue;
      const c = t.pos.clone().setY(t.pos.y + .95 * FX[t.fx].scale);
      const v = c.sub(origin);
      const proj = v.dot(dir);
      if (proj < 0 || proj > reach + 1) continue;
      const perp = Math.sqrt(Math.max(0, v.lengthSq() - proj * proj));
      if (perp < 1.05 && proj < bt) {
        bt = proj;
        hit = t;
      }
    }
    this.swing(a);
    this.audio.shot('melee');
    if (!hit) return;
    const end = origin.clone().addScaledVector(dir, Math.min(bt, d.meleeRange));
    if (this.cfg.mode === 'bio' && d.infect && hit.faction === 'human') {
      if (hit.fx === 'hero') {
        this.damage(hit, d.dmg, a, d);
      } else {
        this.infectPlayer(hit, a);
      }
      this.puff(end, 0x7ee36a, .8);
    } else {
      const k = this.damage(hit, d.dmg * (hit.fx === 'ghost' && !d.slay ? .55 : 1), a, d);
      this.puff(end, d.slay ? 0xffd25a : 0xff6a5a, .8);
      if (a.isLocal) {
        this.hud.hit(k);
        this.audio.hit();
      }
    }
  }

  private infectPlayer(t: Actor, by: Actor) {
    if (t.fx === 'hero' || t.infection > 0) return;
    t.infection = 1.6;
    t.infBy = by.id;
    // 被抓的瞬间要给足信息：粒子 + 低吼 + 攻击者提示
    this.burstFx(t.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), 0x7ee36a, 1.6);
    this.audio.growl(1.05);
    if (t.isLocal) {
      this.hud.infectFx(true);
      this.flash = Math.max(this.flash, .3);
      this.shake = Math.max(this.shake, .55);
      // 本地玩家拿到形态选择窗口：倒计时内按 1/2/3 或点卡片，超时用大厅偏好
      this.pendingConvert = { id: t.id, left: 1.6, total: 1.6, fx: 'auto' };
      this.hud.hint('按 1 / 2 / 3 选择幽灵形态', 1600);
      this.audio.infect();
    } else {
      this.hud.feed(`<b>${by.name}</b> 正在感染 ${t.name}`, 'inf');
    }
  }

  private damage(t: Actor, dmg: number, by: Actor | null, d: WDef | null): boolean {
    if (!t.alive) return false;
    if (t.iframe > 0) {
      // 觉醒无敌 / 重生保护：不掉血，但要有金色格挡反馈
      this.puff(t.pos.clone().setY(t.pos.y + 1.2), 0xffd25a, .45);
      if (t.isLocal) this.hud.vignette(.12);
      return false;
    }
    if (t.infection > 0 && t.faction === 'human') return false;
    dmg = Math.max(1, dmg);
    t.hp -= dmg;
    t.regen = 5;
    t.hitT = .12;
    // 重击让幽灵明显迟滞一步，人类才打得出「推进感」
    if (this.cfg.mode === 'bio' && t.faction === 'ghost' && dmg >= 55) {
      t.slow = Math.max(t.slow, .55);
      const kb = this.tmp.copy(t.pos).sub(by ? by.pos : t.pos).setY(0).normalize().multiplyScalar(1.4);
      t.vel.x += kb.x; t.vel.z += kb.z;
    }
    if (by) {
      by.damage += dmg;
      by.score += dmg * (this.cfg.mode === 'bio' && by.faction === 'ghost' ? .6 : 1);
      t.lastHitBy = by.id;
    }
    if (t.isLocal) {
      this.hud.vignette(.35 + Math.min(.4, dmg / 200));
      this.audio.hurt();
      if (by) {
        const ang = Math.atan2(by.pos.x - t.pos.x, -(by.pos.z - t.pos.z)) - t.yaw;
        this.hud.hurtDir(ang);
      }
    }
    if (t.hp <= 0) {
      const slay = !!d?.slay;
      this.killActor(t, by, slay);
      return true;
    }
    return false;
  }

  private killActor(t: Actor, by: Actor | null, slay: boolean) {
    t.alive = false;
    t.hp = 0;
    t.deaths++;
    t.root.rotation.x = -Math.PI / 2;
    t.root.position.y = t.pos.y + .2;
    if (by) {
      by.kills++;
      by.streak++;
      by.bestStreak = Math.max(by.bestStreak, by.streak);
      by.score += slay ? 1500 : 300;
      if (by.isLocal) this.audio.kill();
    }
    t.streak = 0;
    if (this.cfg.mode === 'tdm') {
      // 竞技：人人 3 秒重生，击杀计入对方比分
      const idx = t.faction === 'human' ? 1 : 0;
      this.score[idx]++;
      const kc = by && by.faction === 'human' ? '#5ab0ff' : '#ff6a5a';
      this.hud.feed(`<span style="color:${kc}">${by ? by.name : '—'}</span> 击杀 ${t.name} <b>${this.score[0]} : ${this.score[1]}</b>`, 'kill');
      t.respawnAt = this.now + 3;
      setTimeout(() => {
        if (!t.alive && t.respawnAt > 0) t.root.visible = false;
      }, 1400);
      if (t.isLocal) this.hud.toast('你已阵亡 · 3 秒后重生', true);
      else if (by && by.isLocal) this.hud.toast('击杀 +1', false);
      return;
    }
    const ghost = t.faction === 'ghost';
    if (ghost) {
      if (slay) {
        this.hud.feed(`<span style="color:#ffd25a">猎手斩杀</span> ${t.name}（永久淘汰）`, 'hero');
        t.respawnAt = 0;
        t.root.visible = false;
      } else {
        this.hud.feed(`${by ? by.name : '—'} 击退 ${t.name}`, 'kill');
        t.respawnAt = this.now + 6;
        setTimeout(() => {
          if (!t.alive && t.respawnAt > 0) t.root.visible = false;
        }, 2600);
      }
    } else {
      this.hud.feed(`<span style="color:#ff6a5a">☠</span> ${t.name} 阵亡`, 'kill');
      t.respawnAt = 0;
    }
    if (t.isLocal) {
      if (ghost) this.hud.toast('你被击退 · 6 秒后重生', true);
      else this.hud.toast(this.hero === t ? '猎手陨落' : '你已阵亡', true);
    }
    if (by && by.faction === 'human' && ghost && !slay) by.score += 40;
  }

  // ---------------------------------------------------------------- 手雷 / 特效
  private throwNade(a: Actor, slot: number) {
    const g = a.guns[slot];
    const now = this.now;
    if (!g || g.def.type !== 'grenade' || g.mag <= 0 || a.nadeT > now) return;
    a.nadeT = now + 1.1;
    g.mag--;
    a.eye(this.tmp);
    const dir = a.forward(this.tmp2).clone();
    const m = new THREE.Mesh(new THREE.SphereGeometry(.12, 8, 8), new THREE.MeshLambertMaterial({ color: 0x3f4a30 }));
    m.position.copy(this.tmp).addScaledVector(dir, .5);
    this.engine.scene.add(m);
    this.nades.push({ mesh: m, vel: dir.multiplyScalar(16).add(new THREE.Vector3(0, 5, 0)), fuse: 2.4, owner: a.id });
    this.audio.shot('pistol');
    if (g.mag === 0) this.switchTo(a, 0);
  }

  private updateNades(dt: number) {
    const g = new THREE.Vector3(0, -19, 0);
    for (let i = this.nades.length - 1; i >= 0; i--) {
      const n = this.nades[i];
      n.fuse -= dt;
      n.vel.addScaledVector(g, dt);
      const old = n.mesh.position.clone();
      n.mesh.position.addScaledVector(n.vel, dt);
      const d = n.mesh.position.clone().sub(old);
      const hit = this.world.raycast(old.x, old.y, old.z, d.x, d.y, d.z, d.length() + .1);
      if (hit) {
        n.mesh.position.copy(old).addScaledVector(d.normalize(), Math.max(0, hit.t - .12));
        n.vel.multiplyScalar(-.28);
      }
      if (n.fuse <= 0) {
        this.explode(n.mesh.position.clone(), n.owner);
        this.engine.scene.remove(n.mesh);
        this.nades.splice(i, 1);
      }
    }
  }

  private explode(pos: THREE.Vector3, owner = 0) {
    this.audio.boom();
    this.burstFx(pos, 0xffb040, 6);
    const om = owner ? this.actors.find(x => x.id === owner) : null;
    for (const a of this.actors) {
      if (!a.alive) continue;
      if (this.cfg.mode === 'tdm' && om && om.faction === a.faction) continue;
      const c = a.pos.clone().setY(a.pos.y + .9);
      const dist = c.distanceTo(pos);
      if (dist > 6.5) continue;
      const dir = c.sub(pos).normalize();
      if (this.world.raycast(pos.x, pos.y, pos.z, dir.x, dir.y, dir.z, dist - .3)) continue;
      const dmg = 150 * (1 - dist / 6.5);
      this.damage(a, dmg, null, null);
      a.vel.addScaledVector(dir, 6 * (1 - dist / 6.5));
      a.vel.y += 4;
    }
    if (this.local.pos.distanceTo(pos) < 12) this.shake = Math.min(1.2, this.shake + .9);
  }

  private tracer(a: THREE.Vector3, b: THREE.Vector3, op: number) {
    const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
    const mat = this.tracerMat.clone();
    mat.opacity = op;
    const l = new THREE.Line(geo, mat);
    this.engine.scene.add(l);
    this.tracers.push({ line: l, ttl: .085 });
  }

  private puff(p: THREE.Vector3, col: number, s: number) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(s * .16, 6, 6), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .85 }));
    m.position.copy(p);
    this.engine.scene.add(m);
    this.parts.push({ mesh: m, ttl: .24, max: .24, kind: 'puff' });
  }

  private burstFx(p: THREE.Vector3, col: number, s: number) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(.3, 10, 10), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .8, blending: THREE.AdditiveBlending }));
    m.position.copy(p);
    this.engine.scene.add(m);
    this.parts.push({ mesh: m, ttl: .62, max: .62, kind: 'burst', vel: new THREE.Vector3(s, s, s) });
  }

  private swing(a: Actor) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(.5, .04, 4, 12, 1.6), new THREE.MeshBasicMaterial({ color: a.def.slay ? 0xffd25a : 0x9fffb0, transparent: true, opacity: .8, blending: THREE.AdditiveBlending }));
    a.eye(this.tmp);
    m.position.copy(this.tmp).addScaledVector(a.forward(this.tmp2), .8);
    m.lookAt(this.tmp.clone().add(a.forward(this.tmp2)));
    this.engine.scene.add(m);
    this.parts.push({ mesh: m, ttl: .24, max: .24, kind: 'swing' });
  }

  private updateFx(dt: number) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.ttl -= dt;
      (t.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, t.ttl / .085);
      if (t.ttl <= 0) {
        this.engine.scene.remove(t.line);
        t.line.geometry.dispose();
        this.tracers.splice(i, 1);
      }
    }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.ttl -= dt;
      const k = Math.max(0, p.ttl / p.max);
      const mm = (p.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial;
      mm.opacity = k * .85;
      if (p.kind === 'burst') p.mesh.scale.setScalar(1 + (1 - k) * 4);
      if (p.kind === 'puff') p.mesh.scale.setScalar(1 + (1 - k) * 1.6);
      if (p.ttl <= 0) {
        this.engine.scene.remove(p.mesh);
        (p.mesh as THREE.Mesh).geometry.dispose();
        mm.dispose();
        this.parts.splice(i, 1);
      }
    }
    this.flash = Math.max(0, this.flash - dt);
    this.shake = Math.max(0, this.shake - dt * 2.2);
    // 感染转化 / 幽灵回血
    const now = this.now;
    for (const a of this.actors) {
      if (a.infection > 0) {
        a.infection -= dt;
        if (a.infection <= 0) {
          const by = this.actors.find(x => x.id === a.infBy) || null;
          if (a.faction === 'human') {
            // 优先用倒计时里锁定的形态，其次大厅偏好，最后按名额随机
            const pc = this.pendingConvert;
            const fx = pc && pc.id === a.id && pc.fx !== 'auto'
              ? pc.fx
              : this.resolvePick(a.isLocal ? this.cfg.ghostPick : 'auto');
            this.convert(a, by, fx);
          }
          if (a.isLocal) this.hud.infectFx(false);
        }
      }
      if (this.cfg.mode === 'bio' && a.faction === 'ghost' && a.alive && a.hp < a.maxHp) {
        a.regen -= dt;
        if ((a.regen as number) <= 0) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * .008 * dt);
      }
      for (const gun of a.guns) if (gun.reloading && now >= gun.reloadEnd) this.finishReload(a);
      a.gun.heat = Math.max(0, a.gun.heat - dt * .8);
    }
    // 形态选择窗口倒计时（用缩放后的 dt，与感染条同步）
    if (this.pendingConvert) {
      this.pendingConvert.left = Math.max(0, this.pendingConvert.left - dt);
      if (this.pendingConvert.left <= 0) this.pendingConvert = null;
    }
  }

  // ---------------------------------------------------------------- 补给箱
  private updateSupply(dt: number) {
    if (this.phase === 'prep' || this.phase === 'over') return;
    this.supplyT -= dt;
    if (this.supplyT <= 0 && this.crates.length < 2) {
      this.supplyT = 30;
      const free = this.map.supply.filter(s => !this.crates.some(c => c.spot === s));
      if (free.length) this.spawnCrate(free[Math.floor(Math.random() * free.length)]);
    }
    for (const c of this.crates) {
      c.ring.rotation.y += dt * 1.6;
      c.mesh.rotation.y += dt * .5;
      const near = this.actors.filter(a => a.alive && a.pos.distanceTo(c.mesh.position) < 3.4);
      for (const a of near) {
        if (a.isLocal) {
          const holding = this.input.keys.has('KeyE') || this.input.touch.fire && false;
          if (holding) {
            c.hold += dt;
            this.hud.hint('开启补给箱 ' + Math.round(Math.min(100, c.hold / 2.2 * 100)) + '%', 300);
            if (c.hold >= 2.2) this.grantCrate(a, c);
          } else c.hold = Math.max(0, c.hold - dt * 1.5);
        } else {
          c.hold += dt * .55;
          if (c.hold >= 3.2) this.grantCrate(a, c);
        }
      }
    }
  }

  private spawnCrate(spot: Spot) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(.9, .9, .9), new THREE.MeshLambertMaterial({ color: 0xc8952c, emissive: 0x3a2400 }));
    mesh.position.set(spot.x, spot.y + .55, spot.z);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2, .05, 6, 20), new THREE.MeshBasicMaterial({ color: 0xffd873, transparent: true, opacity: .7 }));
    ring.position.copy(mesh.position);
    ring.rotation.x = Math.PI / 2;
    const light = new THREE.PointLight(0xffc040, 6, 12, 2);
    light.position.copy(mesh.position).add(new THREE.Vector3(0, 1.4, 0));
    this.engine.scene.add(mesh, ring, light);
    this.crates.push({ mesh, ring, light, spot, taken: false, hold: 0 });
    if (this.local.pos.distanceTo(mesh.position) < 60) this.hud.feed('<span style="color:#ffd873">补给箱已投放</span>', '');
  }

  useSupply() {
    // 手机版「箱」键：模拟按住 E
    const c = this.crates.find(x => x.mesh.position.distanceTo(this.local.pos) < 3.6);
    if (!c) {
      this.hud.hint('附近没有补给箱');
      return;
    }
    c.hold += .55;
    if (c.hold >= 2.2) this.grantCrate(this.local, c);
    else this.hud.hint('按住「箱」继续开启 ' + Math.round(c.hold / 2.2 * 100) + '%', 400);
  }

  private trySupply(tap: boolean) {
    void tap;
  }

  private grantCrate(a: Actor, c: Crate) {
    if (c.taken) return;
    c.taken = true;
    this.engine.scene.remove(c.mesh, c.ring, c.light);
    this.crates = this.crates.filter(x => x !== c);
    const roll = Math.random();
    let msg = '';
    if (this.cfg.mode === 'tdm') {
      if (roll < .34) { const id = SUPPLY_WEAPONS[Math.floor(Math.random() * 3)]; msg = this.giveWeapon(a, id); }
      else if (roll < .68) { for (const g of a.guns) g.reserve += g.def.mag * 3; msg = '弹药补给'; }
      else { a.armor = Math.min(100, (a.armor || 0) + 60); msg = '轻型护甲 +60'; }
    } else if (a.faction === 'human') {
      if (roll < .22) { const id = SUPPLY_WEAPONS[Math.floor(Math.random() * 3)]; msg = this.giveWeapon(a, id); }
      else if (roll < .34) { msg = this.giveWeapon(a, 'machete'); }
      else if (roll < .55) { for (const g of a.guns) g.reserve += g.def.mag * 3; msg = '弹药补给'; }
      else if (roll < .72) { a.armor = Math.min(100, (a.armor || 0) + 60); msg = '轻型护甲 +60'; }
      else if (roll < .82 && !this.hero) { this.makeHero(a); msg = '幽灵猎手降临'; }
      else { for (const g of a.guns) g.reserve += g.def.mag * 2; msg = '弹药补给'; }
    } else {
      a.hp = Math.min(a.maxHp, a.hp + a.maxHp * .5);
      msg = '血肉再生 +50%';
    }
    if (a.isLocal) {
      this.hud.toast('补给：' + msg, true);
      this.audio.ui();
    } else this.hud.feed(`${a.name} 获得了补给`, '');
  }

  private giveWeapon(a: Actor, id: string) {
    const d = WEAPONS[id];
    const ex = a.guns.find(g => g.def.slot === d.slot);
    const g = new Gun(id);
    if (ex) a.guns[a.guns.indexOf(ex)] = g;
    else a.guns.push(g);
    a.slot = a.guns.indexOf(g);
    this.pickViewModel(true);
    return d.name;
  }

  // ---------------------------------------------------------------- AI
  private botCone(a: Actor) {
    const d = DIFF[this.cfg.diff];
    const t = a.target as Actor | null;
    const dist = t ? a.pos.distanceTo(t.pos) : 20;
    return d.spread * (1 + dist / 26) + (a.speedNow > 3 ? .02 : 0) + (a.crouch ? -.01 : 0);
  }

  private botHuman(a: Actor, dt: number) {
    const now = this.now;
    const wish = new THREE.Vector3();
    a.wish = wish;
    // 目标
    if (!a.target || !(a.target).alive) {
      let best: Actor | null = null, bd = 1e9;
      for (const g of this.actors) {
        if (g.faction === a.faction || !g.alive) continue;
        const d = g.pos.distanceTo(a.pos);
        if (d < bd) { bd = d; best = g; }
      }
      a.target = best;
    }
    const t = a.target as Actor | null;
    a.eye(this.tmp);
    const eye = this.tmp.clone();
    const canSee = t && bd2(t, a) < 70 && this.nav.los(this.world, eye, t.pos.clone().setY(t.pos.y + 1.2));
    if (this.phase === 'prep' || !t || !canSee) {
      // 去防守点
      const camp = a.camp as Spot;
      const d = Math.hypot(camp.x - a.pos.x, camp.z - a.pos.z);
      const dy = camp.y - a.pos.y;
      if (d > 2.6) {
        this.steer(a, camp, wish, dt, 5.0);
      } else if (dy > .6 && dy < 2.4 && a.onGround && d > 1.2) {
        // 台面差不到两米：往前挤并偶尔跳一下，爬不上就在台脚架枪
        wish.addScaledVector(this.tmp.set(-(camp.z - a.pos.z), 0, camp.x - a.pos.x).normalize(), .35);
        if (Math.random() < dt * 1.1) a.wantJump = true;
      } else {
        a.yaw = Math.atan2(-(0 - a.pos.x), -(0 - a.pos.z));
        this.scan(a, dt);
      }
      if (a.gun.mag === 0) this.reload(a);
      a.wantJump = false;
      return;
    }
    const dist = t.pos.distanceTo(a.pos);
    // 近身幽灵：边退边打
    if (dist < 8) {
      const away = a.pos.clone().sub(t.pos).setY(0).normalize();
      wish.addScaledVector(away, 1);
      wish.addScaledVector(new THREE.Vector3(-away.z, 0, away.x), a.strafe * .5);
      if (dist < 4 && Math.random() < dt * 1.4) a.wantJump = true;
    } else {
      wish.addScaledVector(new THREE.Vector3(-(t.pos.z - a.pos.z), 0, t.pos.x - a.pos.x).normalize(), a.strafe * .55);
      if (Math.random() < dt * .5) a.strafe = -(a.strafe as number);
    }
    if (wish.lengthSq() > 1) wish.normalize();
    a.step(dt, wish.multiplyScalar(4.6), this.world, false);
    // 瞄准
    const lead = t.vel.clone().multiplyScalar(dist / 400);
    const aim = t.pos.clone().setY(t.pos.y + 1.1).add(lead);
    const dir = aim.sub(a.pos.clone().setY(a.pos.y + 1.55)).normalize();
    a.yaw = Math.atan2(-dir.x, -dir.z);
    a.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    // 开火
    const g = a.gun;
    if (g.mag <= 0) this.reload(a);
    else if (now >= (a.nextShot || 0)) {
      a.react -= dt;
      if ((a.react as number) <= 0) {
        this.tryFire(a);
        a.react = DIFF[this.cfg.diff].react * (.6 + Math.random() * .8);
        if (Math.random() < .12) a.nextShot = now + 1.2 + Math.random();
      }
    }
    if (g.reloading) a.nextShot = g.reloadEnd + .2;
  }

  private botGhost(a: Actor, dt: number) {
    const now = this.now;
    const wish = new THREE.Vector3();
    a.wish = wish;
    a.wantJump = false;
    let t: Actor | null = null, bd = 1e9;
    for (const h of this.actors) {
      if (h.faction !== 'human' || !h.alive) continue;
      const d = h.pos.distanceTo(a.pos);
      if (d < bd) { bd = d; t = h; }
    }
    if (!t) {
      const s = this.map.heroSpots[0];
      this.steer(a, s, wish, dt, FX[a.fx].speed * .7);
      return;
    }
    a.target = t;
    const range = a.def.meleeRange + .5;
    if (bd < range + .4) {
      a.yaw = Math.atan2(-(t.pos.x - a.pos.x), -(t.pos.z - a.pos.z));
      a.pitch = 0;
      if (now >= (a.nextSwing || 0)) {
        a.nextSwing = now + a.def.rpm ? now + 60 / a.def.rpm : now + .8;
        this.melee(a);
      }
      wish.set(0, 0, 0);
      a.step(dt, wish, this.world, false);
      return;
    }
    // 追击：BFS 路径
    a.repath -= dt;
    if ((a.repath as number) <= 0 || !(a.path || []).length) {
      a.repath = .5 + Math.random() * .4;
      const p = this.nav.path(a.pos.x, a.pos.z, t.pos.x, t.pos.z, .55);
      a.path = p || [];
    }
    const path = a.path as THREE.Vector3[];
    let goal: THREE.Vector3;
    if (path.length) {
      goal = path[0];
      if (Math.hypot(goal.x - a.pos.x, goal.z - a.pos.z) < 1.1) path.shift();
      if (!path.length) goal = t.pos.clone();
    } else goal = t.pos.clone();
    const dir = goal.clone().setY(a.pos.y).sub(a.pos.clone().setY(a.pos.y));
    if (dir.lengthSq() > .001) wish.copy(dir.normalize());
    // 冲刺技能
    let sp = FX[a.fx].speed;
    if ((a.skill as number) > now) sp *= 1.55;
    else if (bd < 16 && now > (a.skillCd || 0)) {
      a.skill = now + 2.6;
      a.skillCd = now + 9;
      if (Math.random() < .3) this.audio.growl(1.2);
    }
    // 跳跃追击 / 飞扑：红幽灵扑得又远又猛，母体基本不扑，绿幽灵偶尔扑
    const leapR = a.fx === 'red' ? 12 : a.fx === 'mother' ? 6 : 9;
    const leapCd = a.fx === 'red' ? 2.6 : 3.6;
    if (bd < leapR && this.nav.los(this.world, a.pos.clone().setY(a.pos.y + 1), t.pos.clone().setY(t.pos.y + 1)) && now > (a.leap || 0)) {
      a.leap = now + leapCd;
      a.leapT = .55;
      a.wantJump = true;
      wish.multiplyScalar(a.fx === 'red' ? 1.9 : 1.5);
      if (a.fx === 'red') this.audio.growl(.85);
    } else if (Math.random() < dt * .35) a.wantJump = true;
    a.step(dt, wish.multiplyScalar(sp), this.world, !!a.wantJump);
    a.wantJump = false;
    a.yaw = Math.atan2(-(t.pos.x - a.pos.x), -(t.pos.z - a.pos.z));
  }

  private steer(a: Actor, spot: Spot, wish: THREE.Vector3, dt: number, speed: number) {
    void dt;
    a.repath -= .016;
    let path = a.path as THREE.Vector3[] | undefined;
    if (!path || !path.length || (a.repath as number) <= 0) {
      a.repath = 1.2;
      path = this.nav.path(a.pos.x, a.pos.z, spot.x, spot.z, .55) || [];
      a.path = path;
    }
    const g = path.length ? path[0] : new THREE.Vector3(spot.x, spot.y, spot.z);
    if (path.length && Math.hypot(g.x - a.pos.x, g.z - a.pos.z) < 1.2) path.shift();
    const d = new THREE.Vector3(g.x - a.pos.x, 0, g.z - a.pos.z);
    if (d.lengthSq() > .01) wish.copy(d.normalize()).multiplyScalar(speed);
    a.yaw = Math.atan2(-d.x, -d.z);
  }

  private scan(a: Actor, dt: number) {
    a.scan = ((a.scan as number) || 0) + dt * .5;
    a.yaw = Math.sin(a.scan) * 1.2 + Math.PI;
  }

  // ---------------------------------------------------------------- 相机 / 视图
  private startSkill() {
    const a = this.local;
    const now = this.now;
    if (this.cfg.mode === 'bio' && a.faction === 'ghost') {
      if (now < (a.skillCd || 0)) return;
      if (a.fx === 'red') {
        // 红幽灵：血怒冲刺，附带一次飞扑并回一点血
        a.skill = now + 2.2;
        a.skillCd = now + 7;
        a.leapT = .55;
        a.hp = Math.min(a.maxHp, a.hp + a.maxHp * .08);
        this.hud.hint('血怒冲刺 · 爪程延长');
        this.audio.growl(1.15);
        this.burstFx(a.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), 0xff5a4a, 1.6);
      } else if (a.fx === 'mother') {
        // 母体：尖啸，短时间内强化附近所有幽灵（CF 母体技能）
        a.skill = now + 3;
        a.skillCd = now + 12;
        let n = 0;
        for (const g of this.actors) {
          if (g.faction === 'ghost' && g.alive && g.pos.distanceTo(a.pos) < 14) {
            g.skill = Math.max(g.skill || 0, now + 3);
            n++;
          }
        }
        this.hud.hint(`母体尖啸 · 强化 ${n} 名幽灵`);
        this.audio.growl(.55);
        this.burstFx(a.pos.clone().add(new THREE.Vector3(0, 1.6, 0)), 0xc25aff, 2.6);
        this.shake = Math.max(this.shake, .35);
      } else {
        a.skill = now + 2.6;
        a.skillCd = now + 9;
        this.hud.hint('幽灵冲刺');
        this.audio.growl(1.4);
      }
    } else if (a.fx === 'hero') {
      if (a.heroEnergy < 1) return;
      a.heroEnergy = 0;
      a.burst = now + 4;
      this.hud.toast('猎手爆发', true);
      this.audio.hero();
      this.burstFx(a.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), 0xffd25a, 3);
    }
  }

  private skillInfo() {
    const a = this.local;
    const now = this.now;
    if (this.cfg.mode === 'bio' && a.faction === 'ghost') {
      const cd = (a.skillCd || 0) - now;
      const active = (a.skill || 0) > now;
      const nm = a.fx === 'red' ? '血怒 Shift' : a.fx === 'mother' ? '尖啸 Shift' : '冲刺 Shift';
      const run = a.fx === 'red' ? '血怒中' : a.fx === 'mother' ? '尖啸中' : '冲刺中';
      return { on: true, ready: cd <= 0 && !active, v: active ? 1 : Math.max(0, 1 - cd / 9), key: active ? run : nm };
    }
    if (a.fx === 'hero') return { on: true, ready: a.heroEnergy >= 1, v: a.heroEnergy, key: '爆发 Shift' };
    return { on: false, ready: false, v: 0, key: '' };
  }

  private pickViewModel(force = false) {
    const a = this.local;
    const id = a.gun.def.id + (a.ads ? 'a' : '') + (a.scoped ? 's' : '');
    if (!force && id === this.vmGun) return;
    this.vmGun = id;
    if (this.vm) {
      this.engine.camera.remove(this.vm);
      this.vm.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    }
    const g = new THREE.Group();
    const d = a.gun.def;
    const mk = (w: number, h: number, l: number, x: number, y: number, z: number, col: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshLambertMaterial({ color: col }));
      m.position.set(x, y, z);
      g.add(m);
      return m;
    };
    const hand = 0xd8b489;
    if (d.type === 'melee') {
      const blade = d.slay ? 0xffd25a : d.infect ? 0x8ef07a : 0xcfd6dc;
      mk(.05, .07, .5, .02, -.02, -.3, blade);
      mk(.04, .05, .14, .02, -.03, -.02, 0x2a2118);
      mk(.09, .11, .12, 0, -.06, .04, hand);
      if (d.slay) mk(.05, .07, .5, -.14, -.02, -.28, blade);
    } else if (d.type === 'grenade') {
      mk(.11, .14, .11, 0, -.04, -.1, 0x46523a);
      mk(.05, .04, .05, .04, .05, -.1, 0x2a2a2a);
    } else {
      const len = d.type === 'sniper' ? .95 : d.type === 'mg' ? .7 : d.type === 'shotgun' ? .55 : .48;
      mk(.07, .09, len, 0, 0, -.28 - len / 4, d.color);
      mk(.05, .16, .1, 0, -.12, -.16, 0x2b2f34);
      mk(.06, .1, .18, 0, .04, -.02, 0x3a3f45);
      if (d.type === 'sniper' && !a.scoped) mk(.05, .06, .2, 0, .1, -.3, 0x1c1f22);
      if (d.type === 'mg') { mk(.14, .14, .3, 0, 0, -.5, 0x555a60); mk(.16, .16, .12, 0, -.16, -.3, 0x44484d); }
      mk(.09, .12, .14, .01, -.09, .06, hand);
      mk(.08, .08, .2, -.02, -.05, -.5 - len / 3, 0x22262a);
    }
    g.position.set(a.def.type === 'melee' ? .18 : .22, -.2, -.32);
    if (a.scoped) g.visible = false;
    this.engine.camera.add(g);
    this.vm = g;
  }

  private updateCamera(dt: number) {
    const a = this.local;
    const cam = this.engine.camera;
    if (!a.alive) {
      // 阵亡观战：跟随一个存活角色（优先敌对阵营），第三人称
      const tgt = this.actors.find(x => x.alive && x.faction !== a.faction) || this.actors.find(x => x.alive);
      if (tgt) {
        tgt.root.visible = true;
        a.root.visible = false;
        if (this.vm) this.vm.visible = false;
        const e = tgt.eye(new THREE.Vector3());
        const f = tgt.forward(new THREE.Vector3());
        cam.position.copy(e).addScaledVector(f, -3.2).add(new THREE.Vector3(0, .8, 0));
        cam.up.set(0, 1, 0);
        cam.lookAt(e.x + f.x * 30, e.y + f.y * 30 - .4, e.z + f.z * 30);
        const base = (this.engine.camera as any)._baseFov || cam.fov;
        if (Math.abs(cam.fov - base) > .01) {
          cam.fov = base;
          cam.updateProjectionMatrix();
        }
        const cr = document.getElementById('cross');
        if (cr && cr.style.left) {
          cr.style.left = '';
          cr.style.top = '';
        }
        return;
      }
      cam.position.copy(a.pos).add(new THREE.Vector3(0, 1.2, 0));
    }
    const bob = a.onGround ? Math.sin(a.walkPhase * 2) * Math.min(1, a.speedNow / 6) * .035 : 0;
    const roll = a.onGround ? Math.sin(a.walkPhase) * Math.min(1, a.speedNow / 6) * .008 : 0;
    this.camRoll += (roll - this.camRoll) * Math.min(1, dt * 8);
    const adsK = a.ads ? (a.scoped ? 0 : .55) : 1;
    const fovBase = (this.engine.camera as any)._baseFov || this.engine.camera.fov;
    (this.engine.camera as any)._baseFov = fovBase;
    const target = a.scoped ? Math.max(14, fovBase * .28) : a.ads ? fovBase * .82 : fovBase;
    if (Math.abs(cam.fov - target) > .01) {
      cam.fov += (target - cam.fov) * Math.min(1, dt * 12);
      cam.updateProjectionMatrix();
    }
    const eye = a.eye(this.tmp).clone();
    const fw = a.forward(this.tmp2).clone();
    const sh = this.shake * .04;
    // 演出镜头：觉醒 / 终局拉远到目标侧前方，玩家只看不操作
    if (this.cineT > 0 && this.cineActor && this.cineActor.alive) {
      const c = this.cineActor;
      const cf = c.forward(this.tmp2).clone();
      const cr = new THREE.Vector3(Math.cos(c.yaw), 0, -Math.sin(c.yaw));
      const ce = c.pos.clone().add(new THREE.Vector3(0, 1.25, 0));
      const dist = 4.7 - Math.min(1, (1.6 - this.cineT) * 2.2) * 1.2;
      cam.position.copy(ce).addScaledVector(cf, -dist).addScaledVector(cr, dist * .42).add(new THREE.Vector3(0, .55, 0));
      cam.up.set(0, 1, 0);
      cam.lookAt(ce.clone().add(new THREE.Vector3(0, .1, 0)));
      cam.rotateZ(this.camRoll);
      if (Math.abs(cam.fov - fovBase) > .01) { cam.fov = fovBase; cam.updateProjectionMatrix(); }
      c.root.visible = true;
      a.root.visible = c === a;
      if (this.vm) this.vm.visible = false;
      return;
    }
    if (this.viewMode === 1 && !a.scoped) {
      let dist = 3.15 + (a.crouch ? -.25 : 0);
      const right = new THREE.Vector3(Math.cos(a.yaw), 0, -Math.sin(a.yaw));
      const to = eye.clone().addScaledVector(fw, -dist).addScaledVector(right, .55).add(new THREE.Vector3(0, .5, 0));
      const dir = to.clone().sub(eye);
      const len = dir.length() || 1;
      dir.divideScalar(len);
      const hit = this.world.raycast(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, len, this.rayOut);
      if (hit) dist = Math.max(.7, hit.t - .3);
      cam.position.copy(eye).addScaledVector(dir, Math.min(len, dist + .5));
      cam.up.set(0, 1, 0);
      const look = eye.clone().addScaledVector(fw, 40);
      cam.lookAt(look);
      cam.rotateZ(this.camRoll);
      a.root.visible = true;
      if (this.vm) this.vm.visible = false;
      // 准星贴到真实弹线上
      const cp = eye.clone().addScaledVector(fw, 16).project(cam);
      const cr = document.getElementById('cross')!;
      cr.style.left = Math.round((cp.x * .5 + .5) * innerWidth) + 'px';
      cr.style.top = Math.round((-cp.y * .5 + .5) * innerHeight) + 'px';
    } else {
      a.root.visible = false;
      if (this.vm) this.vm.visible = true;
      const cr = document.getElementById('cross')!;
      if (cr.style.left) {
        cr.style.left = '';
        cr.style.top = '';
      }
      cam.position.copy(eye).add(new THREE.Vector3(0, bob, 0));
      cam.rotation.set(0, 0, 0);
      // 相机必须和 Actor.forward() 同向：forward.y = sin(pitch+punchP)，
      // three.js 里 rotation.x 正值也是抬头 —— 符号要一致，否则「看到的」和「打出去的」上下颠倒。
      cam.rotateY(a.yaw + a.punchY);
      cam.rotateX(a.pitch + a.punchP);
      cam.rotateZ(this.camRoll);
      if (this.vm) {
        const sway = Math.sin(performance.now() / 700) * .006 * adsK;
        this.vm.position.set((a.def.type === 'melee' ? .18 : .22) * adsK + sway, -.2 * adsK + bob * .6 - a.gun.heat * .02, -.32 * adsK);
        this.vm.rotation.x = a.gun.heat * .12 + (this.flash > 0 ? -.1 : 0);
        this.vm.rotation.y = sway * 2;
      }
    }
    cam.position.x += (Math.random() - .5) * sh;
    cam.position.y += (Math.random() - .5) * sh;
    if (a.fx === 'hero') a.heroEnergy = Math.min(1, a.heroEnergy + dt * .04);
  }

  view(): HudView {
    const a = this.local;
    const g = a.gun;
    const sk = this.skillInfo();
    const slots: SlotInfo[] = a.guns.map((x, i) => ({
      key: String(i + 1),
      name: x.def.name,
      on: i === a.slot,
      mag: x.def.type === 'melee' || x.def.type === 'grenade' ? (x.def.type === 'grenade' ? String(x.mag) : '∞') : x.mag + '/' + x.reserve
    }));
    const mm = g.def.type === 'melee' ? -1 : g.mag;
    const tdm = this.cfg.mode === 'tdm';
    return {
      hp: a.hp, maxHp: a.maxHp, armor: Math.round((a.armor || 0) + (a.burst > this.now ? 60 : 0)),
      mag: mm, reserve: g.def.type === 'melee' ? 0 : g.reserve,
      weapon: g.def.name, slots,
      hum: tdm ? this.score[0] : this.actors.filter(x => x.faction === 'human' && x.alive).length,
      gho: tdm ? this.score[1] : this.actors.filter(x => x.faction === 'ghost' && x.alive).length,
      humLabel: tdm ? '保卫者' : '人类', ghoLabel: tdm ? '潜伏者' : '幽灵',
      time: this.phase === 'prep' ? fmt(this.prepLeft) : fmt(Math.max(0, this.timeLeft)),
      phase: this.phase === 'prep' ? '准备阶段' : this.phase === 'over' ? '对局结束' : tdm ? '竞技阶段' : '感染阶段',
      warn: this.phase === 'infect' || (tdm && this.phase === 'play' && (this.timeLeft < 30 || this.score[0] >= this.cfg.limit - 3 || this.score[1] >= this.cfg.limit - 3)),
      hero: a.heroEnergy, heroOn: a.fx === 'hero', heroLabel: a.burst > this.now ? '猎手爆发中' : '猎手能量',
      skill: sk.v, skillOn: sk.on, skillKey: sk.key, skillReady: sk.ready,
      scoped: a.scoped, ghostView: !tdm && a.faction === 'ghost',
      pick: this.pendingConvert ? {
        left: this.pendingConvert.left, total: this.pendingConvert.total, fx: this.pendingConvert.fx,
        quota: { ghost: this.ghostLeft('ghost'), red: this.ghostLeft('red'), mother: this.ghostLeft('mother') }
      } : null
    };
  }

  boardRows(): Row[] {
    const tdm = this.cfg.mode === 'tdm';
    return this.actors.slice().sort((x, y) => y.score - x.score).map(r => ({
      name: r.name, kills: r.kills, deaths: r.deaths, score: r.score, ghost: r.faction === 'ghost', me: r.isLocal, hp: r.hp, dmg: r.damage,
      side: tdm ? (r.faction === 'human' ? '保卫者' : '潜伏者') : (r.faction === 'ghost' ? '幽灵' : (r.hp <= 0 ? '阵亡' : '人类'))
    }));
  }

  private showBoard() {
    const tdm = this.cfg.mode === 'tdm';
    const mid = tdm ? this.score[0] + ' : ' + this.score[1] : (this.phase === 'prep' ? '准备' : '感染');
    this.hud.board(this.boardRows(), `${this.map.name} · ${mid} ${fmt(this.phase === 'prep' ? this.prepLeft : this.timeLeft)}`);
  }
}

function fmt(s: number) {
  s = Math.max(0, s);
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return m + ':' + String(r).padStart(2, '0');
}

function bd2(a: Actor, b: Actor) {
  return a.pos.distanceTo(b.pos);
}
