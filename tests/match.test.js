import test from "node:test";
import assert from "node:assert/strict";
import { Match, initial, maps, dist, clear, gear } from "../src/game.js";

test("cover stops attacks and movement", () => {
  const m = new Match(initial);
  assert.equal(clear({ x: -3, z: 8 }, { x: -3, z: 2 }, m.boxes), false);
  assert.equal(clear({ x: 0, z: 15 }, { x: 0, z: -15 }, m.boxes), true);
  m.me.x = -3;
  m.me.z = 7.5;
  m.move(m.me, 0, -0.16);
  assert.equal(m.me.z, 7.5);
  const enemy = m.all[4];
  enemy.x = -3;
  enemy.z = 2;
  m.fire();
  assert.equal(enemy.hp, 100);
});
test("equipped gear, reload, switch and melee range", () => {
  const m = new Match({ ...initial, loadout: [2, 4, 6] });
  assert.equal(m.gun, gear[2]);
  m.fire();
  assert.equal(m.ammo[0], 53);
  m.load();
  m.step(0.02);
  assert.ok(m.reload > 0);
  m.switch(1);
  assert.equal(m.reload, 0);
  assert.equal(m.gun.id, 4);
  m.switch(2);
  m.cool = 0;
  const enemy = m.all[4],
    hp = enemy.hp;
  enemy.z = 10;
  m.fire();
  m.control(m.gun.delay, {});
  assert.equal(enemy.hp, hp);
  m.cool = 0;
  enemy.z = 13;
  m.fire();
  assert.equal(enemy.hp, hp);
  m.control(0.18, {});
  assert.equal(m.me.k, 1);
});
test("team score, death, respawn and victory", () => {
  let ends = 0;
  const m = new Match(initial, (e) => {
    if (e === "end") ends++;
  });
  const enemy = m.all[4];
  m.hurt(m.all[1], enemy, 120);
  assert.equal(m.score[0], 1);
  for (let i = 0; i < 130; i++) m.step(0.02);
  assert.equal(enemy.hp, 100);
  assert.ok(enemy.shield > 0);
  m.score[0] = 19;
  m.hurt(m.me, m.all[5], 200);
  assert.equal(m.done.win, true);
  m.step(0.05);
  assert.equal(ends, 1);
});
test("free for all uses individual scores and timeout handles draws", () => {
  const m = new Match({ ...initial, mode: 1 });
  m.all[7].k = 11;
  m.hurt(m.all[7], m.all[2], 100);
  assert.equal(m.done.win, false);
  const n = new Match({ ...initial, mode: 1 });
  n.time = 0.01;
  n.step(0.02);
  assert.equal(n.done.win, null);
});
test("survival requires three waves with refills", () => {
  const m = new Match({ ...initial, mode: 2 });
  for (let wave = 1; wave <= 3; wave++) {
    assert.equal(m.wave, wave);
    assert.equal(m.me.hp, 100);
    m.me.hp = 50;
    for (let enemy of m.all.slice(1)) m.hurt(m.me, enemy, 500);
    for (let i = 0; i < 155; i++) m.step(0.02);
  }
  assert.equal(m.done.win, true);
  assert.equal(m.done.k, 21);
});
for (let map = 0; map < maps.length; map++)
  test("infection navigation on map " + map, () => {
    const m = new Match({ ...initial, mode: 2, map });
    for (let i = 0; i < 1600 && !m.done; i++) m.step(0.02);
    assert.equal(m.done?.win, false);
    assert.ok(m.all.slice(1).some((e) => dist(e, m.me) < 2));
  });
