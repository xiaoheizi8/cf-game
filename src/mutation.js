import { stage, castCost, profiles } from "./balance.js";
// Public definitions shared by the room, input prompts and HUD.
export const variants = [
  ["经典感染", "近战终结感染者，争夺限时空投"],
  ["潜能进化", "积累经验，多次选择潜能，组合专属能力"],
  ["裂变争夺", "击破中央装置，夺取宝箱，选择强化形态"],
];
export const trinkets = [
  ["防化服", "抵挡一次致命感染，终阶重击可穿透"],
  ["余烬环", "满编场感染后生命上限 +1000，小房 +120"],
  ["共振芯", "攻击力增加 15%，感染后保留"],
  ["战术甲", "满编场以强化佣兵入场，150 生命，移速 +5%"],
  ["时序环", "主动技能冷却缩短 20%"],
];
export const strains = [
  ["夜行", "隐身", "隐身 4 秒，攻击时显形"],
  ["雾织", "浓雾", "留下持续 6 秒的干扰雾场"],
  ["迅影", "暴走", "加速并获得 30% 增伤，持续 4 秒"],
  ["磐岩", "硬化", "获得 6 秒临时护甲，吸收生命上限的 25%"],
  ["跃迁", "疾行", "突进并解除减速，获得 2 秒加速"],
  ["鸣雷", "震荡", "震荡附近 6 米内的敌人，使其减速 3 秒"],
];
export const boosts = ["强韧 +20% 生命", "疾速 +12% 移速", "激励 +20% 攻击"];
export const talents = {
  meteor: ["星陨炮", "主武器变为范围脉冲炮"],
  flux: ["无限能源", "射击不消耗弹药"],
  might: ["潜力激发", "攻击 +25%，感染保留"],
  shell: ["甲壳", "承伤降低 25%"],
  haste: ["回响", "技能冷却缩短 35%"],
  fusion: ["融合", "G 同时隐身和加速"],
  spy: ["逆转", "重返人类，仅一次"],
  vitality: ["强体", "生命上限 +80 并回复 80"],
  guard: ["星铠猎手", "重盾与震荡双弧"],
  blaze: ["灼光猎手", "增伤与灼光双弧"],
  mist: ["雾界主宰", "浓雾与隐身加速"],
  phantom: ["暗影主宰", "隐身加速与增伤"],
};
export const has = (p, key) => !!p.perks?.includes(key);
export const level = (p) =>
  !p.team ? 0 : p.elite || p.evo >= 3 ? 3 : p.carrier || p.evo >= 1 ? 2 : 1;
export function title(p) {
  if (p.elite) return talents[p.elite][0];
  if (p.full) {
    const name = {
      veteran: "强化佣兵",
      champion: "辉光猎手",
      sentinel: "终焉猎手",
      overlord: "裂界主宰",
      ascended: "三阶 · " + strains[p.strain ?? 0][0],
    }[stage(p)];
    if (name) return name;
  }
  if (!p.team) return p.hunter ? "裂隙猎手" : "人类";
  return (
    (p.carrier ? "母体 · " : "") +
    (level(p) === 3
      ? "主宰"
      : level(p) === 2
        ? strains[p.strain ?? 0][0]
        : "初生体")
  );
}
export const carrierHP = (n) =>
  n >= 32
    ? 4200
    : n >= 16
      ? profiles.mother[0]
      : Math.min(600, 240 + 60 * (n - 2));
export const powerBonus = (p, t) =>
  (p.power > t ? 50 : 0) +
  (p.stacks || 0) +
  (has(p, "might") ? 25 : 0) +
  (p.trinket === 2 ? 15 : 0);
export function attack(p, t) {
  const extra = p.team
    ? p.inherited +
      10 * p.evo +
      (p.frenzy > t ? 30 : 0) +
      (p.elite === "phantom" ? 25 : 0)
    : powerBonus(p, t) + (p.rally || 0) + (p.elite === "blaze" ? 40 : 0);
  return 100 + extra + (p.buff === 2 ? 20 : 0);
}
export const coolScale = (p) =>
  (has(p, "haste") ? 0.65 : 1) * (p.trinket === 4 ? 0.8 : 1);
export const hidden = (a, b, t) => !!(a.team !== b.team && b.veil > t);
export const meteor = {
  id: -3,
  name: "星陨炮",
  code: "M-Ω",
  cap: 6,
  delay: 0.72,
  load: 2,
  range: 80,
  slot: 0,
  damage: 115,
  color: 0xff8337,
};
export const torrent = {
  id: -4,
  name: "流星阵列",
  code: "V-Ω",
  cap: 96,
  delay: 0.055,
  load: 2,
  range: 80,
  slot: 0,
  damage: 29,
  color: 0x55ffde,
};
export const special = (p, t) =>
  p.arsenalUntil > t
    ? p.special === 1
      ? torrent
      : meteor
    : has(p, "meteor")
      ? meteor
      : null;
export const fogged = (p, clouds, t) =>
  !p.team &&
  clouds?.some(
    (c) =>
      c.end > t &&
      Math.hypot(c.x - p.x, c.z - p.z, (c.y || 0) - (p.y || 0)) < 6,
  );

export const canCast = (p, t) =>
  level(p) >= 2 && !p.dead && p.hp > castCost(p) && !(p.specialAt > t);
