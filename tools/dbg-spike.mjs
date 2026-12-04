// 验证：渲染尖刺是否与「着色器程序数增长」同帧发生
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('cf_bio_opts', JSON.stringify({
      mode: 'bio', team: 'global', size: 8, diff: 'normal', round: 300, limit: 40,
      quality: 'low', vol: 0, fov: 78, ghostPick: 'red'
    }));
  } catch (e) { }
});
const p = await ctx.newPage();
p.on('pageerror', e => console.log('PAGEERR', e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p.evaluate(() => document.querySelector('#modeSel .mcard[data-m="bio"]').click());
await p.evaluate(() => document.getElementById('btnStart').click());
await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });

await p.evaluate(() => {
  const G = window.__g, e = G.engine, g = G.game;
  const S = window.__s = { rows: [] };
  const rr = e.renderer.render.bind(e.renderer);
  const info = e.renderer.info;
  let pend = [];
  e.renderer.render = function (scene, cam) {
    const a = performance.now();
    rr(scene, cam);
    const d = performance.now() - a;
    if (scene !== e.vmScene) {
      pend.push(d);
      S.rows.push([+d.toFixed(2), info.programs ? info.programs.length : -1,
      info.render.calls, g.phase, +performance.now().toFixed(0)]);
    }
    if (S.rows.length > 3000) S.rows.shift();
  };
});
await p.waitForTimeout(3000);
// 进感染阶段，把形态逐个点出来
await p.evaluate(() => { window.__g.game.timeLeft = 200; });
await p.waitForTimeout(9000);
await p.evaluate(() => {
  const m = window.__g.game;
  m.beginInfection();
  const d = m.local.gun.def;
  window.__f = setInterval(() => {
    try {
      m.input.mouse.l = true;
      for (const x of m.actors) if (x.alive && x !== m.local) m.damage(x, 15, m.local, d, 'body');
    } catch (e) { }
  }, 50);
});
await p.waitForTimeout(12000);

const rows = await p.evaluate(() => window.__s.rows);
const byPhase = {};
for (const r of rows) (byPhase[r[3]] ||= []).push(r);
console.log('阶段        帧数  渲染中位  渲染P95  最大   程序数范围  最大帧的程序数/是否增长');
for (const [ph, rs] of Object.entries(byPhase)) {
  const t = rs.map(r => r[0]).sort((a, b) => a - b);
  const worst = rs.reduce((a, x) => x[0] > a[0] ? x : a, rs[0]);
  const pr = rs.map(r => r[1]);
  const grew = pr.indexOf(worst[1]) === pr.lastIndexOf(worst[1]) && worst[1] > Math.min(...pr);
  console.log(
    `${ph.padEnd(10)} ${String(rs.length).padStart(5)} ${t[t.length >> 1].toFixed(2).padStart(9)} ${t[Math.floor(t.length * .95)].toFixed(2).padStart(9)} ${t[t.length - 1].toFixed(2).padStart(7)}  ${Math.min(...pr)}–${Math.max(...pr)}        worst prog=${worst[1]} calls=${worst[2]} ${grew ? '★程序数在该帧后不再出现（疑似该帧新建）' : '非首次出现'}`
  );
}
// 尖刺帧的上下文：前后各 3 帧
const spikes = rows.map((r, i) => ({ r, i })).filter(x => x.r[0] > 30);
console.log('\n>30ms 的帧共', spikes.length, '个');
for (const s of spikes.slice(0, 6)) {
  const around = rows.slice(Math.max(0, s.i - 2), s.i + 3)
    .map((x, j) => `${j === 2 ? '>>' : '  '}${x[0].toFixed(1)}ms p${x[1]} c${x[2]}`).join(' | ');
  console.log(around);
}
await b.close();
