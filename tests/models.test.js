import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { AnimationMixer, Vector3 } from "three";

for (const kind of ["scout", "warden", "wraith"]) {
  test(
    kind +
      " has one indexed surface with stable bounds and articulated back plates",
    async () => {
      const bytes = await readFile(
        new URL("../public/" + kind + ".glb", import.meta.url),
      );
      const asset = await new GLTFLoader().parseAsync(
        bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        ),
        "",
      );
      const models = [];
      asset.scene.traverse((node) => {
        if (node.isMesh) models.push(node);
      });
      assert.equal(models.length, 1);
      const [model] = models;
      const { geometry, skeleton } = model;
      assert.ok(model.isSkinnedMesh);
      for (const side of ["L", "R"]) {
        assert.ok(skeleton.getBoneByName(side + "Mantle"));
        if (kind === "wraith") assert.ok(skeleton.getBoneByName(side + "Horn"));
      }
      assert.ok(geometry.index.count <= 7000 * 3);
      assert.ok(bytes.length < 512 * 1024);
      const { skinWeight, skinIndex, color, position, normal } =
        geometry.attributes;
      assert.ok(skinWeight.normalized && color.normalized);
      const vector = new Vector3();
      for (let i = 0; i < position.count; i++) {
        assert.equal(skinWeight.getX(i), 1);
        assert.ok(skinIndex.getX(i) < skeleton.bones.length);
        assert.ok(
          Math.abs(vector.fromBufferAttribute(normal, i).length() - 1) < 0.005,
        );
      }
      const mixer = new AnimationMixer(asset.scene);
      for (const clip of asset.animations) {
        mixer.clipAction(clip).play();
        mixer.update(0.25);
        asset.scene.updateMatrixWorld(true);
        model.computeBoundingBox();
        assert.ok(Number.isFinite(model.boundingBox.min.y));
        assert.ok(model.boundingBox.getSize(vector).length() < 4);
        mixer.stopAllAction();
      }
    },
  );
}
