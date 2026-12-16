// Shared displacement-driven phase for footsteps, the first-person view and leg posing.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const blend = (a, b, k) => a + (b - a) * k;
const smooth = (v) => {
  const u = clamp(v, 0, 1);
  return u * u * (3 - 2 * u);
};
const wrapped = (v) => Math.atan2(Math.sin(v), Math.cos(v));
const strains = [
  [1, 0.12, 0.86],
  [1.1, 0.05, 0.66],
  [1.15, 0.24, 1.19],
  [0.83, 0.02, 0.57],
  [1.07, 0.18, 1.27],
  [0.95, 0.09, 1.02],
];
const normal = [1, 0, 1],
  warden = [1.09, 0, 1];

// Only the rendered height is common to flat maps, multilevel maps and remote
// snapshots. Track it during flight so elevators don't trigger a jump pose.
function airborne(g, air, vertical, dt) {
  if (air) {
    if (!g.air) {
      g.lead = Math.cos(g.phase * Math.PI * 2) * g.forward < 0 ? 1 : -1;
      g.vertical = vertical;
      g.dropSpeed = 0;
    } else {
      g.vertical = blend(g.vertical, vertical, 1 - Math.exp(-dt * 24));
    }
    g.dropSpeed = Math.max(g.dropSpeed, -g.vertical);
  } else if (g.air) {
    g.contact = 2;
    g.impactSpeed = clamp(g.dropSpeed / 9, 0.22, 1);
    g.landAge = 0;
  }
  g.landAge += dt;
  // Let the knees absorb the landing before extending, even at low frame rates.
  g.landing =
    g.landAge < 0.27
      ? g.impactSpeed *
        smooth(g.landAge / 0.065) *
        (1 - smooth((g.landAge - 0.065) / 0.205))
      : 0;
  g.lift = blend(g.lift, Number(air), 1 - Math.exp(-dt * (air ? 17 : 32)));
  g.rise = clamp(g.vertical / 5, -1, 1) * g.lift;
  g.air = air;
}

// One impulse per replicated hit. A damped spring preserves the current pose
// when a second hit arrives during recovery, even after switching detail tiers.
function react(g, p, dt) {
  if (p.hitUntil && p.hitUntil !== g.lastHit) {
    const loss = Math.max(0, g.hp - p.hp);
    const strength = loss
      ? clamp(0.42 + loss / (p.max || g.hp), 0.42, 1)
      : 0.28;
    g.kick = Math.min(55, Math.max(0, g.kick) + 52 * strength * (1 - g.hit));
    g.lastHit = p.hitUntil;
  }
  g.hp = p.hp;
  if (!g.kick && !g.hit) return;
  const decay = Math.exp(-dt * 21);
  const impulse = (g.kick + 21 * g.hit) * dt;
  g.hit = Math.min(1, (g.hit + impulse) * decay);
  g.kick = (g.kick - 21 * impulse) * decay;
  if (g.hit < 1e-4 && Math.abs(g.kick) < 0.002) g.hit = g.kick = 0;
}

export function advance(g, p, dt, infected = false) {
  const [length, hunch, swing] = infected
    ? strains[p.boss ? 3 : p.runner ? 2 : (p.strain ?? 0)] || strains[0]
    : p.hunter
      ? warden
      : normal;
  g.stride = length;
  g.hunch = hunch;
  g.armSwing = swing;
  const dx = p.x - (g.x ?? p.x),
    dz = p.z - (g.z ?? p.z),
    y = (p.y || 0) + (p.jump || 0),
    dy = y - (g.y ?? y);
  const d = Math.hypot(dx, dz),
    air = !!(p.air || p.jump);
  // Preserve the last stance while the fall animation takes over.
  if (p.dead && g.x != null) {
    g.dead = true;
    g.contact = 0;
    return g;
  }
  const reset =
    g.x == null || g.dead || dt > 0.3 || d > 1.85 || Math.abs(dy) > 3;
  const turnDelta = (p.yaw || 0) - (g.yaw ?? p.yaw ?? 0);
  g.yaw = p.yaw || 0;
  g.x = p.x;
  g.y = y;
  g.z = p.z;
  g.dead = !!p.dead;
  g.contact = 0;
  if (reset)
    Object.assign(g, {
      phase: 0,
      facing: g.yaw,
      brake: 0,
      sprint: 0,
      lift: air ? 1 : 0,
      weight: 0,
      forward: 0,
      side: 0,
      speed: 0,
      turn: 0,
      pivot: 0,
      vertical: 0,
      dropSpeed: 0,
      lead: -1,
      rise: 0,
      landAge: 1,
      slope: 0,
      kick: 0,
      hit: 0,
      hp: p.hp,
      lastHit: p.hitUntil,
      air,
      landing: 0,
      bend: Number(!!p.crouch),
      crouch: Number(!!p.crouch),
    });
  if (dt <= 0 || reset) return g;
  const speed = d / dt,
    k = 1 - Math.exp(-dt * 17);
  const shortest = wrapped(g.yaw - g.facing);
  g.facing += clamp(shortest * (1 - Math.exp(-dt * 24)), -dt * 14, dt * 14);
  // Resolve displacement in the same frame as the visible hips during turns.
  const s = Math.sin(g.facing),
    c = Math.cos(g.facing);
  const forward = d ? (dx * s - dz * c) / d : 0,
    side = d ? (dx * c + dz * s) / d : 0;
  const reverse = speed > 2 && g.forward * forward + g.side * side < -0.35;
  const stop = !air && !g.air && (speed < 0.6 || reverse);
  const brake = stop ? clamp((g.speed - 2) * 0.23, 0, 1) : 0;
  g.brake = blend(
    g.brake,
    brake,
    1 - Math.exp(-dt * (brake > g.brake ? 31 : 13)),
  );
  g.sprint = blend(
    g.sprint,
    !air ? clamp((speed - 4.4) / 2.6, 0, 1) : 0,
    1 - Math.exp(-dt * 9),
  );
  const slope = !air && !g.air && d > 0.005 ? clamp(dy / d, -0.6, 0.6) : 0;
  g.slope = blend(g.slope, slope, k);
  airborne(g, air, clamp(dy / dt, -19, 19), dt);
  react(g, p, dt);
  const yawRate = wrapped(turnDelta) / dt;
  g.pivot = blend(g.pivot, clamp(shortest, -1, 1), k);
  g.turn = blend(
    g.turn,
    clamp(yawRate * 0.056, -0.32, 0.32),
    1 - Math.exp(-dt * 10),
  );
  const bend = 1 - Math.exp(-dt * 26);
  g.bend = blend(g.bend, Number(!!p.crouch), bend);
  g.crouch = blend(g.crouch, g.bend, bend);
  g.speed = blend(g.speed, Math.min(13, speed), k);
  g.weight = blend(g.weight, air ? 0 : clamp(g.speed / 1.45, 0, 1), k);
  if (air || d < 0.00001) return g;
  const turn = g.weight < 0.12 ? 1 : k;
  g.forward = blend(g.forward, forward, turn);
  g.side = blend(g.side, side, turn);
  // A full stride contains two footfalls. Lengthen it as pace increases.
  const before = Math.floor(g.phase * 2);
  g.phase += d / (g.stride * clamp(1.04 + g.speed * 0.33, 1.32, 4.7));
  if (!g.contact && before !== Math.floor(g.phase * 2) && g.weight > 0.25)
    g.contact = 1;
  g.phase %= 1;
  return g;
}
const arc = (phase, stance) =>
  phase <= stance
    ? 1 - (2 * phase) / stance
    : -Math.cos((Math.PI * (phase - stance)) / (1 - stance));
export function legPose(g, side, out = {}) {
  const phase = (g.phase + (side > 0 ? 0.5 : 0)) % 1;
  const run = clamp((g.speed - 2) / 5, 0, 1);
  const span = (g.stride || 1) * clamp(1.04 + g.speed * 0.33, 1.32, 4.7);
  const stance = Math.min(blend(0.49, 0.22, run), 0.72 / span);
  const flight = clamp((phase - stance) / (1 - stance), 0, 1);
  const reach = span * stance * 0.5;
  const sweep = arc(phase, stance) * reach * g.weight;
  const lift = Math.sin(Math.PI * flight) ** 2 * g.weight;
  const landing = g.landing || 0;
  const air = g.lift ?? Number(!!g.air);
  const lead = side === (g.lead || -1);
  const rise = g.rise || 0;
  const pivot = clamp(side * (g.pivot || 0), 0, 1) * (1 - g.weight) * (1 - air);
  // Shorter lateral steps. When the trailing foot closes, the leading
  // foot must keep at least the hip spacing to avoid crossing the shins.
  const crouch = g.crouch || 0;
  const width = 0.018 + 0.047 * crouch + 0.032 * landing;
  const across =
    g.side * side > 0
      ? Math.max(sweep, arc((phase + 0.5) % 1, stance) * reach * g.weight)
      : sweep;
  const x = side * width + 0.52 * g.side * across;
  const front =
    sweep * g.forward +
    (lead ? 0.19 * air + 0.07 * rise : -0.13 * air + 0.068 * rise) +
    0.065 * pivot;
  // Pelvis compression must be part of the leg solve. Moving the hips after
  // posing the knees would push both soles below the ground during a morph.
  const drop = Math.max(
    0.324,
    0.753 -
      g.weight * (0.08 + 0.025 * Math.cos(g.phase * 4 * Math.PI)) -
      0.125 * landing -
      0.058 * (g.brake || 0) -
      0.12 * (g.morph || 0) -
      0.32 * crouch,
  );
  const step =
    lift *
    (0.11 + 0.17 * run + 0.07 * Math.abs(g.slope || 0)) *
    (1 - 0.38 * crouch);
  const tuck = lead ? air * 0.19 + rise * 0.135 : air * 0.155 + rise * 0.025;
  const height = Math.max(0.155, drop - step - tuck - 0.072 * pivot);
  const length = Math.min(Math.hypot(front, x, height), 0.7809);
  // Solve the two segments, with the planted foot counter-rotating at the ankle.
  const upper = 0.4,
    lower = 0.381;
  const phi = Math.acos(
    clamp(
      (length * length + upper * upper - lower * lower) / (2 * upper * length),
      -1,
      1,
    ),
  );
  const knee = -Math.acos(
    clamp(
      (length * length - upper * upper - lower * lower) / (2 * upper * lower),
      -1,
      1,
    ),
  );
  out.hip = phi + Math.atan2(front, Math.hypot(x, height));
  out.knee = knee;
  out.roll = Math.atan2(x, height);
  out.toe =
    -Math.min(lift * 0.42, step * 3.3) -
    air * (lead ? 0.13 : 0.4) -
    rise * 0.105 -
    0.12 * pivot;
  out.pelvis = drop + 0.129;
  return out;
}
