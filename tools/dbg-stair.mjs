import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await (await b.newContext({ viewport: { width: 900, height: 600 } })).newPage();
p.on('pageerror', e => console.log('PAGEERR', e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p.evaluate(() => document.querySelector('#modeSel .mcard[data-m="bio"]').click());
await p.evaluate(() => document.getElementById('btnStart').click());
await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });

console.log(await p.evaluate(() => {
  const m = window.__g.game, nav = m.nav;
  const out = [];
  out.push(`cell=${nav.cell} n=${nav.n} min=${nav.min}`);
  // 沿楼梯中心线按“格子”取值，找出 >1.05 的上升台阶
  let prev = null;
  for (let z = -17; z <= -4; z += nav.cell) {
    const i = nav.idx(0, z);
    const g = nav.groundAt(0, z);
    const wk = nav.walkable(i);
    const d = prev === null ? null : +(g - prev).toFixed(2);
    out.push(`z=${z.toFixed(2)} walk=${wk} g=${g > 50 ? 'X' : g.toFixed(2)} rise=${d === null ? '-' : d}${d !== null && d > 1.05 ? '  ← 卡点' : ''}`);
    prev = g;
  }
  out.push('--- 平台顶面格子 ---');
  for (const [x, z] of [[0, 0], [0, 2], [0, 4], [0, 5.5], [0, 6.5], [2, 3], [-2, 3]]) {
    const i = nav.idx(x, z);
    out.push(`(${x},${z}) walk=${nav.walkable(i)} g=${nav.groundAt(x, z).toFixed(2)}`);
  }
  out.push('--- 逐段寻路 ---');
  const legs = [[0, -16.5], [0, -13], [0, -10], [0, -7.5], [0, -6], [0, 3], [0, 0]];
  for (let i = 0; i < legs.length - 1; i++) {
    const r = nav.path(legs[i][0], legs[i][1], legs[i + 1][0], legs[i + 1][1]);
    out.push(`${JSON.stringify(legs[i])}→${JSON.stringify(legs[i + 1])} ok=${!!r} len=${r ? r.length : -1}`);
  }
  return out.join('\n');
}));
await b.close();
