// 校验：模型朝向 vs 逻辑朝向（枪口应在身体前方；眼睛应在脸前）
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 720 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('cf_bio_opts', JSON.stringify({
      mode: 'bio', team: 'human', size: 8, diff: 'normal', round: 180, limit: 30,
      ghostPick: 'auto', quality: 'low', sens: 1, tsens: 1.15, fov: 78, view: 1, vol: 0
    }));
  } catch (e) { }
});
const p = await ctx.newPage();
p.on('pageerror', e => console.log('pageerror:', e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p.evaluate(() => document.getElementById('btnStart').click());
await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });
console.log(JSON.stringify(await p.evaluate(() => {
  const m = window.__g.game, a = m.local, V = a.pos.constructor;
  const out = {};
  for (const yaw of [0, Math.PI / 2]) {
    a.yaw = yaw; a.pitch = 0; a.vel.set(0, 0, 0);
    m.update(1 / 60);
    a.root.updateMatrixWorld(true);
    const f = a.forward(new V());
    const w = new V();
    // 枪口 = 右手挂点子树里 z 最小的网格中心
    let best = null;
    a.parts.handR.traverse(o => {
      if (!o.isMesh) return;
      o.getWorldPosition(w);
      const d = w.clone().sub(a.pos);
      const along = d.x * f.x + d.z * f.z;
      if (!best || along > best.along) best = { along: +along.toFixed(3), perp: +(d.x * f.z - d.z * f.x).toFixed(3), y: +w.y.toFixed(2) };
    });
    const head = new V();
    a.parts.head.getWorldPosition(head);
    const hd = head.clone().sub(a.pos);
    out['yaw' + yaw.toFixed(2)] = {
      fwd: [+f.x.toFixed(2), +f.z.toFixed(2)],
      muzzle: best,
      headAlong: +(hd.x * f.x + hd.z * f.z).toFixed(3),
      cam: [+m.engine.camera.position.x.toFixed(2), +m.engine.camera.position.z.toFixed(2)],
      camBehind: +((m.engine.camera.position.clone().sub(a.pos).x * f.x + m.engine.camera.position.clone().sub(a.pos).z * f.z)).toFixed(2)
    };
  }
  return out;
}, null), null, 2));
await b.close();
