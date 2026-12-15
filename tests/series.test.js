import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import { attachRooms } from "../server/rooms.js";
import { Infection } from "../server/infection.js";
import { initial, Match } from "../src/game.js";
import { createWorld, walk, trace } from "../src/world.js";
import { Echo, observe, award } from "../src/echo.js";
import { closeRound, nextRound, selectCarriers } from "../src/series.js";

const roster = (n) =>
  new Map(
    Array.from({ length: n }, (_, i) => [
      i,
      { ...initial, name: "P" + i, skin: i % 4 },
    ]),
  );
test("32 seats rotate the two carriers and preserve per-seat scores for three rounds", () => {
  let series = { number: 1, total: 3, table: [], results: [] };
  for (let r = 1; r <= 3; r++) {
    const m = new Infection(roster(32), 0, () => 0);
    m.previousCarriers = series.carriers || [];
    m.clock = 19.98;
    m.step(0.02);
    assert.equal(m.initialCarriers.length, 2);
    assert.ok(!m.initialCarriers.some((i) => m.previousCarriers.includes(i)));
    m.units[17].k = r;
    m.winner = 0;
    const summary = closeRound(m, series);
    assert.equal(summary.number, r);
    assert.equal(summary.table[0].id, 17);
    assert.equal(summary.table[0].k, (r * (r + 1)) / 2);
    assert.equal(summary.results.length, r);
    assert.equal(summary.roundMvp.k, r);
    assert.equal(summary.carriers.length, 2);
    series = nextRound(summary);
  }
  assert.equal(
    selectCarriers([{ id: 1 }, { id: 2 }], 1, [1, 2], () => 0.5).length,
    1,
  );
});
test("the anomaly is applied once and late drops can be rare", () => {
  const m = new Infection(roster(16), 0, () => 0.1);
  m.clock = 19.98;
  m.step(0.02);
  m.clock = 29.98;
  m.step(0.02);
  assert.equal(m.progress.objective.rare, false);
  m.clock = 51.98;
  m.step(0.02);
  assert.equal(m.anomaly.kind, "surge");
  const stop = m.anomaly.until;
  m.clock = 59.98;
  m.step(0.02);
  assert.equal(m.progress.objective.rare, true);
  assert.equal(m.anomaly.until, stop);
});
test("crouch slows movement, replicates and lowers the obstruction ray", () => {
  const m = new Infection(roster(16), 0);
  m.input(0, { crouch: true, z: 1, yaw: 0 });
  m.step(0.02);
  const p = m.units[0];
  assert.equal(m.snapshot(1).units[0].crouch, true);
  assert.equal(m.snapshot(0).units[1].skin, 1);
  assert.ok(16.5 - p.z < 0.06 && p.z < 16.5);
  const w = {
      solids: [{ x: 0, z: 1, y: 0, h: 1.25, w: 2, d: 0.1 }],
      floors: [],
    },
    contact = {};
  assert.ok(!trace(w, { x: 0, z: 0 }, { x: 0, z: 2 }));
  assert.ok(
    trace(
      w,
      { x: 0, z: 0, crouch: true },
      { x: 0, z: 2, crouch: true },
      0,
      contact,
    ),
  );
  assert.ok(Math.abs(contact.y - 1.08) < 1e-6);
});
test("hotel's return staircase is traversable up to the helipad", () => {
  const w = createWorld(5),
    p = { x: -15, z: -15.5, y: 0 };
  for (let i = 0; i < 5; i++) {
    for (const [dx, dz] of [
      [0, -1],
      [-1, 0],
      [0, 1],
      [1, 0],
    ])
      for (let j = 0; j < 50; j++) walk(w, p, dx * 0.1, dz * 0.1, 0, 30);
    assert.ok(Math.abs(p.y - (i + 1) * 4) < 0.01);
  }
  for (let j = 0; j < 39; j++) walk(w, p, 0, 0.1, 0, 30);
  for (let j = 0; j < 60; j++) walk(w, p, 0.1, 0, 0, 30);
  assert.ok(p.x > -10 && p.y === 20);
});
test("bounded replay ignores cloaked enemies, interpolates poses and allows cycling teammates", () => {
  const g = new Match({ ...initial, map: 0, mode: 0 });
  g.echo = new Echo();
  g.all[6].veil = 10;
  for (let j = 0; j < 500; j++) {
    g.clock += 0.01;
    g.me.x += 0.01;
    g.echo.step(g, 0.01);
  }
  assert.ok(g.echo.frames.length <= 48);
  assert.ok(!g.echo.frames.some((f) => f.sample.some((p) => p.id === 6)));
  g.feed = [{ id: 5, victim: 0, t: g.clock }];
  g.me.dead = 2;
  g.echo.step(g, 0.02);
  assert.equal(g.echo.clip.focus, 5);
  const x = g.me.x;
  g.echo.play(0.4);
  assert.ok(g.echo.clip.progress > 0);
  assert.equal(x, g.me.x);
  g.echo.play(3);
  assert.equal(g.echo.clip, null);
  assert.notEqual(observe(g).id, observe(g, true).id);
  g.lastNemesis = "P";
  award(g, { name: "P", critical: true });
  assert.match(g.medal.text, /复仇.*爆头/);
  award(g, { name: "Q" });
  assert.match(g.medal.text, /2 连杀/);
});
test(
  "dropped websocket reclaims its private seat, without restarting the round",
  { timeout: 8000 },
  async (t) => {
    const server = createServer(),
      close = attachRooms(server);
    t.after(() => {
      close();
      server.close();
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    async function player() {
      const ws = new WebSocket(
        "ws://127.0.0.1:" + server.address().port + "/outbreak",
      );
      await once(ws, "open");
      return ws;
    }
    async function send(ws, msg) {
      ws.send(JSON.stringify(msg));
      return JSON.parse((await once(ws, "message"))[0]);
    }
    const host = await player();
    const { id, token, code } = await send(host, {
      op: "create",
      reconnect: true,
      rounds: 3,
      size: 16,
      fill: true,
    });
    assert.ok(token);
    const peer = await player();
    const room = await send(peer, { op: "join", code, reconnect: true });
    assert.ok(!JSON.stringify(room).includes(token));
    const start = await send(host, { op: "start" });
    assert.equal(start.state.round.total, 3);
    host.terminate();
    await once(host, "close");
    const next = await player();
    const resumed = await send(next, { op: "resume", id, token, code });
    assert.equal(resumed.op, "resumed");
    assert.equal(resumed.state.units.length, 16);
    assert.equal(resumed.state.round.number, 1);
    assert.equal(resumed.state.units[id].name, start.state.units[id].name);
  },
);
