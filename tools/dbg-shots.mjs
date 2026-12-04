// 截图：形态选择卡片 / 各形态第三人称 / 觉醒横幅 / 终局印章
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('cf_bio_opts', JSON.stringify({
      mode: 'bio', team: 'human', size: 8, diff: 'normal', round: 180, limit: 30,
      ghostPick: 'auto', quality: 'low', sens: 1, tsens: 1.15, fov: 78, view: 1, vol: 0
    }));
  } catch (e) { }
});
const p = await ctx.newPage();
p.on('pageerror', e => console.log('pageerror:', e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p.evaluate(() => document.getElementById('btnStart').click());
await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });

// 1. 被抓：形态卡片
await p.evaluate(() => {
  const m = window.__g.game;
  m.phase = 'infect';
  const bot = m.actors[1];
  if (bot.faction === 'human') m.convert(bot, null, 'red');
  bot.pos.set(m.local.pos.x + 2, .2, m.local.pos.z + 1);
  bot.yaw = Math.PI;
  m.infectPlayer(m.local, bot);
  m.update(1 / 60);
});
await p.waitForTimeout(500);
await p.screenshot({ path: 'tools/out/u1-形态卡片.png' });

// 2. 各形态第三人称
for (const fx of ['ghost', 'red', 'mother', 'hero']) {
  await p.evaluate((fx) => {
    const m = window.__g.game;
    m.pendingConvert = null;
    m.local.infection = 0;
    m.hud.infectFx(false);
    m.local.setFx(fx);
    m.local.hp = m.local.maxHp;
    m.local.load(fx === 'hero' ? ['hero', 'deagle'] : fx === 'mother' ? ['mother'] : fx === 'red' ? ['redclaw'] : ['claw']);
    if (fx === 'hero') { m.hero = m.local; m.local.swingT = .12; }
    if (fx === 'red') m.local.leapT = .4;
    if (fx === 'ghost') m.local.swingT = .1;
    m.local.vel.set(2.5, 0, 0);
    m.update(1 / 60);
    m.update(1 / 60);
  }, fx);
  await p.waitForTimeout(420);
  await p.screenshot({ path: `tools/out/u2-${fx}.png` });
}

// 3. 觉醒演出
await p.evaluate(() => {
  const m = window.__g.game;
  m.local.setFx('human');
  m.hero = null;
  m.makeHero(m.local);
});
await p.waitForTimeout(700);
await p.screenshot({ path: 'tools/out/u3-觉醒演出.png' });

// 4. 终局印章
await p.evaluate(() => {
  const m = window.__g.game;
  m.slowLeft = 0; m.slowK = 1;
  m.finish('human', '撑过倒计时，人类幸存');
});
await p.waitForTimeout(600);
await p.screenshot({ path: 'tools/out/u4-终局印章.png' });
await p.waitForFunction(() => window.__g.screen === 'end', null, { timeout: 8000 });
await p.screenshot({ path: 'tools/out/u5-结算页.png' });
console.log('done');
await b.close();
