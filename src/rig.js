import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { meleePose, paired, styleFor } from "./melee.js";
import { legPose } from "./stride.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import * as T from "three";

import { level } from "./mutation.js";

const assets = new Map();
export function preload() {
  const loader = new GLTFLoader();
  for (const id of ["scout", "wraith", "warden"])
    if (!assets.has(id)) {
      assets.set(id, null);
      loader.load(
        "./" + id + ".glb",
        (asset) => assets.set(id, asset),
        undefined,
        () => assets.delete(id),
      );
    }
}
function attach(group, asset, a, infected) {
  const body = clone(asset.scene),
    mesh = body.getObjectByProperty("isSkinnedMesh", true);
  mesh.material = mesh.material.clone();
  const tint = infected
    ? [0xcc85fb, 0x58eaff, 0xff8054, 0xffc548, 0x62fc9e, 0x9e97ff][
        a.strain ?? 0
      ]
    : a.team
      ? 0xff6e61
      : a.hunter
        ? 0xffcd66
        : 0x76caff;
  mesh.material.color.set(tint).lerp(new T.Color(0xffffff), 0.24);
  if (a.skin && !infected && !a.hunter)
    mesh.material.color.lerp(
      new T.Color([0xffffff, 0xffac67, 0x61f7ff, 0xe78aff][a.skin]),
      0.67,
    );
  mesh.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `
      float neon = smoothstep(.55,.92,max(vColor.r,max(vColor.g,vColor.b))-min(vColor.r,min(vColor.g,vColor.b)));
      outgoingLight += neon * vColor.rgb * .68;
      #include <opaque_fragment>
    `,
    );
  };
  mesh.castShadow = true;
  mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 2);
  const scale = infected ? 1 + (level(a) - 1) * 0.09 : a.hunter ? 1.12 : 1;
  body.scale.set(scale, 1, scale);
  const bones = Object.fromEntries(mesh.skeleton.bones.map((b) => [b.name, b]));
  if (infected || a.hunter) {
    const crest = a.elite || a.hunter || a.carrier;
    const n = a.hunter ? 3 : ((a.strain ?? 0) % 3) + 1;
    const plates = [];
    for (let j = 0; j < n; j++) {
      const shape = new T.ConeGeometry(
        crest ? 0.079 : 0.055,
        (crest ? 0.37 : 0.2) + j * 0.045,
        4,
      );
      shape.rotateZ(-0.25 * (j - (n - 1) / 2));
      shape.rotateX(0.39 + (a.strain || 0) * 0.09);
      shape.translate((j - (n - 1) / 2) * 0.167, 0.5, 0.235);
      plates.push(shape);
    }
    const ornament = new T.Mesh(
      mergeGeometries(plates),
      new T.MeshBasicMaterial({ color: a.hunter ? 0xffda78 : tint }),
    );
    bones.Spine.add(ornament);
  }
  group.add(body);
  return { body, bones, mesh };
}
// Analytic two-link arm, in spine coordinates. Keep the elbow outside the torso.
const shine = new T.Color();
const downAxis = new T.Vector3(0, -1, 0),
  axis = new T.Vector3(),
  bend = new T.Vector3(),
  joint = new T.Vector3(),
  lower = new T.Vector3(),
  inverse = new T.Quaternion();
function reach(b, key, s, x, y, z) {
  const arm = b[key + "Arm"],
    fore = b[key + "Elbow"];
  axis.set(x, y, z).sub(arm.position);
  const length = T.MathUtils.clamp(axis.length(), 0.07, 0.578);
  axis.normalize();
  bend.set(s * 0.58, -1, 0.38);
  bend.addScaledVector(axis, -bend.dot(axis)).normalize();
  const along = (length * length + 0.3 * 0.3 - 0.28 * 0.28) / (2 * length);
  joint
    .copy(axis)
    .multiplyScalar(along)
    .addScaledVector(bend, Math.sqrt(Math.max(0, 0.09 - along * along)));
  lower.copy(axis).multiplyScalar(length).sub(joint).normalize();
  arm.quaternion.setFromUnitVectors(downAxis, joint.normalize());
  inverse.copy(arm.quaternion).invert();
  fore.quaternion.setFromUnitVectors(downAxis, lower.applyQuaternion(inverse));
}
// Drive the joints from authoritative displacement and event times, including remote players.
export function pose(group, a, t, infected, near, gait, prop) {
  const asset = assets.get(infected ? "wraith" : a.hunter ? "warden" : "scout");
  const state = group.userData;
  group.children[4].visible = !gait.air;
  if (a.dead) state.down ??= t;
  else state.down = null;
  if (a.dead && t - state.down > 0.72) {
    group.visible = false;
    return;
  }
  if (!near || !asset) {
    group.children[0].position.y -= 0.32 * (gait.crouch || 0);
  }
  if (!asset || (!near && !state.rig)) return;
  const rig = (state.rig ??= attach(group, asset, a, infected));
  for (let i = 0; i < 3; i++) group.children[i].visible = !near;
  rig.body.visible = near;
  if (!near) return;
  const b = rig.bones,
    phase = gait.phase * 2 * Math.PI;
  const side = gait.side * gait.speed,
    land = gait.landing;
  const hit = a.hitUntil > t ? 1 : 0,
    aw = a.awakening > t ? Math.sin((a.awakening - t) * 2.24) : 0;
  const down = a.dead ? Math.min(1, (t - state.down) * 2.5) : 0;
  const swing = Math.max(
    0,
    (a.smash - t) / 0.36 || 0,
    (a.slash - t) / 0.28 || 0,
    a.flash > t ? 0.55 : 0,
  );
  const move = gait.weight;
  const held = a.held ?? [0, 2, 1, 8][a.id % 4],
    armed = !infected && !a.hunter;
  const blade = infected ? -1 : a.hunter ? -2 : held;
  const melee = armed && !!styleFor(held),
    dual = paired(blade);
  const rightPose = meleePose(a, blade, t),
    leftPose = dual ? meleePose(a, blade, t, -1) : null;
  const action = rightPose || leftPose;
  const recoil = swing * 0.08;
  if (armed) {
    if (rig.held !== held) {
      rig.item?.removeFromParent();
      rig.left?.removeFromParent();
      rig.left = dual ? prop(held, -1) : null;
      if (rig.left) {
        b.Spine.add(rig.left);
        rig.left.scale.setScalar(0.9);
      }
      rig.item = prop(held, dual ? 1 : 0);
      rig.held = held;
      b.Spine.add(rig.item);
      rig.item.scale.setScalar(melee ? 0.9 : 0.74);
    }
    const hand = rig.item;
    if (!melee) {
      hand.position.set(0.12, 0.315, -0.304 + recoil);
      hand.rotation.set(recoil, -0.045, -0.034);
    }
  }
  rig.mesh.material.emissive.copy(group.children[0].material.emissive);
  const left = legPose(gait, -1);
  b.Pelvis.position.y = left.pelvis - 0.71 * down;
  b.Pelvis.rotation.x = down * 1.54;
  // Let the hips follow a turn slightly later than the shoulders.
  b.Pelvis.rotation.y = gait.turn * (1 - down);
  b.Pelvis.rotation.z = Math.sin(phase) * 0.037 * move * (1 - down);
  b.Spine.rotation.set(
    (infected ? (a.runner || a.strain === 2 ? -0.36 : -0.21) : -0.02) -
      0.25 * (gait.crouch || 0) -
      move * gait.forward * 0.135 +
      hit * 0.24 +
      aw * 0.17 -
      0.18 * land,
    Math.sin(phase) * 0.095 * move * gait.forward +
      0.1 * gait.side * move -
      gait.turn * 0.84,
    -0.039 * Math.max(-6, Math.min(6, side)) + 0.02 * Math.sin(t * 3),
  );
  if (!action && armed) b.Spine.rotation.x += (a.pitch || 0) * 0.42;
  if (action) {
    b.Spine.rotation.y += action.twist;
    b.Spine.rotation.x += 0.13 * action.prep - 0.17 * action.hit;
    if (!hit)
      rig.mesh.material.emissive.lerp(
        shine.set(action.tint),
        action.hit * 0.19 + action.prep * 0.12,
      );
  }
  b.Head.rotation.y = (action ? -action.twist * 0.65 : 0) - gait.turn * 0.22;
  b.Head.rotation.x =
    (infected ? 0.14 : 0.03) +
    0.16 * (gait.crouch || 0) +
    (a.pitch || 0) * 0.34;
  if (a.hunter) {
    const rank = a.elite || a.hunts >= 4 ? 2 : a.hunts >= 2 ? 1 : 0;
    rig.mesh.material.color.set(
      a.elite === "guard" ? 0xffcd66 : [0x8bf6ff, 0xfeda6f, 0xff866e][rank],
    );
    rig.body.scale.x = 1.12 + 0.08 * rank;
  }
  for (const s of [-1, 1]) {
    const key = s < 0 ? "L" : "R",
      run = s * Math.sin(phase) * move;
    const leg = s < 0 ? left : legPose(gait, s);
    b[key + "Leg"].rotation.set(leg.hip, 0, leg.roll, "ZXY");
    b[key + "Shin"].rotation.x = leg.knee;
    b[key + "Foot"].rotation.set(
      leg.toe - leg.hip - leg.knee,
      0,
      -leg.roll,
      "XYZ",
    );
    const pose = s === 1 ? rightPose : leftPose;
    if (melee && (s > 0 || dual)) {
      const x = s * 0.29 + (pose?.x || 0) * 0.78,
        y = 0.14 + (pose?.y || 0) * 1.38 - 0.04 * run,
        z = -0.255 + (pose?.z || 0) * 0.69;
      const item = s === 1 ? rig.item : rig.left;
      item.rotation.set(
        0.72 + (pose?.pitch || 0),
        s * 0.11 + (pose?.yaw || 0),
        -s * 0.46 + (pose?.roll || 0),
      );
      item.position.set(0, 0.02, -0.115).applyQuaternion(item.quaternion);
      item.position.x += x;
      item.position.y += y;
      item.position.z += z;
      reach(b, key, s, x, y, z);
    } else if (armed && !melee) {
      const support = s < 0 && ![3, 4, 9].includes(held);
      reach(
        b,
        key,
        s,
        support ? -0.008 : 0.116 + Math.min(0, s) * 0.09,
        support ? 0.235 : 0.205,
        support ? -0.395 + recoil : -0.295 + recoil,
      );
    } else {
      if (pose) {
        reach(
          b,
          key,
          s,
          s * 0.31 + pose.x * 0.77,
          0.12 + pose.y * 1.4,
          -0.305 + pose.z * 0.65,
        );
        continue;
      }
      b[key + "Arm"].rotation.set(
        (infected ? (a.carrier ? 0.88 : 0.56) : 0.44) -
          0.55 * run * gait.forward +
          (action ? 0 : swing) * (infected || a.hunter ? 1.36 : 0.88),
        0,
        s * (0.12 + aw * 1.18 + (gait.air ? 0.34 : 0)) - 0.27 * run * gait.side,
      );
      b[key + "Elbow"].rotation.set(infected ? 0.35 : 0.57, 0, 0);
    }
  }

  group.children[5].visible &&= !a.dead;
}

export function gloves(shape) {
  const pair = [];
  for (const side of [-1, 1]) {
    const m = shape();
    for (const s of [-1, 1]) {
      m.box(
        0.056 * s,
        0.066,
        0.23,
        0.018,
        0.025,
        0.209,
        0x172433,
        0,
        0,
        0,
        0.005,
      );
      m.box(0.056 * s, 0.08, 0.23, 0.009, 0.005, 0.175, 0x56edff);
    }
    m.tube(0, -0.01, 0.258, 0.084, 0.36, 0x182738, Math.PI / 2);
    m.tube(0, -0.01, 0.198, 0.088, 0.064, 0x273e51, Math.PI / 2);
    m.tube(0, -0.01, 0.139, 0.087, 0.011, 0x93a2aa, Math.PI / 2);
    m.box(0, 0.064, 0.226, 0.107, 0.04, 0.24, 0x334957, 0, 0, 0, 0.012);
    for (let i = 0; i < 4; i++)
      m.box(
        0,
        0.087,
        0.15 + i * 0.036,
        0.081,
        0.008,
        0.017,
        i === 0 ? 0xe4a347 : 0x1a2733,
      );
    m.tube(0, -0.004, 0.065, 0.082, 0.087, 0x526582, Math.PI / 2);
    m.tube(0, -0.004, 0.039, 0.084, 0.018, 0xff9b38, Math.PI / 2);
    m.ball(0, 0, -0.047, 0.077, 0.072, 0.103, 0x283448);
    for (let i = 0; i < 4; i++)
      m.ball((i - 1.5) * 0.033, 0.029, -0.12, 0.021, 0.043, 0.046, 0x435167);
    m.ball(-side * 0.057, 0.04, -0.044, 0.032, 0.035, 0.062, 0x283448);
    for (let n = 0; n < 4; n++) {
      const x = (n - 1.5) * 0.033;
      m.box(x, 0.058, -0.077, 0.027, 0.041, 0.064, 0x42566d, 0.21, 0, 0, 0.008);
      m.box(x, 0.077, -0.084, 0.021, 0.008, 0.021, 0x142532);
    }
    m.box(0, 0.064, -0.019, 0.092, 0.029, 0.061, 0x17222d, 0.18, 0, 0, 0.012);
    m.box(0, 0.08, -0.019, 0.043, 0.008, 0.009, 0xf0b550, 0.18);
    pair.push(m.build());
  }
  return pair;
}
