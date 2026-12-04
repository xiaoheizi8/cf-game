import * as THREE from 'three';

export interface ABox {
  min: THREE.Vector3;
  max: THREE.Vector3;
  /** solid=实体 wall=高墙 jump=可跳上 platform=平台 */
  tag: string;
}

export interface Hit {
  t: number;
  nx: number;
  ny: number;
  nz: number;
  box: ABox;
}

/** 纯 AABB 世界：碰撞解算 + 射线，够用且极快，不需要物理库 */
export class World {
  boxes: ABox[] = [];

  box(cx: number, cy: number, cz: number, w: number, h: number, d: number, tag = 'solid') {
    const b: ABox = {
      min: new THREE.Vector3(cx - w / 2, cy - h / 2, cz - d / 2),
      max: new THREE.Vector3(cx + w / 2, cy + h / 2, cz + d / 2),
      tag
    };
    this.boxes.push(b);
    return b;
  }

  /** 由 three 网格的世界包围盒生成碰撞盒 */
  fromObject(o: THREE.Object3D, tag = 'solid', pad = 0) {
    const bb = new THREE.Box3().setFromObject(o);
    const b: ABox = {
      min: bb.min.clone().addScaledVector(new THREE.Vector3(1, 1, 1), -pad),
      max: bb.max.clone().addScaledVector(new THREE.Vector3(1, 1, 1), pad),
      tag
    };
    this.boxes.push(b);
    return b;
  }

  /** 线段求交（slab 法）。返回最近命中 */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max = 100, out?: Hit): Hit | null {
    let best: Hit | null = null;
    for (const b of this.boxes) {
      let t0 = 0, t1 = max, axis = -1, sign = 1;
      const o = [ox, oy, oz], d = [dx, dy, dz];
      const lo = [b.min.x, b.min.y, b.min.z], hi = [b.max.x, b.max.y, b.max.z];
      let ok = true;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(d[i]) < 1e-8) {
          if (o[i] < lo[i] || o[i] > hi[i]) { ok = false; break; }
          continue;
        }
        const inv = 1 / d[i];
        let ta = (lo[i] - o[i]) * inv, tb = (hi[i] - o[i]) * inv, s = -1;
        if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; s = 1; }
        if (ta > t0) { t0 = ta; axis = i; sign = s; }
        if (tb < t1) t1 = tb;
        if (t0 > t1) { ok = false; break; }
      }
      if (!ok || t0 <= 0 || t0 > max) continue;
      if (!best || t0 < best.t) {
        const n = [0, 0, 0];
        if (axis >= 0) n[axis] = sign;
        best = { t: t0, nx: n[0], ny: n[1], nz: n[2], box: b };
      }
    }
    if (best && out) { out.t = best.t; out.nx = best.nx; out.ny = best.ny; out.nz = best.nz; out.box = best.box; return out; }
    return best;
  }

  /** 圆柱（半径 r，高 h，脚点 pos.y）是否与盒相交 */
  private hits(pos: THREE.Vector3, r: number, h: number, ignore: ABox | null, ignoreBelow = -1e9) {
    const x0 = pos.x - r, x1 = pos.x + r, z0 = pos.z - r, z1 = pos.z + r, y0 = pos.y, y1 = pos.y + h;
    for (const b of this.boxes) {
      if (b === ignore) continue;
      // 顶面低于 ignoreBelow 的是“踩得上去的矮台阶”，站立净空检查里当空气，
      // 否则楼梯永远会被上一级踢面判成不可站。
      if (b.max.y <= ignoreBelow) continue;
      if (b.max.x > x0 && b.min.x < x1 && b.max.z > z0 && b.min.z < z1 && b.max.y > y0 && b.min.y < y1) return b;
    }
    return null;
  }

  /**
   * 逐轴推进 + 上台阶。返回是否着地。
   * step=可自动爬上的高度（楼梯用一排 0.22m 的盒子即可自然可走）
   */
  move(pos: THREE.Vector3, delta: THREE.Vector3, r: number, h: number, step = 0.5, out?: { onGround: boolean; hitWall: boolean }) {
    const res = { onGround: false, hitWall: false };
    // 水平
    for (const ax of ['x', 'z'] as const) {
      const dv = delta[ax];
      if (!dv) continue;
      const old = pos[ax];
      pos[ax] += dv;
      let b = this.hits(pos, r, h, null);
      if (b) {
        // 尝试上台阶：把整体抬到盒子上面
        const top = b.max.y;
        if (top - pos.y <= step && top - pos.y > 0.001) {
          const oy = pos.y;
          pos.y = top + 0.001;
          if (this.hits(pos, r, h, null)) pos.y = oy;
          else b = null;
        }
        if (b) {
          pos[ax] = old;
          res.hitWall = true;
        }
      }
    }
    // 垂直
    pos.y += delta.y;
    let b = this.hits(pos, r, h, null);
    if (b) {
      if (delta.y <= 0) {
        pos.y = b.max.y;
        res.onGround = true;
        this.settle(pos, r, h);
      } else {
        pos.y = b.min.y - h - 0.001;
        delta.y = 0;
      }
    } else if (delta.y < -0.0001) {
      // 贴地检测：脚下 0.06m 内有盒子即算着地
      const feet = pos.y - 0.06;
      const test = new THREE.Vector3(pos.x, feet, pos.z);
      const bb = this.hits(test, r, 0.06, null);
      if (bb) { pos.y = bb.max.y; res.onGround = true; }
    }
    if (out) { out.onGround = res.onGround; out.hitWall = res.hitWall; }
    return res;
  }

  /** 抬升后若与侧墙重叠，水平退出 */
  private settle(pos: THREE.Vector3, r: number, h: number) {
    for (let i = 0; i < 4; i++) {
      const b = this.hits(pos, r, h, null);
      if (!b) return;
      const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
      const dx = pos.x - cx, dz = pos.z - cz;
      if (Math.abs(dx) / (b.max.x - b.min.x) > Math.abs(dz) / (b.max.z - b.min.z)) pos.x += dx >= 0 ? 0.02 : -0.02;
      else pos.z += dz >= 0 ? 0.02 : -0.02;
    }
  }

  /** 某点是否被实体覆盖（出生点校验） */
  blocked(x: number, y: number, z: number, r = 0.4, h = 1.7, ignoreBelow = -1e9) {
    return !!this.hits(new THREE.Vector3(x, y, z), r, h, null, ignoreBelow);
  }

  groundY(x: number, z: number, fromY: number, r = 0.3) {
    const hit = this.raycast(x, fromY, z, 0, -1, 0, fromY + 40);
    return hit ? hit.box.max.y : null;
  }
}
