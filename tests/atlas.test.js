import test from "node:test";
import assert from "node:assert/strict";
import { Match, initial, free, barrett, claw } from "../src/game.js";
import { fields, newDrops } from "../src/maps.js";
import { Infection, validKit } from "../server/infection.js";

const loadout = [barrett.id, 4, 6];
for (const [map, { name, radius }] of fields.entries()) {
  test(name + " spawn, perimeter and shared pickups", () => {
    const g = new Match({ ...initial, map });
    for (const unit of [...g.all, ...g.drops])
      assert.ok(free(unit, g.boxes, radius));
    const room = new Infection(
      Array.from({ length: 32 }, (_, id) => [id, {}]),
      map,
    );
    assert.deepEqual(room.drops, g.drops);
    for (const { sim } of room.players.values()) {
      assert.equal(sim.drops, room.drops);
      assert.equal(sim.radius, radius);
      assert.ok(free(sim.me, sim.boxes, radius));
    }
    const p = { x: 0, z: radius - 0.6 };
    g.move(p, 0, 0.1);
    assert.equal(p.z, radius - 0.5);
    g.move(p, 0, 0.1);
    assert.equal(p.z, radius - 0.5);
  });
}
test("B-90 resolves nearest two only, correct cost, zoom, cooldown and reload", () => {
  const events = [];
  const g = new Match({ ...initial, loadout, map: 3 }, (e) => events.push(e));
  assert.equal(g.gun, barrett);
  assert.ok(validKit(loadout));
  assert.ok(!validKit([claw.id, 4, 6]));
  const [far, mid, near, other] = g.all.slice(4);
  for (const [unit, z] of [
    [far, -12],
    [mid, 2],
    [near, 8],
  ])
    Object.assign(unit, { x: 0, z, hp: 500 });
  Object.assign(other, { x: 5, z: 7 });
  g.aim = true;
  assert.equal(g.zoom, 2);
  g.toggleZoom();
  assert.equal(g.zoom, 4);
  g.fire();
  g.fire();
  assert.deepEqual([near.hp, mid.hp, far.hp, other.hp], [315, 389, 500, 100]);
  assert.deepEqual(events, ["nova", "pierce", "hit", "hit"]);
  assert.equal(g.ammo[0], 6);
  g.load();
  g.control(barrett.load + 0.01, {});
  assert.equal(g.ammo[0], 7);
  g.switch(1);
  assert.equal(g.zoom, 1);
  assert.ok(!g.scoped);
});
test("B-90 cannot pierce covered targets", () => {
  const g = new Match({ ...initial, loadout, map: 4 });
  Object.assign(g.me, { x: 0, z: 6 });
  Object.assign(g.all[4], { x: 0, z: 4 });
  Object.assign(g.all[5], { x: 0, z: 0 });
  g.fire();
  assert.equal(g.all[4].hp, 0);
  assert.equal(g.all[5].hp, 100);
});
test("authoritative 32-player snow match enforces preparation, pierce and conversion", () => {
  const roster = Array.from({ length: 32 }, (_, i) => [
    i,
    i === 6 ? { loadout } : {},
  ]);
  const room = new Infection(roster, 3, () => 0);
  const g = room.players.get(6).sim;
  room.input(6, { tap: true });
  room.step(0.02);
  assert.equal(g.ammo[0], 6);
  assert.ok(room.units.every((a) => a.hp === 100));
  assert.deepEqual(
    room.snapshot(6).events.map((e) => e[0]),
    ["nova"],
  );
  for (let i = 1; i < 1100; i++) room.step(0.02);
  const [far, near] = room.units,
    p = room.units[6];
  Object.assign(p, { x: 0, z: 20 });
  Object.assign(far, { x: 0, z: -14 });
  Object.assign(near, { x: 0, z: 14 });
  room.input(6, { tap: true, aim: true, yaw: 0 });
  room.step(0.02);
  const state = room.snapshot(6);
  assert.equal(state.ammo[0], 5);
  assert.deepEqual(state.drops, newDrops(3));
  assert.deepEqual(
    state.events.map(([type]) => type),
    ["nova", "pierce", "hit", "hit"],
  );
  assert.deepEqual([near.hp, far.hp], [4200 - 185 * 4, 4200 - 111 * 4]);
  room.convert(p);
  assert.equal(g.gun, claw);
  assert.equal(g.zoom, 1);
});
