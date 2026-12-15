import { heavyStats } from "./rules.js";

// Travel across the body, vertical drop, extension, wrist roll, tint.
export const bladeLengths = {
  5: 0.46,
  6: 0.81,
  7: 0.4,
  10: 0.44,
  14: 0.57,
  15: 0.94,
  16: 0.75,
  17: 0.18,
  "-1": 0.47,
  "-2": 0.69,
};
const styles = {
  5: ["闪刺", 0.35, 0.18, 1, 0.34, 0x54f8cf],
  6: ["斜斩", 1, 0.65, 0.45, 0.88, 0xffad47],
  7: ["交替反切", 0.82, -0.62, 0.58, 0.67, 0x97bfff],
  10: ["回旋", 0.9, 0.12, 0.5, 2.6, 0xfa5c9a],
  14: ["双月交叉", 1, 0.62, 0.55, 1.1, 0x69ffda],
  15: ["纵劈", 0.2, 1, 0.8, 0.26, 0x87cdff],
  16: ["横扫", 1, 0.32, 0.7, 0.5, 0xff623d],
  17: ["交替冲拳", 0.27, -0.15, 1, 0.22, 0xc085ff],
  "-2": ["星潮合斩", 1, -0.72, 0.7, 0.83, 0x59f8ff],
};
const strains = [
  ["夜行弧抓", 0.88, 0.42, 0.62, 0.75, 0xcc85fb],
  ["雾织回撩", 0.96, -0.54, 0.52, 1.3, 0x58eaff],
  ["迅影突袭", 0.55, 0.23, 1, 0.38, 0xff8054],
  ["磐岩下砸", 0.24, 1, 0.73, 0.57, 0xffc548],
  ["跃迁上挑", 0.68, -0.89, 0.92, 0.5, 0x62fc9e],
  ["鸣雷横击", 1, 0.07, 0.78, 1, 0x9e97ff],
];
const eliteStyles = {
  champion: ["辉光轮舞", 0.92, 0.28, 0.79, 1.56, 0xffdc70],
  sentinel: ["终焉双落", 0.72, 0.95, 1, 0.83, 0xff7751],
  boss: ["裂地猛砸", 0.45, 1.15, 0.9, 0.5, 0xff592a],
  runner: ["疾行飞扑", 0.52, -0.36, 1.1, 0.54, 0xffac45],
  guard: ["星铠震击", 0.55, 0.97, 0.76, 0.44, 0xffce65],
  blaze: ["灼光交斩", 1, 0.48, 1, 1.05, 0xff633d],
  mist: ["雾界旋抓", 0.86, -0.78, 0.79, 1.82, 0x74efff],
  phantom: ["暗影疾刺", 0.47, 0.13, 1.14, 0.54, 0xda89ff],
};
export function styleFor(id, a = {}) {
  if (
    (id === -1 || id === -2) &&
    a.elite &&
    Object.hasOwn(eliteStyles, a.elite)
  )
    return eliteStyles[a.elite];
  if (id === -2 && a.hunts >= 2)
    return a.hunts >= 4 ? eliteStyles.sentinel : eliteStyles.champion;
  if (id === -1) {
    if (a.boss) return eliteStyles.boss;
    if (a.runner) return eliteStyles.runner;
    return strains[a.strain] ?? strains[0];
  }
  return styles[id];
}
export const paired = (id) => [7, 14, 17, -1, -2].includes(id);

export function motionStats(w, a) {
  const timing = heavyStats(w);
  if (a.boss) timing.windup = 1.2;
  return timing;
}

// Light contact is a point on the motion, not an extra delay after recovery.
export function contactDelay(w) {
  return Math.min(0.18, w.delay * (w.id === 5 || w.id === 17 ? 0.23 : 0.275));
}
export const comboGap = 0.47;
export const queueWindow = 0.115;
export const sweeps = (id) => id === 10 || id === 14 || id === 16 || id === -2;

// The room clock is the single timeline for both views. A heavy strike
// replaces its wind-up on the simulation tick where damage resolves.
export function swing(a, w, now, heavy = false, wind = false, chain = 1) {
  const timing = motionStats(w, a);
  const side =
    heavy && !wind && a.motion?.wind ? a.motion.side : -(a.motion?.side || -1);
  a.motion = {
    id: w.id,
    start: now,
    duration: wind ? timing.windup : heavy ? timing.recovery : w.delay,
    side,
    chain,
    windup: heavy ? timing.windup : 0,
    contact: heavy ? 0 : contactDelay(w),
    heavy,
    wind,
  };
}
export function meleePose(a, id, t, hand = 1) {
  const m = a.motion;
  if (!m || m.id !== id || a.dead || t < m.start || t >= m.start + m.duration)
    return null;
  const [, width, drop, reach, roll, tint] = styleFor(id, a);
  const both = m.heavy || id === 14 || id === -2;
  if (paired(id) && !both && m.side !== hand) return null;
  const u = (t - m.start) / m.duration;
  const smooth = (v) => {
    v = Math.max(0, Math.min(1, v));
    return v * v * (3 - 2 * v);
  };
  const finisher = m.chain === 3;
  const force =
    (m.heavy ? 1.18 : finisher ? 1.09 : 1) *
    (a.carrier || a.boss || a.hunts >= 4 ? 1.07 : 1);
  // Draw, accelerate to contact, then follow through. Both halves meet at
  // the same pose when the server replaces the heavy wind-up with recovery.
  const at = m.heavy ? 1 : (m.contact ?? m.duration * 0.25) / m.duration;
  const rise = m.wind
    ? smooth((u - 0.72) / 0.28)
    : m.heavy
      ? 1
      : smooth((u / at - 0.22) / 0.78);
  const after = m.wind ? 0 : m.heavy ? u : Math.max(0, (u - at) / (1 - at));
  const prep = m.wind ? smooth(u / 0.72) : 0;
  const pull = m.heavy
    ? prep * (1 - rise)
    : Math.sin(Math.PI * Math.min(1, u / at)) * 0.29 * (1 - rise);
  const follow = smooth(after / (m.heavy ? 0.35 : 0.39));
  const settle = 1 - smooth((after - 0.32) / 0.68);
  const hit =
    rise * (1 - smooth((after - (m.heavy ? 0.122 : 0.018)) / 0.34)) * force;
  const cross = rise * (0.53 + 0.47 * follow) * settle * force;
  const arc = cross - pull * 0.47;
  const hunter = id === -2;
  const flourish = hunter && finisher ? Math.sin(Math.PI * follow) * settle : 0;
  const flip =
    (hunter && m.chain === 2) || (!paired(id) && m.side < 0 && id !== 15)
      ? -1
      : 1;
  const reverse = !hunter && flip < 0 && width > 0.6;
  const handTravel = reverse
    ? (m.heavy
        ? prep * (1 - rise) + rise * 0.53
        : smooth(u / (at * 0.67)) * (1 - 0.47 * rise)) *
      (1 - follow) *
      settle *
      force
    : arc;
  const trail = m.wind
    ? 0
    : (m.heavy ? 1 : rise) * (1 - smooth((after - 0.12) / 0.43));
  return {
    x: -hand * width * handTravel * 0.49,
    y: 0.16 * drop * flip * (pull - cross) + hit * 0.147 + flourish * 0.085,
    z: 0.065 * pull - reach * (0.22 * hit + 0.08 * cross),
    pitch: drop * flip * (0.48 * pull - 0.72 * cross) - 0.57 * hit,
    yaw: hand * width * (handTravel * 0.98 - 0.13 * hit),
    roll: hand * roll * flip * (0.46 * pull - cross) + hand * flourish * 1.05,
    twist:
      hand * width * (0.32 * pull - 0.48 * handTravel) * flip + flourish * 0.45,
    hit,
    prep,
    tint: finisher ? 0xffda78 : tint,
    heavy: m.heavy,
    finisher,
    trail,
  };
}
