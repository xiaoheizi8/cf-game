export interface InputHost {
  locked: boolean;
  playing: boolean;
  paused: boolean;
  screen: string;
  opts: { sens: number; tsens: number; view: number };
  pause(): void;
  toggleView(): void;
  useSupply(): void;
  toggleFullscreen(): void;
}

const BTN: [string, string, string, string][] = [
  ['fire', '开火', '', 'tb-fire fire'],
  ['ads', '镜', '右键', 'tb-ads'],
  ['jump', '跳', '空格', 'tb-jump'],
  ['crouch', '蹲', '切换', 'tb-crouch'],
  ['reload', 'R', '换弹', 'tb-reload'],
  ['swap', '切', '快切', 'tb-swap'],
  ['s1', '主', '1', 'tb-slot tb-s1 mini'],
  ['s2', '副', '2', 'tb-slot tb-s2 mini'],
  ['s3', '刀', '3', 'tb-slot tb-s3 mini'],
  ['s4', '雷', '4', 'tb-slot tb-s4 mini'],
  ['box', '箱', '补给', 'tb-util tb-box mini'],
  ['board', '榜', '按住', 'tb-util tb-board mini'],
  ['view', '视', '越肩', 'tb-util tb-view mini'],
  ['fs', '全', '全屏', 'tb-util tb-fs mini'],
  ['menu', '≡', '暂停', 'tb-util tb-menu mini']
];

/** 统一输入：键鼠（指针锁）+ 手机按键层，都写进同一份状态 */
export class Input {
  keys = new Set<string>();
  pressed = new Set<string>();
  mouse = { dx: 0, dy: 0, l: false, r: false, lp: false, rp: false, wheel: 0 };
  touch = { mx: 0, mz: 0, fire: false, firePressed: false, jump: false, crouch: false };
  touchLook = { x: 0, y: 0 };
  isTouch: boolean;
  portrait = false;
  private root: HTMLElement;
  private stick!: HTMLElement;
  private knob!: HTMLElement;
  private btns = new Map<string, HTMLElement>();
  private s = { id: -1, ox: 0, oy: 0, r: 60 };
  private lk = new Map<number, { x: number; y: number }>();
  private lookId = -1;

  constructor(private g: InputHost, canvas: HTMLCanvasElement) {
    this.isTouch = matchMedia('(pointer: coarse)').matches
      || (!matchMedia('(pointer: fine)').matches && navigator.maxTouchPoints > 0)
      || /[?&]touch(=|&|$)/.test(location.search);
    this.root = document.getElementById('touch')!;
    this.root.classList.remove('hidden');
    this.root.classList.add('off');
    if (!this.isTouch) {
      this.root.style.display = 'none';
    } else {
      this.buildUI();
      this.bindZones(canvas);
    }
    this.bindKeyboard();
    this.bindMouse(canvas);
    addEventListener('resize', () => this.onResize(), { passive: true });
    addEventListener('orientationchange', () => setTimeout(() => this.onResize(), 150), { passive: true });
    this.onResize();
  }

  private mkEl(tag: string, cls: string, html = '') {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html) e.innerHTML = html;
    return e;
  }

  private buildUI() {
    this.stick = this.mkEl('div', 'stick');
    this.stick.appendChild(this.mkEl('div', 'ring'));
    this.knob = this.mkEl('div', 'knob');
    this.stick.appendChild(this.knob);
    this.root.appendChild(this.stick);
    for (const [k, label, sub, cls] of BTN) {
      const b = this.mkEl('div', 'tb ' + cls, '<i>' + label + '</i>' + (sub ? '<small>' + sub + '</small>' : ''));
      b.dataset.k = k;
      this.root.appendChild(b);
      this.btns.set(k, b);
      b.addEventListener('touchstart', (ev) => { ev.preventDefault(); this.press(k, true); }, { passive: false });
      b.addEventListener('touchend', (ev) => { ev.preventDefault(); this.press(k, false); }, { passive: false });
      b.addEventListener('touchcancel', () => this.press(k, false));
      b.addEventListener('mousedown', (ev) => { ev.preventDefault(); this.press(k, true); });
      b.addEventListener('mouseup', () => this.press(k, false));
      b.addEventListener('mouseleave', () => {
        if (k === 'fire' || k === 'ads' || k === 'board') this.press(k, false);
      });
    }
  }

  private press(k: string, down: boolean) {
    const el = this.btns.get(k)!;
    const on = (c: boolean) => el.classList.toggle('on', c);
    switch (k) {
      case 'fire':
        this.touch.fire = down;
        if (down) this.touch.firePressed = true;
        on(down);
        break;
      case 'ads':
        this.mouse.r = down;
        if (down) this.mouse.rp = true;
        on(down);
        break;
      case 'jump':
        this.touch.jump = down;
        on(down);
        break;
      case 'crouch':
        if (down) this.touch.crouch = !this.touch.crouch;
        on(this.touch.crouch);
        break;
      case 'reload':
        if (down) this.pressed.add('KeyR');
        break;
      case 'swap':
        if (down) this.pressed.add('KeyQ');
        break;
      case 'box':
        if (down) this.g.useSupply();
        break;
      case 'board':
        if (down) this.keys.add('Tab');
        else this.keys.delete('Tab');
        on(down);
        break;
      case 'view':
        if (down) this.g.toggleView();
        break;
      case 'fs':
        if (down) this.g.toggleFullscreen();
        break;
      case 'menu':
        if (down && this.g.playing && !this.g.paused) this.g.pause();
        break;
      default:
        if (down && /^s[1-4]$/.test(k)) this.pressed.add('Digit' + k[1]);
    }
  }

  get host(): InputHost {
    return this.g;
  }

  syncView() {
    const v = this.btns.get('view');
    if (v) v.classList.toggle('on', this.g.opts.view === 1);
  }

  /** 全屏按钮高亮：由 fullscreenchange 驱动，浏览器自己退出也能同步 */
  syncFullscreen(on: boolean) {
    const b = this.btns.get('fs');
    if (b) {
      b.classList.toggle('on', on);
      b.title = on ? '退出全屏' : '全屏';
    }
  }

  syncAmmo(_unused?: never) {}

  private bindKeyboard() {
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const c = e.code;
      if (['Tab', 'Space', 'F1', 'F3', 'F5', 'F11', 'KeyE'].includes(c)) e.preventDefault();
      this.keys.add(c);
      this.pressed.add(c);
      if (c === 'Escape' && this.g.playing && !this.g.paused) this.g.pause();
      if (c === 'KeyF') this.g.toggleFullscreen();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.releaseAll());
  }

  private bindMouse(canvas: HTMLCanvasElement) {
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        this.mouse.l = true;
        this.mouse.lp = true;
      }
      if (e.button === 2) {
        this.mouse.r = true;
        this.mouse.rp = true;
      }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.l = false;
      if (e.button === 2) this.mouse.r = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      this.mouse.wheel += Math.sign(e.deltaY);
    }, { passive: true });
    addEventListener('mousemove', (e) => {
      if (this.g.locked) {
        this.mouse.dx += e.movementX || 0;
        this.mouse.dy += e.movementY || 0;
      }
    });
    document.addEventListener('pointerlockchange', () => {
      const p = document.pointerLockElement === canvas;
      if (!p && this.g.playing && !this.g.paused && !this.isTouch) this.g.pause();
    });
  }

  requestLock(canvas: HTMLCanvasElement) {
    if (this.isTouch) return;
    if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
  }

  private bindZones(canvas: HTMLCanvasElement) {
    for (const z of [canvas, this.root]) {
      z.addEventListener('touchstart', (e: TouchEvent) => {
        for (const t of Array.from(e.changedTouches)) {
          if ((t.target as HTMLElement).closest?.('.tb')) continue;
          this.zoneStart(t);
        }
      }, { passive: true });
      z.addEventListener('touchmove', (e: TouchEvent) => {
        for (const t of Array.from(e.changedTouches)) this.zoneMove(t);
      }, { passive: true });
      const end = (e: TouchEvent) => {
        for (const t of Array.from(e.changedTouches)) this.zoneEnd(t);
      };
      z.addEventListener('touchend', end, { passive: true });
      z.addEventListener('touchcancel', end, { passive: true });
    }
  }

  private zoneStart(t: Touch) {
    if (t.clientX < innerWidth * 0.46) {
      this.s.id = t.identifier;
      this.s.ox = t.clientX;
      this.s.oy = t.clientY;
      this.s.r = Math.min(85, Math.max(52, Math.min(innerWidth, innerHeight) * 0.17));
      this.stickShow(true);
    } else if (this.lookId < 0) {
      this.lookId = t.identifier;
      this.lk.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
  }

  private zoneMove(t: Touch) {
    if (t.identifier === this.s.id) this.stickMove(t.clientX, t.clientY);
    else if (t.identifier === this.lookId) {
      const p = this.lk.get(t.identifier);
      if (p) {
        this.lookMove(t.clientX - p.x, t.clientY - p.y);
        p.x = t.clientX;
        p.y = t.clientY;
      }
    }
  }

  private zoneEnd(t: Touch) {
    if (t.identifier === this.s.id) {
      this.s.id = -1;
      this.stickShow(false);
    }
    if (t.identifier === this.lookId) {
      this.lookId = -1;
      this.lk.delete(t.identifier);
    }
  }

  private stickShow(on: boolean) {
    if (!this.stick) return;
    this.stick.classList.toggle('on', on);
    if (!on) {
      this.touch.mx = 0;
      this.touch.mz = 0;
      this.knob.style.transform = 'translate(-50%, -50%)';
    }
  }

  private stickMove(x: number, y: number) {
    const r = this.s.r;
    this.stick.style.left = this.s.ox + 'px';
    this.stick.style.top = this.s.oy + 'px';
    this.stick.style.width = r * 2 + 'px';
    this.stick.style.height = r * 2 + 'px';
    let dx = x - this.s.ox, dy = y - this.s.oy;
    const d = Math.hypot(dx, dy);
    const a = r * 0.78;
    if (d > a) {
      dx = dx / d * a;
      dy = dy / d * a;
    }
    this.knob.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
    const nz = Math.max(0, (d - r * 0.2) / (a - r * 0.2));
    if (d < 1) {
      this.touch.mx = 0;
      this.touch.mz = 0;
      return;
    }
    this.touch.mx = (dx / d) * nz;
    this.touch.mz = (-dy / d) * nz;
  }

  private lookMove(px: number, py: number) {
    if (!this.g.locked) return;
    this.touchLook.x += px * 2.4;
    this.touchLook.y += py * 2.4;
  }

  releaseAll() {
    this.keys.clear();
    this.pressed.clear();
    this.mouse.l = this.mouse.r = false;
    this.touch.fire = false;
    this.touch.jump = false;
    this.touch.mx = this.touch.mz = 0;
    this.touchLook.x = this.touchLook.y = 0;
    this.stickShow(false);
    for (const [, el] of this.btns) el.classList.remove('on');
  }

  /** 外部（横屏锁定 / 全屏切换）主动要求重算竖屏状态 */
  refresh() { this.onResize(); }

  private onResize() {
    this.portrait = innerHeight > innerWidth * 1.02;
    const rot = document.getElementById('rotate');
    if (rot) rot.classList.toggle('show', this.portrait && this.isTouch);
    this.root.classList.toggle('off', this.portrait || this.g.paused || this.g.screen !== 'play');
  }
}
