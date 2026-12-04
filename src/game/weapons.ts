export type WType = 'rifle' | 'smg' | 'sniper' | 'shotgun' | 'mg' | 'pistol' | 'melee' | 'grenade';

export interface WDef {
  id: string;
  name: string;
  type: WType;
  slot: 1 | 2 | 3 | 4;
  mag: number;
  reserve: number;
  /** 每分钟射速；近战为每秒次数 */
  rpm: number;
  reload: number;
  auto: boolean;
  dmg: number;
  headMul: number;
  legMul: number;
  pellets: number;
  range: number;
  /** 超出该距离开始衰减 */
  falloff: number;
  minMul: number;
  /** 腰射散布（弧度） */
  spread: number;
  adsSpread: number;
  recoil: number;
  ads: boolean;
  scope: boolean;
  meleeRange: number;
  /**
   * 携行重量（kg）。以步枪 3.0kg 为基准影响机动性：近战最轻所以最快，
   * 巴雷特 / 加特林最慢。幽灵的爪是身体的一部分，不计重（见 Actor.spMul）。
   */
  weight: number;
  /** 命中即感染（幽灵武器） */
  infect?: boolean;
  /**
   * 垂直上跳占比（0~1，缺省 .74）。和 hRecoil 一起把单一的 recoil
   * 拆成「弹道形状」：AK 之所以是 AK，是因为它横向漂得厉害。
   */
  vRecoil?: number;
  /** 水平漂移占比（缺省 .26） */
  hRecoil?: number;
  /** 开镜到完全瞄准所需秒数。缺省按类型给 —— 之前 ADS 是布尔量，重狙和手枪一样快 */
  adsTime?: number;
  /** 散布恢复速率（heat 每秒衰减比例），缺省按类型：重枪收得慢 */
  recover?: number;
  /** 枪声可被 AI 听见的半径（米），缺省按类型 */
  noise?: number;
  /** 可永久击杀幽灵（猎手） */
  slay?: boolean;
  supplyOnly?: boolean;
  heroOnly?: boolean;
  /** 开火减速（加特林） */
  slow?: number;
  color: number;
}

export const WEAPONS: Record<string, WDef> = {
  m4a1: { id: 'm4a1', name: 'M4A1', type: 'rifle', slot: 1, mag: 30, reserve: 90, rpm: 700, reload: 2.1, auto: true, dmg: 32, headMul: 3.2, legMul: .75, pellets: 1, range: 90, falloff: 34, minMul: .55, spread: .017, adsSpread: .004, recoil: .011, vRecoil: .84, hRecoil: .16, adsTime: .19, recover: 3.8, ads: true, scope: false, meleeRange: 0, weight: 3.1, color: 0x6f7d88 },
  ak47: { id: 'ak47', name: 'AK47', type: 'rifle', slot: 1, mag: 30, reserve: 90, rpm: 600, reload: 2.3, auto: true, dmg: 37, headMul: 3.4, legMul: .7, pellets: 1, range: 90, falloff: 30, minMul: .5, spread: .023, adsSpread: .006, recoil: .017, vRecoil: .58, hRecoil: .42, adsTime: .23, recover: 2.6, ads: true, scope: false, meleeRange: 0, weight: 3.5, color: 0x8a5a2b },
  scar: { id: 'scar', name: 'SCAR-L', type: 'rifle', slot: 1, mag: 30, reserve: 90, rpm: 640, reload: 2.2, auto: true, dmg: 40, headMul: 3.4, legMul: .8, pellets: 1, range: 100, falloff: 40, minMul: .6, spread: .019, adsSpread: .004, recoil: .014, ads: true, scope: false, meleeRange: 0, weight: 3.4, color: 0x4c5560 },
  mp5: { id: 'mp5', name: 'MP5', type: 'smg', slot: 1, mag: 30, reserve: 120, rpm: 920, reload: 1.9, auto: true, dmg: 24, headMul: 2.8, legMul: .7, pellets: 1, range: 60, falloff: 20, minMul: .45, spread: .021, adsSpread: .007, recoil: .008, ads: true, scope: false, meleeRange: 0, weight: 2.6, color: 0x3f444a },
  p90: { id: 'p90', name: 'P90', type: 'smg', slot: 1, mag: 50, reserve: 150, rpm: 890, reload: 2.4, auto: true, dmg: 22, headMul: 2.6, legMul: .7, pellets: 1, range: 55, falloff: 18, minMul: .4, spread: .024, adsSpread: .008, recoil: .007, ads: true, scope: false, meleeRange: 0, weight: 2.5, color: 0x4a4f56 },
  awm: { id: 'awm', name: 'AWM', type: 'sniper', slot: 1, mag: 10, reserve: 30, rpm: 42, reload: 3.4, auto: false, dmg: 150, headMul: 2.2, legMul: .8, pellets: 1, range: 160, falloff: 200, minMul: 1, spread: .03, adsSpread: .0004, recoil: .05, ads: true, scope: true, meleeRange: 0, weight: 6.5, color: 0x2f4a3a },
  barrett: { id: 'barrett', name: '巴雷特-毁灭', type: 'sniper', slot: 1, mag: 10, reserve: 20, rpm: 33, reload: 3.8, auto: false, dmg: 215, headMul: 2, legMul: .9, pellets: 1, range: 180, falloff: 200, minMul: 1, spread: .034, adsSpread: .0003, recoil: .07, vRecoil: .95, hRecoil: .05, adsTime: .42, ads: true, scope: true, meleeRange: 0, weight: 13.1, supplyOnly: true, color: 0x3b3b40 },
  aa12: { id: 'aa12', name: 'AA-12', type: 'shotgun', slot: 1, mag: 20, reserve: 60, rpm: 300, reload: 3.2, auto: true, dmg: 21, headMul: 1.8, legMul: .9, pellets: 9, range: 34, falloff: 12, minMul: .25, spread: .07, adsSpread: .055, recoil: .026, ads: false, scope: false, meleeRange: 0, weight: 4.7, supplyOnly: true, color: 0x555049 },
  m134: { id: 'm134', name: 'M134 加特林', type: 'mg', slot: 1, mag: 150, reserve: 450, rpm: 2800, reload: 4.6, auto: true, dmg: 27, headMul: 2.4, legMul: .8, pellets: 1, range: 80, falloff: 45, minMul: .5, spread: .03, adsSpread: .02, recoil: .009, ads: false, scope: false, meleeRange: 0, weight: 15.5, supplyOnly: true, slow: .45, color: 0x4b4f55 },
  deagle: { id: 'deagle', name: '沙漠之鹰', type: 'pistol', slot: 2, mag: 7, reserve: 35, rpm: 320, reload: 1.8, auto: false, dmg: 72, headMul: 3, legMul: .8, pellets: 1, range: 55, falloff: 22, minMul: .5, spread: .016, adsSpread: .005, recoil: .02, vRecoil: .9, hRecoil: .1, adsTime: .12, ads: true, scope: false, meleeRange: 0, weight: 2.0, color: 0xb0a487 },
  knife: { id: 'knife', name: '军刀', type: 'melee', slot: 3, mag: 0, reserve: 0, rpm: 110, reload: 0, auto: false, dmg: 78, headMul: 2.6, legMul: 1, pellets: 1, range: 0, falloff: 0, minMul: 1, spread: 0, adsSpread: 0, recoil: .004, ads: false, scope: false, meleeRange: 2.5, weight: .3, color: 0xc9ced4 },
  machete: { id: 'machete', name: '尼泊尔军刀', type: 'melee', slot: 3, mag: 0, reserve: 0, rpm: 85, reload: 0, auto: false, dmg: 125, headMul: 2.6, legMul: 1, pellets: 1, range: 0, falloff: 0, minMul: 1, spread: 0, adsSpread: 0, recoil: .006, ads: false, scope: false, meleeRange: 2.7, weight: .7, color: 0xd6d9dd },
  hero: { id: 'hero', name: '猎手双持砍刀', type: 'melee', slot: 3, mag: 0, reserve: 0, rpm: 105, reload: 0, auto: false, dmg: 340, headMul: 1.8, legMul: 1.1, pellets: 1, range: 0, falloff: 0, minMul: 1, spread: 0, adsSpread: 0, recoil: .002, ads: false, scope: false, meleeRange: 3.4, weight: 1.4, slay: true, heroOnly: true, color: 0xffd25a },
  he: { id: 'he', name: '高爆手雷', type: 'grenade', slot: 4, mag: 1, reserve: 2, rpm: 45, reload: 0, auto: false, dmg: 150, headMul: 1, legMul: 1, pellets: 1, range: 40, falloff: 0, minMul: 1, spread: 0, adsSpread: 0, recoil: 0, ads: false, scope: false, meleeRange: 0, weight: .6, color: 0x4a5a3a },
  claw: { id: 'claw', name: '幽灵爪', type: 'melee', slot: 3, mag: 0, reserve: 0, rpm: 78, reload: 0, auto: false, dmg: 45, headMul: 1, legMul: 1, pellets: 1, range: 0, falloff: 0, minMul: 1, spread: 0, adsSpread: 0, recoil: 0, ads: false, scope: false, meleeRange: 2.6, weight: .2, infect: true, color: 0x7ee36a },
  redclaw: { id: 'redclaw', name: '猩红之爪', type: 'melee', slot: 3, mag: 0, reserve: 0, rpm: 96, reload: 0, auto: false, dmg: 58, headMul: 1, legMul: 1, pellets: 1, range: 0, falloff: 0, minMul: 1, spread: 0, adsSpread: 0, recoil: 0, ads: false, scope: false, meleeRange: 2.8, weight: .2, infect: true, color: 0xe0524a },
  mother: { id: 'mother', name: '母体之爪', type: 'melee', slot: 3, mag: 0, reserve: 0, rpm: 70, reload: 0, auto: false, dmg: 95, headMul: 1, legMul: 1, pellets: 1, range: 0, falloff: 0, minMul: 1, spread: 0, adsSpread: 0, recoil: 0, ads: false, scope: false, meleeRange: 3.1, weight: .25, infect: true, color: 0xb45ae0 }
};

/**
 * 按类型给后坐 / 开镜 / 恢复 / 噪音的缺省值。
 * 写在表外而不是逐条填进武器表，是为了让「没被设计过的枪」也有合理默认，
 * 同时把真正有特色的差异（AK 横向漂、巴雷特开镜慢）显式留在表里可读。
 */
export const wv = (d: WDef) => d.vRecoil ?? (d.type === 'sniper' ? .92 : d.type === 'mg' ? .6 : d.type === 'shotgun' ? .55 : .74);
export const wh = (d: WDef) => d.hRecoil ?? (d.type === 'sniper' ? .08 : d.type === 'mg' ? .4 : d.type === 'shotgun' ? .45 : .26);
export const wAds = (d: WDef) => d.adsTime ?? (
  d.type === 'sniper' ? .3 : d.type === 'mg' ? .46 : d.type === 'shotgun' ? .32
    : d.type === 'rifle' ? .2 : d.type === 'smg' ? .15 : d.type === 'pistol' ? .13 : .18);
export const wRec = (d: WDef) => d.recover ?? (
  d.type === 'sniper' ? 2.4 : d.type === 'mg' ? 1.8 : d.type === 'rifle' ? 3.4 : d.type === 'smg' ? 4 : 3.2);
export const wNoise = (d: WDef) => d.noise ?? (
  d.type === 'sniper' ? 70 : d.type === 'mg' ? 60 : d.type === 'shotgun' ? 50 : d.type === 'rifle' ? 42 : d.type === 'smg' ? 32 : d.type === 'pistol' ? 26 : 6);

/** 运行时枪械状态 */
export class Gun {
  def: WDef;
  mag: number;
  reserve: number;
  next = 0;
  reloadEnd = -1;
  /** 连续射击累计的散布 */
  heat = 0;
  constructor(id: string) {
    this.def = WEAPONS[id];
    this.mag = this.def.mag;
    this.reserve = this.def.reserve;
  }
  get reloading() {
    return this.reloadEnd >= 0;
  }
  interval() {
    return 60 / this.def.rpm;
  }
  /**
   * 当前弹道散布（弧度）。机动性差的重枪端不稳是双重的：腰射基础散布放大，
   * 移动中的惩罚放大得更狠。系数以 3kg 为基准（≈1），所以 M4A1 与历史一致。
   */
  cone(ads: boolean, moving: number, crouch: boolean, t?: number) {
    const d = this.def;
    if (d.type === 'melee' || d.type === 'grenade') return 0;
    const wm = Math.min(1.1, Math.max(.7, 1 - (d.weight - 3) * .05));
    // t = 开镜进度。不传时退化成原来的布尔语义（bot 路径完全不变，零回归面）
    const p = t ?? (ads ? 1 : 0);
    const hip = d.spread * (1 + (1 - wm) * 1.4);
    const base = hip + (d.adsSpread - hip) * p;
    const mob = (moving > 4.2 ? .012 : moving > 0.4 ? .006 : 0) * (1 + (1 - wm) * 2.2);
    return base * (crouch && p < .5 ? .72 : 1) + mob + this.heat * (ads ? .35 : 1);
  }
  damageAt(dist: number) {
    const d = this.def;
    if (dist <= d.falloff) return d.dmg;
    const t = Math.min(1, (dist - d.falloff) / Math.max(1, d.range - d.falloff));
    return d.dmg * (1 - t * (1 - d.minMul));
  }
  canFire(now: number) {
    const d = this.def;
    if (d.type === 'melee' || d.type === 'grenade') return now >= this.next;
    return now >= this.next && !this.reloading && this.mag > 0;
  }
}

export const HUMAN_LOADOUT = ['m4a1', 'deagle', 'knife', 'he'];
export const SUPPLY_WEAPONS = ['barrett', 'aa12', 'm134', 'machete'];
