// 浏览器内扫描：两张地图的碰撞盒是否有 min>max 的反盒 + 台阶附近原始数据
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function scan(mode) {
  const ctx = await b.newContext({ viewport: { width: 1180, height: 720 } });
  await ctx.addInitScript((md) => {
    try {
      localStorage.setItem('cf_bio_opts', JSON.stringify({
        mode: md, team: 'human', size: 8, diff: 'normal', round: 180, limit: 30, quality: 'low', vol: 0
      }));
    } catch (e) { }
  }, mode);
  const p = await ctx.newPage();
  await p.goto(BASE, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
  const r = await p.evaluate(() => {
    const w = window.__g.world;
    const bad = [];
    const tags = {};
    w.boxes.forEach((bx, i) => {
      tags[bx.tag] = (tags[bx.tag] || 0) + 1;
      const inv = [];
      if (bx.min.x > bx.max.x) inv.push('x');
      if (bx.min.y > bx.max.y) inv.push('y');
      if (bx.min.z > bx.max.z) inv.push('z');
      if (inv.length) bad.push({ i, inv, tag: bx.tag, min: [+bx.min.x.toFixed(2), +bx.min.y.toFixed(2), +bx.min.z.toFixed(2)], max: [+bx.max.x.toFixed(2), +bx.max.y.toFixed(2), +bx.max.z.toFixed(2)] });
    });
    // 台阶附近（z ∈ [-18,-11]，|x|<4）
    const stair = w.boxes.filter(bx => Math.abs((bx.min.x + bx.max.x) / 2) < 4 && (bx.min.z + bx.max.z) / 2 > -18 && (bx.min.z + bx.max.z) / 2 < -11)
      .slice(0, 12).map(bx => ({
        tag: bx.tag,
        x: [+bx.min.x.toFixed(2), +bx.max.x.toFixed(2)],
        y: [+bx.min.y.toFixed(2), +bx.max.y.toFixed(2)],
        z: [+bx.min.z.toFixed(2), +bx.max.z.toFixed(2)]
      }));
    return { n: w.boxes.length, tags, badN: bad.length, bad: bad.slice(0, 12), stair };
  });
  await ctx.close();
  return r;
}

for (const m of ['bio', 'tdm']) {
  const r = await scan(m);
  console.log('\n==== ' + m + ' ====  boxes=' + r.n + '  tags=' + JSON.stringify(r.tags));
  console.log('反盒数量：' + r.badN);
  for (const x of r.bad) console.log('  #' + x.i + ' ' + x.tag + ' inv=' + x.inv.join(',') + ' min=' + JSON.stringify(x.min) + ' max=' + JSON.stringify(x.max));
  console.log('台阶区样本（前 12）：');
  for (const s of r.stair) console.log('  ' + s.tag + ' x=' + JSON.stringify(s.x) + ' y=' + JSON.stringify(s.y) + ' z=' + JSON.stringify(s.z));
}
await b.close();
