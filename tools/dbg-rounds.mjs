// 回合歼灭状态机走查：准备期 -> 开打 -> 全灭 -> 回合胜 -> 换边 -> 抢满结束
import { chromium } from 'playwright';
const BASE = process.env.CF_URL || 'http://127.0.0.1:5183/';
const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const OPTS = {
  mode: 'rounds', team: 'global', size: 6, diff: 'normal', round: 300, limit: 40,
  quality: 'low', vol: 0, fov: 78, needRounds: 3, roundTime: 20, breakTime: 1
};

const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(o => { try { localStorage.setItem('cf_bio_opts', JSON.stringify(o)); } catch (e) { } }, OPTS);
const p = await ctx.newPage();
p.on('pageerror', e => console.log('PAGEERR', e.message));
await p.goto(BASE, { waitUntil: 'load' });
await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
await p.evaluate(() => document.querySelector('#modeSel .mcard[data-m="rounds"]').click());
await p.evaluate(() => document.getElementById('btnStart').click());
await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });

const trace = await p.evaluate(() => {
  const m = window.__g.game, log = [];
  const snap = (tag) => log.push(`${tag} | phase=${m.phase} r=${m.rnd.no} live=${m.rnd.live} brk=${m.rnd.brk.toFixed(1)} left=${m.rnd.left.toFixed(1)} wins=${m.rnd.wins.join('-')} score=${m.score.join(':')} aliveH=${m.actors.filter(a => a.faction === 'human' && a.alive).length} aliveG=${m.actors.filter(a => a.faction === 'ghost' && a.alive).length} hud="${m.view().phase}" t=${m.view().time}`);
  const tick = (n) => { for (let i = 0; i < n; i++) m.update(1 / 60); };

  snap('开局');
  // 准备期不许有伤害
  const g0 = m.actors.find(a => a.faction === 'ghost');
  const hp0 = g0.hp;
  m.damage(g0, 50, m.local, m.local.gun.def, 'body');
  log.push(`准备期伤害被拒 = ${g0.hp === hp0}`);

  tick(80);                          // brk=1s -> beginRound
  snap('准备期结束');

  // 歼灭判定：杀掉全部潜伏者
  for (const a of m.actors.filter(x => x.faction === 'ghost' && x.alive)) m.killActor(a, m.local, true);
  snap('潜伏者全灭后');

  tick(80);                          // brk=1s -> 第 2 回合开打
  snap('第2回合');

  // 时间到判定：谁活着多谁赢（这里让双方都存活，平局路径）
  const before = m.rnd.wins.slice();
  tick(Math.ceil(m.rnd.left * 60) + 10);
  log.push(`时间到判定 wins ${before.join('-')} -> ${m.rnd.wins.join('-')} winner=${m.rnd.winner}`);

  // 直接推到抢满：只在回合进行中击杀（准备期击杀属于绕过伤害规则，不是真实路径）
  let guard = 0, swapSeen = null;
  const fac0 = m.actors.map(a => a.id + ':' + a.faction).join(',');
  while (m.phase !== 'over' && guard++ < 40) {
    if (!m.rnd.live) tick(Math.ceil((m.rnd.brk + 0.2) * 60));
    if (m.phase === 'over') break;
    for (const a of m.actors.filter(x => x.faction === 'ghost' && x.alive)) m.killActor(a, m.local, true);
    snap(`推进#${guard}`);
    const fac = m.actors.map(a => a.id + ':' + a.faction).join(',');
    if (fac !== fac0 && !swapSeen) swapSeen = `第${m.rnd.no}回合换边`;
  }
  log.push(`结束 winner=${m.winner} reason="${m.reason}" wins=${m.rnd.wins.join('-')} played=${m.rnd.played}`);
  log.push(`换边观测 = ${swapSeen || '未触发（need 太小，没打到半场）'}`);
  return log;
});

console.log(trace.join('\n'));
await b.close();
