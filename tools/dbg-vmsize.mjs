// 量尺寸：原版 vs 现版，每把枪在相机空间的包围盒 + 屏幕占比
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const IDS = ['ak47', 'm4a1', 'mp5', 'awm', 'deagle', 'knife', 'he'];
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const PROBE = (ids) => {
  const out = {};
  const G = window.__g || {};
  const g = G.game || G;
  const vm = g.vm || G.vm || null;
  const cam = (g.engine && g.engine.camera) || G.camera || g.camera;
  if (!vm || !cam) return { err: 'no vm/cam', keys: Object.keys(G).join(','), vmKeys: vm ? Object.keys(vm).slice(0, 8).join(',') : 'null' };
  for (const id of ids) {
    try { vm.equip(id, 0); vm.drawT = 1; } catch (e) { out[id] = 'equip失败:' + e.message; continue; }
    vm.update(0.016, { speed: 0, onGround: true, crouch: false, ads: 0, lookDX: 0, lookDY: 0 });
    const cur = vm.cur;
    if (!cur) { out[id] = 'no cur'; continue; }
    const bb = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] };
    cur.updateMatrixWorld(true);
    cam.updateMatrixWorld(true);
    const inv = cam.matrixWorldInverse;
    const V = Object.getPrototypeOf(cur.position).constructor;
    const v = new V();
    for (const o0 of [cur]) o0.traverse(o => {
      if (!o.isMesh || !o.geometry) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      for (const corner of [0, 1, 2, 3, 4, 5, 6, 7]) {
        const bx = corner & 1 ? o.geometry.boundingBox.max.x : o.geometry.boundingBox.min.x;
        const by = corner & 2 ? o.geometry.boundingBox.max.y : o.geometry.boundingBox.min.y;
        const bz = corner & 4 ? o.geometry.boundingBox.max.z : o.geometry.boundingBox.min.z;
        v.set(bx, by, bz);
        v.applyMatrix4(o.matrixWorld);
        if (inv) v.applyMatrix4(inv);
        for (const [i, val] of [[0, v.x], [1, v.y], [2, v.z]]) {
          if (val < bb.min[i]) bb.min[i] = val;
          if (val > bb.max[i]) bb.max[i] = val;
        }
      }
    });
    // 屏幕占比：把相机空间点投影到 NDC
    const proj = (x, y, z) => {
      const p = new v.constructor(x, y, z);
      p.project(cam);
      return [p.x, p.y];
    };
    let area = 0;
    try {
      const a1 = proj(bb.min[0], bb.min[1], bb.min[2]), a2 = proj(bb.max[0], bb.max[1], bb.max[2]);
      area = Math.abs((a2[0] - a1[0]) * (a2[1] - a1[1])) / 4;
    } catch (e) { }
    out[id] = {
      size: [+((bb.max[0] - bb.min[0]).toFixed(3)), +((bb.max[1] - bb.min[1]).toFixed(3)), +((bb.max[2] - bb.min[2]).toFixed(3))],
      center: [+((bb.max[0] + bb.min[0]) / 2).toFixed(3), +((bb.max[1] + bb.min[1]) / 2).toFixed(3), +((bb.max[2] + bb.min[2]) / 2).toFixed(3)],
      ndcArea: +area.toFixed(3),
      meshes: (() => { let n = 0; cur.traverse(o => { if (o.isMesh) n++; }); return n; })()
    };
  }
  return out;
};

// 现版
const ctx1 = await b.newContext({ viewport: { width: 1180, height: 720 } });
await ctx1.addInitScript(() => {
  try { localStorage.setItem('cf_bio_opts', JSON.stringify({ mode: 'tdm', team: 'global', size: 8, diff: 'normal', round: 300, limit: 40, quality: 'low', vol: 0, fov: 78 })); } catch (e) { }
});
const p1 = await ctx1.newPage();
p1.on('pageerror', e => console.log('vite err', e.message));
await p1.goto(BASE, { waitUntil: 'load' });
await p1.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p1.evaluate(() => document.getElementById('btnStart').click());
await p1.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });
const mine = await p1.evaluate(PROBE, IDS);
console.log('=== 现版（相机空间）===');
for (const k of IDS) console.log('  ' + k.padEnd(8) + JSON.stringify(mine[k]));

// 原版
const ctx2 = await b.newContext({ viewport: { width: 1180, height: 720 } });
const p2 = await ctx2.newPage();
p2.on('pageerror', e => console.log('legacy err', e.message));
await p2.goto(BASE + 'cf.html', { waitUntil: 'load' });
await p2.waitForTimeout(2000);
await p2.evaluate(() => document.getElementById('btnStart').click());
await p2.waitForTimeout(2500);
const legacy = await p2.evaluate(PROBE, IDS);
console.log('\n=== 原版（相机空间）===');
for (const k of IDS) console.log('  ' + k.padEnd(8) + JSON.stringify(legacy[k]));
await b.close();
