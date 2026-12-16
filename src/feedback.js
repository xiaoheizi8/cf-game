// Keep screen-space summaries separate from the individual 3D contact points.
const labels = new Set(["awaken", "pulse", "barrier", "rush", "evolve"]);
const transitions = new Set(["awaken", "infect", "return"]);

export const fraction = (n, max) =>
  max > 0 ? Math.min(1, Math.max(0, n / max)) : 0;
export const relativeAngle = (angle, yaw) =>
  Math.atan2(Math.sin(angle - yaw), Math.cos(angle - yaw));

function combine(old, hit, t) {
  const summary =
    old && t >= old.t && t - old.t < 0.42 && t - old.start < 1.4
      ? old
      : { start: t, count: 0, amount: 0, blocked: 0 };
  summary.t = t;
  summary.until = t + 0.82;
  summary.count++;
  summary.amount += hit.amount || 0;
  summary.blocked += hit.blocked || 0;
  summary.critical ||= !!hit.critical;
  // A hit may remove exactly the shield, leaving health intact.
  summary.broken ||= hit.blocked > 0 && (hit.armor === 0 || hit.amount > 0);
  return summary;
}

function incoming(g, b, t) {
  if (!Number.isFinite(b.angle)) return;
  // Group nearby bearings even when they straddle -π and +π.
  const hit = {
    angle: b.angle,
    t,
    until: t + 0.78,
    hp: b.amount > 0,
    amount: (b.amount || 0) + (b.blocked || 0),
  };
  const current = [hit];
  for (const source of g.bearings || []) {
    if (source.until <= t || source.t > t) continue;
    if (Math.abs(relativeAngle(source.angle, b.angle)) < Math.PI / 4) {
      hit.amount += source.amount;
      hit.hp ||= source.hp;
    } else if (current.length < 4) current.push(source);
  }
  g.bearings = current;
}

export function feedback(g, type, b) {
  const t = g.clock;
  if (transitions.has(type)) {
    g.loss = g.burst = g.lastTarget = g.fx = null;
    g.bearings = [];
  }
  if (type === "hit" || type === "kill") {
    const id = (g.hitId = (g.hitId || 0) + 1);
    const target = b.targetId ?? b.name;
    const summary = (g.burst = combine(g.burst, b, t));
    (summary.targets ??= new Set()).add(target);
    g.lastTarget = { ...b, until: t + 1.45 };
    g.floaters = [
      ...(g.floaters || []).filter((f) => f.t + 0.68 > t).slice(-5),
      { ...b, t, id },
    ];
  }
  if (type === "hurt") {
    g.loss = combine(g.loss, b, t);
    incoming(g, b, t);
  }
  if (labels.has(type)) {
    g.fx = {
      type,
      t,
      cost: type === "rush" ? b?.amount : 0,
      until: t + (type === "awaken" ? 1.5 : 1.05),
    };
  }
}
