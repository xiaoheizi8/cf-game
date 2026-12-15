// Exercise a private loopback room. This measures server delivery, not rendered FPS.
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { WebSocket } from "ws";
import { attachRooms } from "../server/rooms.js";
import { fields } from "../src/maps.js";

const map = Number(process.argv[2] ?? 8);
if (!Number.isInteger(map) || !fields[map]) throw Error("无效地图编号");
const server = createServer();
const close = attachRooms(server);
const players = [],
  samples = [];
let frame = 0,
  invalid = 0,
  timer;
server.listen(0, "127.0.0.1");
await once(server, "listening");
async function connect(code) {
  const ws = new WebSocket(
    "ws://127.0.0.1:" + server.address().port + "/outbreak",
  );
  const client = { ws, received: 0, clock: 0 };
  players.push(client);
  await once(ws, "open");
  const result = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("房间加入超时")), 5000);
    ws.on("error", reject);
    ws.on("message", (msg) => {
      const m = JSON.parse(msg);
      if (m.op === "room") {
        clearTimeout(timeout);
        resolve(m.code);
      }
      if (m.op === "error") {
        clearTimeout(timeout);
        reject(Error(m.message));
      }
      if (m.op !== "state") return;
      const now = performance.now();
      if (client.received) samples.push(now - client.last);
      client.last = now;
      client.received++;
      if (
        m.clock <= client.clock ||
        m.units.length !== 32 ||
        m.units.filter((a) => a.trinket != null).length !== 1
      )
        invalid++;
      client.clock = m.clock;
    });
  });
  ws.send(
    JSON.stringify(
      code
        ? { op: "join", code }
        : { op: "create", map, size: 32, fill: false },
    ),
  );
  return result;
}
try {
  const code = await connect();
  for (let i = 1; i < 32; i++) await connect(code);
  players[0].ws.send(JSON.stringify({ op: "start" }));
  timer = setInterval(() => {
    frame++;
    for (const [i, { ws }] of players.entries())
      if (ws.readyState === WebSocket.OPEN)
        ws.send(
          JSON.stringify({
            op: "input",
            x: 0.22,
            z: 0.9,
            yaw: i * 0.32 + frame * 0.015,
            slot: i % 3,
            fire: frame > 500,
            alt: i % 6 === 2 && frame > 520,
          }),
        );
  }, 40);
  await wait(26000);
  const connected = players.filter(
    (p) => p.ws.readyState === WebSocket.OPEN,
  ).length;
  const minClock = Math.min(...players.map((p) => p.clock));
  samples.sort((a, b) => a - b);
  const percentile = (x) =>
    Math.round(samples[Math.floor(x * samples.length)] * 10) / 10;
  console.log({
    map: fields[map].name,
    connected,
    invalid,
    minClock,
    minPackets: Math.min(...players.map((p) => p.received)),
    medianMs: percentile(0.5),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
  });
  if (connected !== 32 || minClock < 24 || invalid) process.exitCode = 1;
} finally {
  clearInterval(timer);
  for (const { ws } of players) ws.terminate();
  close();
  server.close();
}
