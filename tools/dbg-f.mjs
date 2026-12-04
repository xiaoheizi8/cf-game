// 调试：玩家命中为什么没伤害（可临时用）
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const c = await b.newContext({ viewport: { width: 1100, height: 700 } });
const t = await c.newPage();
t.on('pageerror', e => console.log('ERR', e.message));
await t.goto(BASE + '?lock=1', { waitUntil: 'load' });
await t.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await t.evaluate(() => document.getElementById('btnStart').click());
await t.waitForFunction(() => window.__g.game.playing, null, { timeout: 20000 });
const r = await t.evaluate(() => {
  const m = window.__g.game;
  const V = m.local.pos.constructor;
  m.phase = 'infect';
  m.prepLeft = 0;
  m.timeLeft = 120;
  const gh = m.actors.find(a => !a.isLocal);
  m.convert(gh, null, 'ghost');
  gh.hp = 99999;
  gh.maxHp = 99999;
  gh.regen = 0;
  // 让其他佣兵打不了枪，伤害归因唯一
  for (const a of m.actors) { if (!a.isLocal) { for (const g of a.guns) { g.mag = 0; g.reserve = 0; } } }
  m.local.respawnAt = 0;
  m.respawnActor(m.local);
  m.local.hp = m.local.maxHp;
  m.local.yaw = Math.atan2(-(0 - m.local.pos.x), -(0 - m.local.pos.z));
  m.local.pitch = 0;
  const dd = 12;
  const fw = m.local.forward(new V(0, 0, 0));
  gh.pos.set(m.local.pos.x + fw.x * dd, 0.2, m.local.pos.z + fw.z * dd);
  const eye = m.local.eye(new V(0, 0, 0)).clone();
  const box = m.actorBox(gh);
  const tt = m.rayBox(eye.x, eye.y, eye.z, fw.x, fw.y, fw.z, box.min, box.max);
  const inp = window.__g.input;
  inp.mouse.l = true;
  inp.mouse.lp = true;
  const d0 = m.local.damage;
  let fired = 0;
  const n0 = m.local.gun.ammoShot || 0;
  void n0;
  for (let i = 0; i < 60; i++) {
    inp.mouse.lp = false;
    const magB = m.local.gun.mag;
    const f2 = m.local.forward(new V(0, 0, 0));
    gh.pos.set(m.local.pos.x + f2.x * dd, 0.2, m.local.pos.z + f2.z * dd);
    m.update(1 / 60);
    if (m.local.gun.mag < magB) fired++;
  }
  inp.mouse.l = false;
  // 直接调用 hitscan，绕开射速/弹药因素
  const log = [];
  const orig = m.damage.bind(m);
  m.damage = (tt2, dd, by, d) => { log.push((by && by.isLocal ? 'LOCAL' : 'BOT') + '→' + tt2.fx + ':' + Math.round(dd)); return orig(tt2, dd, by, d); };
  const hp0 = gh.hp;
  for (let i = 0; i < 8; i++) {
    const f2 = m.local.forward(new V(0, 0, 0));
    gh.pos.set(m.local.pos.x + f2.x * dd, 0.2, m.local.pos.z + f2.z * dd);
    m.hitscan(m.local);
  }
  m.damage = orig;
  return {
    directCalls: log.length, directHpLoss: Math.round(hp0 - gh.hp),
    rayBoxT: +tt.toFixed(2), boxMin: [box.min.x.toFixed(1), box.min.y.toFixed(1), box.min.z.toFixed(1)],
    boxMax: [box.max.x.toFixed(1), box.max.y.toFixed(1), box.max.z.toFixed(1)],
    eye: [eye.x.toFixed(1), eye.y.toFixed(1), eye.z.toFixed(1)],
    gh: [gh.pos.x.toFixed(1), gh.pos.y.toFixed(1), gh.pos.z.toFixed(1)],
    ghHpGainLost: 99999 - Math.round(gh.hp), dmgGain: Math.round(m.local.damage - d0), shots: fired,
    w: m.local.gun.def.id, mag: m.local.gun.mag, fx: gh.fx, scale: gh.def.scale,
    headY: +(gh.pos.y + 1.5 * m.actorBox(gh).max.y).toFixed(2)
  };
});
console.log(JSON.stringify(r, null, 1));
await b.close();
