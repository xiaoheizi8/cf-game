// 单台 AI 逐帧取证：它到底在哪一步决定不动
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 900, height: 600 } });
await ctx.addInitScript(() => {
  localStorage.setItem('cf_bio_opts', JSON.stringify({ mode: 'bio', team: 'human', size: 12, diff: 'normal', round: 300, limit: 30, ghostPick: 'auto', quality: 'low', sens: 1, tsens: 1.15, fov: 78, view: 0, vol: 0 }));
});
const p = await ctx.newPage();
p.on('pageerror', e => console.log('PAGEERR', e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p.evaluate(() => document.getElementById('btnStart').click());
await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });

console.log(await p.evaluate(() => {
  const m = window.__g.game;
  // 先跑到感染阶段
  for (let i = 0; i < 60 * 40; i++) m.update(1 / 60);
  const gh = m.actors.filter(a => a.faction === 'ghost' && a.alive && !a.isLocal);
  if (!gh.length) return '没有幽灵';
  // 挑一台离人类最远的
  const hum = m.actors.find(a => a.faction === 'human' && a.alive);
  if (!hum) return '没有人类，无法判定追击';
  gh.sort((x, y) => y.pos.distanceTo(hum.pos) - x.pos.distanceTo(hum.pos));
  const a = gh[0];
  const rows = [];
  let last = a.pos.clone();
  for (let i = 0; i < 240; i++) {
    m.update(1 / 60);
    const d = a.pos.distanceTo(last);
    last = a.pos.clone();
    if (i % 4 === 0) rows.push(
      `f${i} pos[${a.pos.x.toFixed(1)},${a.pos.y.toFixed(1)},${a.pos.z.toFixed(1)}] Δ${d.toFixed(3)} ` +
      `real=${a.realSpeed.toFixed(2)} wish[${a.wish.x.toFixed(1)},${a.wish.z.toFixed(1)}] ` +
      `path=${(a.path || []).length} stuck=${a.stuckT.toFixed(1)} embed=${a.embedT.toFixed(1)} ` +
      `detour=${a.detour ? 'Y' : 'N'} tgt=${a.target ? a.target.name + '@' + a.target.pos.distanceTo(a.pos).toFixed(0) : 'none'} ` +
      `cell=${m.nav.walkable(m.nav.idx(a.pos.x, a.pos.z))}`);
  }
  return [`目标幽灵=${a.name}/${a.fx} 人类=${hum.name} 距离=${a.pos.distanceTo(hum.pos).toFixed(1)}`,
    `path()结果=${JSON.stringify((m.nav.path(a.pos.x, a.pos.z, hum.pos.x, hum.pos.z) || []).length)}`,
    ...rows].join('\n');
}));
await b.close();
