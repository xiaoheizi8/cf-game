import test from "node:test";
import assert from "node:assert/strict";
import { spawnPoints } from "../server/director.js";
import { Match, free, initial } from "../src/game.js";
import { fields, layout, newDrops } from "../src/maps.js";
import { sites } from "../src/relay.js";
import { canStand, updateWorld } from "../src/world.js";

test("compact routes stay symmetric and every spawn can reach all pickups and zones", () => {
  // The flood uses the same radius and clearance as the character controller.
  for (let map = 0; map < 5; map++) {
    const { radius } = fields[map];
    const boxes = layout(map);
    for (const b of boxes)
      assert.ok(
        boxes.some(
          (o) => o.x === -b.x && o.z === -b.z && o.w === b.w && o.d === b.d,
        ),
      );
    const cells = [{ x: 0, z: 0 }],
      seen = new Set([0]);
    const key = (x, z) => 2 * x + 256 * z;
    for (const { x, z } of cells) {
      for (const [dx, dz] of [
        [0.5, 0],
        [-0.5, 0],
        [0, 0.5],
        [0, -0.5],
      ]) {
        const cell = { x: x + dx, z: z + dz },
          id = key(cell.x, cell.z);
        if (!seen.has(id) && free(cell, boxes, radius)) {
          seen.add(id);
          cells.push(cell);
        }
      }
    }
    for (const point of [
      ...newDrops(map),
      ...spawnPoints(radius),
      ...sites[map],
    ]) {
      assert.ok(free(point, boxes, radius));
      assert.ok(
        seen.has(key(Math.round(2 * point.x) / 2, Math.round(2 * point.z) / 2)),
        fields[map].name,
      );
    }
  }
});

function traverse(g, start, end, t = 0) {
  const p = g.me;
  Object.assign(p, start, { air: false, dy: 0 });
  g.guide.reset(p);
  g.clock = t;
  const path = g.guide.path(start, end);
  assert.ok(path.length > 0);
  for (let i = 0; i < 1600; i++) {
    const n = g.guide(p, end);
    p.yaw = Math.atan2(n.x - p.x, p.z - n.z);
    g.clock += 0.02;
    updateWorld(g.world, g.clock, [p]);
    g.control(0.02, { z: n === p ? 0 : 1 });
    assert.ok(canStand(p, g.world));
    if (Math.hypot(p.x - end.x, p.z - end.z, p.y - end.y) < 0.25 && !p.air)
      return;
  }
  assert.fail(
    "Route stopped near " + [p.x, p.z, p.y] + " on " + fields[g.opts.map].name,
  );
}

for (const [map, from, to] of [
  [5, [-23, 15, 0], [-15, -12, 8]],
  [6, [2, -8, 4], [18, 0, 4]],
  [7, [17, 16, 0], [17, 0, 8]],
  [7, [17, 0, 8], [-17, 0, 8]],
  [8, [0, -19, 0], [0, -7, 4]],
  [8, [-16, -6, 4], [16, -6, 4]],
  [9, [-11, -18, 0], [-14, -3, 4]],
]) {
  test(
    "bidirectional raised route on " + fields[map].name + " from " + from,
    () => {
      const g = new Match({ ...initial, map });
      const point = ([x, z, y]) => ({ x, z, y });
      traverse(g, point(from), point(to));
      traverse(g, point(to), point(from));
    },
  );
}

test("multi-level zones have paths from every seat and stay reachable on rotation", () => {
  for (let map = 5; map <= 9; map++) {
    const g = new Match({ ...initial, map });
    for (const end of sites[map]) {
      for (const seat of spawnPoints(g.radius))
        assert.ok(g.guide.path(seat, end).length > 0);
      for (const start of sites[map])
        if (start !== end) traverse(g, start, end);
    }
  }
});
