import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 720 } });
await ctx.addInitScript(() => {
  localStorage.setItem('cf_bio_opts', JSON.stringify({ mode: 'bio', team: 'global', size: 8, diff: 'normal', round: 300, limit: 40, quality: 'low', vol: 0, fov: 78, ghostPick: 'red' }));
});
const p = await ctx.newPage();
p.on('pageerror', e => console.log('PAGEERR', e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p.evaluate(() => document.querySelector('#modeSel .mcard[data-m="bio"]').click());
await p.evaluate(() => document.getElementById('btnStart').click());
await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });

const dump = () => p.evaluate(() => {
  const m = window.__g.game, v = m.vm, cam = m.engine.camera;
  const bb = { min: [9e9, 9e9, 9e9], max: [-9e9, -9e9, -9e9] };
  const V = Object.getPrototypeOf(m.local.pos).constructor;
  const tmp = new V();
  cam.updateMatrixWorld(true);
  if (v.cur) v.cur.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    for (const c of [0, 1, 2, 3, 4, 5, 6, 7]) {
      tmp.set(c & 1 ? o.geometry.boundingBox.max.x : o.geometry.boundingBox.min.x,
        c & 2 ? o.geometry.boundingBox.max.y : o.geometry.boundingBox.min.y,
        c & 4 ? o.geometry.boundingBox.max.z : o.geometry.boundingBox.min.z);
      tmp.applyMatrix4(o.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
      for (const [i, val] of [[0, tmp.x], [1, tmp.y], [2, tmp.z]]) {
        if (val < bb.min[i]) bb.min[i] = val;
        if (val > bb.max[i]) bb.max[i] = val;
      }
    }
  });
  const ndc = bb.max[2] > 0 ? null : [
    [((bb.min[0] / -bb.min[2]) * .5 + .5) * 1180, ((-(bb.min[1] / -bb.min[2])) * .5 + .5) * 720],
    [((bb.max[0] / -bb.max[2]) * .5 + .5) * 1180, ((-(bb.max[1] / -bb.max[2])) * .5 + .5) * 720]
  ];
  return {
    id: v.id, rigVisible: v.rig.visible, curVisible: v.cur ? v.cur.visible : null,
    rigParentIsCamera: v.rig.parent === cam, camChildren: cam.children.length,
    holder: [+v.holder.position.x.toFixed(3), +v.holder.position.y.toFixed(3), +v.holder.position.z.toFixed(3)],
    camSpaceMin: bb.min.map(x => +x.toFixed(2)), camSpaceMax: bb.max.map(x => +x.toFixed(2)),
    screenBox: ndc ? ndc.map(a => a.map(x => Math.round(x))) : '在相机前方外',
    near: cam.near, fov: cam.fov, viewMode: m.viewMode, scoped: m.local.scoped, ads: m.local.ads,
    drawT: +v.drawT.toFixed(2), anim: v.anim ? v.anim.type : null
  };
});

console.log('人类阶段', JSON.stringify(await dump()));
await p.evaluate(() => {
  const m = window.__g.game;
  const h = m.actors.find(a => a.alive && a !== m.local);
  m.convert(m.local, h || null, 'red');
  m.pickViewModel(true);
});
await p.waitForTimeout(900);
console.log('幽灵阶段', JSON.stringify(await dump()));
await p.screenshot({ path: 'tools/out/b5-幽灵vm诊断.png' });
await b.close();
