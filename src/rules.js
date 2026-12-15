export const qualities = ["流畅", "高清", "超清"];
export const PREP = 20;
export const SURVIVAL = 100;
export const END = PREP + SURVIVAL;
export const hunterLimit = (n) => (n >= 32 ? 4 : n >= 6 ? 2 : 1);
export const mothers = (n) => (n >= 32 ? 6 : 1);
export const tempos = ["舒缓", "标准", "活跃"];
export const pace = (i) => [0.68, 1, 1.48][i] ?? 1;
export const defaults = [
  [0, 3, 5],
  [1, 4, 6],
  [8, 9, 10],
  [12, 4, 15],
  [13, 9, 14],
  [11, 4, 16],
];
export const heavyStats = (w) => ({
  damage: Math.round(w.damage * 1.85),
  windup: 0.28 + w.delay * 0.21,
  recovery: 0.53 + w.delay * 0.64,
});
