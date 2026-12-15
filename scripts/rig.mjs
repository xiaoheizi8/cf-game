import * as T from "three";
import {
  mergeGeometries,
  mergeVertices,
} from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { writeFile } from "node:fs/promises";
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((r) => {
      this.result = r;
      this.onloadend?.();
    });
  }
};
for (const kind of ["scout", "wraith", "warden"]) {
  const ghost = kind === "wraith",
    elite = kind === "warden";
  const bones = [],
    parts = [],
    abs = new Map(),
    dark = 0x162636,
    visor = ghost ? 0xc2ff35 : elite ? 0x24fbff : 0xffae52,
    plate = ghost ? 0x4c6071 : elite ? 0xe1ecf8 : 0x70849d,
    rim = ghost ? 0x9dcc64 : elite ? 0xfebc66 : 0xb1c1ca;
  function bone(name, parent, x, y, z) {
    const b = new T.Bone();
    b.name = name;
    bones.push(b);
    const pos = new T.Vector3(x, y, z);
    abs.set(b, pos);
    b.position.copy(pos);
    if (parent) {
      parent.add(b);
      b.position.sub(abs.get(parent));
    }
    return b;
  }
  function part(b, c, x, y, z, w, h, d, rz = 0, form = 0) {
    let g =
      form === 4
        ? new T.IcosahedronGeometry(1, 1)
        : form === 1
          ? new T.IcosahedronGeometry(1, 0)
          : form === 2
            ? new T.CylinderGeometry(0.72, 1, 2, 8)
            : form === 3
              ? new T.ConeGeometry(1, 2, 5)
              : new T.BoxGeometry(2, 2, 2);
    if (g.index) g = g.toNonIndexed();
    g.scale(w / 2, h / 2, d / 2)
      .rotateZ(rz)
      .translate(x, y, z);
    const n = g.attributes.position.count,
      color = new T.Color(c),
      rgb = new T.Float32BufferAttribute(new Float32Array(n * 3), 3),
      idx = new T.Uint16BufferAttribute(new Uint16Array(n * 4), 4),
      weight = new T.Float32BufferAttribute(new Float32Array(n * 4), 4);
    for (let i = 0; i < n; i++) {
      rgb.setXYZ(i, color.r, color.g, color.b);
      idx.setX(i, bones.indexOf(b));
      weight.setX(i, 1);
    }
    g.setAttribute("color", rgb);
    g.setAttribute("skinIndex", idx);
    g.setAttribute("skinWeight", weight);
    parts.push(g);
  }
  const hips = bone("Pelvis", null, 0, 0.91, 0),
    spine = bone("Spine", hips, 0, 1.04, 0),
    head = bone("Head", spine, 0, 1.57, 0);
  part(hips, dark, 0, 0.93, 0, 0.5, 0.33, 0.32, 0, 1);
  part(hips, plate, 0, 1, 0, 0.47, 0.1, 0.33);
  part(spine, dark, 0, 1.28, 0, 0.59, 0.69, 0.38, 0, 4);
  part(spine, plate, 0, 1.38, -0.07, 0.615, 0.41, 0.37, 0, 4);
  part(spine, dark, 0, 1.38, 0.17, 0.39, 0.42, 0.19);
  part(spine, visor, 0, 1.38, -0.228, 0.145, 0.145, 0.052, 0.785);
  part(spine, visor, 0, 1.44, 0.27, 0.24, 0.053, 0.023);
  for (let i = 0; i < 3; i++)
    part(
      spine,
      plate,
      0,
      1.09 + i * 0.073,
      -0.14,
      0.32 + 0.026 * i,
      0.056,
      0.058,
    );
  part(head, dark, 0, 1.705, 0, 0.37, 0.46, 0.405, 0, 4);
  part(head, plate, 0, 1.805, 0, 0.405, 0.321, 0.45, 0, 4);
  part(head, dark, 0, 1.746, -0.146, 0.337, 0.118, 0.14);
  part(head, visor, 0, 1.74, -0.216, 0.27, ghost ? 0.018 : 0.053, 0.028);
  part(spine, dark, 0, 1.562, 0, 0.245, 0.183, 0.245, 0, 2);
  part(head, plate, 0, 1.817, -0.18, 0.34, 0.043, 0.143, 0, 4);
  for (const side of [-1, 1]) {
    part(
      spine,
      plate,
      0.212 * side,
      1.382,
      0.204,
      0.122,
      0.39,
      0.167,
      -0.17 * side,
      1,
    );
    part(
      spine,
      visor,
      0.212 * side,
      1.39,
      0.294,
      0.042,
      0.29,
      0.015,
      -0.17 * side,
    );
    part(
      spine,
      rim,
      0.166 * side,
      1.46,
      -0.236,
      0.211,
      0.047,
      0.038,
      side * 0.46,
    );
    part(
      spine,
      visor,
      0.166 * side,
      1.445,
      -0.256,
      0.144,
      0.013,
      0.018,
      side * 0.46,
    );
    part(
      head,
      rim,
      0.158 * side,
      1.875,
      0.066,
      0.063,
      ghost ? 0.38 : 0.161,
      0.12,
      -side * 0.32,
      3,
    );
  }
  part(head, dark, 0, 1.604, -0.173, 0.203, 0.143, 0.11, 0, 4);
  part(hips, dark, 0, 0.992, 0, 0.489, 0.094, 0.352);
  part(hips, rim, 0, 0.996, -0.181, 0.098, 0.074, 0.024);
  for (let i = 0; i < 4; i++)
    part(spine, rim, 0, 1.255 + i * 0.047, 0.277, 0.165, 0.018, 0.014);
  if (ghost) {
    for (let i = -2; i <= 2; i++)
      part(
        head,
        0xeafbcb,
        i * 0.03,
        1.608,
        -0.222,
        0.023,
        0.077,
        0.026,
        Math.PI,
        3,
      );
    for (let i = 0; i < 4; i++)
      part(
        spine,
        visor,
        0,
        1.15 + i * 0.097,
        0.268,
        0.09,
        0.11,
        0.168,
        0.78,
        1,
      );
  } else if (elite) {
    part(head, visor, 0, 1.788, -0.224, 0.029, 0.138, 0.023);
    part(spine, 0xf2ffff, 0, 1.384, -0.265, 0.084, 0.084, 0.02, 0.785);
  }
  part(head, rim, 0, 1.613, -0.17, 0.172, 0.15, 0.106, 0, 1);
  for (const s of [-1, 1]) {
    const x = 0.155 * s,
      k = 0.34 * s,
      N = s < 0 ? "L" : "R";
    part(head, plate, s * 0.17, 1.68, -0.03, 0.085, 0.209, 0.19, s * 0.19, 1);
    part(spine, rim, x, 1.42, -0.213, 0.193, 0.04, 0.041, 0.32 * s);
    part(
      head,
      visor,
      s * 0.09,
      1.744,
      -0.226,
      0.144,
      0.032,
      0.023,
      s * (ghost ? 0.34 : 0.06),
    );
    part(head, rim, s * 0.179, 1.715, 0.008, 0.081, 0.159, 0.141, 0, 4);
    part(head, dark, s * 0.219, 1.713, 0.008, 0.024, 0.093, 0.091, 0, 4);
    part(head, visor, s * 0.223, 1.717, 0.006, 0.023, 0.034, 0.059);
    part(
      head,
      plate,
      s * 0.106,
      1.642,
      -0.17,
      0.104,
      0.134,
      0.098,
      -s * 0.46,
      1,
    );
    part(hips, plate, s * 0.223, 0.96, 0.026, 0.106, 0.16, 0.196);
    part(hips, dark, s * 0.23, 0.984, 0.039, 0.111, 0.066, 0.208);
    part(spine, dark, s * 0.168, 1.26, -0.196, 0.112, 0.138, 0.079);
    part(spine, visor, s * 0.168, 1.28, -0.24, 0.077, 0.014, 0.019);
    if (ghost) {
      part(
        head,
        plate,
        s * 0.165,
        1.904,
        0.026,
        0.121,
        0.372,
        0.118,
        -s * 0.38,
        3,
      );
      part(
        head,
        visor,
        s * 0.165,
        1.87,
        -0.015,
        0.044,
        0.207,
        0.056,
        -s * 0.38,
        3,
      );
    } else if (elite) {
      part(
        head,
        rim,
        s * 0.129,
        1.856,
        -0.035,
        0.07,
        0.266,
        0.134,
        -s * 0.31,
        3,
      );
    } else {
      part(spine, dark, s * 0.185, 1.473, -0.165, 0.072, 0.19, 0.077, s * 0.24);
      part(spine, plate, s * 0.148, 1.374, 0.229, 0.092, 0.304, 0.108);
      part(
        head,
        plate,
        s * 0.073,
        1.881,
        -0.012,
        0.034,
        0.095,
        0.291,
        s * 0.12,
        4,
      );
    }
    const arm = bone(N + "Arm", spine, k, 1.45, 0),
      elbow = bone(N + "Elbow", arm, k, 1.15, 0),
      palm = bone(N + "Palm", elbow, k, 0.87, 0);
    part(arm, dark, k, 1.3, 0, 0.177, 0.37, 0.185, 0, 2);
    part(arm, plate, k, 1.435, 0, 0.265, 0.244, 0.303, -s * 0.28, 4);
    part(arm, visor, k, 1.426, -0.129, 0.118, 0.048, 0.034);
    part(elbow, plate, k, 1.013, 0, 0.192, 0.308, 0.2, Math.PI, 2);
    part(elbow, rim, k, 0.927, 0, 0.177, 0.058, 0.174);
    part(arm, rim, k + s * 0.083, 1.391, 0, 0.093, 0.066, 0.243, s * 0.11, 4);
    part(elbow, dark, k, 1.15, 0, 0.188, 0.179, 0.184, 0, 4);
    part(elbow, dark, k, 0.977, 0, 0.194, 0.04, 0.2, 0, 2);
    part(palm, dark, k, 0.841, 0, 0.15, 0.176, 0.153, 0, 4);
    for (let i = -1; i <= 1; i++)
      part(
        palm,
        plate,
        k + s * 0.034,
        0.797,
        i * 0.039,
        0.063,
        0.071,
        0.038,
        0,
        1,
      );
    const leg = bone(N + "Leg", hips, x, 0.89, 0),
      shin = bone(N + "Shin", leg, x, 0.49, 0),
      foot = bone(N + "Foot", shin, x, 0.109, 0);
    part(leg, dark, x, 0.694, 0, 0.24, 0.44, 0.279, Math.PI, 2);
    part(leg, plate, x + s * 0.095, 0.73, 0.015, 0.106, 0.216, 0.21);
    part(shin, plate, x, 0.33, 0, 0.211, 0.39, 0.23, Math.PI, 2);
    part(shin, dark, x, 0.488, -0.104, 0.234, 0.226, 0.137, 0, 1);
    part(
      shin,
      visor,
      x + s * 0.082,
      0.325,
      -0.107,
      0.027,
      0.19,
      0.038,
      -0.12 * s,
    );
    part(elbow, visor, k + s * 0.08, 1.015, -0.049, 0.034, 0.145, 0.065);
    part(shin, rim, x, 0.42, -0.11, 0.146, 0.03, 0.021);
    part(shin, rim, x, 0.31, -0.101, 0.119, 0.163, 0.046, 0.12 * s, 1);
    part(leg, plate, x, 0.553, 0, 0.212, 0.041, 0.238, 0, 2);
    part(foot, dark, x, 0.11, 0, 0.19, 0.219, 0.223, 0, 4);
    part(foot, plate, x, 0.078, -0.114, 0.211, 0.126, 0.223, 0, 4);
    part(foot, dark, x, 0.028, -0.043, 0.205, 0.053, 0.329);
    part(foot, rim, x, 0.038, -0.209, 0.114, 0.019, 0.016);
    if (ghost || elite) {
      for (let i = 0; i < (elite ? 3 : 2); i++)
        part(
          spine,
          i % 2 ? visor : rim,
          s * (0.29 + i * 0.088),
          1.61 - i * 0.104,
          0.16,
          0.127,
          elite ? 0.77 : 0.55,
          0.151,
          -s * (0.49 + i * 0.31),
          3,
        );
      if (ghost)
        for (let i = -1; i <= 1; i++)
          part(
            palm,
            visor,
            k + i * 0.057,
            0.675,
            0,
            0.056,
            0.31,
            0.058,
            Math.PI,
            3,
          );
      if (elite) {
        part(palm, dark, k, 0.84, -0.086, 0.086, 0.28, 0.134);
        part(palm, rim, k, 0.84, -0.149, 0.094, 0.232, 0.043);
        for (let j = 0; j < 10; j++) {
          const z = -0.185 - j * 0.058,
            y = 0.84 + 0.0018 * j * j;
          part(palm, plate, k, y, z, 0.049, 0.142 - 0.01 * j, 0.079);
          part(palm, visor, k, y - 0.057 + 0.0039 * j, z, 0.054, 0.034, 0.083);
          part(palm, visor, k, y + 0.049 - 0.003 * j, z, 0.055, 0.012, 0.077);
        }
      }
    }
  }
  const geometry = mergeGeometries(parts);
  geometry.deleteAttribute("uv");
  const mesh = new T.SkinnedMesh(
    mergeVertices(geometry),
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.48,
      metalness: 0.35,
    }),
  );
  mesh.add(hips);
  mesh.name = kind;
  mesh.bind(new T.Skeleton(bones));
  const clips = [
    "idle",
    "run",
    "jump",
    "land",
    "strike",
    "stagger",
    "awaken",
    "down",
  ].map((name, i) => {
    const pose = [0.035, 0.22, 0.32, 0.44, 0.51, -0.32, -0.23, -1.46][i];
    function track(b, v) {
      return new T.QuaternionKeyframeTrack(
        b + ".quaternion",
        [0, 0.25, 0.5],
        v.flatMap((x) =>
          new T.Quaternion().setFromEuler(new T.Euler(x, 0, 0)).toArray(),
        ),
      );
    }
    const tracks = [
      track(i === 7 ? "Pelvis" : "Spine", [0, -pose, i === 7 ? -pose : 0]),
    ];
    if (i === 1)
      for (const s of [-1, 1])
        tracks.push(
          track(s < 0 ? "LLeg" : "RLeg", [s * 0.6, -s * 0.6, s * 0.6]),
        );
    if (i === 4) tracks.push(track("RArm", [0.4, 2, 0.4]));
    return new T.AnimationClip(name, 0.5, tracks);
  });
  const data = await new GLTFExporter().parseAsync(mesh, {
    binary: true,
    animations: clips,
  });
  await writeFile(
    new URL("../public/" + kind + ".glb", import.meta.url),
    new Uint8Array(data),
  );
  console.log(kind, data.byteLength);
}
