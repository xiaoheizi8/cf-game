import test from "node:test";
import assert from "node:assert/strict";
import { Playback, FrameBudget } from "../src/playback.js";
import { advance } from "../src/stride.js";
import { bake } from "../src/bake.js";
import { Infection } from "../server/infection.js";

test("remote position, height and heading interpolate across the wrap at pi", () => {
  const stream = new Playback();
  stream.receive([{ id: 1, x: 0, z: 0, yaw: 3.13 }], 1, 0);
  const next = { id: 1, x: 0.32, z: 0, y: 0.16, yaw: -3.13 };
  stream.receive([next], 1.04, 0);
  stream.step(0.02);
  assert.ok(Math.abs(next.x - 0.16) < 1e-6);
  assert.ok(Math.abs(next.y - 0.08) < 1e-6);
  assert.ok(Math.abs(next.yaw - Math.PI) < 1e-6);
  stream.step(0.08);
  assert.equal(next.x, 0.32);
  assert.ok(Math.abs(Math.sin(next.yaw) - Math.sin(-3.13)) < 1e-6);
});
test("local movement has a bounded lead, stays under local look control, snaps at respawn", () => {
  const stream = new Playback();
  const push = (x, clock, extra = {}) => {
    const a = { id: 0, x, z: 4, yaw: 0, ...extra };
    stream.receive([a], clock, 0);
    a.yaw = 1.37;
    stream.step(0.05);
    assert.equal(a.yaw, 1.37);
    return a;
  };
  push(0, 0);
  push(0.3, 0.04);
  const moving = push(0.6, 0.08);
  assert.ok(moving.x > 0.6 && moving.x <= 0.76);
  assert.equal(push(0.6, 0.12).x, 0.6);
  assert.equal(push(12, 0.16).x, 12);
  assert.equal(push(12.3, 0.2, { team: 1 }).x, 12.3);
  assert.equal(push(12.8, 0.24, { team: 1, dead: 1 }).x, 12.8);
  assert.equal(push(11, 0.28).x, 11);
});
test("quality drops only for sustained slow frames and gradually recovers", () => {
  const budget = new FrameBudget();
  budget.sample(500);
  for (let i = 0; i < 45; i++) budget.sample(16.7);
  assert.equal(budget.scale, 1);
  for (let i = 0; i < 180; i++) budget.sample(39);
  assert.equal(budget.scale, 0.58);
  for (let i = 0; i < 60; i++) budget.sample(16);
  assert.equal(budget.scale, 0.58);
  for (let i = 0; i < 1800; i++) budget.sample(16);
  assert.equal(budget.scale, 1);
});
test("early snapshots carry unused motion across display frames", () => {
  const playback = new Playback();
  playback.receive([{ id: 1, x: 0, z: 0, yaw: 0 }], 0, 0);
  const one = { id: 1, x: 0.4, z: 0, yaw: 0 };
  playback.receive([one], 0.04, 0);
  playback.step(0.03);
  const two = { id: 1, x: 0.8, z: 0, yaw: 0 };
  playback.receive([two], 0.08, 0);
  playback.step(0.01);
  assert.ok(Math.abs(two.x - 0.4) < 1e-8);
  playback.step(0.04);
  assert.ok(Math.abs(two.x - 0.8) < 1e-8);
});
test("a stationary turn twists the torso then settles without footstep events", () => {
  const p = { x: 0, z: 0, yaw: 3.05 };
  const g = advance({}, p, 0);
  p.yaw = -3.04;
  advance(g, p, 0.02);
  assert.ok(g.turn > 0 && g.turn <= 0.32);
  for (let i = 0; i < 100; i++) advance(g, p, 0.02);
  assert.equal(g.contact, 0);
  assert.ok(g.turn < 1e-5);
});
test("box batching preserves rotated dimensions, normals and vertex ranges", () => {
  const mesh = bake(
    [
      [0, 2, 0, 4, 2, 1, 0x44ccff, 0, 0, Math.PI / 2],
      [3, 0, 0, 1, 1, 1, 0xffffff],
    ],
    [],
  );
  mesh.computeBoundingBox();
  assert.equal(mesh.index.count, 72);
  assert.equal(mesh.attributes.position.count, 48);
  assert.ok(Math.abs(mesh.boundingBox.min.x + 1) < 1e-6);
  assert.equal(mesh.boundingBox.max.y, 4);
  assert.ok(mesh.attributes.normal.getY(0) > 0.99);
  assert.ok(Math.max(...mesh.index.array) < 48);
  mesh.dispose();
});
test("a shared 32-player frame matches per-player snapshots and keeps private state separate", () => {
  const roster = new Map(
    Array.from({ length: 32 }, (_, id) => [
      id,
      { name: 'x"' + id, trinket: id % 4 },
    ]),
  );
  const room = new Infection(roster, 5, () => 0);
  for (let tick = 0; tick < 2; tick++) {
    room.step(0.02);
    for (const id of roster.keys()) {
      const data = JSON.parse(room.encode(id));
      const expected = JSON.parse(JSON.stringify(room.snapshot(id)));
      assert.deepEqual(data, expected);
      assert.deepEqual(
        data.units.filter((a) => a.trinket != null).map((a) => a.id),
        [id],
      );
    }
  }
});
