// 取证：第三人称手持模型随武器类别变化 + 手数/手指 + 猎手双刀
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

const box = null;
console.log('手持模型', JSON.stringify(await p.evaluate(() => {
  const m = window.__g.game, a = m.local;
  const out = {};
  const ids = ['m4a1', 'mp5', 'deagle', 'awm', 'aa12', 'm134', 'knife', 'machete'];
  a.load(ids);
  for (let i = 0; i < ids.length; i++) {
    a.slot = i;
    const h = a.parts.handR.children.find(c => c.name === 'held');
    if (!h) { out[ids[i]] = '无'; continue; }
    h.geometry.computeBoundingBox();
    const bb = h.geometry.boundingBox;
    out[ids[i]] = [+(bb.max.x - bb.min.x).toFixed(2), +(bb.max.y - bb.min.y).toFixed(2), +(bb.max.z - bb.min.z).toFixed(2)];
  }
  // 手指数：士兵前臂烘焙几何里的顶点组数（每根手指 8 顶点）
  const arm = a.parts.foreR.children.find(c => c.isMesh);
  out.foreVerts = arm ? arm.geometry.attributes.position.count : 0;
  // 幽灵手里不该有东西
  if (m.phase !== 'infect') m.beginInfection();
  const g = m.actors.find(x => x.faction === 'ghost' && x.fx !== 'human');
  out.ghostHeld = g ? g.parts.handR.children.filter(c => c.name === 'held').length : 'no-ghost';
  // 猎手双手各一把刀
  const hu = m.actors.filter(x => x.faction === 'human' && x.alive);
  m.makeHero(hu[0]);
  out.hero = {
    r: hu[0].parts.handR.children.filter(c => c.name === 'held').length,
    l: hu[0].parts.handL.children.filter(c => c.name === 'held').length
  };
  // 人类变回幽灵时左手那把刀要收掉
  hu[0].setFx('human');
  out.back = {
    r: hu[0].parts.handR.children.filter(c => c.name === 'held').length,
    l: hu[0].parts.handL.children.filter(c => c.name === 'held').length
  };
  // 散布与举枪速度吃重量
  const cone = {};
  for (const id of ['mp5', 'm4a1', 'barrett']) {
    a.load([id]); a.slot = 0;
    cone[id] = {
      hip: +a.gun.cone(false, 0, false).toFixed(4),
      run: +a.gun.cone(false, 5.2, false).toFixed(4),
      ads: +a.gun.cone(true, 0, false).toFixed(4)
    };
  }
  out.cone = cone;
  return out;
}), null, 1));

// 机位取证：第一人称持枪手 / 第三人称步枪 / 猎手双刀 / 狙击
const shot = async (name, fn) => {
  await p.evaluate(fn);
  await p.waitForTimeout(400);
  await p.screenshot({ path: `tools/out/${name}.png` });
  console.log('shot', name);
};
await shot('w1-第一人称持枪手', () => {
  const m = window.__g.game, a = m.local;
  a.setFx('human'); a.load(['m4a1']); a.slot = 0; m.viewMode = 0; m.pickViewModel(true);
  a.ads = true;
});
await shot('w2-第三人称步枪', () => {
  const m = window.__g.game, a = m.local;
  a.ads = false; a.load(['barrett', 'knife']); a.slot = 0;
  m.viewMode = 1; m.pickViewModel(true);
  a.pos.set(0, m.nav.groundAt(0, 0, 0) + .05, 12); a.yaw = Math.PI;
});
await shot('w3-第三人称军刀', () => {
  const m = window.__g.game, a = m.local;
  a.load(['m4a1', 'knife']); a.slot = 1;
});
await shot('w4-猎手双刀', () => {
  const m = window.__g.game, a = m.local;
  m.makeHero(a);
  a.pos.set(0, m.nav.groundAt(0, 0, 0) + .05, 12); a.yaw = Math.PI;
});
await b.close();
