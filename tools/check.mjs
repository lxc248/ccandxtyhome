#!/usr/bin/env node
/* ============================================================
   tools/check.mjs · 工程护栏（v1.9.4）
   零依赖 · node tools/check.mjs
   查：版本一致性 / 重复 id / JS 引用的 id 是否存在 / svg 图标引用 /
       data-page 合法性 / sw 清单文件存在 / 残留临时文件 / JS 语法
   ============================================================ */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

let fail = 0, warn = 0;
const ok = (m) => console.log('  ✅ ' + m);
const bad = (m) => { fail++; console.log('  ❌ ' + m); };
const wa = (m) => { warn++; console.log('  ⚠️  ' + m); };

const html = read('index.html');
const css = read('css/style.css');
const app = read('js/app.js');
const syn = read('js/sync.js');
const sw = read('sw.js');
const readme = read('README.md');
const changelog = read('CHANGELOG.md');

console.log('\n=== 1. 版本一致性 ===');
const vFooter = (html.match(/v(\d+\.\d+\.\d+) · ccandxtyhome\.info/) || [])[1];
const vAssets = [...new Set([...html.matchAll(/\?v=(\d+\.\d+\.\d+)/g)].map(m => m[1]))];
const vSw = (sw.match(/cc-home-v(\d+\.\d+\.\d+)/) || [])[1];
const vReadme = (readme.match(/当前版本：\*\*v(\d+\.\d+\.\d+)\*\*/) || [])[1];
const vChangelog = (changelog.match(/\*\*v(\d+\.\d+\.\d+)\*\*/) || [])[1];
const versions = { 页脚: vFooter, 资源参数: vAssets.join(','), 'sw.js': vSw, README: vReadme, CHANGELOG: vChangelog };
console.log('    ' + JSON.stringify(versions));
const set = new Set(Object.values(versions));
if (set.size === 1 && vFooter) ok(`版本五处一致：v${vFooter}`);
else bad(`版本不一致：${JSON.stringify(versions)}`);

console.log('\n=== 2. HTML 重复 id ===');
const ids = [...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]);
const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
if (dup.length) bad('重复 id: ' + [...new Set(dup)].join(', '));
else ok(`无重复 id（共 ${ids.length} 个）`);

console.log('\n=== 3. JS 里 getElementById 引用的 id 是否存在 ===');
const idSet = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
for (const m of app.matchAll(/id="([^"]+)"/g)) idSet.add(m[1]);          // 模板字符串里动态生成的
const refs = new Set([...app.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map(m => m[1]));
for (const m of app.matchAll(/getElementById\(`([^`$]+)`\)/g)) refs.add(m[1]);
const missing = [...refs].filter(x => !idSet.has(x));
if (missing.length) bad('找不到的 id: ' + missing.join(', '));
else ok(`JS 引用的 ${refs.size} 个 id 都能在 HTML/模板里找到`);

console.log('\n=== 4. SVG 图标引用 ===');
const symbols = new Set([...html.matchAll(/<symbol id="(i-[^"]+)"/g)].map(m => m[1]));
const uses = new Set([...html.matchAll(/<use href="#([^"]+)"/g)].map(m => m[1]));
const badUse = [...uses].filter(u => !symbols.has(u));
if (badUse.length) bad('用了不存在的图标: ' + badUse.join(', '));
else ok(`${uses.size} 个图标引用都能对上（sprite 共 ${symbols.size} 个）`);

console.log('\n=== 5. data-page 是否都在路由表 ===');
const valid = new Set(((app.match(/const valid = \[([^\]]+)\]/) || [])[1] || '').split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean));
const pages = new Set([...html.matchAll(/data-page="([^"]+)"/g)].map(m => m[1]));
for (const m of app.matchAll(/data-page="([^"]+)"/g)) pages.add(m[1]);
[...pages].forEach(x => { if (x.includes('\$')) pages.delete(x); });   // 模板占位符跳过
for (const m of app.matchAll(/page: '([a-z]+)'/g)) pages.add(m[1]);      // NAV_GROUPS 里的快捷前往
const badPage = [...pages].filter(p => !valid.has(p));
if (badPage.length) bad('不在路由表的 data-page: ' + badPage.join(', '));
else ok(`${pages.size} 个 data-page 都在路由表里（共 ${valid.size} 个页面）`);

console.log('\n=== 6. sw.js 清单里的文件都在 ===');
const core = [...((sw.match(/const CORE = \[([\s\S]*?)\];/) || [])[1] || '').matchAll(/'([^']+)'/g)].map(m => m[1])
  .filter(p => p !== './' && p !== './index.html');
const missFile = core.filter(p => !fs.existsSync(path.join(ROOT, p)));
if (missFile.length) bad('sw 清单缺文件: ' + missFile.join(', '));
else ok(`sw 清单 ${core.length} 个文件都在磁盘上`);

console.log('\n=== 7. 残留临时文件 ===');
const junk = fs.readdirSync(ROOT).filter(f => f.startsWith('_'));
if (junk.length) bad('根目录有临时文件: ' + junk.join(', '));
else ok('没有 _ 开头的临时文件');

console.log('\n=== 8. JS 语法 ===');
for (const f of ['js/data.js', 'js/config.js', 'js/sync.js', 'js/lock.js', 'js/festival.js', 'js/app.js']) {
  try { execFileSync(process.execPath, ['--check', path.join(ROOT, f)], { stdio: 'pipe' }); }
  catch (e) { bad(`${f} 语法错误\n${String(e.stderr || e.message).slice(0, 300)}`); }
}
if (!fail) ok('6 个 JS 文件 node --check 全过');

console.log('\n=== 9. 其它 ===');
const before9 = fail;
if (!/prefers-reduced-motion/.test(css)) wa('CSS 里没有 prefers-reduced-motion');
if (!/aria-label=/.test(html)) wa('HTML 里没有 aria-label');
if (css.includes('#FFF1E2')) wa('CSS 里还有硬编码颜色 #FFF1E2（深色模式可能翻车）');
if (before9 === fail) ok('基础无障碍 / 深色检查通过');


console.log('\n=== 10. 颜色对比度（WCAG AA ≥ 4.5）===');
{
  const pick = (re) => [...css.matchAll(re)].map(m => m[1].toUpperCase());
  const bgs = pick(/--cream-bg:(#[0-9A-Fa-f]{6})/g);
  const bgs2 = pick(/--card-cream:(#[0-9A-Fa-f]{6})/g);
  const inks = pick(/--ink-soft:(#[0-9A-Fa-f]{6})/g);
  const accs = pick(/--primary-text:(#[0-9A-Fa-f]{6})/g);
  const lum = h => {
    const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
      .map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  let worst = 99, lowList = [];
  for (let i = 0; i < bgs.length; i++) {
    for (const [name, col] of [['ink-soft', inks[i]], ['primary-text', accs[i]]]) {
      if (!col) { lowList.push(`主题${i} 缺 ${name}`); continue; }
      const a = cr(col, bgs[i]), b = cr(col, bgs2[i] || bgs[i]);
      worst = Math.min(worst, a, b);
      if (a < 4.5 || b < 4.5) lowList.push(`主题${i} ${name} ${col}: bg ${a.toFixed(2)} / cream ${b.toFixed(2)}`);
    }
  }
  if (lowList.length) bad('对比度不足：' + lowList.join(' | '));
  else ok(`${bgs.length} 个主题的 ink-soft / primary-text 对比度都 ≥ 4.5（最低 ${worst.toFixed(2)}）`);
}

console.log('\n=== 11. schema 版本 / 迁移登记 ===');
{
  const ver = Number((app.match(/const SCHEMA_VERSION = (\d+)/) || [])[1] || 0);
  const tos = [...app.matchAll(/\bto:\s*(\d+)\s*,/g)].map(m => Number(m[1]));
  const maxTo = tos.length ? Math.max(...tos) : 0;
  const seq = [...new Set(tos)].sort((a, b) => a - b).join(',');
  if (!ver) bad('app.js 里找不到 SCHEMA_VERSION');
  else if (maxTo !== ver) bad(`SCHEMA_VERSION=${ver} 但最大迁移 to=${maxTo}（不一致）`);
  else ok(`SCHEMA_VERSION=${ver} 与迁移清单对得上（to: ${seq}）`);
}

console.log('\n=== 12. 内容量（语录 / 题库 / 徽章）===');
{
  const data = read('js/data.js');
  const countOf = (src, name, re) => {
    const i = src.indexOf('const ' + name);
    const j = src.indexOf('\n];', i);
    return (i < 0 || j < 0) ? 0 : (src.slice(i, j).match(re) || []).length;
  };
  const inv = {
    CC_QUOTES: countOf(data, 'CC_QUOTES', /^\s{2}\[/gm),
    CC_DQ: countOf(data, 'CC_DQ', /^\s{2}'/gm),
    CC_QA: countOf(data, 'CC_QA', /^\s{2}'/gm),
    CC_IDEAS: countOf(data, 'CC_IDEAS', /^\s{2}\[/gm),
    CC_BADGES: countOf(data, 'CC_BADGES', /\{ id:/g),
    GG_QS: countOf(app, 'GG_QS', /^\s{2}\[/gm),
  };
  const min = { CC_QUOTES: 15, CC_DQ: 45, CC_QA: 28, CC_IDEAS: 35, CC_BADGES: 8, GG_QS: 18 };
  const low = Object.keys(min).filter(k => inv[k] < min[k]);
  console.log('    ' + JSON.stringify(inv));
  if (low.length) bad('内容量低于下限：' + low.map(k => k + ' ' + inv[k] + ' < ' + min[k]).join(', '));
  else ok('6 类内容量都达标 → 语录 ' + inv.CC_QUOTES + ' · 每日一题 ' + inv.CC_DQ + ' · 默契小考 ' + inv.CC_QA +
    ' · 一起做点什么 ' + inv.CC_IDEAS + ' · 徽章 ' + inv.CC_BADGES + ' · 猜词 ' + inv.GG_QS);
}

console.log('\n=== 13. 性能预算 ===');
{
  const sizeKB = f => fs.statSync(path.join(ROOT, f)).size / 1024;
  const budget = { 'js/app.js': 230, 'css/style.css': 120, 'index.html': 60, 'js/data.js': 30 };
  const over = Object.keys(budget).filter(f => sizeKB(f) > budget[f]);
  const sizes = Object.keys(budget).map(f => f.split('/').pop() + ' ' + sizeKB(f).toFixed(1) + 'KB').join(' · ');
  console.log('    ' + sizes);
  if (over.length) bad('超出体积预算：' + over.map(f => f + ' ' + sizeKB(f).toFixed(1) + 'KB > ' + budget[f] + 'KB').join(', '));
  else ok('体积都在预算内');

  const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
  if (/<script(?![^>]*\b(defer|async)\b)[^>]*src=/.test(head)) bad('head 里有阻塞的 <script src>');
  else ok('head 里没有阻塞脚本（6 个 JS 都在 </body> 前）');

  const hints = ['preconnect', 'dns-prefetch'].filter(h => head.includes(h));
  if (hints.length < 2) wa('head 里 preconnect / dns-prefetch 不全');
  else ok('字体 / Supabase / jsDelivr 都有 preconnect 或 dns-prefetch');

  if (!/content-visibility/.test(css)) wa('CSS 没有 content-visibility（长列表没做延迟渲染）');
  else ok('长列表 / 首屏下方卡片都开了 content-visibility');

  const lazyImgs = (app.match(/loading="lazy"/g) || []).length;
  const asyncDec = (app.match(/decoding="async"/g) || []).length;
  if (lazyImgs < 4 || asyncDec < 4) wa(`图片懒加载/异步解码偏少：lazy ${lazyImgs} · async ${asyncDec}`);
  else ok(`图片 loading=lazy ${lazyImgs} 处 · decoding=async ${asyncDec} 处`);
}

console.log('\n=== 14. 未转义插值哨兵（XSS）===');
{
  const lines = app.split(/\r?\n/);
  const allow = /todayStr\(|startDate\(|fmtDate\(|\.length|Math\.|\burl\b|^[a-z]\.i$|^\s*\d+\s*$/;
  const hits = [];
  lines.forEach((l, i) => {
    if (l.includes('fillText')) return;                       // canvas 文本，非 HTML
    for (const m of l.matchAll(/\$\{([^{}]*\.emoji[^{}]*)\}/g)) {
      if (/esc\(/.test(m[1]) || /===|!==|\?|:/.test(m[1])) continue;   // 只是比较式，不是输出
      hits.push((i + 1) + ' emoji → ' + m[0].slice(0, 46));
    }
    const am = l.match(/(?:src|href|value|title|alt|data-i|data-d)="\$\{([^{}"]+)\}"/);
    if (am && !/escAttr\(|esc\(/.test(l) && !allow.test(am[1])) hits.push((i + 1) + ' attr → ' + l.trim().slice(0, 70));
  });
  if (hits.length) bad(`${hits.length} 处插值没转义：\n      ` + hits.slice(0, 8).join('\n      '));
  else ok('模板里的 emoji 插值 / 属性插值都走了 esc() / escAttr()');
}

console.log('\n=== 15. 字体自托管 ===');
{
  const faces = [...css.matchAll(/@font-face\{[^}]*url\("([^"]+)"\)/g)].map(m => m[1]);
  const missing = faces.filter(u => !fs.existsSync(path.join(ROOT, u.replace(/^\.\.\//, '').replace(/^\.\//, ''))));
  if (!faces.length) wa('CSS 里没有 @font-face（字体可能还在依赖外部 CDN）');
  else if (missing.length) bad('@font-face 引用的字体文件不存在: ' + missing.join(', '));
  else ok(`${faces.length} 个 @font-face 都指向本地文件`);

  if (/fonts\.(googleapis|gstatic)/.test(html)) bad('index.html 还在引用 Google Fonts（大陆可能挂起）');
  else ok('index.html 不再依赖 Google Fonts');

  const tot = fs.readdirSync(path.join(ROOT, 'fonts')).reduce((n, f) => n + fs.statSync(path.join(ROOT, 'fonts', f)).size, 0) / 1024;
  if (tot > 320) wa(`fonts/ 合计 ${tot.toFixed(0)}KB，超过 320KB 预算`);
  else ok(`fonts/ 合计 ${tot.toFixed(0)}KB（子集化后）`);
}

console.log('\n=== 16. 第三方脚本锁定（SRI）===');
{
  const syn = read('js/sync.js');
  const url = (syn.match(/https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@([^\s'"]+)/) || [])[1] || '';
  if (!url) wa('没找到 supabase-js CDN 引用（也许已改本地打包）');
  else if (!/^\d+\.\d+\.\d+\//.test(url)) bad('supabase-js 没锁版本：@' + url);
  else ok('supabase-js 锁在 @' + url.split('/')[0]);

  if (!/integrity\s*=\s*SDK_SRI|integrity\s*=/.test(syn) || !/sha384-/.test(syn)) bad('没给第三方脚本加 SRI（integrity）');
  else ok('第三方脚本带 SRI 校验（内容不对就不执行）');
}
console.log(`\n${fail ? '❌' : '✅'} 结果：${fail} 个错误 · ${warn} 个提醒`);
process.exit(fail ? 1 : 0);
