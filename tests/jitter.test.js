import test from "node:test";
import assert from "node:assert/strict";
import { Playback } from "../src/playback.js";

// Replay the same 5 s of 25 Hz traffic against a fixed-rate display. The
// room moves at 6 m/s and packets arrive up to 26 ms late, sometimes in pairs.
function sample(fps, loss = 0) {
  const jitter = [0, 14, -6, 11, -9, 7, 0, 26, 0, -2, 23, 0, -7];
  const playback = new Playback();
  let packet = 0,
    units,
    count = 0;
  const stats = [0, 1].map(() => ({
    sum: 0,
    stalls: 0,
    peak: 0,
    last: 0,
    lag: 0,
  }));
  for (let frame = 0; frame < 5 * fps; frame++) {
    const t = frame / fps;
    while (packet * 0.04 + jitter[packet % jitter.length] / 1000 <= t + 1e-9) {
      const clock = packet * 0.04;
      packet++;
      if (loss && packet % loss === 0) continue;
      units = [0, 1].map((id) => ({ id, x: clock * 6, z: 0, yaw: 0 }));
      playback.receive(units, clock, 0);
    }
    units[0].yaw = t;
    playback.step(1 / fps);
    assert.equal(units[0].yaw, t);
    for (const { id, x } of units) {
      const s = stats[id];
      const speed = (x - s.last) * fps;
      s.last = x;
      if (t <= 0.5) continue;
      if (!id) count++;
      assert.ok(speed >= -1e-7, "coherent motion must never reverse");
      s.stalls += Number(speed < 0.05);
      s.peak = Math.max(s.peak, speed);
      s.sum += (speed - 6) ** 2;
      s.lag = Math.max(s.lag, t - x / 6);
    }
  }
  return stats.map((s) => ({ ...s, rms: Math.sqrt(s.sum / count) }));
}

test("uneven arrivals and missed snapshots preserve travel at 30, 60 and 120 Hz", (t) => {
  for (const fps of [30, 60, 120]) {
    for (const loss of [0, 11]) {
      const [local, remote] = sample(fps, loss);
      // The previous linear player stalled for 13 frames and had a 1.904 m/s
      // RMS speed error at 60 Hz with every eleventh snapshot missing.
      assert.equal(remote.stalls, 0);
      assert.ok(remote.rms < (loss ? 0.7 : 0.25));
      assert.ok(local.rms < (loss ? 1 : 0.3));
      assert.ok(remote.peak < 7 && local.peak < 8);
      assert.ok(remote.lag < 0.09 && local.lag < 0.08);
      if (fps === 60)
        t.diagnostic(
          `loss interval ${loss} / remote stalls ${remote.stalls} / speed RMS ${remote.rms.toFixed(3)} m/s`,
        );
    }
  }
});

function feed(local = false) {
  const stream = new Playback();
  const push = (clock, x, extra = {}) => {
    const a = { id: 1, x, z: 0, yaw: 0, ...extra };
    stream.receive([a], clock, local ? 1 : 0);
    return a;
  };
  return { stream, push };
}

test("late packets have one shared planar limit and ease to a complete stop", () => {
  for (const local of [false, true]) {
    const { stream, push } = feed(local);
    push(0, 0);
    push(0.04, 0.4, { z: 0.4 });
    stream.step(0.04);
    const moving = push(0.08, 0.8, { z: 0.8 });
    stream.step(0.055);
    const lead = Math.hypot(moving.x - 0.8, moving.z - 0.8);
    assert.ok(lead > 0 && lead <= 0.16 + 1e-8);
    stream.step(0.065);
    const stopped = push(0.12, 0.8, { z: 0.8 });
    let prev = stopped.x;
    for (let i = 0; i < 6; i++) {
      stream.step(0.01);
      assert.ok(stopped.x <= prev + 1e-8 && stopped.x >= 0.8 - 1e-8);
      prev = stopped.x;
    }
    assert.equal(stopped.x, 0.8);
    stream.step(0.5);
    assert.equal(stopped.x, 0.8);
  }
});

test("a vertical transition, a reversal and a short turn never coast past the new target", () => {
  const { stream, push } = feed();
  push(0, 0, { yaw: 3.1 });
  push(0.04, 0.35, { yaw: 3.12 });
  stream.step(0.04);
  const rising = push(0.08, 0.7, { yaw: -3.12, y: 0.7, air: true });
  for (let i = 0; i < 10; i++) {
    stream.step(0.01);
    assert.ok(rising.y <= 0.7 && rising.y >= 0);
    assert.ok(rising.yaw > 3.11 && rising.yaw < 3.18);
  }
  assert.equal(rising.x, 0.7);
  const landing = push(0.12, 0.5, { y: 0.2, air: false });
  for (let i = 0; i < 8; i++) {
    stream.step(0.01);
    assert.ok(landing.x <= 0.7 && landing.x >= 0.5);
    assert.ok(landing.y <= 0.7 && landing.y >= 0.2);
  }
  assert.equal(landing.y, 0.2);
  assert.equal(landing.x, 0.5);
});

test("a burst received while paused never plays back a multi-metre catch-up sprint", () => {
  const { stream, push } = feed();
  push(0, 0);
  let latest;
  for (let i = 1; i <= 6; i++) latest = push(0.04 * i, 0.4 * i);
  assert.equal(latest.x, 0.4 * 6);
  stream.step(0.016);
  assert.equal(latest.x, 0.4 * 6);
});

test("discontinuous snapshots discard stale motion, including a stalled renderer and reused seats", () => {
  const { stream, push } = feed(true);
  push(0, 0);
  push(0.04, 0.4);
  stream.step(0.04);
  const last = push(0.08, 0.8);
  stream.step(0.2);
  const held = last.x;
  stream.step(0.2);
  assert.equal(last.x, held);
  assert.equal(push(0.12, 0.9).x, 0.9);
  assert.equal(push(0.5, 1).x, 1);
  assert.equal(push(0.54, 1.5, { y: 4 }).x, 1.5);
  assert.equal(push(0.58, 4, { y: 4 }).x, 4);
  assert.equal(push(0.62, 4.2, { y: 4, team: 1 }).x, 4.2);
  assert.equal(push(0.66, 4.4, { y: 4, team: 1, dead: 1 }).x, 4.4);
  assert.equal(push(0.7, 4.5, { y: 4, team: 1 }).x, 4.5);
  assert.equal(push(0.74, 4.6, { y: 4, team: 1, hunter: true }).x, 4.6);
  stream.receive([], 0.78, 1);
  assert.equal(push(0.82, 4.75, { y: 4, team: 1, hunter: true }).x, 4.75);
});
