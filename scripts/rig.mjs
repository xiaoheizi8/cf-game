import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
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
      form === 1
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
  part(spine, dark, 0, 1.28, 0, 0.62, 0.75, 0.41, 0, 1);
  part(spine, plate, 0, 1.38, -0.07, 0.68, 0.47, 0.39, 0, 1);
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
  part(head, dark, 0, 1.705, 0, 0.43, 0.52, 0.46, 0, 1);
  part(head, plate, 0, 1.805, 0, 0.455, 0.39, 0.494, 0, 1);
  part(head, dark, 0, 1.746, -0.146, 0.337, 0.118, 0.14);
  part(head, visor, 0, 1.74, -0.22, 0.311, 0.055, 0.028);
  part(head, rim, 0, 1.613, -0.17, 0.172, 0.15, 0.106, 0, 1);
  for (const s of [-1, 1]) {
    const x = 0.155 * s,
      k = 0.34 * s,
      N = s < 0 ? "L" : "R";
    part(head, plate, s * 0.17, 1.68, -0.03, 0.085, 0.209, 0.19, s * 0.19, 1);
    part(spine, rim, x, 1.42, -0.19, 0.192, 0.055, 0.063, 0.32 * s);
    const arm = bone(N + "Arm", spine, k, 1.45, 0),
      elbow = bone(N + "Elbow", arm, k, 1.15, 0),
      palm = bone(N + "Palm", elbow, k, 0.87, 0);
    part(arm, dark, k, 1.3, 0, 0.177, 0.37, 0.185, 0, 2);
    part(arm, plate, k, 1.435, 0, 0.293, 0.277, 0.34, -s * 0.28, 1);
    part(arm, visor, k, 1.426, -0.129, 0.118, 0.048, 0.034);
    part(elbow, plate, k, 1.013, 0, 0.192, 0.308, 0.2, Math.PI, 2);
    part(elbow, rim, k, 0.927, 0, 0.177, 0.058, 0.174);
    part(palm, dark, k, 0.84, 0, 0.169, 0.21, 0.19, 0, 1);
    const leg = bone(N + "Leg", hips, x, 0.89, 0),
      shin = bone(N + "Shin", leg, x, 0.49, 0),
      foot = bone(N + "Foot", shin, x, 0.109, 0);
    part(leg, dark, x, 0.694, 0, 0.24, 0.44, 0.279, Math.PI, 2);
    part(leg, plate, x + s * 0.095, 0.73, 0.015, 0.106, 0.216, 0.21);
    part(shin, plate, x, 0.33, 0, 0.211, 0.39, 0.23, Math.PI, 2);
    part(shin, dark, x, 0.488, -0.104, 0.234, 0.226, 0.137, 0, 1);
    part(shin, rim, x, 0.42, -0.11, 0.146, 0.03, 0.021);
    part(foot, dark, x, 0.088, -0.044, 0.202, 0.174, 0.328);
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
      if (elite) part(palm, visor, k, 0.84, -0.32, 0.049, 0.121, 0.796);
    } else if (s === 1) {
      part(palm, dark, k, 0.66, -0.08, 0.178, 0.66, 0.173);
      part(palm, visor, k, 0.55, -0.17, 0.046, 0.36, 0.019);
    }
  }
  const mesh = new T.SkinnedMesh(
    mergeGeometries(parts),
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
