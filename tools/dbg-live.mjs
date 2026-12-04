// 一次性：直接打线上地址，确认真能开局（可临时用）
import { chromium } from 'playwright';
const URL_SITE = 'https://xiaoheizi8.github.io/cf-game/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
const p = await ctx.newPage();
const errs = [], bad = [];
p.on('pageerror', e => errs.push('pageerror: ' + e.message));
p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)); });
p.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url().slice(29)); });

const t0 = Date.now();
await p.goto(URL_SITE, { waitUntil: 'load' });
let boot = false;
try { await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 90000 }); boot = true; } catch { }
console.log('boot=' + boot + ' (' + (Date.now() - t0) + 'ms)', JSON.stringify(await p.evaluate(() => ({
  title: document.title, mode: window.__g && window.__g.opts.mode, canvas: !!document.querySelector('canvas'),
  cards: document.querySelectorAll('#modeSel .mcard').length, fs: !!document.querySelector('[data-fs="hub"]')
}))));
await p.screenshot({ path: 'tools/out/live-menu.png' });

if (boot) {
  await p.evaluate(() => document.getElementById('btnStart').click());
  await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 60000 });
  await p.evaluate(() => { for (let i = 0; i < 120; i++) window.__g.game.update(1 / 60); });
  const st = await p.evaluate(() => ({
    phase: window.__g.game.phase, actors: window.__g.game.actors.length,
    draw: window.__g.engine.renderer.info.render.calls, tris: window.__g.engine.renderer.info.render.triangles
  }));
  console.log('in game:', JSON.stringify(st));
  await p.screenshot({ path: 'tools/out/live-play.png' });
  const cf = await p.evaluate(async () => (await fetch('cf.html')).status);
  console.log('classic cf.html ->', cf);
}
console.log('4xx=' + (bad.length ? bad.slice(0, 5).join(', ') : 'none'));
console.log('errors=' + (errs.length ? errs.slice(0, 5).join(' | ') : 'none'));
await b.close();
