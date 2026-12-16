import {
  advanceRelay,
  grantRelay,
  insideRelay,
  relayAt,
} from "../src/relay.js";
import { clear } from "../src/game.js";
import { notify } from "./progression.js";

// Each window can be resolved once. No client-provided site or capture counter.
export function supplyWindow(room, dt) {
  const t = room.clock;
  if (!room.full || !room.started || room.winner != null) return;
  const start = t >= 76 ? 76 : 36;
  if (t < start || t >= start + 15) {
    room.relay = null;
    return;
  }
  const round = room.round?.number || 1;
  if (room.lastWindow !== start) {
    room.lastWindow = start;
    const site = (round + (start === 76 ? 1 : 0)) % 3;
    room.relay = relayAt(room.map, site, start, start + 15, true);
  }
  const r = room.relay;
  if (!r || t >= r.end) {
    room.relay = null;
    return;
  }
  const boxes = room.players.values().next().value.sim.boxes;
  if (!advanceRelay(r, room.units, boxes, clear, dt)) return;
  r.end = Math.min(t + 1.6, r.end);
  for (const c of room.players.values()) {
    const a = c.sim.me;
    if (a.team !== r.claimed || !insideRelay(a, r, boxes, clear)) continue;
    grantRelay(c.sim, t);
    notify(a, "接通信标 · 恢复 15% · 加速 6 秒", t);
    if (!a.bot) c.events.push(["relay"]);
  }
}
