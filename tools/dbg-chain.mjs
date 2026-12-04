// 查：为什么模型整体下沉 ~0.8m —— 打印变换链
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/?lock=1';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await (await b.newContext({ viewport: { width: 800, height: 600 } })).newPage();
p.on('pageerror', e => console.log('pageerror:', e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p.evaluate(() => document.getElementById('btnStart').click());
await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });
console.log(JSON.stringify(await p.evaluate(() => {
  const g = window.__g.game;
  g.update = () => {};
  const a = g.actors.find(x => !x.isLocal);
  a.pos.set(0, 0, 0); a.crouch = false; a.landT = 0; a.onGround = true;
  a.pose(1 / 60);
  a.root.updateMatrixWorld(true);
  const chain = [];
  let o = a.parts.head;
  while (o) {
    const e = o.matrix.elements;
    chain.push({ n: o.name || o.type, t: o.isMesh ? 'mesh' : 'grp', pos: [+e[12].toFixed(3), +e[13].toFixed(3), +e[14].toFixed(3)], rotX: +(o.rotation.x).toFixed(3), scale: o.scale.x });
    o = o.parent;
  }
  // 头部几何的局部 y 范围（烘焙后应≈ -0.3..0.35 相对脖子）
  const hm = a.parts.head.children.find(c => c.isMesh);
  const hp = hm.geometry.attributes.position;
  let hmin = 1e9, hmax = -1e9;
  for (let i = 0; i < hp.count; i++) { const y = hp.getY(i); if (y < hmin) hmin = y; if (y > hmax) hmax = y; }
  const wm = a.parts.head.children.find(c => c.isMesh).matrixWorld.elements;
  return {
    rootPos: [a.root.position.x, a.root.position.y, a.root.position.z],
    rootInScene: a.root.parent?.type,
    chain,
    headGeoY: [+hmin.toFixed(3), +hmax.toFixed(3)],
    headWorldY: +wm[13].toFixed(3),
    torsoPos: [a.parts.torso.position.x, a.parts.torso.position.y, a.parts.torso.position.z],
    legPos: [a.parts.legL.position.x, a.parts.legL.position.y, a.parts.legL.position.z],
    shinWorldY: (() => { a.parts.shinL.updateMatrixWorld(true); const e = a.parts.shinL.matrixWorld.elements; return +e[13].toFixed(3); })()
  };
}, null), null, 2));
await b.close();
