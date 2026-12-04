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

const pts = process.argv[2] ? JSON.parse(process.argv[2]) : [[-4.9, 10], [-3.3, 6.2], [-4.6, 10], [0, 10], [0, -10], [5, 10], [-9.99, -0.1]];
console.log(await p.evaluate((pts) => {
  const m = window.__g.game, nav = m.nav, w = m.world;
  const out = [];
  for (const [x, z] of pts) {
    const i = nav.idx(x, z);
    out.push(`(${x},${z}) walk=${nav.walkable(i)} g=${nav.groundAt(x, z).toFixed(2)}`);
    if (nav.walkable(i)) continue;
    // 复现 nav 构造期的判定：候选高度 + 每个候选被谁挡住
    const wx = nav.min + (i % nav.n + .5) * nav.cell;
    const wz = nav.min + (((i / nav.n) | 0) + .5) * nav.cell;
    const cands = [0];
    for (const bx of w.boxes) {
      if (wx <= bx.min.x || wx >= bx.max.x || wz <= bx.min.z || wz >= bx.max.z) continue;
      const t = bx.max.y;
      if (t < .25 || t > 20 || cands.includes(t)) continue;
      cands.push(t);
    }
    cands.sort((a, b) => a - b);
    out.push(`   格中心=(${wx.toFixed(2)},${wz.toFixed(2)}) 候选=[${cands.map(c => c.toFixed(2)).join(',')}]`);
    for (const c of cands.slice(0, 6)) {
      const hit = w.query ? null : null;
      // 手动找出与身体盒相交且顶面 > c+0.55 的盒子
      const bad = w.boxes.filter(bx =>
        bx.max.y > c + .55 &&
        bx.min.x < wx + .42 && bx.max.x > wx - .42 &&
        bx.min.z < wz + .42 && bx.max.z > wz - .42 &&
        bx.min.y < c + .12 + 1.72 && bx.max.y > c + .12);
      out.push(`   c=${c.toFixed(2)} blocked=${w.blocked(wx, c + .12, wz, .42, 1.72, c + .55)} 阻挡盒 ${bad.length} 个: ` +
        bad.slice(0, 3).map(bx => `y[${bx.min.y.toFixed(1)},${bx.max.y.toFixed(1)}] x[${bx.min.x.toFixed(1)},${bx.max.x.toFixed(1)}] z[${bx.min.z.toFixed(1)},${bx.max.z.toFixed(1)}]`).join(' | '));
    }
  }
  return out.join('\n');
}, pts));
await b.close();
