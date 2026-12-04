// 调试：全屏切换后鼠标视角是否还能用（可临时用）
// 用真实点击建立指针锁，再按 F 切全屏，看锁掉不掉、掉之后能不能恢复
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', e => errs.push(e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });

const state = () => p.evaluate(() => ({
  screen: window.__g.screen,
  lockedFlag: window.__g.locked,
  pl: document.pointerLockElement ? document.pointerLockElement.tagName : null,
  fs: !!document.fullscreenElement,
  yaw: +window.__g.game.local.yaw.toFixed(4)
}));

// 真实点击开始（有用户手势，指针锁应该能成）
await p.click('#btnStart');
await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });
await p.waitForTimeout(800);
console.log('1 开局后        ', JSON.stringify(await state()));

await p.mouse.move(640, 360);
await p.mouse.move(700, 360, { steps: 6 });
await p.evaluate(() => { for (let i = 0; i < 4; i++) window.__g.game.update(1 / 60); });
const s2 = await state();
console.log('2 移动鼠标后    ', JSON.stringify(s2));

// 按 F 切全屏
await p.keyboard.press('KeyF');
await p.waitForTimeout(900);
const s3 = await state();
console.log('3 按 F 全屏后   ', JSON.stringify(s3));

await p.mouse.move(700, 360);
await p.mouse.move(760, 360, { steps: 6 });
await p.evaluate(() => { for (let i = 0; i < 4; i++) window.__g.game.update(1 / 60); });
const s4 = await state();
console.log('4 全屏里移动鼠标', JSON.stringify(s4), 'yawDelta=' + (s4.yaw - s3.yaw).toFixed(4));

// 点「继续」尝试恢复
if (s3.screen === 'pause') {
  await p.click('#btnResume');
  await p.waitForTimeout(900);
  const s5 = await state();
  console.log('5 点继续后      ', JSON.stringify(s5));
  await p.mouse.move(600, 360);
  await p.mouse.move(680, 360, { steps: 6 });
  await p.evaluate(() => { for (let i = 0; i < 4; i++) window.__g.game.update(1 / 60); });
  const s6 = await state();
  console.log('6 继续后移动鼠标', JSON.stringify(s6), 'yawDelta=' + (s6.yaw - s5.yaw).toFixed(4));
}
console.log('errors:', errs.length ? errs.slice(0, 4) : 'none');
await b.close();
