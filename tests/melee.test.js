import test from "node:test";
import assert from "node:assert/strict";
import { Infection as Room, validKit } from "../server/infection.js";
import { initial, Match, gear, claw } from "../src/game.js";
import { edge } from "../src/combat.js";
import { defaults } from "../src/rules.js";
import {
  swing,
  meleePose,
  styleFor,
  paired,
  motionStats,
} from "../src/melee.js";
import { strains } from "../src/mutation.js";

test("six legal kits and slot reset without switching after the first attack", () => {
  assert.equal(defaults.length, 6);
  assert.ok(defaults.every(validKit));
  const m = new Match(initial);
  m.switch(2);
  m.cool = 0;
  assert.ok(m.heavy());
  assert.equal(m.me.motion.wind, true);
  assert.ok(m.changePack(5));
  assert.equal(m.slot, 0);
  assert.equal(m.gun.id, 11);
  assert.equal(m.charge, 0);
  assert.equal(m.me.motion, null);
  assert.equal(m.changePack(6), false);
  m.cool = 0;
  m.fire();
  assert.equal(m.changePack(2), false);
});

test("all blades, melee roles and strains have bounded, timed poses", () => {
  const kits = gear.filter((w) => !w.cap);
  assert.equal(kits.length, 8);
  const styles = new Set();
  const actors = [
    ...kits.map((w) => [w, {}]),
    [edge, { hunter: true }],
    [edge, { hunter: true, hunts: 2 }],
    [edge, { hunter: true, hunts: 4 }],
    [claw, { boss: true }],
    [claw, { runner: true }],
    ...strains.map((_, strain) => [claw, { strain }]),
    ...["blaze", "guard", "mist", "phantom"].map((elite, i) => [
      i < 2 ? edge : claw,
      { elite },
    ]),
  ];
  for (const [w, a] of actors) {
    const { id } = w;
    styles.add(styleFor(id, a)[0]);
    swing(a, w, 0);
    const r = meleePose(a, id, w.delay * 0.21);
    assert.ok(r.hit > 0 && r.trail > 0);
    assert.ok(
      Object.values(r).every(
        (x) => typeof x === "boolean" || Number.isFinite(x),
      ),
    );
    assert.equal(meleePose(a, id, w.delay), null);
    swing(a, w, 1, true, true);
    const { windup, recovery } = motionStats(w, a);
    if (a.boss) assert.equal(windup, 1.2);
    const prep = meleePose(a, id, 1 + windup * 0.95);
    assert.equal(prep.prep, 1);
    assert.equal(prep.trail, 0);
    swing(a, w, 1 + windup, true);
    const t = 1 + windup + 0.16 * recovery;
    const contact = meleePose(a, id, t);
    assert.ok(contact.hit > 1);
    if (paired(id)) assert.equal(meleePose(a, id, t, -1).x, -contact.x);
    assert.equal(meleePose(a, id, 1 + windup + recovery + 0.01), null);
    a.dead = 1;
    assert.equal(meleePose(a, id, t), null);
  }
  assert.equal(styles.size, actors.length);
});

test("alternating hands and cancelled wind-ups never persist across weapons", () => {
  const m = new Match({ ...initial, loadout: [1, 4, 7] });
  m.switch(2);
  m.cool = 0;
  m.fire();
  assert.equal(m.me.motion.side, 1);
  m.cool = 0;
  m.fire();
  assert.equal(m.me.motion.side, -1);
  assert.equal(meleePose(m.me, 7, 0.06), null);
  assert.ok(meleePose(m.me, 7, 0.06, -1));
  m.cool = 0;
  m.heavy();
  m.switch(0);
  assert.equal(m.me.motion, null);
  assert.equal(m.charge, 0);
});

test("custom sixth kit and charged pose are replicated to observers, conversion clears the old pose", () => {
  const packs = defaults.map((p) => [...p]);
  packs[5] = [2, 9, 17];
  const room = new Room(
    new Map([
      [0, { name: "A" }],
      [1, { name: "B", packs }],
      [2, { name: "C" }],
    ]),
    0,
    () => 0,
  );
  room.input(1, { pack: 5, slot: 2 });
  const other = () => room.snapshot(2).units.find((p) => p.id === 1);
  for (let i = 0; i < 1000; i++) room.step(0.02);
  assert.equal(other().held, 17);
  assert.equal(room.snapshot(1).pack, 5);
  room.input(1, { pack: 0, heavy: true });
  room.step(0.02);
  assert.equal(other().motion.wind, true);
  assert.equal(other().held, 17);
  for (let i = 0; i < 18; i++) room.step(0.02);
  assert.equal(other().motion.wind, false);
  assert.equal(other().motion.heavy, true);
  assert.deepEqual(other().motion, room.players.get(1).sim.me.motion);
  room.convert(room.players.get(1).sim.me, false, room.units[0]);
  room.step(0.02);
  assert.equal(other().held, claw.id);
  assert.equal(other().motion, undefined);
});
