// 同框对比：Vite 版 vs 最初 cf.html 的第一人称枪模 / 换弹 / 切枪
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
mkdirSync('tools/out', { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// ---- Vite 版 ----
{
  const ctx = await b.newContext({ viewport: { width: 1180, height: 720 } });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('cf_bio_opts', JSON.stringify({
        mode: 'tdm', team: 'global', size: 8, diff: 'normal', round: 300, limit: 40,
        quality: 'low', sens: 1, tsens: 1.15, fov: 78, view: 0, vol: 0
      }));
    } catch (e) { }
  });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('vite pageerror:', e.message));
  await p.goto(BASE, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
  await p.evaluate(() => document.getElementById('btnStart').click());
  await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });
  await p.evaluate(() => {
    const m = window.__g.game;
    m.input.lock?.();
    m.local.gun.mag = m.local.gun.def.mag;
  });
  await p.waitForTimeout(900);
  await p.screenshot({ path: 'tools/out/v1-待机.png' });

  // 换弹中途
  await p.evaluate(() => {
    const m = window.__g.game;
    m.local.gun.mag = 4;
    m.reload(m.local);
  });
  await p.evaluate(() => new Promise(r => setTimeout(r, 420)));
  await p.screenshot({ path: 'tools/out/v2-换弹中.png' });
  const rl = await p.evaluate(() => {
    const a = window.__g.game.local;
    return { reloading: a.gun.reloading, left: +(a.gun.reloadEnd - window.__g.game.now).toFixed(2) };
  });
  console.log('vite 换弹状态', JSON.stringify(rl));

  // 切枪中途
  await p.evaluate(() => {
    const m = window.__g.game;
    m.local.gun.reloading = false;
    m.switchTo(m.local, 1);
  });
  await p.evaluate(() => new Promise(r => setTimeout(r, 260)));
  await p.screenshot({ path: 'tools/out/v3-切枪中.png' });

  // 近战挥击
  await p.evaluate(() => {
    const m = window.__g.game;
    m.switchTo(m.local, 2);
  });
  await p.waitForTimeout(700);
  await p.evaluate(() => {
    const m = window.__g.game;
    m.local.swingT = .22;
    m.melee(m.local);
  });
  await p.evaluate(() => new Promise(r => setTimeout(r, 90)));
  await p.screenshot({ path: 'tools/out/v4-近战挥击.png' });
  await ctx.close();
}

// ---- 最初 cf.html ----
{
  const ctx = await b.newContext({ viewport: { width: 1180, height: 720 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('legacy pageerror:', e.message));
  await p.goto(BASE + 'cf.html', { waitUntil: 'load' });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: 'tools/out/l0-初始.png' });
  const btns = await p.evaluate(() => [...document.querySelectorAll('button,[role=button],.btn,.card')]
    .map(e => (e.id || '') + ':' + (e.textContent || '').trim().slice(0, 12)).filter(s => s.length > 1).slice(0, 40));
  console.log('legacy 可点元素：' + JSON.stringify(btns));
  await ctx.close();
}
await b.close();
console.log('shots ok');
