// 用静态服务器把 dist/ 挂在 /cf-game/ 子路径下，模拟 GitHub Pages 的真实环境跑一遍
// （GitHub Pages 的 Actions 部署就是这个形态：只有 dist 里的产物，路径是子目录）
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = fileURLToPath(new URL('.', import.meta.url));
const ROOT = process.env.CF_SRC_MODE === '1' ? join(here, '..') : join(here, '..', 'dist');
const BASE = '/cf-game/';
const PORT = 8899;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json'
};

const srv = http.createServer(async (req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (!url.startsWith(BASE)) { res.writeHead(404).end('out of base'); return; }
  let rel = url.slice(BASE.length);
  if (rel === '' || rel === '/') rel = 'index.html';
  const p = normalize(join(ROOT, rel));
  if (!p.startsWith(ROOT + sep) && p !== join(ROOT, 'index.html')) { res.writeHead(403).end('no'); return; }
  try {
    const buf = await readFile(p);
    res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' });
    res.end(buf);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('404');
  }
});
await new Promise(r => srv.listen(PORT, '127.0.0.1', r));

const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
const p = await ctx.newPage();
const errs = [];
const req404 = [];
p.on('pageerror', e => errs.push('pageerror: ' + e.message));
p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
p.on('response', r => { if (r.status() >= 400) req404.push(r.status() + ' ' + r.url().replace('http://127.0.0.1:' + PORT, '')); });

const t0 = Date.now();
await p.goto('http://127.0.0.1:' + PORT + BASE, { waitUntil: 'load' });
let boot = false;
try {
  await p.waitForFunction(() => window.__g && window.__g.screen === 'menu', null, { timeout: 60000 });
  boot = true;
} catch { /* 如实报告 */ }
const info = await p.evaluate(() => ({
  screen: window.__g ? window.__g.screen : null,
  title: document.title,
  mode: window.__g ? window.__g.opts.mode : null,
  canvas: !!document.querySelector('canvas'),
  draw: window.__g ? window.__g.engine.renderer.info.render.calls : 0,
  base: document.baseURI
})).catch(() => ({}));
console.log('boot=' + boot, JSON.stringify(info), '(' + (Date.now() - t0) + 'ms)');

let tip = null;
if (!boot) {
  // 源码模式（模拟 Pages 选错 Source）：等兜底提示出现
  await p.waitForTimeout(7000);
  tip = await p.evaluate(() => {
    const d = Array.from(document.body.children).find(e =>
      (e.tagName === 'DIV' || e.tagName === 'SECTION') && (e.textContent || '').indexOf('源码页') >= 0);
    return d ? d.textContent.replace(/\s+/g, ' ').trim().slice(0, 140) : null;
  });
  console.log('failsafe=' + JSON.stringify(tip));
  await p.screenshot({ path: join(here, 'out', 'pages-failsafe.png') });
}

if (boot) {
  await p.screenshot({ path: join(here, 'out', 'pages-menu.png') });
  await p.evaluate(() => document.getElementById('btnStart').click());
  await p.waitForFunction(() => window.__g.game.playing, null, { timeout: 30000 });
  await p.evaluate(() => { for (let i = 0; i < 90; i++) window.__g.game.update(1 / 60); });
  await p.screenshot({ path: join(here, 'out', 'pages-play.png') });
  // 经典版链接在子路径下能不能点开
  const href = await p.evaluate(() => {
    const a = document.querySelector('.classic');
    return a ? new URL(a.getAttribute('href'), location.href).pathname : null;
  });
  const classic = await p.evaluate(async (u) => (await fetch(u)).status, BASE + 'cf.html');
  console.log('classic href=' + href + ' fetch=' + classic);
}
console.log('4xx=' + (req404.length ? req404.join(', ') : 'none'));
console.log('errors=' + (errs.length ? errs.slice(0, 6).join(' | ') : 'none'));
await b.close();
srv.close();
const good = boot ? errs.length === 0 : (process.env.CF_SRC_MODE === '1' && !!tip);
process.exit(good ? 0 : 1);
