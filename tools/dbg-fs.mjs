// 调试：全屏按钮 / F 键 / 状态同步（可临时用）
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const c = await b.newContext({ viewport: { width: 1280, height: 720 } });
const t = await c.newPage();
const errs = [];
t.on('pageerror', e => errs.push(e.message));
await t.goto(BASE + '?lock=1', { waitUntil: 'load' });
await t.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });

const label0 = await t.locator('[data-fs="hub"]').textContent();
await t.locator('[data-fs="hub"]').click();
await t.waitForTimeout(500);
const r1 = await t.evaluate(() => ({
  fsEl: !!document.fullscreenElement,
  label: document.querySelector('[data-fs="hub"]').textContent.trim(),
  on: document.querySelector('[data-fs="hub"]').classList.contains('on'),
  inner: [innerWidth, innerHeight]
}));
console.log('after hub click:', JSON.stringify(r1), '| before label:', JSON.stringify(label0));

// 再点一次退出
await t.locator('[data-fs="hub"]').click();
await t.waitForTimeout(400);
const r2 = await t.evaluate(() => ({ fsEl: !!document.fullscreenElement, label: document.querySelector('[data-fs="hub"]').textContent.trim() }));
console.log('after toggle off:', JSON.stringify(r2));

// F 键
await t.keyboard.press('KeyF');
await t.waitForTimeout(400);
const r3 = await t.evaluate(() => ({ fsEl: !!document.fullscreenElement }));
console.log('after KeyF:', JSON.stringify(r3));
await t.keyboard.press('KeyF');
await t.waitForTimeout(300);

// 进对局看手机「全」按钮 + 暂停里的按钮
await t.evaluate(() => document.getElementById('btnStart').click());
await t.waitForFunction(() => window.__g.game.playing, null, { timeout: 20000 });
const r4 = await t.evaluate(() => ({
  pauseBtn: !!document.querySelector('[data-fs="pause"]'),
  touchBtn: !!document.querySelector('.tb-fs'),
  touchVisible: (() => { const e = document.querySelector('.tb-fs'); return e ? getComputedStyle(e).display : 'none'; })()
}));
console.log('in game:', JSON.stringify(r4));

// 触屏布局：「全」按钮存在并可点
const ct = await b.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
const tp = await ct.newPage();
tp.on('pageerror', e => errs.push('touch: ' + e.message));
await tp.goto(BASE + '?touch=1&lock=1', { waitUntil: 'load' });
await tp.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await tp.evaluate(() => document.getElementById('btnStart').click());
await tp.waitForFunction(() => window.__g.game.playing, null, { timeout: 20000 });
const tr = await tp.evaluate(() => {
  const e = document.querySelector('.tb-fs');
  return { exists: !!e, vis: e ? getComputedStyle(e).display : 'none', box: e ? [Math.round(e.getBoundingClientRect().x), Math.round(e.getBoundingClientRect().y)] : null };
});
console.log('touch btn:', JSON.stringify(tr));
const hit = await tp.evaluate(() => {
  const e = document.querySelector('.tb-fs');
  const r = e.getBoundingClientRect();
  const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  const other = document.querySelector('.tb-view');
  const r2 = other ? other.getBoundingClientRect() : null;
  const at2 = r2 ? document.elementFromPoint(r2.x + r2.width / 2, r2.y + r2.height / 2) : null;
  const z = (el) => el ? getComputedStyle(el).zIndex + '/' + getComputedStyle(el).position : '-';
  return {
    fsAt: at ? at.className || at.tagName : null, fsZ: z(e),
    viewAt: at2 ? at2.className || at2.tagName : null, viewZ: z(other),
    fsRect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
    viewRect: r2 ? [Math.round(r2.x), Math.round(r2.y)] : null
  };
});
console.log('hit test:', JSON.stringify(hit));
if (tr.exists) {
  await tp.evaluate(() => {
    window.__fsCalls = 0;
    window.__fsErr = '';
    const p = Element.prototype.requestFullscreen;
    Element.prototype.requestFullscreen = function (o) {
      window.__fsCalls++;
      return p.call(this, o).catch(e => { window.__fsErr = String(e && e.name || e); throw e; });
    };
  });
  await tp.locator('.tb-fs').tap();
  await tp.waitForTimeout(500);
  console.log('tap ->', JSON.stringify(await tp.evaluate(() => ({
    calls: window.__fsCalls, err: window.__fsErr, fs: !!document.fullscreenElement, cls: document.querySelector('.tb-fs').className
  }))));
  const v0 = await tp.evaluate(() => window.__g.game.viewMode);
  await tp.locator('.tb-view').tap();
  await tp.waitForTimeout(300);
  console.log('tap .tb-view ->', JSON.stringify(await tp.evaluate((p) => ({ before: p, after: window.__g.game.viewMode }), v0)));
  // 直接按代码路径按一次：证明 switch 是否走到
  const c0 = await tp.evaluate(() => window.__fsCalls);
  await tp.evaluate(() => window.__g.input.press('fs', true));
  await tp.waitForTimeout(400);
  console.log('press() direct ->', JSON.stringify(await tp.evaluate((b) => ({ callsBefore: b, calls: window.__fsCalls, err: window.__fsErr, fs: !!document.fullscreenElement }), c0)));
  await tp.locator('.tb-fs').click();
  await tp.waitForTimeout(500);
  console.log('click ->', JSON.stringify(await tp.evaluate(() => ({
    calls: window.__fsCalls, err: window.__fsErr, fs: !!document.fullscreenElement
  }))));
  await tp.screenshot({ path: 'tools/out/touch-fs.png' });
}
console.log('errors:', errs.length ? errs : 'none');
await b.close();
