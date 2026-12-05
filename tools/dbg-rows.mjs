// 诊断：这三行到底被什么挡住了 —— 打自己的 class、display、以及祖先链的可见性
import { chromium } from 'playwright';

const b = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
await pg.goto('http://127.0.0.1:5183/?mode=rounds', { waitUntil: 'load' });
await pg.waitForFunction(() => window.__g !== undefined, null, { timeout: 20000 });
await pg.waitForTimeout(500);

const out = await pg.evaluate(() => {
  const chain = el => {
    const parts = [];
    let n = el;
    while (n && n !== document.body) {
      const cs = getComputedStyle(n);
      const r = n.getBoundingClientRect();
      parts.push(n.tagName + '.' + (n.className || '-') +
        '{' + cs.display + '/' + cs.visibility + '/' + (cs.opacity) + ' ' +
        Math.round(r.width) + 'x' + Math.round(r.height) + '}');
      n = n.parentElement;
    }
    return parts.join(' <= ');
  };
  const rows = {};
  for (const k of ['modeRounds', 'roundLen', 'modeBio', 'modeTdm']) {
    const el = document.querySelector('.' + k);
    rows[k] = el ? chain(el) : 'MISSING';
  }
  return { rows, screen: window.__g.screen, mode: window.__g.opts.mode };
});
console.log('screen=' + out.screen + ' mode=' + out.mode);
for (const k of Object.keys(out.rows)) console.log('\n## ' + k + '\n' + out.rows[k]);
await b.close();
