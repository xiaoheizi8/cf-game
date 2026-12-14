import { WebSocketServer, WebSocket } from "ws";
import { randomInt } from "node:crypto";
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
      ws.send(JSON.stringify(msg));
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
        map: r.map,
        id,
        host: members[0].id,
        members,
      });
  }
  function finish(r) {
    const match = r.match;
    for (const [id, c] of r.clients) {
      send(c.ws, match.snapshot(id));
      c.ready = false;
    }
    r.match = null;
    lobby(r);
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
        if (!["create", "join"].includes(m.op)) return;
        if (m.op === "create") {
          if (rooms.size >= 100) return fail("房间已满，请稍后再试");
          let code;
          do code = String(randomInt(100000, 1000000));
          while (rooms.has(code));
          room = {
            code,
            map: Number.isInteger(m.map) && maps[m.map] ? m.map : 0,
            clients: new Map(),
          };
          rooms.set(code, room);
        } else {
          const found = rooms.get(m.code);
          if (!found) return fail("房间不存在，请核对房间号");
          if (found.match) return fail("本局已开始，请等待下一局");
          if (found.clients.size >= 8) return fail("房间已满");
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
          loadout: validKit(m.loadout) ? m.loadout : initial.loadout,
          touch: !!m.touch,
        };
        room.clients.set(id, { ws, profile, ready: true });
        return lobby(room);
      }
      if (room.match) {
        if (m.op === "input") room.match.input(id, m);
        return;
      }
      if (m.op === "ready") {
        room.clients.get(id).ready = true;
        return lobby(room);
      }
      if (m.op !== "start" || id !== room.clients.keys().next().value) return;
      if (
        room.clients.size < 2 ||
        [...room.clients.values()].some((c) => !c.ready)
      )
        return fail("至少两人且全员准备后才能开始");
      const roster = new Map([...room.clients].map(([k, c]) => [k, c.profile]));
      room.match = new Infection(roster, room.map);
      for (const [uid, c] of room.clients)
        send(c.ws, { op: "start", state: room.match.snapshot(uid) });
    });
    ws.on("close", () => {
      if (!room) return;
      room.clients.delete(id);
      if (!room.clients.size) {
        rooms.delete(room.code);
        return;
      }
      if (room.match) {
        room.match.leave(id);
        if (room.clients.size === 1 && room.match.winner == null)
          room.match.winner = room.match.units[0].team;
        if (room.match.winner != null) finish(room);
      } else lobby(room);
    });
  });
  const timer = setInterval(() => {
    for (const room of rooms.values()) {
      const match = room.match;
      if (!match) continue;
      match.step(0.02);
      match.step(0.02);
      if (match.winner != null) finish(room);
      else for (const [id, c] of room.clients) send(c.ws, match.snapshot(id));
    }
  }, 40);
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
