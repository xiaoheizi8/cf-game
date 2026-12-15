import * as T from "three";
import { height, trace } from "./world.js";
import { styleFor } from "./melee.js";
import { hidden } from "./mutation.js";
// All streaks, ricochets, material shards and transformation sparks share a single draw call.
export function streaks(scene, game) {
  const count = game.opts.quality ? 760 : 260;
  const positions = new Float32Array(count * 6),
    colors = new Float32Array(count * 6),
    slots = Array.from({ length: count }, () => ({ end: 0 }));
  const geo = new T.BufferGeometry();
  for (const [key, array] of [
    ["position", positions],
    ["color", colors],
  ])
    geo.setAttribute(
      key,
      new T.BufferAttribute(array, 3).setUsage(T.DynamicDrawUsage),
    );
  const lines = new T.LineSegments(
    geo,
    new T.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  );
  lines.frustumCulled = false;
  scene.add(lines);
  const prev = new Map();
  const spark = new T.Color(0x79f5ff),
    cap = game.opts.quality ? 54 : 18;
  const marks = new T.InstancedMesh(
    new T.CircleGeometry(0.077, 9),
    new T.MeshBasicMaterial({ color: 0x130f21, side: T.DoubleSide }),
    cap,
  );
  marks.count = 0;
  marks.frustumCulled = false;
  scene.add(marks);
  const fakeWorld = {
    floors: [],
    solids: game.world ? [] : game.boxes.map((o) => ({ ...o, y: 0, h: 3.05 })),
  };
  const stamp = new T.Object3D();
  let cursor = 0;
  function localBeam(a, t) {
    const len = Math.min(62, game.gun.range),
      v = Math.tan(game.pitch),
      dx = Math.sin(a.yaw),
      dz = -Math.cos(a.yaw),
      y = height(a) + (a.crouch ? 1.08 : 1.5);
    const tip = {
      x: a.x + len * dx,
      y: height(a) + len * v,
      z: a.z + len * dz,
      crouch: a.crouch,
    };
    const point = {},
      o = trace(game.world || fakeWorld, a, tip, 0, point);
    const range = o ? Math.hypot(point.x - a.x, point.z - a.z) : len;
    const x = a.x + dx * 0.77 - dz * 0.19,
      z = a.z + dz * 0.77 + dx * 0.19;
    const total = Math.max(0.1, range - 0.77);
    spark.set(game.gun.color || 0x7bfeff);
    spawn(
      t,
      x,
      y - 0.08 + v * 0.77,
      z,
      dx * total + dz * 0.19,
      v * total + 0.08,
      dz * total - dx * 0.19,
      spark.clone(),
      0.096,
      true,
    );
    if (
      !o ||
      o.grade ||
      o.kind === "door" ||
      o.kind === "glass" ||
      o.kind === "lift" ||
      game.hit > t
    )
      return;
    const ax = Math.abs(Math.abs(point.x - o.x) - o.w / 2) < 0.0002;
    const az = Math.abs(Math.abs(point.z - o.z) - o.d / 2) < 0.0002;
    const ox = ax ? -Math.sign(dx) * 0.125 : 0,
      oz = az ? -Math.sign(dz) * 0.125 : 0;
    stamp.rotation.set(
      !ax && !az ? Math.PI * 0.5 : 0,
      ax ? Math.PI * 0.5 : 0,
      0,
    );
    stamp.position.set(
      point.x + ox,
      point.y + (ax || az ? 0 : -Math.sign(v) * 0.015),
      point.z + oz,
    );
    stamp.updateMatrix();
    marks.setMatrixAt(cursor++ % cap, stamp.matrix);
    marks.count = Math.min(cursor, cap);
    marks.instanceMatrix.needsUpdate = true;
    burst(
      t,
      stamp.position.x,
      stamp.position.y,
      stamp.position.z,
      game.gun.color || 0xffc463,
      10,
      0.84,
    );
  }
  let surfaceHit, lastFinish;
  let index = 0,
    last = 0,
    broken = 0;
  function spawn(t, x, y, z, u, v, w, rgb, life = 0.32, beam = false) {
    const f = slots[index++ % count];
    Object.assign(f, { x, y, z, u, v, w, rgb, life, beam, end: t + life });
  }
  function burst(t, x, y, z, color, n, force = 1) {
    const rgb = new T.Color(color);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28,
        p = (1 + Math.random() * 4) * force;
      spawn(
        t,
        x,
        y,
        z,
        Math.sin(a) * p,
        (Math.random() * 6 - 1) * force,
        Math.cos(a) * p,
        rgb,
        0.16 + Math.random() * 0.35,
      );
    }
  }
  return (t) => {
    marks.visible = lines.visible = !game.echo?.clip;
    if (!lines.visible) return;
    if (game.surfaceHit && game.surfaceHit !== surfaceHit) {
      const f = (surfaceHit = game.surfaceHit);
      if (game.opts.bladeFx !== 0)
        burst(
          t,
          f.x,
          f.y,
          f.z,
          f.material === "metal" ? 0xffba51 : 0xdecdb6,
          f.material === "metal" ? 26 : 12,
          0.56,
        );
    }
    for (const f of game.floaters || [])
      if (f.id > last) {
        last = f.id;
        const h = game.bladeHit;
        const blade =
          game.opts.bladeFx !== 0 && h?.id === game.gun.id && t - h.t < 0.1;
        if (blade && h.finisher && lastFinish !== h) {
          lastFinish = h;
          burst(t, f.x, f.y + 0.85, f.z, 0xffcc57, 48, 1.38);
          burst(t, f.x, f.y + 1.55, f.z, 0x57eaff, 34, 0.82);
        }
        const tint =
          blade && h.material === "shield"
            ? 0x88aaff
            : blade
              ? h.chain === 3 || h.heavy
                ? 0xffda78
                : styleFor(h.id, game.me)[5]
              : f.critical
                ? 0xff641e
                : 0x69fcff;
        burst(t, f.x, f.y + 1.4, f.z, tint, blade && h.heavy ? 31 : 20);
      }
    const w = game.world;
    if (w && broken !== w.broken) {
      for (const o of w.glass)
        if ((broken ^ w.broken) & (1 << o.index))
          burst(t, o.x, o.y + 1.45, o.z, 0x94efff, 52, 1.5);
      broken = w.broken;
    }
    for (const a of game.all) {
      const p = prev.get(a.id) || {};
      if (a.dead || hidden(game.me, a, t)) continue;
      const y = height(a) - (a.crouch ? 0.42 : 0);
      if (a === game.me && a.flash > t && a.flash !== p.flash && game.gun.cap)
        localBeam(a, t);
      if (
        (p.team !== undefined && a.team !== p.team) ||
        (a.awakening > t && a.awakening !== p.awake)
      )
        burst(t, a.x, y + 1, a.z, a.team ? 0xc2ff35 : 0x39fdff, 64, 1.6);
      if (a.hitUntil > t && a.hitUntil !== p.hit)
        burst(t, a.x, y + 1.45, a.z, a.armor ? 0x5dc9ff : 0xff9b42, 9);
      if (
        a.flash > t &&
        a.flash !== p.flash &&
        !(game.bio && a.team) &&
        !a.hunter &&
        !a.motion &&
        a !== game.me
      ) {
        const dx = Math.sin(a.yaw),
          dz = -Math.cos(a.yaw);
        spawn(
          t,
          a.x + dx,
          y + 1.35,
          a.z + dz,
          dx * 7,
          0,
          dz * 7,
          new T.Color(0xffbc58),
          0.11,
          true,
        );
      }
      if (a.burst > t && a.burst !== p.burst)
        burst(t, a.x, y + 1, a.z, 0xff7123, 51, 2);
      if (a.rush > t && (p.next || 0) < t) {
        burst(t, a.x, y + 0.32, a.z, 0xcdff51, 4, 0.5);
        p.next = t + 0.08;
      }
      Object.assign(p, {
        team: a.team,
        hit: a.hitUntil,
        flash: a.flash,
        awake: a.awakening,
        burst: a.burst,
      });
      prev.set(a.id, p);
    }
    let written = 0;
    for (const f of slots) {
      if (f.end <= t) continue;
      const left = (f.end - t) / f.life,
        age = f.life * (1 - left);
      for (let j = 0; j < 2; j++) {
        const dt = f.beam
          ? Math.min(1, 1 - left + j * 0.43)
          : Math.max(0, age - j * 0.041);
        const intensity = left * (j ? 0.35 : 2.6);
        positions[written] = f.x + dt * f.u;
        colors[written++] = f.rgb.r * intensity;
        positions[written] = f.y + dt * f.v - (f.beam ? 0 : dt * dt * 8);
        colors[written++] = f.rgb.g * intensity;
        positions[written] = f.z + dt * f.w;
        colors[written++] = f.rgb.b * intensity;
      }
    }
    geo.setDrawRange(0, written / 3);
    if (written)
      for (const attr of Object.values(geo.attributes)) attr.needsUpdate = true;
  };
}
