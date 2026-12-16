import test from "node:test";
import assert from "node:assert/strict";
import { Infection } from "../server/infection.js";
import { direct, fillRoster } from "../server/director.js";
import { relayAt } from "../src/relay.js";

function room(size = 8, map = 0) {
  const game = new Infection(
    fillRoster(new Map([[0, { name: "Leader" }]]), size),
    map,
    () => 0.5,
  );
  game.clock = 4;
  return game;
}

function responders(game, goal) {
  const ids = [];
  for (const c of game.players.values()) {
    if (!c.sim.me.bot) continue;
    direct(c, game, 0.02);
    if (c.brain.responding && c.brain.pickup === goal) ids.push(c.sim.me.id);
  }
  return ids;
}

test("only two nearby allies answer the leader, and leave when the leader converts", () => {
  const g = room();
  g.units.forEach((a, i) => Object.assign(a, { x: 0, z: i * 2, y: 0 }));
  g.units[1].team = 1;
  g.units[2].veil = g.clock + 1;
  assert.ok(g.callRally(0));
  const goal = g.rally(0);
  assert.deepEqual(responders(g, goal), [3, 4]);
  g.clock += 0.02;
  g.convert(g.units[0], true);
  assert.deepEqual(responders(g, goal), []);
});

test("on a full map three bots per side can contest a beacon, then disengage", () => {
  const g = room(32);
  g.units.forEach((a, i) =>
    Object.assign(a, { x: 0, z: (i % 16) + 1, y: 0, team: i >= 16 ? 1 : 0 }),
  );
  const goal = (g.relay = relayAt(0, 0, g.clock, g.clock + 22, true));
  assert.deepEqual(responders(g, goal), [1, 2, 3, 16, 17, 18]);
  assert.equal(g.players.get(16).brain.holding, true);
  g.clock += 0.02;
  goal.claimed = 0;
  assert.deepEqual(responders(g, goal), []);
});

test("bots holding the same rally separate even from identical positions", () => {
  const g = room(3);
  const [leader, a, b] = g.units;
  for (const u of g.units) Object.assign(u, { x: 0, z: 0, y: 0 });
  leader.z = 1.4;
  assert.ok(g.callRally(0));
  for (let i = 0; i < 18; i++) g.step(0.02);
  assert.ok(Math.abs(a.x - b.x) > 0.65);
  assert.ok(
    Math.hypot(a.x, a.z - leader.z) < 2 && Math.hypot(b.x, b.z - leader.z) < 2,
  );
});

test("reaching a path cell on a multilevel map advances navigation without retargeting", () => {
  const g = room(8, 5),
    c = g.players.get(1),
    p = c.sim.me;
  direct(c, g, 0.02);
  const deadline = c.brain.next;
  c.brain.node = { x: p.x, y: p.y, z: p.z };
  const next = { x: p.x + 1, y: p.y, z: p.z };
  c.sim.guide = () => next;
  g.clock += 0.02;
  direct(c, g, 0.02);
  assert.equal(c.brain.node, next);
  assert.equal(c.brain.next, deadline);
});

test("blocked movement replans and steps aside, but holding position does not", () => {
  const g = room(8, 5),
    c = g.players.get(1),
    p = c.sim.me;
  direct(c, g, 0.02);
  const node = { x: p.x, y: p.y, z: p.z + 3 };
  let resets = 0;
  c.sim.guide = Object.assign(() => node, { reset: () => resets++ });
  for (const holding of [true, false]) {
    Object.assign(c.brain, {
      next: 0,
      stuckAt: 0,
      holding,
      last: { ...p },
      node,
      goal: node,
      roam: 20,
      dx: 1,
      dz: 0,
    });
    g.clock += 0.02;
    direct(c, g, 0.02);
    assert.equal(c.input.jump, !holding);
    assert.equal(resets, holding ? 0 : 1);
  }
  assert.ok(c.brain.detour > g.clock);
});
