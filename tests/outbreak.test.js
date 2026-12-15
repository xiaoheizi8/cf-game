import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { WebSocket } from "ws";
import {
  initial,
  Match,
  claw,
  maps,
  clear,
  layout,
  newDrops,
} from "../src/game.js";
import { Infection } from "../server/infection.js";
import { attachRooms } from "../server/rooms.js";

const match = (count = 2) =>
  new Infection(
    Array.from({ length: count }, (_, id) => [id, { name: "P" + id }]),
    0,
    () => 0,
  );
function advance(m, seconds) {
  for (let i = 0; i < seconds * 50; i++) m.step(0.02);
}
test("all drop locations are accessible on each map", () => {
  for (let map = 0; map < maps.length; map++)
    for (const d of newDrops(map)) assert.ok(clear(d, d, layout(map), 0.48));
});
test("healing, timed power and energy, and shared cooldown", () => {
  const m = match(3),
    a = m.players.get(0).sim,
    b = m.players.get(1).sim;
  m.clock = 20;
  m.started = true;
  m.convert(m.units[2], true);
  for (const sim of [a, b]) Object.assign(sim.me, { x: 0, z: 0 });
  m.step(0.02);
  assert.equal(a.me.power, 30.02);
  assert.equal(b.me.power, 0);
  assert.equal(m.snapshot(0).drops[1].ready, m.snapshot(1).drops[1].ready);
  Object.assign(a.me, { x: -5, z: 12, hp: 28 });
  m.step(0.02);
  assert.equal(a.me.hp, 78);
  Object.assign(a.me, { x: 5, z: -12 });
  a.ammo[0] = 1;
  m.step(0.02);
  a.fire();
  assert.equal(a.ammo[0], 30);
  a.clock = 34;
  a.cool = 0;
  a.fire();
  assert.equal(a.ammo[0], 29);
  b.clock = 43;
  b.collect();
  assert.equal(b.me.power, 53);
});
test("new loadout supports chaining, slow and multi-target melee", () => {
  const m = new Match({ ...initial, loadout: [8, 9, 10] });
  const [a, b] = m.all.slice(4);
  Object.assign(a, { x: 0, z: 13 });
  Object.assign(b, { x: 0.55, z: 13 });
  m.fire();
  assert.deepEqual([a.hp, b.hp], [61, 80]);
  m.switch(1);
  m.cool = 0;
  m.fire();
  assert.equal(a.slow, 1.5);
  m.switch(2);
  m.cool = 0;
  m.fire();
  assert.equal(m.me.k, 0);
  m.control(0.18, {});
  assert.equal(m.me.k, 1);
  assert.equal(b.hp, 4);
});
test("one initial carrier, conversion, claw-only role and team win", () => {
  const m = match(3);
  advance(m, 19);
  assert.ok(m.units.every((a) => !a.team));
  advance(m, 3);
  const [a, b, c] = m.units;
  assert.equal(a.team, 1);
  assert.equal(m.players.get(0).sim.gun, claw);
  Object.assign(a, { x: 0, z: 13 });
  Object.assign(b, { x: 0, z: 11 });
  m.input(0, { fire: true, yaw: 0 });
  m.step(0.02);
  assert.equal(b.hp, 100);
  advance(m, 0.2);
  assert.equal(b.hp, 50);
  advance(m, 1);
  m.input(0, { tap: true, yaw: 0 });
  m.step(0.02);
  assert.equal(b.team, 0);
  advance(m, 0.2);
  assert.equal(b.team, 1);
  assert.equal(m.players.get(1).sim.gun, claw);
  assert.equal(m.winner, undefined);
  m.damage(b, c, 100);
  assert.equal(m.winner, 1);
  assert.equal(m.snapshot(0).personal, true);
  assert.equal(m.snapshot(1).personal, true);
  assert.equal(m.snapshot(2).personal, false);
});
test("infected respawn and humans win on timeout", () => {
  const m = match();
  advance(m, 22);
  const [a, b] = m.units;
  m.damage(b, a, 250);
  assert.equal(a.dead, 3);
  advance(m, 3.1);
  assert.equal(a.hp, 240);
  advance(m, 96);
  assert.equal(m.winner, 0);
});
test(
  "isolated WebSocket guests, 16-player cap, host migration and shared state",
  { timeout: 8000 },
  async (t) => {
    const http = createServer(),
      stop = attachRooms(http);
    http.listen(0, "127.0.0.1");
    await once(http, "listening");
    t.after(() => {
      stop();
      http.close();
    });
    async function connect() {
      const ws = new WebSocket(
        "ws://127.0.0.1:" + http.address().port + "/outbreak",
      );
      await once(ws, "open");
      return ws;
    }
    function until(ws, op, check = () => true) {
      return new Promise((resolve) => {
        function handler(bytes) {
          const packet = JSON.parse(bytes);
          if (packet.op === op && check(packet)) {
            ws.off("message", handler);
            resolve(packet);
          }
        }
        ws.on("message", handler);
      });
    }
    const send = (ws, op, v = {}) => ws.send(JSON.stringify({ op, ...v }));
    const host = await connect();
    send(host, "create", { map: 2 });
    const { code } = await until(host, "room");
    const guests = [];
    for (let i = 0; i < 15; i++) {
      const peer = await connect();
      send(peer, "join", { code });
      const info = await until(peer, "room");
      assert.equal(info.members.length, i + 2);
      guests.push(peer);
    }
    const extra = await connect();
    send(extra, "join", { code });
    assert.match((await until(extra, "error")).message, /已满/);
    const next = until(guests[0], "room", (r) => r.host === 1);
    host.close();
    await next;
    send(guests[0], "start");
    const s = await Promise.all(guests.map((ws) => until(ws, "start")));
    assert.equal(s[0].state.units.length, 16);
    send(extra, "join", { code });
    assert.match((await until(extra, "error")).message, /已开始/);
    send(guests[0], "input", { yaw: 0, z: 1 });
    const moved = await until(
      guests[2],
      "state",
      (p) => p.units.find((a) => a.id === 1).z < -16.51,
    );
    assert.equal(moved.units[0].id, 1);
  },
);
