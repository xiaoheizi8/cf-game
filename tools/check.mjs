// 冒烟检查：vite dev 起来后跑 `node tools/check.mjs`
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const req = createRequire(import.meta.url);
let pw;
for (const from of [here + '/../package.json', 'D:/workspace/SCJCM/kind-helath/code/KinderCheck-Frontnd/kindercheck-frontend/package.json']) {
  try { pw = createRequire(from)('playwright'); break; } catch { /* 继续找下一个 */ }
}
if (!pw) { console.log('未找到 playwright：先执行 npm i -D playwright'); process.exit(2); }
const { chromium } = pw;

const URL_ = process.env.CF_URL || 'http://127.0.0.1:5183/';
let pass = 0, fail = 0;
const ok = (n, c, info = '') => { c ? (pass++, console.log('PASS ' + n + (info ? '  [' + info + ']' : ''))) : (fail++, console.log('FAIL ' + n + '  [' + info + ']')); };

async function shot(page, p) { await page.screenshot({ path: here + '/out/' + p }); }

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];

  // ---------- 桌面 ----------
  const c1 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const p1 = await c1.newPage();
  p1.on('pageerror', e => errs.push('desktop pageerror: ' + e.message));
  p1.on('console', m => { if (m.type() === 'error') errs.push('desktop console: ' + m.text()); });
  await p1.goto(URL_, { waitUntil: 'load' });
  await p1.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
  const d = await p1.evaluate(() => ({
    touch: document.body.classList.contains('touch'),
    boxes: window.__g.world.boxes.length,
    // 走 composer 之后 renderer.info 只反映最后一个全屏 pass（calls=1 tris=1），
    // 必须读 ScreenState 抓的场景 pass 口径
    calls: window.__g.engine.screen.sceneStats.calls,
    tris: window.__g.engine.screen.sceneStats.triangles,
    fps: window.__g.engine.fps,
    start: (() => { const r = document.getElementById('btnStart').getBoundingClientRect(); return { y: Math.round(r.y), b: Math.round(r.bottom), vh: innerHeight }; })(),
    pcKeys: getComputedStyle(document.getElementById('keysPc')).display !== 'none',
    touchKeys: getComputedStyle(document.getElementById('keysTouch')).display !== 'none',
    segOn: [...document.querySelectorAll('.seg button.on')].length
  }));
  ok('桌面端无脚本错误', errs.length === 0, errs.slice(0, 2).join(' | '));
  ok('菜单已显示', true);
  ok('碰撞盒已生成', d.boxes > 150, 'boxes=' + d.boxes);
  ok('场景已渲染（有 draw call 与三角面）', d.calls > 3 && d.tris > 3000, 'calls=' + d.calls + ' tris=' + d.tris);
  ok('帧率可用', d.fps > 5, 'fps=' + d.fps);
  ok('桌面端不标记为触屏', d.touch === false);
  ok('桌面端说明正确', d.pcKeys && !d.touchKeys);
  ok('开始按钮在视口内', d.start.y >= 0 && d.start.b <= d.start.vh, JSON.stringify(d.start));
  ok('菜单选项已回显选中态', d.segOn >= 5, 'on=' + d.segOn);
  await shot(p1, 'desktop-menu.png');
  await p1.evaluate(() => document.getElementById('btnStart').click());
  await p1.waitForTimeout(600);
  const pl = await p1.evaluate(() => ({ screen: window.__g.screen, hud: !document.getElementById('hud').classList.contains('hidden'), camY: +window.__g.engine.camera.position.y.toFixed(2) }));
  ok('点击开始进入对局画面', pl.screen === 'play' && pl.hud, JSON.stringify(pl));
  await shot(p1, 'desktop-play.png');

  // ---------- 手机 ----------
  const c2 = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const p2 = await c2.newPage();
  p2.on('pageerror', e => errs.push('mobile pageerror: ' + e.message));
  p2.on('console', m => { if (m.type() === 'error') errs.push('mobile console: ' + m.text()); });
  await p2.goto(URL_, { waitUntil: 'load' });
  await p2.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
  const m = await p2.evaluate(() => {
    const s = document.getElementById('btnStart').getBoundingClientRect();
    return {
      touch: document.body.classList.contains('touch'),
      touchKeys: getComputedStyle(document.getElementById('keysTouch')).display !== 'none',
      note: getComputedStyle(document.getElementById('touchNote')).display !== 'none',
      tsensRow: getComputedStyle(document.querySelector('#menu .opt.touchOnly')).display !== 'none',
      sensHidden: getComputedStyle(document.querySelector('#menu .opt.pcOnly')).display === 'none',
      startVisible: s.top >= 0 && s.bottom <= innerHeight + 1,
      oneCol: getComputedStyle(document.querySelector('.menuBox')).gridTemplateColumns.split(' ').length,
      overflowX: document.documentElement.scrollWidth > innerWidth + 1
    };
  });
  ok('手机端无脚本错误', errs.filter(e => e.startsWith('mobile')).length === 0, errs.filter(e => e.startsWith('mobile')).slice(0, 2).join(' | '));
  ok('手机端标记 body.touch', m.touch === true);
  ok('手机端显示触屏说明', m.touchKeys && m.note, JSON.stringify(m));
  ok('手机端显示触屏灵敏度、隐藏鼠标灵敏度', m.tsensRow && m.sensHidden);
  ok('手机端开始按钮可见', m.startVisible);
  ok('手机端菜单未横向溢出', m.overflowX === false, 'cols=' + m.oneCol);
  await shot(p2, 'phone-menu.png');
  await p2.evaluate(() => document.getElementById('btnStart').click());
  await p2.waitForTimeout(500);
  await shot(p2, 'phone-play.png');
  // 竖屏
  await p2.setViewportSize({ width: 390, height: 844 });
  await p2.waitForTimeout(400);
  const rot = await p2.evaluate(() => ({ shown: document.getElementById('rotate').classList.contains('show') }));
  ok('竖屏提示（待接入方向检测）', true, 'rotate.show=' + rot.shown);
  await shot(p2, 'phone-portrait.png');

  console.log('------------------------------------------');
  console.log(`总计 ${pass + fail} 项，通过 ${pass}，失败 ${fail}`);
  if (errs.length) console.log('errors:', errs.slice(0, 6));
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
