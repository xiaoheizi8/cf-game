import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { earnedXP, Match, initial, clear, dist, free } from "../src/game.js";
import {
  nextSite,
  advanceRelay,
  insideRelay,
  relayAt,
  relayRanks,
  sites,
  tickRelay,
  grantRelay,
} from "../src/relay.js";
import { Infection } from "../server/infection.js";
import { supplyWindow } from "../server/relay.js";
import { routePoints, routeView } from "../src/routeView.js";
import { debris } from "../src/debris.js";
import { focusSignal, signals } from "../src/signals.js";
import { fall, updateWorld } from "../src/world.js";

const hot = (mode = 0, map = 0) =>
  new Match({ ...initial, zone: 1, mode, map });
const place = (a, { x, y, z }) =>
  Object.assign(a, { x, y, z, shield: 0, dead: 0, air: false, jump: 0 });
function progress(g, steps) {
  for (let i = 0; i < steps; i++) {
    g.clock += 0.02;
    tickRelay(g, 0.02, clear);
  }
}

test("all 30 objectives are stable, open and reachable from all eight competitive spawns", () => {
  for (const [id, points] of sites.entries()) {
    const g = hot(0, id);
    updateWorld(g.world, 0, []);
    assert.equal(new Set(points.map((p) => p.letter)).size, 3);
    for (const site of points) {
      const p = { ...site };
      if (g.world) fall(g.world, p, 0, 0.04, false);
      assert.equal(p.y, site.y);
      assert.ok(!p.air && free(p, g.boxes, g.radius));
      for (const a of g.all) {
        const path = routePoints(g.guide, a, site, g.boxes);
        assert.ok(
          path.length > 1 && dist(path.at(-1), site) < 0.01,
          id + " " + site.letter + " spawn " + a.id,
        );
        assert.ok(path.every((n) => !n.edges));
      }
    }
  }
});
test("occupancy requires a living, unshielded unit on the actual floor with line of sight", () => {
  const r = relayAt(0, 0, 0, 30);
  const a = { x: 2, y: 0, z: 0, team: 0 };
  assert.ok(insideRelay(a, r, [], clear));
  for (const change of [
    { x: 2.51 },
    { dead: 1 },
    { out: true },
    { y: -4 },
    { y: 4 },
    { shield: 0.2 },
    { jump: 0.1 },
    { air: true },
  ]) {
    assert.ok(!insideRelay({ ...a, ...change }, r, [], clear));
  }
  assert.ok(!insideRelay(a, r, [{ x: 1, z: 0, w: 0.1, d: 2 }], clear));
});
test("contests freeze progress, empty points decay and enemies start their own charge", () => {
  const r = relayAt(0, 0, 0, 30),
    a = { x: 0, z: 0, team: 0 },
    b = { ...a, team: 1 };
  const tick = (units, dt) => advanceRelay(r, units, [], clear, dt);
  tick([a], 0.75);
  tick([b, a], 0.5);
  assert.ok(r.contested);
  assert.equal(r.charge, 0.75);
  tick([], 0.25);
  assert.equal(r.charge, 0.5);
  assert.equal(tick([b], 0.75), false);
  assert.equal(tick([b], 0.25), true);
  assert.equal(r.team, 1);
});
test("team scoring counts each second once and credits all holders up to the exact 30s boundary", () => {
  const g = hot();
  place(g.me, g.relay);
  place(g.all[1], g.relay);
  g.hurt(g.me, g.all[6], 9999);
  assert.equal(g.me.k, 1);
  assert.equal(g.score[0], 0);
  progress(g, 1500);
  assert.equal(g.relay.letter, "B");
  assert.deepEqual(g.score, [30, 0]);
  assert.equal(g.me.hold, 30);
  assert.equal(g.all[1].hold, 30);
  place(g.me, g.relay);
  progress(g, 750);
  assert.equal(g.done.win, true);
  assert.equal(g.done.hold, 45);
  assert.equal(earnedXP(g.done), 200);
  assert.deepEqual(g.done.score, [45, 0]);
  const classic = new Match({ ...initial });
  classic.hurt(classic.me, classic.all[6], 9999);
  assert.equal(classic.score[0], 1);
  assert.ok(!classic.relay);
});
test("FFA ranks by control, honours the score cap and counts the last tick at timeout", () => {
  const g = hot(1);
  g.me.k = 20;
  place(g.all[7], g.relay);
  progress(g, 900);
  assert.equal(relayRanks(g.all)[0].id, 7);
  assert.equal(g.done.win, false);
  assert.deepEqual(g.done.score, [0, 18]);
  for (const expected of [true, null, false]) {
    const game = hot(1);
    game.time = 0.02;
    game.clock = 179.98;
    game.relay = relayAt(0, 5, 150, 180);
    place(game.me, game.relay);
    game.relay.owner = 0;
    game.relay.charge = 0.98;
    game.score[4] = expected === true ? 0 : expected === null ? 1 : 2;
    game.step(0.02);
    assert.equal(game.done.win, expected);
    assert.equal(game.done.hold, 1);
  }
});
test("HUD only previews a real rotation, five seconds ahead", () => {
  const g = hot();
  g.clock = 24.99;
  assert.equal(nextSite(g), null);
  g.clock = 25;
  assert.equal(focusSignal(signals(g))?.next, "B");
  g.clock = 30;
  tickRelay(g, 0.02, clear);
  assert.equal(nextSite(g), null);
  g.clock = 59;
  g.time = 1;
  assert.equal(nextSite(g), null);
});
test("the Cinder approach bypasses the column and does not aim at the jump pad", () => {
  const g = hot(0, 9);
  const path = routePoints(g.guide, g.me, g.relay, g.boxes);
  const p = g.me;
  for (const b of path.slice(1)) {
    for (let i = 0; i < 300 && dist(p, b) > 0.1; i++) {
      p.yaw = Math.atan2(b.x - p.x, p.z - b.z);
      g.clock += 0.02;
      updateWorld(g.world, g.clock, [p]);
      g.control(0.02, { z: 1 });
      assert.ok(!p.air);
    }
    assert.ok(dist(p, b) <= 0.1);
  }
  assert.ok(insideRelay(p, g.relay, g.boxes, clear));
});
test("the last bot can rotate safely while all rivals are awaiting respawn", () => {
  for (const mode of [0, 1])
    for (const map of [0, 5]) {
      const g = hot(mode, map),
        a = g.all[3];
      for (const p of g.all) if (p !== a) p.dead = 2;
      g.bot(a, 0.02);
      assert.ok(a.push && a.node && Number.isFinite(a.x));
    }
});
test("a survival wave offers one signal, heals participants and resets during intermission", () => {
  const g = hot(2);
  assert.ok(!g.hot);
  g.clock = 3.98;
  tickRelay(g, 0.02, clear);
  assert.ok(!g.relay);
  g.clock = 4;
  tickRelay(g, 0.02, clear);
  assert.equal(g.relay.end, 26);
  place(g.me, g.relay);
  g.me.hp = 46;
  g.reserve[0] = 0;
  progress(g, 100);
  assert.equal(g.me.hp, 61);
  assert.equal(g.reserve[0], g.kit[0].cap);
  assert.ok(Math.abs(g.me.surge - 12) < 0.001);
  progress(g, 130);
  assert.ok(!g.relay);
  assert.equal(g.me.hp, 61);
  g.nextWave();
  g.clock += 4;
  tickRelay(g, 0.02, clear);
  assert.equal(g.relay.letter, "B");
  const bot = g.all[1];
  place(bot, g.relay);
  bot.hp = 10;
  progress(g, 100);
  assert.equal(g.relay.claimed, 1);
  assert.ok(bot.hp > 10);
  g.intermission = 2;
  tickRelay(g, 0.02, clear);
  assert.equal(g.relay, null);
});
test("special equipment keeps its own ammo while a stowed magazine is restored up to capacity", () => {
  const g = hot(2);
  const max = g.capacity(g.kit[0]);
  g.stowed = [0, max - 1];
  g.reserve[0] = 7;
  grantRelay(g, 12);
  assert.deepEqual(g.stowed, [0, max]);
  assert.equal(g.reserve[0], 7);
  assert.equal(g.me.hp, g.me.max);
});
for (const count of [16, 32])
  test(
    count +
      " participants receive authoritative beacon states, with one reward per window",
    () => {
      const room = new Infection(
        new Map(Array.from({ length: count }, (_, i) => [i, {}])),
        5,
        () => 0,
      );
      room.clock = 19.98;
      room.step(0.02);
      assert.ok(room.started);
      if (count === 32) assert.equal(room.initialCarriers.length, 6);
      const [a, b] = room.units.filter((p) => !p.team),
        enemy = room.units.find((p) => p.team);
      const own = room.players.get(a.id).sim;
      for (const p of room.units) Object.assign(p, { x: 0, z: 23, y: 0 });
      room.clock = 35.98;
      room.step(0.02);
      assert.equal(room.relay.letter, "B");
      const r = room.relay;
      for (const p of [a, b, enemy]) place(p, r);
      a.hp = b.hp = 35;
      own.reserve[0] = 0;
      const run = (n) => {
        for (let i = 0; i < n; i++) {
          room.clock += 0.02;
          supplyWindow(room, 0.02);
        }
      };
      run(130);
      assert.ok(r.contested);
      assert.equal(a.hp, 35);
      b.y -= 4;
      enemy.dead = 3;
      run(99);
      assert.equal(r.claimed, null);
      run(1);
      const snapshot = JSON.parse(room.encode(a.id));
      assert.equal(snapshot.relay.claimed, 0);
      assert.ok(snapshot.events.some(([name]) => name === "relay"));
      assert.equal(snapshot.reserve[0], own.kit[0].cap);
      assert.equal(a.hp, 35 + Math.ceil(a.max * 0.15));
      assert.equal(b.hp, 35);
      run(200);
      assert.equal(room.relay, null);
      assert.equal(own.reserve[0], own.kit[0].cap);
      room.clock = 76;
      supplyWindow(room, 0.02);
      assert.equal(room.relay.letter, "C");
      place(enemy, room.relay);
      enemy.hp = 10;
      run(100);
      assert.equal(room.relay.claimed, 1);
      assert.equal(enemy.hp, 10 + Math.ceil(enemy.max * 0.15));
      room.clock = 91;
      supplyWindow(room, 0.02);
      assert.equal(room.relay, null);
    },
  );
test("route markers follow manual selection, rotation and the replay boundary", () => {
  const g = hot(0, 5),
    scene = new T.Scene();
  const render = routeView(scene, g, false),
    mesh = scene.children[0];
  assert.equal(focusSignal(signals(g))?.key, "relay");
  render(1, null);
  assert.ok(mesh.visible && mesh.count <= 12);
  assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
  g.focusKey = "off";
  render(1.1, null);
  assert.ok(!mesh.visible && !g.relayPath);
  g.focusKey = undefined;
  g.clock = 30;
  tickRelay(g, 0.02, clear);
  render(30, null);
  assert.equal(g.relayPath.at(-1).y, 4);
  render(30.1, {});
  assert.ok(!mesh.visible);
});
test("particle instances stay within the budget and expire on rewind and idle frames", () => {
  for (const quality of [0, 1]) {
    const g = hot(0, 5),
      scene = new T.Scene();
    g.opts.quality = quality;
    const update = debris(scene, g),
      mesh = scene.children[0];
    const tick = (t) =>
      update(
        g.all,
        new Map(g.all.map((a) => [a.id, { shift: t }])),
        t,
        null,
        1,
      );
    for (let n = 0; n < 60; n++) tick(n / 60);
    assert.ok(mesh.count > 0 && mesh.count <= (quality ? 196 : 68));
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    update([], new Map(), 0.01, {}, 1);
    assert.equal(mesh.count, 0);
    update([], new Map(), 2, null, 1);
    assert.ok(!mesh.visible);
  }
});
