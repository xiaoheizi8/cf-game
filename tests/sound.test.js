import test from "node:test";
import assert from "node:assert/strict";
import { soundscape } from "../src/sound.js";
import { fields } from "../src/maps.js";

// A deterministic graph probe; no audio device or network required.
function scene(map) {
  const sources = [];
  const node = () => {
    const param = {
      setValueAtTime(n) {
        this.value = n;
      },
      setTargetAtTime() {},
      exponentialRampToValueAtTime() {},
      linearRampToValueAtTime() {},
    };
    return {
      frequency: { ...param },
      gain: { ...param },
      pan: {},
      connect(next) {
        return next;
      },
      disconnect() {},
      start() {
        sources.push(this);
      },
      stop(t = 0) {
        this.end = t;
      },
    };
  };
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    createGain: node,
    createBufferSource: node,
    createOscillator: node,
    createStereoPanner: node,
    createBiquadFilter: node,
    createBuffer: () => ({ getChannelData: () => new Float32Array(32) }),
  };
  const p = { id: 0, x: 0, y: 0, z: 0, yaw: 0, hp: 100, max: 100, team: 0 };
  const game = { opts: { map }, me: p, all: [p], time: 100 };
  const sound = soundscape(ctx, game),
    gait = new Map();
  function tick(t) {
    ctx.currentTime = game.clock = t;
    sound.tick(gait);
  }
  return { sources, tick, p, game, gait, sound };
}

test("each map has a distinct sparse ambient phrase; alarms suppress it", () => {
  const signatures = new Set();
  for (let i = 0; i < fields.length; i++) {
    const { sources, tick, p, sound } = scene(i);
    tick(1);
    assert.equal(sources.length, 1);
    p.hp = 10;
    tick(4.1);
    assert.equal(sources.length, 3);
    p.hp = 100;
    tick(4.2);
    const phrase = sources.slice(3);
    assert.ok(phrase.length >= 2 && phrase.length <= 3);
    signatures.add(
      phrase.map((s) => (s.buffer ? "air" : s.frequency.value)).join(","),
    );
    tick(4.3);
    assert.equal(sources.length, 3 + phrase.length);
    sound.close();
  }
  assert.equal(signatures.size, fields.length);
});

test("launch feedback fires once, heavy landing gets a tail, muted pickups never replay", () => {
  const { sources, tick, p, sound, gait } = scene(5);
  p.air = true;
  p.dy = 7;
  tick(0.05);
  assert.equal(sources.length, 1);
  p.dy = 14;
  tick(0.1);
  tick(0.15);
  assert.equal(sources.length, 3);
  p.dy = -11;
  tick(0.7);
  p.air = false;
  gait.set(p.id, { contact: 2 });
  tick(0.8);
  assert.equal(sources.length, 6);
  gait.clear();
  p.picked = 3.2;
  p.pickup = 2;
  tick(1);
  tick(1.04);
  assert.equal(sources.length, 8);
  sound.mute(true);
  p.picked = 3.5;
  tick(1.3);
  sound.mute(false);
  tick(1.31);
  assert.equal(sources.length, 8);
  sound.close();
  sound.close();
  tick(5);
  assert.equal(sources.length, 8);
  assert.ok(sources.every((s) => s.end <= 1.31));
});

test("32 simultaneous contacts prioritize local and nearby actors; no delayed queue", () => {
  const { sources, tick, p, sound, gait, game } = scene(4);
  for (let i = 31; i >= 1; i--)
    game.all.push({ ...p, id: i, x: i * 0.3, team: 1, veil: i === 1 ? 2 : 0 });
  for (const a of game.all) gait.set(a.id, { contact: 1, speed: 5 });
  tick(0.1);
  assert.equal(sources.length, 1 + 2 + 6);
  gait.clear();
  tick(0.4);
  assert.equal(sources.length, 9);
  sound.close();
});
