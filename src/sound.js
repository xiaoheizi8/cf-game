import { PREP } from "./rules.js";
import { hidden } from "./mutation.js";
export function soundscape(context, game) {
  const ctx = context,
    cache = new Map();
  const master = ctx.createGain();
  master.gain.value = 0.38;
  master.connect(ctx.destination);
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain();
  noise.buffer = buffer;
  noise.loop = true;
  filter.type = "lowpass";
  filter.frequency.value = [350, 240, 100, 520, 450, 460, 2700, 140][
    game.opts.map
  ];
  gain.gain.value = 0.041;
  noise.connect(filter).connect(gain).connect(master);
  noise.start();
  function ping(freq, vol, length, pan = 0, delay = 0) {
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      now = ctx.currentTime + delay;
    o.type = freq < 110 ? "triangle" : "sine";
    o.frequency.setValueAtTime(freq, now);
    o.frequency.exponentialRampToValueAtTime(
      freq * (freq < 150 ? 0.52 : 0.99),
      now + length,
    );
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + length);
    o.connect(g);
    if (ctx.createStereoPanner) {
      const s = ctx.createStereoPanner();
      s.pan.value = pan;
      g.connect(s).connect(master);
    } else g.connect(master);
    o.start(now);
    o.stop(now + length);
  }
  let beat = -1,
    chime = 4,
    step = 0;
  return {
    mute(value) {
      master.gain.setTargetAtTime(value ? 0 : 0.38, ctx.currentTime, 0.03);
    },
    tick(moving) {
      const p = game.me,
        t = game.clock;
      if (p.dead) return;
      if (t > chime) {
        const note = [246, 196, 110, 349, 440, 392, 220, 130][game.opts.map];
        ping(note, 0.096, 2.6, -0.45);
        ping(note * 1.5, 0.071, 1.9, 0.57, 0.21);
        chime = t + 13;
      }
      if (
        ((game.opts.online && t >= PREP - 5 && t < PREP) ||
          p.hp < p.max * 0.25 ||
          game.time < 6) &&
        Math.floor(t) !== beat
      ) {
        beat = Math.floor(t);
        ping(84, 0.6, 0.24);
        ping(68, 0.45, 0.21, 0, 0.18);
        if (t < PREP) ping(580, 0.17, 0.21);
      }
      if (moving && !p.air && !p.jump && t > step) {
        ping(96, 0.21, 0.09);
        step = t + 0.31;
      }
      for (const a of game.all) {
        if (a === p || a.dead || hidden(p, a, t)) continue;
        const x = a.x - p.x,
          z = a.z - p.z,
          d = Math.hypot(x, z, a.y - p.y || 0);
        if (d > 16) continue;
        const pan =
            (x * Math.cos(p.yaw) + z * Math.sin(p.yaw)) / Math.max(1, d),
          vol = 0.34 / (1 + d * 0.4);
        const old = cache.get(a.id) || { x: a.x, z: a.z, next: 0 };
        if (a.flash > t && old.flash !== a.flash) ping(125, vol, 0.13, pan);
        if (
          Math.hypot(old.x - a.x, old.z - a.z) > 1.7 &&
          old.next < t &&
          !a.air
        ) {
          ping(a.team && game.bio ? 64 : 93, vol * 0.64, 0.1, pan);
          old.x = a.x;
          old.z = a.z;
          old.next = t + 0.22;
        }
        old.flash = a.flash;
        cache.set(a.id, old);
      }
    },
    close() {
      noise.stop();
      master.disconnect();
    },
  };
}
