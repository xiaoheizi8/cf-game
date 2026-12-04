import * as THREE from 'three';
import type { World } from '../world/collide';

/** 粗网格导航：1.5m 格子 + 站立高度 + BFS 寻路，够幽灵和佣兵用 */
export class Nav {
  readonly cell = 1.5;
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

    // 每格取最高顶面作为站立高度
    for (const b of world.boxes) {
      if (b.max.y < 0.2) continue;
      const x0 = Math.max(0, Math.floor((b.min.x - this.min) / this.cell));
      const x1 = Math.min(n - 1, Math.floor((b.max.x - this.min) / this.cell));
      const z0 = Math.max(0, Math.floor((b.min.z - this.min) / this.cell));
      const z1 = Math.min(n - 1, Math.floor((b.max.z - this.min) / this.cell));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const i = z * n + x;
        if (b.max.y > this.ground[i]) this.ground[i] = b.max.y;
      }
    }

    // 站立空间检查：头顶 1.75m 内有实体即不可走
    const p = new THREE.Vector3();
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const i = z * n + x;
      const wx = this.min + (x + .5) * this.cell;
      const wz = this.min + (z + .5) * this.cell;
      const gy = this.ground[i];
      if (gy > 12) { this.blocked[i] = 1; continue; }
      p.set(wx, gy + 0.1, wz);
      if (world.blocked(p.x, p.y, p.z, 0.42, 1.72)) this.blocked[i] = 1;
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

  /** BFS 最短路（返回格子序列）。step=允许自动爬上的高差 */
  path(sx: number, sz: number, tx: number, tz: number, step = 0.55, maxNodes = 9000): THREE.Vector3[] | null {
    const n = this.n;
    const start = this.idx(sx, sz), goal = this.idx(tx, tz);
    if (!this.walkable(start)) return null;
    if (!this.walkable(goal)) {
      // 目标不可走时，找最近的可行走格子
      let best = -1, bd = 1e9;
      for (let d = 1; d <= 3 && best < 0; d++) {
        const gx = Math.floor((tx - this.min) / this.cell), gz = Math.floor((tz - this.min) / this.cell);
        for (let dz = -d; dz <= d && best < 0; dz++) for (let dx = -d; dx <= d && best < 0; dx++) {
          const x = gx + dx, z = gz + dz;
          if (x < 0 || z < 0 || x >= n || z >= n) continue;
          const i = z * n + x;
          if (!this.walkable(i)) continue;
          const dd = dx * dx + dz * dz;
          if (dd < bd) { bd = dd; best = i; }
        }
      }
      if (best < 0) return null;
      return this.bfs(start, best, n, step, maxNodes);
    }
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
        if (dy > step) continue; // 只能上台阶或往下走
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
