import test from "node:test";
import assert from "node:assert/strict";
import { Infection } from "../server/infection.js";
import {
  attack,
  hidden,
  level,
  fogged,
  meteor,
  torrent,
  title,
} from "../src/mutation.js";
import { gear } from "../src/game.js";
function step(m, seconds) {
  for (let i = 0; i < Math.round(seconds * 50); i++) m.step(0.02);
}
function round(variant = 0, profiles = {}, size = 16) {
  const roster = Array.from({ length: size }, (_, i) => [
    i,
    { name: "P" + i, ...profiles[i] },
  ]);
  const m = new Infection(roster, 0, () => 0, variant);
  step(m, 22);
  return m;
}
test("conversion freezes personal buffs only, raises remaining team attack and rewards attacker", () => {
  const m = round(0, { 1: { trinket: 2 }, 2: { trinket: 1 } });
  const [a, b, c, d] = m.units;
  Object.assign(b, { power: 23, stacks: 10, perks: ["might"] });
  m.damage(a, b, 100);
  assert.equal(b.inherited, 100);
  assert.equal(b.max, 2500);
  assert.equal(attack(b, 28), 200);
  assert.equal(attack(a, 23), 110);
  assert.equal(a.hp, 7000);
  assert.equal(attack(c, 23), 110);
  assert.equal(d.rally, 10);
  step(m, 2);
  m.damage(b, c, 50);
  assert.equal(c.hp, 3000);
  assert.equal(c.inherited, 0);
  assert.equal(attack(d, 24), 120);
  assert.equal(level(b), 2);
  assert.ok(title(m.snapshot(0).units[1]).includes("夜行"));
});
test("survivor bonus stops at 3.4x and excludes initial carriers", () => {
  const m = round(0, {}, 32);
  assert.equal(m.units[31].rally, 0);
  for (let i = 2; i < 31; i++) m.damage(m.units[0], m.units[i], 100);
  assert.equal(m.snapshot(31).attack, 340);
  assert.equal(m.winner, undefined);
  m.damage(m.units[0], m.units[31], 100);
  assert.equal(m.winner, 1);
});
test("suit blocks once, top-tier charged attack bypasses it in two hits", () => {
  const m = round(0, { 1: { trinket: 0 }, 2: { trinket: 0 } });
  const [a, b, c] = m.units;
  m.damage(a, b, 100);
  assert.deepEqual([b.hp, b.suit, b.team, a.k, c.rally], [40, false, 0, 0, 0]);
  step(m, 1.3);
  m.damage(a, b, 100);
  assert.equal(b.team, 1);
  Object.assign(a, { x: 0, z: 13, evo: 3 });
  Object.assign(c, { x: 0, z: 11 });
  m.input(0, { heavy: true, yaw: 0 });
  step(m, 0.6);
  assert.equal(c.team, 1);
  assert.equal(c.taken, 100);
});
test("only melee finishes permanently, downed ghosts respawn and leave absorbable fragments", () => {
  const m = round();
  const [a, b, c] = m.units;
  m.damage(a, b, 200);
  step(m, 2);
  Object.assign(a, { x: 0, z: 5 });
  Object.assign(b, { x: 0, z: 4 });
  m.damage(c, b, 2000);
  assert.equal(b.dead, 3);
  assert.equal(c.stacks, 5);
  const xp = a.evo;
  m.step(0.02);
  assert.equal(a.evo, xp + 1);
  assert.equal(m.progress.remains.length, 0);
  step(m, 3.1);
  assert.ok(!b.dead);
  step(m, 1.1);
  const sim = m.players.get(c.id).sim;
  sim.switch(2);
  m.damage(c, a, 4000, false, "pulse");
  assert.equal(a.out, false);
  m.damage(c, b, 4000);
  assert.equal(b.out, true);
  assert.equal(m.winner, undefined);
  step(m, 4.1);
  assert.equal(b.dead, 9999);
  m.damage(c, a, 4000);
  assert.equal(m.winner, 0);
});
test("movement interrupts regeneration and abilities pay health, cool down and combine", () => {
  const m = round(0, { 0: { strain: 1 } });
  const [a, b] = m.units;
  a.evo = 3;
  m.input(0, { advanced: true });
  m.step(0.02);
  assert.equal(a.hp, 4500);
  assert.ok(hidden(b, a, m.clock) && a.rush > m.clock);
  assert.ok(fogged({ ...b, x: a.x, z: a.z }, m.progress.clouds, m.clock));
  m.input(0, { advanced: true });
  step(m, 4.5);
  assert.equal(a.hp, 4500);
  assert.ok(!hidden(b, a, m.clock));
  m.input(0, { x: 1 });
  step(m, 4.9);
  assert.equal(a.hp, 4500);
  assert.equal(m.progress.clouds.length, 0);
  step(m, 0.7);
  assert.equal(a.hp, 4700);
  a.specialAt = 0;
  a.hp = 35;
  m.input(0, { advanced: true });
  m.step(0.02);
  assert.equal(a.hp, 35);
});
test("potential choices require XP, combine, and allow one return while another ghost remains", () => {
  const m = round(1);
  const [a, b] = m.units;
  assert.deepEqual(m.drops, []);
  const sim = m.players.get(1).sim;
  m.input(1, { pick: "meteor" });
  m.step(0.02);
  assert.notEqual(sim.gun, meteor);
  step(m, 24);
  for (const pick of ["meteor", "meteor", "flux"]) {
    m.input(1, { pick });
    m.step(0.02);
  }
  assert.deepEqual(b.perks, ["meteor", "flux"]);
  assert.equal(sim.gun, meteor);
  sim.fire();
  assert.equal(sim.ammo[0], 6);
  m.damage(a, b, 100);
  b.exp = 150;
  m.input(1, { pick: "spy" });
  m.step(0.02);
  assert.equal(b.team, 0);
  assert.equal(sim.gun, meteor);
  step(m, 1.6);
  m.damage(a, b, 100);
  b.exp = 200;
  assert.ok(!m.snapshot(1).options.includes("spy"));
  m.input(1, { pick: "shell" });
  m.step(0.02);
  assert.ok(b.perks.includes("shell"));
});
test("fission objective accepts both sides and one claimant, high-level infection copies the role", () => {
  const m = round(2);
  const [a, b, c] = m.units;
  assert.deepEqual(m.progress.buffs, [0, 0]);
  assert.equal(b.hp, 120);
  Object.assign(a, { x: 0, z: 1.8, yaw: 0 });
  Object.assign(b, { x: 0, z: 7, yaw: 0 });
  const ghost = m.players.get(0).sim,
    human = m.players.get(1).sim;
  ghost.fire();
  ghost.control(0.2, {});
  assert.equal(m.progress.objective.hp, 550);
  a.x = 4;
  human.fire();
  assert.equal(m.progress.objective.hp, 516);
  a.x = 0;
  for (let i = 0; i < 11; i++) {
    ghost.cool = 0;
    ghost.fire();
    ghost.control(0.2, {});
  }
  assert.equal(m.progress.objective.type, "chest");
  Object.assign(a, { x: 0, z: 1 });
  Object.assign(b, { x: 0, z: 1 });
  m.step(0.02);
  assert.deepEqual(m.snapshot(0).options, ["mist", "phantom"]);
  assert.deepEqual(m.snapshot(1).options, []);
  m.input(0, { pick: "mist" });
  m.step(0.02);
  assert.equal(level(a), 3);
  const max = a.max;
  m.damage(a, b, 999);
  assert.equal(b.max, max);
  assert.equal(b.elite, "mist");
  assert.equal(level(b), 3);
  assert.equal(b.strain, 1);
  step(m, 24);
  assert.equal(m.progress.objective.type, "device");
  m.progress.hitDevice(human, 999);
  Object.assign(c, { x: 0, z: 1 });
  a.x = 10;
  b.x = 11;
  m.step(0.02);
  m.input(2, { pick: "guard" });
  m.step(0.02);
  assert.ok(c.hunter);
  assert.equal(c.armor, 2400);
});
test("classic airdrop lands, grants temporary primary and restores the loadout", () => {
  const m = round();
  step(m, 8);
  const o = m.progress.objective;
  assert.equal(o.lands, 33);
  const sim = m.players.get(1).sim;
  Object.assign(sim.me, { x: o.x, z: o.z });
  sim.ammo[0] = 19;
  sim.reserve[0] = 42;
  step(m, 2);
  assert.equal(sim.gun, gear[0]);
  step(m, 1.1);
  assert.equal(sim.gun, torrent);
  assert.equal(m.progress.objective, null);
  step(m, 18);
  assert.equal(sim.gun, gear[0]);
  assert.equal(sim.ammo[0], 19);
  assert.equal(sim.reserve[0], 42);
});
