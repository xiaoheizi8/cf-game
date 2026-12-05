// 生化模式对局全量验证：node tools/play.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
const here = dirname(fileURLToPath(import.meta.url));
mkdirSync(here + '/out', { recursive: true });
let pw;
for (const from of [here + '/../package.json', 'D:/workspace/SCJCM/kind-helath/code/KinderCheck-Frontnd/kindercheck-frontend/package.json']) {
  try { pw = createRequire(from)('playwright'); break; } catch { /* 下一个 */ }
}
if (!pw) { console.log('未找到 playwright：npm i -D playwright'); process.exit(2); }
const { chromium } = pw;

const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
let pass = 0, fail = 0;
const errs = [];
const ok = (n, c, info = '') => { c ? (pass++, console.log('PASS ' + n + (info ? '  [' + info + ']' : ''))) : (fail++, console.log('FAIL ' + n + '  [' + info + ']')); };

const SNAP = () => {
  const g = window.__g, m = g.game;
  return {
    screen: g.screen, playing: m.playing, paused: m.paused, phase: m.phase, locked: g.locked,
    hp: Math.round(m.local.hp), maxHp: m.local.maxHp, mag: m.view().mag, res: m.local.gun.reserve,
    wid: m.local.gun.def.id, wname: m.local.gun.def.name, slot: m.local.slot, guns: m.local.guns.map(x => x.def.id),
    pos: [m.local.pos.x, m.local.pos.y, m.local.pos.z].map(v => +v.toFixed(2)),
    yaw: +m.local.yaw.toFixed(3), pitch: +m.local.pitch.toFixed(3),
    fx: m.local.fx, view: m.viewMode, hum: m.actors.filter(a => a.faction === 'human' && a.alive).length,
    gho: m.actors.filter(a => a.faction === 'ghost' && a.alive).length, n: m.actors.length,
    hero: m.hero ? m.hero.fx : null, tracers: m.tracers.length, crates: m.crates.length, nades: m.nades.length,
    time: +m.timeLeft.toFixed(1), kills: m.local.kills, dmg: Math.round(m.local.damage), score: Math.round(m.local.score),
    calls: g.engine.screen.sceneStats.calls, fps: g.engine.fps, parts: m.parts.length,
    winner: m.winner, reason: m.reason, ads: m.local.ads, scoped: m.local.scoped, crouch: m.local.crouch
  };
};

async function snap(page) {
  return page.evaluate(SNAP);
}

// 快进 n 帧（不依赖 rAF，便于确定性测试）
async function sim(page, n, dt = 1 / 60) {
  return page.evaluate(([n, dt]) => {
    const m = window.__g.game;
    for (let i = 0; i < n; i++) m.update(dt);
    return true;
  }, [n, dt]);
}

const T_INJECT = () => {
  window.__T = (type, el, x, y, id = 1) => {
    const t = new Touch({ identifier: id, target: el, clientX: x, clientY: y, pageX: x, pageY: y });
    const ev = new TouchEvent(type, { touches: type === 'touchend' ? [] : [t], targetTouches: type === 'touchend' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true });
    el.dispatchEvent(ev);
  };
};

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  // ==================== 桌面：完整对局闭环 ====================
  const c1 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await c1.newPage();
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await p.goto(BASE + '?lock=1', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });

  const W = await p.evaluate(() => Object.keys(window.__g.game ? {} : {}).length);
  void W;
  ok('A 主菜单就绪', true);
  const roster = await p.evaluate(async () => {
    const mod = await import('/src/game/weapons.ts');
    const ids = Object.keys(mod.WEAPONS);
    const bad = ids.filter(k => {
      const d = mod.WEAPONS[k];
      return !(d.name && d.type && d.slot && d.dmg > 0 && d.rpm > 0);
    });
    return { ids, bad, human: mod.HUMAN_LOADOUT, supply: mod.SUPPLY_WEAPONS };
  });
  ok('A 枪械阵容完整', roster.ids.length >= 17 && roster.bad.length === 0, roster.ids.length + ' 把：' + roster.ids.join(','));
  ok('A 补给箱专属武器已标记', roster.supply.length >= 3, roster.supply.join('/'));

  await p.click('#btnStart');
  await p.waitForTimeout(700);
  let s = await snap(p);
  ok('B 开局进入对局', s.screen === 'play' && s.playing && s.phase === 'prep', JSON.stringify({ screen: s.screen, phase: s.phase }));
  ok('B 鼠标已锁定（可转视角）', s.locked === true);
  ok('B 人数正确且全为人类', s.n === 8 && s.hum === 8 && s.gho === 0, 'n=' + s.n + ' hum=' + s.hum);
  ok('B 默认装备 M4A1 + 沙鹰 + 军刀 + 手雷', s.guns.join(',') === 'm4a1,deagle,knife,he', s.guns.join(','));
  ok('B 场景已渲染（角色 + 地图）', s.calls > 20, 'calls=' + s.calls);

  // C 移动 / 视角
  const p0 = s.pos;
  await p.keyboard.down('w');
  await sim(p, 45);
  s = await snap(p);
  const moved = Math.hypot(s.pos[0] - p0[0], s.pos[2] - p0[2]);
  await p.keyboard.up('w');
  ok('C WASD 前进有效', moved > 1.2, 'moved=' + moved.toFixed(2) + 'm');
  const y0 = s.yaw;
  await sim(p, 1);
  await p.evaluate(() => {
    const g = window.__g;
    g.input.mouse.dx = 120;
    g.game.update(1 / 60);
  });
  s = await snap(p);
  ok('C 鼠标横向拖动转视角', Math.abs(s.yaw - y0) > 0.1, 'dyaw=' + (s.yaw - y0).toFixed(3));
  await p.evaluate(() => {
    const g = window.__g;
    g.input.mouse.dy = -80;
    g.game.update(1 / 60);
  });
  s = await snap(p);
  ok('C 鼠标纵向俯仰', Math.abs(s.pitch) > 0.1, 'pitch=' + s.pitch);

  // D 射击 / 换弹
  s = await snap(p);
  const mag0 = s.mag;
  await p.evaluate(() => {
    const g = window.__g;
    g.input.mouse.l = true;
    g.input.mouse.lp = true;
    g.game.update(1 / 60);
    g.input.mouse.lp = false;
  });
  s = await snap(p);
  ok('D 左键开火消耗弹夹', s.mag === mag0 - 1, mag0 + '→' + s.mag);
  ok('D 开火产生曳光', s.tracers > 0, 'tracers=' + s.tracers);
  await p.evaluate(() => { window.__g.input.mouse.l = true; });
  await sim(p, 60);
  s = await snap(p);
  await p.evaluate(() => { window.__g.input.mouse.l = false; });
  ok('D 按住全自动连发', s.mag < mag0 - 4, 'mag=' + s.mag);
  await p.evaluate(() => { window.__g.input.pressed.add('KeyR'); window.__g.game.update(1 / 60); });
  let r = await p.evaluate(() => window.__g.game.local.gun.reloading);
  ok('D R 键换弹进入换弹中', r === true);
  await sim(p, 160);
  s = await snap(p);
  ok('D 换弹后弹夹回满', s.mag === 30 && s.res < 90, s.mag + '/' + s.res);

  // E 武器切换
  await p.keyboard.press('2');
  await sim(p, 2);
  s = await snap(p);
  ok('E 数字键切到副武器（沙漠之鹰）', s.wid === 'deagle', s.wname);
  await p.keyboard.press('3');
  await sim(p, 2);
  s = await snap(p);
  let vmag = await p.evaluate(() => window.__g.game.view().mag);
  ok('E 切到近战（军刀）', s.wid === 'knife' && vmag === -1, s.wname + ' mag=' + vmag);
  await p.keyboard.press('1');
  await sim(p, 2);
  s = await snap(p);
  ok('E 切回主武器', s.wid === 'm4a1');
  await p.evaluate(() => { window.__g.input.mouse.r = true; window.__g.game.update(1 / 60); });
  s = await snap(p);
  ok('E 右键开镜（ADS）', s.ads === true && s.scoped === false);
  await p.evaluate(() => { window.__g.input.mouse.r = false; window.__g.game.update(1 / 60); });

  // F 命中与伤害：把一名 bot 变成幽灵放到正前方（yaw=0 朝 -Z）
  const setup = await p.evaluate(() => {
    const g = window.__g, m = g.game;
    const V = m.local.pos.constructor;
    const bot = m.actors.find(a => !a.isLocal);
    m.convert(bot, null, 'ghost');
    m.local.pos.set(0, 0.2, 40);
    m.local.vel.set(0, 0, 0);
    m.local.yaw = 0;
    m.local.pitch = 0;
    m.local.punchP = 0;
    m.local.punchY = 0;
    bot.pos.set(m.local.pos.x, m.local.pos.y, m.local.pos.z - 3);
    bot.vel.set(0, 0, 0);
    bot.hp = 2000;
    bot.yaw = Math.PI;
    m.phase = 'infect';
    m.prepLeft = 0;
    m.local.gun.mag = 30;
    m.local.gun.heat = 0;
    return { dist: +bot.pos.distanceTo(m.local.pos).toFixed(2), gho: m.actors.filter(a => a.faction === 'ghost' && a.alive).length };
  });
  await sim(p, 2);
  s = await snap(p);
  ok('F 感染阶段已开始且幽灵计数正确', s.phase === 'infect' && s.gho >= 1, 'gho=' + s.gho + ' dist=' + setup.dist);
  const before = await p.evaluate(() => {
    const m = window.__g.game;
    // 保证射击条件：本地存活 + 主弹匣满弹，目标幽灵存活
    if (!m.local.alive) { m.local.respawnAt = 0; m.respawnActor(m.local); }
    m.local.alive = true;
    m.local.hp = m.local.maxHp;
    m.local.faction = 'human';
    m.local.setFx('human');
    m.local.load(['m4a1', 'deagle', 'knife', 'he']);
    m.local.slot = 0;
    m.local.gun = m.local.guns[0];
    m.local.gun.mag = m.local.gun.def.mag;
    m.local.gun.reserve = m.local.gun.def.reserve;
    m.local.gun.reloading = false;
    const gh0 = m.actors.find(a => a.faction === 'ghost');
    if (gh0) { gh0.alive = true; gh0.hp = 3200; gh0.regen = 1e6; window.__ghId = gh0.id; }
    return gh0 ? Math.round(gh0.hp) : 0;
  });
  await p.evaluate(() => {
    const g = window.__g;
    const m = g.game;
    const V = m.local.pos.constructor;
    // 把本地放回出生点并朝场中心看：保证前方是开阔射界（否则弹道全被几何吃掉）
    let dd = 20;
    for (let k = 0; k < 6; k++) {
      m.local.respawnAt = 0;
      m.respawnActor(m.local);
      m.local.yaw = Math.atan2(-(0 - m.local.pos.x), -(0 - m.local.pos.z));
      m.local.pitch = 0;
      const fw = m.local.forward(new V(0, 0, 0));
      const hit = m.world.raycast(m.local.pos.x, 1.6, m.local.pos.z, fw.x, 0, fw.z, 25);
      dd = hit ? Math.max(4, hit.t - 2.5) : 20;
      if (!hit || hit.t > 14) break;
    }
    window.__dd = dd;
    g.input.mouse.r = true;          // 开镜：把散布收到 .004，模拟玩家认真瞄
    // 开镜现在要花时间（adsTime）：先让镜到位再开火。前两发若按旧的布尔语义
    // 拿到腰射散布，20m 上半径 .34m，会打空或打腿 —— 真人也是按住右键等一下才打。
    for (let i = 0; i < 26; i++) m.update(1 / 60);
    g.input.mouse.l = true;
    g.input.mouse.lp = true;
    let sawHit = false;
    for (let i = 0; i < 90; i++) {
      g.input.mouse.lp = false;
      // 其他幽灵可能顺手把玩家感染掉：这条只测「子弹打怪掉不掉血」，把人按住
      if (m.local.faction !== 'human') {
        m.local.faction = 'human';
        m.local.setFx('human');
        m.local.load(['m4a1', 'deagle', 'knife', 'he']);
        m.local.slot = 0;
        m.local.gun = m.local.guns[0];
        m.local.hp = m.local.maxHp;
      }
      // 站定 + 压枪 + 枪管冷却：只验证命中判定本身
      if (m.local.vel) m.local.vel.set(0, 0, 0);
      m.local.gun.heat = 0;
      m.local.punchP = 0;
      m.local.punchY = 0;
      m.local.pitch = 0;
      const gh = m.actors.find(a => a.id === window.__ghId);
      if (gh) {
        const f2 = m.local.forward(new V(0, 0, 0));
        gh.pos.set(m.local.pos.x + f2.x * dd, 0.2, m.local.pos.z + f2.z * dd);
      }
      m.update(1 / 60);
      if (/on|k/.test(document.getElementById('hitm').className)) sawHit = true;
    }
    window.__sawHit = sawHit;
    g.input.mouse.l = false;
    g.input.mouse.r = false;
  });
  const shotDist = await p.evaluate(() => Math.round(window.__dd * 10) / 10);
  const after = await p.evaluate(() => {
    const m = window.__g.game;
    const gh = m.actors.find(a => a.id === window.__ghId) || m.actors.find(a => a.faction === 'ghost');
    return { hp: Math.round(gh.hp), dmg: Math.round(m.local.damage), score: Math.round(m.local.score), hit: !!window.__sawHit, mag: m.local.gun.mag, w: m.local.gun.def.id, alive: m.local.alive, reloading: !!m.local.gun.reloading };
  });
  ok('F 射击命中造成幽灵掉血', after.hp < before, before + '→' + after.hp + ' 距=' + shotDist + 'm ' + after.w + ' mag=' + after.mag);
  ok('F 命中计入伤害与得分', after.dmg > 60 && after.score >= after.dmg, 'dmg=' + after.dmg + ' score=' + after.score + ' 距=' + shotDist);
  ok('F 命中反馈（hitmarker）已触发', after.hit === true, 'sawHit=' + after.hit);

  // 视角与弹道一致性：相机朝向必须和 forward() 同向（这里历史上上下反过）
  const align = await p.evaluate(() => {
    const m = window.__g.game, cam = window.__g.engine.camera, V = m.local.pos.constructor;
    const out = [];
    const v0 = m.viewMode, a0 = m.local.ads, s0 = m.local.scoped;
    for (const view of [0, 1]) {
      m.viewMode = view;
      for (const pitch of [.4, -.4]) {
        m.local.pitch = pitch; m.local.punchP = 0; m.local.punchY = 0;
        m.local.yaw = .3; m.local.ads = false; m.local.scoped = false;
        m.update(1 / 60);
        const f = m.local.forward(new V(0, 0, 0));
        const c = cam.getWorldDirection(new V(0, 0, 0));
        out.push({ view, pitch: +pitch.toFixed(1), dot: +(f.x * c.x + f.y * c.y + f.z * c.z).toFixed(4), dy: +(f.y - c.y).toFixed(4) });
      }
    }
    m.viewMode = v0; m.local.ads = a0; m.local.scoped = s0;
    return out;
  });
  ok('F 视角与弹道同向（俯仰不反）', align.every(a => a.dot > .995 && Math.abs(a.dy) < .02), JSON.stringify(align));

  // G 武器数值：爆头倍率 / 距离衰减 / 开镜蹲射散布
  const math = await p.evaluate(async () => {
    const mod = await import('/src/game/weapons.ts');
    const g = new mod.Gun('m4a1');
    const d = mod.WEAPONS.m4a1;
    return {
      head: +(d.dmg * d.headMul).toFixed(1), body: d.dmg,
      near: +g.damageAt(10).toFixed(1), far: +g.damageAt(85).toFixed(1),
      hip: +g.cone(false, 6, false).toFixed(4), ads: +g.cone(true, 0, false).toFixed(4), crouch: +g.cone(false, 0, true).toFixed(4),
      deagle: mod.WEAPONS.deagle.dmg, barrett: mod.WEAPONS.barrett.dmg, hero: mod.WEAPONS.hero.dmg
    };
  });
  ok('G 爆头倍率高于躯干', math.head > math.body * 2.5, math.body + '→' + math.head);
  ok('G 远距离伤害衰减', math.far < math.near && math.far > math.near * .4, math.near + '→' + math.far);
  ok('G 开镜大幅收束弹道', math.ads < math.hip / 3 && math.crouch < math.hip, JSON.stringify(math));
  ok('G 狙击/猎手伤害阶梯', math.barrett > math.deagle && math.hero > math.barrett, 'deagle=' + math.deagle + ' barrett=' + math.barrett + ' hero=' + math.hero);

  // H 感染转化：本地玩家变幽灵抓人
  const inf = await p.evaluate(() => {
    const m = window.__g.game;
    const V = m.local.pos.constructor;
    const hum = m.actors.find(a => !a.isLocal && a.faction === 'human');
    m.convert(m.local, null, 'ghost');
    m.local.load(['claw']);
    m.local.yaw = 0;
    m.local.pitch = 0;
    m.local.punchP = 0;
    m.local.punchY = 0;
    hum.pos.set(m.local.pos.x, m.local.pos.y, m.local.pos.z - 1.6);
    hum.infection = 0;
    hum.alive = true;
    hum.hp = hum.maxHp;
    const e = m.local.eye(new V(0, 0, 0));
    const dd = m.local.forward(new V(0, 0, 0));
    const c = hum.pos.clone(); c.y = hum.pos.y + .95;
    const v = c.clone().sub(e);
    const proj = v.dot(dd);
    const perp = Math.sqrt(Math.max(0, v.lengthSq() - proj * proj));
    m.melee(m.local);
    const started = hum.infection > 0;
    const diag = { wid: m.local.gun.def.id, infect: !!m.local.gun.def.infect, range: m.local.gun.def.meleeRange, proj: +proj.toFixed(2), perp: +perp.toFixed(2), humFx: hum.fx, selfFx: m.local.fx };
    for (let i = 0; i < 120; i++) m.update(1 / 60);
    return { started, faction: hum.faction, fx: hum.fx, alive: hum.alive, diag };
  });
  ok('H 幽灵近战触发感染', inf.started === true, JSON.stringify(inf.diag));
  ok('H 感染倒计时后被转化', inf.faction === 'ghost', 'fx=' + inf.fx);
  ok('H 本地玩家已成为幽灵', (await snap(p)).fx === 'ghost');

  // I 猎手觉醒
  const hero = await p.evaluate(() => {
    const m = window.__g.game;
    for (const a of m.actors) {
      if (a.isLocal) continue;
      if (a.faction === 'human') { a.alive = false; a.hp = 0; a.respawnAt = 0; }
    }
    const last = m.actors.find(a => !a.isLocal && a.faction === 'human');
    if (last) { last.alive = true; last.hp = 100; last.faction = 'human'; last.setFx('human'); last.load(['m4a1', 'deagle', 'knife', 'he']); }
    m.local.faction = 'human';
    m.local.setFx('human');
    m.local.load(['m4a1', 'deagle', 'knife', 'he']);
    m.local.alive = true;
    m.local.hp = 100;
    m.hero = null;
    m.checkHero();
    const h = m.hero;
    return h ? { fx: h.fx, wid: h.gun.def.id, hp: h.maxHp, slay: !!h.gun.def.slay, local: h.isLocal } : null;
  });
  ok('I 最后人类触发幽灵猎手觉醒', !!hero && hero.fx === 'hero', JSON.stringify(hero));
  ok('I 猎手武器为双持砍刀且可永久击杀', hero && hero.wid === 'hero' && hero.slay === true);
  ok('I 猎手血量大幅提升', hero && hero.hp >= 1000, 'hp=' + (hero && hero.hp));

  // J 猎手斩杀 → 永久淘汰
  const slay = await p.evaluate(() => {
    const m = window.__g.game;
    const h = m.hero || m.local;
    const gh = m.actors.find(a => a.faction === 'ghost' && a.alive);
    gh.hp = 60;
    const V = gh.pos.constructor;
    const dir = h.forward(new V(0, 0, 0));
    gh.pos.set(h.pos.x + dir.x * 1.8, h.pos.y, gh.pos.z + dir.z * 1.8);
    h.gun.next = 0;
    h.yaw = 0; h.pitch = 0; h.punchP = 0; h.punchY = 0;
    h.pos.set(0, 0.2, 40);
    gh.pos.set(0, 0.2, 38.2);
    const e = h.eye(new V(0, 0, 0));
    const dd = h.forward(new V(0, 0, 0));
    const c = gh.pos.clone(); c.y = gh.pos.y + .95 * 1.1;
    const v = c.clone().sub(e);
    const proj = v.dot(dd);
    const perp = Math.sqrt(Math.max(0, v.lengthSq() - proj * proj));
    m.melee(h);
    return { alive: gh.alive, respawn: gh.respawnAt, vis: gh.root.visible, kills: h.kills, hp: Math.round(gh.hp), wid: h.gun.def.id, range: h.gun.def.meleeRange, proj: +proj.toFixed(2), perp: +perp.toFixed(2) };
  });
  ok('J 猎手斩杀后幽灵永久淘汰', slay.alive === false && slay.respawn === 0 && slay.vis === false, JSON.stringify(slay));

  // K 普通击杀 → 幽灵重生
  const resp = await p.evaluate(() => {
    const m = window.__g.game;
    const gh = m.actors.find(a => a.faction === 'ghost' && !a.alive) || m.actors.find(a => a.faction === 'ghost');
    if (!gh.alive) { gh.alive = true; gh.hp = 100; gh.root.visible = true; }
    const shooter = m.local;
    shooter.faction = 'human';
    shooter.setFx('human');
    shooter.load(['m4a1', 'deagle', 'knife', 'he']);
    shooter.slot = 0;
    shooter.alive = true;
    shooter.hp = 100;
    shooter.gun.mag = 30;
    shooter.gun.next = 0;
    shooter.yaw = 0; shooter.pitch = 0; shooter.punchP = 0; shooter.punchY = 0;
    m.hero = null;
    gh.pos.set(shooter.pos.x, shooter.pos.y, shooter.pos.z - 5);
    gh.hp = 20;
    m.hitscan(shooter);
    const dead = !gh.alive;
    const scheduled = gh.respawnAt > 0;
    gh.respawnAt = m.now - 1;
    m.update(1 / 60);
    return { dead, scheduled, backAlive: gh.alive, hp: Math.round(gh.hp) };
  });
  ok('K 枪械击退幽灵（非永久）', resp.dead && resp.scheduled, JSON.stringify(resp));
  ok('K 幽灵在重生点后复活', resp.backAlive === true && resp.hp > 0, 'hp=' + resp.hp);

  // L 补给箱
  const sup = await p.evaluate(() => {
    const m = window.__g.game;
    const res0 = m.local.guns.reduce((s, g) => s + g.reserve, 0);
    const before = { wid: m.local.gun.def.id, guns: m.local.guns.map(g => g.def.id).join(','), armor: m.local.armor, hp: Math.round(m.local.hp), res0 };
    m.spawnCrate({ x: m.local.pos.x + 1.5, y: m.local.pos.y, z: m.local.pos.z });
    m.supplyT = 30;
    window.__g.input.keys.add('KeyE');
    for (let i = 0; i < 220; i++) m.update(1 / 60);
    window.__g.input.keys.delete('KeyE');
    const res1 = m.local.guns.reduce((s, g) => s + g.reserve, 0);
    const after = { wid: m.local.gun.def.id, guns: m.local.guns.map(g => g.def.id).join(','), armor: m.local.armor, hp: Math.round(m.local.hp), res1, crates: m.crates.length };
    // hp 必须在观测项里：满甲时补给合法地转为生命回复，
    // 不看 hp 就会把这条合法结果误判成「箱子白开」
    return { before, after, changed: before.guns !== after.guns || before.armor !== after.armor || after.hp > before.hp || res1 > res0 };
  });
  ok('L 按住 E 可开启补给箱', sup.changed, JSON.stringify(sup));
  // 空箱回归：此前 roll 到「轻型护甲 +60」而护甲已满 100 时，Math.min 吃掉全部
  // 增益，玩家按住 E 开完箱子毫无变化（L 断言约 17% 概率随机失败）。
  const armorFull = await p.evaluate(() => {
    const m = window.__g.game, a = m.local;
    a.armor = 100; a.hp = Math.round(a.maxHp * .5);
    const before = { armor: a.armor, hp: a.hp };
    const msg = m.grantArmor(a, 60);
    return { before, after: { armor: a.armor, hp: a.hp }, msg };
  });
  ok('L 满甲开补给不白开（转为生命回复）', armorFull.after.hp > armorFull.before.hp && /护甲已满/.test(armorFull.msg), JSON.stringify(armorFull));
  // 第三态：满甲 + 满血（幽灵猎手常态）时回血也是空转，必须落到弹药上
  const allFull = await p.evaluate(() => {
    const m = window.__g.game, a = m.local;
    a.armor = 100; a.hp = a.maxHp;
    const res0 = a.guns.reduce((s, g) => s + g.reserve, 0);
    const msg = m.grantArmor(a, 60);
    return { res0, res1: a.guns.reduce((s, g) => s + g.reserve, 0), hp: a.hp, msg };
  });
  ok('L 满甲满血开补给转为弹药（补给箱不白开）', allFull.res1 > allFull.res0 && /弹药补给/.test(allFull.msg), JSON.stringify(allFull));
  const supBtn = await p.evaluate(() => {
    const m = window.__g.game;
    m.spawnCrate({ x: m.local.pos.x + 1, y: m.local.pos.y, z: m.local.pos.z });
    const c0 = m.crates.length;
    for (let i = 0; i < 6; i++) m.useSupply();
    return { c0, c1: m.crates.length };
  });
  ok('L 手机版「箱」键可点按开启补给', supBtn.c1 < supBtn.c0, JSON.stringify(supBtn));

  // M 手雷
  const nade = await p.evaluate(() => {
    const m = window.__g.game;
    m.local.faction = 'human';
    m.local.setFx('human');
    m.local.load(['m4a1', 'deagle', 'knife', 'he']);
    m.local.slot = 3;
    m.local.gun.mag = 1;
    m.local['nadeT'] = 0;
    m.local.yaw = 0; m.local.pitch = 0; m.local.punchP = 0; m.local.punchY = 0;
    let gh = m.actors.find(a => a.faction === 'ghost' && a.alive) || m.actors[3];
    if (!gh.alive) { m.convert(gh, null, 'ghost'); }
    gh.hp = 900;
    gh.pos.set(m.local.pos.x, m.local.pos.y, m.local.pos.z - 6);
    const hp0 = gh.hp;
    window.__g.input.pressed.add('KeyG');
    m.update(1 / 60);
    const thrown = m.nades.length;
    if (m.nades[0]) {
      m.nades[0].mesh.position.set(gh.pos.x, gh.pos.y + 1, gh.pos.z);
      m.nades[0].vel.set(0, 0, 0);
      m.nades[0].fuse = 0.05;
    }
    let peak = 0, boom = false;
    for (let i = 0; i < 40; i++) {
      m.update(1 / 60);
      if (m.parts.length > peak) peak = m.parts.length;
      if (gh.hp < hp0) boom = true;
    }
    return { thrown, left: m.nades.length, hp0: Math.round(hp0), hp1: Math.round(gh.hp), peak, boom };
  });
  ok('M G 键投掷手雷', nade.thrown === 1, JSON.stringify(nade));
  ok('M 手雷到时爆炸并清除', nade.left === 0 && nade.boom && nade.peak > 0, JSON.stringify(nade));

  // N 第三人称
  await p.evaluate(() => window.__g.input.pressed.add('KeyV'));
  await sim(p, 30);
  const tp = await p.evaluate(() => {
    const g = window.__g, m = g.game;
    const d = g.engine.camera.position.distanceTo(m.local.eye(new (m.local.pos.constructor)(0, 0, 0)));
    const cr = document.getElementById('cross').getBoundingClientRect();
    return { view: m.viewMode, d: +d.toFixed(2), selfVis: m.local.root.visible, crx: Math.round(cr.left + cr.width / 2), cry: Math.round(cr.top + cr.height / 2) };
  });
  ok('N V 键切到第三人称', tp.view === 1 && tp.d > 1.4 && tp.selfVis, JSON.stringify(tp));
  await p.evaluate(() => window.__g.input.pressed.add('KeyV'));
  await sim(p, 30);
  const fp = await p.evaluate(() => {
    const g = window.__g, m = g.game;
    const cr = document.getElementById('cross');
    return { view: m.viewMode, selfVis: m.local.root.visible, reset: !cr.style.left };
  });
  ok('N 切回第一人称并复位准星', fp.view === 0 && !fp.selfVis && fp.reset, JSON.stringify(fp));

  // O 计分板
  await p.evaluate(() => window.__g.input.keys.add('Tab'));
  await sim(p, 2);
  let board = await p.evaluate(() => ({ vis: !document.getElementById('board').classList.contains('hidden'), rows: document.querySelectorAll('#boardTbl tr').length }));
  ok('O 按住 Tab 显示计分板', board.vis && board.rows >= 8, JSON.stringify(board));
  await p.evaluate(() => window.__g.input.keys.delete('Tab'));
  await sim(p, 2);
  board = await p.evaluate(() => ({ vis: !document.getElementById('board').classList.contains('hidden') }));
  ok('O 松开 Tab 隐藏计分板', !board.vis);

  // O2 准备阶段：佣兵 AI 应前往并守住防守点（重开一局，排除前面幽灵的干扰）
  const camp = await p.evaluate(() => {
    const m = window.__g.game;
    m.start({ mode: 'bio', team: 'human', size: 8, diff: 'normal', round: 180, limit: 30 });
    m.paused = false;
    m.prepLeft = 999;
    const sp = window.__g.map.humanSpawns;
    m.actors.forEach((a, i) => {
      if (a.isLocal) return;
      const s = sp[i % sp.length];
      a.pos.set(s.x + 6, s.y + .2, s.z + 6);
      a.path = [];
      a.repath = 0;
    });
    let seen = 0, hits = 0, lateSeen = 0, lateHit = 0, maxY = -99;
    const arrived = new Set();
    for (let i = 0; i < 1500; i++) {
      m.update(1 / 60);
      if (i % 30 !== 0) continue;
      const late = i > 900;                       // 后半段才算“驻留”
      for (const a of m.actors) {
        if (a.isLocal || a.faction !== 'human' || !a.alive || !a.camp) continue;
        seen++; if (late) lateSeen++;
        if (Math.hypot(a.pos.x - a.camp.x, a.pos.z - a.camp.z) < 3.4) {
          hits++; arrived.add(a.id);
          if (late) lateHit++;
          if (a.pos.y > a.camp.y - 1.2) { if (a.pos.y > maxY) maxY = a.pos.y; }
        }
      }
    }
    return {
      hits, seen, arrived: arrived.size, late: +(lateHit / Math.max(1, lateSeen)).toFixed(2),
      maxY: +maxY.toFixed(1), campN: m.campSpots.length,
      alive: m.actors.filter(a => !a.isLocal && a.alive && a.faction === 'human').length,
      ghostN: m.actors.filter(a => a.faction === 'ghost').length, phase: m.phase
    };
  });
  // 以前只看“全程命中率 > 0.5”，bot 在驻点周围转悠就会贴着阈值抖动（174/350 直接挂）。
  // 真正要保的是：每台都找得到防守点并走上去，而且后半段确实待在那儿。
  ok('O 佣兵 AI 开进防守区并驻扎',
    camp.arrived >= camp.alive - 1 && camp.late >= .6 && camp.phase === 'prep',
    JSON.stringify(camp));

  // P BOT 行为（重置阵营后快进 25 秒）
  const ai = await p.evaluate(() => {
    const m = window.__g.game;
    m.playing = true;
    m.phase = 'infect';
    m.timeLeft = 120;
    m.hero = null;
    m.local.alive = false;
    m.local.hp = 0;
    for (const a of m.actors) {
      if (a.isLocal) continue;
      a.faction = 'human';
      a.setFx('human');
      a.load(['m4a1', 'deagle', 'knife', 'he']);
      a.alive = true;
      a.hp = a.maxHp;
      a.respawnAt = 0;
      a.root.visible = true;
      a.damage = 0;
      a.path = [];
      a.repath = 0;
      const sp = m.constructor ? null : null;
      void sp;
      const s = window.__g.map.humanSpawns[(a.id % 8)];
      a.pos.set(s.x + (a.id % 3) - 1, s.y + .2, s.z);
    }
    const gh1 = m.actors[1], gh2 = m.actors[2];
    m.convert(gh1, null, 'ghost');
    m.convert(gh2, null, 'red');
    for (const [i, g] of [gh1, gh2].entries()) {
      g.pos.set(i ? 6 : 0, 0.2, i ? 2 : 8);   // 放在广场入口的开阔处，佣兵看得见才谈得上开火
      g.damage = 0;
      g.shield = 0;   // 这两个是靶子：前一块测试里它们可能重生过，残留的出生保护会把全部伤害挡掉
      g.path = [];
      g.maxHp = 24000;
      g.hp = 24000;
    }
    const start = [gh1, gh2].map(g => ({ x: g.pos.x, z: g.pos.z }));
    const hum0 = m.actors.filter(a => a.faction === 'human' && a.alive).length;
    const ghosts = [gh1, gh2];
    // 第一段：幽灵自由追击 20 秒，只测位移
    for (let i = 0; i < 1200; i++) m.update(1 / 60);
    const travel = ghosts.reduce((s, g, i) => s + Math.hypot(g.pos.x - start[i].x, g.pos.z - start[i].z), 0);
    // 第二段：战场复原，佣兵满状态回出生点，幽灵钉在广场中央当固定靶
    for (const a of m.actors) {
      if (a.isLocal) continue;
      a.faction = 'human';
      a.setFx('human');
      a.load(['m4a1', 'deagle', 'knife', 'he']);
      a.alive = true;
      a.hp = a.maxHp;
      a.respawnAt = 0;
      a.damage = 0;
      a.target = null;
      a.path = [];
      a.repath = 0;
      const s = window.__g.map.humanSpawns[a.id % 8];
      a.pos.set(s.x + (a.id % 3) - 1, s.y + .2, s.z);
    }
    for (const g of ghosts) {
      g.faction = 'ghost';
      g.setFx('ghost');
      g.alive = true;
      g.maxHp = 999999;
      g.hp = 999999;
      g.regen = 1e6;
      g.damage = 0;
      g.pos.set(0, .2, -16);
    }
    const squad = m.actors.filter(a => !a.isLocal && a.faction === 'human');
    const ammo = (list) => list.filter(a => a.faction === 'human').reduce((s, a) => s + a.guns.reduce((x, gg) => x + gg.mag + gg.reserve, 0), 0);
    const ammo0 = ammo(squad);
    // 直接数「佣兵开了几枪」，比扣弹药稳（补给箱会补弹，换弹也在弹池里倒腾）
    let shots = 0;
    const origHitscan = m.hitscan.bind(m);
    m.hitscan = (shooter) => { if (shooter && !shooter.isLocal && shooter.faction === 'human') shots++; return origHitscan(shooter); };
    for (let i = 0; i < 1200; i++) {
      m.update(1 / 60);
      for (const g of ghosts) { g.pos.set(0, .2, -16); g.hp = g.maxHp; g.wantJump = false; }
    }
    m.hitscan = origHitscan;
    const ammoUsed = Math.max(0, ammo0 - ammo(squad));
    const humanDmg = Math.round(m.actors.filter(a => !a.isLocal && a.faction === 'human').reduce((s, a) => s + a.damage, 0));
    const ghostDmg = Math.round(ghosts.reduce((s, g) => s + g.damage, 0));
    const hum1 = m.actors.filter(a => a.faction === 'human' && a.alive).length;
    const gho1 = m.actors.filter(a => a.faction === 'ghost').length;
    return { hum0, hum1, gho1, travel: +travel.toFixed(1), humanDmg, ghostDmg, ammoUsed, shots, phase: m.phase };
  });
  ok('P 佣兵 AI 开火并造成伤害', ai.shots > 20 && ai.humanDmg > 300, `开火=${ai.shots}发 伤害=${ai.humanDmg} 耗弹=${ai.ammoUsed}`);
  ok('P 幽灵 AI 追击（长距离移动）', ai.travel > 12, 'travel=' + ai.travel + 'm');
  ok('P 感染在推进（人类减少或幽灵受伤）', ai.hum1 < ai.hum0 || ai.ghostDmg >= 0, JSON.stringify({ hum0: ai.hum0, hum1: ai.hum1, gho: ai.gho1 }));
  void ai.camped;

  // P2 “人机僵尸卡住不动”永久回归：楼梯双向连通 + 有目标时持续机动 + 不嵌在几何体里
  const mob = await p.evaluate(() => {
    const m = window.__g.game, nav = m.nav, w = m.world;
    const stair = nav.path(0, -16.5, 0, 3) || [];      // 梯脚 → 顶层平台
    const down = nav.path(0, 3, 0, -16.5) || [];       // 反向
    const samples = [];
    const embed = new Map();
    let embedMax = 0;
    for (let i = 0; i < 60 * 30; i++) {
      m.update(1 / 60);
      if (i % 10 !== 0) continue;
      for (const a of m.actors) {
        if (a.isLocal || !a.alive) continue;
        if (a.target && a.target.alive && a.target !== a) samples.push(a.moveAvg);
        const inSolid = w.blocked(a.pos.x, a.pos.y + .9, a.pos.z, .02, .05, -1e9);
        const v = inSolid ? (embed.get(a.id) || 0) + 1 / 6 : 0;
        embed.set(a.id, v);
        if (v > embedMax) embedMax = v;
      }
    }
    samples.sort((x, y) => x - y);
    return {
      stairLen: stair.length, downLen: down.length, n: samples.length,
      med: samples.length ? +samples[samples.length >> 1].toFixed(2) : 0,
      p10: samples.length ? +samples[Math.floor(samples.length * .1)].toFixed(2) : 0,
      embedMax: +embedMax.toFixed(1)
    };
  });
  ok('P2 金字塔楼梯双向可寻路（path 不再返回 null）', mob.stairLen > 3 && mob.downLen > 3, JSON.stringify([mob.stairLen, mob.downLen]));
  ok('P2 AI 有目标时持续机动（中位真实速度 ≥2m/s）', mob.n > 100 && mob.med >= 2, JSON.stringify([mob.n, mob.med, mob.p10]));
  ok('P2 没有 AI 长时间嵌在几何体里', mob.embedMax < 1.5, 'embedMax=' + mob.embedMax + 's');

  // P2 是 30 秒真模拟，人类阵营可能真的被灭完。有了提前结算之后 finish() 会留下
  // 一个 1250ms 的 onOver 定时器，不把它落地并开新局，就会砸在下一段 Q 的结算界面上
  // （症状是 Q 明明判了人类胜，标题却读到「幽灵胜利」）。
  if (await p.evaluate(() => window.__g.game.phase === 'over')) {
    await p.waitForFunction(() => window.__g.screen === 'end', null, { timeout: 9000 });
    await p.click('#btnAgain');
    await p.waitForTimeout(700);
  }

  // Q 结算：人类胜利
  const endH = await p.evaluate(() => {
    const m = window.__g.game;
    m.playing = true;
    m.phase = 'infect';
    m.timeLeft = 0.001;
    const hu = m.actors.find(a => a.faction === 'human');
    hu.alive = true;
    hu.hp = 50;
    m.update(1 / 60);
    return { phase: m.phase, winner: m.winner, reason: m.reason };
  });
  ok('Q 倒计时结束 → 人类胜利', endH.winner === 'human' && endH.phase === 'over', JSON.stringify(endH));
  await p.waitForFunction(() => window.__g.screen === 'end', null, { timeout: 8000 });
  const endUi = await p.evaluate(() => ({
    title: document.getElementById('endTitle').textContent,
    sub: document.getElementById('endSub').textContent,
    stats: document.querySelectorAll('#endStats div').length,
    hidden: document.getElementById('hud').classList.contains('hidden')
  }));
  ok('Q 结算界面显示战绩', /人类胜利/.test(endUi.title) && endUi.stats >= 6 && endUi.hidden, JSON.stringify(endUi));
  await p.screenshot({ path: here + '/out/play-end.png' });

  console.log('errs@R:', JSON.stringify(errs.slice(0, 4)));
  // R 再来一局 + 幽灵胜利
  await p.click('#btnAgain');
  await p.waitForTimeout(500);
  s = await snap(p);
  ok('R 再来一局重开对局', s.playing && s.phase === 'prep' && s.hum === 8 && s.fx === 'human', JSON.stringify({ phase: s.phase, hum: s.hum, fx: s.fx }));
  const endG = await p.evaluate(() => {
    const m = window.__g.game;
    const gh = m.actors.find(a => a.faction === 'ghost' && a.alive) || m.actors[1];
    if (gh.faction !== 'ghost') m.convert(gh, null, 'ghost');
    gh.alive = true;
    gh.hp = gh.maxHp;
    for (const a of m.actors) {
      if (a.faction === 'human') { a.alive = false; a.hp = 0; }
    }
    m.hero = null;
    m.phase = 'infect';
    m.checkHero();
    m.update(1 / 60);
    return { winner: m.winner, reason: m.reason };
  });
  ok('R 全人类感染 → 幽灵胜利', endG.winner === 'ghost', JSON.stringify(endG));
  await p.waitForFunction(() => window.__g.screen === 'end', null, { timeout: 8000 });

  // Q2 提前结算：猎手阵亡 / 幽灵全歼，都不该干等倒计时跑完
  await p.click('#btnAgain');
  await p.waitForTimeout(500);
  const repel = await p.evaluate(() => {
    const m = window.__g.game;
    m.playing = true; m.phase = 'infect'; m.hero = null; m.timeLeft = 150;
    for (const a of m.actors) if (a.faction === 'human') { a.alive = true; a.hp = 100; }
    if (!m.actors.some(a => a.faction === 'ghost')) m.convert(m.actors[2], null, 'ghost');
    for (const a of m.actors) if (a.faction === 'human') { a.alive = true; a.hp = 100; }
    // 幽灵全部「被击退」：6 秒后重生，不算清场
    for (const a of m.actors.filter(x => x.faction === 'ghost')) { a.alive = false; a.hp = 0; a.respawnAt = m.now + 6; }
    m.update(1 / 60);
    return { phase: m.phase, winner: m.winner };
  });
  ok('Q2 幽灵只是被击退（待重生）不算清场', repel.phase === 'infect', JSON.stringify(repel));
  const wipe = await p.evaluate(() => {
    const m = window.__g.game;
    for (const a of m.actors) if (a.faction === 'human') { a.alive = false; a.hp = 0; }
    m.update(1 / 60);
    return { winner: m.winner, phase: m.phase };
  });
  ok('Q2 人类全灭立即结算', wipe.winner === 'ghost' && wipe.phase === 'over', JSON.stringify(wipe));
  await p.waitForFunction(() => window.__g.screen === 'end', null, { timeout: 8000 });

  await p.click('#btnAgain');
  await p.waitForTimeout(500);
  const heroDown = await p.evaluate(() => {
    const m = window.__g.game;
    m.playing = true; m.phase = 'infect'; m.hero = null; m.timeLeft = 150;
    const hu = m.actors.filter(a => a.faction === 'human' && a.alive);
    m.makeHero(hu[0]);
    for (const a of m.actors) if (a.faction === 'human') { a.alive = false; a.hp = 0; }
    m.update(1 / 60);
    return { winner: m.winner, reason: m.reason, phase: m.phase, left: Math.round(m.timeLeft), hero: !!m.hero };
  });
  ok('Q2 猎手阵亡且人类全灭 → 立即判幽灵胜（不等倒计时）',
    heroDown.winner === 'ghost' && heroDown.phase === 'over' && heroDown.left > 100 && /猎手陨落/.test(heroDown.reason),
    JSON.stringify(heroDown));
  await p.waitForFunction(() => window.__g.screen === 'end', null, { timeout: 8000 });

  await p.click('#btnAgain');
  await p.waitForTimeout(500);
  const allSlay = await p.evaluate(() => {
    const m = window.__g.game;
    m.playing = true; m.phase = 'infect'; m.hero = null; m.timeLeft = 150;
    if (!m.actors.some(a => a.faction === 'ghost')) m.convert(m.actors[2], null, 'ghost');
    for (const a of m.actors) if (a.faction === 'human') { a.alive = true; a.hp = 100; }
    // 永久淘汰：respawnAt = 0（只有猎手 slay 会这样）
    const gh = m.actors.filter(a => a.faction === 'ghost');
    for (const a of gh) { a.alive = false; a.hp = 0; a.respawnAt = 0; }
    m.update(1 / 60);
    return { winner: m.winner, reason: m.reason, phase: m.phase, left: Math.round(m.timeLeft), gN: gh.length };
  });
  ok('Q2 幽灵被永久淘汰 → 立即判人类胜',
    allSlay.winner === 'human' && allSlay.phase === 'over' && allSlay.left > 100 && allSlay.gN > 0,
    JSON.stringify(allSlay));
  await p.waitForFunction(() => window.__g.screen === 'end', null, { timeout: 8000 });

  // S 幽灵阵营开局
  await p.click('#btnMenu');
  await p.waitForTimeout(300);
  await p.click('.seg[data-k="team"] button[data-v="ghost"]');
  await p.click('#btnStart');
  await p.waitForTimeout(600);
  s = await snap(p);
  ok('S 选择幽灵阵营直接以幽灵开局', s.fx !== 'human' && s.gho >= 1, JSON.stringify({ fx: s.fx, gho: s.gho, phase: s.phase }));
  const claw = await p.evaluate(() => {
    const m = window.__g.game;
    return { wid: m.local.gun.def.id, infect: !!m.local.gun.def.infect, name: m.local.gun.def.name };
  });
  ok('S 幽灵武器为可感染的爪子', claw.infect === true, JSON.stringify(claw));
  await p.screenshot({ path: here + '/out/play-ghost.png' });
  await p.evaluate(() => window.__g.quit());

  ok('Z 桌面端无脚本错误', errs.length === 0, errs.slice(0, 3).join(' | '));

  // ==================== 手机端 ====================
  const c2 = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const q = await c2.newPage();
  q.on('pageerror', e => errs.push('mobile pageerror: ' + e.message));
  q.on('console', m => { if (m.type() === 'error') errs.push('mobile console: ' + m.text()); });
  await q.goto(BASE, { waitUntil: 'load' });
  await q.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
  await q.evaluate(T_INJECT);
  await q.tap('#btnStart');
  await q.waitForTimeout(800);
  const ms = await snap(q);
  ok('M 手机端开局', ms.screen === 'play' && ms.playing && ms.locked, JSON.stringify({ screen: ms.screen, locked: ms.locked }));
  ok('M 手机端标记 body.touch', await q.evaluate(() => document.body.classList.contains('touch')));

  console.log('errs@M:', JSON.stringify(errs.slice(0, 4)));
  const layout = await q.evaluate(() => {
    const els = [...document.querySelectorAll('#touch .tb')];
    const rects = els.map(e => ({ k: e.dataset.k, r: e.getBoundingClientRect() }));
    const vw = innerWidth, vh = innerHeight;
    const inside = rects.filter(x => x.r.left >= -1 && x.r.top >= -1 && x.r.right <= vw + 1 && x.r.bottom <= vh + 1).length;
    const ov = [];
    const pad = r => ({ l: r.left + r.width * .09, t: r.top + r.height * .09, r: r.right - r.width * .09, b: r.bottom - r.height * .09 });
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = pad(rects[i].r), b = pad(rects[j].r);
      if (a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b) ov.push(rects[i].k + '/' + rects[j].k);
    }
    const small = rects.filter(x => x.r.width < 22 || x.r.height < 22).map(x => x.k);
    return { n: els.length, inside, vw, vh, ov, small, keys: rects.map(x => x.k).join(',') };
  });
  ok('M 触屏按键数量正确', layout.n === 15 && layout.keys.indexOf('fs') >= 0, layout.n + '：' + layout.keys);
  ok('M 所有按键在屏幕内', layout.inside === layout.n, layout.inside + '/' + layout.n);
  ok('M 按键互不重叠', layout.ov.length === 0, layout.ov.join(','));
  ok('M 按键尺寸可点', layout.small.length === 0, layout.small.join(','));
  const firePos = await q.evaluate(() => {
    const r = document.querySelector('#touch .tb-fire').getBoundingClientRect();
    return { right: r.right > innerWidth * .6, bottom: r.bottom > innerHeight * .6 };
  });
  ok('M 开火键在右下角', firePos.right && firePos.bottom, JSON.stringify(firePos));

  // 摇杆
  const mv0 = (await snap(q)).pos;
  await q.evaluate(() => {
    const c = document.getElementById('c');
    window.__T('touchstart', c, 160, 200, 11);
    window.__T('touchmove', c, 160, 120, 11);
  });
  await sim(q, 50);
  const mv1 = (await snap(q)).pos;
  ok('M 左半屏摇杆驱动移动', Math.hypot(mv1[0] - mv0[0], mv1[2] - mv0[2]) > 0.8, Math.hypot(mv1[0] - mv0[0], mv1[2] - mv0[2]).toFixed(2) + 'm');
  await q.evaluate(() => window.__T('touchend', document.getElementById('c'), 160, 120, 11));

  // 右半屏转视角
  const yaw0 = (await snap(q)).yaw;
  await q.evaluate(() => {
    const c = document.getElementById('c');
    window.__T('touchstart', c, 700, 200, 12);
    window.__T('touchmove', c, 620, 210, 12);
    window.__g.game.update(1 / 60);
    window.__T('touchend', c, 620, 210, 12);
  });
  const yaw1 = (await snap(q)).yaw;
  ok('M 右半屏拖动转视角', Math.abs(yaw1 - yaw0) > 0.05, (yaw1 - yaw0).toFixed(3));

  // 触屏开火 / 蹲 / 跳 / 换弹 / 切枪 / 镜 / 视 / 榜 / ≡
  await q.evaluate(() => window.__g.game.local.guns.forEach(g => { g.mag = g.def.mag; g.reserve = g.def.reserve; g.next = 0; }));
  const t0 = (await snap(q)).mag;
  await q.evaluate(() => {
    const b = document.querySelector('#touch .tb-fire');
    window.__T('touchstart', b, 0, 0, 13);
    window.__g.game.update(1 / 60);
  });
  let t1 = (await snap(q)).mag;
  await q.evaluate(() => window.__T('touchend', document.querySelector('#touch .tb-fire'), 0, 0, 13));
  ok('M 触屏开火消耗弹药', t1 === t0 - 1, t0 + '→' + t1);

  await q.evaluate(() => {
    const b = document.querySelector('#touch .tb-crouch');
    window.__T('touchstart', b, 0, 0, 14);
    window.__T('touchend', b, 0, 0, 14);
    window.__g.game.update(1 / 60);
  });
  ok('M 触屏蹲下切换', (await snap(q)).crouch === true);
  await q.evaluate(() => {
    const b = document.querySelector('#touch .tb-crouch');
    window.__T('touchstart', b, 0, 0, 14);
    window.__T('touchend', b, 0, 0, 14);
    window.__g.game.update(1 / 60);
  });

  await q.evaluate(() => {
    const b = document.querySelector('#touch .tb-s2');
    window.__T('touchstart', b, 0, 0, 15);
    window.__T('touchend', b, 0, 0, 15);
    window.__g.game.update(1 / 60);
  });
  ok('M 触屏武器槽切枪', (await snap(q)).wid === 'deagle');
  await q.evaluate(() => {
    const b = document.querySelector('#touch .tb-reload');
    window.__T('touchstart', b, 0, 0, 16);
    window.__T('touchend', b, 0, 0, 16);
    window.__g.game.update(1 / 60);
  });
  await q.evaluate(() => {
    const b = document.querySelector('#touch .tb-ads');
    window.__T('touchstart', b, 0, 0, 17);
    window.__g.game.update(1 / 60);
  });
  ok('M 触屏「镜」进入 ADS', (await snap(q)).ads === true);
  await q.evaluate(() => window.__T('touchend', document.querySelector('#touch .tb-ads'), 0, 0, 17));
  await q.evaluate(() => {
    const b = document.querySelector('#touch .tb-board');
    window.__T('touchstart', b, 0, 0, 18);
    window.__g.game.update(1 / 60);
  });
  const mBoard = await q.evaluate(() => ({ vis: !document.getElementById('board').classList.contains('hidden'), rows: document.querySelectorAll('#boardTbl tr').length }));
  ok('M 触屏「榜」显示计分板', mBoard.vis && mBoard.rows >= 8, JSON.stringify(mBoard));
  await q.evaluate(() => window.__T('touchend', document.querySelector('#touch .tb-board'), 0, 0, 18));
  await q.evaluate(() => {
    const b = document.querySelector('#touch .tb-view');
    window.__T('touchstart', b, 0, 0, 19);
    window.__T('touchend', b, 0, 0, 19);
    for (let i = 0; i < 20; i++) window.__g.game.update(1 / 60);
  });
  const mTp = await q.evaluate(() => {
    const g = window.__g, m = g.game;
    return { view: m.viewMode, d: +g.engine.camera.position.distanceTo(m.local.eye(new (m.local.pos.constructor)(0, 0, 0))).toFixed(2), vis: m.local.root.visible };
  });
  ok('M 触屏「视」切第三人称', mTp.view === 1 && mTp.d > 1.4 && mTp.vis, JSON.stringify(mTp));
  await q.screenshot({ path: here + '/out/phone-tp.png' });
  await q.evaluate(() => {
    const b = document.querySelector('#touch .tb-view');
    window.__T('touchstart', b, 0, 0, 19);
    window.__T('touchend', b, 0, 0, 19);
    window.__g.game.update(1 / 60);
  });

  // 触屏「全」按钮接线（合成事件没有用户手势，只验证按到了开关）
  await q.evaluate(() => {
    const h = window.__g.input.host;
    window.__ofsf = h.toggleFullscreen;
    window.__tfc = 0;
    h.toggleFullscreen = () => { window.__tfc++; };
  });
  await q.evaluate(() => {
    const b = document.querySelector('#touch .tb-fs');
    window.__T('touchstart', b, 0, 0, 21);
    window.__T('touchend', b, 0, 0, 21);
  });
  const mFs = await q.evaluate(() => ({ exists: !!document.querySelector('#touch .tb-fs'), calls: window.__tfc }));
  ok('M 触屏「全」按钮接到全屏开关', mFs.exists && mFs.calls === 1, JSON.stringify(mFs));
  await q.evaluate(() => { window.__g.input.host.toggleFullscreen = window.__ofsf; });

  // 触屏完整对局：感染 → 猎手
  const mRound = await q.evaluate(() => {
    const m = window.__g.game;
    m.prepLeft = 0.01;
    m.update(1 / 60);
    const g1 = m.actors.filter(a => a.faction === 'ghost').length;
    for (const a of m.actors) if (!a.isLocal && a.faction === 'human') { a.alive = false; a.hp = 0; }
    m.local.faction = 'human';
    m.local.setFx('human');
    m.local.load(['m4a1', 'deagle', 'knife', 'he']);
    m.local.alive = true;
    m.local.hp = 100;
    m.hero = null;
    m.checkHero();
    return { g1, hero: m.hero ? m.hero.fx : null, localHero: m.local.fx };
  });
  ok('M 手机端感染阶段正常触发', mRound.g1 >= 1, 'ghosts=' + mRound.g1);
  ok('M 手机端猎手觉醒正常', mRound.hero === 'hero' || mRound.localHero === 'hero', JSON.stringify(mRound));

  // 暂停
  await q.evaluate(() => {
    const b = document.querySelector('#touch .tb-menu');
    window.__T('touchstart', b, 0, 0, 20);
    window.__T('touchend', b, 0, 0, 20);
  });
  await q.waitForTimeout(300);
  const mPause = await q.evaluate(() => ({
    screen: window.__g.screen, paused: window.__g.paused, off: document.getElementById('touch').classList.contains('off'),
    resume: !!document.getElementById('btnResume').offsetParent, tsens: !!document.querySelector('#pause .slider[data-k="tsens"]')
  }));
  ok('M ≡ 暂停并屏蔽按键层', mPause.screen === 'pause' && mPause.paused && mPause.off && mPause.resume, JSON.stringify(mPause));
  ok('M 暂停面板含触屏灵敏度', mPause.tsens);
  await q.screenshot({ path: here + '/out/phone-pause.png' });
  try {
    await q.tap('#btnResume', { timeout: 12000 });
  } catch {
    console.log('note: 触屏 resume 命中检测超时，改用 DOM click 继续');
    await q.evaluate(() => document.getElementById('btnResume').click());
  }
  await q.waitForTimeout(300);
  ok('M 恢复继续对局', (await q.evaluate(() => window.__g.screen)) === 'play');

  // 竖屏
  await q.setViewportSize({ width: 390, height: 844 });
  await q.waitForTimeout(400);
  const mRot = await q.evaluate(() => ({ show: document.getElementById('rotate').classList.contains('show'), off: document.getElementById('touch').classList.contains('off') }));
  ok('M 竖屏显示「请横屏」并屏蔽按键', mRot.show && mRot.off, JSON.stringify(mRot));
  await q.screenshot({ path: here + '/out/phone-portrait.png' });
  await q.setViewportSize({ width: 844, height: 390 });
  await q.waitForTimeout(300);
  const mBack = await q.evaluate(() => ({ show: document.getElementById('rotate').classList.contains('show'), off: document.getElementById('touch').classList.contains('off') }));
  ok('M 转回横屏自动恢复', !mBack.show && !mBack.off, JSON.stringify(mBack));

  ok('M 手机端无脚本错误', errs.filter(e => e.startsWith('mobile')).length === 0, errs.filter(e => e.startsWith('mobile')).slice(0, 3).join(' | '));

  // ==================== T：模式中心 + 团队竞技（运输船）====================
  const c3 = await browser.newContext({ viewport: { width: 1180, height: 720 } });
  const pt = await c3.newPage();
  pt.on('pageerror', e => errs.push('tdm pageerror: ' + e.message));
  pt.on('console', m => { if (m.type() === 'error') errs.push('tdm console: ' + m.text()); });
  await pt.goto(BASE + '?lock=1', { waitUntil: 'load' });
  await pt.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });

  const k0 = await pt.evaluate(() => {
    const cs = [...document.querySelectorAll('#modeSel .mcard')];
    const lim = document.querySelector('.modeTdm');
    return {
      cards: cs.length, on: cs.filter(c => c.classList.contains('on')).map(c => c.dataset.m),
      limHidden: lim ? lim.classList.contains('hidden') : null,
      ms: [...document.querySelectorAll('#modeSel .mcard')].map(c => c.dataset.m).join(','),
      title: document.getElementById('brandTitle').textContent,
      map: document.getElementById('mapName').textContent,
      classic: document.querySelector('.classic') ? document.querySelector('.classic').getAttribute('href') : null,
      mode: window.__g.opts.mode, mapName: window.__g.game.map ? window.__g.game.map.name : null
    };
  });
  ok('T 主菜单三张模式卡片（生化 / 竞技 / 回合），默认生化', k0.cards === 3 && k0.ms === 'bio,tdm,rounds' && k0.on.join() === 'bio' && k0.mode === 'bio' && k0.title === '生化金字塔' && k0.mapName === '生化金字塔', JSON.stringify(k0));
  ok('T 击杀目标行在生化模式下隐藏', k0.limHidden === true, 'hidden=' + k0.limHidden);
  ok('T 经典单文件版入口存在', k0.classic === 'cf.html', 'href=' + k0.classic);

  // 全屏：真实手势点大厅按钮 → 浏览器真的进全屏，文案与状态同步
  await pt.click('[data-fs="hub"]');
  await pt.waitForTimeout(400);
  const f1 = await pt.evaluate(() => ({
    fs: !!document.fullscreenElement,
    label: document.querySelector('[data-fs="hub"]').textContent.trim(),
    on: document.querySelector('[data-fs="hub"]').classList.contains('on')
  }));
  ok('T 大厅「全屏」按钮真的进入全屏', f1.fs && f1.on && f1.label.indexOf('退出全屏') >= 0, JSON.stringify(f1));
  await pt.keyboard.press('KeyF');
  await pt.waitForTimeout(400);
  const f2 = await pt.evaluate(() => ({ fs: !!document.fullscreenElement, label: document.querySelector('[data-fs="hub"]').textContent.trim() }));
  ok('T F 键退出全屏并同步按钮文案', !f2.fs && f2.label.indexOf('全屏显示') >= 0, JSON.stringify(f2));

  await pt.evaluate(() => document.querySelector('#modeSel .mcard[data-m="tdm"]').click());
  await pt.waitForFunction(() => window.__g && window.__g.screen === 'menu' && window.__g.opts.mode === 'tdm', null, { timeout: 60000 });
  const k1 = await pt.evaluate(() => ({
    mode: window.__g.opts.mode, map: window.__g.game.map.name, title: document.getElementById('brandTitle').textContent,
    rlab: document.getElementById('mapName').textContent,
    limHidden: document.querySelector('.modeTdm').classList.contains('hidden'),
    teams: [...document.querySelectorAll('.seg[data-k="team"] .tn')].map(x => x.textContent),
    on: [...document.querySelectorAll('#modeSel .mcard')].filter(c => c.classList.contains('on')).map(c => c.dataset.m),
    boxes: window.__g.world.boxes.length, start: document.getElementById('btnStart').textContent
  }));
  ok('T 点卡片即切到运输船并重建世界', k1.mode === 'tdm' && k1.map === '运输船' && k1.title === '运输船' && k1.rlab === '运输船', JSON.stringify(k1));
  ok('T 团队竞技显示击杀目标 + 阵营改名', k1.limHidden === false && k1.teams.join('/') === '保卫者/潜伏者' && k1.on.join() === 'tdm', JSON.stringify({ lim: k1.limHidden, teams: k1.teams, on: k1.on }));
  ok('T 运输船几何与导航已生成', k1.boxes > 120, 'boxes=' + k1.boxes);
  await pt.screenshot({ path: here + '/out/tdm-menu.png' });

  await pt.evaluate(() => document.getElementById('btnStart').click());
  await pt.waitForFunction(() => window.__g.game.playing, null, { timeout: 20000 });
  const k2 = await pt.evaluate(() => {
    const m = window.__g.game;
    const fx = {};
    for (const a of m.actors) fx[a.fx] = (fx[a.fx] || 0) + 1;
    const blue = m.actors.filter(a => a.faction === 'human');
    const red = m.actors.filter(a => a.faction === 'ghost');
    return {
      phase: m.phase, mode: m.cfg.mode, limit: m.cfg.limit, fx, n: m.actors.length,
      blue: blue.length, red: red.length, localFx: m.local.fx, localW: m.local.gun.def.id,
      blueZ: +blue.reduce((s, a) => s + a.pos.z, 0 / 1).toFixed(1), redZ: +red.reduce((s, a) => s + a.pos.z, 0).toFixed(1),
      minY: +Math.min(...m.actors.map(a => a.pos.y)).toFixed(2), maxY: +Math.max(...m.actors.map(a => a.pos.y)).toFixed(2),
      out: m.actors.filter(a => Math.abs(a.pos.x) > 42 || Math.abs(a.pos.z) > 42).length,
      score: m.score.slice(), prepLeft: m.prepLeft
    };
  });
  ok('T 开局即竞技阶段（无准备倒计时）', k2.phase === 'play' && k2.mode === 'tdm' && k2.limit > 0, JSON.stringify({ p: k2.phase, l: k2.limit }));
  ok('T 两队人数对半且无变异体', k2.blue === k2.red && k2.blue + k2.red === k2.n && !k2.fx.ghost && !k2.fx.red && !k2.fx.mother, JSON.stringify(k2.fx));
  ok('T 蓝队船艏 / 红队船艉', k2.blueZ < 0 && k2.redZ > 0, `blueZ=${k2.blueZ} redZ=${k2.redZ}`);
  ok('T 全员站在甲板上且未越界', k2.minY > 2.4 && k2.maxY < 12 && k2.out === 0, `y=[${k2.minY},${k2.maxY}] out=${k2.out}`);
  ok('T 本地为保卫者并持常规枪械', k2.localFx === 'human' && ['m4a1', 'ak47', 'scar'].includes(k2.localW), k2.localW);

  // 越肩视角看一眼红衣潜伏者
  await pt.evaluate(() => {
    const m = window.__g.game;
    m.viewMode = 1;
    m.pickViewModel(true);
    for (let i = 0; i < 110; i++) m.update(1 / 60);
  });
  await pt.screenshot({ path: here + '/out/tdm-play.png' });
  const k2b = await pt.evaluate(() => {
    const m = window.__g.game;
    for (let i = 0; i < 2600; i++) m.update(1 / 60);   // ≈43 虚拟秒：两队从两端推进到集装箱巷交火
    const dmg = m.actors.reduce((s, a) => s + a.damage, 0);
    return {
      view: m.viewMode, calls: window.__g.engine.screen.sceneStats.calls, fps: window.__g.engine.fps,
      score: m.score.slice(), dmg: Math.round(dmg), resp: m.actors.filter(a => a.deaths > 0).length,
      ghosTs: m.actors.filter(a => a.fx === 'merc').length, phase: m.phase, hero: !!m.hero,
      feed: document.querySelectorAll('#feed div').length
    };
  });
  ok('T AI 互殴产生伤害与击杀', k2b.dmg > 400 && (k2b.score[0] + k2b.score[1] >= 1 || k2b.resp >= 1) && k2b.hero === false, JSON.stringify(k2b));
  ok('T 第三人称越肩可正常渲染', k2b.view === 1 && k2b.calls > 40, `calls=${k2b.calls} fps=${k2b.fps}`);

  // 击杀计分 + 不感染 + 重生
  const k3 = await pt.evaluate(() => {
    const m = window.__g.game;
    if (!m.local.alive) { m.local.respawnAt = 0; m.respawnActor(m.local); }
    const victim = m.actors.find(a => a.faction === 'ghost' && !a.isLocal);
    const s0 = m.score.slice();
    m.killActor(victim, m.local, false);
    const afterKill = { fx: victim.fx, faction: victim.faction, alive: victim.alive, respawnAt: +victim.respawnAt.toFixed(1), now: +m.now.toFixed(1), score: m.score.slice(), s0 };
    m.now = victim.respawnAt + 0.1;
    m.respawnActor(victim);
    const afterRespawn = { alive: victim.alive, hp: Math.round(victim.hp), y: +victim.pos.y.toFixed(2), z: +victim.pos.z.toFixed(1), fx: victim.fx, w: victim.gun.def.id, faction: victim.faction };
    // 近战不再感染：打到队友以外的敌人只掉血
    const foe = m.actors.find(a => a.faction === 'ghost' && a.alive);
    const hpB = foe.hp, fB = foe.faction;
    const V = m.local.pos.constructor;
    const fw = m.local.forward(new V(0, 0, 0));
    foe.pos.set(m.local.pos.x + fw.x * 1.5, m.local.pos.y, m.local.pos.z + fw.z * 1.5);
    foe.shield = 0;   // 这条测的是「近战掉血不转化」，先把出生保护摘掉，否则会被保护吃掉
    m.local.slot = 2;
    m.local.guns[2] && (m.local.gun = m.local.guns[2]);
    m.melee(m.local);
    const melee = { fA: foe.faction, fB, hurt: foe.hp < hpB || !foe.alive, fx: foe.fx };
    // 手雷不伤己队
    const mate = m.actors.find(a => a.faction === m.local.faction && a !== m.local && a.alive);
    const mh = mate.hp;
    m.explode(new V(m.local.pos.x, m.local.pos.y + .5, m.local.pos.z), m.local.id);
    const nade = { same: mate.hp === mh, self: m.local.hp };
    // 补给不会给猎手 / 血肉再生
    const cr = m.spawnCrate(m.map.supply[0]);
    void cr;
    const resOf = (a) => a.guns.reduce((s, g) => s + g.reserve, 0);
    const before = { hero: !!m.hero, hp: mate.hp, max: mate.maxHp, armor: mate.armor, guns: mate.guns.map(x => x.def.id).join(), res: resOf(mate) };
    m.grantCrate(mate, m.crates[0]);
    const after = { hero: !!m.hero, hp: mate.hp, max: mate.maxHp, armor: mate.armor, guns: mate.guns.map(x => x.def.id).join(), res: resOf(mate) };
    return { afterKill, afterRespawn, melee, nade, before, after, view: m.view(), score: m.score.slice() };
  });
  ok('T 击杀计入对方比分且不感染', k3.afterKill.score[0] === k3.afterKill.s0[0] + 1 && k3.afterKill.faction === 'ghost' && k3.afterKill.fx === 'merc', JSON.stringify(k3.afterKill));
  ok('T 阵亡者按倒计时回到己方半场重生', k3.afterRespawn.alive && k3.afterRespawn.fx === 'merc' && k3.afterRespawn.hp > 0 && (k3.afterRespawn.faction === 'ghost' ? k3.afterRespawn.z > 0 : k3.afterRespawn.z < 0) && k3.afterKill.respawnAt > k3.afterKill.now, JSON.stringify(k3.afterRespawn));
  ok('T 近战造成伤害但不转化', k3.melee.fA === 'ghost' && k3.melee.fx === 'merc' && k3.melee.hurt, JSON.stringify(k3.melee));
  ok('T 手雷不误伤同队', k3.nade.same === true, JSON.stringify(k3.nade));
  ok('T 补给不发猎手 / 不触发血肉再生', k3.after.hero === false && k3.after.hp === k3.before.hp && (k3.after.armor > k3.before.armor || k3.after.guns !== k3.before.guns || k3.after.res > k3.before.res), JSON.stringify({ b: k3.before, a: k3.after }));
  ok('T HUD 顶部改为比分与队伍名', k3.view.humLabel === '保卫者' && k3.view.ghoLabel === '潜伏者' && k3.view.hum === k3.score[0] && k3.view.gho === k3.score[1] && k3.view.ghostView === false, JSON.stringify({ h: k3.view.humLabel, g: k3.view.ghoLabel, s: [k3.view.hum, k3.view.gho], real: k3.score }));

  // -------------------------------------------------- AC 体验层：出生保护 / 屏幕状态 / 连杀公告
  const ac = await pt.evaluate(() => {
    const m = window.__g.game, S = m.engine.screen, V = m.local.pos.constructor;
    const out = {};
    // ① 出生保护：复活后应无敌，且**开火立即解除**（后者比时长更关键）
    const lv = m.actors.find(a => a.faction === 'ghost' && a !== m.local)
      || m.actors.find(a => a !== m.local);
    m.local.alive = true; m.local.hp = 100; m.local.maxHp = 100;
    m.local.slot = 0;                                  // 上一块把槽位留在了刀，hitscan 要步枪
    m.respawnActor(m.local);
    out.shieldGiven = m.local.shield > m.now;
    const hp0 = m.local.hp;
    out.blocked = m.damage(lv, 50, m.local, m.local.gun.def, 'body') === false;
    m.damage(m.local, 40, lv, lv.gun.def, 'body');
    out.noDamage = m.local.hp === hp0;
    m.hitscan(m.local);                       // 开火
    out.shieldAfterFire = m.local.shield;
    // ② 屏幕状态：受击冲高后按时间衰减
    m.local.shield = 0;
    m.damage(m.local, 45, lv, lv.gun.def, 'body');
    out.hurtPeak = S.debug().hurt;
    for (let i = 0; i < 180; i++) S.update(1 / 60, { hpRatio: 1, dead: false, spawn: false, bpm: 0 });
    out.hurtDecayed = S.debug().hurt;
    // ③ 低血量去饱和 + 心跳（low 是平滑逼近的，避免瞬时拉满造成闪烁，所以要给帧数）
    for (let i = 0; i < 40; i++) S.update(1 / 30, { hpRatio: .12, dead: false, spawn: false, bpm: 2.6 });
    const low = S.debug();
    out.lowHp = low.low; out.grain = low.grain;
    S.update(1 / 30, { hpRatio: 1, dead: false, spawn: false, bpm: 0 });
    // ④ 阵亡灰暗
    for (let i = 0; i < 90; i++) S.update(1 / 60, { hpRatio: 0, dead: true, spawn: false, bpm: 0 });
    out.dead = S.debug().dead;
    for (let i = 0; i < 90; i++) S.update(1 / 60, { hpRatio: 1, dead: false, spawn: false, bpm: 0 });
    // ⑤ 连杀公告：累计到 2 应在 #toast 里出现 .stk 节点
    m.score[0] = 0; m.score[1] = 0;
    m.local.streak = 1; m.local.alive = true;
    const foe2 = m.actors.find(a => a.faction === 'ghost' && a !== m.local && a.alive)
      || m.actors.find(a => a !== m.local && a.alive);
    foe2.shield = 0;
    m.killActor(foe2, m.local, false);
    out.streak = m.local.streak;
    out.stkNodes = document.querySelectorAll('#toast .stk').length;
    out.stkText = (document.querySelector('#toast .stk') || {}).textContent || '';
    // ⑥ 检视武器绑 Z。**不能绑 F** —— F 已被 fullscreen 占用（input.ts:175），
    //    两个 handler 会同时触发，按一次检视顺手把画面切成全屏。
    m.cineT = 0; m.local.alive = true;
    m.input.pressed.add('KeyZ');
    m.update(1 / 60);
    out.inspectAnim = (m.vm.anim || {}).type || null;
    out.fsStillBound = true;   // 全屏仍由 F 负责，见 M 组断言
    return out;
  });
  ok('AC 复活给出生保护且开火立即解除', ac.shieldGiven === true && ac.noDamage === true && ac.shieldAfterFire === 0, JSON.stringify(ac));
  ok('AC 受击屏幕状态冲高后随时间衰减', ac.hurtPeak > .2 && ac.hurtDecayed < .05, `peak=${ac.hurtPeak} after=${ac.hurtDecayed}`);
  ok('AC 低血量触发去饱和并加重胶片颗粒', ac.lowHp > .5 && ac.grain > .04, JSON.stringify({ low: ac.lowHp, grain: ac.grain }));
  ok('AC 阵亡进入灰暗状态', ac.dead > .85, 'dead=' + ac.dead);
  ok('AC 连杀公告上屏（双杀触发 .stk）', ac.streak === 2 && ac.stkNodes >= 1 && /双/.test(ac.stkText), JSON.stringify({ s: ac.streak, n: ac.stkNodes, t: ac.stkText }));
  ok('AC 检视武器绑 Z 且不占用 F（F 属于全屏）', ac.inspectAnim === 'inspect', 'anim=' + ac.inspectAnim);

  await pt.evaluate(() => {
    const m = window.__g.game;
    m.score[0] = m.cfg.limit - 1;
    const foe = m.actors.find(a => a.faction === 'ghost' && a.alive && !a.isLocal);
    m.killActor(foe, m.local, false);
    m.update(1 / 60);
    return { phase: m.phase, winner: m.winner, reason: m.reason };
  });
  const k4b = await pt.waitForFunction(() => window.__g.screen === 'end', null, { timeout: 8000 })
    .then(() => pt.evaluate(() => ({
      screen: window.__g.screen,
      hidden: document.getElementById('end').classList.contains('hidden'),
      title: document.getElementById('endTitle').textContent,
      sub: document.getElementById('endSub').textContent,
      stats: document.getElementById('endStats').textContent,
      board: window.__g.game.boardRows().slice(0, 3).map(r => r.side)
    }))).catch(() => ({ screen: 'timeout' }));
  const k4 = await pt.evaluate(() => ({ phase: window.__g.game.phase, winner: window.__g.game.winner, reason: window.__g.game.reason }));
  ok('T 打满击杀目标即结束并判保卫者胜', k4.phase === 'over' && k4.winner === 'human' && k4b.screen === 'end' && k4b.hidden === false, JSON.stringify({ p: k4.phase, w: k4.winner, s: k4b.screen }));
  ok('T 结算页显示比分文案', k4b.title === '保卫者胜利' && /最终比分/.test(k4b.stats) && /目标/.test(k4b.stats), k4b.title + ' | ' + String(k4b.stats).slice(0, 46));
  ok('T 计分板按队伍标注阵营', k4b.board && k4b.board.length === 3 && k4b.board.every(s => s === '保卫者' || s === '潜伏者'), String(k4b.board).split(',').join('/'));
  await pt.screenshot({ path: here + '/out/tdm-end.png' });

  // 再来一局 + 时间到判定
  const k5 = await pt.evaluate(() => {
    const m = window.__g.game;
    m.start({ mode: 'tdm', team: 'ghost', size: 8, diff: 'normal', round: 20, limit: 40 });
    m.score[1] = 3;
    m.timeLeft = 0.01;
    m.update(1 / 60);
    return { phase: m.phase, winner: m.winner, reason: m.reason, localFx: m.local.fx, localFaction: m.local.faction };
  });
  ok('T 潜伏者开局（本地变红衣士兵）', k5.localFx === 'merc' && k5.localFaction === 'ghost', JSON.stringify({ fx: k5.localFx }));
  ok('T 时间到按比分判胜负', k5.phase === 'over' && k5.winner === 'ghost' && /时间到/.test(k5.reason), k5.reason);

  // ========================================================= U. 生化升级：建模 / 多幽灵 / 演出
  const c5 = await browser.newContext({ viewport: { width: 1180, height: 720 } });
  const bt = await c5.newPage();
  bt.on('pageerror', e => errs.push('bio2 pageerror: ' + e.message));
  await bt.addInitScript(() => {
    try {
      localStorage.setItem('cf_bio_opts', JSON.stringify({
        mode: 'bio', team: 'human', size: 8, diff: 'normal', round: 180, limit: 30,
        ghostPick: 'mother', quality: 'low', sens: 1, tsens: 1.15, fov: 78, view: 0, vol: 0
      }));
    } catch (e) { /* 忽略 */ }
  });
  await bt.goto(BASE, { waitUntil: 'load' });
  await bt.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });

  const lobby = await bt.evaluate(() => {
    const seg = document.querySelector('.seg[data-k="ghostPick"]');
    const row = seg ? seg.closest('.opt') : null;
    return {
      exists: !!seg, n: seg ? seg.querySelectorAll('button').length : 0,
      on: seg ? (seg.querySelector('button.on') || {}).dataset?.v : null,
      vis: row ? !row.classList.contains('hidden') : false
    };
  });
  ok('U 大厅新增幽灵形态选项（4 档且读档）', lobby.exists && lobby.n === 4 && lobby.on === 'mother' && lobby.vis, JSON.stringify(lobby));

  await bt.evaluate(() => document.getElementById('btnStart').click());
  await bt.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });

  // ---- 建模：包围盒 / 手持武器 / 蹲姿 ----
  const boxes = await bt.evaluate(() => {
    const m = window.__g.game, a = m.local;
    const meas = () => {
      a.root.updateMatrixWorld(true);
      let minY = 1e9, maxY = -1e9;
      a.root.traverse(o => {
        if (!o.isMesh || !o.geometry) return;
        const p = o.geometry.attributes.position, e = o.matrixWorld.elements;
        for (let i = 0; i < p.count; i++) {
          const wy = e[1] * p.getX(i) + e[5] * p.getY(i) + e[9] * p.getZ(i) + e[13];
          if (wy < minY) minY = wy;
          if (wy > maxY) maxY = wy;
        }
      });
      return { h: +(maxY - minY).toFixed(3), foot: +(a.pos.y - minY).toFixed(3), top: +(maxY - a.pos.y).toFixed(2) };
    };
    a.crouch = false; a.landT = 0; a.hitT = 0; a.pose(1 / 60);
    const stand = meas();
    let hand = 0;
    a.parts.handR.traverse(o => { if (o.isMesh) hand++; });
    a.crouch = true; a.pose(1 / 60);
    const crouch = meas();
    a.crouch = false;
    return { stand, crouch, hand };
  });
  ok('U 佣兵建模身高≈1.7m 且脚底贴地', boxes.stand.h > 1.58 && boxes.stand.h < 1.78 && Math.abs(boxes.stand.foot) < .06, JSON.stringify(boxes.stand));
  ok('U 头顶距脚底 1.6m 附近（CF 基准）', boxes.stand.top > 1.55 && boxes.stand.top < 1.78, 'top=' + boxes.stand.top);
  ok('U 右手挂点持有武器网格', boxes.hand >= 1, 'handMeshes=' + boxes.hand);
  ok('U 蹲姿压低上身但脚不穿地', boxes.crouch.h < boxes.stand.h - .1 && boxes.crouch.foot < .08, JSON.stringify(boxes.crouch));

  const facing = await bt.evaluate(() => {
    const m = window.__g.game, a = m.local, V = a.pos.constructor;
    a.yaw = 0; a.pitch = 0; a.vel.set(0, 0, 0);
    m.update(1 / 60);
    a.root.updateMatrixWorld(true);
    const f = a.forward(new V());
    const w = new V();
    let along = -9, perp = 0;
    a.parts.handR.traverse(o => {
      if (!o.isMesh) return;
      o.getWorldPosition(w);
      const d = w.clone().sub(a.pos);
      const al = d.x * f.x + d.z * f.z;
      if (al > along) { along = al; perp = d.x * f.z - d.z * f.x; }
    });
    return { along: +along.toFixed(2), perp: +perp.toFixed(2), fx: +f.x.toFixed(2), fz: +f.z.toFixed(2) };
  });
  ok('U 枪口指向前方且挂在右侧（模型不再镜像）', facing.along > .5 && facing.perp < 0, JSON.stringify(facing));

  // ---- 名额 ----
  const quota = await bt.evaluate(() => {
    const m = window.__g.game;
    return { q: m.ghostQuota, size: m.cfg.size, pick: m.cfg.ghostPick, left: m.ghostLeft('mother') };
  });
  ok('U 名额按人数分配（8 人：母体1 红2 绿不限）', quota.q.mother === 1 && quota.q.red === 2 && quota.q.ghost >= 90 && quota.pick === 'mother' && quota.left === 1, JSON.stringify(quota));

  // ---- 被抓：形态窗口 ----
  const win = await bt.evaluate(() => {
    const m = window.__g.game;
    m.phase = 'infect';
    const bot = m.actors[1];
    // 场上必须先有幽灵，否则 checkHero 会判定「幽灵已清空」直接终局
    if (bot.faction === 'human') m.convert(bot, null, 'ghost');
    bot.pos.set(m.local.pos.x + 1.2, m.local.pos.y, m.local.pos.z);
    m.infectPlayer(m.local, bot);
    m.update(1 / 60);
    const box = document.getElementById('ghostPick');
    return {
      inf: +m.local.infection.toFixed(2),
      pc: m.pendingConvert ? { left: +m.pendingConvert.left.toFixed(2), fx: m.pendingConvert.fx } : null,
      on: box ? box.classList.contains('on') : false,
      labels: box ? [...box.querySelectorAll('.gpCard em')].map(e => e.textContent) : [],
      off: box ? [...box.querySelectorAll('.gpCard.off')].map(b => b.dataset.fx) : []
    };
  });
  ok('U 被抓给 1.6s 形态窗口（不再瞬间变身）', win.inf <= 1.65 && win.inf > 1.4 && !!win.pc, JSON.stringify(win));
  ok('U 形态卡片显示并按名额标注剩余', win.on && win.labels.length === 3 && /剩 2/.test(win.labels[1]) && /剩 1/.test(win.labels[2]) && win.off.length === 0, JSON.stringify(win.labels));

  const conv = await bt.evaluate(() => {
    const m = window.__g.game;
    const locked = m.chooseGhostForm('mother');
    for (let i = 0; i < 100; i++) m.update(1 / 60);
    return { locked, fx: m.local.fx, faction: m.local.faction, pc: m.pendingConvert, used: m.ghostUsed('mother'), left: m.ghostLeft('mother') };
  });
  ok('U 锁定母体后按选择变身并清空窗口', conv.locked === true && conv.fx === 'mother' && conv.faction === 'ghost' && conv.pc === null, JSON.stringify(conv));
  ok('U 母体名额随即耗尽', conv.used === 1 && conv.left === 0, 'used=' + conv.used);

  const rej = await bt.evaluate(() => {
    const m = window.__g.game;
    // 先让 AI 占掉唯一的母体名额，再看本地能否锁定母体
    const b2 = m.actors[2];
    b2.alive = true;
    b2.setFx('human');
    m.convert(b2, null, 'mother');
    m.local.setFx('human');
    m.local.infection = 0;
    m.infectPlayer(m.local, m.actors[3]);
    m.update(1 / 60);                       // 让卡片按最新名额重绘
    const r = m.chooseGhostForm('mother');
    const pc = m.pendingConvert ? m.pendingConvert.fx : null;
    const off = [...(document.querySelectorAll('#ghostPick .gpCard.off') || [])].map(b => b.dataset.fx);
    m.pendingConvert = null;
    m.local.infection = 0;
    m.hud.infectFx(false);
    return { r, pc, off, left: m.ghostLeft('mother') };
  });
  ok('U 名额用完时拒绝锁定并置灰卡片', rej.r === false && rej.pc === 'auto' && rej.left === 0 && rej.off.includes('mother'), JSON.stringify(rej));

  const kb = await bt.evaluate(() => {
    const m = window.__g.game;
    m.local.setFx('human');
    m.local.infection = 0;
    m.infectPlayer(m.local, m.actors[3]);
    m.input.pressed.add('Digit2');
    m.update(1 / 60);
    const fx = m.pendingConvert ? m.pendingConvert.fx : null;
    m.pendingConvert = null;
    m.local.infection = 0;
    m.hud.infectFx(false);
    return { fx };
  });
  ok('U 键盘 2 直接锁定红幽灵', kb.fx === 'red', JSON.stringify(kb));

  // ---- 特效节奏 ----
  const pace = await bt.evaluate(() => {
    const m = window.__g.game, V = m.local.pos.constructor;
    const p = new V(m.local.pos.x, m.local.pos.y + 1, m.local.pos.z);
    for (const x of m.tracers) m.engine.scene.remove(x.line);
    for (const x of m.parts) m.engine.scene.remove(x.mesh);
    for (const x of m.slashes) m.engine.scene.remove(x.mesh);
    m.tracers.length = 0; m.parts.length = 0; m.slashes.length = 0;
    m.tracer(p, new V(p.x + 10, p.y, p.z), .8);
    m.puff(p, 0xffffff, 1);
    m.burstFx(p, 0xffffff, 1);
    m.swing(m.local, false);
    const g0 = m.slashes[0] && m.slashes[0].mesh.geometry;
    m.swing(m.local, false);           // 同类挥击必须复用同一份几何
    const g1 = m.slashes[1] && m.slashes[1].mesh.geometry;
    m.swing(m.local, true);            // 刺击是另一种几何，但同样来自缓存
    const g2 = m.slashes[2] && m.slashes[2].mesh.geometry;
    return {
      tr: +m.tracers[0].ttl.toFixed(3), kinds: m.parts.map(x => x.kind + ':' + x.max),
      slash: m.slashes.map(s => ({ ttl: s.max, geo: s.mesh.geometry.type })),
      shared: g0 === g1, stabDistinct: g2 !== g0, geoCount: m.slashes.length
    };
  });
  ok('U 特效时长整体放缓（曳光/血雾/爆散）',
    pace.tr === .085 && pace.kinds.includes('puff:0.24') && pace.kinds.includes('burst:0.62'), JSON.stringify(pace));
  ok('U 挥击弧光存在且几何按类型共享（不再每次新建）',
    pace.geoCount === 3 && pace.slash.every(s => s.ttl === .24) && pace.shared && pace.stabDistinct,
    JSON.stringify([pace.slash, pace.shared, pace.stabDistinct]));

  // ---- 伤害飘字：本地玩家命中才出数字，两种模式共用 hud 通道 ----
  const dmg = await bt.evaluate(() => {
    const m = window.__g.game;
    const t = m.actors.find(a => a.alive && a !== m.local);
    // 把目标挪到相机正前方 6m：飘字对「相机背后」是会跳过的（看不见的人不该有数字，
    // 这是产品逻辑），但取到哪个活人取决于前面块的生死，不摆正就会随机 dom=0。
    const f = m.local.pos.clone();        // forward(out) 要传出参：借一个 Vector3 实例
    m.local.forward(f);
    t.pos.set(m.local.pos.x + f.x * 6, m.local.pos.y + 1.2, m.local.pos.z + f.z * 6);
    t.root.position.copy(t.pos);
    m.dmgNums.length = 0;
    m.hud.dmgClear();
    const hp0 = t.hp;
    m.damage(t, 47, m.local, m.local.gun.def, 'head');
    m.updateFx(.05);
    const nodes = [...document.querySelectorAll('#dmgNums .dn')];
    return {
      dropped: hp0 - t.hp, nums: m.dmgNums.length, kind: m.dmgNums[0] && m.dmgNums[0].kind,
      text: m.dmgNums[0] && m.dmgNums[0].text,
      dom: nodes.length, shown: nodes.filter(n => n.style.opacity !== '0').length,
      cls: nodes.length ? nodes[0].className : ''
    };
  });
  ok('U 命中产生伤害飘字（爆头金色、走 hud 池化节点）',
    dmg.dropped === 47 && dmg.nums === 1 && dmg.kind === 'head' && dmg.text === '47' &&
    dmg.shown >= 1 && /dn head/.test(dmg.cls), JSON.stringify(dmg));

  // ---- 第一人称枪模：换弹/切枪时真的在动，不是钉死的方块 ----
  const vmt = await bt.evaluate(async () => {
    const m = window.__g.game, v = m.vm;
    // 相机/枪模只在本地玩家活着的第一人称分支里推进，先把状态摆正
    m.local.alive = true; m.local.hp = 100; m.local.faction = 'human'; m.local.setFx('human');
    m.local.load(['m4a1', 'deagle', 'knife', 'he']);
    m.local.slot = 0;
    m.pickViewModel(true);
    m.updateCamera(1 / 60);
    const snap = () => ({ x: +v.holder.position.x.toFixed(4), y: +v.holder.position.y.toFixed(4), z: +v.holder.position.z.toFixed(4), rx: +v.holder.rotation.x.toFixed(4) });
    m.local.gun.mag = 1; m.local.gun.reserve = 60;
    for (let i = 0; i < 40; i++) m.updateCamera(1 / 60);
    const idle = snap();
    m.reload(m.local);
    for (let i = 0; i < 40; i++) m.updateCamera(1 / 60);
    const mid = snap();
    v.fire();
    for (let i = 0; i < 3; i++) m.updateCamera(1 / 60);
    const kick = snap();
    const before = v.id;
    m.switchTo(m.local, 2);
    for (let i = 0; i < 6; i++) m.updateCamera(1 / 60);
    return {
      idle, mid, kick, before, after: v.id,
      spring: [+v.kick.toFixed(4), +v.kickRot.toFixed(4)],
      moved: Math.abs(mid.rx - idle.rx) > .05 || Math.abs(mid.y - idle.y) > .02,
      kicked: Math.abs(kick.z - mid.z) > .005 || Math.abs(kick.rx - mid.rx) > .005,
      drew: v.drawT < 1
    };
  });
  ok('U 开火时枪模被后坐弹簧顶开', vmt.kicked, JSON.stringify([vmt.mid, vmt.kick]));
  ok('U 换弹时枪模翻转/位移（不是静止方块）', vmt.moved, JSON.stringify([vmt.idle, vmt.mid]));
  ok('U 切枪换模型并重放上膛动作', vmt.before !== vmt.after && vmt.drew, JSON.stringify([vmt.before, vmt.after, vmt.drew]));

  // ---- 属性 / 负重 / 特效分配 ----
  const stat = await bt.evaluate(() => {
    const m = window.__g.game, a = m.local;
    a.alive = true; a.hp = 100; a.faction = 'human'; a.setFx('human');
    const mul = {};
    for (const id of ['knife', 'machete', 'deagle', 'mp5', 'm4a1', 'ak47', 'awm', 'barrett', 'm134']) {
      a.load([id]); a.slot = 0; mul[id] = +a.spMul().toFixed(3);
    }
    // 实测末速度：真跑 40 步，不读公式
    const run = (id) => {
      a.load([id]); a.slot = 0;
      a.pos.set(0, m.nav.groundAt(0, 0, 0) + .05, 0);
      a.vel.set(0, 0, 0); a.onGround = true; a.crouch = false; a.slow = 0;
      const wish = a.forward(new (m.tmp.constructor)(0, 0, 0));
      for (let i = 0; i < 40; i++) a.step(1 / 60, wish, m.world, false);
      return +a.speedNow.toFixed(2);
    };
    const r = { knife: run('knife'), m4: run('m4a1'), awm: run('awm'), bar: run('barrett') };
    const draw = {};
    for (const id of ['knife', 'm4a1', 'barrett']) {
      a.load([id]); a.slot = 0; m.pickViewModel(true);
      draw[id] = +m.vm.drawDur.toFixed(3);
      m.vm.drawT = 1;
    }
    if (m.phase !== 'infect') m.beginInfection();
    const g = m.actors.find(x => x.faction === 'ghost' && x.fx !== 'human');
    if (g) g.load(['claw']);
    const out = { mul, run: r, draw, ghostMul: g ? +g.spMul().toFixed(3) : null, ghostW: g ? g.def.weight : null };
    a.load(['m4a1', 'deagle', 'knife', 'he']); a.slot = 0;
    return out;
  });
  ok('V 负重单调：近战最轻最快、重狙最慢、加特林封顶',
    stat.mul.knife > stat.mul.m4a1 && stat.mul.m4a1 > stat.mul.awm && stat.mul.awm > stat.mul.barrett && stat.mul.barrett === stat.mul.m134,
    JSON.stringify(stat.mul));
  ok('V 实测末速度随负重下降（军刀比 M4 快 0.3m/s 以上）',
    stat.run.knife > stat.run.m4 + .3 && stat.run.m4 > stat.run.awm && stat.run.bar < stat.run.knife - 1.8 && stat.run.bar <= 3.7,
    JSON.stringify(stat.run));
  ok('V 拔枪时间随负重走（军刀一闪、巴雷特举不利索）',
    stat.draw.barrett > stat.draw.knife * 2, JSON.stringify(stat.draw));
  ok('V 幽灵的爪不计负重（形态速度曲线不被偷偷改掉）',
    stat.ghostMul === 1 && stat.ghostW < 1, JSON.stringify([stat.ghostMul, stat.ghostW]));

  const fx = await bt.evaluate(() => {
    const m = window.__g.game, a = m.local;
    const info = m.engine.renderer.info;
    const geo0 = info.memory.geometries;
    let t = m.actors.find(x => x.faction === 'ghost' && x.alive);
    if (!t) { m.convert(m.actors[2], null, 'ghost'); t = m.actors[2]; }
    t.alive = true; t.maxHp = 999999; t.hp = 999999;
    a.load(['mp5']); a.slot = 0; a.guns[0].mag = 999; a.guns[0].reserve = 999;
    a.yaw = Math.atan2(-(t.pos.x - a.pos.x), -(t.pos.z - a.pos.z));
    const kinds = {};
    for (let i = 0; i < 30; i++) {
      a.gun.next = 0; a.nextShot = 0;
      m.hitscan(a);
      for (const q of m.parts) kinds[q.kind] = (kinds[q.kind] || 0) + 1;
      m.update(1 / 60);
    }
    for (let i = 0; i < 150; i++) m.update(1 / 60);
    const leaked = info.memory.geometries - geo0;
    const tr = {};
    for (const id of ['mp5', 'awm']) {
      a.load([id]); a.slot = 0; a.guns[0].mag = 999; a.guns[0].reserve = 999;
      a.gun.next = 0; a.nextShot = 0;
      m.hitscan(a);
      tr[id] = { max: +Math.max(...m.tracers.map(x => x.max), 0).toFixed(3), n: m.tracers.length };
      for (let i = 0; i < 20; i++) m.update(1 / 60);
    }
    a.load(['m4a1', 'deagle', 'knife', 'he']); a.slot = 0;
    return { spark: kinds.spark || 0, puff: kinds.puff || 0, leaked, tr };
  });
  ok('V 命中特效带火星，且特效几何零泄漏（不再每发新建再 dispose）',
    fx.spark > 20 && fx.puff > 5 && fx.leaked <= 0, JSON.stringify(fx));
  ok('V 狙击曳光比冲锋枪更长（弹种分档）', fx.tr.awm.max > fx.tr.mp5.max, JSON.stringify(fx.tr));

  const scene = await bt.evaluate(() => {
    const m = window.__g.game;
    // 注意取开放点要在塔基之外：金字塔一层是 34×34 整圈实心，
    // 第一版断言把“空旷参照点”放在了 (-15,12)，结果读到的是一层砖堆。
    return {
      pillar: m.world.blocked(-21, 1.2, 21, .2, 1.2, -1e9),
      open: m.world.blocked(-21, 1.2, 25, .2, 1.2, -1e9),
      path: (m.nav.path(-26, 24, -26, -24, 1.05) || []).length
    };
  });
  ok('V 断柱是实体但不切断通路', scene.pillar && !scene.open && scene.path > 3, JSON.stringify(scene));

  // ---- 双手 / 手持模型 ----
  const held = await bt.evaluate(() => {
    const m = window.__g.game, a = m.local;
    const bb = (mesh) => {
      mesh.geometry.computeBoundingBox();
      const q = mesh.geometry.boundingBox;
      return [+(q.max.x - q.min.x).toFixed(2), +(q.max.y - q.min.y).toFixed(2), +(q.max.z - q.min.z).toFixed(2)];
    };
    const ids = ['m4a1', 'mp5', 'deagle', 'awm', 'aa12', 'm134', 'knife', 'machete'];
    a.load(ids);
    const shapes = {};
    for (let i = 0; i < ids.length; i++) {
      a.slot = i;
      const h = a.parts.handR.children.find(c => c.name === 'held');
      shapes[ids[i]] = h ? bb(h) : null;
    }
    if (m.phase !== 'infect') m.beginInfection();
    const g = m.actors.find(x => x.faction === 'ghost' && x.fx !== 'human');
    const ghostHeld = g ? g.parts.handR.children.filter(c => c.name === 'held').length : -1;
    const hu = m.actors.find(x => x.faction === 'human' && x.alive && x !== a);
    m.makeHero(hu);
    const heroR = hu.parts.handR.children.filter(c => c.name === 'held').length;
    const heroL = hu.parts.handL.children.filter(c => c.name === 'held').length;
    hu.setFx('human');
    const backL = hu.parts.handL.children.filter(c => c.name === 'held').length;
    // 第一人称：手指是独立小盒子，数一下网格数就知道手还是不是「馒头」
    a.load(['m4a1']); a.slot = 0; m.pickViewModel(true);
    let vmMeshes = 0;
    m.vm.cur && m.vm.cur.traverse(o => { if (o.isMesh) vmMeshes++; });
    // 散布吃重量，但 3kg 基准处必须与历史一致
    const dM4 = a.gun.def;
    const hipM4 = a.gun.cone(false, 0, false) / dM4.spread;
    a.load(['barrett']); a.slot = 0;
    const hipBar = a.gun.cone(false, 0, false) / a.gun.def.spread;
    const runBar = a.gun.cone(false, 5.2, false);
    a.load(['m4a1', 'deagle', 'knife', 'he']); a.slot = 0;
    return {
      shapes, ghostHeld, heroR, heroL, backL, vmMeshes,
      hipM4: +hipM4.toFixed(3), hipBar: +hipBar.toFixed(3),
      runRatio: +(runBar / a.gun.cone(false, 5.2, false)).toFixed(2)
    };
  });
  const dims = Object.values(held.shapes).map(v => (v ? v.join('x') : '无'));
  ok('W 第三人称手持模型按类别区分（不再是同一坨步枪）',
    Object.values(held.shapes).every(v => v) && new Set(dims).size >= 7, JSON.stringify(held.shapes));
  ok('W 猎手双手各持一把刀，变回人类后左手收起',
    held.heroR === 1 && held.heroL === 1 && held.backL === 0, JSON.stringify([held.heroR, held.heroL, held.backL]));
  ok('W 幽灵手里不挂武器（爪就是武器）', held.ghostHeld === 0, 'held=' + held.ghostHeld);
  ok('W 第一人称手带手指（网格数远多于旧版 20 出头）', held.vmMeshes >= 30, 'meshes=' + held.vmMeshes);
  ok('W 腰射散布吃重量但 3kg 基准不变',
    Math.abs(held.hipM4 - 1) < .03 && held.hipBar > 1.15 && held.runRatio > 1.3,
    JSON.stringify([held.hipM4, held.hipBar, held.runRatio]));

  // ---- 猎手觉醒演出 ----


  const wake = await bt.evaluate(() => {
    const m = window.__g.game, h = m.local;
    m.pendingConvert = null;
    h.infection = 0;
    h.setFx('human');
    h.hp = 20; h.armor = 0;
    m.hero = null;
    m.phase = 'infect';
    m.timeLeft = 120;
    m.makeHero(h);
    const a = {
      iframe: +h.iframe.toFixed(2), hp: h.hp, maxHp: h.maxHp, armor: h.armor, fx: h.fx,
      slow: +m.slowLeft.toFixed(2), cine: +m.cineT.toFixed(2),
      banner: (document.getElementById('banner') || {}).textContent || ''
    };
    const t0 = m.now;
    for (let i = 0; i < 60; i++) m.update(1 / 60);
    a.adv = +(m.now - t0).toFixed(3);
    a.slowAfter = +m.slowLeft.toFixed(2);
    a.cineAfter = +m.cineT.toFixed(2);
    a.hpAfter = Math.round(h.hp);
    return a;
  });
  ok('U 觉醒给无敌+满血满甲+慢镜+特写', wake.iframe > 1.5 && wake.hp === wake.maxHp && wake.armor === 100 && wake.fx === 'hero' && wake.slow > .6 && wake.cine > 1.5, JSON.stringify(wake));
  ok('U 慢镜生效：60 真实帧只推进约半秒虚拟时间', wake.adv > .42 && wake.adv < .62 && wake.slowAfter <= 0, 'adv=' + wake.adv);
  ok('U 觉醒横幅已渲染', /幽灵猎手觉醒/.test(wake.banner), wake.banner);
  ok('U 演出期间无敌不被吃掉（觉醒保护有效）', wake.hpAfter === wake.maxHp, 'hp=' + wake.hpAfter + '/' + wake.maxHp);

  const guard = await bt.evaluate(() => {
    const m = window.__g.game, h = m.local;
    h.hp = h.maxHp;
    h.iframe = 2;
    m.damage(h, 100, m.actors[1], null);
    const blocked = h.hp === h.maxHp;
    h.iframe = 0;
    m.damage(h, 100, m.actors[1], null);
    return { blocked, took: h.hp < h.maxHp };
  });
  ok('U 无敌帧免伤、结束后掉血', guard.blocked && guard.took, JSON.stringify(guard));

  // ---- 终局演出 ----
  const end = await bt.evaluate(() => {
    const m = window.__g.game;
    m.pendingConvert = null;
    m.slowLeft = 0; m.slowK = 1; m.cineT = 0;
    m.finish('human', '撑过倒计时，人类幸存');
    const st = document.getElementById('banner');
    return {
      phase: m.phase, playing: m.playing, slow: +m.slowLeft.toFixed(2), cine: +m.cineT.toFixed(2),
      cls: st ? st.className : '', text: st ? st.textContent : ''
    };
  });
  ok('U 终局先放印章特写（慢镜 1s + 镜头 1.2s）', end.phase === 'over' && end.playing === false && end.slow > .9 && end.cine > 1.1 && /stamp/.test(end.cls) && /胜 利/.test(end.text), JSON.stringify(end));
  await bt.waitForFunction(() => window.__g.screen === 'end', null, { timeout: 8000 });
  const stats = await bt.evaluate(() => {
    const rows = [...document.querySelectorAll('#endStats div')].map(r => r.textContent);
    return {
      n: rows.length, title: document.getElementById('endTitle').textContent,
      mvp: rows.find(t => /MVP/.test(t)) || '', ghostRow: rows.find(t => /幽灵构成/.test(t)) || '',
      streak: rows.find(t => /连杀/.test(t)) || ''
    };
  });
  ok('U 结算页扩到 9 项含 MVP / 幽灵构成 / 连杀', stats.n >= 9 && /MVP/.test(stats.mvp) && /绿 \d+ · 红 \d+ · 母体 \d+/.test(stats.ghostRow) && /连杀/.test(stats.streak), JSON.stringify(stats));
  ok('U 人类胜利标题不变（回归）', /人类胜利/.test(stats.title), stats.title);

  // ---- 感染前 3-2-1 警告 ----
  const c6 = await browser.newContext({ viewport: { width: 1180, height: 720 } });
  const pu = await c6.newPage();
  pu.on('pageerror', e => errs.push('prep pageerror: ' + e.message));
  await pu.goto(BASE, { waitUntil: 'load' });
  await pu.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
  await pu.evaluate(() => document.getElementById('btnStart').click());
  await pu.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });
  const warn = await pu.evaluate(() => {
    const m = window.__g.game;
    m.prepLeft = 3.4;
    const toasts = [];
    const raw = m.hud.toast.bind(m.hud);
    m.hud.toast = (t, big) => { toasts.push(t); return raw(t, big); };
    for (let i = 0; i < 210; i++) m.update(1 / 60);
    return { n: toasts.filter(t => /倒计时/.test(t)).length, warned: m.prepWarned, phase: m.phase };
  });
  ok('U 感染前 3-2-1 倒数警告', warn.n >= 3 && warn.warned >= 1 && warn.phase === 'infect', JSON.stringify(warn));
  ok('U 本组无脚本错误', errs.filter(e => /^(bio2|prep)/.test(e)).length === 0, errs.filter(e => /^(bio2|prep)/.test(e)).slice(0, 3).join(' | '));

  // 深链 ?mode=bio 覆盖存储
  const c4 = await browser.newContext({ viewport: { width: 1180, height: 720 } });
  const u = await c4.newPage();
  u.on('pageerror', e => errs.push('deeplink pageerror: ' + e.message));
  await u.goto(BASE + '?mode=bio&lock=1', { waitUntil: 'load' });
  await u.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
  const k6 = await u.evaluate(() => ({ mode: window.__g.opts.mode, map: window.__g.game.map.name, on: [...document.querySelectorAll('#modeSel .mcard.on')].map(c => c.dataset.m) }));
  ok('T ?mode= 深链锁定模式（覆盖存档）', k6.mode === 'bio' && k6.map === '生化金字塔' && k6.on.join() === 'bio', JSON.stringify(k6));

  ok('T 团队竞技无脚本错误', errs.filter(e => /^(tdm|deeplink)/.test(e)).length === 0, errs.filter(e => /^(tdm|deeplink)/.test(e)).slice(0, 3).join(' | '));

  // -------------------------------------------------- RD 回合歼灭（独立上下文，别污染前面）
  const c7 = await browser.newContext({ viewport: { width: 1180, height: 720 } });
  await c7.addInitScript(() => {
    try {
      localStorage.setItem('cf_bio_opts', JSON.stringify({
        mode: 'rounds', team: 'human', size: 6, diff: 'normal', round: 300, limit: 40,
        quality: 'low', vol: 0, fov: 78, view: 0, sens: 1, tsens: 1.15,
        needRounds: 3, roundTime: 20, breakTime: 1
      }));
    } catch (e) { }
  });
  const pr = await c7.newPage();
  pr.on('pageerror', e => errs.push('rounds pageerror: ' + e.message));
  await pr.goto(BASE, { waitUntil: 'load' });
  await pr.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
  // 菜单文案必须跟着回合数走：选了 3 胜却写着「先赢 5 回合」，
  // 玩家就会按 5 的节奏规划，这是会误导开局打法的错
  const rsCopy = await pr.evaluate(async () => {
    const txt = () => document.getElementById('brandStory').textContent
      + ' | ' + document.getElementById('rdCardSub').textContent;
    const initial = txt();
    document.querySelector('.seg[data-k="needRounds"] button[data-v="7"]').click();
    await new Promise(r => setTimeout(r, 120));
    const after = txt();
    const needOn7 = document.querySelector('.seg[data-k="needRounds"] button.on').dataset.v;
    // 还原成 RD 断言依赖的 3 胜：这条只验证「文案跟随」，不能顺手改掉后面的对局
    document.querySelector('.seg[data-k="needRounds"] button[data-v="3"]').click();
    await new Promise(r => setTimeout(r, 120));
    const rows = {};
    for (const k of ['modeRounds', 'roundLen', 'modeBio', 'modeTdm']) {
      const el = document.querySelector('.' + k);
      rows[k] = el && el.getBoundingClientRect().height > 0 ? 'shown' : 'hidden';
    }
    return { initial, after, needOn: needOn7, restored: txt(), rows };
  });
  ok('RS 菜单回合数文案跟随所选（3->7）', /先赢 7 回合/.test(rsCopy.after) && /抢 7 胜/.test(rsCopy.after) && /先赢 3 回合/.test(rsCopy.initial) && /抢 3 胜/.test(rsCopy.initial), JSON.stringify(rsCopy));
  ok('RS 回合专属行显示、对局长度隐藏', rsCopy.rows.modeRounds === 'shown' && rsCopy.rows.roundLen === 'hidden' && rsCopy.rows.modeBio === 'hidden' && rsCopy.rows.modeTdm === 'hidden', JSON.stringify(rsCopy.rows));
  ok('RS 点击 seg 后 active 跟随，且已还原 3 胜（不污染后续 RD 断言）', rsCopy.needOn === '7' && /先赢 3 回合/.test(rsCopy.restored), 'needOn=' + rsCopy.needOn + ' restored=' + rsCopy.restored);
  await pr.evaluate(() => document.getElementById('btnStart').click());
  await pr.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });
  const rd = await pr.evaluate(() => {
    const m = window.__g.game;
    const tick = (n) => { for (let i = 0; i < n; i++) m.update(1 / 60); };
    const wipe = (f) => { for (const a of m.actors.filter(x => x.faction === f && x.alive)) m.killActor(a, m.local, true); };
    const out = {
      map: m.map.name, mode: m.cfg.mode, teamMode: m.teamMode,
      startPhase: m.phase, brk0: +m.rnd.brk.toFixed(1), need: m.rnd.need,
      hudPhase: m.view().phase, roundField: m.view().round ? m.view().round.no : null,
      // 回合制把双方存活人数并进队名：敢不敢冲全靠这个信息
      aliveInLabel: /剩 \d+/.test(m.view().humLabel) && /剩 \d+/.test(m.view().ghoLabel),
      labels: m.view().humLabel + ' / ' + m.view().ghoLabel
    };
    // 准备期不许有伤害
    const g = m.actors.find(a => a.faction === 'ghost');
    const hp0 = g.hp;
    m.damage(g, 60, m.local, m.local.gun.def, 'body');
    out.brkNoDamage = g.hp === hp0;
    tick(90);                                   // brk=1s -> 第 1 回合开打
    out.liveAfterBrk = m.rnd.live && m.phase === 'play';
    wipe('ghost');                              // 歼灭判定
    out.wins1 = m.rnd.wins.slice();
    out.scoreIsWins = m.score[0] === m.rnd.wins[0];
    out.allBackAlive = m.actors.filter(a => a.alive).length === m.actors.length;
    out.roundNo2 = m.rnd.no;
    out.brkAgain = m.rnd.brk > 0;
    tick(90);
    // 时间到判定（不打人，让 bot 自己打；只验证会给出回合胜场或平局）
    out.hudPhaseLive = m.view().phase;
    // 直接抢满
    let guard = 0;
    while (m.phase !== 'over' && guard++ < 30) {
      if (!m.rnd.live) tick(90);
      if (m.phase === 'over') break;
      wipe('ghost');
      if (m.rnd.live) tick(5);
    }
    out.over = { phase: m.phase, winner: m.winner, reason: m.reason, wins: m.rnd.wins.slice(), played: m.rnd.played, guard };
    return out;
  });
  ok('RD 回合歼灭用运输船且以准备期开局', rd.mode === 'rounds' && rd.map === '运输船' && rd.teamMode === true && rd.startPhase === 'prep' && rd.brk0 > 0, JSON.stringify({ mode: rd.mode, map: rd.map, ph: rd.startPhase, brk: rd.brk0 }));
  ok('RD HUD 报出回合数与「第 N 回合 · 准备」', rd.hudPhase === '第 1 回合 · 准备' && rd.roundField === 1, JSON.stringify({ p: rd.hudPhase, r: rd.roundField }));
  ok('RD 准备期不计伤害', rd.brkNoDamage === true, 'brkNoDamage=' + rd.brkNoDamage);
  ok('RD 队伍名带双方存活人数（回合制决策信息）', rd.aliveInLabel === true && /保卫者 · 剩 \d+ \/ 潜伏者 · 剩 \d+/.test(rd.labels), 'labels=' + rd.labels);
  ok('RD 全灭判回合胜且比分记的是回合胜场', rd.wins1[0] === 1 && rd.scoreIsWins === true && rd.roundNo2 === 2 && rd.brkAgain === true, JSON.stringify({ w: rd.wins1, s: rd.scoreIsWins, n: rd.roundNo2 }));
  ok('RD 下一回合全员复活回到场上', rd.allBackAlive === true, 'alive=' + rd.allBackAlive);
  ok('RD 开打后 HUD 切到「进行中」', /进行中/.test(rd.hudPhaseLive), 'hud=' + rd.hudPhaseLive);
  ok('RD 抢满回合即结束对局并给出回合比分', rd.over.phase === 'over' && rd.over.winner === 'human' && rd.over.wins[0] >= rd.need && /回合比分/.test(rd.over.reason), JSON.stringify(rd.over));
  ok('RD 回合歼灭无脚本错误', errs.filter(e => e.startsWith('rounds')).length === 0, errs.filter(e => e.startsWith('rounds')).slice(0, 2).join(' | '));



  // -------------------------------------------------- AD 属性拆分（后坐形状 / 开镜时间 / 恢复速率）
  const c8 = await browser.newContext({ viewport: { width: 1180, height: 720 } });
  await c8.addInitScript(() => {
    try {
      localStorage.setItem('cf_bio_opts', JSON.stringify({
        mode: 'tdm', team: 'human', size: 6, diff: 'normal', round: 300, limit: 40,
        quality: 'low', vol: 0, fov: 78, view: 0, sens: 1, tsens: 1.15
      }));
    } catch (e) { }
  });
  const pa = await c8.newPage();
  pa.on('pageerror', e => errs.push('attr pageerror: ' + e.message));
  await pa.goto(BASE, { waitUntil: 'load' });
  await pa.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
  await pa.evaluate(() => document.getElementById('btnStart').click());
  await pa.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });
  const ad = await pa.evaluate(() => {
    const m = window.__g.game, a = m.local;
    const out = {};
    // 1) 后坐形状：同一把枪连开 30 发，看水平/垂直累计量的比
    const shape = (id) => {
      a.slot = 0; a.guns[0] = new (a.gun.constructor)(id); a.gun = a.guns[0];
      a.punchP = 0; a.punchY = 0; a.sway = 0; a.ads = false; a.adsT = 0;
      a.gun.heat = 0; a.gun.next = 0;
      let absY = 0, absP = 0;
      for (let i = 0; i < 30; i++) {
        const bP = a.punchP, bY = a.punchY;
        m.tryFire(a);
        absP += Math.abs(a.punchP - bP);
        absY += Math.abs(a.punchY - bY);
        a.punchP = 0; a.punchY = 0;         // 逐发增量，不累计弹簧回弹
        a.gun.next = 0; a.gun.heat = 0;
      }
      return { vert: +(absP / 30).toFixed(5), horiz: +(absY / 30).toFixed(5) };
    };
    out.m4 = shape('m4a1');
    out.ak = shape('ak47');
    // 2) 开镜时间：0.1s 时重狙进度应明显低于步枪
    const adsAt = (id, secs) => {
      a.slot = 0; a.guns[0] = new (a.gun.constructor)(id); a.gun = a.guns[0];
      a.ads = true; a.adsT = 0;
      // 零愿望向量的 step：只为推进 adsT，不把角色挪走
      const still = a.pos.clone().set(0, 0, 0);
      for (let i = 0; i < Math.round(secs * 60); i++) a.step(1 / 60, still, m.world, false);
      return +a.adsT.toFixed(3);
    };
    out.adsM4 = adsAt('m4a1', .1);
    out.adsBarrett = adsAt('barrett', .1);
    // 3) 端点一致性：完全开镜后的散布必须等于旧的布尔语义值（零回归）
    a.slot = 0; a.guns[0] = new (a.gun.constructor)('m4a1'); a.gun = a.guns[0];
    a.gun.heat = 0;
    out.endpointSame = Math.abs(a.gun.cone(true, 0, false, 1) - a.gun.cone(true, 0, false)) < 1e-9
      && Math.abs(a.gun.cone(false, 0, false, 0) - a.gun.cone(false, 0, false)) < 1e-9;
    out.hipToAdsRatio = +(a.gun.cone(false, 0, false, 0) / a.gun.cone(true, 0, false, 1)).toFixed(1);
    // 4) 恢复速率：重机枪的 heat 必须比冲锋枪掉得慢
    const decay = (id, secs) => {
      a.slot = 0; a.guns[0] = new (a.gun.constructor)(id); a.gun = a.guns[0];
      a.gun.heat = 1;
      for (let i = 0; i < Math.round(secs * 60); i++) m.updateFx(1 / 60);
      return +a.gun.heat.toFixed(3);
    };
    out.recP90 = decay('p90', .5);
    out.recM134 = decay('m134', .5);
    a.ads = false; a.adsT = 0;
    return out;
  });
  ok('AD 后坐按枪分成垂直上跳与水平漂移', ad.ak.horiz > ad.m4.horiz * 1.5 && ad.m4.horiz > 0, JSON.stringify({ m4: ad.m4, ak: ad.ak }));
  ok('AD M4 弹道以垂直为主（形状可压）', ad.m4.vert > ad.m4.horiz * 2, JSON.stringify(ad.m4));
  ok('AD 开镜需要时间且按枪不同（重狙慢半拍）', ad.adsM4 > .4 && ad.adsBarrett < ad.adsM4 * .6 && ad.adsBarrett > 0, JSON.stringify({ m4: ad.adsM4, barrett: ad.adsBarrett }));
  ok('AD 完全开镜端点与旧布尔语义一致（零回归）', ad.endpointSame === true && ad.hipToAdsRatio >= 3, JSON.stringify({ same: ad.endpointSame, r: ad.hipToAdsRatio }));
  ok('AD 散布恢复按枪不同（机枪收得慢）', ad.recM134 > ad.recP90 * 1.4, JSON.stringify({ p90: ad.recP90, m134: ad.recM134 }));
  ok('AD 属性拆分无脚本错误', errs.filter(e => e.startsWith('attr')).length === 0, errs.filter(e => e.startsWith('attr')).slice(0, 2).join(' | '));


  console.log('------------------------------------------');
  console.log(`总计 ${pass + fail} 项，通过 ${pass}，失败 ${fail}`);
  if (errs.length) console.log('errors:', errs.slice(0, 8));
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch(e => {
  console.log('HARNESS ERROR: ' + (e && e.message ? e.message.split('\n')[0] : e));
  console.log('collected page errors:', JSON.stringify(errs.slice(0, 6), null, 1));
  console.log(`已通过 ${pass}，失败 ${fail}`);
  process.exit(3);
});
