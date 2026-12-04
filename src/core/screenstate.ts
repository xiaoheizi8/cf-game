import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * 屏幕状态层：受击、低血量、濒死、出生保护、白闪、颗粒、色差。
 *
 * 这是本项目和 cf.html 差距最大的一项——对方有 9 种屏幕状态，我们只有
 * 一个 DOM 暗角。玩家每个动作在屏幕上有没有回应，就是「手感」本身。
 *
 * 一个自定义 pass 装下全部效果，uniform 由游戏事件写；低质量档直接旁路，
 * 退回单次 renderer.render。
 */
const FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uTime, uHurt, uLow, uPulse, uDead, uSpawn, uGrain, uAberr, uFlash, uVig;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 uv = vUv;
  vec2 c = uv - .5;
  float r = length(c);
  float edge = smoothstep(.24, .86, r);
  // 受击色差：R/B 沿半径反向偏移，越靠边越大
  float ab = uAberr * (.0015 + r * .011);
  vec3 col = vec3(
    texture2D(tDiffuse, uv + c * ab).r,
    texture2D(tDiffuse, uv).g,
    texture2D(tDiffuse, uv - c * ab).b);
  // 暗角：基准 + 受击 + 低血量都会加重
  float vig = smoothstep(1.06, .26, r);
  col *= mix(1.0, vig, clamp(uVig + uHurt * .5 + uLow * .3, 0., 1.));
  // 受击红边
  col = mix(col, col * vec3(1.22, .40, .36), edge * uHurt * .85);
  // 低血量：去饱和 + 心跳脉动（脉动调制暗角强度，越残越喘）
  float lum = dot(col, vec3(.299, .587, .114));
  float pulse = .5 + .5 * sin(uTime * uPulse);
  col = mix(col, vec3(lum), clamp(uLow * (.5 + .5 * pulse), 0., .85));
  col *= 1. - uLow * .12 * pulse;
  // 出生保护淡蓝边
  col = mix(col, col * vec3(.70, .92, 1.42), edge * uSpawn);
  // 死亡灰暗并压亮
  float dl = dot(col, vec3(.299, .587, .114));
  col = mix(col, vec3(dl * .7), clamp(uDead, 0., 1.));
  // 白闪（爆炸 / 狙击枪口 / 转化瞬间）
  col += uFlash;
  // 胶片颗粒
  col += (hash(gl_FragCoord.xy + fract(uTime) * 311.) - .5) * uGrain;
  gl_FragColor = vec4(col, 1.0);
}
`;

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

export interface ScreenInput {
  /** 本地血量 0~1 */
  hpRatio: number;
  /** 本地是否阵亡（观战/复活倒计时期间为真） */
  dead: boolean;
  /** 出生保护是否生效 */
  spawn: boolean;
  /** 濒死心跳频率（次/秒），0 = 不喘 */
  bpm: number;
}

export class ScreenState {
  /** 各状态的当前强度，0~1；由事件写入、每帧衰减 */
  hurt = 0;
  flash = 0;
  private low = 0;
  private deadK = 0;
  private spawnK = 0;
  private pulse = 0;
  private t = 0;
  private composer: EffectComposer | null = null;
  private pass: ShaderPass | null = null;
  private u = {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 }, uHurt: { value: 0 }, uLow: { value: 0 }, uPulse: { value: 0 },
    uDead: { value: 0 }, uSpawn: { value: 0 }, uGrain: { value: 0 }, uAberr: { value: 0 },
    uFlash: { value: 0 }, uVig: { value: .34 }
  };
  enabled = true;

  /**
   * 场景 pass 的真实绘制统计。
   * renderer.info 在每次 render() 开头 reset，而 composer 一帧内会 render 多次
   * （场景 + 每个全屏 quad），所以外部直接读 info 只会拿到最后一个 quad 的
   * calls=1 / tris=1 —— 那不是场景。这里包住 renderer.render，取三角面最多的
   * 那一次（必然是场景 pass）。
   */
  sceneStats = { calls: 0, triangles: 0, points: 0, lines: 0 };

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.Camera,
    quality: 'low' | 'mid' | 'high'
  ) {
    this.enabled = quality !== 'low';
    const r = this.renderer;
    const inner = r.render.bind(r);
    r.render = (sc: THREE.Object3D, cam: THREE.Camera) => {
      inner(sc, cam);
      const r2 = r.info.render;
      if (r2.triangles >= this.sceneStats.triangles) {
        this.sceneStats.calls = r2.calls;
        this.sceneStats.triangles = r2.triangles;
        this.sceneStats.points = r2.points;
        this.sceneStats.lines = r2.lines;
      }
    };
    if (this.enabled) this.build();
  }

  private build() {
    if (this.composer) return;
    const c = new EffectComposer(this.renderer);
    c.addPass(new RenderPass(this.scene, this.camera));
    const p = new ShaderPass({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG });
    c.addPass(p);
    c.addPass(new OutputPass());
    this.composer = c;
    this.pass = p;
  }

  /** 受击：dmg 越大越红，方向感由调用方决定 */
  hit(k: number) {
    this.hurt = Math.min(1, this.hurt + .28 + k * .5);
    this.flash = Math.max(this.flash, k * .18);
  }
  /** 爆炸 / 枪口白闪 */
  white(k: number) { this.flash = Math.max(this.flash, k); }

  setQuality(q: 'low' | 'mid' | 'high') {
    const on = q !== 'low';
    if (on === this.enabled) return;
    this.enabled = on;
    if (on) this.build();
    else { this.composer?.dispose(); this.composer = null; this.pass = null; }
  }

  resize(w: number, h: number) {
    this.composer?.setSize(w, h);
  }

  /** 每帧推进衰减并写入 uniform */
  update(dt: number, s: ScreenInput) {
    const dec = (v: number, rate: number) => Math.max(0, v - v * dt * rate - dt * .06);
    this.hurt = dec(this.hurt, 3.1);
    this.flash = dec(this.flash, 6.5);
    // 低血量从 35% 起线性拉满，濒死时心跳 60→130 bpm
    const want = s.hpRatio >= .35 ? 0 : Math.min(1, (.35 - s.hpRatio) / .3);
    this.low += (want - this.low) * Math.min(1, dt * 3.2);
    this.pulse += (s.bpm - this.pulse) * Math.min(1, dt * 2.4);
    this.deadK += ((s.dead ? 1 : 0) - this.deadK) * Math.min(1, dt * 2.2);
    this.spawnK += ((s.spawn ? 1 : 0) - this.spawnK) * Math.min(1, dt * 7);
    this.t += dt;
    const u = this.u;
    u.uTime.value = this.t;
    u.uHurt.value = this.hurt;
    u.uLow.value = this.low;
    u.uPulse.value = this.pulse;
    u.uDead.value = this.deadK;
    u.uSpawn.value = this.spawnK;
    u.uFlash.value = this.flash;
    u.uAberr.value = Math.min(1, this.hurt * 1.1 + this.low * .25);
    u.uGrain.value = this.enabled ? .022 + this.low * .03 + this.deadK * .04 : 0;
    u.uVig.value = .34 + this.low * .2 + this.deadK * .3;
  }

  render() {
    // 每帧开始清零，否则 sceneStats 会冻结在历史最大值上（后续帧面数变少就不更新）
    this.sceneStats.calls = 0;
    this.sceneStats.triangles = 0;
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  /** 取证用：当前各状态强度 */
  debug() {
    return {
      hurt: +this.hurt.toFixed(3), low: +this.low.toFixed(3), dead: +this.deadK.toFixed(3),
      spawn: +this.spawnK.toFixed(3), flash: +this.flash.toFixed(3), grain: +this.u.uGrain.value.toFixed(3),
      enabled: this.enabled
    };
  }
}
