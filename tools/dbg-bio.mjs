// 生化模式视角：开火火光+伤害飘字 / 猎手双刀 / 幽灵爪 / 爪击弧光
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1180, height: 720 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('cf_bio_opts', JSON.stringify({
      mode: 'bio', team: 'global', size: 8, diff: 'normal', round: 300, limit: 40,
      quality: 'low', vol: 0, fov: 78, ghostPick: 'red'
    }));
  } catch (e) { }
});
const p = await ctx.newPage();
p.on('pageerror', e => console.log('PAGEERR', e.message));
p.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 160)); });
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p.evaluate(() => document.querySelector('#modeSel .mcard[data-m="bio"]').click());
await p.evaluate(() => document.getElementById('btnStart').click());
await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });

// 1) 瞄准一个幽灵连开数枪：枪口火光 + 伤害飘字
console.log('开火', JSON.stringify(await p.evaluate(() => {
  const m = window.__g.game;
  let t = m.actors.find(a => a.faction === 'ghost' && a.alive);
  if (!t) {
    // 准备阶段还没有幽灵：直接把一个队友转化掉当靶子
    t = m.actors.find(a => a.alive && a !== m.local);
    m.convert(t, null, 'ghost');
  }
  t.pos.set(m.local.pos.x + .1, m.local.pos.y, m.local.pos.z - 7);
  t.hp = 4000;
  const dx = t.pos.x - m.local.pos.x, dz = t.pos.z - m.local.pos.z;
  m.local.yaw = Math.atan2(-dx, -dz);
  m.local.pitch = 0;
  m.local.gun.mag = 30; m.local.gun.reserve = 90; m.local.nextShot = 0; m.local.ads = false;
  for (let i = 0; i < 5; i++) { m.tryFire(m.local); m.now += .12; m.updateFx(.05); }
  return {
    phase: m.phase, mag: m.local.gun.mag, hpT: t.hp, factionT: t.faction, aliveT: t.alive,
    iframe: t.iframe, infection: t.infection, locked: window.__g.locked, playing: m.playing,
    nums: m.dmgNums.length, kinds: m.dmgNums.map(n => n.kind), texts: m.dmgNums.map(n => n.text),
    dom: document.querySelectorAll('#dmgNums .dn').length,
    shown: [...document.querySelectorAll('#dmgNums .dn')].filter(n => n.style.opacity !== '0').length,
    slashes0: m.slashes.length
  };
})));
await p.screenshot({ path: 'tools/out/b1-开火与伤害数字.png' });

// 2) 幽灵猎手双刀
console.log('猎手', await p.evaluate(() => {
  const m = window.__g.game;
  m.makeHero(m.local);
  m.pickViewModel(true);
  m.updateCamera(.05, m.local);
  return { vmId: m.vm.id, def: m.local.gun.def.id };
}));
await p.waitForTimeout(700);
console.log('挥刀', await p.evaluate(() => {
  const m = window.__g.game;
  m.melee(m.local);
  m.updateFx(.05);
  return { slashes: m.slashes.map(s => s.mesh.material.color.getHexString()) };
}));
await p.screenshot({ path: 'tools/out/b2-猎手双刀挥击.png' });

// 3) 变成猩红幽灵：爪模 + 爪击弧光
console.log('幽灵', await p.evaluate(() => {
  const m = window.__g.game;
  const h = m.actors.find(a => a.alive && a !== m.local && a.faction === 'human');
  m.convert(m.local, h || null, 'red');
  m.pickViewModel(true);
  m.updateCamera(.05, m.local);
  return { vmId: m.vm.id, def: m.local.gun.def.id, parts: Object.keys(m.vm.parts) };
}));
await p.waitForTimeout(700);
console.log('爪击', await p.evaluate(() => {
  const m = window.__g.game;
  const t = m.actors.find(a => a.alive && a !== m.local);
  if (t) {
    t.pos.set(m.local.pos.x + .1, m.local.pos.y, m.local.pos.z - 2.1);
    const dx = t.pos.x - m.local.pos.x, dz = t.pos.z - m.local.pos.z;
    m.local.yaw = Math.atan2(-dx, -dz); m.local.pitch = 0;
  }
  m.slashes.length = 0;
  m.melee(m.local);
  m.updateFx(.05);
  return {
    slashes: m.slashes.map(s => ({ col: s.mesh.material.color.getHexString(), kind: s.mesh.geometry.parameters ? s.mesh.geometry.parameters.thetaLength : null })),
    dmg: m.dmgNums.map(n => n.text + ':' + n.kind)
  };
}));
await p.screenshot({ path: 'tools/out/b3-幽灵爪与弧光.png' });

// 4) 母体爪（更大、紫色）
console.log('母体', await p.evaluate(() => {
  const m = window.__g.game;
  m.convert(m.local, null, 'mother');
  m.pickViewModel(true);
  m.slashes.length = 0;
  m.melee(m.local);
  m.updateFx(.05);
  return { vmId: m.vm.id, slashes: m.slashes.map(s => s.mesh.material.color.getHexString()) };
}));
await p.waitForTimeout(650);
await p.screenshot({ path: 'tools/out/b4-母体之爪.png' });
await b.close();
console.log('shots ok');
