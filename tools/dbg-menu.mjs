// 调试：菜单在 1280x720 下各块高度（可临时用）
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const c = await b.newContext({ viewport: { width: 1280, height: 720 } });
const t = await c.newPage();
await t.goto(BASE + '?lock=1', { waitUntil: 'load' });
await t.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
const r = await t.evaluate(() => {
  const px = (el) => Math.round(el.getBoundingClientRect().height);
  const panel = document.querySelector('.panel');
  const kids = [...panel.children].map(e => (e.className || e.tagName) + '=' + px(e));
  const start = document.getElementById('btnStart').getBoundingClientRect();
  const screen = document.querySelector('#menu .screen, .screen');
  return {
    vh: innerHeight,
    screenH: screen ? px(screen) : 0,
    panelH: px(panel),
    kids,
    startBottom: Math.round(start.bottom),
    cols: getComputedStyle(document.querySelector('.menuBox')).gridTemplateColumns
  };
});
console.log(JSON.stringify(r, null, 1));
await b.close();
