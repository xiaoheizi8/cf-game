// 干净机位：只拍手，不做任何状态测量
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const shot = async (opts, name, fn) => {
  const ctx = await b.newContext({ viewport: { width: 1180, height: 720 } });
  await ctx.addInitScript((o) => {
    try { localStorage.setItem('cf_bio_opts', JSON.stringify(o)); } catch (e) { }
  }, opts);
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto(BASE, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
  await p.evaluate(() => document.querySelector('#modeSel .mcard[data-m="bio"]').click());
  await p.evaluate(() => document.getElementById('btnStart').click());
  await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });
  await p.evaluate(fn);
  await p.waitForTimeout(900);
  await p.screenshot({ path: `tools/out/${name}.png` });
  console.log('shot', name, JSON.stringify(await p.evaluate(() => {
    const m = window.__g.game, a = m.local;
    return { fx: a.fx, alive: a.alive, view: m.viewMode, vis: !!(m.vm.cur && m.vm.cur.visible), slot: a.def.id, ads: a.ads };
  })));
  await ctx.close();
};
const OPT = { mode: 'bio', team: 'human', size: 8, diff: 'normal', round: 300, limit: 40, quality: 'low', vol: 0, fov: 78 };

await shot(OPT, 'x1-腰射步枪', () => {
  const m = window.__g.game;
  m.timeLeft = 290;          // 停在准备阶段，别被感染流程改状态
  m.local.pos.set(0, m.nav.groundAt(0, 0, 12) + .05, 12);
  m.local.yaw = Math.PI;
});
await shot(OPT, 'x2-机瞄步枪', () => {
  const m = window.__g.game;
  m.timeLeft = 290;
  m.local.ads = true;
});
// evaluate 里的函数会被序列化到页面执行，引用不到 Node 侧闭包，所以机位代码内联
const THIRD_BODY = `
  m.timeLeft = 290;
  // 第三人称相机在人背后 3.2m，站在楼梯井里会被塔身挡住（上一版整屏是墙）。
  // 塔基是 34×34，取东侧空地 (26,0) 朝西看，正好把人和枪都框进来。
  a.pos.set(26, m.nav.groundAt(26, 0, 0) + .05, 0);
  a.yaw = Math.PI / 2;
  m.viewMode = 1;
  // 站着不动时枪垂在身侧，从正后方完全被身体挡住；据枪才举到肩上看得见。
  a.ads = true;
  a.pitch = -.12;
`;
await shot(OPT, 'x3-第三人称巴雷特', new Function('const m = window.__g.game, a = m.local; a.load(["barrett","knife"]); a.slot = 0;' + THIRD_BODY));
await shot(OPT, 'x5-第三人称近距离看手', new Function(`
  const m = window.__g.game, a = m.local;
  m.timeLeft = 290;
  a.load(['barrett', 'knife']); a.slot = 0;
  // 观战相机每帧会被 updateCamera 覆盖，所以用第一人称走近看别人据枪
  m.viewMode = 0;
  a.pos.set(24, m.nav.groundAt(24, 0, 0) + .05, 2.6);
  a.yaw = 0; a.pitch = -.1;
  const b = m.actors.find(x => x !== a && x.faction === 'human' && x.alive);
  b.pos.set(23.4, m.nav.groundAt(23.4, 0, 0) + .05, 0);
  b.yaw = -Math.PI / 2; b.ads = true; b.pitch = -.05;
`));
await shot(OPT, 'x4-第三人称军刀', new Function('const m = window.__g.game, a = m.local; a.load(["barrett","knife"]); a.slot = 1;' + THIRD_BODY));
await b.close();
