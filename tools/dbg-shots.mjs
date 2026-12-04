// 截图：菜单三卡布局 + 回合歼灭实战 HUD
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const OPTS = {
  mode: 'rounds', team: 'human', size: 8, diff: 'normal', round: 300, limit: 40,
  quality: 'mid', vol: 0, fov: 78, view: 0, sens: 1, tsens: 1.15,
  needRounds: 5, roundTime: 90, breakTime: 6
};

// 1) 菜单
const c1 = await b.newContext({ viewport: { width: 1280, height: 720 } });
const p1 = await c1.newPage();
p1.on('pageerror', e => console.log('PAGEERR', e.message));
await p1.goto(BASE, { waitUntil: 'load' });
await p1.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p1.waitForTimeout(1200);
await p1.screenshot({ path: 'shots/rd-menu.png' });
const geo = await p1.evaluate(() => {
  const cs = [...document.querySelectorAll('#modeSel .mcard')].map(c => {
    const r = c.getBoundingClientRect();
    return { m: c.dataset.m, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), lines: Math.round(r.height) };
  });
  const st = document.getElementById('btnStart').getBoundingClientRect();
  const panel = document.querySelector('.panel') || document.querySelector('#menu');
  return { cs, start: { y: Math.round(st.y), b: Math.round(st.bottom) }, vh: innerHeight, scroll: document.documentElement.scrollHeight };
});
console.log('cards:', JSON.stringify(geo.cs));
console.log('start:', JSON.stringify(geo.start), 'vh=', geo.vh, 'docH=', geo.scroll);

// 2) 回合歼灭：进入准备期截图，再开打后截图
const c2 = await b.newContext({ viewport: { width: 1280, height: 720 } });
await c2.addInitScript(o => { try { localStorage.setItem('cf_bio_opts', JSON.stringify(o)); } catch (e) { } }, OPTS);
const p2 = await c2.newPage();
p2.on('pageerror', e => console.log('PAGEERR2', e.message));
await p2.goto(BASE, { waitUntil: 'load' });
await p2.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p2.evaluate(() => document.getElementById('btnStart').click());
await p2.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });
await p2.waitForTimeout(1500);
await p2.screenshot({ path: 'shots/rd-break.png' });
const st1 = await p2.evaluate(() => {
  const m = window.__g.game;
  return { phase: m.phase, vp: m.view().phase, time: m.view().time, hum: m.view().hum, gho: m.view().gho, hl: m.view().humLabel, brk: +m.rnd.brk.toFixed(1) };
});
console.log('break:', JSON.stringify(st1));
// 打到回合进行中
await p2.evaluate(() => { const m = window.__g.game; for (let i = 0; i < 60 * 8; i++) m.update(1 / 60); });
await p2.waitForTimeout(900);
await p2.screenshot({ path: 'shots/rd-live.png' });
const st2 = await p2.evaluate(() => {
  const m = window.__g.game;
  return { vp: m.view().phase, time: m.view().time, hum: m.view().hum, gho: m.view().gho, live: m.rnd.live, kills: m.view().round.kills };
});
console.log('live:', JSON.stringify(st2));
console.log('shot sizes ok');
await b.close();
