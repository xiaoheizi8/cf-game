// Full 16/32-player rules. HP, movement multiplier, jump height multiplier.
export const profiles = {
  human: [100, 1, 1],
  veteran: [150, 1.05, 1.1],
  newborn: [2000, 1.15, 1.3],
  mother: [5000, 1.2, 1.4],
  evolved: [7000, 1.25, 1.5],
  ascended: [9000, 1.3, 1.65],
  overlord: [15000, 1.35, 1.8],
  hunter: [4000, 1.25, 1.4],
  champion: [8000, 1.35, 1.6],
  sentinel: [12000, 1.4, 1.7],
};
export function stage(p) {
  if (!p.team) {
    if (p.hunter)
      return p.elite || p.hunts >= 4
        ? "sentinel"
        : p.hunts >= 2
          ? "champion"
          : "hunter";
    return p.trinket === 3 ? "veteran" : "human";
  }
  if (p.elite || p.evo >= 5) return "overlord";
  if (p.evo >= 3) return "ascended";
  if (p.evo >= 1) return "evolved";
  return p.carrier ? "mother" : "newborn";
}
export const stats = (p) => profiles[stage(p)];
export const health = (p) =>
  Math.round(stats(p)[0] * (p.buff === 0 ? 1.2 : 1)) +
  (p.team && p.trinket === 1 ? 1000 : 0);
export const rushCost = (p) => (p.full ? 250 : 25);
export const castCost = (p) => (p.full ? 500 : 35);
export const regen = (p) => (p.full ? Math.ceil(p.max * 0.04) : 12);
export const combatScale = (a, b) =>
  !b.full ? 1 : b.hunter ? 12 : b.team ? (a.hunter ? 10 : 4) : 1;
export function promote(p) {
  const gain = Math.max(0, health(p) - p.max);
  p.max += gain;
  p.hp += gain;
  return gain;
}
