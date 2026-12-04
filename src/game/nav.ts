import * as THREE from 'three';
import type { World } from '../world/collide';

/** 粗网格导航：1.5m 格子 + 站立高度 + BFS 寻路，够幽灵和佣兵用 */
export class Nav {
  /** 0.75m：1.5m 时陡楼梯在一格内抬 1.7m，任何“跨步”参数都连不通 */
  readonly cell = 0.75;
  readonly n: number;
  readonly min: number;
  ground: Float32Array;
  blocked: Uint8Array;
  private prev: Int32Array;

  constructor(world: World, minX: number, maxX: number, minZ: number, maxZ: number) {
    const w = Math.max(maxX - minX, maxZ - minZ);
    this.n = Math.ceil(w / this.cell);
    this.min = Math.min(minX, minZ);
    const n = this.n;
    this.ground = new Float32Array(n * n).fill(0);
    this.blocked = new Uint8Array(n * n);
    this.prev = new Int32Array(n * n);

    // 每格按“格中心实际能站的高度”判定：
    // 候选 = 地面 0 + 覆盖该点的盒子顶面，取最低的、头顶 1.72m 有净空的那个。
    // （旧算法按“盒子与格子有重叠”取最高顶面，会把贴墙一圈格子抬到墙顶，
    //   台阶连不上，path() 直接返回 null，AI 就只会撞墙原地不动。）
    const cands: number[] = [];
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const i = z * n + x;
      const wx = this.min + (x + .5) * this.cell;
      const wz = this.min + (z + .5) * this.cell;
      cands.length = 0;
      cands.push(0);
      for (const b of world.boxes) {
        if (wx <= b.min.x || wx >= b.max.x || wz <= b.min.z || wz >= b.max.z) continue;
        const t = b.max.y;
        if (t < .25 || t > 20) continue;
        if (!cands.includes(t)) cands.push(t);
      }
      cands.sort((a, b) => a - b);
      let stand = -1;
      for (const c of cands) {
        // ignoreBelow：0.55m 以内的矮台阶（楼梯踢面）不算阻挡，否则台阶永远判不可站
        if (world.blocked(wx, c + .12, wz, .42, 1.72, c + .55)) continue;
        stand = c;
        break;
      }
      if (stand < 0) { this.blocked[i] = 1; this.ground[i] = 99; continue; }
      this.ground[i] = stand;
    }
  }

  idx(x: number, z: number) {
    const gx = Math.floor((x - this.min) / this.cell);
    const gz = Math.floor((z - this.min) / this.cell);
    if (gx < 0 || gz < 0 || gx >= this.n || gz >= this.n) return -1;
    return gz * this.n + gx;
  }

  walkable(i: number) {
    return i >= 0 && i < this.n * this.n && !this.blocked[i];
  }

  groundAt(x: number, z: number, fallback = 0) {
    const i = this.idx(x, z);
    return i >= 0 ? this.ground[i] : fallback;
  }

  /** 找最近的可行走格子中心（AI 被物理挤出格子时用） */
  nearestWalkable(x: number, z: number, maxRing = 4): THREE.Vector3 | null {
    const n = this.n;
    const gx = Math.floor((x - this.min) / this.cell), gz = Math.floor((z - this.min) / this.cell);
    let best = -1, bd = 1e9;
    for (let d = 0; d <= maxRing; d++) {
      for (let dz = -d; dz <= d; dz++) for (let dx = -d; dx <= d; dx++) {
        if (d > 0 && Math.abs(dx) !== d && Math.abs(dz) !== d) continue;   // 只扫外圈
        const cx = gx + dx, cz = gz + dz;
        if (cx < 0 || cz < 0 || cx >= n || cz >= n) continue;
        const i = cz * n + cx;
        if (!this.walkable(i)) continue;
        const dd = dx * dx + dz * dz;
        if (dd < bd) { bd = dd; best = i; }
      }
      if (best >= 0) break;
    }
    if (best < 0) return null;
    const bx = best % n, bz = (best / n) | 0;
    return new THREE.Vector3(this.min + (bx + .5) * this.cell, this.ground[best], this.min + (bz + .5) * this.cell);
  }

  /** BFS 最短路（返回格子序列）。step=允许自动爬上的高差（配合 mantle） */
  path(sx: number, sz: number, tx: number, tz: number, step = 1.05, maxNodes = 26000): THREE.Vector3[] | null {
    const n = this.n;
    let start = this.idx(sx, sz);
    // 起点常被物理推挤到墙体内的格子里，先挪到最近可行格，否则永远寻不到路
    if (!this.walkable(start)) {
      const alt = this.nearestWalkable(sx, sz, 3);
      if (!alt) return null;
      start = this.idx(alt.x, alt.z);
    }
    let goal = this.idx(tx, tz);
    if (!this.walkable(goal)) {
      const alt = this.nearestWalkable(tx, tz, 4);
      if (!alt) return null;
      goal = this.idx(alt.x, alt.z);
    }
    if (start === goal) return [];
    return this.bfs(start, goal, n, step, maxNodes);
  }

  private bfs(start: number, goal: number, n: number, step: number, maxNodes: number) {
    const q = new Int32Array(n * n);
    const seen = new Uint8Array(n * n);
    let head = 0, tail = 0;
    q[tail++] = start;
    seen[start] = 1;
    this.prev.fill(-1);
    this.prev[start] = start;
    let count = 0;
    const dirs = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1];
    while (head < tail) {
      const cur = q[head++];
      if (cur === goal) return this.unwind(goal, n);
      if (++count > maxNodes) break;
      const cx = cur % n, cz = (cur / n) | 0;
      const gy = this.ground[cur];
      for (const d of dirs) {
        const nx = cur + d;
        if (nx < 0 || nx >= n * n) continue;
        const ax = nx % n, az = (nx / n) | 0;
        if (Math.abs(ax - cx) > 1 || Math.abs(az - cz) > 1) continue;
        if (seen[nx] || !this.walkable(nx)) continue;
        const dy = this.ground[nx] - gy;
        if (dy > step) continue;          // 只能上台阶或往下走
        if (-dy > 3.2) continue;          // 太高的落差不要跳下去，否则掉进坑里爬不回战场
        if (d !== 1 && d !== -1 && d !== n && d !== -n) {
          // 斜穿要求两侧直角都可走，避免楔进墙角
          if (!this.walkable(cur + (ax > cx ? 1 : -1)) || !this.walkable(cur + (az > cz ? n : -n))) continue;
        }
        seen[nx] = 1;
        this.prev[nx] = cur;
        q[tail++] = nx;
      }
    }
    return null;
  }

  private unwind(goal: number, n: number) {
    const out: THREE.Vector3[] = [];
    let i = goal;
    let guard = 0;
    while (i !== this.prev[i] && guard++ < 4000) {
      const x = i % n, z = (i / n) | 0;
      out.push(new THREE.Vector3(this.min + (x + .5) * this.cell, this.ground[i], this.min + (z + .5) * this.cell));
      i = this.prev[i];
    }
    out.reverse();
    return out;
  }

  /** 视线检查 */
  los(world: World, a: THREE.Vector3, b: THREE.Vector3) {
    const d = b.clone().sub(a);
    const len = d.length();
    if (len < 0.01) return true;
    d.divideScalar(len);
    const hit = world.raycast(a.x, a.y, a.z, d.x, d.y, d.z, len - 0.2);
    return !hit;
  }
}
