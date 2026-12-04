// 只截枪模区域（下半屏中央），放大看手持姿态
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const OPTS = { mode: 'tdm', team: 'human', size: 8, diff: 'normal', round: 300, limit: 40, quality: 'high', vol: 0, fov: 78, view: 0, sens: 1, tsens: 1.15 };
const c = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
await c.addInitScript(o => { try { localStorage.setItem('cf_bio_opts', JSON.stringify(o)); } catch (e) { } }, OPTS);
const p = await c.newPage();
p.on('pageerror', e => console.log('PAGEERR', e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p.evaluate(() => document.getElementById('btnStart').click());
await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });
await p.waitForTimeout(2500);

const CLIP = { x: 480, y: 360, width: 520, height: 340 };
await p.screenshot({ path: 'shots/vm-rifle.png', clip: CLIP });

// 逐武器截：0 步枪 / 1 手枪 / 2 刀
for (const slot of [1, 2]) {
  await p.evaluate((s) => { const m = window.__g.game; m.local.slot = s; m.switchTo(m.local, s); }, slot);
  await p.waitForTimeout(2200);
  await p.screenshot({ path: `shots/vm-slot${slot}.png`, clip: CLIP });
}

const geom = await p.evaluate(() => {
  const m = window.__g.game;
  const out = [];
  m.vm.rig.traverse(o => {
    if (o.isMesh && /hand|glove|finger|arm/i.test(o.name)) {
      const w = o.getWorldPosition(new (m.local.pos.constructor)());
      const c = o.geometry?.boundingBox ? null : null;
      out.push({ n: o.name, x: +w.x.toFixed(3), y: +w.y.toFixed(3), z: +w.z.toFixed(3), vis: o.visible });
    }
  });
  return { gun: m.local.gun.def.id, hands: out, rigPos: (() => { const w = m.vm.rig.getWorldPosition(new (m.local.pos.constructor)()); return { x: +w.x.toFixed(2), y: +w.y.toFixed(2), z: +w.z.toFixed(2) }; })() };
});
console.log(JSON.stringify(geom, null, 1));
await b.close();
