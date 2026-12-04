// nav 连通性专项：楼梯格子是否可走、金字塔顶是否可达、寻路是否成功
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 720 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('cf_bio_opts', JSON.stringify({
      mode: 'bio', team: 'human', size: 8, diff: 'normal', round: 180, limit: 30, quality: 'low', vol: 0
    }));
  } catch (e) { }
});
const p = await ctx.newPage();
p.on('pageerror', e => console.log('pageerror:', e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });

const r = await p.evaluate(() => {
  const g = window.__g.game, nv = g.nav, n = nv.n;
  const at = (x, z) => {
    const i = nv.idx(x, z);
    if (i < 0) return 'OUT';
    return (nv.blocked[i] ? 'B' : '.') + nv.ground[i].toFixed(2);
  };
  // 沿楼梯中心线取样（北楼梯 z 从 -16 → -6.2）
  const run = [];
  for (let z = -17.5; z <= -5; z += 1) run.push(z.toFixed(1) + ':' + at(0, z));
  // 台地东脚（幽灵常堵处）→ 顶
  const cases = [
    ['东脚(18.4,3)→顶(0,0)', 18.4, 3, 0, 0],
    ['楼梯口(0,-17.5)→顶(0,0)', 0, -17.5, 0, 0],
    ['西场(-25,10)→顶(0,0)', -25, 10, 0, 0],
    ['顶(0,0)→楼梯口(0,-17.5)', 0, 0, 0, -17.5],
    ['南面(18.4,-3)→顶', 18.4, -3, 0, 0],
  ];
  const paths = cases.map(([name, sx, sz, tx, tz]) => {
    const t0 = performance.now();
    const path = nv.path(sx, sz, tx, tz, .55);
    const ms = +(performance.now() - t0).toFixed(1);
    return { name, ok: !!path, len: path ? path.length : -1, ms, tail: path && path.length ? path.slice(-2).map(v => [v.x.toFixed(1), v.y.toFixed(1), v.z.toFixed(1)]) : null };
  });
  // 高处可达格子统计
  let high = 0, highReach = 0;
  const reach = new Uint8Array(n * n), q = [];
  const seed = (x, z) => { const i = nv.idx(x, z); if (nv.walkable(i) && !reach[i]) { reach[i] = 1; q.push(i); } };
  for (const s of g.map.humanSpawns) seed(s.x, s.z);
  for (const s of g.map.ghostSpawns) seed(s.x, s.z);
  const dirs = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1];
  for (let h = 0; h < q.length; h++) {
    const cur = q[h], cx = cur % n, cz = (cur / n) | 0, gy = nv.ground[cur];
    for (const d of dirs) {
      const nx = cur + d;
      if (nx < 0 || nx >= n * n) continue;
      const ax = nx % n, az = (nx / n) | 0;
      if (Math.abs(ax - cx) > 1 || Math.abs(az - cz) > 1) continue;
      if (reach[nx] || !nv.walkable(nx)) continue;
      const dy = nv.ground[nx] - gy;
      if (dy > .55 || -dy > 3.2) continue;
      reach[nx] = 1; q.push(nx);
    }
  }
  for (let i = 0; i < n * n; i++) {
    if (!nv.walkable(i) || nv.ground[i] < 8) continue;
    high++;
    if (reach[i]) highReach++;
  }
  return { run, paths, high, highReach, walkable: nv.walkable(nv.idx(0, -16)) };
});
console.log('楼梯中心线（z:格子）\n  ' + r.run.join('  '));
console.log('\n寻路：');
for (const x of r.paths) console.log('  ' + x.name + ' → ok=' + x.ok + ' len=' + x.len + ' 耗时=' + x.ms + 'ms 末点=' + JSON.stringify(x.tail));
console.log('\n高处(≥8m)格子 ' + r.high + '，其中从出生点可达 ' + r.highReach);
await b.close();
