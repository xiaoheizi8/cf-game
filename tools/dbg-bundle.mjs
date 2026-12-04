// 包体归因：解码 sourcemap，把压缩后每个字节段记到源文件头上
// 用法：node tools/dbg-bundle.mjs        （自动先跑一次 vite build --sourcemap）
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const NODE = process.execPath;
const ROOT = resolve(import.meta.dirname, '..');

// 只在没有 map 时构建，避免每次都跑 800ms
let map = readdirSync(resolve(ROOT, 'dist/assets')).find(f => f.endsWith('.js.map'));
if (!map || process.argv.includes('--force')) {
  execFileSync(NODE, [resolve(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--sourcemap'], { cwd: ROOT, stdio: 'pipe' });
  map = readdirSync(resolve(ROOT, 'dist/assets')).find(f => f.endsWith('.js.map'));
}
const jsFile = readdirSync(resolve(ROOT, 'dist/assets')).find(f => /^index-.*\.js$/.test(f));
const js = readFileSync(resolve(ROOT, 'dist/assets', jsFile), 'utf8');
const m = JSON.parse(readFileSync(resolve(ROOT, 'dist/assets', map), 'utf8'));

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const char = c => B64.indexOf(c);
// 标准 VLQ 解码：把每个生成段记到源文件头上
function decodeAll(mappings) {
  const res = [];
  let genCol = 0, genLine = 0, srcIdx = 0, srcLine = 0, srcCol = 0, nameIdx = 0;
  for (const lineSeg of mappings.split(';')) {
    genCol = 0;
    if (!lineSeg) { genLine++; continue; }
    for (const f of lineSeg.split(',')) {
      let pos = 0, count = 0;
      const fields = [];
      while (pos < f.length) {
        let shift = 0, result = 0, cont;
        do { cont = char(f[pos++]); result += (cont & 31) << shift; shift += 5; } while (cont & 32);
        fields.push(result & 1 ? -(result >> 1) : result >> 1);
        count++;
      }
      genCol += fields[0];
      if (count >= 4) { srcIdx += fields[1]; srcLine += fields[2]; srcCol += fields[3]; }
      if (count >= 5) nameIdx += fields[4];
      res.push({ genLine, genCol, srcIdx });
    }
    genLine++;
  }
  return res;
}

const genLines = js.split('\n');
const items = decodeAll(m.mappings);
// 同一行内按列排序，两个相邻 mapping 的列差就是该段的生成字节数
const perLine = new Map();
items.forEach((it, i) => {
  if (!perLine.has(it.genLine)) perLine.set(it.genLine, []);
  perLine.get(it.genLine).push(it);
});
const bytes = new Map();
const lineLens = l => (genLines[l] ? genLines[l].length + 1 : 0);
for (const [l, arr] of perLine) {
  arr.sort((a, b) => a.genCol - b.genCol);
  for (let i = 0; i < arr.length; i++) {
    const start = arr[i].genCol;
    const end = i + 1 < arr.length ? arr[i + 1].genCol : lineLens(l);
    const src = arr[i].srcIdx >= 0 && m.sources[arr[i].srcIdx] ? m.sources[arr[i].srcIdx] : '(unmapped)';
    bytes.set(src, (bytes.get(src) || 0) + Math.max(0, end - start));
  }
}
const rows = [...bytes.entries()].map(([s, b]) => ({ src: s.replace(/^.*\/node_modules\//, 'npm:').replace(/\?.*$/, ''), bytes: b }))
  .sort((a, b) => b.bytes - a.bytes);
const total = js.length;
console.log(`产物 ${jsFile} = ${total} 字符（gzip 见 build 输出）`);
const groups = new Map();
for (const r of rows) {
  const key = r.src.startsWith('npm:') ? r.src.split('/')[0] + '/' + (r.src.split('/')[1] || '')
    : r.src.startsWith('src/') ? r.src : '(其他)';
  groups.set(key, (groups.get(key) || 0) + r.bytes);
}
console.log('—— 归因（minified 字符）——');
[...groups.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20)
  .forEach(([k, v]) => console.log(`${(v / 1024).toFixed(1).padStart(7)} kB  ${(v / total * 100).toFixed(1).padStart(5)}%  ${k}`));
console.log('—— 单文件 top 12 ——');
rows.slice(0, 12).forEach(r => console.log(`${(r.bytes / 1024).toFixed(1).padStart(7)} kB  ${r.src}`));
console.log('src/ 合计', (rows.filter(r => r.src.includes('/src/') || r.src.startsWith('src/')).reduce((s, r) => s + r.bytes, 0) / 1024).toFixed(1), 'kB');
console.log('node_modules 合计', (rows.filter(r => r.src.includes('node_modules')).reduce((s, r) => s + r.bytes, 0) / 1024).toFixed(1), 'kB');
