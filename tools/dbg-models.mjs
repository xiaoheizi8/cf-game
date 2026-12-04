// 一次性：把三种形态摆到镜头前截图，检查新建模（可临时用）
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

const arrange = (poses) => p.evaluate((poses) => {
  const m = window.__g.game, V = m.local.pos.constructor;
  const f = m.local.forward(new V(0, 0, 0));
  const r = new V(-f.z, 0, f.x);
  const list = m.actors.filter(a => !a.isLocal);
  poses.forEach((cfg, i) => {
    const a = list[i];
    a.setFx(cfg.fx);
    a.alive = true; a.hp = a.maxHp;
    a.crouch = !!cfg.crouch; a.ads = !!cfg.ads;
    a.walkPhase = cfg.walk || 0; a.speedNow = cfg.speed || 0;
    a.pitch = 0; a.punchP = 0; a.punchY = 0;
    a.pos.copy(m.local.pos).addScaledVector(f, cfg.fwd).addScaledVector(r, cfg.side);
    a.pos.y = m.local.pos.y;
    a.yaw = Math.atan2(-(m.local.pos.x - a.pos.x), -(m.local.pos.z - a.pos.z));
    a.onGround = true;
    a.pose(1 / 60);
  });
  for (let i = 0; i < 3; i++) m.update(1 / 60);
  return list.slice(0, poses.length).map(a => ({ n: a.name, fx: a.fx }));
}, poses);

// 1) 三名佣兵：站立 / 蹲姿瞄准 / 跑动
console.log(JSON.stringify(await arrange([
  { fx: 'human', fwd: 3.2, side: -1.5, walk: 0, speed: 0 },
  { fx: 'human', fwd: 3.4, side: 0, ads: true, crouch: true },
  { fx: 'human', fwd: 3.2, side: 1.5, walk: 2.1, speed: 5 }
])));
await p.screenshot({ path: 'tools/out/model-humans.png' });

// 2) 三种幽灵并排
console.log(JSON.stringify(await arrange([
  { fx: 'ghost', fwd: 3.2, side: -2.2 },
  { fx: 'red', fwd: 3.2, side: 0 },
  { fx: 'mother', fwd: 3.4, side: 2.2 }
])));
await p.screenshot({ path: 'tools/out/model-ghosts.png' });

// 3) 猎手 + 幽灵对切
console.log(JSON.stringify(await arrange([
  { fx: 'hero', fwd: 3.2, side: -1.2 },
  { fx: 'ghost', fwd: 3.2, side: 1.2 }
])));
await p.screenshot({ path: 'tools/out/model-hero.png' });

// 4) 挥爪瞬间 + 飞扑
await arrange([{ fx: 'ghost', fwd: 3.2, side: -.8 }, { fx: 'red', fwd: 3.4, side: 1.2 }]);
await p.evaluate(() => {
  const m = window.__g.game, list = m.actors.filter(a => !a.isLocal);
  list[0].swingT = .12; list[0].pose(1 / 60);
  list[1].leapT = .4; list[1].swingT = .2; list[1].onGround = false; list[1].vel.y = 3; list[1].pose(1 / 60);
  m.update(1 / 60);
});
await p.screenshot({ path: 'tools/out/model-swing.png' });

// 5) 第三人称看自己（佣兵 → 猎手）
await p.evaluate(() => { window.__g.game.viewMode = 1; });
await p.screenshot({ path: 'tools/out/model-self.png' });
const info = await p.evaluate(() => ({
  calls: window.__g.engine.renderer.info.render.calls,
  tris: window.__g.engine.renderer.info.render.triangles,
  geos: window.__g.engine.renderer.info.memory.geometries
}));
console.log('draw', JSON.stringify(info));
await b.close();
