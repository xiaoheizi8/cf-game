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
  mesh.castShadow = true;
  mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 2);
  const scale = infected ? 1 + (level(a) - 1) * 0.09 : a.hunter ? 1.12 : 1;
  body.scale.set(scale, 1, scale);
  const bones = Object.fromEntries(mesh.skeleton.bones.map((b) => [b.name, b]));
  group.add(body);
  return { body, bones, mesh, step: 0, last: -1 };
}
// Drive the joints from authoritative displacement and event times, including remote players.
export function pose(group, a, t, infected, near) {
  const asset = assets.get(infected ? "wraith" : a.hunter ? "warden" : "scout");
  const state = group.userData;
  if (!asset) return;
  const rig = (state.rig ??= attach(group, asset, a, infected));
  for (let i = 0; i < 3; i++) group.children[i].visible = !near;
  rig.body.visible = near;
  if (a.dead) state.down ??= t;
  else state.down = null;
  if (a.dead && t - state.down > 0.72) {
    group.visible = false;
    return;
  }
  if (!near) return;
  const dt = Math.max(0.001, Math.min(0.12, t - rig.last));
  const b = rig.bones,
    phase = state.stride;
  const dx = a.x - (rig.x ?? a.x),
    dz = a.z - (rig.z ?? a.z);
  rig.x = a.x;
  rig.z = a.z;
  rig.last = t;
  const side = (dx * Math.cos(a.yaw) + dz * Math.sin(a.yaw)) / dt;
  rig.step +=
    (Math.min(1, (Math.hypot(dx, dz) / dt) * 0.3) - rig.step) *
    Math.min(1, dt * 13);
  const air = !!(a.air || a.jump);
  if (!air && rig.air) rig.landed = t;
  rig.air = air;
  const jump = air ? 1 : 0,
    land = Math.max(0, 1 - (t - (rig.landed ?? -2)) * 5);
  const hit = a.hitUntil > t ? 1 : 0,
    aw = a.awakening > t ? Math.sin((a.awakening - t) * 2.24) : 0;
  const down = a.dead ? Math.min(1, (t - state.down) * 2.5) : 0;
  const swing = Math.max(
    0,
    (a.smash - t) / 0.36 || 0,
    (a.slash - t) / 0.28 || 0,
    a.flash > t ? 0.55 : 0,
  );
  const move = rig.step;
  rig.mesh.material.emissive.copy(group.children[0].material.emissive);
  b.Pelvis.position.y =
    0.91 -
    0.77 * down -
    0.115 * land +
    0.055 * move * Math.abs(Math.sin(phase));
  b.Pelvis.rotation.x = down * 1.54;
  b.Spine.rotation.set(
    (infected ? -0.18 : -0.02) -
      move * 0.16 +
      hit * 0.24 +
      aw * 0.17 -
      0.18 * land,
    Math.sin(phase) * 0.12 * move,
    -0.039 * Math.max(-6, Math.min(6, side)) + 0.02 * Math.sin(t * 3),
  );
  b.Head.rotation.x = infected ? 0.14 : 0.03;
  if (a.hunter) {
    const rank = a.elite || a.hunts >= 4 ? 2 : a.hunts >= 2 ? 1 : 0;
    rig.mesh.material.color.set([0x8bf6ff, 0xfeda6f, 0xff866e][rank]);
    rig.body.scale.x = 1.12 + 0.08 * rank;
  }
  for (const s of [-1, 1]) {
    const key = s < 0 ? "L" : "R",
      run = s * Math.sin(phase) * move;
    b[key + "Leg"].rotation.set(
      0.64 * run + 0.56 * jump + 0.35 * land,
      0,
      0.084 * s + 0.1 * run,
    );
    b[key + "Shin"].rotation.x =
      -Math.max(0, -Math.cos(phase) * s * move) * 0.82 -
      0.82 * jump -
      0.55 * land;
    b[key + "Arm"].rotation.set(
      (infected ? 0.66 - 0.58 * run : a.hunter ? 0.37 - 0.45 * run : 1.08) +
        swing * (infected || a.hunter ? 1.36 : 0.16),
      0,
      s * (0.11 + aw * 1.18 + 0.35 * jump),
    );
    b[key + "Elbow"].rotation.x = infected ? 0.29 : a.hunter ? 0.51 : 0.52;
  }
  group.children[4].visible = !air;
  group.children[5].visible &&= !a.dead;
}

export function gloves(shape) {
  const pair = [];
  for (const side of [-1, 1]) {
    const m = shape();
    m.ball(0, -0.01, 0.16, 0.082, 0.084, 0.19, 0x192737);
    m.tube(0, -0.004, 0.065, 0.082, 0.087, 0x526582, Math.PI / 2);
    m.tube(0, -0.004, 0.039, 0.084, 0.018, 0xff9b38, Math.PI / 2);
    m.ball(0, 0, -0.047, 0.077, 0.072, 0.103, 0x283448);
    for (let i = 0; i < 4; i++)
      m.ball((i - 1.5) * 0.033, 0.029, -0.12, 0.021, 0.043, 0.046, 0x435167);
    m.ball(-side * 0.057, 0.04, -0.044, 0.032, 0.035, 0.062, 0x283448);
    pair.push(m.build());
  }
  return pair;
}
