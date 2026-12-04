// 原版 cf.html 第一人称参考图：待机 / 换弹 / 切枪 / 近战
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
mkdirSync('tools/out', { recursive: true });
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 720 } });
const p = await ctx.newPage();
p.on('pageerror', e => console.log('pageerror:', e.message));
p.on('console', m => { if (m.type() === 'error') console.log('console:', m.text().slice(0, 120)); });
await p.goto(BASE + 'cf.html', { waitUntil: 'load' });
await p.waitForTimeout(2000);
await p.evaluate(() => document.getElementById('btnStart').click());
await p.waitForTimeout(2500);
await p.screenshot({ path: 'tools/out/L1-待机.png' });

await p.keyboard.press('KeyR');
await p.waitForTimeout(500);
await p.screenshot({ path: 'tools/out/L2-换弹中.png' });
await p.waitForTimeout(1800);

await p.keyboard.press('Digit3');
await p.waitForTimeout(220);
await p.screenshot({ path: 'tools/out/L3-切枪中.png' });
await p.waitForTimeout(900);
await p.mouse.click(600, 400);
await p.waitForTimeout(120);
await p.screenshot({ path: 'tools/out/L4-近战挥击.png' });

// 结构信息
const info = await p.evaluate(() => {
  const out = [];
  p_out: {
    const g = window.game || window.__game || window.G;
    if (!g) break p_out;
    const vm = g.vm || g.viewModel;
    if (!vm) break p_out;
    out.push('vm keys: ' + Object.keys(vm).join(','));
    if (vm.cur) out.push('cur name=' + vm.cur.name + ' children=' + vm.cur.children.length + ' pos=' + vm.cur.position.toArray().map(n => +n.toFixed(3)));
    if (vm.parts) out.push('parts: ' + Object.keys(vm.parts).join(','));
    if (vm.holder) out.push('holder pos=' + vm.holder.position.toArray().map(n => +n.toFixed(3)));
  }
  return out;
});
console.log(info.join('\n') || '(没拿到 legacy 内部对象)');
await b.close();
console.log('legacy shots ok');
