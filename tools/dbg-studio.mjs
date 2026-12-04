// 影棚：隐藏场景只留角色，输出包围盒 + 截图（可临时用）
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/?lock=1';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
const p = await ctx.newPage();
p.on('pageerror', e => console.log('pageerror:', e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p.evaluate(() => document.getElementById('btnStart').click());
await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });

await p.evaluate(() => {
  window.__g.game.update = () => {};
  window.__studio = (fx, pose, cam) => {
    const g = window.__g.game, scene = window.__g.engine.scene;
    const a = g.actors.find(x => !x.isLocal);
    a.setFx(fx);
    a.alive = true; a.hp = a.maxHp;
    a.pos.set(0, 0, 0); a.vel.set(0, 0, 0); a.onGround = true;
    a.yaw = pose.yaw ?? 0; a.pitch = pose.pitch ?? 0;
    a.crouch = !!pose.crouch; a.ads = !!pose.ads; a.scoped = !!pose.scoped;
    a.walkPhase = pose.walk ?? 0; a.speedNow = pose.speed ?? 0;
    a.swingT = pose.swing ?? 0; a.leapT = pose.leap ?? 0; a.landT = pose.land ?? 0;
    a.hitT = pose.hit ?? 0; a.lean = pose.lean ?? 0;
    if (pose.reload && a.guns.length) a.guns[0].reloading = 1.2;
    a.pose(1 / 60);
    const keep = a.root;
    scene.traverse(o => {
      if (o.isMesh || o.isPoints || o.isLine) {
        let q = o, ok = false;
        while (q) { if (q === keep) { ok = true; break; } q = q.parent; }
        o.visible = ok;
      }
    });
    if (g.vm) g.vm.visible = false;
    const cam2 = window.__g.engine.camera;
    cam2.position.set(cam.x, cam.y, cam.z);
    cam2.up.set(0, 1, 0);
    cam2.lookAt(cam.tx ?? 0, cam.ty ?? .95, cam.tz ?? 0);
    // 直接遍历顶点量包围盒（不用 Box3，页面里没有 THREE 全局）
    let minY = 1e9, maxY = -1e9, minX = 1e9, maxX = -1e9, meshes = 0, tris = 0;
    keep.updateMatrixWorld(true);
    keep.traverse(o => {
      if (!o.isMesh || !o.geometry) return;
      meshes++;
      const pos = o.geometry.attributes.position;
      const m = o.matrixWorld.elements;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
        const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
        if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
        if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
      }
      tris += (o.geometry.index ? o.geometry.index.count : pos.count) / 3;
    });
    let handMeshes = 0;
    a.parts.handR.traverse(o => { if (o.isMesh) handMeshes++; });
    return {
      fx, meshes, tris: Math.round(tris), handMeshes,
      h: +(maxY - minY).toFixed(3), minY: +minY.toFixed(3), maxY: +maxY.toFixed(3),
      w: +(maxX - minX).toFixed(3)
    };
  };
});

const shots = [
  ['human-正面', 'human', { yaw: Math.PI }, { x: 0, y: 1.1, z: 3.0 }],
  ['human-侧面', 'human', { yaw: Math.PI / 2 }, { x: 2.8, y: 1.1, z: 0 }],
  ['human-据枪', 'human', { yaw: Math.PI, ads: true }, { x: -1.4, y: 1.35, z: 2.6 }],
  ['human-跑动', 'human', { yaw: Math.PI, walk: 1.6, speed: 5.1 }, { x: 0, y: 1.1, z: 3.0 }],
  ['human-蹲姿', 'human', { yaw: Math.PI, crouch: true }, { x: 0, y: .9, z: 2.6 }],
  ['human-换弹', 'human', { yaw: Math.PI, reload: 1 }, { x: -1.2, y: 1.3, z: 2.4 }],
  ['human-落地', 'human', { yaw: Math.PI, land: .3 }, { x: 0, y: 1.1, z: 3.0 }],
  ['merc-潜伏者', 'merc', { yaw: Math.PI }, { x: 0, y: 1.1, z: 3.0 }],
  ['ghost-挥爪', 'ghost', { yaw: Math.PI, swing: .12 }, { x: 0, y: 1.2, z: 3.2 }],
  ['red-飞扑', 'red', { yaw: Math.PI, leap: .4, swing: .1 }, { x: 0, y: 1.3, z: 3.6 }],
  ['mother-正面', 'mother', { yaw: Math.PI }, { x: 0, y: 1.4, z: 3.6 }],
  ['hero-金身', 'hero', { yaw: Math.PI }, { x: 0, y: 1.2, z: 3.2 }]
];
for (const [tag, fx, pose, cam] of shots) {
  const r = await p.evaluate(([fx, pose, cam]) => window.__studio(fx, pose, cam), [fx, pose, cam]);
  await p.waitForTimeout(100);
  await p.screenshot({ path: `tools/out/studio-${tag}.png` });
  console.log(tag.padEnd(14), JSON.stringify(r));
}
await b.close();
