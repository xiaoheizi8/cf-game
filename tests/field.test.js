import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { Match, initial, gear } from "../src/game.js";
import { Infection } from "../server/infection.js";
import {
  createWorld,
  walk,
  fall,
  canStand,
  updateWorld,
} from "../src/world.js";
import { focusSignal, signals, cycleSignal } from "../src/signals.js";
import { stickAxes, touchButtons } from "../src/thumb.js";
import { swingTrail } from "../src/swingTrail.js";
import { detailRank } from "../src/stage.js";

test("landing at either trench lip stays on a walkable surface across all five multi-storey maps", () => {
  for (let map = 5; map <= 9; map++) {
    const w = createWorld(map);
    for (const side of [1, -1])
      for (const dir of [1, -1]) {
        const p = { x: side * 18, z: w.trench + dir * 3.1, y: 0 };
        updateWorld(w, 1, [p]);
        for (let j = 0; j < 32; j++) {
          if (j === 0) {
            walk(w, p, 0, -dir * 0.2, 1, 30);
            assert.ok(Math.abs(p.z - w.trench) < 3);
          }
          fall(w, p, 1, 0.02, false);
          assert.ok(canStand(p, w), map + " at " + p.z);
        }
        assert.ok(p.y >= 0 && !p.air, "land on the lip or a raised curb");
        walk(w, p, 0, dir * 0.2, 1, 30);
        assert.ok(Math.abs(p.z - w.trench) > 3);
      }
  }
});
test("landing on low scenery does not sink into collision, dropping past its edge works", () => {
  const w = createWorld(9),
    p = { x: 3.28, y: 2, z: 12.79, air: true };
  for (let i = 0; i < 45; i++) fall(w, p, i * 0.02, 0.02, false);
  assert.ok(canStand(p, w));
  assert.equal(p.y, 1.65);
  for (let i = 0; i < 50; i++) {
    if (i < 6) walk(w, p, 0, -0.12, i * 0.02, 30);
    fall(w, p, i * 0.02, 0.02, false);
  }
  assert.equal(p.y, 0);
  assert.ok(canStand(p, w));
});
test("partial reload preserves exact reserve, cancellation is free, empty pools stay empty", () => {
  for (const w of gear.filter((w) => w.cap)) {
    const loadout = [...initial.loadout];
    loadout[w.slot] = w.id;
    const m = new Match({ ...initial, loadout });
    const i = w.slot;
    m.switch(i);
    m.ammo[i] = 1;
    m.reserve[i] = 3;
    m.load();
    m.switch(2);
    m.switch(i);
    assert.equal(m.reserve[i], 3);
    assert.equal(m.reload, 0);
    m.load();
    m.control(w.load + 0.01, {});
    assert.deepEqual([m.ammo[i], m.reserve[i]], [4, 0]);
    for (let k = 0; k < 6; k++) {
      m.cool = 0;
      m.fire();
    }
    m.load();
    m.control(w.load + 0.01, {});
    assert.deepEqual([m.ammo[i], m.reserve[i], m.reload], [0, 0, 0]);
  }
});
test("prep fire consumes ammo without team damage, returning to a pack never prints extra rounds", () => {
  const m = new Infection(
    [
      [0, {}],
      [1, {}],
    ],
    0,
    () => 0,
  );
  const sim = m.players.get(1).sim;
  m.input(1, { tap: true });
  m.step(0.02);
  assert.equal(sim.ammo[0], 39);
  assert.equal(sim.reserve[0], 240);
  m.input(1, { pack: 1 });
  m.input(1, { pack: 0 });
  assert.equal(sim.ammo[0], 39);
  m.input(1, { load: true });
  for (let i = 0; i < 90; i++) m.step(0.02);
  assert.equal(m.snapshot(1).reserve[0], 239);
  assert.ok(m.units.every((p) => p.hp === 100 && !p.team));
  m.clock = 19.99;
  m.step(0.02);
  assert.equal(sim.reserve[0], 239);
  sim.reserve[0] = sim.ammo[0] = 0;
  const energy = sim.drops.find((d) => d.type === 2);
  Object.assign(sim.me, { x: energy.x, z: energy.z });
  m.step(0.02);
  assert.deepEqual([sim.ammo[0], sim.reserve[0]], [40, 240]);
  sim.fire();
  assert.equal(sim.ammo[0], 40);
});
test("guidance filters pickups by faction, refresh, health, reserve and altitude", () => {
  const g = new Match({ ...initial, online: true, mode: 2 });
  assert.equal(signals(g).length, 0);
  g.clock = 19;
  assert.equal(signals(g)[0].wait, 1);
  g.clock = 21;
  g.me.hp = 33;
  g.me.y = 4;
  const auto = () => focusSignal(signals(g), g.focusKey);
  assert.equal(auto().label, "医疗");
  assert.equal(auto().elevation, -4);
  g.drops[0].ready = 30;
  g.reserve[0] = g.ammo[0] = 0;
  assert.equal(auto().label, "能源");
  g.me.hp = g.me.max;
  cycleSignal(g);
  assert.equal(auto().label, "超载");
  cycleSignal(g);
  assert.equal(auto(), null);
  cycleSignal(g);
  assert.equal(auto().label, "能源");
  g.me.team = 1;
  g.objective = { type: "air", x: 0, z: 0, lands: 20 };
  g.remains = [
    { id: g.me.id, x: 1, z: 2, end: 30 },
    { id: 2, x: 0, z: 0, end: 22 },
  ];
  assert.equal(signals(g).length, 1);
  assert.equal(auto().expiry, 1);
  g.clock = 23;
  assert.equal(auto(), null);
});
test("touch aim tracks the captured finger, cancels cleanly, and ignores duplicate lifts", () => {
  const input = {},
    turns = [];
  const { press, clear } = touchButtons(
    input,
    () => {},
    (x, y) => turns.push([x, y]),
    () => true,
  );
  const fire = press("fire");
  const e = (id, x) => ({
    pointerType: "touch",
    pointerId: id,
    clientX: x,
    clientY: 2,
    currentTarget: { setPointerCapture() {} },
  });
  fire.onPointerDown(e(1, 0));
  fire.onPointerMove(e(1, 2));
  fire.onPointerUp(e(2, 0));
  assert.equal(input.fire, true);
  fire.onPointerMove(e(1, 8));
  assert.deepEqual(turns, [[8, 0]]);
  fire.onPointerCancel(e(1, 0));
  fire.onPointerDown(e(2, 2));
  fire.onLostPointerCapture(e(1, 0));
  assert.equal(input.fire, true);
  clear();
  assert.equal(input.fire, false);
  assert.deepEqual(stickAxes(2, 2), { x: 0, z: 0, run: false });
  assert.ok(stickAxes(0, 42).run);
  assert.ok(stickAxes(0, 34, 1, true).run);
  assert.ok(!stickAxes(0, 34).run);
  assert.ok(!stickAxes(80, 42).run);
});
test("detail priority resists crowd flicker, swing batches discard stale and hidden samples", () => {
  const scene = new T.Scene();
  assert.equal(swingTrail(scene, 0), null);
  const arc = swingTrail(scene, 2);
  const gait = { distance: 10, detailFrame: 1 };
  const actor = { motion: { id: 5, start: 0, duration: 1 } };
  assert.ok(detailRank(gait, {}, 0.1, 2) < 9);
  assert.ok(detailRank(gait, actor, 0.1, 3) < detailRank(gait, {}, 0.1, 3));
  const rig = {
    body: { visible: true },
    item: new T.Group(),
    rightSwing: { trail: 1, tint: 0x33ffff },
  };
  const draw = (t, visible = true) => {
    arc.begin();
    rig.item.position.x = t;
    if (visible) arc.add(rig, gait, actor, t);
    arc.finish();
    return scene.children[0].geometry.drawRange.count;
  };
  assert.equal(draw(0), 0);
  assert.equal(draw(0.02), 6);
  assert.equal(draw(0.04, false), 0);
  assert.equal(draw(0.06), 0);
  assert.equal(draw(0.08), 6);
  assert.equal(draw(0.8), 0);
  assert.equal(draw(0.1), 0);
});
