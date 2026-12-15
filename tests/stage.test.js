import test from "node:test";
import assert from "node:assert/strict";
import { advance } from "../src/stride.js";
import {
  bladeTime,
  transition,
  covered,
  opaqueWalls,
  delivery,
  lastStand,
} from "../src/stage.js";
import { Match, initial } from "../src/game.js";
import { PREP } from "../src/rules.js";

test("step styles, hard braking and facing blend independently of input and teleports", () => {
  const a = { x: 0, z: 0, yaw: Math.PI - 0.02, strain: 2 },
    b = { ...a, strain: 3 };
  const quick = advance({}, a, 0, true),
    heavy = advance({}, b, 0, true);
  for (let i = 0; i < 12; i++) {
    a.z = b.z = (i + 1) * 0.1;
    advance(quick, a, 1 / 60, true);
    advance(heavy, b, 1 / 60, true);
  }
  assert.ok(quick.phase < heavy.phase && quick.sprint > 0);
  a.yaw = -Math.PI + 0.02;
  advance(quick, a, 1 / 60, true);
  assert.ok(quick.brake > 0 && Math.abs(quick.facing - Math.PI) < 0.03);
  assert.equal(a.yaw, -Math.PI + 0.02);
  a.x = 19;
  advance(quick, a, 1 / 60, true);
  assert.equal(quick.brake, 0);
  assert.equal(quick.facing, a.yaw);
});

test("morph plays once per new form, including evolution, and ends at rest", () => {
  const g = {},
    a = { team: 0 };
  transition(g, a, 1, false);
  assert.equal(g.morph, 0);
  a.team = 1;
  transition(g, a, 2, true);
  transition(g, a, 2.39, true);
  assert.ok(g.morph > 0.99);
  transition(g, a, 3, true);
  assert.equal(g.morph, 0);
  a.evo = 3;
  transition(g, a, 4, true);
  transition(g, a, 4.39, true);
  assert.ok(g.morph > 0.99);
  a.dead = 3;
  transition(g, a, 5, true);
  transition(g, a, 6, true);
  assert.equal(g.down, 5);
  a.dead = 0;
  transition(g, a, 7, true);
  assert.equal(g.down, null);
});

test("a visual contact hold catches up within the same attack, unrelated motions never stall", () => {
  const m = { id: 5, start: 1, duration: 0.31 },
    h = { id: 5, t: 1.1 };
  assert.equal(bladeTime(1.12, m, h), 1.1);
  assert.equal(bladeTime(1.12, { ...m, wind: true }, h), 1.12);
  assert.equal(bladeTime(1.12, { ...m, id: 6 }, h), 1.12);
  assert.equal(bladeTime(1.12, { ...m, start: 1.11 }, h), 1.12);
  assert.equal(bladeTime(1.24, m, h), 1.24);
  assert.equal(bladeTime(1.14, { ...m, heavy: true }, h), 1.1);
});

test("shield and wall feedback is independent from hit and combo credit", () => {
  const events = [];
  const g = new Match(initial, (type, value) => events.push([type, value]));
  g.switch(2);
  g.cool = 0;
  Object.assign(g.me, { x: 0, z: 15, yaw: 0 });
  const target = g.all[4];
  Object.assign(target, { x: 0, z: 13, shield: 0, armor: 100 });
  g.boxes = [{ x: 0, z: 14, w: 4, d: 0.35 }];
  g.fire();
  g.control(0.1, {});
  g.control(0.25, {});
  assert.equal(g.streak, null);
  assert.equal(target.armor, 100);
  assert.equal(events.find(([t]) => t === "surface")[1].material, "metal");
  assert.ok(!events.find(([t]) => t === "bladeHit"));
  g.boxes = [];
  g.fire();
  g.control(0.11, {});
  assert.equal(events.find(([t]) => t === "bladeHit")[1].material, "shield");
  assert.equal(target.armor, 40);
});

test("full occlusion only, never transparent panes, partial cover or an elevated target", () => {
  const eye = { x: 0, y: 1.6, z: 8 },
    a = { x: 0, z: -8 };
  const w = { x: 0, z: 0, y: 0, d: 0.25, w: 6, h: 3 };
  assert.ok(covered(eye, a, opaqueWalls([w])));
  assert.ok(
    covered(
      { x: -8, y: 1.6, z: 0 },
      { x: 8, z: 0 },
      opaqueWalls([{ ...w, w: 0.25, d: 6 }]),
    ),
  );
  for (const o of [
    { kind: "glass" },
    { kind: "door" },
    { h: 1.4 },
    { x: 3 },
    { z: -10 },
  ])
    assert.equal(covered(eye, a, opaqueWalls([{ ...w, ...o }])), false);
  assert.equal(covered(eye, { ...a, y: 4 }, [w]), false);
});

test("delivery descends within overhead clearance and never changes pickup times", () => {
  const box = { ready: 22 };
  assert.equal(delivery(box, 19, false), null);
  assert.ok(delivery(box, 20, false, 2).height < 2);
  assert.ok(delivery(box, 21, false).height < delivery(box, 20, false).height);
  assert.deepEqual(delivery(box, 22, false), {
    height: 0,
    flying: false,
    land: 1,
  });
  assert.equal(box.ready, 22);
  assert.equal(delivery({ ready: 0 }, 0, false).flying, false);
  assert.equal(delivery({ ready: 0 }, PREP - 1, true).flying, true);
});

test("last survivor cue follows team changes and ends on conversion or round end", () => {
  const me = { id: 1, team: 0 },
    friend = { id: 2, team: 0 };
  const g = { opts: { online: true }, me, all: [me, friend], clock: PREP };
  assert.equal(lastStand(g), false);
  friend.team = 1;
  assert.equal(lastStand(g), true);
  me.hunter = true;
  assert.equal(lastStand(g), true);
  me.team = 1;
  assert.equal(lastStand(g), false);
  me.team = 0;
  g.done = {};
  assert.equal(lastStand(g), false);
});
