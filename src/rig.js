import { meleePose, paired, styleFor } from "./melee.js";
import { legPose } from "./stride.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import * as T from "three";

import { level } from "./mutation.js";

const assets = new Map(),
  loads = new Map();
export function preload() {
  const loader = new GLTFLoader();
  for (const id of ["scout", "wraith", "warden"]) {
    if (loads.has(id)) continue;
    loads.set(
      id,
      loader
        .loadAsync("./" + id + ".glb")
        .then((asset) => {
          assets.set(id, asset);
        })
        .catch(() => {
          loads.delete(id);
        }),
    );
  }
  return Promise.all(loads.values());
}
function attach(group, asset, a, infected) {
  const body = clone(asset.scene),
    mesh = body.getObjectByProperty("isSkinnedMesh", true);
  mesh.material = mesh.material.clone();
  const primary = new T.Color(
    infected
      ? [0xce89ff, 0x61ebff, 0xff6840, 0xffbf55, 0x46ff97, 0x9a93ff][
          a.strain ?? 0
        ]
      : a.hunter
        ? 0x4dffff
        : a.team
          ? 0xff5e50
          : [0xffa827, 0xff6627, 0x1eebff, 0xe987ff][a.skin || 0],
  );
  const tint = new T.Color(
    infected
      ? 0x9c82c5
      : a.hunter
        ? 0xf2f9ff
        : a.team
          ? 0xff685a
          : [0x72bcff, 0xffb068, 0x74e2ff, 0xd38dff][a.skin || 0],
  );
  if (a.carrier) primary.set(0xff4079);
  if (a.boss) primary.set(0xff432d);
  if (a.elite)
    primary.set(
      { mist: 0x48ffed, phantom: 0xe273ff, guard: 0xffc039, blaze: 0xff6234 }[
        a.elite
      ] ?? 0x41ffff,
    );
  if (a.trinket === 3 && !infected && !a.hunter) tint.set(0xc0f6eb);
  mesh.material.color.set(0xffffff);
  mesh.material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 panelCoord;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\npanelCoord=position;",
      );
    shader.uniforms.beacon = { value: primary };
    shader.uniforms.coat = { value: tint };
    shader.fragmentShader =
      "varying vec3 panelCoord; uniform vec3 beacon; uniform vec3 coat;\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
 #include <color_fragment>
 vec3 dye=vColor.rgb;
 float led=step(.902,max(dye.r,max(dye.g,dye.b)))*step(.84,max(dye.r,max(dye.g,dye.b))-min(dye.r,min(dye.g,dye.b)));
 float steelness=smoothstep(.012,.18,dye.b);
 diffuseColor.rgb=mix(diffuseColor.rgb*mix(vec3(1.),coat,.65*steelness),beacon*.65,led);
 `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `
 #include <roughnessmap_fragment>
 float seamDensity=1.-smoothstep(.001,.007,length(fwidth(panelCoord)));
 float knit=sin((panelCoord.x+panelCoord.y)*890.)*cos((panelCoord.y-panelCoord.z)*740.);
 float weave=knit*seamDensity*(1.-steelness)*(1.-led);
 diffuseColor.rgb*=1.+.18*weave;
 roughnessFactor=mix(.81,.29,steelness)+.07*weave;
 `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
 float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
 outgoingLight+=rim*(vec3(.045,.067,.111)+coat*.26)*(.37+steelness*.63);
 outgoingLight+=led*(beacon*1.32+vec3(.062));
 #include <opaque_fragment>
 `,
        );
  };
  mesh.castShadow = true;
  mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 2);
  const scale = infected ? 1 + (level(a) - 1) * 0.065 : a.hunter ? 1.06 : 1;
  if (infected) tint.lerp(primary, 0.4);
  body.scale.set(scale, 1, scale);
  const bones = Object.fromEntries(mesh.skeleton.bones.map((b) => [b.name, b]));
  const strain = a.strain ?? 0;
  for (const side of ["L", "R"]) {
    const arm = bones[side + "Arm"];
    if (infected) {
      const bulk = a.boss
        ? 1.45
        : a.carrier
          ? 1.28
          : [0.88, 1, 0.92, 1.35, 0.96, 1.14][strain];
      arm.scale.set(bulk, 1, bulk);
      // Keep both axes of the knee's bending plane at unit scale. Scaling
      // depth here would stretch the entire shin as the knee folds.
      bones[side + "Leg"].scale.x = Math.sqrt(bulk);
      const horn = bones[side + "Horn"];
      if (horn) {
        const size = a.carrier
          ? 1.44
          : a.elite
            ? 1.36
            : a.evo
              ? [1.25, 1.05, 0.78, 0.89, 1.22, 1.35][strain]
              : 0.68;
        horn.scale.set(size, size, size);
        horn.rotation.z =
          (side === "L" ? 1 : -1) *
          [0.17, 0.56, -0.17, 0.74, 0.08, 0.4][strain];
      }
      bones[side + "Mantle"]?.scale.setScalar(
        a.carrier || a.elite
          ? 1.3
          : a.boss
            ? 1.43
            : level(a) === 1
              ? 0.48
              : [0.88, 1.04, 0.7, 1.06, 0.83, 1.15][strain],
      );
    } else if (!a.hunter) {
      const strength = a.trinket === 3 ? 1.21 : 1;
      arm.scale.set(strength, 1, strength);
      bones[side + "Mantle"]?.scale.setScalar(strength);
    }
  }
  group.add(body);
  return { body, bones, mesh, primary, leftLeg: {}, rightLeg: {} };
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
  if (a.dead) state.down ??= gait.down ?? t;
  else state.down = null;
  if (a.dead && t - state.down > 0.72) {
    group.visible = false;
    return;
  }
  if (!near || !asset) {
    // The distant model shares body compression and leg direction without IK.
    const body = group.children[0];
    const lower =
      0.32 * gait.crouch + 0.12 * gait.landing + 0.12 * (gait.morph || 0);
    body.rotation.z = -0.14 * gait.side * gait.weight;
    body.rotation.x = -0.14 * gait.crouch + 0.12 * gait.hit;
    // This mesh is authored about ground level. Counter-translate the tilt
    // around its waist so the distant torso remains centred over the hips.
    body.position.set(
      0.89 * Math.sin(body.rotation.z),
      (group.children[3].visible ? 0.045 : 0) - lower,
      -0.89 * Math.sin(body.rotation.x),
    );
    const step = Math.cos(gait.phase * 2 * Math.PI) * gait.weight;
    for (let i = 1; i <= 2; i++) {
      const leg = group.children[i],
        side = i === 1 ? -1 : 1;
      leg.position.y = 0.89 - lower;
      leg.scale.y = 1 - lower / 0.89;
      leg.rotation.x =
        -side * step * 0.51 * gait.forward +
        gait.lift * (gait.lead === side ? 0.45 : -0.25);
      const lateral = gait.side * side > 0 ? Math.abs(step) : -side * step;
      leg.rotation.z = 0.22 * lateral * gait.side;
    }
  }
  if (!asset || (!near && !state.rig)) return;
  const rig = (state.rig ??= attach(group, asset, a, infected));
  for (let i = 0; i < 3; i++) group.children[i].visible = !near;
  rig.body.visible = near;
  if (!near) return;
  const b = rig.bones,
    phase = gait.phase * 2 * Math.PI;
  const side = gait.side * gait.speed,
    land = gait.landing,
    rise = gait.rise,
    air = gait.lift,
    pivot = gait.pivot;
  const hit = gait.hit,
    morph = gait.morph || 0,
    aw = a.awakening > t ? Math.sin((a.awakening - t) * 2.24) : 0;
  // Compress early in a transformation, then flare the shoulders as it settles.
  const flare = morph
    ? morph * Math.sin((Math.PI * 2 * (t - (gait.shift ?? t))) / 0.78)
    : 0;
  const fall = a.dead ? Math.min(1, Math.max(0, (t - state.down) * 2.05)) : 0;
  const down = fall * fall * (3 - 2 * fall);
  const stagger = (a.id % 2 ? 1 : -1) * hit;
  const brace = gait.brake || 0;
  const sprint = gait.sprint || 0;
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
  rig.rightSwing = rightPose;
  rig.leftSwing = leftPose;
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
  const breath =
    Math.sin(t * (infected ? 3.6 : 2.2) + a.id * 1.3) * (1 - move) * (1 - down);
  b.Spine.position.y = 0.13 + 0.005 * breath;
  const left = legPose(gait, -1, rig.leftLeg);
  b.Pelvis.position.y = T.MathUtils.lerp(left.pelvis, 0.202, down);
  b.Spine.position.z = -0.048 * brace + 0.063 * hit;
  if (infected) {
    const rank = level(a) - 1;
    const size = 1 + 0.076 * rank + (0.045 * Math.min(3, a.evo || 0)) / 3;
    rig.body.scale.set(
      size - 0.15 * morph,
      1 - 0.12 * morph,
      size + 0.08 * morph,
    );
    if (morph)
      rig.mesh.material.emissive.lerp(shine.set(0x8d45dd), morph * 0.47);
  }
  b.Pelvis.rotation.x = down * 1.54;
  // Let the hips follow a turn slightly later than the shoulders.
  b.Pelvis.rotation.y = (gait.turn + pivot * 0.23) * (1 - down);
  b.Pelvis.rotation.z =
    Math.sin(phase) * 0.037 * move * (1 - down) +
    0.26 * down * (a.id % 2 ? 1 : -1);
  b.Spine.rotation.set(
    (infected ? -0.155 - (gait.hunch || 0) : -0.02) -
      0.39 * morph -
      0.24 * flare -
      0.09 * rise -
      0.13 * gait.slope * move -
      0.078 * sprint +
      0.105 * brace -
      0.25 * (gait.crouch || 0) -
      move * gait.forward * 0.135 +
      hit * 0.24 +
      aw * 0.17 -
      0.18 * land,
    Math.sin(phase) * 0.095 * move * gait.forward +
      0.1 * gait.side * move -
      gait.turn * 0.84 -
      0.51 * pivot +
      stagger * 0.085,
    -0.039 * Math.max(-6, Math.min(6, side)) +
      0.02 * Math.sin(t * 3) +
      0.065 * pivot * move +
      stagger * 0.19 -
      0.22 * down,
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
  b.Head.rotation.z = -0.1 * stagger + 0.19 * down + side * 0.012;
  b.Head.rotation.y =
    (action ? -action.twist * 0.65 : 0) - gait.turn * 0.22 - 0.23 * pivot;
  b.Head.rotation.x =
    (infected ? 0.14 : 0.03) +
    0.17 * hit -
    0.28 * morph +
    0.15 * land +
    0.095 * rise +
    0.12 * brace +
    0.16 * (gait.crouch || 0) +
    (a.pitch || 0) * 0.34;
  if (a.hunter) {
    const rank = a.elite || a.hunts >= 4 ? 2 : a.hunts >= 2 ? 1 : 0;
    if (!a.elite) rig.primary.set([0x4dffff, 0xffc345, 0xff553e][rank]);
    rig.body.scale.x = 1.06 + 0.055 * rank;
  }
  for (const s of [-1, 1]) {
    const key = s < 0 ? "L" : "R",
      run = s * Math.sin(phase) * move;
    const mantle = b[key + "Mantle"];
    if (mantle) {
      if (a.hunter) {
        const tier = a.elite || a.hunts >= 4 ? 2 : a.hunts >= 2 ? 1 : 0;
        mantle.scale.setScalar(0.71 + tier * 0.155 + 0.1 * aw);
        mantle.rotation.set(
          0.18 + 0.07 * breath + move * 0.24,
          -s * (0.21 + 0.36 * move),
          s *
            (0.16 -
              tier * 0.115 +
              0.043 * breath -
              0.36 * aw -
              0.17 * (action?.hit || 0)),
        );
      } else if (infected) {
        const spread = [0.21, 0.53, 0.07, 0.68, 0.29, 0.47][a.strain ?? 0];
        mantle.rotation.set(
          0.12 + 0.12 * breath + 0.16 * move,
          spread * s,
          -s * (0.14 + 0.1 * breath + 0.48 * (action?.hit || 0)),
        );
      } else mantle.rotation.z = s * (0.036 * move + 0.017 * breath);
      mantle.rotation.x =
        (infected || a.hunter ? mantle.rotation.x : 0) +
        0.164 * air -
        0.21 * land -
        0.12 * hit;
      mantle.rotation.z += s * (0.18 * flare - 0.14 * air + 0.07 * land);
    }
    const leg = s < 0 ? left : legPose(gait, s, rig.rightLeg);
    b[key + "Leg"].rotation.set(
      leg.hip * (1 - down) + down * (s > 0 ? 0.15 : 0.04),
      0,
      leg.roll + 0.17 * s * down,
      "ZXY",
    );
    b[key + "Shin"].rotation.x =
      leg.knee * (1 - down) - down * (s > 0 ? 0.29 : 0.1);
    b[key + "Foot"].rotation.set(
      (leg.toe - leg.hip - leg.knee) * (1 - down),
      0,
      -leg.roll,
      "XYZ",
    );
    const pose = s === 1 ? rightPose : leftPose;
    b[key + "Palm"].rotation.set(
      infected
        ? -0.28 - 0.085 * breath + 0.38 * (pose?.hit || 0)
        : a.hunter
          ? 0.19
          : 0,
      0,
      s * (infected ? 0.24 : a.hunter ? 0.15 : 0),
    );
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
        (infected ? (a.carrier ? 0.81 : 0.48) : 0.44) +
          0.05 * breath -
          0.55 * run * gait.forward * (gait.armSwing || 1) +
          (action ? 0 : swing) * (infected || a.hunter ? 1.36 : 0.88),
        0,
        s *
          ((infected ? 0.34 : 0.12) +
            aw * 1.18 +
            0.56 * morph +
            0.43 * down +
            air * 0.34 +
            0.13 * land -
            0.22 * flare) -
          0.27 * run * gait.side,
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
    m.sweep(
      [
        [0, -0.024, 0.48, 0.118, 0.114],
        [0, -0.013, 0.292, 0.098, 0.094],
        [0, -0.008, 0.176, 0.092, 0.086],
        [0, -0.003, 0.079, 0.079, 0.074],
      ],
      0x182738,
    );
    for (let j = 0; j < 3; j++) {
      m.box(
        side * 0.081,
        0.027,
        0.219 + 0.064 * j,
        0.034,
        0.117,
        0.059,
        0x415976,
        0.12,
        0,
        -side * 0.37,
        0.008,
      );
      m.box(
        side * 0.083,
        0.079,
        0.235 + 0.064 * j,
        0.023,
        0.009,
        0.026,
        j === 0 ? 0x4efaff : 0x1a2639,
        0.12,
        0,
        -side * 0.37,
      );
    }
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
    m.sweep(
      [
        [-side * 0.042, 0.012, 0.019, 0.037, 0.042],
        [-side * 0.068, 0.036, -0.022, 0.033, 0.042],
        [-side * 0.064, 0.047, -0.069, 0.031, 0.032],
        [-side * 0.023, 0.048, -0.108, 0.023, 0.023],
      ],
      0x223343,
    );
    m.box(
      -side * 0.067,
      0.071,
      -0.051,
      0.043,
      0.022,
      0.053,
      0x53657a,
      0.13,
      side * 0.3,
      0,
      0.009,
    );
    for (let n = 0; n < 4; n++) {
      const x = (n - 1.5) * 0.033;
      m.box(
        x,
        -0.015,
        -0.138,
        0.029,
        0.075,
        0.039,
        0x1c2937,
        -0.36,
        0,
        0,
        0.01,
      );
      m.box(
        x,
        -0.042,
        -0.104,
        0.028,
        0.032,
        0.065,
        0x26384d,
        0.24,
        0,
        0,
        0.008,
      );
      m.box(x, 0.058, -0.077, 0.027, 0.041, 0.064, 0x42566d, 0.21, 0, 0, 0.008);
      m.box(x, 0.077, -0.084, 0.021, 0.008, 0.021, 0x142532);
    }
    m.box(0, 0.064, -0.019, 0.092, 0.029, 0.061, 0x17222d, 0.18, 0, 0, 0.012);
    m.box(0, 0.08, -0.019, 0.043, 0.008, 0.009, 0xf0b550, 0.18);
    for (const s of [-1, 1]) {
      for (let j = 0; j < 6; j++)
        m.box(
          0.039 * s,
          0.087,
          0.215 + 0.019 * j,
          0.005,
          0.004,
          0.012,
          0xc1ccd1,
          0,
          s * 0.25,
        );
      m.box(
        0.052 * s,
        0.052,
        -0.051,
        0.013,
        0.014,
        0.063,
        0x90a5bb,
        0.08,
        0,
        0,
        0.003,
      );
    }
    for (let j = 0; j < 4; j++)
      m.box((j - 1.5) * 0.033, 0.081, -0.082, 0.016, 0.004, 0.005, 0x63e8f6);
    const glove = m.build();
    glove.material.roughness = 0.48;
    pair.push(glove);
  }
  return pair;
}
