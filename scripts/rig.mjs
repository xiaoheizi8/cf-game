import { suit } from "./armor.mjs";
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
  const bones = [],
    parts = [],
    abs = new Map();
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
  const hips = suit(kind, bones, parts, bone);
  const geometry = mergeVertices(mergeGeometries(parts));
  for (const name of ["color", "skinWeight"]) {
    const old = geometry.getAttribute(name);
    geometry.setAttribute(
      name,
      new T.Uint8BufferAttribute(
        old.array.map((n) => Math.round(n * 255)),
        old.itemSize,
        true,
      ),
    );
  }
  console.log(
    kind,
    geometry.index.count / 3,
    geometry.attributes.position.count,
  );
  const mesh = new T.SkinnedMesh(
    geometry,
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
    for (const s of [-1, 1]) {
      const prefix = s < 0 ? "L" : "R";
      const open = kind === "scout" ? 0.04 : kind === "warden" ? 0.35 : 0.22;
      tracks.push(
        track(prefix + "Mantle", [
          0,
          open * (i === 6 ? 1.8 : i === 0 ? 0.14 : 1),
          0,
        ]),
      );
      if (kind === "wraith")
        tracks.push(track(prefix + "Horn", [0, i === 4 ? -0.18 : 0.024, 0]));
    }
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
