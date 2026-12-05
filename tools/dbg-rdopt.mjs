// 回合参数进菜单的验收探针：显隐 + 点击生效 + 真的传进对局
import { chromium } from 'playwright';

const b = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
pg.on('pageerror', e => errs.push(String(e)));
await pg.goto('http://127.0.0.1:5183/', { waitUntil: 'load' });
await pg.waitForFunction(() => window.__g !== undefined, null, { timeout: 20000 });
// 载入界面时整个 .screen 是 display:none，所有行高度都是 0 —— 那时候测显隐毫无意义
await pg.waitForFunction(() => window.__g.screen === 'menu', null, { timeout: 25000 });
await pg.waitForTimeout(300);

const probe = () => pg.evaluate(() => {
  const vis = k => {
    const el = document.querySelector('.' + k);
    if (!el) return 'missing';
    const r = el.getBoundingClientRect();
    return r.height > 0 && !el.classList.contains('hidden') ? 'shown' : 'hidden';
  };
  const on = k => {
    const seg = document.querySelector('.seg[data-k="' + k + '"]');
    if (!seg) return 'no-seg';
    const btn = seg.querySelector('button.on');
    return btn ? btn.dataset.v : 'none';
  };
  return {
    need: vis('modeRounds'), len: vis('roundLen'),
    needOn: on('needRounds'), timeOn: on('roundTime'),
    mode: window.__g.opts.mode,
    opts: window.__g.opts.needRounds + '/' + window.__g.opts.roundTime,
  };
});

const bio = await probe();
console.log('生化模式  ', JSON.stringify(bio));

await pg.click('#modeSel .mcard[data-m="rounds"]');
// mcard 的点击会 location.reload()（地图要重建），只等固定毫秒会探到载入中的旧页面
await pg.waitForLoadState('load');
await pg.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 25000 });
await pg.waitForTimeout(300);
const rd = await probe();
console.log('回合模式  ', JSON.stringify(rd));

await pg.click('.seg[data-k="needRounds"] button[data-v="3"]');
await pg.click('.seg[data-k="roundTime"] button[data-v="90"]');
await pg.waitForTimeout(120);
const after = await probe();
console.log('点击之后  ', JSON.stringify(after));
await pg.screenshot({ path: 'shots/rd-settings.png' });

await pg.click('#btnStart');
await pg.waitForTimeout(900);
const live = await pg.evaluate(() => {
  const m = window.__g.game;
  return { need: m.rnd.need, left: Math.round(m.rnd.left), half: m.halfAt, mode: m.cfg.mode };
});
console.log('开局实测  ', JSON.stringify(live));
console.log(errs.length ? 'PAGEERR ' + errs.join(' | ') : 'no page errors');
await b.close();
