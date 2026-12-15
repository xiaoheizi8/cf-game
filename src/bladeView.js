import { bladeTime } from "./stage.js";
import * as T from "three";
import { meleePose, paired } from "./melee.js";

function place(obj, id, side, pose, offset, bob, sway) {
  const twin = paired(id);
  const long = [6, 10, 15, 16].includes(id);
  obj.position.set(
    ((twin ? 0.285 : long ? 0.355 : 0.275) * side + (pose?.x || 0)) * offset +
      sway,
    (twin ? -0.265 : -0.24) + bob + (pose?.y || 0),
    (long ? -0.705 : twin ? -0.55 : -0.48) + (pose?.z || 0),
  );
  obj.rotation.set(
    (twin ? 0.49 : 0.74) + (pose?.pitch || 0),
    (twin ? 0.14 : 0.34) * side + (pose?.yaw || 0),
    (twin ? -0.22 : -0.54) * side + (pose?.roll || 0),
  );
}

// Replay the arc at equally spaced times, even on low frame-rate devices.
export function bladeView(scene, side, fx) {
  const n = 14,
    geometry = new T.BufferGeometry(),
    pos = new T.BufferAttribute(new Float32Array((n + 1) * 6), 3),
    colors = new T.BufferAttribute(new Float32Array((n + 1) * 6), 3),
    indices = [];
  for (let i = 0; i < n; i++) {
    const k = i * 2;
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  geometry.setIndex(indices);
  geometry.setAttribute("position", pos);
  geometry.setAttribute("color", colors);
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const ribbon = new T.Mesh(geometry, material);
  ribbon.frustumCulled = false;
  ribbon.visible = false;
  scene.add(ribbon);
  const motes = new T.InstancedMesh(
    new T.OctahedronGeometry(0.006),
    new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
    fx === 2 ? 24 : 12,
  );
  motes.frustumCulled = false;
  motes.visible = false;
  scene.add(motes);
  const sample = new T.Object3D(),
    point = new T.Vector3();
  return (model, w, p, t, offset, bob, sway, drawIn, impact) => {
    ribbon.visible = motes.visible = false;
    if (!model) return;
    const clock = t;
    if (fx) t = bladeTime(t, p.motion, impact);
    const pose = meleePose(p, w.id, t, side);
    place(model, w.id, side, pose, offset, bob, sway);
    if (fx && pose && impact?.id === w.id && impact.t >= p.motion.start) {
      const kick = Math.max(0, 1 - Math.abs(clock - impact.t) / 0.105) ** 2;
      model.position.z += kick * (impact.heavy ? 0.062 : 0.034);
      model.rotation.z += side * kick * 0.075;
    }
    model.position.y -= drawIn * 0.21;
    model.rotation.z += side * drawIn * 0.55;
    model.material.emissive
      .set(pose?.tint ?? w.color)
      .multiplyScalar(
        0.035 + 0.26 * (pose?.prep || 0) + 0.35 * (pose?.hit || 0),
      );
    if (fx && pose?.prep > 0 && drawIn < 0.25) {
      motes.visible = true;
      motes.material.color.set(pose.tint);
      motes.material.opacity = pose.prep * 0.9;
      motes.position.copy(model.position);
      motes.quaternion.copy(model.quaternion);
      for (let i = 0; i < motes.count; i++) {
        const a = t * 7 + i * 2.4,
          r = (t * 2.7 + i * 0.618) % 1,
          d = 0.018 + 0.133 * (1 - r);
        sample.position.set(d * Math.cos(a), d * Math.sin(a), -0.12 - 0.27 * r);
        sample.scale.setScalar(0.65 + r);
        sample.scale.z *= 2;
        sample.updateMatrix();
        motes.setMatrixAt(i, sample.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;
      sample.scale.setScalar(1);
    }
    if (!fx || !pose?.trail || drawIn > 0.25) return;
    ribbon.visible = true;
    material.color.set(pose.tint);
    material.opacity = pose.trail * (fx === 2 ? 1 : 0.65);
    const length = {
      5: 0.46,
      6: 0.81,
      7: 0.4,
      10: 0.44,
      14: 0.57,
      15: 0.94,
      16: 0.75,
      17: 0.18,
      "-1": 0.47,
      "-2": 0.69,
    }[w.id];
    // Sample through the wind-up boundary so the first frame of a heavy
    // impact already has a continuous arc.
    const m = p.motion;
    const span = Math.min(
      t - m.start + (m.windup || 0),
      m.duration * 0.33,
      0.19,
    );
    const previous =
      t - span < m.start
        ? {
            ...p,
            motion: {
              ...m,
              wind: true,
              start: m.start - m.windup,
              duration: m.windup,
            },
          }
        : p;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      place(
        sample,
        w.id,
        side,
        meleePose(
          t - u * span < m.start ? previous : p,
          w.id,
          t - u * span,
          side,
        ),
        offset,
        bob,
        sway,
      );
      for (let j = 0; j < 2; j++) {
        const k = i * 2 + j,
          width = Math.min(
            length * 0.93,
            (pose.heavy ? 0.36 : 0.25) * (fx === 2 ? 1.35 : 1),
          );
        point
          .set(0, 0, -length + j * width * (1 - u))
          .applyQuaternion(sample.quaternion)
          .add(sample.position);
        pos.setXYZ(k, point.x, point.y, point.z);
        const glow = (j ? 0.04 : 1.6) * (1 - u) ** 1.5;
        colors.setXYZ(k, glow, glow, glow);
      }
    }
    pos.needsUpdate = colors.needsUpdate = true;
  };
}
