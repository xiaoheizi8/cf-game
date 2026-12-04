// 场景建模取证：四个机位截图（墙浮雕 / 断柱 / 火把火盆 / 楼梯+壁龛）
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 720 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('cf_bio_opts', JSON.stringify({
      mode: 'bio', team: 'human', size: 8, diff: 'normal', round: 300, limit: 40,
      quality: 'low', vol: 0, fov: 78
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

const SHOTS = [
  ['s1-墙面浮雕', -36, 1.7, 0, 1.57],
  ['s2-断柱中庭', -20, 1.7, 20, -.72],
  ['s3-楼梯与壁龛', 0, 1.7, 22, 3.14 * 1.02],
  ['s4-顶部平台', 0, 7.05, 4.4, 3.14]
];
for (const [name, x, y, z, yaw] of SHOTS) {
  await p.evaluate(([x, y, z, yaw]) => {
    const m = window.__g.game, a = m.local;
    a.pos.set(x, y, z); a.vel.set(0, 0, 0); a.yaw = yaw; a.pitch = -.05;
    m.updateCamera(1 / 60);
    for (let i = 0; i < 12; i++) m.update(1 / 60);
  }, [x, y, z, yaw]);
  await p.waitForTimeout(350);
  await p.screenshot({ path: `tools/out/${name}.png` });
  console.log(name, JSON.stringify(await p.evaluate(() => {
    const m = window.__g.game, i = m.engine.renderer.info;
    return { calls: i.render.calls, tris: i.render.triangles, geo: i.memory.geometries, y: +m.local.pos.y.toFixed(2) };
  })));
}
await b.close();
