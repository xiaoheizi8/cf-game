import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { WebSocket } from "ws";
import * as T from "three";
import { Match, initial, free } from "../src/game.js";
import { bindRoom } from "../src/client.js";
import { signals, focusSignal } from "../src/signals.js";
import {
  pinAt,
  arrived,
  choosePoint,
  layers,
  describeRoute,
  callReady,
  rallyWait,
} from "../src/mapTools.js";
import { routeView } from "../src/routeView.js";
import { sites } from "../src/relay.js";
import { touchButtons } from "../src/thumb.js";
import { Infection } from "../server/infection.js";
import { attachRooms } from "../server/rooms.js";
const room = (map = 0) =>
  new Infection(
    new Map(Array.from({ length: 16 }, (_, i) => [i, { name: "P" + i }])),
    map,
    () => 0,
  );
const game = (map = 0) => new Match({ ...initial, map });
function step(g, state = {}, n = 1) {
  for (let i = 0; i < n; i++) {
    g.clock += 0.02;
    g.control(0.02, state);
  }
}

test("tap and release before a render still jumps once; landing buffer leaves other action queues untouched", () => {
  const input = {},
    touch = touchButtons(
      input,
      () => {},
      () => {},
      () => true,
    );
  const jump = touch.press("jump"),
    evt = { pointerId: 3, currentTarget: { setPointerCapture() {} } };
  jump.onPointerDown(evt);
  jump.onPointerUp(evt);
  assert.equal(input.jump, false);
  const g = game();
  step(g, input);
  assert.ok(g.jump > 0);
  step(g, {}, 27);
  assert.ok(g.jump > 0 && g.vy < 0);
  step(g, { hop: true });
  step(g, {}, 5);
  assert.ok(g.vy > 0);
  step(g, {}, 40);
  assert.equal(g.jump, 0);
  assert.equal(g.buffer, null);
  assert.equal(g.jumpBuffer, 0);
});
test("a late edge jump is allowed once; waiting or rising prevents extra jumps", () => {
  for (const n of [3, 6]) {
    const g = game(9);
    Object.assign(g.me, { x: -17, y: 4, z: 1.98, yaw: 0 });
    step(g, { z: -1 }, n);
    assert.ok(g.me.air && g.me.dy < 0);
    step(g, { hop: true });
    assert.equal(g.me.dy > 0, n === 3);
    const vy = g.me.dy;
    step(g, { hop: true });
    assert.ok(g.me.dy < vy);
    g.clearJump();
    assert.equal(g.jumpBuffer, 0);
  }
});
test("a brief online jump survives a neutral packet but is discarded when going idle", () => {
  const m = room(),
    p = m.units[0];
  m.input(0, { hop: true });
  m.input(0, { idle: true });
  m.step(0.02);
  assert.equal(p.jump, 0);
  m.input(0, { hop: true, jump: true, seq: 1 });
  m.input(0, { jump: false, seq: 2 });
  m.step(0.02);
  assert.ok(p.jump > 0);
  assert.equal(m.snapshot(0).ack, 2);
  for (let i = 0; i < 42; i++) m.step(0.02);
  assert.equal(p.jump, 0);
});
test("all ten maps accept reachable same-floor points, reject bad layers and keep the previous choice", () => {
  for (let i = 0; i < 10; i++) {
    const g = game(i);
    const scene = new T.Scene(),
      render = routeView(scene, g, false);
    for (const site of sites[i]) {
      assert.ok(pinAt(g, site.x, site.y, site.z), i + site.letter);
      assert.ok(layers(g).includes(g.pin.y));
      assert.equal(focusSignal(signals(g), g.focusKey).key, "pin");
      assert.ok(free(g.pin, g.boxes, g.radius));
      const marker = g.pin;
      assert.ok(!pinAt(g, NaN, 0, 0));
      assert.ok(!pinAt(g, 0, 90, 0));
      assert.ok(!pinAt(g, 400, 0, 0));
      assert.equal(g.pin, marker);
      render(1, null);
      assert.equal(g.routeKey, "pin");
      assert.ok(describeRoute(g.relayPath).length > 0);
      assert.ok(scene.children[1].visible);
    }
    choosePoint(g, null);
    render(1.3, null);
    assert.ok(!g.pin && !scene.children[1].visible);
    choosePoint(g, "box2");
    render(1.6, null);
    assert.equal(g.routeKey, "box2");
  }
});
test("level guidance distinguishes pad, slope and basement, and arrival checks walls and height", () => {
  const g = game(5);
  assert.ok(pinAt(g, -19, 4, 0));
  assert.equal(describeRoute(g.relayPath).via, "使用跳台");
  assert.ok(pinAt(g, 16, 4, 1));
  assert.equal(describeRoute(g.relayPath).via, "沿坡道上行");
  assert.ok(pinAt(g, 0, -4, 16));
  assert.equal(describeRoute(g.relayPath).via, "沿坡道下行");
  Object.assign(g.me, { ...g.pin, y: 0 });
  assert.equal(arrived(g, g.pin), false);
  Object.assign(g.me, g.pin);
  assert.ok(arrived(g, g.pin));
  const flat = game();
  flat.boxes = [{ x: 0, z: 0, w: 0.05, d: 3 }];
  Object.assign(flat.me, { x: -0.55, z: 0 });
  assert.equal(arrived(flat, { x: 0.55, z: 0 }), false);
});
test("personal choices survive ordinary updates, input ack prevents stale slot rollback, and role change clears pins", () => {
  const m = room(5),
    g = new Match({
      ...initial,
      mode: 2,
      online: true,
      map: 5,
      presentation: true,
    });
  const log = [];
  const snapshot = () => JSON.parse(m.encode(0));
  const link = {
    id: 0,
    first: snapshot(),
    pending: [],
    send: (msg) => log.push({ ...msg }),
  };
  const close = bindRoom(link, g);
  assert.ok(pinAt(g, -19, 4, 0));
  g.switch(1);
  g.step(0.016, { x: 0, z: 1, hop: true });
  const msg = log.at(-1);
  assert.ok(msg.hop && !("pin" in msg));
  assert.equal(msg.slot, 1);
  m.step(0.02);
  link.receive(snapshot());
  assert.ok(g.pin);
  assert.equal(g.slot, 1);
  m.input(0, msg);
  m.step(0.02);
  link.receive(snapshot());
  assert.ok(Number.isFinite(g.latency));
  g.load();
  g.idle();
  assert.equal(log.at(-1).load, false);
  assert.equal(log.at(-1).idle, true);
  m.convert(m.units[0], true);
  link.receive(snapshot());
  assert.equal(g.pin, null);
  close();
  assert.equal(link.receive, null);
});
test("team calls require a living caller, use the authoritative origin, enforce two cooldowns and expire", () => {
  const m = room(),
    [a, b, c] = m.units;
  c.team = 1;
  const where = { x: a.x, z: a.z, y: a.y };
  assert.ok(m.callRally(a.id));
  const mark = JSON.parse(m.encode(1)).rally;
  assert.equal(mark.by, 0);
  assert.equal(mark.until, 10);
  for (const k of ["x", "y", "z"]) assert.equal(mark[k], where[k]);
  assert.equal(m.snapshot(c.id).rally, null);
  assert.equal(m.callRally(b.id), false);
  assert.equal(m.callRally(a.id), false);
  const view = {
    me: a,
    opts: { online: true },
    clock: 0,
    rally: mark,
    rallyAt: m.snapshot(0).rallyAt,
  };
  assert.equal(rallyWait(view), 12);
  assert.equal(callReady(view), false);
  assert.ok(m.callRally(c.id));
  assert.equal(m.snapshot(a.id).rally.by, 0);
  m.clock = 4;
  assert.ok(m.callRally(b.id));
  m.convert(b, true);
  assert.equal(m.snapshot(a.id).rally, null);
  assert.equal(m.snapshot(b.id).rally.by, c.id);
  m.clock = 10;
  assert.equal(m.snapshot(c.id).rally, null);
  m.clock = 12;
  view.clock = 12;
  assert.ok(callReady(view));
  for (const key of ["dead", "out", "air", "jump"]) {
    a[key] = 1;
    assert.ok(!m.callRally(a.id));
    a[key] = 0;
  }
  assert.ok(m.callRally(a.id));
  m.leave(a.id);
  assert.equal(m.rally(0), null);
});
test(
  "real sockets receive the same rally after reconnect and ignore client supplied coordinates",
  { timeout: 6000 },
  async (t) => {
    const server = createServer(),
      close = attachRooms(server);
    t.after(() => {
      close();
      server.close();
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const open = async () => {
      const socket = new WebSocket(
        "ws://127.0.0.1:" + server.address().port + "/outbreak",
      );
      await once(socket, "open");
      return socket;
    };
    const wait = (ws, fn) =>
      new Promise((res) => {
        const read = (msg) => {
          const packet = JSON.parse(msg);
          if (fn(packet)) {
            ws.off("message", read);
            res(packet);
          }
        };
        ws.on("message", read);
      });
    const send = (ws, op, extras = {}) =>
      ws.send(JSON.stringify({ op, ...extras }));
    const host = await open(),
      peer = await open();
    send(host, "create", { size: 16, reconnect: true, map: 5 });
    const { code } = await wait(host, (p) => p.op === "room");
    send(peer, "join", { code, reconnect: true });
    const { id, token } = await wait(peer, (p) => p.op === "room");
    const both = Promise.all(
      [host, peer].map((ws) => wait(ws, (p) => p.op === "start")),
    );
    send(host, "start");
    const [start] = await both;
    const { x, z } = start.state.units[0];
    const received = wait(peer, (p) => p.op === "state" && p.rally);
    send(host, "rally", { x: 40000, z: 999, team: 1, by: 5 });
    const { rally } = await received;
    assert.equal(rally.x, x);
    assert.equal(rally.z, z);
    assert.equal(rally.by, 0);
    peer.terminate();
    await once(peer, "close");
    const reconnect = await open();
    send(reconnect, "resume", { code, id, token });
    const packet = await wait(reconnect, (p) => p.op === "resumed");
    assert.deepEqual(packet.state.rally, rally);
  },
);
