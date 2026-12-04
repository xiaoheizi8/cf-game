// 调试：每个防守点佣兵能不能走到（可临时用）
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const c = await b.newContext({ viewport: { width: 900, height: 620 } });
const t = await c.newPage();
t.on('pageerror', e => console.log('ERR', e.message));
await t.goto(BASE + '?lock=1', { waitUntil: 'load' });
await t.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await t.evaluate(() => document.getElementById('btnStart').click());
await t.waitForFunction(() => window.__g.game.playing, null, { timeout: 20000 });
const r = await t.evaluate(() => {
  const m = window.__g.game;
  const spots = m.campSpots.map(s => ({ x: s.x, y: s.y, z: s.z }));
  const spawn = window.__g.map.humanSpawns[0];
  const hero = window.__g.map.heroSpots.map(s => ({ x: s.x, y: s.y, z: s.z }));
  const sup = window.__g.map.supply.map(s => ({ x: s.x, y: s.y, z: s.z }));
  const out = [];
  spots.forEach((c, i) => {
    const a = m.actors.find(x => !x.isLocal);
    for (const x of m.actors) if (x !== a && !x.isLocal) x.alive = false;
    m.local.alive = false;
    m.local.respawnAt = 0;
    m.phase = 'prep';
    m.prepLeft = 999;
    a.faction = 'human';
    a.setFx('human');
    a.alive = true;
    a.hp = 99999;
    a.maxHp = 99999;
    a.path = [];
    a.repath = 0;
    a.camp = c;
    a.pos.set(spawn.x, spawn.y + .2, spawn.z);
    let minD = 1e9;
    for (let k = 0; k < 1500; k++) {
      m.update(1 / 60);
      const d = Math.hypot(a.pos.x - c.x, a.pos.z - c.z);
      if (d < minD) minD = d;
    }
    out.push({
      i, c: [+c.x.toFixed(1), +c.y.toFixed(1), +c.z.toFixed(1)],
      endD: +Math.hypot(a.pos.x - c.x, a.pos.z - c.z).toFixed(1),
      minD: +minD.toFixed(1), y: +a.pos.y.toFixed(1),
      blocked: m.world.blocked(c.x, c.y + .1, c.z, .4, 1.7)
    });
  });
  return { out, spawn: [+spawn.x.toFixed(1), +spawn.y.toFixed(1), +spawn.z.toFixed(1)], hero, sup };
});
console.log(JSON.stringify(r, null, 1));
await b.close();
