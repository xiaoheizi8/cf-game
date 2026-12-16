import { lastStand } from "./stage.js";
import { PREP } from "./rules.js";
import { hidden } from "./mutation.js";

// [air cutoff, footstep colour, seconds between distant sounds, landmark x/z]
const acoustics = [
  [390, 1200, 16, -23, -7], // quay
  [245, 950, 10, 9, -14], // foundry
  [165, 1430, 12, 0, 0], // reactor
  [690, 480, 9, 22, -22], // ice ridge
  [440, 1520, 11, -24, 8], // elevated transit
  [870, 1090, 8, 0, 6], // pool
  [620, 670, 18, -5, -15], // bell tower
  [180, 1650, 14, 0, 14], // marine lab
  [610, 1920, 12, 16, 0], // terminal
  [260, 720, 11, 16, -5], // cooling tower
];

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
  const id = game.opts.map ?? 0,
    [air, sole, interval, x, z] = acoustics[id] || acoustics[0];
  filter.frequency.value = air;
  gain.gain.value = 0.032;
  noise.connect(filter).connect(gain).connect(master);
  noise.start();

  const voices = new Set();
  let closed = false,
    muted = false;
  // The audio context is shared with the menus. Own just this match's sources.
  function play(src, output, vol, duration, pan, delay, attack) {
    const now = ctx.currentTime + delay,
      env = ctx.createGain();
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(vol, now + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    output.connect(env);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      env.connect(p).connect(master);
    } else env.connect(master);
    voices.add(src);
    src.onended = () => voices.delete(src);
    if (src.buffer) src.start(now, Math.random());
    else src.start(now);
    src.stop(now + duration);
  }
  function ping(freq, vol, length, pan = 0, delay = 0, end, attack = 0.004) {
    const o = ctx.createOscillator(),
      now = ctx.currentTime + delay;
    o.type = freq < 110 ? "triangle" : "sine";
    o.frequency.setValueAtTime(freq, now);
    o.frequency.exponentialRampToValueAtTime(
      end ?? freq * (freq < 150 ? 0.52 : 0.99),
      now + length,
    );
    play(o, o, vol, length, pan, delay, attack);
  }
  function wash(freq, end, vol, length, pan, delay = 0, attack = 0.004) {
    const src = ctx.createBufferSource(),
      bp = ctx.createBiquadFilter();
    const now = ctx.currentTime + delay;
    src.buffer = buffer;
    src.loop = true;
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(freq, now);
    bp.frequency.exponentialRampToValueAtTime(end, now + length);
    src.connect(bp);
    play(src, bp, vol, length, pan, delay, attack);
  }

  // Sparse gestures from world-space landmarks. No permanent oscillator banks.
  function landmark(p) {
    const dx = x - p.x,
      dz = z - p.z,
      d = Math.max(1, Math.hypot(dx, dz));
    const side = (dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw)) / d;
    const scale = (p.y < 0 ? 0.4 : 1) / (1 + d * 0.025);
    switch (id) {
      case 0: // foghorn
        ping(123, 0.094 * scale, 2.7, side, 0, 116, 0.34);
        ping(184, 0.054 * scale, 2.4, side, 0, 174, 0.32);
        break;
      case 1: // press, then a steam release
        ping(92, 0.14 * scale, 0.4, side);
        wash(1800, 350, 0.09 * scale, 1.2, side, 0.21, 0.09);
        break;
      case 2: // charge coils
        ping(156, 0.052 * scale, 1.5, side, 0, 315, 0.45);
        ping(233, 0.04 * scale, 1.1, -side, 0.34, 465, 0.32);
        break;
      case 3: // gust over the ridge
        wash(680, 1800, 0.1 * scale, 2.8, side, 0, 0.67);
        ping(513, 0.029 * scale, 2.1, side, 0.18, 421, 0.58);
        break;
      case 4: // passing transit
        ping(298, 0.046 * scale, 1.6, -side, 0, 149, 0.56);
        wash(1400, 310, 0.073 * scale, 1.7, side, 0.29, 0.37);
        break;
      case 5: // pool fountain
        wash(1800, 920, 0.039 * scale, 1.8, side, 0, 0.48);
        ping(475, 0.041 * scale, 0.19, side, 0.26, 773);
        ping(660, 0.036 * scale, 0.16, side, 0.4, 975);
        break;
      case 6: // church bell
        ping(220, 0.102 * scale, 3.2, side, 0, 220, 0.025);
        ping(444, 0.047 * scale, 2.9, side, 0, 443, 0.018);
        ping(593, 0.033 * scale, 1.7, side);
        break;
      case 7: // reflected sonar
        ping(805, 0.062 * scale, 1.4, side, 0, 756, 0.025);
        ping(805, 0.032 * scale, 1.5, -side, 0.42, 749, 0.04);
        break;
      case 8: // turbine fly-by
        wash(180, 710, 0.15 * scale, 2.5, -0.74, 0, 0.61);
        wash(610, 120, 0.16 * scale, 2.5, 0.74, 0.56, 0.51);
        ping(345, 0.034 * scale, 2.6, side, 0, 135, 0.69);
        break;
      case 9: // cooling ducts and debris
        wash(220, 95, 0.17 * scale, 1.9, side, 0, 0.29);
        wash(1820, 640, 0.045 * scale, 0.21, side, 0.32);
        wash(1400, 535, 0.033 * scale, 0.16, side, 0.47);
        break;
    }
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
    chime = 4,
    nextAir = 0;
  function foot(gait, vol, pan, ghost, actor) {
    if (!gait?.contact) return;
    if (actor.crouch) vol *= 0.36;
    const land = gait.contact === 2,
      impact = land ? 1.4 : 0.65 + Math.min(0.5, gait.speed * 0.07);
    ping(ghost ? 63 : land ? 76 : 102, vol * impact, 0.125, pan);
    const colour = actor.y > 0 ? 1830 : actor.y < 0 ? 410 : sole;
    wash(
      colour,
      land ? colour * 0.45 : colour,
      vol * impact * 0.45,
      land ? 0.17 : 0.105,
      pan,
    );
  }

  let lastPickup = game.me.picked,
    boosting = false,
    fallSpeed = 0;
  function localSounds(p, gait, t) {
    // The local player has authoritative vertical velocity in both modes.
    const climbing = !!p.air && p.dy > 9;
    if (climbing && !boosting) {
      wash(180, 2100, 0.17, 0.39, 0, 0, 0.045);
      ping(136, 0.115, 0.36, 0, 0, 555, 0.055);
    }
    boosting = climbing;
    if (p.air) fallSpeed = Math.max(fallSpeed, -p.dy || 0);
    else {
      if (gait?.contact === 2 && fallSpeed > 8)
        ping(62, Math.min(0.22, fallSpeed * 0.013), 0.27, 0, 0.04, 34);
      fallSpeed = 0;
    }
    if (p.picked && p.picked !== lastPickup && p.picked > t + 1.86) {
      // Battle plays the initial pickup click. Resolve it into a tier-specific interval.
      const base = [392, 523, 659][p.pickup];
      if (base) {
        ping(base, 0.11, 0.21, 0, 0.07);
        ping(base * 1.5, 0.09, 0.26, 0, 0.16);
      }
    }
    lastPickup = p.picked;
  }
  // A crowded room can have 31 contacts on the same simulation tick.
  // Keep nearby cues first and discard excess events rather than queueing them.
  const pending = [];
  let tokens = 3,
    lastAudio = 0;
  function nearby(p, gaits, t) {
    tokens = Math.min(3, tokens + Math.max(0, t - lastAudio) * 18);
    lastAudio = t;
    pending.length = 0;
    for (const a of game.all) {
      if (a === p || a.dead || hidden(p, a, t)) continue;
      const gait = gaits.get(a.id);
      let event = cache.get(a.id);
      const flash = a.flash > t && a.flash !== event?.flash;
      if (!flash && !gait?.contact) continue;
      const d = Math.hypot(a.x - p.x, a.z - p.z, (a.y || 0) - (p.y || 0));
      if (d > 16) continue;
      if (!event) cache.set(a.id, (event = {}));
      if (flash) event.flash = a.flash;
      if (tokens < 1 || voices.size >= 20) continue;
      event.distance = d;
      event.actor = a;
      event.fire = flash;
      pending.push(event);
    }
    if (!pending.length) return;
    pending.sort((a, b) => a.distance - b.distance);
    const c = Math.cos(p.yaw),
      s = Math.sin(p.yaw);
    for (const event of pending) {
      if (tokens < 1 || voices.size >= 20) break;
      const a = event.actor,
        d = event.distance;
      const pan = ((a.x - p.x) * c + (a.z - p.z) * s) / Math.max(1, d);
      const vol = 0.3 / (1 + d * 0.4);
      if (event.fire) ping(125, vol, 0.13, pan);
      else foot(gaits.get(a.id), vol * 0.65, pan, a.team && game.bio, a);
      tokens--;
    }
  }
  function stopVoices(at) {
    for (const src of voices) src.stop(at);
    voices.clear();
  }
  return {
    mute(value) {
      if (closed || value === muted) return;
      muted = value;
      const now = ctx.currentTime;
      master.gain.setTargetAtTime(value ? 0 : 0.38, now, 0.012);
      if (value) stopVoices(now + 0.045);
      else {
        lastPickup = game.me.picked;
        fallSpeed = 0;
      }
    },
    tick(gaits) {
      if (closed || muted || ctx.state === "suspended") return;
      const p = game.me,
        t = game.clock;
      if (p.dead) {
        if (!lastDeath) {
          ping(83, 0.41, 0.45);
          ping(53, 0.56, 0.7, 0, 0.13);
        }
        lastDeath = true;
        fallSpeed = 0;
        boosting = false;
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

      const urgent =
        (game.opts.online && t >= PREP - 5 && t < PREP) ||
        p.hp < p.max * 0.25 ||
        game.time < 6;
      // Filtering and level automation only need a slow control rate.
      if (t >= nextAir) {
        nextAir = t + 0.25;
        const exposure = p.y < 0 ? 0.48 : 1 + Math.min(0.5, (p.y || 0) * 0.035);
        const breeze = exposure * (1 + 0.15 * Math.sin(t * 0.91 + id));
        filter.frequency.setTargetAtTime(air * breeze, ctx.currentTime, 0.24);
        gain.gain.setTargetAtTime(
          (solo || urgent ? 0.016 : 0.032) * breeze,
          ctx.currentTime,
          0.15,
        );
      }
      if (!solo && !urgent && t > chime && voices.size < 12) {
        landmark(p);
        chime = t + interval;
      }
      if (urgent && Math.floor(t) !== beat) {
        beat = Math.floor(t);
        ping(84, 0.6, 0.24);
        ping(68, 0.45, 0.21, 0, 0.18);
        if (game.opts.online && t < PREP) ping(580, 0.17, 0.21);
      }
      const gait = gaits.get(p.id);
      localSounds(p, gait, t);
      foot(gait, 0.18, 0, p.team && game.bio, p);
      nearby(p, gaits, t);
    },
    close() {
      if (closed) return;
      closed = true;
      stopVoices(ctx.currentTime);
      noise.stop();
      master.disconnect();
    },
  };
}
