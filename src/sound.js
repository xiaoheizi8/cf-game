import { lastStand } from "./stage.js";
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
  filter.frequency.value = [350, 240, 100, 520, 450, 460, 2700, 140, 560, 230][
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
  let lastMedal,
    lastObjective,
    lastDeath,
    infected = false;
  const melody = [110, 165, 220, 247, 196, 165, 147, 123.47];
  let phrase = -1,
    lastRank,
    wasSolo = false;
  let beat = -1,
    chime = 4;
  function foot(gait, vol, pan, ghost, actor) {
    if (!gait?.contact) return;
    if (actor.crouch) vol *= 0.36;
    const land = gait.contact === 2,
      impact = land ? 1.4 : 0.65 + Math.min(0.5, gait.speed * 0.07);
    ping(ghost ? 63 : land ? 76 : 102, vol * impact, 0.125, pan);
    const src = ctx.createBufferSource(),
      lp = ctx.createBiquadFilter(),
      env = ctx.createGain(),
      now = ctx.currentTime;
    src.buffer = buffer;
    lp.type = "bandpass";
    lp.frequency.value =
      actor.y > 0
        ? 1830
        : actor.y < 0
          ? 410
          : [1200, 950, 1430, 480, 1520, 1090, 670, 1650, 1920, 720][
              game.opts.map
            ] || 900;
    env.gain.setValueAtTime(vol * impact * 0.45, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.105);
    src.connect(lp).connect(env);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      env.connect(p).connect(master);
    } else env.connect(master);
    src.start(now, Math.random());
    src.stop(now + 0.11);
  }
  return {
    mute(value) {
      master.gain.setTargetAtTime(value ? 0 : 0.38, ctx.currentTime, 0.03);
    },
    tick(gaits) {
      const p = game.me,
        t = game.clock;
      if (p.dead) {
        if (!lastDeath) {
          ping(83, 0.41, 0.45);
          ping(53, 0.56, 0.7, 0, 0.13);
        }
        lastDeath = true;
        return;
      }
      lastDeath = false;
      const solo = lastStand(game);
      if (solo) {
        const step = Math.floor(t * 3.25);
        if (step !== phrase) {
          phrase = step;
          const f = melody[step % melody.length];
          ping(f, 0.16, 0.35, 0.19);
          if (step % 2 === 0) ping(step % 4 ? 82 : 55, 0.24, 0.36, -0.12);
          if (!wasSolo || step % 8 === 0) ping(440, 0.11, 1.34, -0.44);
        }
      }
      wasSolo = solo;
      const rank = p.hunter ? 10 : p.team && game.bio ? 1 + (p.evo || 0) : 0;
      if (rank && rank !== lastRank) {
        const notes = p.hunter ? [294, 440, 587, 880] : [164, 123, 82, 55];
        notes.forEach((n, i) => ping(n, 0.25, 0.54, 0, i * 0.093));
      }
      lastRank = rank;
      if (game.medal && game.medal !== lastMedal) {
        lastMedal = game.medal;
        const base = 260 + Math.min(6, game.chain || 1) * 51;
        [1, 1.5, 2].forEach((f, i) => ping(base * f, 0.22, 0.19, 0, i * 0.068));
      }
      if (game.opts.online && t >= PREP && !infected) {
        infected = true;
        ping(205, 0.44, 0.74);
        ping(205, 0.29, 0.62, 0, 0.4);
        ping(66, 0.43, 0.83, 0, 0.13);
      }
      if (game.objective?.lands && lastObjective !== game.objective.lands) {
        lastObjective = game.objective.lands;
        ping(162, 0.31, 1.33, -0.86);
        ping(124, 0.31, 1.7, 0.72, 0.66);
      }

      if (!solo && t > chime) {
        const note = [246, 196, 110, 349, 440, 392, 220, 130, 330, 147][
          game.opts.map
        ];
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
      foot(gaits.get(p.id), 0.18, 0, p.team && game.bio, p);
      for (const a of game.all) {
        if (a === p || a.dead || hidden(p, a, t)) continue;
        const x = a.x - p.x,
          z = a.z - p.z,
          d = Math.hypot(x, z, a.y - p.y || 0);
        if (d > 16) continue;
        const pan =
            (x * Math.cos(p.yaw) + z * Math.sin(p.yaw)) / Math.max(1, d),
          vol = 0.34 / (1 + d * 0.4);
        const old = cache.get(a.id) || {};
        if (a.flash > t && old.flash !== a.flash) ping(125, vol, 0.13, pan);
        foot(gaits.get(a.id), vol * 0.65, pan, a.team && game.bio, a);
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
