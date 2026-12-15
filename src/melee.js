import { heavyStats } from "./rules.js";

// Travel across the body, vertical drop, extension, wrist roll, tint.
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

// The room clock is the single timeline for both views. A heavy strike
// replaces its wind-up on the simulation tick where damage resolves.
export function swing(a, w, now, heavy = false, wind = false) {
  const timing = motionStats(w, a);
  const side =
    heavy && !wind && a.motion?.wind ? a.motion.side : -(a.motion?.side || -1);
  a.motion = {
    id: w.id,
    start: now,
    duration: wind ? timing.windup : heavy ? timing.recovery : w.delay,
    side,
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
  const force =
    (m.heavy ? 1.18 : 1) * (a.carrier || a.boss || a.hunts >= 4 ? 1.07 : 1);
  const prep = m.wind ? smooth(u * 1.12) : m.heavy ? 1 - smooth(u / 0.22) : 0;
  const stroke = m.wind ? 0 : smooth(u / (m.heavy ? 0.32 : 0.48));
  const back = m.wind ? 0 : 1 - smooth((u - 0.42) / 0.58);
  const cross = stroke * back * force;
  const hit = Math.sin(stroke * Math.PI) * force;
  const arc = cross - 0.45 * prep;
  const flip = !paired(id) && m.side < 0 && id !== 15 ? -1 : 1;
  return {
    x: -hand * width * arc * 0.43,
    y: 0.16 * drop * flip * (prep - cross) + hit * 0.13,
    z: 0.065 * prep - reach * (0.22 * hit + 0.08 * cross),
    pitch: drop * flip * (0.48 * prep - 0.72 * cross) - 0.58 * hit,
    yaw: hand * width * (arc * 0.8 - 0.17 * hit),
    roll: hand * roll * flip * (0.46 * prep - cross),
    twist: hand * width * (0.32 * prep - 0.48 * cross),
    hit,
    prep,
    tint,
    heavy: m.heavy,
    trail: !m.wind && u < 0.67 ? Math.sin((u * Math.PI) / 0.67) : 0,
  };
}
