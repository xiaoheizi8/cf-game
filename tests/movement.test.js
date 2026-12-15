import test from "node:test";
import assert from "node:assert/strict";
import { Match, initial, gear } from "../src/game.js";
import { Infection } from "../server/infection.js";
import { advance, legPose } from "../src/stride.js";
test("only the two scoped items cycle between normal, first and second zoom", () => {
  for (const w of gear) {
    const loadout = [0, 3, 5];
    loadout[w.slot] = w.id;
    const g = new Match({ ...initial, loadout });
    g.switch(w.slot);
    g.toggleZoom();
    assert.equal(g.aim, [1, 11].includes(w.id), w.name);
    assert.equal(g.zoom, w.id === 11 ? 2 : w.id === 1 ? 3 : 1);
    g.toggleZoom();
    assert.equal(g.zoom, w.id === 11 ? 4 : w.id === 1 ? 5 : 1);
    g.toggleZoom();
    assert.equal(g.zoom, 1);
    g.toggleZoom();
    g.switch((w.slot + 1) % 3);
    assert.equal(g.zoom, 1);
    assert.equal(g.aim, false);
    assert.equal(g.deepZoom, false);
  }
});
test("a client cannot force zoom slowdown on unsupported, dead, special or converted states", () => {
  const m = new Infection(
    [
      [0, { loadout: [11, 3, 5] }],
      [1, {}],
    ],
    0,
  );
  const { sim: g } = m.players.get(0);
  m.input(0, { aim: true, z: 1, yaw: 0 });
  m.step(0.02);
  assert.equal(g.zoom, 2);
  assert.equal(m.snapshot(1).units[0].held, 11);
  const z = g.me.z;
  m.input(0, { slot: 1, aim: true, z: 1, yaw: 0 });
  m.step(0.02);
  assert.equal(g.zoom, 1);
  assert.ok(Math.abs(z - g.me.z - 0.104) < 1e-5);
  assert.equal(m.snapshot(1).units[0].held, 3);
  m.input(0, { slot: 0, aim: true });
  m.step(0.02);
  g.me.dead = 1;
  assert.equal(g.zoom, 1);
  g.me.dead = 0;
  g.me.arsenalUntil = 9;
  assert.equal(g.zoom, 1);
  g.me.arsenalUntil = 0;
  m.convert(g.me, true);
  g.aim = true;
  assert.equal(g.zoom, 1);
});
test("stride events follow ground travel, without steps in place, in air or after teleport", () => {
  for (const fps of [30, 60, 120]) {
    const p = { x: 0, z: 0, yaw: 0 },
      g = {};
    advance(g, p, 1 / fps);
    let count = 0;
    for (let i = 0; i < fps * 2; i++) {
      p.z -= 5 / fps;
      advance(g, p, 1 / fps);
      count += g.contact;
    }
    assert.ok(count >= 7 && count <= 8);
    assert.ok(g.forward > 0.99);
    for (let i = 0; i < fps; i++) {
      advance(g, p, 1 / fps);
      assert.equal(g.contact, 0);
    }
    assert.ok(g.weight < 0.001);
    p.air = true;
    for (let i = 0; i < fps; i++) {
      p.z -= 0.1;
      advance(g, p, 1 / fps);
      assert.equal(g.contact, 0);
    }
    p.air = false;
    advance(g, p, 1 / fps);
    assert.equal(g.contact, 2);
    p.x += 19;
    advance(g, p, 1 / fps);
    assert.equal(g.contact, 0);
    assert.equal(g.weight, 0);
  }
});
test("backpedal reverses the leg arc, strafing uses side steps and the planted ankle stays level", () => {
  const g = {
    weight: 1,
    phase: 0.01,
    forward: 1,
    side: 0,
    speed: 4,
    landing: 0,
  };
  const f = legPose(g, -1),
    back = legPose({ ...g, forward: -1 }, -1),
    side = legPose({ ...g, forward: 0, side: 1 }, -1);
  assert.ok(f.hip > back.hip && side.roll > 0.2);
  assert.equal(Math.abs(f.toe), 0);
  for (const pose of [f, back, side]) {
    const drop =
      (0.4 * Math.cos(pose.hip) + 0.381 * Math.cos(pose.hip + pose.knee)) *
      Math.cos(pose.roll);
    assert.ok(Math.abs(pose.pelvis - 0.129 - drop) < 0.001);
  }
});
