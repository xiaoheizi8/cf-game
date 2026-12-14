import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import { attachRooms } from "../server/rooms.js";

test(
  "pure 32-seat room rejects early starts and has no bots",
  { timeout: 10000 },
  async (t) => {
    const server = createServer(),
      close = attachRooms(server);
    t.after(() => {
      close();
      server.close();
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const players = [];
    async function player() {
      const ws = new WebSocket(
        "ws://127.0.0.1:" + server.address().port + "/outbreak",
      );
      await once(ws, "open");
      players.push(ws);
      return ws;
    }
    function wait(ws, op) {
      return new Promise((resolve) => {
        function handle(msg) {
          const m = JSON.parse(msg);
          if (m.op === op) {
            ws.off("message", handle);
            resolve(m);
          }
        }
        ws.on("message", handle);
      });
    }
    const host = await player();
    host.send(
      JSON.stringify({
        op: "create",
        size: 32,
        fill: false,
        variant: 1,
        trinket: 1,
      }),
    );
    const { code } = await wait(host, "room");
    host.send(JSON.stringify({ op: "start" }));
    assert.match((await wait(host, "error")).message, /满员/);
    for (let i = 1; i < 32; i++) {
      const peer = await player();
      peer.send(JSON.stringify({ op: "join", code }));
      const { members } = await wait(peer, "room");
      assert.equal(members.length, i + 1);
    }
    const ready = Promise.all(players.map((ws) => wait(ws, "start")));
    host.send(JSON.stringify({ op: "start" }));
    for (const packet of await ready) {
      assert.equal(packet.state.units.length, 32);
      assert.equal(packet.state.variant, 1);
      assert.deepEqual(packet.state.drops, []);
      assert.ok(packet.state.units.every((p) => !p.bot && !p.team));
    }
  },
);
