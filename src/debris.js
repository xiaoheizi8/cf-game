import * as T from "three";
import { height } from "./world.js";

// Short bursts share a bounded particle pool and one draw. No per-frame
// physics integration: the same contact has the same arc at 30 and 120 Hz.
export function debris(scene, game) {
  const rich = !!game.opts.quality;
  const limit = rich ? 196 : 68;
  const shard = new T.BufferGeometry();
  shard.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [-0.6, -0.45, 0, 0.62, -0.3, 0, 0.17, 0.82, 0],
      3,
    ),
  );
  const mesh = new T.InstancedMesh(
    shard,
    new T.MeshBasicMaterial({
      side: T.DoubleSide,
      forceSinglePass: true,
      transparent: true,
      depthWrite: false,
      opacity: 0.82,
    }),
    limit,
  );
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count = 0;
  const dummy = new T.Object3D();
  const pool = Array.from({ length: limit }, () => ({
    end: -1,
    tint: new T.Color(),
  }));
  mesh.setColorAt(0, pool[0].tint);
  mesh.instanceColor.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);
  let cursor = 0,
    broken = game.world?.broken || 0,
    lastTime,
    replay;
  const colors = [0x52edac, 0xffc33d, 0x53ceff];
  const ready = game.drops.map((d) => d.ready);
  const dust = [
    0xcce6fa, 0xffb371, 0x6bfcd4, 0xf7ffff, 0xefaaff, 0xfcd8ac, 0xacc1d5,
    0x72c8ff, 0xf5faff, 0xffaa63,
  ][game.opts.map];
  let lastReward;
  function burst(p, t, n, type, color) {
    const pane = type === "pane",
      energy = type === "energy";
    for (let i = 0; i < n; i++) {
      const a = pool[cursor++ % limit];
      const theta = i * 2.39996;
      const f = i / n,
        k = (i * 0.6180339) % 1;
      const speed = pane ? 1.55 : energy ? 1.08 : 2.7;
      const start = height(p);
      a.t = t;
      a.floor = start;
      a.x = p.x + (pane ? (k - 0.5) * p.w : Math.cos(theta) * 0.25);
      a.z = p.z + (pane ? (f - 0.5) * p.d : Math.sin(theta) * 0.25);
      a.y =
        start +
        (pane ? 0.12 + f * (p.h - 0.22) : energy ? 0.15 + 0.91 * f : 0.06);
      a.vx = Math.cos(theta) * speed * (0.43 + k);
      a.vz = Math.sin(theta) * speed;
      a.vy = pane ? 1.4 * k : energy ? 1.25 + 2.4 * k : 0.7 + k * 1.6;
      a.gravity = energy ? 1.5 : 8;
      const vy = a.vy;
      a.landing =
        (vy + Math.sqrt(vy * vy + 4 * a.gravity * (a.y - start))) /
        (2 * a.gravity);
      a.life = (pane ? 0.8 : energy ? 0.62 : 0.29) * (0.76 + 0.48 * k);
      a.end = t + a.life;
      a.size = (pane ? 0.24 : energy ? 0.095 : 0.066) * (0.58 + k);
      a.aspect = energy ? 2.4 : pane ? 1.25 : 0.66;
      a.tint.setHex(i % 5 ? color : 0xffffff);
    }
  }
  return (units, gaits, t, clip, resolution) => {
    const mask = game.world?.broken || 0;
    const fresh =
      lastTime == null || t < lastTime || t - lastTime > 0.3 || replay !== clip;
    if (fresh) {
      for (const a of pool) a.end = -1;
    }
    const high = rich && resolution > 0.78;
    if (!clip && !fresh) {
      if (mask !== broken)
        for (const pane of game.world.glass)
          if ((mask & ~broken & (1 << pane.index)) !== 0)
            burst(pane, t, high ? 40 : 15, "pane", 0x9eefff);
      for (let i = 0; i < game.drops.length; i++) {
        const d = game.drops[i];
        if (d.ready > ready[i] && d.ready > t)
          burst(d, t, high ? 24 : 10, "energy", colors[d.type]);
      }
      if (game.relay?.claimed != null && game.relay.start !== lastReward) {
        lastReward = game.relay.start;
        burst(game.relay, t, high ? 44 : 20, "energy", 0x85ffe0);
      }
    }
    broken = mask;
    for (let i = 0; i < ready.length; i++) ready[i] = game.drops[i]?.ready;
    lastTime = t;
    replay = clip;
    let budget = high ? 5 : 2;
    for (const a of units) {
      if (!budget) break;
      const g = gaits.get(a.id);
      if (a.dead || !g) continue;
      if (g.shift === t && g.flareAt !== t) {
        burst(a, t, high ? 23 : 11, "energy", a.team ? 0xcf86ff : 0x5cefff);
        g.flareAt = t;
        budget--;
      } else if (g.contact === 2 && g.impactSpeed > 0.4) {
        burst(a, t, high ? 13 : 5, "dust", dust);
        budget--;
      }
    }
    let count = 0;
    for (const a of pool) {
      if (a.end <= t) continue;
      const age = t - a.t;
      const f = age / a.life;
      const after = age - a.landing;
      // Fragments lose lateral speed and make one low bounce on contact.
      const travel = age - Math.max(0, after) * 0.66;
      const y =
        after < 0
          ? a.y + (a.vy - a.gravity * age) * age
          : a.floor + Math.max(0.02, after * (1.33 - 8 * after));
      dummy.position.set(a.x + a.vx * travel, y, a.z + a.vz * travel);
      const size = a.size * (1 - f * f);
      dummy.scale.set(size, size * a.aspect, 1);
      dummy.rotation.set(
        after < 0 ? a.vx * 3 + age * 8 : 1.57,
        after < 0 ? a.vz + age * 4 : 0,
        a.vx + travel * 3,
      );
      dummy.updateMatrix();
      mesh.setMatrixAt(count, dummy.matrix);
      mesh.setColorAt(count++, a.tint);
    }
    mesh.visible = count > 0;
    mesh.count = count;
    if (count) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
  };
}
