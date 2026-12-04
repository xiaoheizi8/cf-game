import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { World } from './collide';
import { canvasTex, noiseFill } from '../core/engine';
import type { GameMap, Spot } from './pyramid';

const STEEL = '#7f8792', RUST = '#9a5a3c', DECK = '#6e5334', DARK = '#3b4048', CONCRETE = '#6d6f6a';

function tex(base: string, spec: number, lines = 0, lineCol = 'rgba(0,0,0,.25)') {
  return canvasTex(256, (c, s) => {
    noiseFill(c, s, base, spec, .4);
    if (lines) {
      c.strokeStyle = lineCol;
      c.lineWidth = 2;
      for (let i = 1; i < lines; i++) {
        const y = (s / lines) * i;
        c.beginPath(); c.moveTo(0, y); c.lineTo(s, y); c.stroke();
      }
      for (let i = 0; i < lines * 2; i++) {
        const y = (s / (lines * 2)) * i;
        c.beginPath(); c.moveTo((i % 2 ? 0 : s / 2), y); c.lineTo((i % 2 ? s / 2 : s), y); c.stroke();
      }
    }
  }, 1);
}

/**
 * 运输船：一艘停在码头上的货轮。
 * 甲板 y=3，前后两段出生区，中部集装箱巷，船尾驾驶台两层可登顶。
 */
export function buildShip(scene: THREE.Scene, world: World): GameMap {
  const group = new THREE.Group();
  scene.add(group);

  const mats = {
    steel: new THREE.MeshLambertMaterial({ map: tex(STEEL, 700, 3) }),
    rust: new THREE.MeshLambertMaterial({ map: tex(RUST, 620, 2) }),
    deck: new THREE.MeshLambertMaterial({ map: tex(DECK, 500, 6) }),
    dark: new THREE.MeshLambertMaterial({ map: tex(DARK, 380, 0) }),
    concrete: new THREE.MeshLambertMaterial({ map: tex(CONCRETE, 900, 0) })
  };
  for (const k of Object.keys(mats)) {
    const mp = (mats as any)[k].map as THREE.Texture | null;
    if (mp) mp.repeat.set(3, 3);
  }

  const buckets: Record<string, THREE.BufferGeometry[]> = {};
  /** y 为底面高度 */
  const solid = (x: number, y: number, z: number, w: number, h: number, d: number, mat: keyof typeof mats = 'steel', collide = true) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y + h / 2, z);
    (buckets[mat] ||= []).push(g);
    if (collide) world.box(x, y + h / 2, z, w, h, d, mat);
  };
  /**
   * 从 y0 爬到 y1 的台阶（0.3m 一级，可直接走上去）。
   * 每级都是从下层面起实心到本级踏面：只铺薄板的话板下是空的，
   * nav 会把台阶格地面判成下层高度，真正可站的踏面选不中，寻路直接失败。
   */
  const stairs = (x: number, z0: number, z1: number, y0: number, y1: number, w = 3.2, mat: keyof typeof mats = 'dark') => {
    const rise = .3;
    const n = Math.max(1, Math.ceil((y1 - y0) / rise));
    for (let i = 0; i < n; i++) {
      const y = y0 + (i + 1) * rise;
      const z = z0 + (z1 - z0) * ((i + 1) / n);
      solid(x, y0, z, w, y - y0, Math.abs(z1 - z0) / n + .2, mat);
    }
  };
  const stepsX = (z: number, x0: number, x1: number, y0: number, y1: number, d = 3.2, mat: keyof typeof mats = 'dark') => {
    const rise = .3;
    const n = Math.max(1, Math.ceil((y1 - y0) / rise));
    for (let i = 0; i < n; i++) {
      const y = y0 + (i + 1) * rise;
      const x = x0 + (x1 - x0) * ((i + 1) / n);
      solid(x, y0, z, Math.abs(x1 - x0) / n + .2, y - y0, d, mat);
    }
  };

  // ---------- 码头地面 + 水面 ----------
  world.box(0, -0.6, 0, 104, 1.2, 104, 'concrete');
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(104, 104), mats.concrete);
  apron.rotation.x = -Math.PI / 2;
  apron.receiveShadow = true;
  group.add(apron);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshLambertMaterial({ color: 0x1d3b52 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = -2.2;
  group.add(water);
  // 码头系缆桩
  for (const [x, z] of [[-30, -34], [30, -34], [-30, 34], [30, 34], [0, -40], [0, 40]] as const) {
    solid(x, 0, z, 1.1, 1.3, 1.1, 'dark');
  }

  // ---------- 船体 ----------
  const DECK_Y = 3;
  solid(0, -0.6, 0, 26, DECK_Y + .6, 68, 'steel');          // 船体（顶面即甲板）
  for (const x of [-12.4, 12.4]) solid(x, DECK_Y, 0, 1.2, 1.05, 68, 'steel');   // 两舷舷墙
  for (const z of [-33.4, 33.4]) solid(0, DECK_Y, z, 26, 1.05, 1.2, 'steel');   // 船艏船艉
  // 甲板木纹（纯视觉）
  const deckTop = new THREE.Mesh(new THREE.PlaneGeometry(24.2, 66.8), mats.deck);
  deckTop.rotation.x = -Math.PI / 2;
  deckTop.position.y = DECK_Y + .02;
  deckTop.receiveShadow = true;
  group.add(deckTop);
  // 船底红色吃水线（视觉）
  const paint = new THREE.Mesh(new THREE.BoxGeometry(26.4, 1.1, 68.4), new THREE.MeshLambertMaterial({ color: 0x6e2a22 }));
  paint.position.set(0, .1, 0);
  group.add(paint);

  // ---------- 中部集装箱巷 ----------
  const boxes: [number, number, number][] = [
    [-6, -8, 1], [6, -8, 2], [0, -2, 1], [-7, 2, 2], [7, 4, 1], [0, 8, 1], [-6, 10, 1], [6, 10, 1]
  ];
  for (const [x, z, stack] of boxes) {
    const mat: keyof typeof mats = (x + z) % 2 === 0 ? 'rust' : 'steel';
    solid(x, DECK_Y, z, 6, 2.6, 2.6, mat);
    if (stack > 1) solid(x, DECK_Y + 2.6, z, 6, 2.6, 2.6, mat === 'rust' ? 'steel' : 'rust');
  }
  // 上箱顶的梯子（台阶）
  stairs(-6, -11.4, -9.6, DECK_Y, DECK_Y + 2.6, 2.6, 'dark');
  stairs(7, 7.4, 5.6, DECK_Y, DECK_Y + 2.6, 2.6, 'dark');
  stepsX(0, -10.6, -8.4, DECK_Y + 2.6, DECK_Y + 5.2, 2.6, 'dark');
  // 箱顶走道，把两个高箱连起来
  solid(0, DECK_Y + 5.0, -8, 12, .28, 2.2, 'dark');

  // ---------- 船艏小舱 ----------
  solid(0, DECK_Y, -29, 9, 2.2, 6, 'steel');
  solid(0, DECK_Y + 2.2, -29, 9.4, .3, 6.4, 'dark');
  stepsX(-29, 4.6, 6.8, DECK_Y, DECK_Y + 2.5, 3, 'dark');
  // 前桅
  solid(0, DECK_Y, -18, .55, 9, .55, 'dark');
  solid(0, DECK_Y + 8.2, -18, 6, .35, .35, 'dark');

  // ---------- 船艉驾驶台 ----------
  solid(0, DECK_Y, 25, 18, 4, 10, 'steel');            // 一层顶 y=7
  solid(0, DECK_Y + 4, 27.5, 12, 3, 5, 'dark');        // 二层顶 y=10
  // 驾驶窗（自发光条）
  const win = new THREE.Mesh(new THREE.BoxGeometry(11.6, .9, .2), new THREE.MeshLambertMaterial({ color: 0x223038, emissive: 0x2c5a6a, emissiveIntensity: .8 }));
  win.position.set(0, DECK_Y + 6.2, 25.1);
  group.add(win);
  // 登顶阶梯
  stepsX(20.6, -11.6, -9.4, DECK_Y, DECK_Y + 4, 3, 'dark');
  stepsX(24.6, 8.4, 10.6, DECK_Y + 4, DECK_Y + 7, 2.6, 'dark');
  // 烟囱
  solid(0, DECK_Y + 4, 22, 3, 2.6, 3, 'rust');
  solid(0, DECK_Y + 6.6, 22, 3.2, .3, 3.2, 'dark');

  // ---------- 登船舷梯（码头 → 甲板）----------
  stairs(0, 34.6, 39.4, 0, DECK_Y, 5, 'dark');
  stepsX(0, -13.6, -18.4, 0, DECK_Y, 4, 'dark');

  // ---------- 码头掩体 ----------
  for (const [x, z] of [[-22, -20], [-22, 0], [-22, 20], [22, -20], [22, 0], [22, 20]] as const) {
    solid(x, 0, z, 6, 3, 3.4, (x + z) % 4 === 0 ? 'rust' : 'steel');
  }
  for (const [x, z] of [[-16, -30], [16, -30], [-16, 30], [16, 30]] as const) solid(x, 0, z, 2.2, 1.4, 2.2, 'dark');
  // 龙门吊
  solid(34, 0, -26, 2, 12, 2, 'dark');
  solid(34, 12, -20, 2, 1, 14, 'dark');
  solid(34, 11, -13.6, 1, 3.4, 1, 'rust');
  solid(-34, 0, 26, 2, 12, 2, 'dark');
  solid(-34, 12, 20, 2, 1, 14, 'dark');

  // ---------- 场地围墙（防止跑出地图）----------
  const WALL = 44;
  for (const [x, z, w, d] of [[0, -WALL, 92, 2], [0, WALL, 92, 2], [-WALL, 0, 2, 92], [WALL, 0, 2, 92]] as const) {
    solid(x, 0, z, w, 6, d, 'concrete');
  }

  // ---------- 合并静态几何 ----------
  for (const k in buckets) {
    const merged = mergeGeometries(buckets[k], false);
    if (!merged) continue;
    merged.computeVertexNormals();
    const m = new THREE.Mesh(merged, (mats as any)[k] ?? mats.steel);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }

  // ---------- 灯光：黄昏港口 ----------
  const torches: THREE.PointLight[] = [];
  const flame = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  const lampPos: [number, number, number][] = [[-10, 6.4, -14], [10, 6.4, -14], [0, 5.6, 0], [-10, 6.4, 14], [10, 6.4, 14], [0, 11.2, 27.5], [-24, 5, -24], [24, 5, 24]];
  for (const [x, y, z] of lampPos) {
    const l = new THREE.PointLight(0xffd0a0, 5, 20, 2);
    l.position.set(x, y, z);
    group.add(l);
    torches.push(l);
    const f = new THREE.Mesh(new THREE.SphereGeometry(.16, 6, 6), flame);
    f.position.set(x, y, z);
    group.add(f);
  }

  scene.background = new THREE.Color(0x24384a);
  scene.fog!.color.set(0x2a3f52);
  (scene.fog as THREE.Fog).near = 46;
  (scene.fog as THREE.Fog).far = 165;
  scene.add(new THREE.HemisphereLight(0xbcd6ee, 0x2b3138, 1.05));
  const sun = new THREE.DirectionalLight(0xdfe9ff, 1.9);
  sun.position.set(46, 42, -58);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.far = 180;
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0x4a5a6a, 1.15));

  const sp = (x: number, z: number, y = DECK_Y): Spot => ({ x, y, z });
  return {
    name: '运输船',
    group,
    // A 队（保卫者）船艏，B 队（潜伏者）船艉
    humanSpawns: [sp(-8, -18), sp(8, -18), sp(-8, -16), sp(8, -16), sp(0, -15), sp(-4, -14), sp(4, -14), sp(0, -17)],
    ghostSpawns: [sp(-8, 18), sp(8, 18), sp(-8, 16), sp(8, 16), sp(0, 15), sp(-4, 14), sp(4, 14), sp(0, 17)],
    aSpawns: [sp(-8, -18), sp(8, -18), sp(-8, -16), sp(8, -16), sp(0, -15), sp(-4, -14), sp(4, -14), sp(0, -17)],
    bSpawns: [sp(-8, 18), sp(8, 18), sp(-8, 16), sp(8, 16), sp(0, 15), sp(-4, 14), sp(4, 14), sp(0, 17)],
    supply: [sp(0, 27.5, DECK_Y + 7), sp(6, -8, DECK_Y + 5.2), sp(0, -29, DECK_Y + 2.5), sp(-7, 2, DECK_Y + 5.2), sp(0, 0)],
    heroSpots: [sp(0, 27.5, DECK_Y + 7), sp(6, -8, DECK_Y + 5.2)],
    sun,
    torches,
    bounds: { minX: -42, maxX: 42, minZ: -42, maxZ: 42 }
  };
}
