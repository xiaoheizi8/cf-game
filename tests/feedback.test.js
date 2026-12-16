import test from "node:test";
import assert from "node:assert/strict";
import { strike } from "../src/combat.js";
import { feedback, relativeAngle, fraction } from "../src/feedback.js";

const actor = (id) => ({
  id,
  name: "同名",
  x: id,
  z: 0,
  armor: 40,
  hp: 100,
  max: 100,
});

test("hit display separates shields, health and exact shield breaks across a burst", () => {
  const g = { clock: 5 },
    p = actor(0),
    a = actor(1),
    b = actor(2);
  feedback(g, "hit", strike(p, a, 25, 5));
  assert.equal(g.burst.broken, false);
  assert.equal(g.lastTarget.armor, 15);
  feedback(g, "hit", strike(p, a, 15, 5));
  assert.equal(g.burst.broken, true);
  assert.equal(g.burst.amount, 0);
  assert.equal(g.burst.blocked, 40);
  feedback(g, "hit", strike(p, b, 60, 5, true));
  assert.equal(g.burst.targets.size, 2);
  assert.equal(g.burst.amount, 20);
  assert.equal(g.burst.blocked, 80);
  assert.equal(g.burst.critical, true);
  assert.equal(g.lastTarget.hp, 80);
  assert.deepEqual(
    g.floaters.map((f) => f.targetId),
    [1, 1, 2],
  );
});

test("rapid multi-hit damage keeps all totals but caps 3D contacts, then resets", () => {
  const g = { clock: 0 };
  for (let i = 0; i < 12; i++) feedback(g, "hit", { targetId: i, amount: 15 });
  assert.equal(g.burst.amount, 180);
  assert.equal(g.burst.targets.size, 12);
  assert.equal(g.floaters.length, 6);
  assert.equal(g.floaters[0].id, 7);
  g.clock = 0.6;
  feedback(g, "kill", { targetId: 2, amount: 9, hp: 0 });
  assert.equal(g.burst.amount, 9);
  assert.equal(g.burst.count, 1);
  for (let i = 1; i <= 5; i++) {
    g.clock = 0.6 + i * 0.3;
    feedback(g, "hit", { targetId: 3, amount: 1 });
  }
  assert.equal(g.burst.amount, 1);
});

test("incoming directions merge at ±π, turn with the camera, expire and retain only four", () => {
  const g = { clock: 2 };
  feedback(g, "hurt", { angle: Math.PI - 0.05, amount: 5, blocked: 0 });
  feedback(g, "hurt", {
    angle: -Math.PI + 0.05,
    amount: 0,
    blocked: 10,
    armor: 10,
  });
  assert.equal(g.bearings.length, 1);
  assert.ok(g.bearings[0].hp);
  assert.equal(g.bearings[0].amount, 15);
  assert.ok(
    Math.abs(relativeAngle(g.bearings[0].angle, Math.PI) - 0.05) < 1e-8,
  );
  feedback(g, "hurt", { angle: 0, amount: 0, blocked: 30, armor: 0 });
  assert.equal(g.bearings.length, 2);
  assert.equal(g.bearings[0].hp, false);
  assert.ok(g.loss.broken);
  for (const angle of [-1, -2, 1, 2]) feedback(g, "hurt", { angle, amount: 1 });
  assert.equal(g.bearings.length, 4);
  g.clock = 3;
  feedback(g, "hurt", { amount: 2, angle: 0 });
  assert.equal(g.bearings.length, 1);
  assert.equal(g.loss.amount, 2);
});

test("skill costs are distinct from incoming damage and stale feedback clears on conversion", () => {
  const g = { clock: 13 };
  feedback(g, "hurt", { angle: 0, amount: 20 });
  feedback(g, "rush", { amount: 250 });
  assert.equal(g.loss.amount, 20);
  assert.equal(g.fx.cost, 250);
  feedback(g, "infect");
  assert.equal(g.loss, null);
  assert.equal(g.fx, null);
  assert.deepEqual(g.bearings, []);
  assert.equal(fraction(10, 0), 0);
  assert.equal(fraction(120, 100), 1);
  assert.equal(fraction(-10, 100), 0);
});
