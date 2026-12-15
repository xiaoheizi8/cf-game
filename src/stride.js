// Shared displacement-driven phase for footsteps, the first-person view and leg posing.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const blend = (a, b, k) => a + (b - a) * k;
export function advance(g, p, dt) {
  const dx = p.x - (g.x ?? p.x),
    dz = p.z - (g.z ?? p.z);
  const d = Math.hypot(dx, dz),
    air = !!(p.air || p.jump);
  const reset = g.x == null || p.dead || g.dead || dt > 0.3 || d > 1.85;
  const turnDelta = (p.yaw || 0) - (g.yaw ?? p.yaw ?? 0);
  g.yaw = p.yaw || 0;
  g.x = p.x;
  g.z = p.z;
  g.dead = !!p.dead;
  g.contact = 0;
  if (reset)
    Object.assign(g, {
      phase: 0,
      weight: 0,
      forward: 0,
      side: 0,
      speed: 0,
      turn: 0,
      air,
      landing: 0,
      crouch: Number(!!p.crouch),
    });
  if (dt <= 0 || reset) return g;
  const speed = d / dt;
  g.landing = g.air && !air ? 1 : Math.max(0, g.landing - dt * 5);
  if (!air && g.air) g.contact = 2;
  g.air = air;
  const k = 1 - Math.exp(-dt * 17);
  const yawRate = Math.atan2(Math.sin(turnDelta), Math.cos(turnDelta)) / dt;
  g.turn = blend(
    g.turn,
    clamp(yawRate * 0.056, -0.32, 0.32),
    1 - Math.exp(-dt * 10),
  );
  g.crouch = blend(g.crouch, Number(!!p.crouch), k);
  g.speed = blend(g.speed, Math.min(13, speed), k);
  g.weight = blend(g.weight, air ? 0 : clamp(g.speed / 1.45, 0, 1), k);
  if (air || d < 0.00001) return g;
  const s = Math.sin(p.yaw),
    c = Math.cos(p.yaw);
  const turn = g.weight < 0.12 ? 1 : k;
  g.forward = blend(g.forward, (dx * s - dz * c) / d, turn);
  g.side = blend(g.side, (dx * c + dz * s) / d, turn);
  // A full stride contains two footfalls. Lengthen it as pace increases.
  const before = Math.floor(g.phase * 2);
  g.phase += d / clamp(1.04 + g.speed * 0.33, 1.32, 4.7);
  if (!g.contact && before !== Math.floor(g.phase * 2) && g.weight > 0.25)
    g.contact = 1;
  g.phase %= 1;
  return g;
}
export function legPose(g, side) {
  const phase = (g.phase + (side > 0 ? 0.5 : 0)) % 1;
  const run = clamp((g.speed - 2) / 5, 0, 1);
  const span = clamp(1.04 + g.speed * 0.33, 1.32, 4.7);
  const stance = Math.min(blend(0.49, 0.22, run), 0.72 / span);
  const flight = clamp((phase - stance) / (1 - stance), 0, 1);
  const reach = span * stance * 0.5;
  const sweep =
    (phase <= stance ? 1 - (2 * phase) / stance : -Math.cos(Math.PI * flight)) *
    reach *
    g.weight;
  const lift = Math.sin(Math.PI * flight) ** 2 * g.weight;
  const landing = g.landing;
  const air = g.air ? 1 : 0;
  const x = sweep * g.side + 0.018 * side;
  const front = sweep * g.forward + (side < 0 ? 0.24 : -0.16) * air;
  const drop =
    0.753 -
    g.weight * (0.08 + 0.025 * Math.cos(g.phase * 4 * Math.PI)) -
    0.12 * landing -
    0.32 * (g.crouch || 0);
  const height =
    drop - lift * (0.11 + 0.17 * run) - air * (side < 0 ? 0.28 : 0.12);
  const length = clamp(Math.hypot(front, x, height), 0.08, 0.7809);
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
  const hip = phi + Math.atan2(front, Math.hypot(x, height));
  return {
    hip,
    knee,
    roll: Math.atan2(x, height),
    toe: -lift * 0.42 - air * 0.3,
    pelvis: drop + 0.129,
  };
}
