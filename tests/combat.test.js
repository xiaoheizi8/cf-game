import test from "node:test";
import assert from "node:assert/strict";
import { Infection } from "../server/infection.js";
import { initial, Match } from "../src/game.js";
import { edge, unlock } from "../src/combat.js";
const solo = () => new Match({ ...initial, mode: 2 });
function room(n = 2) {
  const m = new Infection(
    Array.from({ length: n }, (_, id) => [id, { name: "Player " + id }]),
    0,
    () => 0,
  );
  step(m, 22);
  return m;
}
function step(m, seconds) {
  for (let i = 0; i < seconds * 50; i++) m.step(0.02);
}
test("absorption is separate from actual damage and overkill", () => {
  const m = solo(),
    p = m.me,
    b = m.all[1];
  assert.equal(m.ability(), true);
  assert.equal(m.ability(), false);
  m.hurt(b, p, 15);
  assert.equal(p.hp, 100);
  assert.equal(p.armor, 25);
  m.hurt(b, p, 50);
  assert.equal(p.hp, 75);
  assert.equal(p.armor, 0);
  assert.equal(p.absorbed, 40);
  m.hurt(b, p, 500);
  assert.equal(m.done.taken, 100);
  assert.equal(b.dealt, 100);
});
test("server checks readiness and expires shield, accepts ability after cooldown", () => {
  const m = room(),
    p = m.units[1];
  m.input(1, { skill: true, transform: true });
  m.step(0.02);
  assert.ok(!p.hunter);
  m.input(1, { skill: true });
  m.step(0.02);
  assert.equal(p.armor, 40);
  step(m, 6.1);
  assert.equal(p.armor, 0);
  m.input(1, { skill: true });
  m.step(0.02);
  assert.equal(p.armor, 0);
  step(m, 12);
  m.input(1, { skill: true });
  m.step(0.02);
  assert.equal(p.armor, 40);
});
test("carrier scales with roster, health cost has a floor, regen restarts after hits", () => {
  const m = room(8),
    [p, h] = m.units;
  assert.equal(p.hp, 600);
  m.input(0, { skill: true });
  m.step(0.02);
  assert.equal(p.hp, 575);
  m.input(0, { skill: true });
  step(m, 3);
  assert.equal(p.hp, 575);
  m.damage(h, p, 30);
  step(m, 4.9);
  assert.equal(p.hp, 545);
  step(m, 0.2);
  assert.equal(p.hp, 557);
  step(m, 6);
  m.damage(h, p, p.hp - 25);
  m.input(0, { skill: true });
  m.step(0.02);
  assert.equal(p.hp, 25);
  m.damage(p, h, 100);
  assert.equal(p.max, 640);
  assert.equal(p.hp, 65);
});
test("solo unlock after six kills, preserves hunter through wave reset, third wave boss", () => {
  const m = solo();
  assert.equal(m.transform(), false);
  for (const b of m.all.slice(1)) m.hurt(m.me, b, 800);
  step(m, 3.1);
  assert.equal(unlock(m), false);
  m.hurt(m.me, m.all[1], 800);
  assert.equal(m.transform(), true);
  assert.equal(m.gun, edge);
  m.me.hp = 10;
  m.transform();
  assert.equal(m.me.hp, 10);
  for (const b of m.all.slice(1)) m.hurt(m.me, b, 800);
  step(m, 3.1);
  assert.equal(m.me.hp, 295);
  assert.equal(m.me.armor, 50);
  assert.ok(m.all[9].boss);
});
test("boss slam is telegraphed and can be evaded", () => {
  const m = solo();
  m.nextWave();
  m.nextWave();
  const boss = m.all[9];
  m.all = [m.me, boss];
  Object.assign(boss, { x: 0, z: 12 });
  step(m, 0.2);
  assert.ok(boss.windup > 0);
  m.me.x = 6;
  step(m, 1.3);
  assert.equal(m.me.hp, 100);
});
test("hunter cannot be selected early, pulse respects walls, last knockout ends round", () => {
  const m = room(),
    [a, b] = m.units;
  const sim = m.players.get(1).sim;
  assert.equal(sim.transform(), false);
  step(m, 13.2);
  m.input(1, { transform: true });
  m.step(0.02);
  assert.equal(sim.gun, edge);
  assert.equal(b.hp, 245);
  Object.assign(a, { x: -3, z: 2.8 });
  Object.assign(b, { x: -3, z: 7.6 });
  m.input(1, { skill: true });
  m.step(0.02);
  assert.equal(a.hp, 240);
  step(m, 10.1);
  Object.assign(a, { x: 0, z: 13 });
  Object.assign(b, { x: 0, z: 15 });
  m.input(1, { skill: true });
  m.step(0.02);
  assert.equal(a.hp, 150);
  assert.ok(a.z < 12);
  m.damage(b, a, 180);
  assert.equal(m.winner, 0);
  assert.equal(m.snapshot(1).personal, true);
});
test("infection cancels a hunter form and prevents subsequent transformation", () => {
  const m = room(3);
  step(m, 74);
  const [a, b] = m.units,
    sim = m.players.get(1).sim;
  assert.equal(sim.transform(), true);
  step(m, 1.5);
  m.damage(a, b, 800);
  assert.equal(b.team, 1);
  assert.equal(b.hunter, false);
  assert.equal(sim.transform(), false);
  assert.equal(m.winner, undefined);
});
