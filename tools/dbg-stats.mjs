// 量属性：携行重量 → 移速 / 跳跃 / 拔枪时间；以及命中特效是否还在每发新建几何
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 720 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('cf_bio_opts', JSON.stringify({
      mode: 'bio', team: 'human', size: 8, diff: 'normal', round: 300, limit: 40,
      quality: 'low', vol: 0, fov: 78
    }));
  } catch (e) { }
});
const p = await ctx.newPage();
p.on('pageerror', e => console.log('PAGEERR', e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p.evaluate(() => document.querySelector('#modeSel .mcard[data-m="bio"]').click());
await p.evaluate(() => document.getElementById('btnStart').click());
await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });

const IDS = ['knife', 'machete', 'deagle', 'mp5', 'p90', 'm4a1', 'scar', 'ak47', 'aa12', 'awm', 'barrett', 'm134'];

console.log('—— 携行重量 → 机动性 ——');
console.log(JSON.stringify(await p.evaluate((IDS) => {
  const m = window.__g.game, a = m.local;
  const FX = { human: 5.1 };
  const rows = [];
  const base = a.guns.map(g => g.def.id);
  const V = m.tmp.constructor;
  // 先搬到空旷处再测，不然撞墙会把所有行都读成 0
  a.pos.set(0, m.nav.groundAt(0, 0, 0) + .05, 0);
  for (const id of IDS) {
    a.load([id]); a.slot = 0;
    const d = a.def;
    const wm = a.spMul();
    // 真的跑 40 步量末速度，别只读公式
    a.pos.set(0, m.nav.groundAt(0, 0, 0) + .05, 0);
    a.vel.set(0, 0, 0); a.onGround = true; a.crouch = false; a.slow = 0;
    const wish = a.forward(new V(0, 0, 0));
    for (let i = 0; i < 40; i++) a.step(1 / 60, wish, m.world, false);
    rows.push({
      id, kg: d.weight, mul: +wm.toFixed(3),
      v: +(FX.human * wm).toFixed(2), measured: +a.speedNow.toFixed(2),
      draw: +(.5 * (.72 + d.weight * .09)).toFixed(3)
    });
  }
  // 幽灵形态不该被重量拖慢：爪是身体的一部分。先真的进入感染阶段，
  // 否则准备阶段没有幽灵，find 会回退到一个拿爪的人类（第一版就踩了这个坑）
  if (m.phase !== 'infect') m.beginInfection();
  a.load(base); a.slot = 0;
  const g = m.actors.find(x => x.faction === 'ghost' && x.fx !== 'human');
  if (!g) return { rows, ghost: '没有幽灵' };
  g.load(['claw']);
  return {
    rows, ghost: { fx: g.fx, mul: g.spMul(), base: 6.2, weapon: g.def.id, w: g.def.weight }
  };
}, IDS), null, 1));

console.log('—— 命中特效分配 ——');
console.log(JSON.stringify(await p.evaluate(async () => {
  const m = window.__g.game;
  const info = m.engine.renderer.info;
  const geo0 = info.memory.geometries;
  const a = m.local;
  a.load(['m134']); a.slot = 0;
  a.guns[0].mag = 999; a.guns[0].reserve = 999;
  // 找一个目标，连开 40 发
  let t = m.actors.find(x => x.faction === 'ghost' && x.alive);
  if (!t) { m.convert(m.actors[2], null, 'ghost'); t = m.actors[2]; }
  t.alive = true; t.hp = 99999; t.maxHp = 99999;
  const eye = a.pos.clone().setY(a.pos.y + 1.6);
  for (let i = 0; i < 40; i++) {
    // 让枪口指向目标：root.rotation.y = yaw，局部 -z 是前方
    a.yaw = Math.atan2(-(t.pos.x - a.pos.x), -(t.pos.z - a.pos.z));
    a.pitch = 0;
    a.gun.next = 0; a.nextShot = 0;
    m.hitscan(a);
    m.update(1 / 60);
  }
  const kinds = {};
  for (const q of m.parts) kinds[q.kind] = (kinds[q.kind] || 0) + 1;
  const during = info.memory.geometries;
  // 等特效全部过期
  for (let i = 0; i < 120; i++) m.update(1 / 60);
  return {
    kinds, tracers: m.tracers.length,
    geo0, during, after: info.memory.geometries,
    leaked: info.memory.geometries - geo0
  };
}), null, 1));

await b.close();
