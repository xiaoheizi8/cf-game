import test from "node:test";
import assert from "node:assert/strict";
import { Match, initial, gear } from "../src/game.js";
import {
  createWorld,
  trace,
  breakPane,
  updateWorld,
  fall,
  walk,
  liftAt,
} from "../src/world.js";
import { Infection, validKit } from "../server/infection.js";
import { stats, stage } from "../src/balance.js";
import { defaults } from "../src/rules.js";
import { readFileSync } from "node:fs";

for (const [id, x, z, y] of [
  [5, 0, -14, 20],
  [6, 0, -13, 8],
  [7, 0, 14, 8],
  [8, -16, 0, 4],
  [8, 16, 0, 4],
  [8, 0, -7, 4],
  [9, -14, -3, 4],
  [9, 14, 9, 4],
  [9, 0, 5, 4],
])
  test(
    "walk a computed route to the roof on map " + id + " at " + x + "," + z,
    () => {
      const g = new Match({ ...initial, map: id }),
        p = g.me,
        end = { x, z, y };
      assert.ok(g.guide.path(p, end).length > 20);
      for (let i = 0; i < 1800; i++) {
        const b = g.guide(p, end);
        p.yaw = Math.atan2(b.x - p.x, p.z - b.z);
        g.clock += 0.02;
        updateWorld(g.world, g.clock, [p]);
        g.control(0.02, { z: b === p ? 0 : 1 });
      }
      assert.ok(Math.hypot(x - p.x, y - p.y, z - p.z) < 0.2);
      assert.ok(trace(g.world, p, { x, z, y: 0 }));
    },
  );
test("walk below a bridge and climb out at ground level", () => {
  const w = createWorld(5),
    p = { x: -22, z: 14.45, y: 0 };
  for (let i = 1; i <= 440; i++) {
    walk(w, p, 0.1, 0, i * 0.02, 30);
    fall(w, p, i * 0.02, 0.02, false);
    if (i === 220) {
      assert.equal(p.y, -4);
      assert.equal(trace(w, p, { ...p, y: 0 }).kind, "bridge");
    }
  }
  assert.ok(p.x > 21);
  assert.equal(p.y, 0);
});
test("launch pad, ceiling collision, elevator ride, impact panels and automatic door", () => {
  const w = createWorld(5);
  for (const [x, z, expect] of [
    [0, 6, 6],
    [0, -16, 1],
    [16, -13, 4],
  ]) {
    const p = { x, y: 0, z };
    let top = 0;
    for (let i = 1; i <= 200; i++) {
      fall(w, p, i * 0.02, 0.02, i === 1 && z === -16, 2);
      top = Math.max(top, p.y);
    }
    assert.equal(Math.floor(top), expect);
    if (z === -13) assert.equal(p.y, liftAt(4));
  }
  const shooter = { x: 0, y: 0, z: -25, yaw: Math.PI },
    b = { x: 0, z: -16 };
  assert.equal(trace(w, shooter, b).kind, "glass");
  assert.equal(breakPane(w, shooter, 0, 20), true);
  assert.equal(trace(w, shooter, b), null);
  const lab = createWorld(7),
    p = { x: 0, z: 17 },
    q = { x: 0, z: 14 };
  assert.equal(trace(lab, p, q).kind, "door");
  updateWorld(lab, 1, [p]);
  assert.equal(trace(lab, p, q), null);
  updateWorld(lab, 3, []);
  assert.equal(trace(lab, p, q).kind, "door");
});
const room = (profile = {}) =>
  new Infection(
    Array.from({ length: 16 }, (_, id) => [id, id ? {} : profile]),
    5,
    () => 0,
  );
test("height, broken glass, fifth pack and level differences propagate to clients", () => {
  const m = room(),
    p = m.units[1];
  Object.assign(p, { x: 0, z: -15, y: 4 });
  m.input(1, { pack: 4 });
  m.world.broken = 1;
  m.step(0.02);
  const s = m.snapshot(1);
  assert.equal(s.pack, 4);
  assert.equal(s.broken, 1);
  assert.equal(m.snapshot(0).units[1].y, 4);
  assert.ok(defaults.every(validKit));
  assert.equal(gear.length, 18);
  assert.ok(!validKit([13, 14, 15]));
});
test("full-size infection evolution, veteran armor and hunter milestones", () => {
  const m = room({ trinket: 3 }),
    [a, b, ...rest] = m.units;
  assert.equal(a.hp, 150);
  assert.deepEqual(stats(a), [150, 1.05, 1.1]);
  m.started = true;
  m.clock = 45;
  m.convert(a, true);
  assert.deepEqual(stats(a), [5000, 1.2, 1.4]);
  for (const [i, target] of rest.slice(0, 5).entries()) {
    m.damage(a, target, 200);
    if (i === 0) assert.equal(target.hp, 2500);
    assert.equal(
      stage(a),
      ["evolved", "evolved", "ascended", "ascended", "overlord"][i],
    );
  }
  assert.equal(a.hp, 15000);
  const s = m.players.get(1).sim;
  m.clock = s.clock = 99;
  assert.ok(s.transform());
  assert.equal(b.hp, 4000);
  for (const [i, v] of rest.slice(0, 4).entries()) {
    v.shield = 0;
    m.damage(b, v, 2000);
    assert.equal(b.max, [4000, 8000, 8000, 12000][i]);
  }
});
test("six distinct evolutions consume HP, obey cooldown and trigger their own effects", () => {
  for (let strain = 0; strain < 6; strain++) {
    const m = room({ strain }),
      [p, q] = m.units;
    m.started = true;
    m.clock = 23;
    m.convert(p, true);
    Object.assign(p, { x: 0, z: 25, yaw: 0 });
    Object.assign(q, { x: 1, z: 25 });
    const sim = m.players.get(0).sim;
    m.progress.cast(sim);
    m.progress.cast(sim);
    assert.equal(p.hp, 4500);
    assert.equal(p.specialAt, 39);
    assert.ok(
      [p.veil, m.progress.clouds.length, p.frenzy, p.armor, p.z < 23, q.slow][
        strain
      ],
    );
  }
});
test("three GLB characters have skins, named joints and motion clips", () => {
  for (const id of ["scout", "wraith", "warden"]) {
    const buf = readFileSync(
      new URL("../public/" + id + ".glb", import.meta.url),
    );
    assert.equal(buf.toString("ascii", 0, 4), "glTF");
    const model = JSON.parse(
      buf.toString("utf8", 20, 20 + buf.readUInt32LE(12)),
    );
    assert.ok(model.skins[0].joints.length >= 15);
    assert.equal(model.animations.length, 8);
  }
});
