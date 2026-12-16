import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { advance, legPose } from "../src/stride.js";
import { pose, preload } from "../src/rig.js";

test("vertical travel drives tuck, reach and a single speed-dependent landing", () => {
  for (const fps of [30, 60, 120]) {
    const peaks = [];
    for (const height of [0.4, 2.6]) {
      const p = { x: 0, z: 0, yaw: 0 },
        g = advance({}, p, 0);
      let peak = 0,
        contacts = 0,
        knee = 0;
      for (let i = 1; i <= 2 * fps; i++) {
        const t = i / fps;
        const h = height * Math.max(0, 4 * t * (1 - t));
        if (fps === 30) p.jump = h;
        else {
          p.air = h > 0;
          p.y = h;
        }
        advance(g, p, 1 / fps);
        if (i === Math.round(0.2 * fps)) knee = legPose(g, g.lead).knee;
        if (i === Math.round(0.8 * fps))
          assert.ok(legPose(g, g.lead).knee > knee);
        if (g.contact === 2) {
          contacts++;
          assert.ok(g.landing > 0 && g.landing < 0.6);
        }
        peak = Math.max(peak, g.landing);
      }
      assert.equal(contacts, 1);
      assert.equal(g.landing, 0);
      peaks.push(peak);
    }
    assert.ok(peaks[1] > 0.95 && peaks[0] < 0.3);
  }
});

test("an elevator or a sharp stationary pivot does not invent footfalls", () => {
  const p = { x: 0, z: 0, yaw: 0, y: 0 },
    g = advance({}, p, 0);
  for (let i = 0; i < 60; i++) {
    p.y += 0.06;
    if (i === 12) p.yaw = 2.1;
    advance(g, p, 1 / 60);
    if (i === 14) assert.ok(g.pivot > 0.5);
    assert.equal(g.landing + g.lift + g.contact, 0);
  }
  assert.ok(g.pivot < 0.001);
});

test("crouch eases in and out and repeated impacts decay even if the same snapshot is drawn again", () => {
  const p = { x: 0, z: 0, yaw: 0, hp: 100, max: 100 },
    g = advance({}, p, 0);
  p.crouch = true;
  advance(g, p, 1 / 60);
  assert.ok(g.crouch > 0 && g.crouch < 0.15);
  for (let i = 0; i < 30; i++) advance(g, p, 1 / 60);
  assert.ok(g.crouch > 0.99);
  p.crouch = false;
  p.hp = 42;
  p.hitUntil = 1;
  advance(g, p, 1 / 60);
  assert.ok(g.hit > 0);
  for (let i = 0; i < 12; i++) {
    p.hitUntil += 0.03;
    advance(g, p, 0.03);
    assert.ok(g.hit > 0 && g.hit <= 1);
  }
  for (let i = 0; i < 60; i++) advance(g, p, 1 / 60);
  assert.equal(g.hit, 0);
  assert.ok(g.crouch < 0.001);
  p.z += 4;
  p.hitUntil = 4;
  advance(g, p, 1 / 60);
  assert.equal(g.hit, 0);
});

test("rigged boots stay grounded during a form change and separated on both strafes", async (t) => {
  t.mock.method(GLTFLoader.prototype, "loadAsync", async function (url) {
    const data = await readFile(new URL("../public/" + url, import.meta.url));
    return this.parseAsync(
      data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
      "",
    );
  });
  await preload();
  const prop = () => new Group();
  for (const profile of [
    { held: 0 },
    { hunter: true, held: -2 },
    { team: 1, held: -1, strain: 3 },
  ]) {
    const group = new Group();
    group.add(new Mesh(undefined, new MeshStandardMaterial()));
    for (let i = 0; i < 5; i++) group.add(new Group());
    const a = { id: 3, x: 0, z: 0, yaw: 0, ...profile },
      infected = !!a.team;
    const g = advance({}, a, 0, infected),
      l = new Vector3(),
      r = new Vector3();
    const draw = (time) => {
      pose(group, a, time, infected, true, g, prop);
      group.updateMatrixWorld(true);
      const { bones } = group.userData.rig;
      bones.LFoot.getWorldPosition(l);
      bones.RFoot.getWorldPosition(r);
      assert.ok(r.x - l.x > 0.2);
      assert.ok(Math.min(l.y, r.y) > 0.079);
    };
    for (let i = 0; i < 48; i++) {
      const t = i / 60;
      g.morph = Math.sin((Math.PI * i) / 47);
      g.shift = 0;
      draw(t);
      assert.ok(Math.max(l.y, r.y) < 0.115);
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 120; i++) {
        a.x += side / 12;
        advance(g, a, 1 / 60, infected);
        draw(1 + i / 60);
      }
    }
  }
});
