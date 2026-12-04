import * as THREE from 'three';
import type { World } from '../world/collide';

export interface SlotInfo { key: string; name: string; on: boolean; mag: string }
export interface HudView {
  hp: number; maxHp: number; armor: number;
  mag: number; reserve: number; weapon: string; slots: SlotInfo[];
  hum: number; gho: number; time: string; phase: string; warn: boolean;
  humLabel: string; ghoLabel: string;
  hero: number; heroOn: boolean; heroLabel: string;
  skill: number; skillOn: boolean; skillKey: string; skillReady: boolean;
  scoped: boolean; ghostView: boolean;
  /** 生化：被抓后的形态选择窗口（null = 没有） */
  pick?: { left: number; total: number; fx: string; quota: { ghost: number; red: number; mother: number } } | null;
  /** 回合歼灭：回合表（null = 不是回合模式）。hum/gho 在此模式下是「回合胜场」而非击杀 */
  round?: { no: number; need: number; wins: number[]; kills: number[]; live: boolean; played: number } | null;
}
export interface Row { name: string; kills: number; deaths: number; score: number; ghost: boolean; me: boolean; hp: number; side: string; dmg: number; }

const el = (id: string) => document.getElementById(id)!;

export class Hud {
  private cache: Record<string, string | number | boolean> = {};
  private ctx: CanvasRenderingContext2D;
  private mapImg: HTMLCanvasElement | null = null;
  private k = 1.9;
  private t: Record<string, HTMLElement>;

  constructor() {
    this.t = {
      hp: el('hpNum'), ap: el('apNum'), mag: el('magNum'), res: el('resNum'), wn: el('wName'),
      hum: el('humCount'), gho: el('ghoCount'), time: el('roundTime'), phase: el('phaseName'),
      humLab: el('humLabel'), ghoLab: el('ghoLabel'),
      slots: el('slots'), hint: el('hint'), toast: el('toast'), feed: el('feed'),
      heroBar: el('heroBar'), heroFill: el('heroFill'), heroLabel: el('heroLabel'),
      skill: el('skill'), skillFill: el('skillFill'), skillKey: el('skillKey'),
      scope: el('scope'), vig: el('vig'), infect: el('infectFx'), hitm: el('hitm'),
      dmgdir: el('dmgdir'), board: el('board'), boardTbl: el('boardTbl'), hpBox: el('hpBox'), clock: el('clock')
    } as any;
    this.ctx = (el('radar') as HTMLCanvasElement).getContext('2d')!;
  }

  /** 预渲染小地图底图 */
  buildRadar(world: World, half = 46) {
    const cv = document.createElement('canvas');
    const px = Math.round(half * 2 * this.k);
    cv.width = cv.height = px;
    const c = cv.getContext('2d')!;
    c.fillStyle = 'rgba(24,20,14,.9)';
    c.fillRect(0, 0, px, px);
    c.fillStyle = 'rgba(190,170,120,.5)';
    for (const b of world.boxes) {
      const h = b.max.y - b.min.y;
      if (h < .5) continue;
      const x = (b.min.x + half) * this.k, z = (b.min.z + half) * this.k;
      const w = Math.max(1, (b.max.x - b.min.x) * this.k), d = Math.max(1, (b.max.z - b.min.z) * this.k);
      c.globalAlpha = Math.min(.85, .28 + h * .06);
      c.fillRect(x, z, w, d);
    }
    c.globalAlpha = 1;
    this.mapImg = cv;
  }

  private set(key: string, node: HTMLElement, val: string | number | boolean, apply: (v: any) => void) {
    if (this.cache[key] === val) return;
    this.cache[key] = val;
    apply(val);
  }

  update(v: HudView) {
    const t = this.t;
    this.renderPick(v.pick);
    this.set('hp', t.hp, Math.max(0, Math.ceil(v.hp)), (x: number) => t.hp.textContent = String(x));
    this.set('ap', t.ap, v.armor, (x: number) => t.ap.textContent = String(x));
    // 近战槽的 mag 是 -1 哨兵，界面要显示 ∞ 而不是负数、也不显示备弹
    this.set('mag', t.mag, v.mag < 0 ? '∞' : String(v.mag), (x: string) => t.mag.textContent = x);
    this.set('res', t.res, v.mag < 0 ? '' : '/ ' + v.reserve, (x: string) => t.res.textContent = x);
    this.set('wn', t.wn, v.weapon, (x: string) => t.wn.textContent = x);
    this.set('hum', t.hum, v.hum, (x: number) => t.hum.textContent = String(x));
    this.set('gho', t.gho, v.gho, (x: number) => t.gho.textContent = String(x));
    this.set('humLab', t.humLab, v.humLabel, (x: string) => t.humLab.textContent = x);
    this.set('ghoLab', t.ghoLab, v.ghoLabel, (x: string) => t.ghoLab.textContent = x);
    this.set('time', t.time, v.time, (x: string) => t.time.textContent = x);
    this.set('phase', t.phase, v.phase, (x: string) => t.phase.textContent = x);
    this.set('warn', t.clock, v.warn, (x: boolean) => t.clock.classList.toggle('warn', x));
    this.set('low', t.hpBox, v.hp / v.maxHp < .3, (x: boolean) => t.hpBox.classList.toggle('low', x));
    this.set('heroOn', t.heroBar, v.heroOn, (x: boolean) => t.heroBar.classList.toggle('hidden', !x));
    if (v.heroOn) t.heroFill.style.width = Math.round(v.hero * 100) + '%';
    this.set('heroLabel', t.heroLabel, v.heroLabel, (x: string) => t.heroLabel.textContent = x);
    this.set('skillOn', t.skill, v.skillOn, (x: boolean) => t.skill.classList.toggle('hidden', !x));
    if (v.skillOn) {
      t.skillFill.style.width = Math.round(v.skill * 100) + '%';
      t.skill.classList.toggle('ready', v.skillReady);
    }
    this.set('skillKey', t.skillKey, v.skillKey, (x: string) => t.skillKey.textContent = x);
    this.set('scope', t.scope, v.scoped, (x: boolean) => t.scope.classList.toggle('on', x));
    this.set('ghost', t.gho, v.ghostView, (x: boolean) => document.getElementById('hpBox')!.style.borderLeftColor = x ? '#7ee36a' : '');
    if (v.slots.length !== (this.cache.slotsN as number) || (this.cache.slotsSig as string) !== v.slots.map(s => s.name + s.on + s.mag).join('|')) {
      this.cache.slotsN = v.slots.length;
      this.cache.slotsSig = v.slots.map(s => s.name + s.on + s.mag).join('|');
      t.slots.innerHTML = v.slots.map(s => `<div class="sl${s.on ? ' on' : ''}"><b>${s.key}</b><span>${s.name}</span><span style="margin-left:auto;opacity:.7">${s.mag}</span></div>`).join('');
    }
  }

  radar(self: THREE.Vector3, yaw: number, actors: { pos: THREE.Vector3; faction: string; alive: boolean; isLocal?: boolean; fx?: string }[]) {
    const c = this.ctx;
    const R = 88;
    c.clearRect(0, 0, 176, 176);
    c.save();
    c.beginPath();
    c.arc(R, R, R - 2, 0, 7);
    c.clip();
    c.fillStyle = 'rgba(8,12,16,.92)';
    c.fillRect(0, 0, 176, 176);
    c.translate(R, R);
    c.rotate(-yaw - Math.PI);
    if (this.mapImg) c.drawImage(this.mapImg, -R - self.x * this.k, -R - self.z * this.k, 176 * (this.mapImg.width / 176) / (this.mapImg.width / 176), 176);
    for (const a of actors) {
      if (!a.alive || a.isLocal) continue;
      const dx = (a.pos.x - self.x) * this.k, dz = (a.pos.z - self.z) * this.k;
      if (Math.hypot(dx, dz) > 84) continue;
      const zombie = a.fx === 'ghost' || a.fx === 'red' || a.fx === 'mother';
      c.fillStyle = a.fx === 'merc' ? '#ff6a5a' : zombie ? '#7ee36a' : '#5ab0ff';
      c.beginPath();
      c.arc(dx, dz, zombie ? 3.4 : 2.6, 0, 7);
      c.fill();
    }
    c.restore();
    // 自己
    c.save();
    c.translate(R, R);
    c.fillStyle = '#ffd873';
    c.beginPath();
    c.moveTo(0, -7);
    c.lineTo(4.5, 5);
    c.lineTo(0, 2.5);
    c.lineTo(-4.5, 5);
    c.closePath();
    c.fill();
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,.14)';
    c.beginPath();
    c.arc(R, R, R - 2, 0, 7);
    c.stroke();
  }

  feed(html: string, cls = '') {
    const d = document.createElement('div');
    d.className = cls;
    d.innerHTML = html;
    this.t.feed.prepend(d);
    while (this.t.feed.children.length > 7) this.t.feed.lastChild!.remove();
    setTimeout(() => {
      d.style.transition = 'opacity .5s';
      d.style.opacity = '0';
      setTimeout(() => d.remove(), 520);
    }, 4200);
  }

  toast(text: string, big = false) {
    const d = document.createElement('div');
    d.textContent = text;
    if (big) d.className = 'big';
    this.t.toast.appendChild(d);
    setTimeout(() => d.remove(), big ? 3400 : 2400);
  }

  /**
   * 连杀公告：大号金字横幅。和普通 toast 分开，因为它是这局里最值得被
   * 看见的一条信息——要用不同的字体尺度、颜色和动效。
   */
  streak(text: string, n: number) {
    const d = document.createElement('div');
    d.className = 'stk' + (n >= 5 ? ' mega' : '');
    d.textContent = text;
    this.t.toast.appendChild(d);
    setTimeout(() => d.remove(), 2100);
  }

  hint(text: string, ms = 2600) {
    const h = this.t.hint;
    h.textContent = text;
    h.classList.add('on');
    clearTimeout((h as any)._t);
    (h as any)._t = setTimeout(() => h.classList.remove('on'), ms);
  }

  hit(kill: boolean) {
    const m = this.t.hitm;
    m.className = kill ? 'k on' : 'on';
    setTimeout(() => m.classList.remove('on'), 200);
  }

  // ------------------------------------------------------------ 伤害飘字
  /** 池化 DOM：每帧由 dmgBegin / dmgNum / dmgEnd 复用同一批节点 */
  private dmgPool: HTMLDivElement[] = [];
  private dmgCur = 0;
  private dmgLayer: HTMLDivElement | null = null;

  private dmgLayerGet() {
    if (!this.dmgLayer) {
      this.dmgLayer = document.createElement('div');
      this.dmgLayer.id = 'dmgNums';
      document.body.appendChild(this.dmgLayer);
    }
    return this.dmgLayer;
  }
  dmgBegin() { this.dmgCur = 0; }
  dmgNum(x: number, y: number, text: string, kind: string, rise: number) {
    let n = this.dmgPool[this.dmgCur];
    if (!n) {
      n = document.createElement('div');
      this.dmgLayerGet().appendChild(n);
      this.dmgPool[this.dmgCur] = n;
    }
    this.dmgCur++;
    n.className = 'dn ' + kind;
    n.textContent = text;
    const k = kind === 'kill' || kind === 'head' ? 1.2 : 1;
    n.style.transform = `translate(${x}px,${y - rise * 36}px) translate(-50%,-50%) scale(${k + rise * .1})`;
    n.style.opacity = String(Math.max(0, 1 - rise * rise));
  }
  dmgEnd() {
    for (let i = this.dmgCur; i < this.dmgPool.length; i++) this.dmgPool[i].style.opacity = '0';
  }
  dmgClear() {
    for (const n of this.dmgPool) n.style.opacity = '0';
    this.dmgCur = 0;
  }

  hurtDir(angle: number) {
    const d = this.t.dmgdir;
    d.classList.add('on');
    d.firstElementChild!.setAttribute('style', `transform:rotate(${angle}rad)`);
    setTimeout(() => d.classList.remove('on'), 700);
  }

  vignette(a: number) {
    this.t.vig.style.opacity = String(Math.min(.9, a));
    clearTimeout((this.t.vig as any)._t);
    (this.t.vig as any)._t = setTimeout(() => this.t.vig.style.opacity = '0', 120);
  }

  infectFx(on: boolean) {
    this.t.infect.classList.toggle('on', on);
  }

  board(rows: Row[], title: string) {
    this.t.board.classList.remove('hidden');
    if ((this.cache.boardSig as string) === title + rows.map(r => r.name + r.kills + r.score + r.ghost).join('|')) return;
    this.cache.boardSig = title + rows.map(r => r.name + r.kills + r.score + r.ghost).join('|');
    (this.t.board.firstElementChild as HTMLElement).textContent = title;
    this.t.boardTbl.innerHTML =
      '<tr><th>玩家</th><th>阵营</th><th>击杀/死亡</th><th>伤害</th><th>得分</th></tr>' +
      rows.map(r => `<tr class="${r.me ? 'me' : ''}${r.ghost ? ' gh' : ''}"><td>${r.name}</td><td>${r.side}</td><td>${r.kills} / ${r.deaths}</td><td>${Math.round(r.dmg)}</td><td>${Math.round(r.score)}</td></tr>`).join('');
  }

  hideBoard() {
    this.t.board.classList.add('hidden');
    this.cache.boardSig = '';
  }

  /** 居中大横幅（觉醒 / 终局印章） */
  banner(text: string, color: string, kind: 'banner' | 'stamp' = 'banner') {
    let n = document.getElementById('banner');
    if (!n) {
      n = document.createElement('div');
      n.id = 'banner';
      document.getElementById('hud')!.appendChild(n);
    }
    n.textContent = text;
    n.style.color = color;
    n.className = kind;
    void n.offsetWidth;                       // 重启动画
    n.classList.add('show');
    const el2 = n;
    setTimeout(() => el2.classList.remove('show'), kind === 'stamp' ? 5000 : 2600);
  }

  /** 被抓时的幽灵形态选择卡片 */
  onPick: ((fx: 'ghost' | 'red' | 'mother') => void) | null = null;
  private pickKey = '';

  private renderPick(pk?: HudView['pick']) {
    const k = pk ? `${pk.fx}|${Math.ceil(pk.left * 8)}|${pk.quota.ghost}|${pk.quota.red}|${pk.quota.mother}` : '';
    if (k === this.pickKey) return;
    this.pickKey = k;
    let box = document.getElementById('ghostPick');
    if (!box) {
      box = document.createElement('div');
      box.id = 'ghostPick';
      box.innerHTML =
        '<div class="gpTitle">选择幽灵形态<span class="gpLeft"></span></div><div class="gpCards">' +
        '<button class="gpCard" data-fx="ghost"><i>1</i><b>绿幽灵</b><s>均衡 · 速度快</s><em></em></button>' +
        '<button class="gpCard" data-fx="red"><i>2</i><b>红幽灵</b><s>高伤 · 可飞扑</s><em></em></button>' +
        '<button class="gpCard" data-fx="mother"><i>3</i><b>幽灵母体</b><s>最高血量 · 强化爪</s><em></em></button>' +
        '</div>';
      document.getElementById('hud')!.appendChild(box);
      box.querySelectorAll<HTMLElement>('.gpCard').forEach(b => {
        b.addEventListener('click', () => this.onPick?.(b.dataset.fx as 'ghost' | 'red' | 'mother'));
      });
    }
    if (!pk) { box.classList.remove('on'); return; }
    box.classList.add('on');
    box.querySelector('.gpLeft')!.textContent = ' ' + pk.left.toFixed(1) + 's';
    const q: Record<string, number> = { ghost: pk.quota.ghost, red: pk.quota.red, mother: pk.quota.mother };
    box.querySelectorAll<HTMLElement>('.gpCard').forEach(b => {
      const f = b.dataset.fx!;
      b.querySelector('em')!.textContent = f === 'ghost' ? '不限' : '剩 ' + q[f];
      b.classList.toggle('off', q[f] <= 0);
      b.classList.toggle('sel', pk.fx === f);
    });
  }
}
