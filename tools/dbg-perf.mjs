// 性能归因：两个模式各跑一段，把每帧拆成「模拟 / 渲染 / HUD」三段计时
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const OPTS = (mode, size) => ({
  mode, team: 'global', size, diff: 'normal', round: 300, limit: 40,
  quality: 'low', vol: 0, fov: 78, ghostPick: 'red'
});

async function run(mode, size, label) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript((o) => {
    try { localStorage.setItem('cf_bio_opts', JSON.stringify(o)); } catch (e) { }
  }, OPTS(mode, size));
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto(BASE, { waitUntil: 'load' });
  await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
  await p.evaluate((mm) => document.querySelector(`#modeSel .mcard[data-m="${mm}"]`).click(), mode);
  await p.evaluate(() => document.getElementById('btnStart').click());
  await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });

  // 装表：engine 的每帧回调是 onFrame，渲染有两个 pass（场景 + 枪模），
  // three 每次 render() 都重置 info，所以必须自己按 pass 累加 draw call。
  await p.evaluate(() => {
    const G = window.__g, g = G.game, e = G.engine;
    const T = window.__t = { sim: [], ren: [], sceneCalls: [], sceneTris: [], vmCalls: [], n: 0, txt: 0 };
    const of = e.onFrame;
    e.onFrame = function (dt, now) {
      const a = performance.now();
      of.call(e, dt, now);
      T.sim.push(performance.now() - a);
    };
    const rr = e.renderer.render.bind(e.renderer);
    const info = e.renderer.info;
    e.renderer.render = function (scene, cam) {
      const a = performance.now();
      rr(scene, cam);
      const d = performance.now() - a;
      const isVm = scene === e.vmScene;
      T.ren.push(d);
      if (isVm) { T.vmCalls.push(info.render.calls); }
      else { T.sceneCalls.push(info.render.calls); T.sceneTris.push(info.render.triangles); }
      T.n++;
      if (T.sim.length > 4000) { T.sim.length = 0; T.ren.length = 0; }
    };
    // 数每帧真正改了多少个文本节点：这是「HUD 该不该上框架」的关键指标
    const setTxt = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent').set;
    Object.defineProperty(Element.prototype, 'textContent', {
      set(v) { T.txt++; setTxt.call(this, v); }, get() { return null; }, configurable: true
    });
  });
  await p.waitForTimeout(1500);
  // 进战斗态：准备阶段的 HUD/特效数据没有参考价值（实测 txtPerFrame 只有 0.1）
  await p.evaluate((mm) => {
    const m = window.__g.game;
    if (mm === 'bio') { m.timeLeft = 200; m.beginInfection(); }
    // 本地持续开火 + 挨打，把曳光/火花/伤害数字/换弹动画全点起来
    const a = m.local;
    a.load(['m134', 'deagle', 'knife', 'he']); a.slot = 0;
    window.__fire = setInterval(() => {
      try {
        m.input.mouse.l = true;
        const d = m.local.gun.def;
        // damage(t, dmg, by, WDef|null, part) —— 私有方法，运行时照样能调
        m.damage(m.local, 7, m.local, d, 'body');
        for (const x of m.actors) if (x.alive && x !== m.local) m.damage(x, 11, m.local, d, 'head');
      } catch (e) { }
    }, 60);
  }, mode);
  await p.waitForTimeout(12000);
  const stats = await p.evaluate(() => {
    const T = window.__t, m = window.__g.game;
    const q = (arr, f) => { const s = arr.slice().sort((a, b) => a - b); return s.length ? +s[Math.floor(s.length * f)].toFixed(3) : 0; };
    const i = m.engine.renderer.info;
    return {
      frames: T.n,
      simMed: q(T.sim, .5), simP95: q(T.sim, .95),
      renMed: q(T.ren, .5), renP95: q(T.ren, .95),
      sceneCalls: q(T.sceneCalls, .95), vmCalls: q(T.vmCalls, .95),
      tris: q(T.sceneTris, .95),
      txtPerFrame: +(T.txt / Math.max(1, T.n)).toFixed(1),
      actors: m.actors.length,
      alive: m.actors.filter(a => a.alive).length,
      parts: m.parts.length, slashes: m.slashes.length, tracers: m.tracers.length,
      geo: i.memory.geometries, tex: i.memory.textures,
      progs: i.programs ? i.programs.length : 0,
      domNodes: document.querySelectorAll('*').length,
      dmgNodes: document.querySelectorAll('#dmgNums .dn').length,
      phase: m.phase, map: m.map.name
    };
  });
  console.log(label, JSON.stringify(stats, null, 1));
  await ctx.close();
  return stats;
}
await run('bio', 8, '生化金字塔');
await run('tdm', 8, '运输船团队竞技');
await b.close();
