import * as THREE from 'three';
import './ui.css';
import { Engine } from './core/engine';
import { World } from './world/collide';
import { buildPyramid, type GameMap } from './world/pyramid';
import { buildShip } from './world/ship';
import { Hud } from './game/hud';
import { FX } from './game/actor';
import { Game, type GameCfg, type GhostPick, type Mode } from './game/game';
import { Audio } from './core/audio';
import { Input } from './core/input';
import { fsSupported, isFullscreen, setFullscreen, toggleFullscreen, onFsChange } from './core/fullscreen';

export interface Opts {
  /** bio=生化模式（生化金字塔），tdm=团队竞技（运输船），rounds=回合歼灭（运输船，单命回合） */
  mode: Mode;
  team: 'human' | 'ghost';
  size: number;
  diff: 'easy' | 'normal' | 'hard';
  round: number;
  limit: number;
  /** 回合歼灭：抢几胜 / 单回合秒数 / 回合间准备秒数（缺省 5 / 75 / 6） */
  needRounds?: number;
  roundTime?: number;
  breakTime?: number;
  /** 生化：偏好的幽灵形态（被抓时倒计时内可临时改） */
  ghostPick: GhostPick;
  quality: 'low' | 'mid' | 'high';
  sens: number;
  tsens: number;
  fov: number;
  view: number;
  vol: number;
}

const KEY = 'cf_bio_opts';
const FORCE_LOCK = /[?&]lock=1/.test(location.search);
/** 直接进某个模式：?mode=tdm / ?mode=bio */
const URL_MODE = (location.search.match(/[?&]mode=(bio|tdm|rounds)/) || [])[1] as Mode | undefined;
const coarse = matchMedia('(pointer: coarse)').matches
  || (!matchMedia('(pointer: fine)').matches && navigator.maxTouchPoints > 0)
  || /[?&]touch(=|&|$)/.test(location.search);

function defaultOpts(): Opts {
  return {
    mode: 'bio', team: 'human', size: 8, diff: 'normal', round: 180, limit: 30,
    // 回合歼灭的参数必须有默认值，否则 seg.sync() 拿到 undefined，
    // 菜单里那一行永远没有高亮按钮，看起来像坏了
    needRounds: 5, roundTime: 150, breakTime: 6,
    ghostPick: 'auto',
    quality: coarse ? 'low' : 'mid',
    sens: 1, tsens: 1.15, fov: 78, view: 0, vol: .8
  };
}

/** 模式元信息：菜单文案 / 标题 / 阵营叫法 */
const MODE_META: Record<Mode, { title: string; sub: string; story: string; load: string; sides: [string, string]; sideHint: [string, string]; win: [string, string]; map: string }> = {
  bio: {
    title: '生化金字塔', sub: 'PYRAMID · INFECTION', map: '生化模式',
    story: '法老墓穴深处泄漏了 G 病毒。八名佣兵被困在金字塔区，感染在黑暗中扩散——撑过倒计时，或者成为它们的一员。当最后的人类倒下，<b>幽灵猎手</b>会觉醒。',
    load: '构建金字塔台地…',
    sides: ['人类佣兵', '幽灵'], sideHint: ['默认', '反向体验'], win: ['人类胜利', '幽灵胜利'],
  },
  tdm: {
    title: '运输船', sub: 'TRANSPORT · TEAM DEATHMATCH', map: '团队竞技',
    story: '黄昏的码头，一艘装满货柜的运输船靠在泊位上。<b>保卫者</b>占船艏，<b>潜伏者</b>守船艉，中间的集装箱巷是绞肉机——先打满击杀数的一方拿下这局。',
    load: '靠泊运输船…',
    sides: ['保卫者', '潜伏者'], sideHint: ['蓝队 · 船艏', '红队 · 船艉'], win: ['保卫者胜利', '潜伏者胜利'],
  },
  rounds: {
    title: '运输船', sub: 'TRANSPORT · ROUND ELIMINATION', map: '回合歼灭',
    story: '同一条船，换一套规矩：<b>每回合只有一条命</b>，打不死就只能看队友翻盘。歼灭对面全队拿下回合，<b>先赢 {need} 回合</b>者获胜，中途交换半场。集装箱巷的每一次探头都是真代价。',
    load: '靠泊运输船…',
    sides: ['保卫者', '潜伏者'], sideHint: ['蓝队 · 船艏', '红队 · 船艉'], win: ['保卫者胜利', '潜伏者胜利'],
  }
};

class App {
  opts: Opts;
  engine!: Engine;
  world!: World;
  map!: GameMap;
  hud!: Hud;
  audio = new Audio();
  input!: Input;
  game!: Game;
  screen: 'loading' | 'menu' | 'play' | 'pause' | 'end' = 'loading';
  locked = false;
  playing = false;
  paused = false;
  private orbit = 0;
  private canvas!: HTMLCanvasElement;
  private el: Record<string, HTMLElement | null> = {};

  constructor() {
    try {
      this.opts = { ...defaultOpts(), ...JSON.parse(localStorage.getItem(KEY) || '{}') };
    } catch {
      this.opts = defaultOpts();
    }
    if (URL_MODE) this.opts.mode = URL_MODE;
    document.body.classList.toggle('touch', coarse);
    if (coarse) for (const s of ['#touchNote', '#keysTouch']) document.querySelector(s)?.classList.remove('hidden');
    for (const id of ['hud', 'menu', 'loading', 'pause', 'end', 'board', 'touch', 'rotate', 'toast']) this.el[id] = document.getElementById(id);
    this.bindOptions();
    this.applyMode(false);
    this.show('loading');
  }

  /** 模式切换：刷新文案、阵营叫法、只显示该模式的选项 */
  applyMode(notice = true) {
    const m = MODE_META[this.opts.mode];
    const set = (id: string, txt: string) => { const e = document.getElementById(id); if (e) e.innerHTML = txt; };
    set('brandTitle', m.title);
    set('brandSub', m.sub);
    // 文案里的回合数必须跟着设置走：玩家选了「抢 3 胜」却被告知「先赢 5 回合」，
    // 就会按 5 的节奏规划经济，这是会误导开局打法的错
    set('brandStory', m.story.replace('{need}', String(this.opts.needRounds ?? 5)));
    set('rdCardSub', `运输船 · 单命 · 抢 ${this.opts.needRounds ?? 5} 胜`);
    set('brandLogo', 'CROSSFIRE · ' + m.map);
    set('mapName', m.title);
    set('loadTitle', this.opts.mode === 'bio' ? '载入墓穴' : '载入码头');
    set('teamLab', this.opts.mode === 'bio' ? '你的阵营' : '你的队伍');
    const tbs = document.querySelectorAll<HTMLElement>('.seg[data-k="team"] button');
    tbs.forEach((b, i) => {
      const tn = b.querySelector('.tn');
      if (tn) tn.textContent = m.sides[i] || m.sides[0];
      const sm = b.querySelector('small');
      if (sm) sm.textContent = m.sideHint[i] || '';
    });
    document.querySelectorAll('.modeTdm').forEach(e => e.classList.toggle('hidden', this.opts.mode !== 'tdm'));
    document.querySelectorAll('.modeBio').forEach(e => e.classList.toggle('hidden', this.opts.mode !== 'bio'));
    document.querySelectorAll('.modeRounds').forEach(e => e.classList.toggle('hidden', this.opts.mode !== 'rounds'));
    // 回合歼灭按「抢几回合」结束，对局长度那行在这儿没用，
    // 还跟「单回合时长」撞名 —— 并排出现只会让人读不懂菜单
    document.querySelectorAll('.roundLen').forEach(e => e.classList.toggle('hidden', this.opts.mode === 'rounds'));
    document.querySelectorAll<HTMLElement>('#modeSel .mcard').forEach(c => c.classList.toggle('on', c.dataset.m === this.opts.mode));
    document.getElementById('btnStart')!.textContent = this.opts.mode === 'bio' ? '开 始 生 化' : this.opts.mode === 'rounds' ? '开 始 歼 灭' : '开 始 对 抗';
    if (this.screen !== 'loading') document.title = `穿越火线 · ${m.map} — ${m.title}`;
    if (notice) this.hud?.hint(this.opts.mode === 'bio' ? '生化模式 · 撑过倒计时或成为幽灵'
      : this.opts.mode === 'rounds' ? `回合歼灭 · 单命回合，先赢 ${this.opts.needRounds ?? 5} 回合` : '团队竞技 · 先打满击杀数', 2600);
  }

  // ------------------------------------------------------------ 菜单 / 选项
  private bindOptions() {
    document.querySelectorAll<HTMLElement>('.seg[data-k]').forEach(seg => {
      const k = seg.dataset.k as keyof Opts;
      const sync = () => {
        const v = String(this.opts[k]);
        seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
      };
      seg.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
        const raw = b.dataset.v!;
        (this.opts as any)[k] = /^\d+$/.test(raw) ? +raw : raw;
        if (k === 'quality') {
          this.save();
          location.reload();
          return;
        }
        sync();
        this.save();
        this.onOption(k);
      }));
      sync();
    });
    document.querySelectorAll<HTMLElement>('.slider[data-k]').forEach(sl => {
      const k = sl.dataset.k as keyof Opts;
      const inp = sl.querySelector('input')!;
      const span = sl.querySelector('span')!;
      const fmt = (v: number) => (k === 'fov' ? v.toFixed(0) : v.toFixed(2));
      const num = () => +(this.opts[k] ?? 0);
      inp.value = String(num());
      span.textContent = fmt(num());
      inp.addEventListener('input', () => {
        (this.opts as any)[k] = +inp.value;
        span.textContent = fmt(+inp.value);
        this.save();
        this.onOption(k);
      });
    });
    document.getElementById('btnStart')!.addEventListener('click', () => this.startMatch());
    document.querySelectorAll<HTMLElement>('#modeSel .mcard').forEach(c => {
      c.addEventListener('click', () => {
        const m = c.dataset.m as Mode;
        if (m === this.opts.mode) return;
        this.opts.mode = m;
        this.save();
        // 地图不同，必须重建世界；?mode= 深链则改写参数后重载
        if (URL_MODE) location.search = location.search.replace(/mode=(bio|tdm|rounds)/, 'mode=' + m);
        else location.reload();
      });
    });
    document.getElementById('btnResume')!.addEventListener('click', () => this.resume());
    document.getElementById('btnQuit')!.addEventListener('click', () => this.quit());
    document.getElementById('btnAgain')!.addEventListener('click', () => this.startMatch());
    document.getElementById('btnMenu')!.addEventListener('click', () => this.quit());
    // 全屏：大厅 + 暂停各一个按钮，F11 之外给显式入口；浏览器自己退出也能同步状态
    document.querySelectorAll<HTMLElement>('[data-fs]').forEach(b =>
      b.addEventListener('click', () => this.toggleFullscreen()));
    onFsChange(() => this.syncFs());
    this.syncFs();
  }

  onOption(k: keyof Opts) {
    if (!this.engine) return;
    if (k === 'fov') {
      (this.engine.camera as any)._baseFov = this.opts.fov;
      if (!this.playing) this.engine.setFov(this.opts.fov);
    }
    if (k === 'vol') this.audio.setVol(this.opts.vol);
    if (k === 'needRounds' || k === 'roundTime') {
      // 菜单文案（介绍、卡片副标题）都在 applyMode 里拼，不重跑一次就会停在旧数字上
      this.applyMode(false);
    }
    if (k === 'view' && this.game) {
      const want = this.opts.view;
      if (this.game.viewMode !== want) this.game.toggleView();
    }
  }

  save() {
    localStorage.setItem(KEY, JSON.stringify(this.opts));
  }

  show(t: App['screen']) {
    this.screen = t;
    for (const s of ['menu', 'loading', 'pause', 'end']) this.el[s]?.classList.toggle('hidden', s !== t);
    this.el.hud?.classList.toggle('hidden', t !== 'play' && t !== 'pause');
    this.el.touch?.classList.toggle('off', t !== 'play');
    this.el.board?.classList.add('hidden');
    document.getElementById('cross')!.style.setProperty('--x', '0');
    const mt = MODE_META[this.opts.mode];
    document.title = t === 'play' ? mt.title + ' · 进行中' : `穿越火线 · ${mt.map} — ${mt.title}`;
  }

  loading(p: number, txt: string) {
    (document.getElementById('loadFill') as HTMLElement).style.width = Math.round(p * 100) + '%';
    document.getElementById('loadTxt')!.textContent = txt;
  }

  // ------------------------------------------------------------ 初始化
  async init() {
    this.canvas = document.getElementById('c') as HTMLCanvasElement;
    this.engine = new Engine(this.canvas, { quality: this.opts.quality, fov: this.opts.fov });
    (this.engine.camera as any)._baseFov = this.opts.fov;
    this.world = new World();
    this.hud = new Hud();
    // 被抓时的形态卡片 → 游戏逻辑
    this.hud.onPick = fx => this.game.chooseGhostForm(fx);
    const step = (ms: number) => new Promise(r => setTimeout(r, ms));
    this.loading(.12, MODE_META[this.opts.mode].load);
    await step(24);
    // 回合歼灭和团队竞技同图（运输船）：只有 bio 用金字塔
    this.map = this.opts.mode === 'bio' ? buildPyramid(this.engine.scene, this.world) : buildShip(this.engine.scene, this.world);
    document.getElementById('mapName')!.textContent = this.map.name;
    this.loading(.55, '铺设导航网格…');
    await step(24);
    this.input = new Input(this, this.canvas);
    this.game = new Game(this.engine, this.world, this.map, this.hud, this.audio, this.input);
    this.game.onOver = (w, r) => this.endMatch(w, r);
    this.game.onPause = () => this.pause();
    this.hud.buildRadar(this.world);
    this.engine.onFrame = dt => this.frame(dt);
    this.engine.start();
    this.loading(1, '完成');
    await step(220);
    this.show('menu');
  }

  // ------------------------------------------------------------ 对局流程
  startMatch() {
    this.audio.unlock();
    if (this.input.isTouch) void this.tryLandscape();
    const cfg: GameCfg = {
      mode: this.opts.mode, team: this.opts.team, size: this.opts.size,
      diff: this.opts.diff, round: this.opts.round, limit: this.opts.limit,
      needRounds: this.opts.needRounds, roundTime: this.opts.roundTime, breakTime: this.opts.breakTime,
      ghostPick: this.opts.ghostPick
    };
    this.game.start(cfg);
    this.game.viewMode = this.opts.view;
    this.game.inputViewSync();
    this.playing = true;
    this.paused = false;
    this.show('play');
    this.requestLock();
    const m = MODE_META[cfg.mode];
    this.hud.toast(cfg.mode !== 'bio'
      ? (cfg.team === 'ghost' ? '你被分到潜伏者（红）' : '你被分到保卫者（蓝）')
      : (cfg.team === 'ghost' ? '你以幽灵身份开局' : '准备阶段 · 抢占防守点'), true);
    this.hud.hint(this.input.isTouch ? '左半屏摇杆 · 右半屏转视角 · 右下开火' : 'WASD 移动 · 鼠标瞄准 · 左键开火 · R 换弹', 4200);
  }

  requestLock() {
    if (this.input.isTouch) {
      this.locked = true;
      return;
    }
    if (document.pointerLockElement !== this.canvas) this.canvas.requestPointerLock?.();
  }

  /** 手机端默认横屏：全屏（Android Chrome 需要全屏才允许锁方向）+ orientation lock。
   *  iOS Safari 不开放 lock，失败后仍由 #rotate 竖屏提示兜底。 */
  async tryLandscape() {
    if (!this.input?.isTouch) return;
    if (fsSupported()) await setFullscreen(true);
    const so = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    try {
      if (so && so.lock) await so.lock('landscape');
    } catch { /* iOS 等平台不支持 */ }
    this.input.refresh();
    this.syncFs();
  }

  /** 全屏开关：大厅按钮 / 暂停按钮 / 手机「全」键 / 键盘 F 都走这里 */
  toggleFullscreen() {
    if (!fsSupported()) {
      this.fsUnsupported();
      return;
    }
    void toggleFullscreen().then(on => {
      this.syncFs(on);
      this.hud?.hint(on ? '已全屏 · 按 F 或点「全」退出（Esc 会同时退出全屏并暂停）' : '已退出全屏', 3000);
    });
  }

  /** 状态回写：浏览器自己退出全屏（按 Esc）时也会被 fullscreenchange 抓到 */
  syncFs(on = isFullscreen()) {
    const off = coarse ? '⛶  全屏显示' : '⛶  全屏显示（按 F）';
    document.querySelectorAll<HTMLElement>('[data-fs]').forEach(b => {
      b.classList.toggle('on', on);
      b.textContent = on ? '⛶  退出全屏' : (b.dataset.fs === 'hub' ? off : '⛶  全屏显示');
    });
    this.input?.syncFullscreen(on);
    this.input?.refresh();
  }

  private fsUnsupported() {
    const tips = document.querySelectorAll<HTMLElement>('[data-fs]');
    tips.forEach(b => { b.textContent = '此浏览器不支持全屏'; b.classList.add('dim'); });
    this.hud?.hint('此浏览器不开放全屏（iOS Safari 请用系统旋转或「添加到主屏幕」）', 3600);
    setTimeout(() => this.syncFs(), 2600);
  }

  pause() {
    if (this.screen !== 'play' || this.paused) return;
    this.paused = true;
    this.game.paused = true;
    this.input.releaseAll();
    document.exitPointerLock?.();
    this.show('pause');
  }

  resume() {
    this.paused = false;
    this.game.paused = false;
    this.show('play');
    this.requestLock();
  }

  quit() {
    this.playing = false;
    this.paused = false;
    this.game.playing = false;
    this.game.quit();
    this.show('menu');
    document.exitPointerLock?.();
  }

  endMatch(win: 'human' | 'ghost', reason: string) {
    this.playing = false;
    this.show('end');
    const t = document.getElementById('endTitle')!;
    const me = this.game.local;
    const tdm = this.game.cfg.mode !== 'bio';
    const m = MODE_META[this.game.cfg.mode];
    const mine = me.faction === (win === 'human' ? 'human' : 'ghost');
    t.textContent = tdm && reason.includes('战平') ? '平 局' : m.win[win === 'human' ? 0 : 1];
    t.style.color = win === 'human' ? '#7ec8ff' : tdm ? '#ff8f7a' : '#7ee36a';
    document.getElementById('endSub')!.textContent = reason + (mine ? ' · 你所在的阵营获胜' : ' · 你所在阵营失败');
    const sc = this.game.score;
    const rows: [string, string][] = tdm
      ? [
        ['最终比分', this.game.cfg.mode === 'rounds'
          ? `${sc[0]} : ${sc[1]}（抢 ${this.game.rnd.need} 回合胜 · 已打 ${this.game.rnd.played} 回合）`
          : `${sc[0]} : ${sc[1]}（目标 ${this.game.cfg.limit}）`],
        ['我的击杀 / 死亡', `${me.kills} / ${me.deaths}`],
        ['造成伤害', String(Math.round(me.damage))],
        ['个人得分', String(Math.round(me.score))],
        ['对局时长', fmtTime(this.game.cfg.round - Math.max(0, this.game.timeLeft))]
      ]
      : (() => {
        const ghosts = this.game.actors.filter(a => a.faction === 'ghost');
        const cnt = (f: string) => ghosts.filter(a => a.fx === f).length;
        const mvp = this.game.actors.slice().sort((a, b) => b.score - a.score)[0];
        return [
          ['阵营', FX[me.fx].label],
          ['击杀 / 感染', `${me.kills} / ${me.infections}`],
          ['最高连杀', String(me.bestStreak)],
          ['造成伤害', String(Math.round(me.damage))],
          ['个人得分', String(Math.round(me.score))],
          ['对局时长', fmtTime(this.game.cfg.round - Math.max(0, this.game.timeLeft))],
          ['剩余人类', String(this.game.actors.filter(a => a.faction === 'human' && a.alive).length)],
          ['幽灵构成', `绿 ${cnt('ghost')} · 红 ${cnt('red')} · 母体 ${cnt('mother')}`],
          ['本局 MVP', `${mvp.name} · ${Math.round(mvp.score)}`]
        ] as [string, string][];
      })();
    document.getElementById('endStats')!.innerHTML = rows.map(r => `<div><span>${r[0]}</span><b>${r[1]}</b></div>`).join('');
    document.exitPointerLock?.();
  }

  // ------------------------------------------------------------ 输入宿主
  toggleView() {
    if (!this.game) return;
    this.game.toggleView();
    this.opts.view = this.game.viewMode;
    this.save();
  }

  useSupply() {
    if (this.game?.playing) this.game.useSupply();
  }

  // ------------------------------------------------------------ 主循环
  private frame(dt: number) {
    const cam = this.engine.camera;
    const touchLock = this.input.isTouch ? this.screen === 'play' : document.pointerLockElement === this.canvas;
    this.locked = FORCE_LOCK || touchLock;
    if (this.screen === 'play' || this.screen === 'pause') {
      this.game.update(dt);
    } else {
      const tdm = this.opts.mode !== 'bio';   // 回合歼灭与团队竞技同图，用同一套机位
      this.orbit += dt * (tdm ? .042 : .055);
      const r = tdm ? 66 : 54;
      cam.position.set(Math.cos(this.orbit) * r, (tdm ? 18 : 22) + Math.sin(this.orbit * .7) * (tdm ? 4 : 6), Math.sin(this.orbit) * r * (tdm ? .58 : 1));
      cam.lookAt(0, tdm ? 5.5 : 10, tdm ? 0 : -6);
    }
    const t = performance.now() / 1000;
    for (let i = 0; i < this.map.torches.length; i++) {
      const l = this.map.torches[i];
      l.intensity = 5 + Math.sin(t * 7 + i * 1.7) * 1.2 + Math.sin(t * 13 + i) * .6;
    }
  }
}

function fmtTime(s: number) {
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return m + '分' + r + '秒';
}

const app = new App();
(window as any).__g = app;
app.init().catch(e => {
  app.loading(1, '加载失败：' + (e?.message || e));
  console.error(e);
});
