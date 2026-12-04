import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { World } from './collide';
import { canvasTex, noiseFill } from '../core/engine';

export interface Spot { x: number; y: number; z: number; }
/** 所有地图共用同一套接口，模式选择器按 key 取图即可 */
export interface GameMap {
  /** 地图显示名（小地图角标 / 计分板标题） */
  name: string;
  group: THREE.Group;
  /** 人类出生点（生化）/ A 队出生点（竞技） */
  humanSpawns: Spot[];
  /** 幽灵重生点（生化）/ B 队出生点（竞技） */
  ghostSpawns: Spot[];
  /** 团队竞技：保卫者 / 潜伏者出生点 */
  aSpawns?: Spot[];
  bSpawns?: Spot[];
  /** 补给箱位置 */
  supply: Spot[];
  /** 猎手降临点（金字塔顶 / 二楼回廊） */
  heroSpots: Spot[];
  sun: THREE.DirectionalLight;
  torches: THREE.PointLight[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}
/** 兼容旧命名 */
export type Pyramid = GameMap;

const SAND = '#c2a06a', STONE = '#9c8b6e', DARK = '#5d5240', WOOD = '#7c5a34';

function tex(base: string, spec: number, lines = 0, lineCol = 'rgba(0,0,0,.22)') {
  return canvasTex(256, (c, s) => {
    noiseFill(c, s, base, spec, .45);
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

export function buildPyramid(scene: THREE.Scene, world: World): Pyramid {
  const group = new THREE.Group();
  scene.add(group);

  const mats = {
    sand: new THREE.MeshLambertMaterial({ map: tex(SAND, 900, 0) }),
    stone: new THREE.MeshLambertMaterial({ map: tex(STONE, 420, 4) }),
    dark: new THREE.MeshLambertMaterial({ map: tex(DARK, 320, 3) }),
    wood: new THREE.MeshLambertMaterial({ map: tex(WOOD, 380, 0) }),
    metal: new THREE.MeshLambertMaterial({ color: 0x6b6f76 })
  };
  for (const k of Object.keys(mats)) {
    const mp = (mats as any)[k].map as THREE.Texture | null;
    if (mp) mp.repeat.set(3, 3);
  }

  /** 收集几何，按材质合并成一个 mesh，减少 draw call */
  const buckets: Record<string, THREE.BufferGeometry[]> = {};
  const solid = (x: number, y: number, z: number, w: number, h: number, d: number, mat: keyof typeof mats = 'stone', collide = true) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y + h / 2, z);
    (buckets[mat] ||= []).push(g);
    if (collide) world.box(x, y + h / 2, z, w, h, d, mat);
  };

  // ---------- 地面 ----------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshLambertMaterial({ map: tex(SAND, 1400) }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  // 地面碰撞盒（顶面 y=0），否则角色会一直下坠
  world.box(0, -0.6, 0, 140, 1.2, 140, 'sand');
  const gt = (mats.sand.map as THREE.Texture).clone();
  gt.repeat.set(28, 28);
  (ground.material as THREE.MeshLambertMaterial).map = gt;

  // ---------- 外围高墙 ----------
  const WALL = 46;
  for (const [x, z, w, d] of [[0, -WALL, 96, 3], [0, WALL, 96, 3], [-WALL, 0, 3, 96], [WALL, 0, 3, 96]] as const) {
    solid(x, 0, z, w, 9, d, 'stone');
    solid(x, 9, z, w * .98, 1.2, d * .98, 'dark');
  }

  // ---------- 中央金字塔：五级台地 + 四面台阶 + 顶部石棺 ----------
  const tiers = 5, base = 34, th = 2.4;
  for (let i = 0; i < tiers; i++) {
    const s = base - i * 5.2;
    solid(0, i * th, 0, s, th, s, 'stone');
  }
  const topY = tiers * th;
  // 南北两面台阶（0.24m 一级，靠 step-up 直接走上去）
  for (const dir of [1, -1]) {
    for (let y = 0; y < topY; y += 0.24) {
      const t = y / topY;
      const z = dir * (base / 2 - 1 - t * (base / 2 - 6.2));
      solid(0, y, z, 5.2, 0.26, 0.9, 'dark', true);
    }
  }
  // 顶部围栏 + 石棺
  for (const [x, z, w, d] of [[0, -5.4, 11, .5], [0, 5.4, 11, .5], [-5.4, 0, .5, 11], [5.4, 0, .5, 11]] as const) solid(x, topY, z, w, .95, d, 'stone');
  solid(0, topY, 0, 2.6, 1.3, 4.6, 'dark');
  group.userData.roofY = topY;

  // ---------- 北侧大厅（6 根立柱 + 屋顶 + 两个入口） ----------
  const HX = 0, HZ = -30;
  solid(HX - 13, 0, HZ, 1.4, 6.5, 20, 'stone');
  solid(HX + 13, 0, HZ, 1.4, 6.5, 20, 'stone');
  solid(HX, 0, HZ - 10, 26, 6.5, 1.4, 'stone');
  solid(HX - 9, 0, HZ + 10, 8, 6.5, 1.4, 'stone');
  solid(HX + 9, 0, HZ + 10, 8, 6.5, 1.4, 'stone');
  const roof = new THREE.BoxGeometry(27, .8, 21.4);
  roof.translate(HX, 6.5, HZ);
  (buckets.dark ||= []).push(roof);
  world.box(HX, 6.9, HZ, 27, .8, 21.4, 'dark');
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j += 2) {
    solid(HX + i * 6.5, 0, HZ + j * 5.5, 1.5, 6.5, 1.5, 'stone');
  }
  // 大厅里的法老像（掩体）
  solid(HX, 0, HZ - 6, 3, 3.4, 2.2, 'dark');

  // ---------- 东侧二楼回廊 ----------
  const EX = 30, EY = 4;
  for (let z = -20; z <= 20; z += 1) solid(EX, EY, z, 8, .4, 1, 'stone');
  for (let z = -20; z <= 20; z += 4) solid(EX, EY + .4, z, 8, 1.1, .4, 'dark');
  solid(EX - 5.4, 0, 0, 1.2, EY + .4, 42, 'stone');
  for (let z = -18; z <= 18; z += 6) solid(EX + 3.4, 0, z, 1.2, EY + 2.2, 1.2, 'stone');
  // 上下回廊的坡道（做成台阶）
  for (let y = 0; y < EY; y += 0.28) {
    const t = y / EY;
    solid(EX - 2, y, 22 - t * 8, 5, .3, 1.1, 'dark');
  }

  // ---------- 西侧窄巷 + 集装箱 ----------
  for (let i = 0; i < 6; i++) {
    solid(-30, 0, -18 + i * 7, 5 + (i % 2) * 2, 3.2, 3.2, i % 2 ? 'wood' : 'metal');
  }
  solid(-38, 0, 0, 3, 5, 40, 'stone');

  // ---------- 前庭掩体（沙袋 + 油桶 + 破车） ----------
  const cover: [number, number, number, number][] = [[-12, 22, 6, 1.2], [12, 22, 6, 1.2], [0, 16, 8, 1.2], [-20, 10, 4, 1.4], [20, 12, 4, 1.4], [-8, -14, 5, 1.2], [9, -16, 5, 1.2]];
  for (const [x, z, w, h] of cover) solid(x, 0, z, w, h, 1.6, 'dark');
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2, r = 21 + (i % 3) * 3;
    solid(Math.cos(a) * r, 0, Math.sin(a) * r, 1.6, 1.1, 1.6, i % 3 ? 'metal' : 'wood');
  }

  // ---------- 合并静态几何 ----------
  for (const k in buckets) {
    const merged = mergeGeometries(buckets[k], false);
    if (!merged) continue;
    merged.computeVertexNormals();
    const m = new THREE.Mesh(merged, (mats as any)[k]);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }

  // ---------- 火把 ----------
  const torches: THREE.PointLight[] = [];
  const tpos: [number, number, number][] = [[-13, 4, -20], [13, 4, -20], [0, 4, -38], [-16, 3, 12], [16, 3, 12], [0, 3, 26], [30, 6, -12], [30, 6, 12], [-30, 4, -6], [-30, 4, 14], [7, topY + 1.6, 7], [-7, topY + 1.6, -7]];
  const flame = new THREE.MeshBasicMaterial({ color: 0xffb040 });
  for (const [x, y, z] of tpos) {
    const l = new THREE.PointLight(0xffa040, 6, 16, 2);
    l.position.set(x, y, z);
    group.add(l);
    torches.push(l);
    const f = new THREE.Mesh(new THREE.SphereGeometry(.22, 6, 6), flame);
    f.position.set(x, y, z);
    group.add(f);
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 1.1, 5), mats.metal);
    stick.position.set(x, y - .7, z);
    group.add(stick);
  }

  // ---------- 天空 / 光 ----------
  scene.background = new THREE.Color(0x3a2618);
  scene.fog!.color.set(0x33231a);
  (scene.fog as THREE.Fog).near = 40;
  (scene.fog as THREE.Fog).far = 150;
  const hemi = new THREE.HemisphereLight(0xffe0b8, 0x3a2a18, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffca82, 2.1);
  sun.position.set(-40, 46, 62);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.far = 170;
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0x54453a, 1.25));

  const sp = (x: number, z: number, y = 0): Spot => ({ x, y, z });
  const human = [sp(-6, 24), sp(6, 24), sp(0, 18), sp(-18, 8), sp(18, 8), sp(-10, -12), sp(10, -12), sp(0, -22)];
  const ghost = [sp(-40, -40), sp(40, -40), sp(-40, 40), sp(40, 40), sp(0, 40)];
  return {
    name: '生化金字塔',
    group,
    humanSpawns: human,
    ghostSpawns: ghost,
    aSpawns: human.slice(0, 4),
    bSpawns: [sp(-24, 30), sp(24, 30), sp(-24, -30), sp(24, -30), sp(0, 36), sp(0, -36), sp(-34, 0), sp(34, 0)],
    supply: [sp(0, 0, topY), sp(0, -30, 0), sp(-30, 6, 0), sp(30, 0, EY + .4), sp(14, 20, 0)],
    heroSpots: [sp(0, 3, topY), sp(30, 6, EY + .4)],
    sun,
    torches,
    bounds: { minX: -44, maxX: 44, minZ: -44, maxZ: 44 }
  };
}
