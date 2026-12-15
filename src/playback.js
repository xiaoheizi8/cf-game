// Positions are presentation-only. Never send predicted coordinates to the room.
const angle = (d) => Math.atan2(Math.sin(d), Math.cos(d));
const axes = ["x", "y", "z", "jump"];
export class Playback {
  constructor() {
    this.tracks = new Map();
    this.clock = null;
    this.elapsed = 0;
  }
  receive(units, clock, localId) {
    const interval = clock - this.clock;
    // A 25 Hz update need not land on a 60 Hz render boundary. Carry the
    // unplayed fraction into the next segment instead of changing speed.
    const carry = Math.min(0.022, Math.max(0, (this.span || 0) - this.elapsed));
    this.span =
      interval > 0 && interval <= 0.15 && this.clock != null
        ? Math.max(0.025, Math.min(0.065, interval + carry))
        : 0;
    this.clock = clock;
    this.elapsed = 0;
    const previous = this.tracks;
    this.tracks = new Map();
    for (const a of units) {
      const last = previous.get(a.id);
      const local = a.id === localId;
      const reset =
        !last ||
        interval <= 0 ||
        interval > 0.15 ||
        a.dead ||
        last.unit.dead ||
        last.unit.team !== a.team ||
        !!a.hunter !== !!last.unit.hunter ||
        Math.hypot(
          a.x - last.unit.x,
          a.z - last.unit.z,
          (a.y || 0) - (last.unit.y || 0),
        ) > 2;
      const span = this.span;
      const target = {
        x: a.x,
        y: a.y || 0,
        z: a.z,
        jump: a.jump || 0,
        yaw: a.yaw,
      };
      const start = reset ? target : last.unit;
      const end = { ...target };
      if (!reset) {
        // A small, bounded lead for the camera. Do not coast through a stop.
        if (local)
          for (const key of axes) {
            const step = target[key] - last.target[key];
            const lead =
              Math.sign(step) * Math.min(0.16, Math.abs(step) * 0.42);
            if (step * (last.delta?.[key] || 0) > 0) end[key] += lead;
          }
        for (const key of axes) a[key] = start[key] || 0;
        if (!local) {
          end.yaw = start.yaw + angle(target.yaw - start.yaw);
          a.yaw = start.yaw;
        }
      }
      const delta = {};
      for (const key of axes)
        delta[key] = reset ? 0 : target[key] - last.target[key];
      this.tracks.set(a.id, {
        unit: a,
        target,
        start,
        end,
        local,
        span,
        delta,
        finished: !!reset,
      });
    }
  }
  step(dt) {
    this.elapsed += dt;
    for (const row of this.tracks.values()) {
      if (row.finished) continue;
      const { unit, start, end, local, span } = row;
      const k = Math.min(1, this.elapsed / span);
      for (const key of axes)
        unit[key] = (start[key] || 0) * (1 - k) + end[key] * k;
      if (!local) unit.yaw = start.yaw + (end.yaw - start.yaw) * k;
      row.finished = k >= 1;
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
