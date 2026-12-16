// Presentation only. Never send these interpolated coordinates to the room.
const angle = (d) => Math.atan2(Math.sin(d), Math.cos(d));
const axes = ["x", "z", "y", "jump", "yaw"];
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const displaced = (a, b) =>
  (a.x - b.x) ** 2 +
    (a.z - b.z) ** 2 +
    ((a.y || 0) - (b.y || 0)) ** 2 +
    ((a.jump || 0) - (b.jump || 0)) ** 2 >
  4;

// End slopes for a monotone cubic. Bound the slope relative to this
// segment so a stop, turn or change of floor cannot overshoot its end.
function slope(value, delta) {
  return delta ? delta * clamp(value / delta, 0, 2) : 0;
}
function track() {
  return {
    target: {},
    start: {},
    end: {},
    velocity: {},
    from: {},
    to: {},
    extra: 0,
    span: 0,
  };
}
export class Playback {
  constructor() {
    this.tracks = new Map();
    this.clock = null;
    this.elapsed = 0;
  }
  receive(units, clock, localId) {
    const interval = clock - this.clock;
    const elapsed = this.elapsed;
    const resetTime =
      this.clock == null || interval <= 0 || interval > 0.15 || elapsed > 0.15;
    this.clock = clock;
    this.elapsed = 0;
    const previous = this.tracks;
    this.tracks = new Map();
    for (const a of units) {
      const row = previous.get(a.id) || track();
      const { unit, target, start, end, velocity, from, to } = row;
      const local = a.id === localId;
      const reset =
        resetTime ||
        !unit ||
        row.local !== local ||
        a.dead ||
        unit.dead ||
        a.team !== unit.team ||
        !!a.hunter !== !!unit.hunter ||
        // A burst queued while paused can be many metres from the rendered
        // position even when each individual server step is small.
        displaced(a, target) ||
        displaced(a, unit);
      row.local = local;
      row.unit = a;
      this.tracks.set(a.id, row);
      if (reset) {
        for (const key of axes) target[key] = a[key] || 0;
        row.span = row.extra = 0;
        row.finished = true;
        continue;
      }
      // Reserve the bounded extra motion only for two agreeing horizontal
      // velocities. A floor change, a jump or a direction reversal cancels it.
      const vx = (a.x - target.x) / interval,
        vz = (a.z - target.z) / interval;
      const speed = Math.hypot(vx, vz);
      const before = row.span ? Math.hypot(velocity.x, velocity.z) : 0;
      const consistent =
        speed > 0.25 &&
        speed > before * 0.6 &&
        speed < before * 1.5 &&
        vx * velocity.x + vz * velocity.z > 0.95 * before * speed;
      const level =
        !unit.air &&
        !a.air &&
        !a.jump &&
        !target.jump &&
        (a.y || 0) === target.y;
      const budget =
        consistent && level ? Math.min(0.16 / speed, 0.68 * interval) : 0;
      // Reserve some of the same 16 cm budget for the local camera, which
      // always follows live input for heading and pitch.
      const camera = local ? Math.min(budget * 0.55, 0.014) : 0;
      row.lead = Math.min(budget - camera, 0.019);
      const pending = Math.max(0, row.span - elapsed);
      // Preserve unfinished travel during bursts. Slowly pay off excess
      // latency instead of fast-forwarding when two packets arrive together.
      const carry = pending - Math.max(0, pending - 0.022) * 0.08;
      const span = clamp(
        interval + carry - (consistent ? row.extra : 0),
        0.019,
        local ? 0.09 : 0.105,
      );
      let still = true;
      for (const key of axes) {
        if (key === "yaw" && local) continue;
        const next = a[key] ?? 0,
          prev = unit[key] ?? 0;
        const turn = key === "yaw";
        const raw = next - target[key];
        const rate = (turn ? angle(raw) : raw) / interval;
        start[key] = prev;
        end[key] = turn
          ? prev + angle(next - prev)
          : next + (key === "x" || key === "z" ? rate * camera : 0);
        const delta = end[key] - prev;
        if (delta) still = false;
        from[key] = row.span ? slope(velocity[key] * span, delta) - delta : 0;
        to[key] = slope(rate * span, delta) - delta;
        velocity[key] = rate;
        target[key] = next;
        a[key] = prev;
      }
      row.finished = still && !row.lead;
      row.span = span;
      row.extra = 0;
    }
  }
  step(dt) {
    this.elapsed += dt;
    for (const row of this.tracks.values()) {
      if (row.finished) continue;
      const { unit, start, end, velocity, from, to, local, span, lead } = row;
      if (this.elapsed < span - 1e-9) {
        const u = this.elapsed / span,
          v = 1 - u;
        for (const key of axes) {
          if (key === "yaw" && local) continue;
          unit[key] =
            v * start[key] +
            u * end[key] +
            u * v * (v * from[key] - u * to[key]);
        }
      } else {
        // Ease to rest if the next snapshot is late. Subtract the actual
        // advance from the next interpolation span to avoid slowing twice.
        const late = clamp(this.elapsed - span, 0, 2 * lead);
        row.extra = lead ? late * (1 - late / (4 * lead)) : 0;
        unit.x = end.x + velocity.x * row.extra;
        unit.z = end.z + velocity.z * row.extra;
        unit.y = end.y;
        unit.jump = end.jump;
        if (!local) unit.yaw = end.yaw;
        row.finished = late >= 2 * lead;
      }
    }
  }
}

// Respond to sustained missed frames, not a single shader compilation or a hidden tab.
export class FrameBudget {
  scale = 1;
  cost = 16.67;
  elapsed = 0;
  slow = 0;
  fast = 0;
  sample(ms) {
    if (ms <= 0 || ms > 240) return false;
    this.cost += (Math.min(ms, 65) - this.cost) * 0.085;
    this.elapsed += ms;
    if (this.elapsed < 500) return false;
    this.elapsed = 0;
    this.slow = this.cost > 21 ? this.slow + 1 : 0;
    this.fast = this.cost < 17.8 ? this.fast + 1 : 0;
    const old = this.scale;
    if (this.slow >= 2 || this.cost > 32) {
      this.scale = Math.max(0.58, old - (this.cost > 32 ? 0.14 : 0.08));
      this.slow = 0;
    } else if (this.fast >= 5) {
      this.scale = Math.min(1, old + 0.05);
      this.fast = 0;
    }
    return old !== this.scale;
  }
}
