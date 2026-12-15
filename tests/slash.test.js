import test from "node:test";
import assert from "node:assert/strict";
import { Match, gear, initial } from "../src/game.js";
import { Infection } from "../server/infection.js";
import { contactDelay, comboGap, meleePose, swing } from "../src/melee.js";
import { heavyStats } from "../src/rules.js";

function arena(id = 5) {
  const hits = [];
  const g = new Match({ ...initial, loadout: [0, 3, id] }, (type, data) => {
    if (type === "bladeHit") hits.push(data);
  });
  g.switch(2);
  g.cool = 0;
  const [a, b] = g.all.slice(4);
  g.all = [g.me, a, b];
  Object.assign(g.me, { x: 0, z: 15, yaw: 0 });
  for (const e of [a, b])
    Object.assign(e, {
      x: 0,
      z: 13,
      y: 0,
      hp: 2000,
      max: 2000,
      armor: 0,
      shield: 0,
    });
  b.z = 10;
  const tick = (dt, input = {}) => {
    g.clock += dt;
    g.control(dt, input);
  };
  return { g, a, b, tick, hits };
}

test("all eight light animations reach their peak at the first possible hit", () => {
  for (const w of gear.filter((w) => !w.cap)) {
    const { g, a, tick, hits } = arena(w.id);
    const time = contactDelay(w);
    assert.ok(g.fire());
    tick(time - 0.001);
    assert.equal(a.hp, 2000);
    assert.equal(hits.length, 0);
    tick(0.001);
    assert.equal(a.hp, 2000 - w.damage, w.name);
    assert.ok(meleePose(g.me, w.id, g.clock).hit >= 0.999);
    tick(0.03);
    tick(0.03);
    tick(0.05);
    assert.equal(hits.length, 1);
    assert.equal(a.hp, 2000 - w.damage);
  }
});

test("heavy cue flows into the contact pose without snapping on either swing side", () => {
  for (const w of gear.filter((w) => !w.cap)) {
    const p = {};
    for (let i = 0; i < 2; i++) {
      const { windup } = heavyStats(w);
      swing(p, w, 0, true, true);
      const prep = meleePose(p, w.id, windup - 1e-6);
      swing(p, w, windup, true);
      const impact = meleePose(p, w.id, windup);
      for (const key of ["x", "y", "z", "pitch", "yaw", "roll", "twist"])
        assert.ok(
          Math.abs(prep[key] - impact[key]) < 0.001,
          w.name + " " + key,
        );
    }
  }
});

test("moving away avoids contact, entering the active arc can still be hit once", () => {
  const { g, a, b, tick, hits } = arena(14);
  g.fire();
  a.z = 10;
  tick(contactDelay(g.gun));
  assert.equal(hits.length, 0);
  b.z = 13;
  tick(0.02);
  a.z = 13;
  tick(0.02);
  tick(0.04);
  assert.deepEqual(
    hits.map((h) => [h.count, h.chain, h.first]),
    [
      [1, 1, true],
      [2, 1, false],
    ],
  );
  assert.equal(b.hp, 2000 - g.gun.damage);
  assert.equal(a.hp, b.hp);
});

test("a thrust selects only one, a sweep reaches off-axis opponents but never through cover or behind", () => {
  for (const id of [5, 14]) {
    const { g, a, b, tick } = arena(id);
    Object.assign(b, { x: 1.45, z: 13.85 });
    g.fire();
    tick(0.125);
    assert.ok(a.hp < 2000);
    assert.equal(b.hp < 2000, id === 14);
  }
  for (const obstruction of [
    "wall",
    "behind",
    "above",
    "pitch",
    "shield",
    "friendly",
  ]) {
    const { g, a, tick, hits } = arena(16);
    if (obstruction === "wall") g.boxes = [{ x: 0, z: 14, w: 3, d: 0.3 }];
    if (obstruction === "behind") a.z = 16;
    if (obstruction === "above") a.y = 2.2;
    if (obstruction === "pitch") g.pitch = 1;
    if (obstruction === "shield") a.shield = 1;
    if (obstruction === "friendly") a.team = g.me.team;
    g.fire();
    tick(0.18);
    tick(0.1);
    assert.equal(hits.length, 0, obstruction);
    assert.equal(a.hp, 2000, obstruction);
  }
});

test("a rapid turn cannot sweep back across the player after contact", () => {
  const { g, a, tick, hits } = arena(14);
  a.z = 16;
  g.fire();
  tick(contactDelay(g.gun));
  g.me.yaw = Math.PI;
  tick(0.02);
  tick(0.06);
  assert.equal(hits.length, 0);
});

test("combo is cosmetic, cycles after three hits and resets on miss or timeout", () => {
  const { g, a, tick, hits } = arena();
  const strike = () => {
    g.fire();
    tick(0.1);
    tick(g.gun.delay - 0.1 + 0.001);
  };
  strike();
  strike();
  strike();
  assert.equal(g.me.motion.chain, 3);
  assert.equal(a.hp, 2000 - 3 * g.gun.damage);
  strike();
  strike();
  a.z = 9;
  strike();
  a.z = 13;
  strike();
  tick(comboGap + 0.01);
  strike();
  assert.deepEqual(
    hits.map((h) => h.chain),
    [1, 2, 3, 1, 2, 1, 1],
  );
});

test("one queued tap, heavy priority, releasing hold and cancelling during a swap", () => {
  const { g, a, tick, hits } = arena(5);
  g.fire();
  tick(0.12);
  g.heavy();
  assert.equal(g.buffer, null);
  tick(0.09);
  g.fire();
  g.heavy();
  g.fire();
  assert.equal(g.buffer.heavy, true);
  tick(0.101);
  assert.ok(g.charge > 0);
  assert.equal(g.buffer, null);
  tick(g.charge - 0.002);
  assert.equal(hits.length, 1);
  tick(0.002);
  assert.deepEqual(
    hits.map((h) => h.heavy),
    [false, true],
  );
  assert.equal(a.hp, 2000 - g.gun.damage - heavyStats(g.gun).damage);
  tick(g.cool - 0.08, { alt: true });
  tick(0.09);
  assert.equal(g.charge, 0);
  g.fire();
  tick(0.23);
  g.heavy();
  g.switch(0);
  assert.equal(g.buffer, null);
  assert.equal(g.streak, null);
  assert.equal(g.blade, null);
});

test("server-style short taps queue even in the last active frame of a fast missed attack", () => {
  const { g, a, tick } = arena(17);
  a.z = 9;
  g.fire();
  tick(0.05);
  tick(0.04, { tap: true, fire: true });
  assert.equal(g.buffer?.heavy, false);
  tick(0.11);
  assert.equal(g.me.motion.start, g.clock);
  assert.equal(g.me.motion.chain, 1);
});

test("room permits practice in prep, confirms held heavy hits and only sends the contact to its owner", () => {
  const m = new Infection(
    Array.from({ length: 3 }, (_, id) => [id, { name: "P" + id }]),
    0,
    () => 0,
  );
  const advance = (n) => {
    for (let i = 0; i < n; i++) m.step(0.02);
  };
  m.input(1, { slot: 2, alt: true, heavy: true, fire: true });
  advance(20);
  const sim = m.players.get(1).sim;
  assert.ok(sim.me.motion?.heavy);
  assert.ok(m.units.every((p) => p.hp === 100));
  advance(1080);
  const [ghost, p] = m.units;
  Object.assign(ghost, { x: 0, z: 13, hp: 4000, max: 4000, shield: 0 });
  Object.assign(p, { x: 0, z: 15 });
  for (let i = 0; i < 6; i++) {
    m.input(1, { alt: true, yaw: 0 });
    advance(17);
  }
  m.input(1, { yaw: 0 });
  advance(60);
  const impacts = (id) =>
    m
      .snapshot(id)
      .events.filter(([type]) => type === "bladeHit")
      .map(([, event]) => event);
  assert.deepEqual(
    impacts(1).map((h) => [h.heavy, h.chain]),
    [
      [true, 1],
      [true, 2],
    ],
  );
  assert.deepEqual(impacts(0), []);
  assert.deepEqual(impacts(2), []);
  assert.equal(sim.blade, null);
  assert.equal(sim.charge, 0);
});
