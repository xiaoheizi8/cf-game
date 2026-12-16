import { WebSocketServer, WebSocket } from "ws";
import { fillRoster } from "./director.js";
import { closeRound, nextRound } from "../src/series.js";
import { randomBytes, randomInt } from "node:crypto";
import { Infection, validKit } from "./infection.js";
import { initial, maps } from "../src/game.js";
export function attachRooms(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  const rooms = new Map();
  function upgrade(req, socket, head) {
    if (req.url !== "/outbreak") return;
    if (
      req.headers.origin &&
      !["https://" + req.headers.host, "http://" + req.headers.host].includes(
        req.headers.origin,
      )
    )
      return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws));
  }
  server.on("upgrade", upgrade);
  function send(ws, msg) {
    if (ws.readyState === WebSocket.OPEN) {
      if (ws.bufferedAmount > 512000) return ws.terminate();
      ws.send(typeof msg === "string" ? msg : JSON.stringify(msg));
    }
  }
  function lobby(r) {
    const members = [...r.clients].map(([id, c]) => ({
      id,
      name: c.profile.name,
      ready: c.ready,
    }));
    for (const [id, { ws }] of r.clients)
      send(ws, {
        op: "room",
        code: r.code,
        token: r.clients.get(id).token,
        map: r.map,
        variant: r.variant,
        size: r.size,
        fill: r.fill,
        tempo: r.tempo,
        id,
        host: members[0].id,
        members,
      });
  }
  function start(r) {
    r.between = 0;
    const roster = new Map([...r.clients].map(([k, c]) => [k, c.profile]));
    if (r.fill) fillRoster(roster, r.size, r.tempo, r.level);
    const match = (r.match = new Infection(
      roster,
      r.map,
      Math.random,
      r.variant,
    ));
    match.previousCarriers = r.series.carriers || [];
    match.round = {
      number: r.series.number,
      total: r.series.total,
      results: r.series.results,
    };
    r.nextFrame = performance.now() + 40;
    for (const [id, c] of r.clients)
      send(c.ws, { op: "start", state: match.snapshot(id) });
  }
  function finish(r) {
    const match = r.match;
    if (r.between) return;
    r.series = closeRound(match, r.series);
    const continuing =
      r.series.number < r.series.total && (r.fill || r.clients.size === r.size);
    if (continuing) r.between = performance.now() + 6500;
    for (const [id, c] of r.clients) {
      send(c.ws, {
        ...match.snapshot(id),
        summary: r.series,
        nextIn: continuing ? 6.5 : 0,
      });
      c.ready = false;
    }
    if (!continuing) {
      r.match = null;
      lobby(r);
    }
  }
  function removeSeat(room, id) {
    room.clients.delete(id);
    if (!room.clients.size) {
      rooms.delete(room.code);
      return;
    }
    if (!room.match) {
      lobby(room);
      return;
    }
    room.match.leave(id);
    if (room.between) return;
    if (room.match.units.length === 1 && room.match.winner == null)
      room.match.winner = room.match.units[0].team;
    if (room.match.winner != null) finish(room);
  }
  wss.on("connection", (ws) => {
    let room,
      id,
      rate = 0,
      last = Date.now();
    ws.alive = true;
    ws.on("pong", () => (ws.alive = true));
    ws.on("error", () => ws.terminate());
    const fail = (message) => send(ws, { op: "error", message });
    ws.on("message", (buf) => {
      if (Date.now() - last >= 1000) {
        last = Date.now();
        rate = 0;
      }
      if (++rate > 120) return ws.close(1008);
      let m;
      try {
        m = JSON.parse(buf);
      } catch {
        return fail("消息格式错误");
      }
      if (!m || typeof m !== "object") return;
      if (!room) {
        if (m.op === "resume") {
          const found = rooms.get(m.code);
          const seat = found?.clients.get(m.id);
          if (!seat?.token || m.token !== seat.token || !found.match)
            return fail("重连窗口已结束");
          room = found;
          id = m.id;
          const prev = seat.ws;
          seat.ws = ws;
          seat.expires = 0;
          if (prev !== ws) prev.close();
          const state = room.match.snapshot(id);
          if (room.between)
            Object.assign(state, {
              summary: room.series,
              nextIn: Math.max(0.1, (room.between - performance.now()) / 1000),
            });
          return send(ws, { op: "resumed", state });
        }
        if (!["create", "join"].includes(m.op)) return;
        if (m.op === "create") {
          if (rooms.size >= 100) return fail("房间已满，请稍后再试");
          let code;
          do code = String(randomInt(100000, 1000000));
          while (rooms.has(code));
          room = {
            code,
            variant: [1, 2].includes(m.variant) ? m.variant : 0,
            size: m.size === 32 ? 32 : 16,
            fill: m.fill !== false,
            level: [0, 1, 2, 3].includes(m.level) ? m.level : 1,
            tempo: [0, 1, 2].includes(m.tempo) ? m.tempo : 1,
            map: Number.isInteger(m.map) && maps[m.map] ? m.map : 0,
            rounds: m.rounds === 3 ? 3 : 1,
            clients: new Map(),
          };
          rooms.set(code, room);
        } else {
          const found = rooms.get(m.code);
          if (!found) return fail("房间不存在，请核对房间号");
          if (found.match) return fail("本局已开始，请等待下一局");
          if (found.clients.size >= found.size) return fail("房间已满");
          room = found;
        }
        id = 0;
        while (room.clients.has(id)) id++;
        let name = typeof m.name === "string" ? m.name.trim().slice(0, 10) : "";
        if (!name) name = "玩家";
        const used = [...room.clients.values()].map((c) => c.profile.name);
        while (used.includes(name)) name += "#" + (id + 1);
        const profile = {
          name,
          tempo: room.tempo,
          skin: [0, 1, 2, 3].includes(m.skin) ? m.skin : 0,
          trinket: [0, 1, 2, 3, 4].includes(m.trinket) ? m.trinket : 0,
          strain: m.strain,
          packs:
            Array.isArray(m.packs) &&
            [initial.packs.length - 1, initial.packs.length].includes(
              m.packs.length,
            ) &&
            m.packs.every(validKit)
              ? initial.packs.map((kit, i) => m.packs[i] ?? kit)
              : initial.packs,
          pack:
            Number.isInteger(m.pack) && !!initial.packs[m.pack] ? m.pack : 0,
          loadout: validKit(m.loadout) ? m.loadout : initial.loadout,
          touch: !!m.touch,
        };
        room.clients.set(id, {
          ws,
          profile,
          ready: true,
          token: m.reconnect ? randomBytes(20).toString("hex") : undefined,
        });
        return lobby(room);
      }
      if (room.clients.get(id)?.ws !== ws) return;
      if (room.match) {
        if (room.between) return;
        if (m.op === "input") room.match.input(id, m);
        if (m.op === "rally") room.match.callRally(id);
        return;
      }
      if (m.op === "ready") {
        room.clients.get(id).ready = true;
        return lobby(room);
      }
      if (m.op !== "start" || id !== room.clients.keys().next().value) return;
      if (
        (!room.fill && room.clients.size < room.size) ||
        [...room.clients.values()].some((c) => !c.ready)
      )
        return fail("纯真人房间需满员，所有玩家准备后才能开始");
      room.series = { number: 1, total: room.rounds, results: [], table: [] };
      start(room);
    });
    ws.on("close", (code) => {
      const seat = room?.clients.get(id);
      if (!seat || seat.ws !== ws) return;
      if (seat.token && room.match && code !== 1000 && code !== 1008) {
        seat.expires = performance.now() + 12000;
        room.match.input(id, {
          yaw: room.match.players.get(id)?.sim.me.yaw || 0,
        });
        return;
      }
      removeSeat(room, id);
    });
  });
  // Timer callbacks can arrive late on Windows. Advance against the monotonic
  // clock and broadcast only the newest frame after a short scheduling stall.
  const timer = setInterval(() => {
    const now = performance.now();
    for (const room of rooms.values()) {
      for (const [id, c] of room.clients)
        if (c.expires && c.expires <= now) removeSeat(room, id);
      if (!room.clients.size) continue;
      if (room.between) {
        if (now >= room.between) {
          if (!room.fill && room.clients.size < room.size) {
            room.match = null;
            room.between = 0;
            lobby(room);
          } else {
            room.series = nextRound(room.series);
            start(room);
          }
        }
        continue;
      }
      const match = room.match;
      if (!match || now < room.nextFrame) continue;
      room.nextFrame = Math.max(room.nextFrame, now - 160);
      do {
        match.step(0.02);
        match.step(0.02);
        room.nextFrame += 40;
      } while (room.nextFrame <= now && match.winner == null);
      if (match.winner != null) finish(room);
      else
        for (const [id, c] of room.clients) {
          // Leave transient events queued when a slow connection is catching up.
          if (c.ws.bufferedAmount > 512000) {
            c.ws.terminate();
            continue;
          }
          if (c.ws.bufferedAmount > 96000) continue;
          send(
            c.ws,
            room.clients.size > 1 ? match.encode(id) : match.snapshot(id),
          );
        }
    }
  }, 10);
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, 15000);
  const close = () => {
    clearInterval(timer);
    clearInterval(heartbeat);
    server.off("upgrade", upgrade);
    for (const ws of wss.clients) ws.terminate();
    wss.close();
  };
  server.once("close", close);
  return close;
}
