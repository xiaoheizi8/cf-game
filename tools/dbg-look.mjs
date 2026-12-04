// 实测俯仰/朝向是否反：A) 直接比对相机与 forward；B) 单轴移动鼠标看屏幕朝向
// 可临时用
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
const p = await ctx.newPage();
p.on('pageerror', e => console.log('pageerror', e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 90000 });
await p.click('#btnStart');
await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 60000 });
await p.waitForTimeout(500);

// A) 静态一致性：给定 pitch，相机视线与弹道方向应当同向
const align = await p.evaluate(() => {
  const m = window.__g.game, cam = window.__g.engine.camera, V = m.local.pos.constructor;
  const out = [];
  for (const view of [0, 1]) {
    m.viewMode = view;
    for (const pitch of [.45, -.45]) {
      m.local.pitch = pitch; m.local.punchP = 0; m.local.punchY = 0; m.local.yaw = .3;
      m.local.ads = false; m.local.scoped = false;
      m.update(1 / 60);
      const f = m.local.forward(new V(0, 0, 0));
      const c = cam.getWorldDirection(new V(0, 0, 0));
      out.push({
        view, pitch: +pitch.toFixed(2),
        dot: +(f.x * c.x + f.y * c.y + f.z * c.z).toFixed(4),
        fwdY: +f.y.toFixed(3), camY: +c.y.toFixed(3)
      });
    }
  }
  m.viewMode = 0;
  return out;
});
console.log('A 相机 vs 弹道:');
for (const a of align) console.log('   view=' + a.view + ' pitch=' + a.pitch + ' dot=' + a.dot + ' fwdY=' + a.fwdY + ' camY=' + a.camY);

// B) 真实鼠标：只动一个轴，看屏幕里视线往哪走
const center = () => p.evaluate(() => {
  const m = window.__g.game;
  m.local.yaw = 0; m.local.pitch = 0; m.local.punchP = 0; m.local.punchY = 0;
  m.input.mouse.dx = 0; m.input.mouse.dy = 0;
  m.update(1 / 60);
});
const camNow = () => p.evaluate(() => {
  const m = window.__g.game, cam = window.__g.engine.camera, V = m.local.pos.constructor;
  const c = cam.getWorldDirection(new V(0, 0, 0));
  return { x: +c.x.toFixed(3), y: +c.y.toFixed(3), z: +c.z.toFixed(3) };
});

await center();
await p.mouse.move(640, 360);
await p.mouse.move(940, 360, { steps: 10 });   // 纯水平右移
await p.evaluate(() => { for (let i = 0; i < 6; i++) window.__g.game.update(1 / 60); });
const h = await camNow();
console.log('B 鼠标往右 300px -> 视线', JSON.stringify(h), h.x > 0 ? '（向右✓）' : '（向左✗反）');

await center();
await p.mouse.move(640, 360);
await p.mouse.move(640, 560, { steps: 8 });    // 纯垂直下移
await p.evaluate(() => { for (let i = 0; i < 6; i++) window.__g.game.update(1 / 60); });
const v = await camNow();
console.log('B 鼠标往下 200px -> 视线', JSON.stringify(v), v.y < 0 ? '（俯视✓）' : '（仰视✗反）');

await center();
await p.mouse.move(640, 360);
await p.mouse.move(640, 180, { steps: 8 });    // 纯垂直上移
await p.evaluate(() => { for (let i = 0; i < 6; i++) window.__g.game.update(1 / 60); });
const u = await camNow();
console.log('B 鼠标往上 180px -> 视线', JSON.stringify(u), u.y > 0 ? '（仰视✓）' : '（俯视✗反）');
await b.close();
