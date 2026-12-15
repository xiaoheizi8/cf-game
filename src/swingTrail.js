import * as T from "three";
import { bladeLengths } from "./melee.js";

const samples = 10,
  hands = 16;
const point = () => ({ tip: new T.Vector3(), base: new T.Vector3(), time: -1 });
function history() {
  return { ring: Array.from({ length: samples }, point), head: 0, count: 0 };
}

// One depth-tested mesh for all nearby swings. Read the final pose after IK
// so the ribbon also follows turning, strafing, crouching and aerial motion.
export function swingTrail(scene, fx) {
  if (!fx) return null;
  const geo = new T.BufferGeometry();
  const capacity = (samples - 1) * 6 * hands;
  const attr = (n) =>
    new T.BufferAttribute(new Float32Array(capacity * n), n).setUsage(
      T.DynamicDrawUsage,
    );
  const position = attr(3),
    color = attr(4),
    tint = new T.Color();
  geo.setAttribute("position", position);
  geo.setAttribute("color", color);
  const mesh = new T.Mesh(
    geo,
    new T.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
      forceSinglePass: true,
    }),
  );
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);
  let n = 0,
    used = 0,
    frame = 0;
  function vertex(v, alpha) {
    position.setXYZ(n, v.x, v.y, v.z);
    color.setXYZW(n++, tint.r, tint.g, tint.b, alpha);
  }
  function sample(rig, gait, m, t, left, limit) {
    const swing = left ? rig.leftSwing : rig.rightSwing;
    if (!swing || used >= limit) return;
    const node =
      m.id < 0
        ? rig.bones[left ? "LPalm" : "RPalm"]
        : left
          ? rig.left
          : rig.item;
    if (!node) return;
    used++;
    const key = left ? "arcL" : "arcR";
    const h = (gait[key] ??= history());
    const previous = h.ring[h.head];
    const continued = h.wind && !m.wind && m.heavy && m.side === h.side;
    if (
      h.frame !== frame - 1 ||
      h.id !== m.id ||
      (!continued && h.start !== m.start) ||
      t < previous.time ||
      t - previous.time > 0.1
    )
      h.count = 0;
    h.frame = frame;
    h.start = m.start;
    h.id = m.id;
    h.side = m.side;
    h.wind = m.wind;
    if (!h.count || t !== previous.time) {
      h.head = (h.head + 1) % samples;
      h.count = Math.min(samples, h.count + 1);
    }
    const p = h.ring[h.head];
    p.time = t;
    node.updateWorldMatrix(true, false);
    const length = bladeLengths[m.id];
    if (m.id < 0) {
      p.base.set(0, -0.09, -0.02);
      p.tip.set(0, -length, -0.14);
    } else {
      p.base.set(0, 0, -length * 0.38);
      p.tip.set(0, 0, -length);
    }
    p.tip.applyMatrix4(node.matrixWorld);
    p.base.applyMatrix4(node.matrixWorld);
    if (previous !== p && previous.base.distanceToSquared(p.base) > 2.25)
      h.count = 1;
    if (!swing.trail) return;
    tint.setHex(swing.tint);
    const life = swing.heavy || swing.finisher ? 0.135 : 0.095;
    const strength = swing.trail * (fx === 2 ? 0.95 : 0.62);
    let a = p,
      alpha = strength;
    for (let i = 1; i < h.count; i++) {
      const b = h.ring[(h.head - i + samples) % samples];
      const fade = strength * Math.max(0, 1 - (t - b.time) / life);
      vertex(a.tip, alpha);
      vertex(a.base, 0);
      vertex(b.tip, fade);
      vertex(b.tip, fade);
      vertex(a.base, 0);
      vertex(b.base, 0);
      if (!fade) break;
      a = b;
      alpha = fade;
    }
  }
  return {
    begin() {
      frame++;
      n = used = 0;
    },
    add(rig, gait, a, t, limit = hands) {
      if (!rig?.body.visible || !a.motion || a.dead) return;
      limit = Math.min(limit, hands);
      sample(rig, gait, a.motion, t, false, limit);
      sample(rig, gait, a.motion, t, true, limit);
    },
    finish() {
      geo.setDrawRange(0, n);
      mesh.visible = n > 0;
      if (n) {
        position.needsUpdate = true;
        color.needsUpdate = true;
      }
    },
  };
}
