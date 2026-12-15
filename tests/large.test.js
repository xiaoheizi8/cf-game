import test from "node:test";
import assert from "node:assert/strict";
import { Infection } from "../server/infection.js";
import { fillRoster, spawnPoints } from "../server/director.js";
import { fields } from "../src/maps.js";
import { Match, initial, free, layout } from "../src/game.js";
import { heavyStats } from "../src/rules.js";
test("all 32 starting positions clear on every map", () => {
  for (const [map, { radius }] of fields.entries()) {
    const spawns = spawnPoints(radius);
    assert.equal(new Set(spawns.map((p) => p.x + "," + p.z)).size, 32);
    for (const p of spawns) assert.ok(free(p, layout(map), radius));
  }
});
for (const size of [16, 32])
  test("full lobby, no infected until exactly 20s, size " + size, () => {
    const m = new Infection(
      fillRoster(new Map([[0, { name: "P" }]]), size),
      0,
      () => 0,
    );
    const first = m.snapshot(0);
    assert.equal(first.units.length, size);
    m.input(0, { pack: 2, slot: 2, heavy: true, tap: true, skill: true });
    for (let j = 0; j < 999; j++) m.step(0.02);
    assert.equal(m.clock, 19.98);
    assert.equal(m.snapshot(0).pack, 2);
    assert.ok(
      m.units.every((a) => a.hp === 100 && !a.team && !a.armor && !a.k),
    );
    assert.ok(m.units.slice(1).some((p) => p.z !== m.spawns[p.id].z));
    assert.equal(m.snapshot(0).time, 100.02);
    m.step(0.02);
    assert.equal(m.units.filter((p) => p.carrier).length, size === 32 ? 6 : 1);
    assert.equal(m.snapshot(0).time, 100);
    assert.ok(
      m.units
        .filter((a) => a.team)
        .every(
          (p) =>
            p.hp === (size === 32 ? 4200 : 5000) + (p.trinket === 1 ? 1000 : 0),
        ),
    );
    m.input(0, { pack: 1 });
    assert.equal(m.snapshot(0).pack, 2);
    for (let j = 0; j < 5000 && m.winner == null; j++) m.step(0.02);
    assert.ok([0, 1].includes(m.winner));
    assert.ok(m.units.some((p) => p.k > 0));
  });
test("backpacks and charged strike with delayed impact, cancellation and recovery", () => {
  const m = new Match(initial);
  assert.equal(m.changePack(1), true);
  assert.deepEqual(
    m.kit.map((w) => w.id),
    [1, 4, 6],
  );
  m.switch(2);
  m.cool = 0;
  assert.ok(m.heavy());
  m.switch(1);
  assert.equal(m.charge, 0);
  m.switch(2);
  m.cool = 0;
  const b = m.all[4];
  Object.assign(b, { x: 0, z: 13, hp: 500 });
  const { damage, windup } = heavyStats(m.gun);
  assert.equal(m.heavy(), true);
  m.control(windup - 0.01, {});
  assert.equal(b.hp, 500);
  m.control(0.02, {});
  assert.equal(b.hp, 500 - damage);
  assert.equal(m.heavy(), false);
  assert.equal(m.changePack(0), false);
});
test("room allows prep melee, resolves later hits after windup", () => {
  const m = new Infection(
    [
      [0, {}],
      [1, {}],
    ],
    0,
    () => 0,
  );
  m.input(1, { slot: 2, heavy: true });
  m.step(0.02);
  assert.equal(m.snapshot(1).charge, 0); // switching still has recovery
  for (let i = 0; i < 10; i++) m.step(0.02);
  m.input(1, { heavy: true });
  m.step(0.02);
  assert.ok(m.snapshot(1).charge > 0);
  assert.ok(m.units.every((p) => p.hp === 100));
  for (let j = 0; j < 1100; j++) m.step(0.02);
  Object.assign(m.units[0], { x: 0, z: 12 });
  Object.assign(m.units[1], { x: 0, z: 14 });
  m.input(1, { heavy: true, yaw: 0 });
  m.step(0.02);
  assert.ok(m.snapshot(1).charge > 0);
  for (let j = 0; j < 24; j++) m.step(0.02);
  assert.equal(m.units[0].hp, 129);
});
