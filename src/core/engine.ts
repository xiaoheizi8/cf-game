import * as THREE from 'three';
import { ScreenState } from './screenstate';

export type Quality = 'low' | 'mid' | 'high';

export interface EngOpts {
  quality: Quality;
  fov: number;
}

/** 渲染核心：渲染器 / 场景 / 相机 / 主循环 / 分辨率自适应 */
export class Engine {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  /** 屏幕状态层（受击/低血量/濒死/出生保护/颗粒/色差） */
  readonly screen: ScreenState;
  quality: Quality;
  scale = 1;
  private raf = 0;
  private last = 0;
  private frameTimes: number[] = [];
  onFrame: (dt: number, now: number) => void = () => {};

  constructor(canvas: HTMLCanvasElement, opts: EngOpts) {
    this.canvas = canvas;
    this.quality = opts.quality;
    const dpr = this.pixelRatio(opts.quality);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: opts.quality !== 'low', powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    if (opts.quality !== 'low') {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
    }
    this.camera = new THREE.PerspectiveCamera(opts.fov, innerWidth / innerHeight, 0.05, 400);
    this.screen = new ScreenState(this.renderer, this.scene, this.camera, opts.quality);
    this.scene.fog = new THREE.Fog(0x1a1410, 26, 130);
    addEventListener('resize', () => this.resize(), { passive: true });
    addEventListener('orientationchange', () => setTimeout(() => this.resize(), 120), { passive: true });
  }

  static pixelRatio(q: Quality) {
    const d = devicePixelRatio || 1;
    return q === 'high' ? Math.min(d, 2) : q === 'mid' ? Math.min(d, 1.5) : Math.min(d, 1.15);
  }

  private pixelRatio(q: Quality) {
    return Engine.pixelRatio(q);
  }

  resize() {
    this.renderer.setPixelRatio(this.pixelRatio(this.quality));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    // composer 内部的 render target 不会跟着 canvas 走，必须显式 resize，
    // 否则改窗口尺寸后画面会被拉伸/糊掉
    this.screen.resize(innerWidth, innerHeight);
  }

  setFov(f: number) {
    this.camera.fov = f;
    this.camera.updateProjectionMatrix();
  }

  start() {
    this.last = performance.now();
    const step = (now: number) => {
      this.raf = requestAnimationFrame(step);
      let dt = (now - this.last) / 1000;
      this.last = now;
      if (dt > 0.05) dt = 0.05;
      this.frameTimes.push(dt);
      if (this.frameTimes.length > 40) this.frameTimes.shift();
      this.onFrame(dt, now / 1000);
      // 单一渲染路径：枪模是 camera.add(rig) 挂在主相机上的，
      // 原来这里紧跟的 vmScene 第二次 render 是死代码（vmScene 永远没有子节点），
      // 而且 renderer.autoClear 默认 true，第二次 render 会把第一次擦掉。
      this.screen.render();
    };
    this.raf = requestAnimationFrame(step);
  }

  stop() {
    cancelAnimationFrame(this.raf);
  }

  get fps() {
    if (!this.frameTimes.length) return 0;
    const a = this.frameTimes.reduce((s, v) => s + v, 0);
    return Math.round(this.frameTimes.length / a);
  }
}

/** 用 canvas 画程序化贴图，避免任何外部素材 */
export function canvasTex(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void, repeat = 1) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d')!;
  draw(c, size);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function noiseFill(c: CanvasRenderingContext2D, s: number, base: string, spec: number, alpha = 0.5) {
  c.fillStyle = base;
  c.fillRect(0, 0, s, s);
  // spec 是「密度档位」而不是点的个数：直接按 s*spec 画会把底色彻底盖成雪花屏
  const n = Math.min(s * 22, Math.max(240, s * spec));
  const b = base.replace('#', '');
  const full = b.length === 3 ? b.split('').map(x => x + x).join('') : b;
  const rgb = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16));
  const tint = (k: number) => '#' + rgb.map(v => Math.max(0, Math.min(255, Math.round(v + 255 * k))).toString(16).padStart(2, '0')).join('');
  const okBase = rgb.every(v => Number.isFinite(v)) && /^[0-9a-fA-F]{6}$/.test(full);
  const hi = okBase ? tint(.16) : '#fff', lo = okBase ? tint(-.2) : '#000';
  for (let i = 0; i < n; i++) {
    const x = Math.random() * s, y = Math.random() * s, r = .6 + Math.random() * 2.2;
    c.globalAlpha = alpha * Math.random();
    c.fillStyle = Math.random() > 0.5 ? hi : lo;
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fill();
  }
  // 几块大色斑，让远看有材质而不是均匀噪点
  for (let i = 0; i < Math.min(14, n / 200); i++) {
    c.globalAlpha = alpha * .22 * Math.random();
    c.fillStyle = Math.random() > .5 ? hi : lo;
    c.beginPath();
    c.arc(Math.random() * s, Math.random() * s, 12 + Math.random() * 34, 0, 7);
    c.fill();
  }
  c.globalAlpha = 1;
}
