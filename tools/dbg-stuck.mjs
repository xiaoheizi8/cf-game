// 取证：AI 卡住现场 + nav 不可达区域 + 地图几何陷阱
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function run(mode) {
  const ctx = await b.newContext({ viewport: { width: 1180, height: 720 } });
  await ctx.addInitScript((md) => {
    try {
      localStorage.setItem('cf_bio_opts', JSON.stringify({
        mode: md, team: 'human', size: 12, diff: 'normal', round: 300, limit: 30,
        ghostPick: 'auto', quality: 'low', sens: 1, tsens: 1.15, fov: 78, view: 0, vol: 0
      }));
    } catch (e) { }
  }, mode);
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('  pageerror:', e.message));
  await p.goto(BASE, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
  await p.evaluate(() => document.getElementById('btnStart').click());
  await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });

  // 1) 跑 90 秒虚拟时间，采样每台 AI 的位移
  const trace = await p.evaluate(() => {
    const m = window.__g.game;
    const hist = new Map();
    for (const a of m.actors) hist.set(a.id, { name: a.name, samples: [], fx: a.fx, faction: a.faction });
    let sim = 0;
    while (sim < 90 && m.playing) {
      m.update(1 / 60);
      sim += 1 / 60;
      if (Math.round(sim * 10) % 5 !== 0) continue;         // 每 0.5s 采样
      for (const a of m.actors) {
        const h = hist.get(a.id);
        // 有没有活目标：没目标的发呆不是卡住（全灭后幽灵本来就该站着）
        const hasT = !!(a.target && a.target.alive && a.target !== a) ? 1 : 0;
        if (!a.isLocal) h.samples.push([+a.pos.x.toFixed(2), +a.pos.y.toFixed(2), +a.pos.z.toFixed(2), a.alive ? 1 : 0, +m.now.toFixed(1), hasT, +a.moveAvg.toFixed(2)]);
        h.fx = a.fx; h.faction = a.faction;
      }
    }
    const out = [];
    for (const [id, h] of hist) {
      if (id === m.local.id) continue;
      const s = h.samples;
      if (!s.length) continue;
      // 最长“有活目标却几乎不动”的窗口：直接看 moveAvg（真实位移的指数平均），
      // 位置窗口会把“目标已死、target 未清空”的空转误判成卡住。
      let worst = { len: 0, at: null };
      for (let i = 0; i < s.length; i++) {
        if (!s[i][5] || !s[i][3] || s[i][6] > 1) continue;
        let j = i;
        while (j + 1 < s.length && s[j + 1][5] && s[j + 1][3] && s[j + 1][6] <= 1) j++;
        if ((j - i) * .5 > worst.len) worst = { len: +((j - i) * .5).toFixed(1), at: s[i] };
      }
      const moved = +Math.hypot(s[s.length - 1][0] - s[0][0], s[s.length - 1][2] - s[0][2]).toFixed(1);
      const tv = s.filter(x => x[5]);
      const avg = tv.length ? +(tv.reduce((q, x) => q + x[6], 0) / tv.length).toFixed(2) : 0;
      const slow = +(tv.filter(x => x[6] <= 1).length / Math.max(1, tv.length) * 100).toFixed(0);
      out.push({ id, name: h.name, fx: h.fx, faction: h.faction, stuckSec: worst.len, at: worst.at, moved, tgtSec: +(tv.length * .5).toFixed(1), avg, slow });
    }
    return { sim, out, phase: m.phase, playing: m.playing };
  });

  const diag = await p.evaluate((ids) => {
    const m = window.__g.game, nv = m.nav, w = m.world;
    const res = [];
    for (const id of ids) {
      const a = m.actors.find(x => x.id === id);
      if (!a) continue;
      const i = nv.idx(a.pos.x, a.pos.z);
      const t = a.target;
      // 周围 3x3 格子状态
      const n = nv.n, gx = Math.floor((a.pos.x - nv.min) / nv.cell), gz = Math.floor((a.pos.z - nv.min) / nv.cell);
      const cells = [];
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const x = gx + dx, z = gz + dz;
        if (x < 0 || z < 0 || x >= n || z >= n) { cells.push('OUT'); continue; }
        const k = z * n + x;
        cells.push((nv.blocked[k] ? 'B' : '.') + Math.round(nv.ground[k] * 10) / 10);
      }
      // 卡住点附近的实体
      const near = w.boxes.filter(bx => Math.abs((bx.min.x + bx.max.x) / 2 - a.pos.x) < 3 && Math.abs((bx.min.z + bx.max.z) / 2 - a.pos.z) < 3)
        .map(bx => ({ y: [+bx.min.y.toFixed(1), +bx.max.y.toFixed(1)], sz: [+(bx.max.x - bx.min.x).toFixed(1), +bx.max.z.toFixed(1)] }));
      res.push({
        id, name: a.name, fx: a.fx, alive: a.alive, pos: [+a.pos.x.toFixed(1), +a.pos.y.toFixed(1), +a.pos.z.toFixed(1)],
        cellWalkable: nv.walkable(i), ground: +nv.groundAt(a.pos.x, a.pos.z).toFixed(2), feetY: +a.pos.y.toFixed(2),
        speed: +a.speedNow.toFixed(2), wish: a.wish ? [+a.wish.x.toFixed(2), +a.wish.z.toFixed(2)] : null,
        pathLen: (a.path || []).length, repath: +(a.repath || 0).toFixed(2),
        target: t ? { name: t.name, d: +t.pos.distanceTo(a.pos).toFixed(1), los: nv.los(w, a.pos.clone().setY(a.pos.y + 1), t.pos.clone().setY(t.pos.y + 1)) } : null,
        pathToTarget: t ? !!nv.path(a.pos.x, a.pos.z, t.pos.x, t.pos.z, .55) : null,
        cells, near: near.slice(0, 5), nearN: near.length
      });
    }
    return res;
  }, trace.out.filter(o => o.stuckSec >= 3).map(o => o.id));

  // 2) nav 区域分析：从双方出生点洪泛，看有多少可行走格子到不了
  const region = await p.evaluate(() => {
    const m = window.__g.game, nv = m.nav, n = nv.n;
    const step = .55;
    const reach = new Uint8Array(n * n);
    const q = [];
    const push = (x, z) => {
      const i = nv.idx(x, z);
      if (!nv.walkable(i) || reach[i]) return;
      reach[i] = 1; q.push(i);
    };
    for (const s of ([] .concat(m.map.humanSpawns || [], m.map.ghostSpawns || [], m.map.supply || [], m.map.aSpawns || [], m.map.bSpawns || []))) push(s.x, s.z);
    for (const a of m.actors) push(a.pos.x, a.pos.z);
    if (!q.length) { for (let i = 0; i < n * n; i++) if (nv.walkable(i)) { reach[i] = 1; q.push(i); break; } }
    const dirs = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1];
    for (let h = 0; h < q.length; h++) {
      const cur = q[h], cx = cur % n, cz = (cur / n) | 0, gy = nv.ground[cur];
      for (const d of dirs) {
        const nx = cur + d;
        if (nx < 0 || nx >= n * n) continue;
        const ax = nx % n, az = (nx / n) | 0;
        if (Math.abs(ax - cx) > 1 || Math.abs(az - cz) > 1) continue;
        if (reach[nx] || !nv.walkable(nx)) continue;
        if (nv.ground[nx] - gy > step) continue;
        reach[nx] = 1; q.push(nx);
      }
    }
    let walk = 0, un = 0;
    const bad = [];
    for (let i = 0; i < n * n; i++) {
      if (!nv.walkable(i)) continue;
      walk++;
      if (!reach[i]) {
        un++;
        if (bad.length < 8) {
          const x = i % n, z = (i / n) | 0;
          bad.push([+(nv.min + (x + .5) * nv.cell).toFixed(1), +(nv.ground[i]).toFixed(1), +(nv.min + (z + .5) * nv.cell).toFixed(1)]);
        }
      }
    }
    let blocked = 0;
    for (let i = 0; i < n * n; i++) if (nv.blocked[i]) blocked++;
    return { n, cells: n * n, walkable: walk, blocked, unreachable: un, pct: +(un / Math.max(1, walk) * 100).toFixed(1), bad };
  });

  await ctx.close();
  return { trace, diag, region };
}

for (const mp of ['bio', 'tdm']) {
  console.log('\n======== ' + mp + ' ========');
  const r = await run(mp);
  console.log('地图：' + (r.region.name || '') + '  格子 ' + r.region.n + '² 可行走 ' + r.region.walkable + ' 不可达 ' + r.region.unreachable + '（' + r.region.pct + '%）');
  console.log('不可达样本 [x, ground, z]：', JSON.stringify(r.region.bad));
  const stuck = r.trace.out.filter(o => o.stuckSec >= 3);
  console.log(`虚拟 ${r.trace.sim.toFixed(0)}s 后 phase=${r.trace.phase} playing=${r.trace.playing}`);
  console.log('卡住(有目标却≥3s 位移<0.6m)的 AI：' + stuck.length + ' / ' + r.trace.out.length);
  for (const o of stuck) console.log('  ' + o.name + ' [' + o.faction + '/' + o.fx + '] 卡 ' + o.stuckSec + 's（有目标 ' + o.tgtSec + 's，均速 ' + o.avg + '，慢速占比 ' + o.slow + '%）@ ' + JSON.stringify(o.at) + ' 总位移 ' + o.moved + 'm');
  const all = r.trace.out.filter(o => o.tgtSec > 5);
  if (all.length) console.log('  全场：有目标 AI ' + all.length + ' 台，均速中位 ' + all.map(o => o.avg).sort((a, b) => a - b)[all.length >> 1] + ' m/s，慢速(>3s连续)台数 ' + stuck.length);
  for (const d of r.diag) {
    console.log('  --- ' + d.name + ' ' + JSON.stringify(d.pos) + ' 格子可走=' + d.cellWalkable + ' ground=' + d.ground + ' feet=' + d.feetY + ' speed=' + d.speed);
    console.log('      wish=' + JSON.stringify(d.wish) + ' pathLen=' + d.pathLen + ' pathToTarget=' + d.pathToTarget + ' target=' + JSON.stringify(d.target));
    console.log('      cells=' + d.cells.join(' '));
    console.log('      nearBoxes(' + d.nearN + ')=' + JSON.stringify(d.near));
  }
}
await b.close();
