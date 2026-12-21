/* ============================================================
   app.js · 主程序：路由 / 渲染 / 弹窗 / 灯箱
   ============================================================ */

/* ---------- 首次进入（v1.2.0：先过暗号门，再同步云端） ---------- */
/* ---------- 数据 schema 版本 + 迁移框架（v1.9.6） ----------
   · cc_schema 记在本机 localStorage（不上云：这是"本机数据形状"的版本号）
   · MIGRATIONS 按 to 升序登记每一步 { to, name, run() → 有没有改动 }
   · 解锁时 runMigrations() 补齐缺的步骤，失败只告警不阻塞
------------------------------------------------------------ */
const SCHEMA_KEY = 'cc_schema';
const SCHEMA_VERSION = 3;

/* v1.8.2 的老逻辑：老设备里还存着旧 key cc_tomb → 搬到 cc_gone */
function migrateGoneKey() {
  const old = Store.get('cc_tomb');
  if (!old || typeof old !== 'object') return false;
  const cur = Store.get('cc_gone', {}) || {};
  const out = {};
  [old, cur].forEach(t => Object.keys(t || {}).forEach(k => {
    out[k] = Array.from(new Set([...(out[k] || []), ...(Array.isArray(t[k]) ? t[k] : [])]));
  }));
  Store.set('cc_gone', out);
  localStorage.removeItem('cc_tomb');
  Sync.push('cc_gone', out);
  return true;
}

const MIGRATIONS = [
  {
    to: 2, name: 'cc_tomb → cc_gone',
    run: () => { try { return !!migrateGoneKey(); } catch (e) { return false; } },
  },
  {
    to: 3, name: '整理日常字段（tags / likes 保证是数组）',
    run: () => {
      const list = Store.get('cc_daily', []) || [];
      let changed = false;
      list.forEach(r => {
        if (!Array.isArray(r.tags)) { r.tags = []; changed = true; }
        if (!Array.isArray(r.likes)) { r.likes = []; changed = true; }
      });
      if (changed) { Store.set('cc_daily', list); Sync.push('cc_daily', list); }
      return changed;
    },
  },
];

function schemaVer() {
  const v = Number(Store.get(SCHEMA_KEY) || 0);
  return Number.isFinite(v) ? v : 0;
}

function runMigrations() {
  const cur = schemaVer();
  if (cur >= SCHEMA_VERSION) return cur;
  let v = cur;
  MIGRATIONS.filter(m => m.to > cur).sort((a, b) => a.to - b.to).forEach(m => {
    try {
      const ch = m.run();
      console.info(`[schema] v${v} → v${m.to} ${m.name}${ch ? '（有改动）' : '（无需改）'}`);
    } catch (e) {
      console.warn('[schema] 迁移失败：' + m.name, e);
    }
    v = m.to;
  });
  Store.set(SCHEMA_KEY, v);
  return v;
}


document.addEventListener('DOMContentLoaded', async () => {
  await Lock.init(onUnlocked);

  /* 解锁之后：先拉云端（请求自动带暗号头），再渲染 */
async function onUnlocked() {
    runMigrations();
    /* v1.8.6：先用本地数据把界面画出来（秒开），云端拉回来后再重画一遍 */
    route();
    window.addEventListener('hashchange', route);
    if (typeof renderSecurityBadge === 'function') renderSecurityBadge();
    if (typeof showSplash === 'function') showSplash();
    if (typeof applyMe === 'function') applyMe();
    setTimeout(() => { if (!meCode() && document.getElementById("modalMask").hidden) { try { openMePicker(true); } catch (e) {} } }, 2200);
    setTimeout(() => { if (typeof maybeNotify === 'function') maybeNotify(); }, 1500);

    if (Sync.enabled() && Sync.dataKey()) {
      await Sync.init();
      await Sync.pullAll(['cc_daily', 'cc_wishes', 'cc_capsules', 'cc_moods', 'cc_notes', 'cc_anniv', 'cc_qa', 'cc_fest', 'cc_fest_greet', 'cc_voice', 'cc_cover', 'cc_letters', 'cc_pet', 'cc_dq', 'cc_guess', 'cc_say', 'cc_gone']);
      seedData();     // ★ v1.4.2：拉完云端再决定要不要播种（以前每台新设备都补一条 → 云端 5 条重复）
      // 首屏把本地已有数据也推上去（首次启用云同步 / 换设备时很有用）
      ['cc_daily', 'cc_wishes', 'cc_capsules', 'cc_moods', 'cc_notes', 'cc_anniv', 'cc_qa', 'cc_fest', 'cc_fest_greet', 'cc_voice', 'cc_cover', 'cc_letters', 'cc_pet', 'cc_dq', 'cc_guess', 'cc_say'].forEach(k => {
        const v = Store.get(k);
        const hasData = v && (Array.isArray(v) ? v.length : Object.keys(v).length);
        if (hasData) Sync.push(k, v);
      });
      route();        // 云端数据到了 → 再画一遍
    } else {
      seedData();
      route();
    }

    /* v1.5.0：切回页面 → 自动再拉一次云端（不用手动刷新了） */
    let lastPull = Date.now();
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastPull < 15000) return;
      lastPull = Date.now();
      if (Sync.enabled() && Sync.dataKey()) {
        await Sync.pullAll(['cc_daily', 'cc_wishes', 'cc_capsules', 'cc_moods', 'cc_notes', 'cc_anniv', 'cc_qa', 'cc_fest', 'cc_fest_greet', 'cc_voice', 'cc_cover', 'cc_letters', 'cc_pet', 'cc_dq', 'cc_guess', 'cc_say', 'cc_gone']);
        render(location.hash.replace('#', '') || 'home');
      }
    });
    window.addEventListener('storage', () => { if (typeof Store.invalidate === 'function') Store.invalidate(); });
  }
});

/* ---------- 路由 ---------- */
let lastRouteIdx = -1;
let navCount = 0;
function route() {
  const hash = location.hash.replace('#', '') || 'home';
  const valid = ['home', 'daily', 'anniversary', 'wishes', 'memories', 'capsules', 'notes', 'quiz', 'festival', 'story', 'letter', 'stats', 'year', 'calendar', 'week', 'game', 'map'];
  const page = valid.includes(hash) ? hash : 'home';
  const idx = valid.indexOf(page);

  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const curEl = document.getElementById('page-' + page);
  /* v1.9.0：页面层级转场 —— 往右翻（index 变大）从右滑入，往左翻从左边滑入 */
  if (lastRouteIdx >= 0 && idx !== lastRouteIdx) curEl.dataset.dir = idx > lastRouteIdx ? 'l' : 'r';
  else curEl.removeAttribute('data-dir');
  lastRouteIdx = idx;
  curEl.classList.add('active');

  document.querySelectorAll('.nav-link').forEach(a => {
    const on = a.dataset.nav === page;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.getElementById('nav').classList.remove('open');
  document.getElementById('navToggle').setAttribute('aria-expanded','false');

  render(page);
  window.scrollTo({ top: 0 });
  /* v2.0.6：读完屏的人也知道页面换了 —— 把焦点挪到主内容区（首次加载不动） */
  if (navCount++ > 0) {
    const mc = document.getElementById('mainContent');
    if (mc && mc.focus) { try { mc.focus({ preventScroll: true }); } catch (e) {} }
  }
}

/* ---------- 渲染总入口 ---------- */
function render(page) {
  renderDays();
  if (page !== 'festival' && typeof Festival !== 'undefined') Festival.stop();
  if (page !== 'home' && heroTimerId) { clearInterval(heroTimerId); heroTimerId = null; }   // v1.4.5：离开首页就停掉秒表
  if (page === 'home') { renderHome(); if (typeof applyHomeModules === 'function') applyHomeModules(); }
  if (page === 'daily')       renderDaily();
  if (page === 'anniversary') renderAnniv();
  if (page === 'wishes')      renderWishes();
  if (page === 'memories')    renderMemories();
  if (page === 'capsules')    renderCapsules();
  if (page === 'notes')       renderNotes();
  if (page === 'quiz') { renderQuiz(); renderDQ(); }
  if (page === 'festival')    renderFestival();
  if (page === 'story')       renderStory();
  if (page === 'letter')      renderLetters();
  if (page === 'stats') { stTab = 'a'; renderStats(); renderStatsTabs(); }
  if (page === 'year')        renderYear();
  if (page === 'calendar')    renderCalendar();
  if (page === 'week')        renderWeek();
  if (page === 'game') { renderGame(); renderGameTabs(gameTab); }
  if (page === 'map')         renderMap();
  if (typeof renderBadges === 'function') renderBadges();
  Lake.refresh(page);
  observeReveal();
}

/* ---------- 相恋天数 ---------- */
let daysShown = null;
function renderDays() {
  const d = loveDays();
  greetLine();
  document.getElementById('daysBadge').textContent = d;
  const big = document.getElementById('daysBig');
  /* v1.8.6：天数从上次的数滚上来（只在第一次 / 换天时动） */
  if (big) {
    const noMove = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (daysShown === null || daysShown === d || noMove) {
      big.textContent = d;
    } else {
      const from = daysShown, t0 = performance.now(), dur = 520;
      const step = now => {
        const p = Math.min(1, (now - t0) / dur);
        const e = 1 - Math.pow(1 - p, 3);
        big.textContent = Math.round(from + (d - from) * e);
        if (p < 1) requestAnimationFrame(step); else big.textContent = d;
      };
      requestAnimationFrame(step);
    }
    daysShown = d;
  }
  document.getElementById('footerDays').textContent = `今天是我们在一起的第 ${d} 天`;
  document.getElementById('statDays') && (document.getElementById('statDays').textContent = d);
}

/* 首页问候语（v1.7.12） */
function greetLine() {
  const el = document.getElementById('greetLine');
  if (!el) return;
  if (!meCode()) { el.hidden = true; return; }
  const h = new Date().getHours();
  const w = h < 5 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';
  const icon = h < 5 ? '🌙' : h < 11 ? '🌤' : h < 18 ? '☀️' : '🌙';
  el.hidden = false;
  el.textContent = `${w}，${meName()} ${icon}`;
}

/* ---------- 在一起的实时计时（v1.2.1）每秒跳一次 ---------- */
let heroTimerId = null;
function startHeroTimer() {
  const el = document.getElementById('heroTimer');
  if (!el) return;
  const p = n => String(n).padStart(2, '0');
  /* v2.1.0：不再每秒 innerHTML 重建 4 个节点（读屏也可能重读）—— 一次建好，只改数字 */
  if (!el.dataset.built) {
    el.innerHTML = `已相伴 <b id="htD"></b> 天 <b id="htH"></b> 时 <b id="htM"></b> 分 <b id="htS"></b> 秒`;
    el.dataset.built = '1';
  }
  const bD = document.getElementById('htD'), bH = document.getElementById('htH'),
        bM = document.getElementById('htM'), bS = document.getElementById('htS');
  const tick = () => {
    const start = new Date(startDate() + 'T00:00:00').getTime();
    let diff = Date.now() - start;
    if (diff < 0) diff = 0;
    if (bD.textContent !== String(Math.floor(diff / 86400000))) bD.textContent = Math.floor(diff / 86400000);
    bH.textContent = p(Math.floor(diff / 3600000) % 24);
    bM.textContent = p(Math.floor(diff / 60000) % 60);
    bS.textContent = p(Math.floor(diff / 1000) % 60);
  };
  tick();
  if (heroTimerId) clearInterval(heroTimerId);
  heroTimerId = setInterval(tick, 1000);
}

/* ---------- 首页 ---------- */
function renderHome() {
  startHeroTimer();
  renderTodayBanner();
  if (typeof renderFestBanner === 'function') renderFestBanner();
  if (typeof renderCapBanner === 'function') renderCapBanner();
  if (typeof renderPet === 'function') renderPet();
  if (typeof renderSay === 'function') renderSay();
  renderCover();
  renderHomeStats();
  renderBlind();
  // 在一起的日子（可点 ✎ 修改）
  const sb = document.getElementById('sinceLine');
  if (sb) {
    sb.innerHTML = `从 ${fmtDate(startDate())} 开始 <button class="pencil" id="editStartBtn" aria-label="修改在一起的日期">✎</button>`;
    document.getElementById('editStartBtn').onclick = editStartDate;
  }
  const na = nextAnniv();
  const progEl = document.querySelector('.na-progress');
  if (na) {
    document.getElementById('naName').textContent = na.name;
    document.getElementById('naDate').textContent = fmtDate(na.date);
    document.getElementById('naCount').innerHTML = `还有 <b>${na.remain}</b> 天`;
    const bar = annivProgress(na);
    progEl.style.display = bar === null ? 'none' : 'block';
    /* v2.1.1：进度条改走 transform:scaleX（原来 width 动画每帧重排） */
    const nb = document.getElementById('naBar');
    if (nb) nb.style.transform = 'scaleX(' + (Math.max(0, Math.min(100, bar ?? 0)) / 100) + ')';
  } else {
    progEl.style.display = 'none';
  }
  // 今日一句（按日期固定，每天 0 点自动换） + 第二张随机 / 可点换
  const setQuote = (card, item) => {
    card.querySelector('.qc-text').textContent = item[0];
    card.querySelector('.qc-from').textContent = '— ' + item[1];
  };
  const qc1 = document.getElementById('quoteText').closest('.quote-card');
  const qc2 = document.getElementById('quoteText2').closest('.quote-card');
  const dayIdx = dayIndexFor(todayStr(), CC_QUOTES.length);             // v2.0.2：按本地日期换（以前是 UTC 日，北京时间早 8 点才换）
  setQuote(qc1, CC_QUOTES[dayIdx]);
  qc1.querySelector('.qc-from').textContent = '— 今日一句 · ' + fmtDate(todayStr());
  qc1.title = '每天 0 点自动换一句';
  const pool = CC_QUOTES.filter((_, i) => i !== dayIdx);                 // 第二张不跟今日一句重复
  setQuote(qc2, pool[Math.floor(Math.random() * pool.length)]);
  [qc2].forEach(card => {
    card.style.cursor = 'pointer';
    card.title = '点一下换一句';
    card.onclick = () => {
      setQuote(card, pool[Math.floor(Math.random() * pool.length)]);
      card.style.transform = 'rotate(-1deg) scale(.98)';
      setTimeout(() => (card.style.transform = ''), 180);
    };
  });
}

/* 修改"在一起的日子"（首页 ✎） */
function editStartDate() {
  openModal('在一起的日子 📅', `
    <div class="f-field"><label class="f-label">我们是从这一天开始的</label>
      <input class="f-input" id="f_start" type="date" value="${startDate()}" max="${todayStr()}"></div>
    <p style="font-size:13px;color:var(--ink-soft);line-height:1.7">
      · 改完首页天数和纪念日倒计时都会自动重算<br>
      · 只是改显示用的日期，不会动已有的日常记录</p>
  `, () => {
    const v = document.getElementById('f_start').value;
    if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) { toast('选一个日期呀 ˙ᗜ˙'); return false; }
    if (v > todayStr()) { toast('日子不能选未来的哦~'); return false; }
    Store.set('cc_start_date', v);
    render('home');
    toast('改好啦 ♡');
    return true;
  });
}

/* ---------- 撒花 + 今日庆祝横幅（v1.3.2） ---------- */
function celebrate(n = 14) {   /* v2.1.2：数量减半（原来 26，审计：全屏下落太闹） */
  /* v2.1.0：用户开了「减少动效」就直接不撒（以前照建 26 个节点靠 CSS 熄火） */
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layer = document.createElement('div');
  layer.className = 'confetti-layer';
  const emojis = ['🎉', '💗', '✨', '🌸', '🎈', '⭐'];
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span');
    s.className = 'confetti';
    s.textContent = emojis[Math.floor(Math.random() * emojis.length)];
    s.style.left = Math.random() * 100 + 'vw';
    s.style.fontSize = (16 + Math.random() * 16) + 'px';
    s.style.animationDuration = (1.6 + Math.random() * 1.4) + 's';
    s.style.animationDelay = (Math.random() * 0.5) + 's';
    layer.appendChild(s);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 3600);
}

function renderTodayBanner() {
  const el = document.getElementById('todayBanner');
  if (!el) return;
  const today = todayStr();
  const hit = annivList().find(a => a.date === today);
  if (!hit) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<span class="tb-emoji">${esc(hit.emoji || '🎉')}</span>
    <span><b>今天是 ${esc(hit.name)}</b>${hit.note ? ' · ' + esc(hit.note) : ''}</span>`;
  const key = 'cc_celebrated_' + today;
  if (!sessionStorage.getItem(key)) {
    sessionStorage.setItem(key, '1');
    celebrate();
  }
}

/* ---------- 首页：我们的小账本 + 回忆盲盒（v1.2.2） ---------- */
function renderHomeStats() {
  const daily = Store.get('cc_daily', []);
  const wishes = Store.get('cc_wishes', []);
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('msDaily', daily.length);
  set('msPhotos', daily.filter(r => r.img).length);
  set('msWish', `${wishes.filter(w => w.done).length}/${wishes.length}`);
  set('msCapsule', Store.get('cc_capsules', []).length);
  set('msNote', Store.get('cc_notes', []).length);
}

function renderBlind() {
  const body = document.getElementById('blindBody');
  if (!body) return;
  const list = Store.get('cc_daily', []);
  if (!list.length) {
    body.innerHTML = `<div class="blind-emoji">🎁</div>
      <div><div class="blind-title-txt">盲盒还是空的</div>
      <div class="blind-date">先去「日常」写一条，这里就会随机翻出我们的回忆啦</div></div>`;
    return;
  }
  showRandomMemory();
}

/* ---------- 约会灵感抽签（v1.3.3） ---------- */
function spinIdea() {
  const body = document.getElementById('rlBody');
  if (!body) return;
  const it = CC_IDEAS[Math.floor(Math.random() * CC_IDEAS.length)];
  body.classList.add('has');
  body.innerHTML = `<span class="rl-emoji">${it[0]}</span><span class="rl-text">${esc(it[1])}</span>`;
}

function showRandomMemory() {  const body = document.getElementById('blindBody');
  if (!body) return;
  const list = Store.get('cc_daily', []);
  if (!list.length) { renderBlind(); return; }
  const r = list[Math.floor(Math.random() * list.length)];
  const full = r.text || '';
  const txt = full.slice(0, 70);
  body.innerHTML = `
    <div class="blind-emoji">${esc(r.emoji || '✨')}</div>
    <div>
      <div class="blind-title-txt">${esc(r.title)}</div>
      <div class="blind-date">${fmtDate(r.date)} · 相恋第 ${Math.max(1, loveDays(r.date))} 天${r.author ? ' · ' + esc(r.author) : ''}</div>
      ${txt ? `<div class="blind-text">${esc(txt)}${full.length > 70 ? '…' : ''}</div>` : ''}
    </div>`;
}

/* ---------- 日常记录 ---------- */
let dailyFilterYM = 'all';
let dailyKeyword = '';
let dailyFilterTag = 'all';        // v1.6.9：按标签筛选

function renderDaily() {
  const list = Store.get('cc_daily', []);
  // 统计
  const nowYM = todayStr().slice(0, 7);
  document.getElementById('statMonth').textContent = list.filter(r => r.date.startsWith(nowYM)).length;
  document.getElementById('statTotal').textContent = list.length;

  // 年月筛选 chips
  const yms = [...new Set(list.map(r => r.date.slice(0, 7)))].sort().reverse();
  // 如果选中的月份已经没记录了（比如被删光了）→ 自动回退到"全部"
  if (dailyFilterYM !== 'all' && !yms.includes(dailyFilterYM)) dailyFilterYM = 'all';
  const fBox = document.getElementById('dailyFilter');
  fBox.innerHTML = `<button class="chip ${dailyFilterYM==='all'?'active':''}" data-ym="all">全部</button>` +
    yms.map(ym => `<button class="chip ${dailyFilterYM===ym?'active':''}" data-ym="${ym}">${ym.split('-')[0]}年${+ym.split('-')[1]}月</button>`).join('');
  fBox.querySelectorAll('.chip').forEach(c => c.onclick = () => { dailyFilterYM = c.dataset.ym; renderDaily(); });

  // 🏷 标签筛选（v1.6.9）
  const tagCount = {};
  list.forEach(r => (r.tags || []).forEach(t => { tagCount[t] = (tagCount[t] || 0) + 1; }));
  const tagNames = Object.keys(tagCount).sort((a, b) => tagCount[b] - tagCount[a]);
  if (dailyFilterTag !== 'all' && !tagNames.includes(dailyFilterTag)) dailyFilterTag = 'all';
  const tagBox = document.getElementById('dailyTags');
  if (tagBox) {
    tagBox.hidden = tagNames.length === 0;
    tagBox.innerHTML = tagNames.length
      ? `<button class="chip ${dailyFilterTag === 'all' ? 'active' : ''}" data-tag="all">全部标签</button>` +
        tagNames.map(t => `<button class="chip ${dailyFilterTag === t ? 'active' : ''}" data-tag="${escAttr(t)}">#${esc(t)} ${tagCount[t]}</button>`).join('')
      : '';
    tagBox.querySelectorAll('.chip').forEach(c => c.onclick = () => { dailyFilterTag = c.dataset.tag; renderDaily(); });
  }

  const kw = dailyKeyword.toLowerCase();
  const show = (dailyFilterYM === 'all' ? list : list.filter(r => r.date.startsWith(dailyFilterYM)))
    .filter(r => dailyFilterTag === 'all' || (r.tags || []).includes(dailyFilterTag))
    .filter(r => !kw || [r.title, r.text, r.place, r.date, (r.tags || []).join(' ')].join(' ').toLowerCase().includes(kw))
    .sort((a, b) => b.date.localeCompare(a.date));

  const tl = document.getElementById('dailyTimeline');
  let idx = 0;
  tl.innerHTML = show.map(r => {
    const [y, m, d] = r.date.split('-');
    return `
    <div class="tl-item reveal" style="--i:${idx++ % 8}">
      <div class="tl-date"><div class="tl-day">${+d}</div><div class="tl-ym">${y}年${+m}月</div></div>
      <div class="tl-card card">
        <div class="tl-head">
          <span class="tl-emoji">${esc(r.emoji || '✨')}</span>
          <span class="tl-title">${esc(r.title)}</span>
          ${r.author ? `<span class="tl-author${authorIsMe(r.author) ? ' me' : ''}" title="${esc(r.author)}">${esc(authorLabel(r.author))}</span>` : ''}
          ${r.place ? `<span class="tl-place">📍 ${esc(r.place)}</span>` : ''}
        ${(r.tags || []).length ? `<span class="tl-tags">${(r.tags || []).map(t => '#' + esc(t)).join(' ')}</span>` : ''}
        </div>
        ${r.text ? `<p class="tl-text">${esc(r.text).replace(/\n/g, '<br>')}</p>` : ''}
        ${r.img ? `<img class="tl-img" src="${escAttr(r.img)}" alt="${esc(r.title)}" loading="lazy" decoding="async" data-lb="${esc(r.title)} - ${fmtDate(r.date)}">` : ''}
        ${r.vid ? `<video class="tl-vid" src="${escAttr(r.vid)}" controls preload="metadata" playsinline></video>` : ''}
        <div class="tl-foot">
          <span class="tl-daynum">相恋第 ${Math.max(1, loveDays(r.date))} 天</span>
          <button class="tl-like${(r.likes || []).includes(meCode()) && meCode() ? ' on' : ''}" onclick="toggleLike('${escAttr(r.id)}', this)" aria-label="点赞" aria-pressed="${(r.likes || []).includes(meCode()) ? 'true' : 'false'}" title="${escAttr((r.likes || []).length ? (r.likes || []).map(x => codeName(x)).filter(Boolean).join('、') + ' 点了心' : '给这条点个心')}">
            ${(r.likes || []).length ? '❤️ ' + (r.likes || []).length : '🤍'}
          </button>
          <span class="tl-ops">
            <button class="tl-op" onclick="editDaily('${escAttr(r.id)}')">编辑</button>
            <button class="tl-op" onclick="delRecord('cc_daily','${escAttr(r.id)}')">删除</button>
          </span>
        </div>
      </div>
    </div>`;
  }).join('');
  document.getElementById('dailyEmpty').hidden = show.length > 0;
  renderMoodCalendar();
}

/* ---------- 心情日历（v1.1.1） ---------- */
let moodYM = todayStr().slice(0, 7);
const MOOD_EMOJIS = ['🥰', '😊', '😌', '😢', '😤', '🤒', '🥳', '😴'];

function renderMoodCalendar() {
  const grid = document.getElementById('moodGrid');
  if (!grid) return;
  const [y, m] = moodYM.split('-').map(Number);
  document.getElementById('moodYM').textContent = `${y} 年 ${m} 月`;
  const moods = Store.get('cc_moods', {});
  const firstWd = new Date(y, m - 1, 1).getDay();
  const daysInMonth = new Date(y, m, 0).getDate();
  const today = todayStr();

  let html = ['日', '一', '二', '三', '四', '五', '六'].map(w => `<span class="mood-wd">${w}</span>`).join('');
  for (let i = 0; i < firstWd; i++) html += `<span class="mood-pad"></span>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${moodYM}-${String(d).padStart(2, '0')}`;
    const em = moods[date] || '';
    const cls = ['mood-cell'];
    if (date === today) cls.push('mood-today');
    if (date > today) cls.push('mood-future');
    html += `<button class="${cls.join(' ')}" data-d="${escAttr(date)}"><span class="mood-d">${d}</span>${em ? `<span class="mood-e">${em}</span>` : ''}</button>`;
  }
  grid.innerHTML = html;
  grid.querySelectorAll('.mood-cell').forEach(b => b.onclick = () => openMoodPicker(b.dataset.d));

  const cnt = Object.keys(moods).filter(k => k.startsWith(moodYM)).length;
  document.getElementById('moodTip').textContent = cnt
    ? `这个月记了 ${cnt} 天的心情 ♡`
    : '点一下日期，记录那天的心情';
}

function shiftMoodMonth(delta) {
  const [y, m] = moodYM.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  moodYM = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  renderMoodCalendar();
}

function openMoodPicker(date) {
  if (date > todayStr()) { toast('还没到那天呢 ~'); return; }
  const moods = Store.get('cc_moods', {});
  const cur = moods[date] || '';
  modalState.mood = cur || null;
  openModal('记录心情 · ' + fmtDate(date), `
    <div class="f-field"><label class="f-label">那天的心情是</label>
      <div class="f-emoji-row" id="f_moods">
        ${MOOD_EMOJIS.map(e => `<button class="f-emoji ${cur === e ? 'on' : ''}" data-e="${e}">${e}</button>`).join('')}
      </div></div>
    <p class="mood-clear">再点一次已选的表情 = 清除这一天的心情</p>
  `, () => {
    const arr = Store.get('cc_moods', {});
    if (modalState.mood) arr[date] = modalState.mood; else delete arr[date];
    if (!safeStoreSet('cc_moods', arr)) return false;
    Sync.push('cc_moods', arr);
    renderMoodCalendar();
    toast(modalState.mood ? '心情记下啦 ♡' : '心情已经清掉啦');
    return true;
  });
  document.querySelectorAll('#f_moods .f-emoji').forEach(b => b.onclick = () => {
    modalState.mood = (modalState.mood === b.dataset.e) ? null : b.dataset.e;
    document.querySelectorAll('#f_moods .f-emoji').forEach(x =>
      x.classList.toggle('on', x.dataset.e === modalState.mood));
  });
}

/* 🏷 标签：输入框下面的一排「常用标签」快捷按钮（v1.6.9） */
function tagSuggestHTML() {
  const all = [];
  (Store.get('cc_daily', []) || []).forEach(x => (x.tags || []).forEach(t => { if (!all.includes(t)) all.push(t); }));
  if (!all.length) return '';
  return `<div class="f-tag-sug">${all.slice(0, 8).map(t =>
    `<button type="button" class="f-tag-btn" data-t="${escAttr(t)}">#${esc(t)}</button>`).join('')}</div>`;
}

function bindTagSuggest() {
  document.querySelectorAll('.f-tag-btn').forEach(b => b.onclick = () => {
    const inp = document.getElementById('f_tags');
    if (!inp) return;
    const cur = (inp.value || '').split(/[\s,，]+/).filter(Boolean);
    if (!cur.includes(b.dataset.t)) cur.push(b.dataset.t);
    inp.value = cur.slice(0, 6).join(' ');
  });
}

/* 通用：本地写入的配额兜底（localStorage 满 / crypto 不可用） */
function safeStoreSet(key, val) {
  try {
    Store.set(key, val);
    return true;
  } catch {
    toast('本地存储满了，删几条带照片的旧记录吧 ˃̣̣̥᷄⌓˂̣̣̥᷅');
    return false;
  }
}

/* 日常：添加/编辑弹窗 */
function openDailyModal(id = null) {
  const r = id ? Store.get('cc_daily', []).find(x => x.id === id) : null;
  const emojis = ['✨','🎡','🍜','🎬','🌊','🎂','🧋','🌸','🎮','✈️','🛍️','⚽','🍰','🐼'];
  openModal(r ? '编辑记录' : '添加记录 ✏️', `
    <div class="f-field"><label class="f-label">日期</label>
      <input class="f-input" id="f_date" type="date" value="${escAttr(r ? r.date : todayStr())}"></div>
    <div class="f-field"><label class="f-label">今天的心情/主题</label>
      <div class="f-emoji-row" id="f_emojis">
        ${emojis.map(e => `<button class="f-emoji ${(r?r.emoji:'✨')===e?'on':''}" data-e="${e}">${e}</button>`).join('')}
      </div></div>
    <div class="f-field"><label class="f-label">谁写的 ✍️</label>
      <div class="f-emoji-row" id="f_authors">
        ${[CC.BOY.name, CC.GIRL.name, '我们'].map(a => `<button class="f-chip ${((r && r.author) || (meCode() ? meName() : '我们'))===a?'on':''}" data-a="${a}">${a}</button>`).join('')}
      </div></div>
    <div class="f-field"><label class="f-label">标题</label>
      <input class="f-input" id="f_title" maxlength="30" placeholder="比如：好天气春游" value="${r ? escAttr(r.title) : ''}"></div>
    <div class="f-field"><label class="f-label">📍 地点（可以不填）</label>
      <input class="f-input" id="f_place" maxlength="20" placeholder="比如：武汉·江滩" value="${r ? escAttr(r.place || '') : ''}"></div>
    <div class="f-field"><label class="f-label">🏷 标签（空格分隔，最多 6 个）</label>
      <input class="f-input" id="f_tags" maxlength="60" placeholder="比如：旅行 美食 第一次" value="${r && r.tags ? escAttr(r.tags.join(' ')) : ''}">
      ${tagSuggestHTML()}
    </div>
    <div class="f-field"><label class="f-label">写点什么</label>
      <textarea class="f-textarea" id="f_text" maxlength="600" placeholder="今天发生了什么开心的事呀…">${r ? esc(r.text || '') : ''}</textarea></div>
    <div class="f-field"><label class="f-label">配一张照片 / 一段视频（可以不填）</label>
      <label class="f-img-btn" for="f_img">📷 选照片 / 视频<input id="f_img" type="file" accept="image/*,video/*" hidden></label>
      <img id="f_preview" class="f-preview" ${r && r.img ? `src="${escAttr(r.img)}"` : 'hidden'}>
      <div class="f-vid-tip" id="f_vid_tip" ${r && r.vid ? '' : 'hidden'}>${r && r.vid ? '🎬 这段记录已带视频' : ''}</div>
    </div>
  `, async () => {
    const words = document.getElementById('f_text').value.trim();
    const title = document.getElementById('f_title').value.trim() ||
      Array.from(words.split('\n')[0]).slice(0, 20).join('') ||
      (modalState.img || modalState.vidFile || (r && r.vid) ? '今天的瞬间' : '');
    if (!title) { toast('写一句话，或者选一张照片吧'); return false; }
    const rec = {
      ...(r || {}), id: r ? r.id : uid(),
      date: document.getElementById('f_date').value || todayStr(),
      emoji: modalState.emoji || '✨',
      author: modalState.author || '我们',
      title, place: document.getElementById('f_place').value.trim(),
      text: document.getElementById('f_text').value.trim(),
      img: modalState.img || (r ? r.img : null),
      vid: (r && r.vid) || null,
      tags: (document.getElementById('f_tags').value || '')
        .split(/[\s,，]+/).map(s => s.replace(/^#/, '').trim()).filter(Boolean).slice(0, 6),
    };
    /* v1.3.9：新照片先试着传云端 Storage（省 localStorage）；
       传不上去（桶没建）就继续用 base64 内嵌 */
    if (rec.img && rec.img.startsWith('data:') && Sync.enabled()) {
      toast('照片上传中…');
      const url = await Sync.uploadPhoto(rec.img);
      if (url) rec.img = url;
    }
    /* v1.5.4：视频 → 必须传 Storage，得到 URL */
    if (modalState.vidFile && Sync.enabled()) {
      toast('视频上传中…（别关页面）');
      const url = await Sync.uploadFile(modalState.vidFile);
      if (!url) { toast('视频上传失败了，可以删掉视频先保存文字'); return false; }
      rec.vid = url;
    }
    const arr = Store.get('cc_daily', []);
    const i = arr.findIndex(x => x.id === rec.id);
    if (i >= 0) arr[i] = rec; else arr.unshift(rec);
    if (!safeStoreSet('cc_daily', arr)) return false;
    Sync.push('cc_daily', arr);
    const current = document.querySelector('.page.active').id.slice(5);
    if (current === 'daily') {
      if (!r) { dailyKeyword = ''; dailyFilterYM = dailyFilterTag = 'all'; document.getElementById('dailySearch').value = ''; }
      renderDaily();
    } else if (current === 'home' || current === 'memories') render(current);
    toast(r ? '改好啦 ♡' : '记录成功 ♡');
    return true;
  });
  modalState.emoji = r ? (r.emoji || '✨') : '✨';
  modalState.img = r && r.img ? r.img : null;
  modalState.vidFile = null;
  modalState.author = r ? (r.author || '我们') : (meCode() ? meName() : '我们');
  document.querySelectorAll('#f_authors .f-chip').forEach(b => b.onclick = () => {
    document.querySelectorAll('#f_authors .f-chip').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    modalState.author = b.dataset.a;
  });
  bindEmojiPicker();
  bindImgPicker();
  bindTagSuggest();
  if (!r) Lake.compactEditor();
}
function editDaily(id) { openDailyModal(id); }

/* 照片库 = 日常记录里所有带图/带视频记录的映射（v1.5.4） */
function allPhotos() {
  return Store.get('cc_daily', [])
    .filter(r => r.img || r.vid)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(r => ({
      id: r.id,
      src: r.img || '', vid: r.vid || '',
      cap: `${esc(r.emoji || '✨')} ${r.title} · ${fmtDate(r.date)}`,
      date: r.date,
    }));
}

/* ---------- 纪念日 ---------- */
function renderAnniv() {
  const d = daysUntil(firstAnnivDate());
  const mainLabel = document.querySelector('#annivMain .ab-label');
  const mainDateEl = document.querySelector('#annivMain .ab-date');
  if (mainDateEl) mainDateEl.textContent = fmtDate(firstAnnivDate());
  if (d === null) {
    // 一周年已过：改文案庆祝
    document.getElementById('annivDays').textContent = '🎉';
    document.querySelector('.ab-count').classList.add('past');   /* v2.1.2：🎉 时不显示 CSS ::after 的「天」 */
    mainLabel.textContent = '我们的一周年 · 已经过啦';
    document.querySelector('#annivMain .ab-note').textContent = '一周年快乐！接下来还有 10 周年等着我们 ♡';
  } else {
    document.getElementById('annivDays').textContent = d;
    document.querySelector('.ab-count').classList.remove('past');
    mainLabel.textContent = '我们的一周年';
  }
  const box = document.getElementById('annivList');
  let idx = 0;
  box.innerHTML = annivList().map(a => {
    const remain = daysUntil(a.date);
    const passed = remain === null;
    return `
    <div class="anniv-item card reveal" style="--i:${idx++ % 8}">
      <div class="ai-top">
        <div class="ai-emoji">${esc(a.emoji)}</div>
        <div>
          <div class="ai-name">${esc(a.name)}</div>
          <div class="ai-when">${fmtDate(a.date)}</div>
        </div>
      </div>
      <div class="ai-count ${passed ? 'ai-passed' : ''}">
        ${passed ? `已经过啦 <b>✓</b>` : `还有 <b>${remain}</b> 天`}
      </div>
      <div class="ai-note">${esc(a.note || '')}</div>
      ${a.kind === 'custom' ? `
      <div class="ai-since">始于 ${fmtDate(a.orig)} · 每年都过 ♡</div>
      <div class="ai-ops">
        <button class="tl-op" onclick="editCustomAnniv('${escAttr(a.cid)}')">编辑</button>
        <button class="tl-op" onclick="delRecord('cc_anniv','${escAttr(a.cid)}')">删除</button>
      </div>` : ''}
    </div>`;
  }).join('');
}

/* 自定义纪念日（v1.3.1） */
function openCustomAnnivModal(id = null) {
  const list = Store.get('cc_anniv', []);
  const c = id ? list.find(x => x.id === id) : null;
  const emojis = ['💞', '🎢', '✈️', '🍜', '🎂', '🌸', '🎬', '🏝️'];
  modalState.annivEmoji = c ? (c.emoji || '💞') : '💞';
  openModal(c ? '编辑纪念日' : '添加我们的纪念日 ✨', `
    <div class="f-field"><label class="f-label">纪念日名字</label>
      <input class="f-input" id="f_title" maxlength="20" placeholder="比如：第一次见面" value="${c ? escAttr(c.name) : ''}"></div>
    <div class="f-field"><label class="f-label">那天的日期</label>
      <input class="f-input" id="f_date" type="date" value="${escAttr(c ? c.date : '')}" max="${todayStr()}"></div>
    <div class="f-field"><label class="f-label">配个表情</label>
      <div class="f-emoji-row" id="f_an_emojis">
        ${emojis.map(e => `<button class="f-emoji ${modalState.annivEmoji === e ? 'on' : ''}" data-e="${e}">${e}</button>`).join('')}
      </div></div>
    <div class="f-field"><label class="f-label">一句话（可以不填）</label>
      <input class="f-input" id="f_note" maxlength="30" placeholder="比如：那天下着小雨" value="${c ? escAttr(c.note || '') : ''}"></div>
  `, () => {
    const name = document.getElementById('f_title').value.trim();
    const date = document.getElementById('f_date').value;
    if (!name) { toast('给它起个名字吧 ˙ᗜ˙'); return false; }
    if (!date) { toast('选一个日期呀'); return false; }
    const rec = {
      id: c ? c.id : uid(),
      name, date,
      emoji: modalState.annivEmoji || '💞',
      note: document.getElementById('f_note').value.trim(),
    };
    const arr = Store.get('cc_anniv', []);
    const i = arr.findIndex(x => x.id === rec.id);
    if (i >= 0) arr[i] = rec; else arr.push(rec);
    if (!safeStoreSet('cc_anniv', arr)) return false;
    Sync.push('cc_anniv', arr);
    renderAnniv();
    toast(c ? '改好啦 ♡' : '纪念日记下啦 ♡');
    return true;
  });
  document.querySelectorAll('#f_an_emojis .f-emoji').forEach(b => b.onclick = () => {
    document.querySelectorAll('#f_an_emojis .f-emoji').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    modalState.annivEmoji = b.dataset.e;
  });
}
function editCustomAnniv(id) { openCustomAnnivModal(id); }

/* ---------- 心愿清单 ---------- */
let wishFilter = 'all';

function renderWishes() {
  const list = Store.get('cc_wishes', []);
  document.getElementById('wishAll').textContent  = list.length;
  document.getElementById('wishOpen').textContent = list.filter(w => !w.done).length;
  document.getElementById('wishDone').textContent = list.filter(w => w.done).length;

  document.querySelectorAll('#wishFilter .chip').forEach(c =>
    c.classList.toggle('active', c.dataset.f === wishFilter));

  const show = list.filter(w =>
    wishFilter === 'all' ? true : wishFilter === 'done' ? w.done : !w.done)
    .sort((a, b) => (a.done - b.done) || b.created.localeCompare(a.created));

  let idx = 0;
  document.getElementById('wishList').innerHTML = show.map(w => `
    <div class="wish-item card reveal ${w.done ? 'done' : ''}" style="--i:${idx++ % 8}">
      <button class="wish-check" onclick="toggleWish('${escAttr(w.id)}')" aria-pressed="${w.done ? 'true' : 'false'}" title="${w.done ? '点一下标记为未完成' : '实现啦？点一下！'}">${w.done ? '✓' : ''}</button>
      <div class="wish-body">
        <div class="wish-title">${esc(w.title)}</div>
        ${w.note ? `<div class="wish-note">${esc(w.note)}</div>` : ''}
        <div class="wish-date">许愿于 ${fmtDate(w.created)}${w.done && w.doneAt ? ` · 实现于 ${fmtDate(w.doneAt)} 🎉` : ''}${w.claim ? ` · 🎁 ${esc(codeName(w.claim))} 认领了` : ''}</div>
      </div>
      <span class="wish-ops">
        ${!w.done ? `<button class="tl-op" onclick="claimWish('${escAttr(w.id)}')">${meCode() && w.claim === meCode() ? '✅ 已认领' : '🎁 我来实现'}</button>` : ''}
        <button class="tl-op" onclick="editWish('${escAttr(w.id)}')">编辑</button>
        <button class="tl-op" onclick="delRecord('cc_wishes','${escAttr(w.id)}')">删除</button>
      </span>
    </div>`).join('') ||
    `<div class="empty"><p>这里空空的，许一个心愿吧 ✨</p></div>`;
}

function toggleWish(id) {
  const list = Store.get('cc_wishes', []);
  const w = list.find(x => x.id === id);
  if (!w) return;
  w.done = !w.done;
  w.doneAt = w.done ? todayStr() : null;
  if (!safeStoreSet('cc_wishes', list)) return;
  Sync.push('cc_wishes', list);
  if (w.done) { toast('恭喜！又实现一个心愿 🎉'); celebrate(30); }
  renderWishes();
}

function openWishModal(id = null) {
  const w = id ? Store.get('cc_wishes', []).find(x => x.id === id) : null;
  openModal(w ? '编辑心愿' : '许一个新心愿 🌠', `
    <div class="f-field"><label class="f-label">心愿</label>
      <input class="f-input" id="f_title" maxlength="40" placeholder="比如：一起去看一次海边日出" value="${w ? escAttr(w.title) : ''}"></div>
    <div class="f-field"><label class="f-label">补充小期待（可以不填）</label>
      <textarea class="f-textarea" id="f_text" maxlength="300" placeholder="想怎么实现、想和谁、想吃啥…">${w ? esc(w.note || '') : ''}</textarea></div>
  `, () => {
    const title = document.getElementById('f_title').value.trim();
    if (!title) { toast('先写下心愿本身呀 ˙ᗜ˙'); return false; }
    const note = document.getElementById('f_text').value.trim();
    const list = Store.get('cc_wishes', []);
    if (w) {
      w.title = title; w.note = note;
      const i = list.findIndex(x => x.id === w.id); list[i] = w;
    } else {
      list.push({ id: uid(), title, note, done: false, created: todayStr() });
    }
    if (!safeStoreSet('cc_wishes', list)) return false;
    Sync.push('cc_wishes', list);
    renderWishes();
    toast(w ? '改好啦 ♡' : '心愿已挂上星空 ✨');
    return true;
  });
}
function editWish(id) { openWishModal(id); }

/* ---------- 回忆相册 ---------- */
function renderMemories() {
  const photos = allPhotos();
  const grid = document.getElementById('memGrid');
  document.getElementById('memEmpty').hidden = photos.length > 0;
  const mc = document.getElementById('memCount');
  const nVid = photos.filter(p => p.vid).length;
  if (mc) {
    mc.innerHTML = photos.length
      ? `一共 <b>${photos.length}</b> 张${nVid ? `（含 ${nVid} 段视频）` : ''}，都是我们的小美好 ♡`
      : '';
  }
  // 按月份分组（v1.5.4）
  const groups = [];
  photos.forEach((p, i) => {
    const ym = (p.date || '').slice(0, 7) || '未知';
    let g = groups.find(x => x.ym === ym);
    if (!g) { g = { ym, list: [] }; groups.push(g); }
    g.list.push(Object.assign({ i }, p));
  });
  const ymLabel = ym => {
    const [y, m] = ym.split('-');
    return (y && m) ? `${y} 年 ${+m} 月` : ym;
  };
  let idx = 0;
  grid.innerHTML = groups.map(g => `
    <div class="mem-month"><span>${esc(ymLabel(g.ym))}</span><em>${g.list.length} ${g.list.some(x => x.vid) ? '个' : '张'}</em></div>
    <div class="mem-grid-inner">
      ${g.list.map(p => `
        <div class="mem-item reveal${p.vid ? ' mem-video' : ''}" data-i="${p.i}" style="--i:${idx++ % 8}">
          ${p.vid
            ? `<video src="${escAttr(p.vid)}" preload="metadata" muted playsinline></video><span class="mem-play">▶</span>`
            : `<img src="${escAttr(p.src)}" alt="${escAttr(p.cap)}" loading="lazy" decoding="async">`}
          <div class="mem-cap">${esc(p.cap)}</div>
        </div>`).join('')}
    </div>`).join('');
  grid.querySelectorAll('.mem-item').forEach(el => {
    const i = +el.dataset.i;
    if (memSelecting && memSel.has(i)) el.classList.add('sel');
    el.onclick = () => {
      if (memSelecting) {
        if (memSel.has(i)) memSel.delete(i); else memSel.add(i);
        el.classList.toggle('sel', memSel.has(i));
        updateMemBar();
      } else {
        openLightbox(i);
      }
    };
  });
  updateMemBar();
}

/* ---------- 时光胶囊（v1.1.0） ---------- */
function renderCapsules() {
  const list = Store.get('cc_capsules', []).slice().sort((a, b) => a.unlock.localeCompare(b.unlock));
  const box = document.getElementById('capList');
  const today = todayStr();
  let idx = 0;
  box.innerHTML = list.map(c => {
    const open = c.unlock <= today;
    const left = daysUntil(c.unlock);
    return `
    <div class="cap-item card ${open ? 'cap-open' : 'cap-locked'} reveal" style="--i:${idx++ % 8}">
      <div class="cap-head">
        <span class="cap-emoji">${open ? '💌' : '🔒'}</span>
        <span class="cap-title">${esc(c.title)}</span>
        <span class="cap-author">${esc(c.author || '我们')}</span>
      </div>
      <div class="cap-text">${open ? esc(c.text || '').replace(/\n/g, '<br>') : '封存中… 到了那一天才能拆开这封信 ✉️'}</div>
      <div class="cap-foot">
        <span class="cap-when">${open ? '已可拆阅 · ' + fmtDate(c.unlock) : '还有 ' + (left === null ? '—' : left) + ' 天可拆 · ' + fmtDate(c.unlock)}</span>
        <span class="tl-ops">
          <button class="tl-op" onclick="editCapsule('${escAttr(c.id)}')">编辑</button>
          <button class="tl-op" onclick="delRecord('cc_capsules','${escAttr(c.id)}')">删除</button>
        </span>
      </div>
    </div>`;
  }).join('');
  document.getElementById('capEmpty').hidden = list.length > 0;
}

function openCapsuleModal(id = null) {
  const c = id ? Store.get('cc_capsules', []).find(x => x.id === id) : null;
  const authors = [CC.BOY.name, CC.GIRL.name, '我们'];
  openModal(c ? '编辑胶囊' : '写一封给未来 ⏳', `
    <div class="f-field"><label class="f-label">标题</label>
      <input class="f-input" id="f_title" maxlength="30" placeholder="比如：写给一年后的我们" value="${c ? escAttr(c.title) : ''}"></div>
    <div class="f-field"><label class="f-label">写给谁</label>
      <div class="f-emoji-row" id="f_cap_authors">
        ${authors.map(a => `<button class="f-chip ${((c && c.author) || '我们')===a?'on':''}" data-a="${a}">${a}</button>`).join('')}
      </div></div>
    <div class="f-field"><label class="f-label">想说的话（到日子才能看到）</label>
      <textarea class="f-textarea" id="f_text" maxlength="2000" placeholder="写下想对未来的我们说…">${c ? esc(c.text || '') : ''}</textarea></div>
    <div class="f-field"><label class="f-label">哪一天才能拆开？</label>
      <input class="f-input" id="f_unlock" type="date" value="${escAttr(c ? c.unlock : '')}" min="${todayStr()}"></div>
  `, () => {
    const title = document.getElementById('f_title').value.trim();
    const text = document.getElementById('f_text').value.trim();
    const unlock = document.getElementById('f_unlock').value;
    if (!title) { toast('给这封信起个标题吧 ˙ᗜ˙'); return false; }
    if (!text) { toast('写点什么呀，未来的我们会看到的 ♡'); return false; }
    if (!unlock) { toast('选一个拆开的日子'); return false; }
    const rec = {
      id: c ? c.id : uid(),
      title, text, unlock,
      author: capModalAuthor || '我们',
      created: c ? c.created : todayStr(),
    };
    const arr = Store.get('cc_capsules', []);
    const i = arr.findIndex(x => x.id === rec.id);
    if (i >= 0) arr[i] = rec; else arr.unshift(rec);
    if (!safeStoreSet('cc_capsules', arr)) return false;
    Sync.push('cc_capsules', arr);
    renderCapsules();
    toast(c ? '改好啦 ♡' : '胶囊已封存 ⏳ 到日子再来拆');
    return true;
  });
  capModalAuthor = c ? (c.author || '我们') : '我们';
  document.querySelectorAll('#f_cap_authors .f-chip').forEach(b => b.onclick = () => {
    document.querySelectorAll('#f_cap_authors .f-chip').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    capModalAuthor = b.dataset.a;
  });
}
let capModalAuthor = '我们';
function editCapsule(id) { openCapsuleModal(id); }

/* ---------- 悄悄话（v1.1.2） ---------- */
function renderNotes() {
  let list = Store.get('cc_notes', []) || [];
  /* 已读回执（v1.8.0）：写给我（或我们）的悄悄话，我看见了就标「已读」 */
  if (meCode()) {
    let ch = false;
    list.forEach(n => {
      if (!n.read && (n.to === meName() || n.to === '我们')) { n.read = todayStr(); ch = true; }
    });
    if (ch) { Store.set('cc_notes', list); Sync.push('cc_notes', list); }
  }
  list = list.slice().sort((a, b) => (b.created || '').localeCompare(a.created || ''));
  const box = document.getElementById('noteList');
  let idx = 0;
  box.innerHTML = list.map(n => `
    <div class="note-item reveal" style="--i:${idx++ % 8}">
      <div class="note-text">${esc(n.text || '').replace(/\n/g, '<br>')}</div>
      <div class="note-foot">
        <span class="note-from">${esc(n.from || '我')}<span class="note-arrow">→</span>${esc(n.to || 'TA')}</span>
        <span class="note-date">${esc(n.created || '')}</span>
        ${n.read ? '<span class="note-read" title="对方已经看到这句悄悄话了">已读</span>' : ''}
        <span class="tl-ops">
          <button class="tl-op" onclick="editNote('${escAttr(n.id)}')">编辑</button>
          <button class="tl-op" onclick="delRecord('cc_notes','${escAttr(n.id)}')">删除</button>
        </span>
      </div>
    </div>`).join('');
  document.getElementById('noteEmpty').hidden = list.length > 0;
  markSeen('notes');
  renderVoice();
}

function openNoteModal(id = null) {
  const n = id ? Store.get('cc_notes', []).find(x => x.id === id) : null;
  const people = [CC.BOY.name, CC.GIRL.name];
  modalState.noteFrom = n ? n.from : (meCode() ? meName() : CC.BOY.name);
  modalState.noteTo = n ? n.to : (meCode() ? otherName() : CC.GIRL.name);
  openModal(n ? '修改悄悄话' : '写一句悄悄话 💌', `
    <div class="f-field"><label class="f-label">从</label>
      <div class="f-emoji-row" id="f_from">
        ${people.map(p => `<button class="f-chip ${modalState.noteFrom === p ? 'on' : ''}" data-p="${p}">${p}</button>`).join('')}
      </div></div>
    <div class="f-field"><label class="f-label">给</label>
      <div class="f-emoji-row" id="f_to">
        ${people.map(p => `<button class="f-chip ${modalState.noteTo === p ? 'on' : ''}" data-p="${p}">${p}</button>`).join('')}
      </div></div>
    <div class="f-field"><label class="f-label">想说的话</label>
      <textarea class="f-textarea" id="f_text" maxlength="300" placeholder="今天想对你说…">${n ? esc(n.text || '') : ''}</textarea></div>
  `, () => {
    const text = document.getElementById('f_text').value.trim();
    if (!text) { toast('写一句吧 ˙ᗜ˙'); return false; }
    const rec = {
      id: n ? n.id : uid(),
      from: modalState.noteFrom, to: modalState.noteTo,
      text, created: n ? n.created : todayStr(),
    };
    const arr = Store.get('cc_notes', []);
    const i = arr.findIndex(x => x.id === rec.id);
    if (i >= 0) arr[i] = rec; else arr.unshift(rec);
    if (!safeStoreSet('cc_notes', arr)) return false;
    Sync.push('cc_notes', arr);
    renderNotes();
    toast(n ? '改好啦 ♡' : '悄悄话已贴上 ♡');
    return true;
  });
  const bindPicker = (sel, key) => document.querySelectorAll(sel + ' .f-chip').forEach(b => b.onclick = () => {
    document.querySelectorAll(sel + ' .f-chip').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    modalState[key] = b.dataset.p;
  });
  bindPicker('#f_from', 'noteFrom');
  bindPicker('#f_to', 'noteTo');
}
function editNote(id) { openNoteModal(id); }

/* ---------- 语音留言（v1.4.3） ---------- */
const voiceRec = { rec: null, stream: null, chunks: [], timer: null, dur: 0, data: null };

function renderVoice() {
  const list = Store.get('cc_voice', []) || [];
  const box = document.getElementById('voiceList');
  if (!box) return;
  if (!list.length) {
    box.innerHTML = `<div class="empty" style="padding:12px 0"><p>还没有语音留言 —— 按「● 录一条」说句话吧 🎙</p></div>`;
    return;
  }
  box.innerHTML = list.map(v => {
    const peaks = (Array.isArray(v.peaks) && v.peaks.length) ? v.peaks : pseudoPeaks(v.id);
    return `
    <div class="voice-item">
      <div class="voice-wave" title="点一下跳到这个位置">
        ${peaks.map(p => `<i style="height:${Math.max(10, Math.round(p * 100))}%"></i>`).join('')}
      </div>
      <audio class="voice-audio" controls preload="metadata" src="${escAttr(v.src)}"></audio>
      <span class="voice-meta">${esc(v.who || '我们')} · ${esc(v.created || '')}${v.dur ? ' · ' + v.dur + '″' : ''}</span>
      <button class="tl-op" onclick="delVoice('${escAttr(v.id)}')">删除</button>
    </div>`;
  }).join('');

  // 点波形条 → 跳到对应进度
  box.querySelectorAll('.voice-wave').forEach(w => {
    w.onclick = e => {
      const item = w.closest('.voice-item');
      const au = item && item.querySelector('audio');
      if (!au || !isFinite(au.duration)) return;
      const r = w.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      try { au.currentTime = au.duration * ratio; au.play(); } catch (err) {}
    };
  });
}

/* 用 WebAudio 解码，算出真实波形（v1.6.8） */
async function computePeaks(dataUrl) {
  try {
    const buf = await (await fetch(dataUrl)).arrayBuffer();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ac = new AC();
    const ab = await ac.decodeAudioData(buf);
    const ch = ab.getChannelData(0);
    const N = 34;
    const step = Math.max(1, Math.floor(ch.length / N));
    const peaks = [];
    for (let i = 0; i < N; i++) {
      let m = 0;
      for (let j = i * step; j < (i + 1) * step; j += 16) {
        const v = Math.abs(ch[j] || 0);
        if (v > m) m = v;
      }
      peaks.push(Math.round(Math.min(1, m * 1.6) * 100) / 100);
    }
    try { ac.close(); } catch (e) {}
    return peaks;
  } catch (e) { return null; }
}

/* 没有真实波形的旧留言 → 用 id 生成一个稳定的假波形 */
function pseudoPeaks(id) {
  let h = 0;
  const s = String(id || 'x');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0xffff;
  const out = [];
  for (let i = 0; i < 34; i++) {
    h = (h * 1103515245 + 12345) & 0x7fffffff;
    out.push(0.25 + ((h >> 8) % 70) / 100);
  }
  return out;
}

function delVoice(id) {
  const it = (Store.get('cc_voice', []) || []).find(v => v.id === id);
  if (!confirm('删除这条语音留言吗？')) return;
  const list = (Store.get('cc_voice', []) || []).filter(v => v.id !== id);
  Store.set('cc_voice', list);
  Sync.push('cc_voice', list);
  renderVoice();
  toast('删掉啦');
}

function abortVoice() {
  clearInterval(voiceRec.timer);
  try { if (voiceRec.rec && voiceRec.rec.state !== 'inactive') voiceRec.rec.stop(); } catch (e) {}
  try { if (voiceRec.stream) voiceRec.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
}

function openVoiceModal() {
  if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined') {
    toast('这个浏览器不支持录音，换个 Chrome / Safari 试试');
    return;
  }
  modalState.voiceWho = '我们';
  voiceRec.data = null; voiceRec.dur = 0; voiceRec.chunks = []; voiceRec.peaks = null;

  openModal('🎙 录一条语音留言', `
    <div class="voice-rec">
      <p class="voice-modal-tip">最多 30 秒，录完可以试听</p>
      <div class="voice-time" id="voiceTime">0:00</div>
      <button class="btn btn-primary" id="voiceStartBtn">● 开始录音</button>
    </div>
    <div class="f-field" id="voicePreview" hidden>
      <label class="f-label">试听</label>
      <audio id="voiceAudio" controls style="width:100%"></audio>
    </div>
    <div class="f-field"><label class="f-label">谁说的</label>
      <div class="f-emoji-row" id="f_voice_who">
        ${[CC.BOY.name, CC.GIRL.name, '我们'].map(p => `<button class="f-chip ${p === '我们' ? 'on' : ''}" data-p="${p}">${p}</button>`).join('')}
      </div></div>
  `, async () => {
    if (!voiceRec.data) { toast('还没录音呢 ˙ᗜ˙'); return false; }
    let src = voiceRec.data;
    if (Sync.enabled()) { const url = await Sync.uploadPhoto(src); if (url) src = url; }
    const item = { id: uid(), who: modalState.voiceWho, created: todayStr(), dur: Math.round(voiceRec.dur), src, peaks: voiceRec.peaks || null };
    const list = Store.get('cc_voice', []) || [];
    list.unshift(item);
    if (!safeStoreSet('cc_voice', list)) return false;
    Sync.push('cc_voice', list);
    renderVoice();
    toast('语音留言记下啦 ♡');
    return true;
  });

  const whoBox = document.querySelectorAll('#f_voice_who .f-chip');
  whoBox.forEach(b => b.onclick = () => {
    whoBox.forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    modalState.voiceWho = b.dataset.p;
  });

  const btn = document.getElementById('voiceStartBtn');
  const timeEl = document.getElementById('voiceTime');

  async function startRec() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceRec.stream = stream;
      voiceRec.chunks = [];
      voiceRec.dur = 0;
      const rec = new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
      voiceRec.rec = rec;
      rec.ondataavailable = e => { if (e.data && e.data.size) voiceRec.chunks.push(e.data); };
      rec.onstop = finishRec;
      rec.start();
      btn.textContent = '■ 停止';
      btn.onclick = () => { try { rec.stop(); } catch (e) {} };
      voiceRec.timer = setInterval(() => {
        voiceRec.dur += 0.2;
        timeEl.textContent = '0:' + String(Math.floor(voiceRec.dur)).padStart(2, '0');
        if (voiceRec.dur >= 30) { try { rec.stop(); } catch (e) {} }
      }, 200);
    } catch (e) {
      toast(e && e.name === 'NotAllowedError' ? '需要允许麦克风权限才能录音' : '麦克风打不开，换个浏览器试试');
    }
  }

  function finishRec() {
    clearInterval(voiceRec.timer);
    try { if (voiceRec.stream) voiceRec.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
    const blob = new Blob(voiceRec.chunks, { type: 'audio/webm' });
    if (!blob.size) { toast('没录到声音，再试一次'); return; }
    const fr = new FileReader();
    fr.onload = () => {
      voiceRec.data = fr.result;
      computePeaks(fr.result).then(p => { if (p) voiceRec.peaks = p; });
      const pv = document.getElementById('voicePreview');
      const au = document.getElementById('voiceAudio');
      if (au) au.src = fr.result;
      if (pv) pv.hidden = false;
      btn.textContent = '● 重录';
      btn.onclick = startRec;
    };
    fr.readAsDataURL(blob);
  }

  btn.onclick = startRec;

  // 关弹窗时把麦克风关掉
  ['modalCancel', 'modalClose'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', abortVoice, { once: true });
  });
}

/* ---------- 默契小考（v1.4.0） ---------- */
function renderQuiz() {
  const ans = Store.get('cc_qa', {}) || {};
  const box = document.getElementById('quizList');
  if (!box) return;
  const done = CC_QA.filter((_, i) => ans[i] && ans[i].cc && ans[i].girl).length;
  document.getElementById('quizStat').textContent = `已对答案 ${done} / ${CC_QA.length}`;

  const WHO = { cc: CC.BOY.name, girl: CC.GIRL.name };
  let idx = 0;
  box.innerHTML = CC_QA.map((q, i) => {
    const a = ans[i] || {};
    const both = a.cc && a.girl;
    return `
    <div class="quiz-item card reveal ${both ? 'quiz-done' : ''}" style="--i:${idx++ % 8}">
      <div class="quiz-q"><span class="quiz-num">${i + 1}</span><span>${esc(q)}</span></div>
      <div class="quiz-a">
        <div class="quiz-ans"><span class="quiz-who">${esc(WHO.cc)}</span><span>${a.cc ? esc(a.cc) : '还没答'}</span></div>
        <div class="quiz-ans"><span class="quiz-who">${esc(WHO.girl)}</span><span>${a.girl ? esc(a.girl) : '还没答'}</span></div>
      </div>
      <button class="tl-op" onclick="openQuizModal(${i})">${both ? '改答案' : '我来答'}</button>
    </div>`;
  }).join('');
}

function openQuizModal(i) {
  const all = Store.get('cc_qa', {}) || {};
  const a = all[i] || {};
  modalState.quizWho = 'cc';
  openModal(`默契小考 · 第 ${i + 1} 题`, `
    <p class="quiz-modal-q">${esc(CC_QA[i])}</p>
    <div class="f-field"><label class="f-label">你是</label>
      <div class="f-emoji-row" id="f_quiz_who">
        <button class="f-chip on" data-w="cc">${esc(CC.BOY.name)}</button>
        <button class="f-chip" data-w="girl">${esc(CC.GIRL.name)}</button>
      </div></div>
    <div class="f-field"><label class="f-label">你的答案</label>
      <textarea class="f-textarea" id="f_quiz_a" maxlength="200" placeholder="写下你的答案…">${esc(a.cc || '')}</textarea></div>
  `, () => {
    const text = document.getElementById('f_quiz_a').value.trim();
    if (!text) { toast('写点答案呀 ˙ᗜ˙'); return false; }
    const box = Store.get('cc_qa', {}) || {};
    box[i] = box[i] || {};
    box[i][modalState.quizWho] = text;
    if (!safeStoreSet('cc_qa', box)) return false;
    Sync.push('cc_qa', box);
    renderQuiz();
    toast('记下啦 ♡');
    return true;
  });
  document.querySelectorAll('#f_quiz_who .f-chip').forEach(btn => btn.onclick = () => {
    document.querySelectorAll('#f_quiz_who .f-chip').forEach(x => x.classList.remove('on'));
    btn.classList.add('on');
    modalState.quizWho = btn.dataset.w;
    const cur = Store.get('cc_qa', {}) || {};
    document.getElementById('f_quiz_a').value = (cur[i] && cur[i][modalState.quizWho]) || '';
  });
}

/* ---------- 节日庆祝（v1.4.1） ---------- */
function renderFestival() {
  const f = Festival.nearest();
  if (!f) return;
  const greetMap = Store.get('cc_fest_greet', {}) || {};
  const page = document.getElementById('page-festival');
  page.dataset.fid = f.id;

  document.getElementById('festEmoji').textContent = f.emoji;
  document.getElementById('festName').textContent = f.name;
  document.getElementById('festGreet').textContent = greetMap[f.id] || f.msg;
  document.getElementById('festCount').textContent =
    f.remain === 0 ? '🎉 就是今天！' : `还有 ${f.remain} 天`;

  Festival.start(f.effect);
  Festival.bindClick();
  renderFestWishes(f.id);
}

function renderFestWishes(fid) {
  const all = Store.get('cc_fest', {}) || {};
  const list = Array.isArray(all[fid]) ? all[fid] : [];
  const box = document.getElementById('festWishList');
  if (!list.length) {
    box.innerHTML = `<div class="empty" style="padding:14px 0"><p>还没有节日愿望，写一个吧 🎁</p></div>`;
    return;
  }
  box.innerHTML = list.map(w => `
    <div class="fest-wish">${esc(w.text)}<span class="fw-who">— ${esc(w.who || '我们')}</span>
      <button class="tl-op" onclick="delFestWish('${escAttr(fid)}','${escAttr(w.id)}')">删除</button>
    </div>`).join('');
}

function openFestWishModal() {
  const fid = document.getElementById('page-festival').dataset.fid || 'xmas';
  const people = [CC.BOY.name, CC.GIRL.name, '我们'];
  modalState.festWho = '我们';
  openModal('🎁 写一个节日愿望', `
    <div class="f-field"><label class="f-label">愿望</label>
      <textarea class="f-textarea" id="f_fw" maxlength="200" placeholder="这个节日想一起做什么？"></textarea></div>
    <div class="f-field"><label class="f-label">谁写的</label>
      <div class="f-emoji-row" id="f_fw_who">
        ${people.map(p => `<button class="f-chip ${p === '我们' ? 'on' : ''}" data-p="${p}">${p}</button>`).join('')}
      </div></div>
  `, () => {
    const text = document.getElementById('f_fw').value.trim();
    if (!text) { toast('写点东西呀 ˙ᗜ˙'); return false; }
    const all = Store.get('cc_fest', {}) || {};
    const arr = Array.isArray(all[fid]) ? all[fid] : [];
    arr.unshift({ id: uid(), text, who: modalState.festWho, created: todayStr() });
    all[fid] = arr;
    if (!safeStoreSet('cc_fest', all)) return false;
    Sync.push('cc_fest', all);
    renderFestWishes(fid);
    toast('愿望记下啦 ♡');
    return true;
  });
  document.querySelectorAll('#f_fw_who .f-chip').forEach(b => b.onclick = () => {
    document.querySelectorAll('#f_fw_who .f-chip').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    modalState.festWho = b.dataset.p;
  });
}

function delFestWish(fid, id) {
  const all = Store.get('cc_fest', {}) || {};
  if (!Array.isArray(all[fid])) return;
  all[fid] = all[fid].filter(x => x.id !== id);
  Store.set('cc_fest', all);
  Sync.push('cc_fest', all);
  renderFestWishes(fid);
  toast('删掉啦');
}

function editFestGreet() {
  const f = Festival.nearest();
  if (!f) return;
  const greetMap = Store.get('cc_fest_greet', {}) || {};
  openModal('✎ 改一句节日祝福', `
    <div class="f-field"><label class="f-label">${esc(f.name)} 的祝福语</label>
      <input class="f-input" id="f_greet" maxlength="40" value="${escAttr(greetMap[f.id] || f.msg)}"></div>
  `, () => {
    const v = document.getElementById('f_greet').value.trim();
    if (!v) { toast('写一句吧 ˙ᗜ˙'); return false; }
    const m = Store.get('cc_fest_greet', {}) || {};
    m[f.id] = v;
    Store.set('cc_fest_greet', m);
    Sync.push('cc_fest_greet', m);
    document.getElementById('festGreet').textContent = v;
    toast('改好啦 ♡');
    return true;
  });
}

/* 首页：节日快到了的横幅 */
function renderFestBanner() {
  const el = document.getElementById('festBanner');
  if (!el) return;
  const f = Festival.active();
  if (!f) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<span style="font-size:22px">${esc(f.emoji)}</span>
    <span>${f.remain === 0 ? `${esc(f.name)} 到啦！` : `${esc(f.name)} 还有 ${f.remain} 天`} · <b>去庆祝 →</b></span>`;
}

/* ---------- 我们的故事：合并时间线（v1.4.2） ---------- */
function buildStory() {
  const out = [];
  const sd = startDate();
  out.push({ date: sd, kind: 'start', emoji: '💞', title: '我们在一起了', text: '故事从这一天开始 ♡' });

  Store.get('cc_daily', []).forEach(r => out.push({
    date: r.date, kind: 'daily', emoji: r.emoji || '📔', title: r.title,
    text: (r.text || '').slice(0, 90), author: r.author || '',
  }));

  Store.get('cc_wishes', []).forEach(w => {
    if (w.created) out.push({ date: w.created, kind: 'wish', emoji: '🌠', title: w.title, text: '许下了一个心愿' });
    if (w.done && w.doneAt) out.push({ date: w.doneAt, kind: 'wishdone', emoji: '🎉', title: w.title, text: '心愿实现啦' });
  });

  Store.get('cc_capsules', []).forEach(c => {
    if (c.created) out.push({ date: c.created, kind: 'capsule', emoji: '⏳', title: c.title, text: `写给未来 · ${fmtDate(c.unlock)} 才能拆` });
  });

  Store.get('cc_notes', []).forEach(n => {
    if (n.created) out.push({ date: n.created, kind: 'note', emoji: '💌', title: `${n.from || ''} → ${n.to || ''}`, text: (n.text || '').slice(0, 80) });
  });

  Store.get('cc_voice', []).forEach(v => {
    if (v.created) out.push({ date: v.created, kind: 'voice', emoji: '🎙', title: '语音留言', text: `${v.who || '我们'}${v.dur ? ' · ' + v.dur + ' 秒' : ''}` });
  });

  Store.get('cc_letters', []).forEach(l => {
    if (l.created) out.push({ date: l.created, kind: 'letter', emoji: '💌', title: l.title || '一封情书', text: `${l.from || '我'} → ${l.to || 'TA'}` });
  });

  // 过去的里程碑（100 天 / 一周年 / 520 天 …）
  const today = todayStr();
  [[100, '百日'], [365, '一周年'], [520, '520 天'], [777, '777 天'], [1000, '1000 天'], [1314, '1314 天']]
    .forEach(([n, label]) => {
      const d = new Date(sd + 'T00:00:00');
      d.setDate(d.getDate() + n - 1);
      const ds = todayStr(d);
      if (ds <= today) out.push({ date: ds, kind: 'milestone', emoji: '🌟', title: `在一起 ${label}`, text: `第 ${n} 天` });
    });

  return out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

function renderStory() {
  const list = buildStory();
  const box = document.getElementById('storyList');
  document.getElementById('storyEmpty').hidden = list.length > 1;
  document.getElementById('storyCount').textContent =
    `一共 ${list.length} 件事 · 从 ${fmtDate(startDate())} 到现在`;
  const KIND = { start: '开始', milestone: '里程碑', wish: '心愿', wishdone: '实现了', capsule: '时光胶囊', note: '悄悄话', voice: '语音', letter: '情书' };
  let idx = 0;
  box.innerHTML = list.map(it => {
    const [y, m, d] = it.date.split('-');
    const chip = it.kind === 'daily' ? '' : `<span class="story-chip k-${it.kind}">${KIND[it.kind] || it.kind}</span>`;
    return `
    <div class="tl-item reveal" style="--i:${idx++ % 8}">
      <div class="tl-date"><div class="tl-day">${+d}</div><div class="tl-ym">${y}年${+m}月</div></div>
      <div class="tl-card card">
        <div class="tl-head">
          <span class="tl-emoji">${esc(it.emoji || '✨')}</span>
          <span class="tl-title">${esc(it.title)}</span>
          ${chip}
          ${it.author ? `<span class="tl-author">${esc(it.author)}</span>` : ''}
        </div>
        ${it.text ? `<p class="tl-text">${esc(it.text).replace(/\n/g, '<br>')}</p>` : ''}
      </div>
    </div>`;
  }).join('');
}

/* ---------- 通用：删除 ---------- */
/* 已删清单：记住删过的 id，防止另一台设备把它"合并"回来（v1.3.8） */
function addGone(key, id) {
  try {
    const t = Store.get('cc_gone', {}) || {};
    const arr = Array.isArray(t[key]) ? t[key] : [];
    if (!arr.includes(id)) arr.push(id);
    t[key] = arr;
    Store.set('cc_gone', t);
    Sync.push('cc_gone', t);
  } catch (e) { /* 已删清单失败不影响删除本身 */ }
}

function delRecord(key, id) {
  const src = Store.get(key, []) || [];
  if (key === 'cc_daily') {
    if (!confirm('将这篇日常移入本机回收站？可在本机恢复，最长保留 30 天。')) return;
    if (!Lake.archive(src.find(x => x.id === id))) return;
  } else if (!confirm('确定删除这一条吗？（删掉就找不回来啦）')) return;
  let arr = src.filter(x => x.id !== id);
  if (!safeStoreSet(key, arr)) return;
  Sync.push(key, arr);
  addGone(key, id);
  toast('删掉啦');
  render(location.hash.replace('#', '') || 'home');
}

/* ---------- 弹窗骨架 ---------- */
const modalState = { emoji: null, img: null, vidFile: null, mood: null, noteFrom: null, noteTo: null, annivEmoji: null, quizWho: 'cc', festWho: '我们', voiceWho: '我们', letterTo: null, letterFrom: null };

let modalPrevFocus = null;

/* v2.0.0：弹窗「有没保存的内容？」守卫 —— 3000 字情书误点遮罩不再一秒清空 */
let modalSnap = null;
let modalSaved = false;
function modalFormState() {
  const b = document.getElementById('modalBody');
  if (!b) return '';
  return JSON.stringify([...b.querySelectorAll('input, textarea, select')]
    .filter(el => el.type !== 'hidden')
    .map(el => (el.type === 'checkbox' || el.type === 'radio') ? el.checked : el.value));
}

function openModal(title, bodyHTML, onOk) {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML = bodyHTML;
  document.getElementById('modalMask').hidden = false;
  modalPrevFocus = document.activeElement;          // v1.5.9：记住焦点，关掉后还回去
  modalSnap = modalFormState();                     // v2.0.0：记住打开时的输入
  modalSaved = false;
  const modalEl = document.querySelector('#modalMask .modal');
  if (modalEl && !modalEl.hasAttribute('tabindex')) modalEl.setAttribute('tabindex', '-1');   // v2.0.6：给弹窗自己一个可聚焦点
  document.getElementById('modalOk').onclick = async () => {
    const button = document.getElementById('modalOk');
    if (button.disabled) return;
    button.disabled = true;
    try {
      const done = await onOk();
      if (done) { modalSaved = true; closeModal(); }
    } finally { button.disabled = false; }
  };
  setTimeout(() => {                                          /* v2.0.6：没输入框也要把焦点收进弹窗 */
    const body = document.getElementById('modalBody');
    const firstInput = body && body.querySelector('input,textarea,select');
    const target = firstInput || modalEl || body;
    if (target && target.focus) { try { target.focus({ preventScroll: !!firstInput }); } catch (e) { target.focus(); } }
  }, 60);
}

function closeModal(force) {
  /* v2.0.0：写了一半的内容（情书 / 胶囊 / 日常…）关掉前先问一句 */
  if (!force && !modalSaved && modalSnap !== null && modalFormState() !== modalSnap) {
    let dirty = false;
    try { dirty = modalFormState() !== modalSnap; } catch (e) {}
    if (dirty && !window.confirm('还有没保存的内容哦，真的要关掉吗？')) return false;
  }
  modalSnap = null;
  document.getElementById('modalMask').hidden = true;
  if (modalPrevFocus && typeof modalPrevFocus.focus === 'function') {
    try { modalPrevFocus.focus(); } catch (e) {}
  }
  modalPrevFocus = null;
}

/* v1.5.9：Tab 焦点锁在弹窗里（键盘不会跑到背后的页面） */
function trapModalFocus(e) {
  const mask = document.getElementById('modalMask');
  if (!mask || mask.hidden || e.key !== 'Tab') return;
  const f = mask.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

/* emoji 选择 */
function bindEmojiPicker() {
  document.querySelectorAll('#f_emojis .f-emoji').forEach(b => b.onclick = () => {
    document.querySelectorAll('#f_emojis .f-emoji').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    modalState.emoji = b.dataset.e;
  });
}

/* 图片选择（compress） */
function bindImgPicker() {
  const input = document.getElementById('f_img');
  if (!input) return;
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    const isVid = (f.type || '').startsWith('video/');
    if (isVid) {                                   // v1.5.4：支持视频
      if (!Sync.enabled() || !Sync.dataKey()) { toast('视频要走云端存储，先联网解锁再来 🎬'); return; }
      if (f.size > 80 * 1024 * 1024) { toast('视频有点大（>80MB），剪短一点试试 ˙ᗜ˙'); return; }
      modalState.img = null;
      modalState.vidFile = f;
      const prev = document.getElementById('f_preview');
      prev.hidden = true;
      const tip = document.getElementById('f_vid_tip');
      if (tip) { tip.hidden = false; tip.textContent = `🎬 已选视频：${f.name}（${(f.size / 1048576).toFixed(1)}MB），保存时上传`; }
      toast('视频选好啦，保存时会上传 🎬');
      return;
    }
    if (f.size > 12 * 1024 * 1024) { toast('照片有点大（>12MB），换一张试试'); return; }
    toast('处理照片中…');
    try {
      modalState.img = await compressImage(f);
      const prev = document.getElementById('f_preview');
      prev.src = modalState.img; prev.hidden = false;
      modalState.vidFile = null;
      const tip = document.getElementById('f_vid_tip');
      if (tip) tip.hidden = true;
      toast('照片准备好啦 ✓');
    } catch { toast('这张照片读不出来，换一张试试'); }
  };
}

/* ---------- 灯箱 ---------- */
let lbList = [], lbIdx = 0;
function openLightbox(i) {
  lbList = allPhotos();
  lbIdx = i;
  showLb();
  document.getElementById('lightbox').hidden = false;
  document.addEventListener('keydown', lbKeys);
}
function showLb() {
  const p = lbList[lbIdx];
  if (!p) return;
  const img = document.getElementById('lbImg');
  const vid = document.getElementById('lbVid');
  if (p.vid) {                       // v1.5.4：视频
    img.hidden = true; img.removeAttribute('src');
    if (vid) { vid.hidden = false; vid.src = p.vid; }
  } else {
    if (vid) { vid.hidden = true; try { vid.pause(); } catch (e) {} vid.removeAttribute('src'); }
    img.hidden = false; img.src = p.src;
  }
  document.getElementById('lbCap').textContent = p.cap;
  const cv = document.getElementById('lbCover');
  if (cv) cv.hidden = !!p.vid;        // v1.6.7：视频不能当封面
}

/* v1.6.7：设为封面 / 保存原图 */
function lbSetCover() {
  const p = lbList[lbIdx];
  if (!p || !p.src) { toast('视频不能当封面哦 ˙ᜊ˙'); return; }
  Store.set('cc_cover', p.src);
  Sync.push('cc_cover', p.src);
  toast('封面换好啦 ♡（回首页看看）');
}

async function lbSave() {
  const p = lbList[lbIdx];
  if (!p) return;
  const url = p.vid || p.src;
  if (!url) return;
  try {
    const blob = await (await fetch(url)).blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `我们的回忆-${Date.now()}.${p.vid ? 'mp4' : 'jpg'}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    toast('已保存到下载 ♡');
  } catch (e) {
    window.open(url, '_blank');
    toast('已在新标签打开 —— 长按 / 右键保存 ♡');
  }
}

/* v1.6.7：相册多选 */
let memSelecting = false;
const memSel = new Set();

function updateMemBar() {
  const bar = document.getElementById('memBar');
  const txt = document.getElementById('memBarTxt');
  const sb = document.getElementById('memSelectBtn');
  if (bar) bar.hidden = !memSelecting;
  if (txt) txt.textContent = `已选 ${memSel.size} 张`;
  if (sb) sb.textContent = memSelecting ? '✕ 退出多选' : '☑ 多选照片';
}

function memDeleteSelected() {
  const list = allPhotos();
  const ids = Array.from(memSel).map(i => (list[i] || {}).id).filter(Boolean);
  if (!ids.length) { toast('先点几张照片呀 ˙ᜊ˙'); return; }
  if (!confirm(`删除选中的 ${ids.length} 条记录？（删掉就找不回来啦）`)) return;
  const daily = Store.get('cc_daily', []) || [];
  const dead = daily.filter(r => ids.includes(r.id));
  const keep = daily.filter(r => !ids.includes(r.id));
  Store.set('cc_daily', keep);
  dead.forEach(r => addGone('cc_daily', r.id));
  Sync.push('cc_daily', keep);
  memSel.clear();
  memSelecting = false;
  renderMemories();
  updateMemBar();
  renderBadges();
  toast(`删了 ${ids.length} 条`);
}
/* v1.5.4：手机左右滑动切图 / 下滑关闭 */
(function lbSwipe() {
  const box = document.getElementById('lightbox');
  if (!box) return;
  let sx = 0, sy = 0, st = 0;
  box.addEventListener('touchstart', e => {
    const t = e.changedTouches[0];
    sx = t.clientX; sy = t.clientY; st = Date.now();
  }, { passive: true });
  box.addEventListener('touchend', e => {
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Date.now() - st > 800) return;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      if (lbList.length > 1) { dx < 0 ? lbNext() : lbPrev(); }
    } else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) {
      closeLightbox();
    }
  }, { passive: true });
})();
function lbKeys(e) {
  if (e.key === 'Escape') closeLightbox();
  if (e.key === 'ArrowLeft') lbPrev();
  if (e.key === 'ArrowRight') lbNext();
}
function lbPrev() { lbIdx = (lbIdx - 1 + lbList.length) % lbList.length; showLb(); }
function lbNext() { lbIdx = (lbIdx + 1) % lbList.length; showLb(); }
function closeLightbox() {
  document.getElementById('lightbox').hidden = true;
  document.removeEventListener('keydown', lbKeys);
}
/* 时间线图片直接点开灯箱（单张模式） */
document.addEventListener('click', e => {
  const img = e.target.closest('.tl-img');
  if (img) {
    lbList = [{ src: img.src, cap: img.dataset.lb || '' }];
    lbIdx = 0; showLb();
    document.getElementById('lightbox').hidden = false;
    document.addEventListener('keydown', lbKeys);
  }
});

/* ---------- Toast ---------- */
let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.hidden = true, 2200);
}

/* ---------- 滚动淡入 ---------- */
let io;
function observeReveal() {
  io && io.disconnect();
  io = new IntersectionObserver(es => es.forEach(x => {
    if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); }
  }), { threshold: .12 });
  document.querySelectorAll('.reveal').forEach(el => io.observe(el));
  /* v2.1.2：1.5s 后补显「视口内/上方」的漏网元素（锚点跳转等场景 Observer 可能没扫到）
     —— 不碰视口下方的，避免提前剧透滚动渐显 */
  setTimeout(() => {
    document.querySelectorAll('.reveal:not(.in)').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 1.1) el.classList.add('in');
    });
  }, 1500);
}

/* ---------- 顶栏交互 ---------- */
document.getElementById('navToggle').onclick = function () {
  const nav = document.getElementById('nav');
  const open = nav.classList.toggle('open');
  this.setAttribute('aria-expanded', open ? 'true' : 'false');   /* v2.1.2 */
};
document.querySelectorAll('.nav-link').forEach(a =>
  a.addEventListener('click', () => {document.getElementById('nav').classList.remove('open'); document.getElementById('navToggle').setAttribute('aria-expanded','false')}));
document.getElementById('modalClose').onclick = closeModal;
document.getElementById('modalCancel').onclick = closeModal;
document.getElementById('modalMask').addEventListener('click', e => {
  if (e.target.id === 'modalMask') closeModal();
});
document.getElementById('addDailyBtn').onclick = () => openDailyModal();
document.getElementById('addWishBtn').onclick = () => openWishModal();
document.getElementById('addCapBtn').onclick = () => openCapsuleModal();
document.getElementById('addNoteBtn').onclick = () => openNoteModal();
document.getElementById('voiceBtn').onclick = () => openVoiceModal();
document.getElementById('addLetterBtn').onclick = () => openLetterModal();
document.getElementById('lvClose').onclick = () => closeLetterView();
document.getElementById('lvEdit').onclick = () => { const id = letterCur && letterCur.id; closeLetterView(); openLetterModal(id); };
document.getElementById('lvDel').onclick = () => delLetter();
document.getElementById('lvSpeak').onclick = () => speakLetter();
document.getElementById('addAnnivBtn').onclick = () => openCustomAnnivModal();
document.getElementById('blindBtn').onclick = () => showRandomMemory();
document.getElementById('rlBtn').onclick = () => spinIdea();

/* 添加到手机主屏幕 引导（PWA） */
document.getElementById('btnInstall').onclick = () => {
  openModal('把「我们的小家」装到手机桌面 📲', `
    <div class="install-tips">
      <p><b>iPhone（Safari）</b><br>点底部中间的「分享」按钮 → 往下滑 → 「添加到主屏幕」→ 添加</p>
      <p><b>安卓（Chrome）</b><br>点右上角 ⋮ → 「添加到主屏幕」／「安装应用」</p>
      <p><b>电脑（Chrome / Edge）</b><br>地址栏右侧的小显示器图标 → 「安装」</p>
      <p class="install-note">装好以后桌面会出现一个小房子图标 🏠，点开就是全屏的「我们的小家」啦 ♡</p>
    </div>`, () => true);
};
document.getElementById('dailySearch').oninput = e => { dailyKeyword = e.target.value.trim(); renderDaily(); };
document.getElementById('moodPrev').onclick = () => shiftMoodMonth(-1);
document.getElementById('moodNext').onclick = () => shiftMoodMonth(1);
document.getElementById('lbClose').onclick = closeLightbox;
document.getElementById('lbPrev').onclick = lbPrev;
document.getElementById('lbNext').onclick = lbNext;
document.getElementById('lightbox').addEventListener('click', e => {
  if (e.target.id === 'lightbox') closeLightbox();
});

/* ---------- 我们的小报告（v1.3.5） ---------- */
function topOf(arr, key) {
  const m = {};
  (arr || []).forEach(r => { const v = r && r[key]; if (v) m[v] = (m[v] || 0) + 1; });
  const e = Object.entries(m).sort((a, b) => b[1] - a[1])[0];
  return e ? { v: e[0], n: e[1] } : null;
}

function openReport() {
  const daily = Store.get('cc_daily', []);
  const wishes = Store.get('cc_wishes', []);
  const capsules = Store.get('cc_capsules', []);
  const notes = Store.get('cc_notes', []);
  const anniv = Store.get('cc_anniv', []);
  const moods = Store.get('cc_moods', {}) || {};
  const moodCounts = {};
  Object.values(moods).forEach(e => { moodCounts[e] = (moodCounts[e] || 0) + 1; });
  const topMood = Object.entries(moodCounts).sort((a, b) => b[1] - a[1])[0] || null;
  const topEmoji = topOf(daily, 'emoji');
  const topPlace = topOf(daily, 'place');
  const photos = daily.filter(r => r.img || r.vid).length;   /* v2.0.6：视频也算一张（跟别处口径一致） */
  const wishDone = wishes.filter(w => w.done).length;
  const moodDays = Object.keys(moods).length;
  const days = loveDays();

  const rows = [
    ['最常写的心情', topEmoji ? `${topEmoji.v} × ${topEmoji.n}` : '还没有'],
    ['最常去的地方', topPlace ? `${esc(topPlace.v)} × ${topPlace.n}` : '还没有'],
    ['打卡最多的心情', topMood ? `${topMood[0]}（${topMood[1]} 天）` : '还没打卡'],
    ['开始的日子', fmtDate(startDate())],
  ];

  /* 成就徽章（v1.3.6） */
  const stats = {
    daily: daily.length, photos, wishDone,
    capsules: capsules.length, notes: notes.length,
    moodDays, anniv: anniv.length, days,
    backupDone: !!Store.get('cc_backup_done'),
  };
  const badges = CC_BADGES.map(b => ({ ...b, on: !!b.test(stats) }));
  const unlocked = badges.filter(b => b.on).length;

  openModal('📊 我们的小报告', `
    <div class="rep-grid">
      <div class="rep-item"><b>${days}</b><span>在一起（天）</span></div>
      <div class="rep-item"><b>${daily.length}</b><span>条日常</span></div>
      <div class="rep-item"><b>${photos}</b><span>张照片</span></div>
      <div class="rep-item"><b>${wishDone}/${wishes.length}</b><span>心愿完成</span></div>
      <div class="rep-item"><b>${capsules.length}</b><span>封时光胶囊</span></div>
      <div class="rep-item"><b>${notes.length}</b><span>句悄悄话</span></div>
      <div class="rep-item"><b>${moodDays}</b><span>天心情打卡</span></div>
      <div class="rep-item"><b>${anniv.length}</b><span>个自定义纪念日</span></div>
      <div class="rep-item"><b>${wishes.length ? Math.round(wishDone / wishes.length * 100) : 0}%</b><span>心愿完成率</span></div>
    </div>
    <ul class="rep-list">
      ${rows.map(([k, v]) => `<li><span>${k}</span><span>${v}</span></li>`).join('')}
    </ul>
    <div class="badge-head">🎖 成就徽章<span class="badge-count">已解锁 ${unlocked} / ${badges.length}</span></div>
    <div class="badge-grid">
      ${badges.map(b => `<div class="badge ${b.on ? 'on' : 'off'}" title="${esc(b.desc)}">
        <span class="badge-e">${esc(b.emoji)}</span><span class="badge-n">${esc(b.name)}</span></div>`).join('')}
    </div>
    <p class="rep-note">这些都是你们两个人的小记录，别人看不到 ♡</p>
  `, () => true);
}

/* ---------- 纪念卡：canvas 生成一张可保存的图片（v1.3.7） ---------- */
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawCard() {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const ink = '#5D4037', primary = '#FF8A65';
  const CNY = '"ZCOOL KuaiLe","PingFang SC","Microsoft YaHei",sans-serif';

  // 背景 + 点阵
  g.fillStyle = '#FFF9F0'; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,176,146,.20)';
  for (let y = 20; y < H; y += 40) for (let x = 20; x < W; x += 40) {
    g.beginPath(); g.arc(x, y, 2.5, 0, Math.PI * 2); g.fill();
  }

  // 卡片
  g.fillStyle = '#FFF3E0'; g.strokeStyle = ink; g.lineWidth = 8;
  rr(g, 70, 70, W - 140, H - 140, 56); g.fill(); g.stroke();

  g.textAlign = 'center';

  // 标题
  g.fillStyle = ink; g.font = `52px ${CNY}`;
  g.fillText('我们在一起', W / 2, 250);

  // 大数字
  g.fillStyle = primary; g.font = 'bold 320px "Baloo 2","PingFang SC",sans-serif';
  g.fillText(String(loveDays()), W / 2, 610);

  // 「天」
  g.fillStyle = ink; g.font = `76px ${CNY}`;
  g.fillText('天', W / 2, 735);

  // 名字
  g.font = `86px ${CNY}`;
  g.fillText(`${CC.BOY.name}  ♡  ${CC.GIRL.name}`, W / 2, 905);

  // 开始日期
  g.fillStyle = 'rgba(93,64,55,.72)'; g.font = `46px ${CNY}`;
  g.fillText(`从 ${fmtDate(startDate())} 开始`, W / 2, 1015);

  // 小爱心装饰
  g.fillStyle = '#FFB5C2'; g.font = '64px "PingFang SC",sans-serif';
  g.fillText('♡   ♡   ♡', W / 2, 1110);

  // 底部
  g.fillStyle = 'rgba(93,64,55,.45)'; g.font = '36px "Baloo 2","PingFang SC",sans-serif';
  g.fillText('ccandxtyhome.info', W / 2, 1185);

  return c.toDataURL('image/png');
}

async function openCardModal() {
  try { await document.fonts.ready; } catch {}
  const url = drawCard();
  openModal('我们的纪念卡 🖼', `
    <img class="card-preview" src="${escAttr(url)}" alt="我们的纪念卡">
    <p class="card-tip">手机上长按图片 → 保存到相册<br>电脑上点下面的按钮直接下载 ⤵</p>
    <a class="btn btn-primary card-dl" href="${url}" download="cc-xty-${todayStr()}.png">保存图片 ♡</a>
  `, () => true);
}

/* ---------- 数据备份 / 恢复（v1.0.3） ---------- */
const BACKUP_KEYS = ['cc_daily', 'cc_wishes', 'cc_capsules', 'cc_moods', 'cc_notes', 'cc_anniv', 'cc_qa', 'cc_fest', 'cc_fest_greet', 'cc_voice', 'cc_cover', 'cc_letters', 'cc_pet', 'cc_dq', 'cc_guess', 'cc_say', 'cc_start_date', 'cc_gone'];

/* ---------- 📦 数据 zip 导出 / 导入（v1.7.11） ---------- */
function crc32(u8) {
  if (!window.__ccCrc) {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    window.__ccCrc = t;
  }
  const T = window.__ccCrc;
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) crc = T[(crc ^ u8[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function b64ToU8(b64) {
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}

function u8ToDataURL(u8, mime) {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) s += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
  return `data:${mime || 'image/jpeg'};base64,${btoa(s)}`;
}

/* 极简 ZIP 写入（store，不压缩 —— 照片本来就是 base64 压缩过的） */
function makeZip(files) {
  const enc = new TextEncoder();
  const parts = [], cd = [];
  let offset = 0, cdSize = 0;
  files.forEach(f => {
    const name = enc.encode(f.name);
    const data = f.u8;
    const crc = crc32(data);
    const size = data.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true);
    lh.setUint16(8, 0, true);
    lh.setUint16(10, 0, true); lh.setUint16(12, 0, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, size, true); lh.setUint32(22, size, true);
    lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);

    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, 0, true); ch.setUint16(14, 0, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, size, true); ch.setUint32(24, size, true);
    ch.setUint16(28, name.length, true);
    ch.setUint16(30, 0, true); ch.setUint16(32, 0, true);
    ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
    ch.setUint32(38, 0, true);
    ch.setUint32(42, offset, true);
    cd.push(new Uint8Array(ch.buffer), name);
    cdSize += 46 + name.length;
    offset += 30 + name.length + size;
  });
  const eo = new DataView(new ArrayBuffer(22));
  eo.setUint32(0, 0x06054b50, true);
  eo.setUint16(8, files.length, true);
  eo.setUint16(10, files.length, true);
  eo.setUint32(12, cdSize, true);
  eo.setUint32(16, offset, true);
  eo.setUint16(20, 0, true);
  return new Blob([...parts, ...cd, new Uint8Array(eo.buffer)], { type: 'application/zip' });
}

/* 极简 ZIP 读取（支持 store 和 deflate） */
async function readZip(buf) {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  let p = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { p = i; break; }
  }
  if (p < 0) throw new Error('不是 zip 文件');
  const n = dv.getUint16(p + 10, true);
  let cdOff = dv.getUint32(p + 16, true);
  const out = [];
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(cdOff, true) !== 0x02014b50) break;
    const method = dv.getUint16(cdOff + 10, true);
    const csize = dv.getUint32(cdOff + 20, true);
    const nameLen = dv.getUint16(cdOff + 28, true);
    const extraLen = dv.getUint16(cdOff + 30, true);
    const cmtLen = dv.getUint16(cdOff + 32, true);
    const lho = dv.getUint32(cdOff + 42, true);
    const name = new TextDecoder().decode(u8.subarray(cdOff + 46, cdOff + 46 + nameLen));
    const lnameLen = dv.getUint16(lho + 26, true);
    const lextraLen = dv.getUint16(lho + 28, true);
    const ds = lho + 30 + lnameLen + lextraLen;
    let data = u8.subarray(ds, ds + csize);
    if (method === 8) {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      data = new Uint8Array(await new Response(stream).arrayBuffer());
    }
    out.push({ name, data });
    cdOff += 46 + nameLen + extraLen + cmtLen;
  }
  return out;
}

async function exportZip() {
  toast('正在打包 zip…');
  const data = { app: 'cc-love-site', version: '1.7.11', exportedAt: new Date().toISOString(), data: {} };
  BACKUP_KEYS.forEach(k => { data.data[k] = Store.get(k); });

  const files = [];
  const enc = new TextEncoder();
  let nPhotos = 0;
  const store = (url, name) => {
    const m = /^data:([^;]+);base64,(.*)$/.exec(url);
    if (!m) return url;
    files.push({ name, u8: b64ToU8(m[2]) });
    nPhotos++;
    return 'zip:' + name;
  };
  (data.data.cc_daily || []).forEach(r => {
    if (typeof r.img === 'string' && r.img.startsWith('data:')) {
      const ext = (/^data:image\/([a-z0-9]+)/i.exec(r.img) || [, 'jpg'])[1].replace('jpeg', 'jpg');
      r.img = store(r.img, `photos/${r.id}.${ext}`);
    }
  });
  if (typeof data.data.cc_cover === 'string' && data.data.cc_cover.startsWith('data:')) {
    data.data.cc_cover = store(data.data.cc_cover, 'photos/cover.jpg');
  }
  files.unshift({ name: 'data.json', u8: enc.encode(JSON.stringify(data, null, 2)) });

  const blob = makeZip(files);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `cc-xty-全部数据-${todayStr()}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  try { Store.set('cc_backup_done', Date.now()); } catch (e) {}
  toast(`zip 打包好啦：data.json + ${nPhotos} 张照片 ♡`);
  return blob;
}

async function importZipFile(file) {
  try {
    const entries = await readZip(await file.arrayBuffer());
    const dj = entries.find(e => e.name === 'data.json');
    if (!dj) { toast('这个 zip 里没有 data.json ˃̣̣̥᷄⌓˂̣̣̥᷅'); return; }
    const obj = JSON.parse(new TextDecoder().decode(dj.data));
    const d = obj.data || obj;
    const nDaily = (d.cc_daily || []).length;
    if (!confirm(`确认用这个 zip 恢复吗？\n\n里面有：日常 ${nDaily} 条 · 照片文件 ${entries.length - 1} 个\n（会覆盖当前设备上的数据）`)) return;

    const map = {};
    entries.forEach(e => { if (e.name.startsWith('photos/')) map[e.name] = e.data; });
    const put = v => {
      if (typeof v !== 'string' || !v.startsWith('zip:')) return v;
      const name = v.slice(4);
      const u8 = map[name];
      if (!u8) return v;
      const ext = (name.split('.').pop() || '').toLowerCase();
      const mime = ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif'
        : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      return u8ToDataURL(u8, mime);
    };
    (d.cc_daily || []).forEach(r => { r.img = put(r.img); });
    if (d.cc_cover) d.cc_cover = put(d.cc_cover);

    BACKUP_KEYS.forEach(k => { if (d[k] !== undefined) Store.set(k, d[k]); });
    toast('zip 恢复成功，正在重新载入 ♡');
    setTimeout(() => location.reload(), 700);
  } catch (e) {
    console.warn('[zip]', e);
    toast('这个 zip 打不开，可能不是本站导出的 ˃̣̣̥᷄⌓˂̣̣̥᷅');
  }
}

function exportBackup() {
  const data = {
    app: 'cc-love-site',
    version: '1.0.3',
    exportedAt: new Date().toISOString(),
    data: {},
  };
  BACKUP_KEYS.forEach(k => { data.data[k] = Store.get(k); });
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `cc-xty-备份-${todayStr()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
  try { Store.set('cc_backup_done', Date.now()); } catch {}
  toast('备份文件已下载 ♡');
}

function importBackupFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const obj = JSON.parse(reader.result);
      const d = obj && obj.data ? obj.data : obj;        // 兼容直接导出的原始对象
      if (!d || (!d.cc_daily && !d.cc_wishes)) throw new Error('格式不对');
      const nDaily = (d.cc_daily || []).length, nWish = (d.cc_wishes || []).length;
      if (!confirm(`确认用备份恢复吗？\n\n备份里有：日常 ${nDaily} 条 · 心愿 ${nWish} 条\n（会覆盖当前设备上的数据）`)) return;
      BACKUP_KEYS.forEach(k => { if (d[k] !== undefined) Store.set(k, d[k]); });
      toast('恢复成功，正在重新载入 ♡');
      setTimeout(() => location.reload(), 700);
    } catch (err) {
      toast('这个文件不是本站的备份哦 ˃̣̣̥᷄⌓˂̣̣̥᷅');
    }
  };
  reader.onerror = () => toast('文件读不出来，再试一次？');
  reader.readAsText(file);
}

document.getElementById('btnReport').onclick = () => openReport();
document.getElementById('btnCard').onclick = () => openCardModal();
document.getElementById('btnFest').onclick = () => { location.hash = '#festival'; };
document.getElementById('btnStats').onclick = () => { location.hash = '#stats'; };
document.getElementById('btnYear').onclick = () => { location.hash = '#year'; };
document.getElementById('btnCal').onclick = () => { location.hash = '#calendar'; };
  /* 📅 周报（v1.7.5） */
  const stabA = document.getElementById('stTabA');
  if (stabA) stabA.onclick = () => { stTab = 'a'; renderStatsTabs(); };
  const stabB = document.getElementById('stTabB');
  if (stabB) stabB.onclick = () => { stTab = 'b'; renderStatsTabs(); };
  const bsl = document.getElementById('btnSlim');
  if (bsl) bsl.onclick = () => slimPhotos();
  const bze = document.getElementById('btnZipExport');
  if (bze) bze.onclick = () => exportZip();
  const bzi = document.getElementById('btnZipImport');
  const zfi = document.getElementById('zipFile');
  if (bzi && zfi) {
    bzi.onclick = () => zfi.click();
    zfi.onchange = () => { if (zfi.files && zfi.files[0]) importZipFile(zfi.files[0]); };
  }
  const sb1 = document.getElementById('sayBtn');
  if (sb1) sb1.onclick = () => openSayModal();
  const bsh = document.getElementById('btnSharePage');
  if (bsh) bsh.onclick = () => openShareBuilder();
  const bmap = document.getElementById('btnMap');
  if (bmap) bmap.onclick = () => { location.hash = '#map'; };
  const bgm = document.getElementById('btnGame');
  if (bgm) bgm.onclick = () => { location.hash = '#game'; };
  const mgr = document.getElementById('mgRestart');
  if (mgr) mgr.onclick = () => renderGame();
  const tm1 = document.getElementById('tabMg');
  if (tm1) tm1.onclick = () => renderGameTabs('mg');
  const tg1 = document.getElementById('tabGg');
  if (tg1) tg1.onclick = () => renderGameTabs('gg');
  const ggo1 = document.getElementById('ggOwn');
  if (ggo1) ggo1.onclick = () => ggStartOwn();
  const ggb1 = document.getElementById('ggGuessBtn');
  if (ggb1) ggb1.onclick = () => ggGuessStart();
  const bmore = document.getElementById('btnMore');
  if (bmore) bmore.onclick = () => {
    const box = document.getElementById('footerMore');
    if (!box) return;
    const willOpen = box.hidden;
    box.hidden = !willOpen;
    bmore.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    const mt = document.getElementById('moreTxt') || bmore;
    mt.textContent = willOpen ? '收起' : '更多';
    if (willOpen) box.scrollIntoView({ block: 'nearest', behavior: (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'auto' : 'smooth' });
  };
  const bwk = document.getElementById('btnWeek');
  if (bwk) bwk.onclick = () => { weekOffset = 0; location.hash = '#week'; };
  const wkp = document.getElementById('wkPrev');
  if (wkp) wkp.onclick = () => { weekOffset--; renderWeek(); };
  const wkn = document.getElementById('wkNext');
  if (wkn) wkn.onclick = () => { if (weekOffset < 0) { weekOffset++; renderWeek(); } else { toast('还没到下一周呢 🙂'); } };
  document.getElementById('calPrev').onclick = () => { calM--; if (calM < 0) { calM = 11; calY--; } renderCalendar(); };
  const dqS = document.getElementById('dqSave');
  if (dqS) dqS.onclick = () => saveDQ();
  const anb = document.getElementById('annivNotify');
  if (anb) anb.onclick = () => annivNotifyOn();
  const aic = document.getElementById('annivIcs');
  if (aic) aic.onclick = () => annivIcs();
  const hcb = document.getElementById('homeCfgBtn');
  if (hcb) hcb.onclick = () => openHomeSettings();
  const bme = document.getElementById('btnMe');
  if (bme) bme.onclick = () => openMePicker(false);
  const yib = document.getElementById('yearImgBtn');
  if (yib) yib.onclick = () => yearShareImage();
  const mbs = document.getElementById('memSelectBtn');
  if (mbs) mbs.onclick = () => { memSelecting = !memSelecting; memSel.clear(); renderMemories(); updateMemBar(); };
  const mdel = document.getElementById('memDel');
  if (mdel) mdel.onclick = () => memDeleteSelected();
  const mcan = document.getElementById('memCancel');
  if (mcan) mcan.onclick = () => { memSelecting = false; memSel.clear(); renderMemories(); updateMemBar(); };
  const lbc = document.getElementById('lbCover');
  if (lbc) lbc.onclick = () => lbSetCover();
  const lbs = document.getElementById('lbSave');
  if (lbs) lbs.onclick = () => lbSave();
  document.getElementById('calNext').onclick = () => { calM++; if (calM > 11) { calM = 0; calY++; } renderCalendar(); };
document.getElementById('coverEditBtn').onclick = () => pickCover();
document.getElementById('coverEmptyBtn').onclick = () => pickCover();
document.getElementById('coverDelBtn').onclick = () => removeCover();
document.getElementById('festGreetBtn').onclick = () => editFestGreet();
document.getElementById('festWishBtn').onclick = () => openFestWishModal();
document.getElementById('btnExport').onclick = exportBackup;
document.getElementById('btnImport').onclick = () => document.getElementById('importFile').click();
document.getElementById('importFile').onchange = e => {
  const f = e.target.files[0];
  if (f) importBackupFile(f);
  e.target.value = '';
};

/* ---------- 云端安全自检（v1.4.4） ----------
   不带暗号探一下 cc_data：能读到 → 说明 RLS 还没上锁 🔓 */
async function checkSecurity() {
  if (typeof Sync === 'undefined' || !Sync.enabled()) return null;
  try {
    const url = CONFIG.SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/cc_data?select=key&limit=1';
    const r = await fetch(url, {
      headers: { apikey: CONFIG.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + CONFIG.SUPABASE_ANON_KEY },
    });
    if (!r.ok) return null;
    const rows = await r.json();
    return Array.isArray(rows) && rows.length === 0;    // true = 已上锁
  } catch (e) { return null; }
}

function openSecurityModal(ok) {
  const url = 'https://supabase.com/dashboard/project/gpgfzfujmwkohuzjypdv/sql/new';
  if (ok) {
    openModal('🔒 云端已上锁', `
      <p style="font-size:15px;line-height:1.9">数据库只认带暗号的请求，别人拿不到你们的数据 ♡</p>
    `, () => true);
    return;
  }
  openModal('🔓 云端还没上锁', `
    <p style="font-size:15px;line-height:1.9;margin-bottom:12px">
      现在任何人拿到网页里的公开 key 就能读到你们的记录。<br>
      在 Supabase 跑一次 SQL 就锁上了（只做一次）：
    </p>
    <p style="font-size:13.5px;line-height:1.9;color:var(--ink-soft)">
      ① 打开 <b>${url}</b><br>
      ② 把仓库里的 <b>SUPABASE_SQL.md</b> 那段粘进去 → Run<br>
      ③ 回来刷新，这里会变成「🔒 云端已上锁」
    </p>
  `, () => true);
}

async function renderSecurityBadge() {
  const el = document.getElementById('secBadge');
  if (!el) return;
  const ok = await checkSecurity();
  if (ok === null) { el.textContent = '🔒 云端状态未知'; el.onclick = () => openSecurityModal(false); return; }
  el.textContent = ok ? '🔒 云端已上锁' : '🔓 云端未上锁';
  el.classList.toggle('off', !ok);
  el.onclick = () => openSecurityModal(ok);
}

/* ---------- 转义 ---------- */
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function escAttr(s) { return esc(s); }


/* ---------- 未读红点 + 胶囊到期提醒（v1.5.3） ---------- */
function unreadCount(kind) {
  const list = Store.get('cc_' + kind, []) || [];
  const seen = Store.get('cc_seen_' + kind) || '';
  return list.filter(x => (x.created || '') > seen).length;
}

function markSeen(kind) {
  const list = Store.get('cc_' + kind, []) || [];
  const max = list.reduce((m, x) => ((x.created || '') > m ? x.created : m), '');
  Store.set('cc_seen_' + kind, max || todayStr());
}

function setDot(el, n) {
  if (!el) return;
  let d = el.querySelector('.badge-dot');
  if (n > 0) {
    if (!d) { d = document.createElement('span'); d.className = 'badge-dot'; el.appendChild(d); }
    d.textContent = n > 99 ? '99+' : String(n);
  } else if (d) d.remove();
}

function renderBadges() {
  setDot(document.querySelector('.nav-link[data-nav="notes"]'), unreadCount('notes'));
  setDot(document.querySelector('.quick-item.qi-letter'), unreadCount('letters'));
  setDot(document.querySelector('.nav-link[data-nav="letter"]'), unreadCount('letters'));
  const due = (Store.get('cc_capsules', []) || []).filter(c => c.unlock <= todayStr()).length;
  setDot(document.querySelector('.nav-link[data-nav="capsules"]'), due);
}

function renderCapBanner() {
  const el = document.getElementById('capBanner');
  if (!el) return;
  const due = (Store.get('cc_capsules', []) || []).filter(c => c.unlock <= todayStr());
  if (!due.length) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `⏳ 有 <b>${due.length}</b> 封时光胶囊可以拆了 —— 去看看里面写了什么 →`;
}

/* ---------- 共同宠物：小团子（v1.5.8） ---------- */
const PET_LV = [0, 20, 50, 100, 180, 300];
const PET_NAMES = ['小团子', '圆团子', '胖团子', '大团子', '团子王', '传说团子'];
const PET_COLOR = ['#FFF3E0', '#FFE9D6', '#FFE0E8', '#E7F4FF', '#EAF9E6', '#F5E9FF'];

function petState() {
  let p = Store.get('cc_pet');
  if (!p || typeof p !== 'object' || typeof p.exp !== 'number') {
    p = { name: '小团子', exp: 0, born: todayStr(), last: {} };
    Store.set('cc_pet', p);
  }
  if (!p.last) p.last = {};
  return p;
}

function petLevel(exp) {
  let lv = 1;
  PET_LV.forEach(t => { if (exp >= t) lv++; });
  return Math.min(lv, PET_NAMES.length);
}

function petSvg(lv) {
  const c = PET_COLOR[lv - 1] || PET_COLOR[0];
  const tail = lv >= 4 ? `<path d="M95 84 q16 -6 12 -20" fill="none" stroke="#5D4037" stroke-width="3" stroke-linecap="round"/>` : '';
  const crown = lv >= 5 ? `<path d="M42 30 l8 -12 10 10 10 -10 8 12z" fill="#FFE082" stroke="#5D4037" stroke-width="2.5" stroke-linejoin="round"/>` : '';
  return `<svg viewBox="0 0 120 120" class="pet-svg" aria-hidden="true">
    ${tail}
    <ellipse cx="60" cy="70" rx="42" ry="38" fill="${c}" stroke="#5D4037" stroke-width="3.5"/>
    <circle cx="41" cy="40" r="11" fill="${c}" stroke="#5D4037" stroke-width="3.5"/>
    <circle cx="79" cy="40" r="11" fill="${c}" stroke="#5D4037" stroke-width="3.5"/>
    ${crown}
    <circle cx="47" cy="66" r="4.5" fill="#5D4037"/>
    <circle cx="73" cy="66" r="4.5" fill="#5D4037"/>
    <circle cx="48.5" cy="64.5" r="1.6" fill="#fff"/>
    <circle cx="74.5" cy="64.5" r="1.6" fill="#fff"/>
    <ellipse cx="36" cy="78" rx="7" ry="4.5" fill="#FFB5C2" opacity=".75"/>
    <ellipse cx="84" cy="78" rx="7" ry="4.5" fill="#FFB5C2" opacity=".75"/>
    <path d="M52 78 q8 8 16 0" fill="none" stroke="#5D4037" stroke-width="3" stroke-linecap="round"/>
  </svg>`;
}

function renderPet() {
  const box = document.getElementById('petAvatar');
  if (!box) return;
  const p = petState();
  const lv = petLevel(p.exp);
  box.innerHTML = petSvg(lv);
  document.getElementById('petLv').textContent = 'Lv.' + lv;
  document.getElementById('petName').textContent = `${PET_NAMES[lv - 1]} · ${p.name || '小团子'}`;

  const base = PET_LV[lv - 1] || 0;
  const next = PET_LV[lv];
  const pct = next === undefined ? 100 : Math.round((p.exp - base) / (next - base) * 100);
  const bar = document.getElementById('petExpBar');
  /* v2.1.1：同上，scaleX 代替 width */
  if (bar) bar.style.transform = 'scaleX(' + (Math.max(2, Math.min(100, pct)) / 100) + ')';
  document.getElementById('petExpTxt').textContent = next === undefined
    ? '已经长到最大啦 ♡'
    : `${p.exp} / ${next} 经验`;

  // 心情：看今天有没有喂
  const fedToday = p.last && p.last.feed && todayStr(new Date(p.last.feed)) === todayStr();
  const mood = fedToday ? '吃饱啦，心情很好 ♡' : '肚子有点饿…喂我一口吧';
  document.getElementById('petMood').textContent = `心情：${mood}`;
}

function petAct(kind) {
  const p = petState();
  const now = Date.now();
  const CD = { feed: 4 * 3600e3, pat: 2 * 3600e3, play: 3 * 3600e3 };
  const GAIN = { feed: 8, pat: 5, play: 7 };
  const WORD = { feed: '喂', pat: '摸', play: '玩' };
  const last = (p.last && p.last[kind]) || 0;
  if (now - last < CD[kind]) {
    const h = Math.ceil((CD[kind] - (now - last)) / 3600e3);
    toast(`还要等 ${h} 小时才能再${WORD[kind]}它哦 ˙ᗜ˙`);
    return;
  }
  const before = petLevel(p.exp);
  p.exp += GAIN[kind];
  p.last[kind] = now;
  p.lastFeed = kind === 'feed' ? todayStr() : (p.lastFeed || '');
  Store.set('cc_pet', p);
  Sync.push('cc_pet', p);
  const after = petLevel(p.exp);
  renderPet();
  if (after > before) { celebrate(); toast(`小团子长大啦 → Lv.${after} ${PET_NAMES[after - 1]} 🎉`); }
  else toast({ feed: '小团子吃得好开心 ♡', pat: '它蹭了蹭你的手 ♡', play: '一起玩球好开心 ♪' }[kind]);
}

/* ---------- 双人身份（v1.7.3） ---------- */
const ME_KEY = 'cc_me';

function meCode() {
  const v = Store.get(ME_KEY);
  return (v === 'cc' || v === 'girl') ? v : '';
}
function meName() {
  const c = meCode();
  return c === 'cc' ? CC.BOY.name : c === 'girl' ? CC.GIRL.name : '我们';
}
function otherName() {
  const c = meCode();
  return c === 'cc' ? CC.GIRL.name : c === 'girl' ? CC.BOY.name : CC.GIRL.name;
}
function applyMe() {
  const el = document.getElementById('meTxt') || document.getElementById('btnMe');
  if (el) el.textContent = meCode() ? `我是 ${meName()}` : '选身份';
}

/* 身份标签：我 / TA（v1.7.4） */
function authorLabel(a) {
  if (!a) return '';
  if (!meCode()) return a;
  if (a === meName()) return '我';
  if (a === otherName()) return 'TA';
  return a;
}
function authorIsMe(a) { return !!meCode() && a === meName(); }
function authorIsOther(a) { return !!meCode() && a === otherName(); }
function codeName(c) { return c === 'cc' ? CC.BOY.name : c === 'girl' ? CC.GIRL.name : ''; }

/* ---------- 🤝 双人互动（v1.8.0） ---------- */
/* ❤️ 给日常点个心 */
function toggleLike(id, el) {
  const code = meCode();
  if (!code) { toast('先在页脚选一下你是谁 🤝'); return; }
  const list = Store.get('cc_daily', []) || [];
  const r = list.find(x => x.id === id);
  if (!r) return;
  r.likes = Array.isArray(r.likes) ? r.likes : [];
  if (r.likes.includes(code)) {
    r.likes = r.likes.filter(x => x !== code);
  } else {
    r.likes.push(code);
    toast('给这条点了个心 ♡');
  }
  Store.set('cc_daily', list);
  Sync.push('cc_daily', list);
  /* v1.8.3：只改这个按钮，不用把整条时间线重画一遍 */
  if (el) {
    const n = r.likes.length;
    el.classList.toggle('on', r.likes.includes(code));
    el.setAttribute('aria-pressed', r.likes.includes(code) ? 'true' : 'false');   // v2.0.2：读屏知道点没点过
    el.textContent = n ? `❤️ ${n}` : '🤍';
    el.title = n ? r.likes.map(x => codeName(x)).filter(Boolean).join('、') + ' 点了心' : '给这条点个心';
    el.setAttribute('aria-label', n ? `已点 ${n} 个心` : '点赞');
    return;
  }
  if (document.getElementById('page-daily').classList.contains('active')) renderDaily();
  else render(location.hash.replace('#', '') || 'home');
}

/* 🎁 认领心愿 */
function claimWish(id) {
  const code = meCode();
  if (!code) { toast('先在页脚选一下你是谁 🤝'); return; }
  const list = Store.get('cc_wishes', []) || [];
  const w = list.find(x => x.id === id);
  if (!w) return;
  w.claim = (w.claim === code) ? '' : code;
  Store.set('cc_wishes', list);
  Sync.push('cc_wishes', list);
  toast(w.claim ? `好，这个交给你 —— ${codeName(code)} 认领 ♡` : '取消认领了');
  renderWishes();
}

/* 💌 今天想对你说 */
function sayList() { return Store.get('cc_say', []) || []; }

function renderSay() {
  const box = document.getElementById('sayBody');
  if (!box) return;
  const today = todayStr();
  const list = sayList().filter(s => s.date === today);
  const mine = meCode();
  const other = mine === 'cc' ? 'girl' : mine === 'girl' ? 'cc' : '';
  const theirs = list.find(s => s.who === other);
  const my = mine ? list.find(s => s.who === mine) : null;
  box.innerHTML =
    (theirs
      ? `<div class="say-item"><span class="say-who">${esc(codeName(theirs.who))}</span><p>${esc(theirs.text)}</p></div>`
      : `<p class="say-empty">${mine ? `${codeName(other)} 今天还没说这句话…` : '先选一下你是谁，才看得到 TA 写给你的话'}</p>`) +
    (my ? `<div class="say-item mine"><span class="say-who">${esc(codeName(my.who))}（你）</span><p>${esc(my.text)}</p></div>` : '');
}

function openSayModal() {
  const code = meCode();
  if (!code) { toast('先在页脚选一下你是谁 🤝'); return; }
  const today = todayStr();
  const cur = sayList().find(s => s.date === today && s.who === code);
  openModal('💌 今天想对你说', `
    <div class="f-field"><label class="f-label">一句话就好（最多 60 字）</label>
      <textarea class="f-textarea" id="f_say" maxlength="60" placeholder="今天想对 TA 说的一句话…">${cur ? esc(cur.text) : ''}</textarea></div>
  `, () => {
    const text = (document.getElementById('f_say').value || '').trim();
    if (!text) { toast('写一句呀'); return false; }
    const list = sayList().filter(s => !(s.date === today && s.who === code));
    list.push({ id: uid(), date: today, who: code, text });
    Store.set('cc_say', list);
    Sync.push('cc_say', list);
    renderSay();
    toast('说好啦 ♡');
    return true;
  });
}

function openMePicker(first) {
  openModal(first ? '你是谁呀？🤝' : '切换身份 🤝', `
    <p class="hm-tip">选一下你是 ${CC.BOY.name} 还是 ${CC.GIRL.name} ——
      以后你写的日常/悄悄话/情书会默认署你的名字，两个人的记录也分得清</p>
    <div class="me-grid">
      <button class="me-card ${meCode() === 'cc' ? 'on' : ''}" data-me="cc">
        <img src="img/avatar-cc.svg" alt=""><b>${CC.BOY.name}</b></button>
      <button class="me-card ${meCode() === 'girl' ? 'on' : ''}" data-me="girl">
        <img src="img/avatar-xty.svg" alt=""><b>${CC.GIRL.name}</b></button>
    </div>
  `, () => true);
  document.querySelectorAll('.me-card').forEach(b => b.onclick = () => {
    Store.set(ME_KEY, b.dataset.me);
    applyMe();
    greetLine();
    renderSay();
    if(document.getElementById('page-quiz').classList.contains('active')) renderDQ();
    Lake.refresh(location.hash.slice(1)||'home');
    document.querySelectorAll('.me-card').forEach(x => x.classList.toggle('on', x === b));
    toast(`你好，${meName()} ♡`);
    setTimeout(() => { try { closeModal(); } catch (e) {} }, 420);
  });
}

/* ---------- 首页模块开关（v1.6.6） ---------- */
const HOME_MODULES = [
  { id: 'cover',    name: '🖼 我们的封面' },
  { id: 'anniv',    name: '🎂 下一个纪念日' },
  { id: 'quick',    name: '⚡ 快捷入口' },
  { id: 'pet',      name: '🐣 小团子' },
  { id: 'blind',    name: '🎞 回忆盲盒' },
  { id: 'stats',    name: '📊 小账本条' },
  { id: 'roulette', name: '🎲 今天一起做什么' },
  { id: 'quotes',   name: '💬 语录卡' },
];

function homeHidden() {
  const v = Store.get('cc_home_hide', []);
  return Array.isArray(v) ? v : [];
}

function applyHomeModules() {
  const hide = new Set(homeHidden());
  const map = {
    cover: ['#homeCover', '#coverEmptyBtn'],
    anniv: ['.next-anniv'],
    quick: ['.quick-grid'],
    pet: ['.pet-card'],
    blind: ['#blindCard'],
    stats: ['#homeStats'],
    roulette: ['.roulette'],
    quotes: ['.quote-grid'],
  };
  Object.keys(map).forEach(id => {
    map[id].forEach(sel => document.querySelectorAll(sel).forEach(el => {
      if (hide.has(id)) el.hidden = true;
      else if (id !== 'cover') el.hidden = false;    // 封面自己有「有没有封面」的判断
    }));
  });
}

function openHomeSettings() {
  const hide = new Set(homeHidden());
  openModal('🧩 首页显示哪些模块', `
    <p class="hm-tip">点一下切换显示 / 隐藏（只影响这台设备，两台可以不一样）</p>
    <div class="hm-grid">
      ${HOME_MODULES.map(m => `<button class="hm-chip ${hide.has(m.id) ? '' : 'on'}" data-id="${m.id}">${m.name}</button>`).join('')}
    </div>
  `, () => true);
  document.querySelectorAll('.hm-chip').forEach(b => b.onclick = () => {
    const set = new Set(homeHidden());
    if (set.has(b.dataset.id)) set.delete(b.dataset.id); else set.add(b.dataset.id);
    Store.set('cc_home_hide', Array.from(set));
    b.classList.toggle('on', !set.has(b.dataset.id));
    renderCover();
    applyHomeModules();
  });
}

/* ---------- 纪念日提醒 + 导出 .ics（v1.6.5） ---------- */
function annivIcs() {
  const list = (typeof annivList === 'function' ? annivList() : []) || [];
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ccandxtyhome//我们的纪念日//CN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  list.forEach((a, i) => {
    if (!a.date) return;
    const [y, m, d] = a.date.split('-');
    const dt = `${y}${m}${d}`;
    out.push('BEGIN:VEVENT');
    out.push(`UID:cc-anniv-${i}-${dt}@ccandxtyhome.info`);
    out.push(`DTSTAMP:${dt}T000000Z`);
    out.push(`DTSTART;VALUE=DATE:${dt}`);
    out.push('RRULE:FREQ=YEARLY');
    out.push(`SUMMARY:${esc(a.emoji || '💗')} ${esc(a.name)}`);
    if (a.note) out.push(`DESCRIPTION:${a.note}`);
    out.push('BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:明天就是纪念日啦', 'END:VALARM');
    out.push('END:VEVENT');
  });
  out.push('END:VCALENDAR');
  const blob = new Blob([out.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = '我们的纪念日.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  toast(`日历文件已下载（${list.length} 个日子）→ 用手机「日历」打开它 📆`);
}

function annivNotifyOn() {
  if (!('Notification' in window)) { toast('这个浏览器不支持通知 ˙ᗜ˙'); return; }
  if (Notification.permission === 'granted') {
    toast('提醒已经开着啦 —— 快到纪念日会弹出来 🔔');
    maybeNotify(true);
    return;
  }
  Notification.requestPermission().then(p => {
    if (p === 'granted') {
      toast('好啦 —— 快到纪念日我会提醒你 🔔');
      maybeNotify(true);
    } else {
      toast('没给权限，那就没法提醒啦 ˙ᗜ˙');
    }
  });
}

function maybeNotify(force) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const na = (typeof nextAnniv === 'function' ? nextAnniv() : null);
    if (!na || na.remain > 3) return;                 // 只在 3 天内提醒
    if (!force && Store.get('cc_notify_last') === todayStr()) return;
    Store.set('cc_notify_last', todayStr());
    new Notification('💗 纪念日快到啦', {
      body: `${na.name} 还有 ${na.remain} 天（${fmtDate(na.date)}）`,
      icon: 'img/icon-192.png',
      tag: 'cc-anniv',
    });
  } catch (e) {}
}

/* ---------- 每日一题（v1.6.3） ---------- */
/* v2.0.2：按「本地日期」算当天序号 —— 每天 0 点（本地）换题 */
function dayIndexFor(ds, n) {
  const d = new Date(ds + 'T00:00:00');
  return Math.abs(Math.floor(d.getTime() / 86400000)) % n;
}
function dqIndexOf(ds) { return dayIndexFor(ds, CC_DQ.length); }

function renderDQ() {
  const q = document.getElementById('dqQ');
  if (!q) return;
  const ds = todayStr();
  const qi = dqIndexOf(ds);
  document.getElementById('dqDate').textContent = fmtDate(ds);
  q.textContent = CC_DQ[qi];

  const all = Store.get('cc_dq', {}) || {};
  const cur = all[ds] || {};
  Lake.question(cur, ds);

  const hist = Object.keys(all).filter(k => k !== ds).sort().reverse().slice(0, 5);
  const totalDQ = Object.keys(all).filter(d => d !== ds || (cur.cc && cur.girl)).length;
  document.getElementById('dqHist').innerHTML =
    (hist.length
      ? `<div class="dq-hist-t">前几天的题目</div>` + hist.map(k => {
        const v = all[k] || {};
        const qq = CC_DQ[v.qi !== undefined ? v.qi : dqIndexOf(k)] || '';
        return `<div class="dq-h-item"><b>${fmtDate(k)} · ${esc(qq)}</b>
          <span>CC：</span>${esc(v.cc || '—')}<br><span>小汤圆：</span>${esc(v.girl || '—')}</div>`;
      }).join('')
      : '') +
    (totalDQ ? `<button class="dq-all" id="dqAll">📚 看全部 ${totalDQ} 天的问答 →</button>` : '');
  const dqAllBtn = document.getElementById('dqAll');
  if (dqAllBtn) dqAllBtn.onclick = () => openDQArchive();
}

/* v1.8.6：每日一题 · 全部归档 */
function openDQArchive() {
  const all = Store.get('cc_dq', {}) || {};
  const keys = Object.keys(all).filter(d => d !== todayStr() || (all[d]?.cc && all[d]?.girl)).sort().reverse();
  const html = keys.length
    ? keys.map(k => {
      const v = all[k] || {};
      const qq = CC_DQ[v.qi !== undefined ? v.qi : dqIndexOf(k)] || '';
      return `<div class="dq-h-item"><b>${fmtDate(k)} · ${esc(qq)}</b>
        <span>CC：</span>${esc(v.cc || '—')}<br><span>小汤圆：</span>${esc(v.girl || '—')}</div>`;
    }).join('')
    : '<p class="hm-tip">还没有存过问答呢</p>';
  openModal(`📚 每日一题 · 全部 ${keys.length} 天`, `<div class="dq-arch">${html}</div>`, () => true);
}

async function saveDQ() {
  const who = meCode();
  if (!who) { openMePicker(false); return; }
  const ds = todayStr(), button = document.getElementById('dqSave');
  if (button.dataset.day !== ds) { renderDQ(); toast('新的一天，换题啦'); return; }
  const answer = document.getElementById(who === 'cc' ? 'dqCc' : 'dqGirl').value.trim();
  if (!answer) { toast('先写下你的回答吧'); return; }
  button.disabled = true;
  try {
    if (Sync.enabled() && Sync.dataKey()) await Sync.pullAll(['cc_dq']);
    const all = {...Store.get('cc_dq', {})};
    const rec = {...all[ds], qi:dqIndexOf(ds), [who]:answer, ts:Date.now()};
    all[ds] = rec;
    if (!safeStoreSet('cc_dq', all)) return;
    await Sync.push('cc_dq',all);
    renderDQ();
    toast(rec.cc && rec.girl ? '两份答案都到了 ♡' : '已记下，等另一份回答 ♡');
  } finally { button.disabled = false; }

}

/* ---------- 年度报告 → 分享长图（v1.6.10） ---------- */
async function yearShareImage() {
  try { await document.fonts.ready; } catch (e) {}
  const Y = String(new Date().getFullYear());
  const dailyAll = Store.get('cc_daily', []) || [];
  const daily = dailyAll.filter(r => (r.date || '').startsWith(Y));
  const wishesAll = Store.get('cc_wishes', []) || [];
  const photos = daily.filter(r => r.img || r.vid).length;
  const letters = (Store.get('cc_letters', []) || []).filter(l => (l.created || '').startsWith(Y)).length;
  const notes = (Store.get('cc_notes', []) || []).filter(n => (n.created || '').startsWith(Y)).length;
  const voices = (Store.get('cc_voice', []) || []).filter(v => (v.created || '').startsWith(Y)).length;

  const sd = startDate();
  const from = sd.slice(0, 4) === Y ? new Date(sd + 'T00:00:00') : new Date(Y + '-01-01T00:00:00');
  const to = new Date(todayStr() + 'T00:00:00');
  const daysThisYear = Math.max(1, Math.round((to - from) / 86400000) + 1);

  const W = 1080, H = 1600;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const ink = '#5D4037', soft = '#8D6E63', primary = '#FF7043';
  const CNY = '"ZCOOL KuaiLe","PingFang SC","Microsoft YaHei",sans-serif';

  // 背景 + 点阵
  g.fillStyle = '#FFF9F0'; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,176,146,.20)';
  for (let y = 20; y < H; y += 40) for (let x = 20; x < W; x += 40) {
    g.beginPath(); g.arc(x, y, 2.5, 0, Math.PI * 2); g.fill();
  }

  g.textAlign = 'center';
  g.fillStyle = ink; g.font = `64px ${CNY}`;
  g.fillText(`🎞 我们的 ${Y}`, W / 2, 130);
  g.fillStyle = soft; g.font = `30px ${CNY}`;
  g.fillText(`这一年，我们一起走过 ${daysThisYear} 天 · 从 ${fmtDate(sd)} 开始`, W / 2, 185);

  // 6 张数字卡
  const cells = [
    [daily.length, '条日常'], [photos, '照片/视频'], [letters, '封情书'],
    [notes, '条悄悄话'], [voices, '条语音'], [`${wishesAll.filter(w => w.done).length}/${wishesAll.length}`, '心愿完成'],
  ];
  const cw = 300, ch = 150, gap = 30, x0 = (W - (cw * 3 + gap * 2)) / 2;
  cells.forEach((cell, i) => {
    const cx = x0 + (i % 3) * (cw + gap);
    const cy = 240 + Math.floor(i / 3) * (ch + gap);
    g.fillStyle = '#FFF3E0'; g.strokeStyle = ink; g.lineWidth = 6;
    rr(g, cx, cy, cw, ch, 36); g.fill(); g.stroke();
    g.fillStyle = primary; g.font = 'bold 56px "Baloo 2","PingFang SC",sans-serif';
    g.fillText(String(cell[0]), cx + cw / 2, cy + 88);
    g.fillStyle = soft; g.font = `26px ${CNY}`;
    g.fillText(cell[1], cx + cw / 2, cy + 128);
  });

  // 12 个月柱状图
  const cnt = {};
  daily.forEach(r => { const m = (r.date || '').slice(5, 7); if (m) cnt[m] = (cnt[m] || 0) + 1; });
  const max = Math.max(1, ...Object.values(cnt));
  const bx0 = 110, bw = (W - bx0 * 2) / 12, baseY = 890, chartH = 170;
  g.textAlign = 'left';
  g.fillStyle = ink; g.font = `34px ${CNY}`;
  g.fillText('📅 这一年，每个月', 70, 640);
  g.textAlign = 'center';
  for (let i = 1; i <= 12; i++) {
    const m = String(i).padStart(2, '0');
    const c2 = cnt[m] || 0;
    const h = Math.round(c2 / max * chartH) + (c2 ? 10 : 3);
    const x = bx0 + (i - 1) * bw + bw / 2;
    g.fillStyle = '#FFB5C2';
    g.strokeStyle = ink; g.lineWidth = 4;
    rr(g, x - 22, baseY - h, 44, h, 10); g.fill(); g.stroke();
    g.fillStyle = ink; g.font = `24px "Baloo 2",sans-serif`;
    if (c2) g.fillText(String(c2), x, baseY - h - 12);
    g.fillStyle = soft; g.font = `22px ${CNY}`;
    g.fillText(`${i}月`, x, baseY + 34);
  }

  // 年度之最
  const facts = [];
  const byDay = {};
  daily.forEach(r => { if (r.date) byDay[r.date] = (byDay[r.date] || 0) + 1; });
  const bestDay = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0];
  if (bestDay) facts.push(['🏅 记录最多的一天', `${fmtDate(bestDay[0])} · ${bestDay[1]} 条`]);
  const em = {};
  daily.forEach(r => { if (r.emoji) em[r.emoji] = (em[r.emoji] || 0) + 1; });
  const topEm = Object.entries(em).sort((a, b) => b[1] - a[1])[0];
  if (topEm) facts.push(['🏆 年度 emoji', `${topEm[0]} × ${topEm[1]} 次`]);
  const pl = {};
  daily.forEach(r => { if (r.place) pl[r.place] = (pl[r.place] || 0) + 1; });
  const topPl = Object.entries(pl).sort((a, b) => b[1] - a[1])[0];
  if (topPl) facts.push(['📍 最常去的地方', `${topPl[0]} × ${topPl[1]}`]);
  const moods = Store.get('cc_moods', {}) || {};
  const mc = {};
  Object.keys(moods).forEach(k => { if (k.startsWith(Y)) mc[moods[k]] = (mc[moods[k]] || 0) + 1; });
  const topMood = Object.entries(mc).sort((a, b) => b[1] - a[1])[0];
  if (topMood) facts.push(['😊 年度心情', `${topMood[0]} × ${topMood[1]} 天`]);

  g.textAlign = 'left';
  g.fillStyle = ink; g.font = `34px ${CNY}`;
  g.fillText('🏆 年度之最', 70, 990);
  facts.slice(0, 4).forEach((f, i) => {
    const y = 1030 + i * 82;
    g.fillStyle = '#FFF3E0'; g.strokeStyle = '#FFD9B8'; g.lineWidth = 4;
    rr(g, 70, y, W - 140, 68, 22); g.fill(); g.stroke();
    g.fillStyle = ink; g.font = `30px ${CNY}`;
    g.fillText(f[0], 100, y + 45);
    g.textAlign = 'right';
    g.fillStyle = primary; g.font = `30px ${CNY}`;
    g.fillText(f[1], W - 100, y + 45);
    g.textAlign = 'left';
  });

  // 落款
  g.textAlign = 'center';
  g.fillStyle = ink; g.font = `40px ${CNY}`;
  g.fillText(`${CC.BOY.name}  ♡  ${CC.GIRL.name}`, W / 2, H - 150);
  g.fillStyle = soft; g.font = `26px ${CNY}`;
  g.fillText(`今天是第 ${loveDays()} 天 · ccandxtyhome.info`, W / 2, H - 90);

  c.toBlob(blob => {
    if (!blob) { toast('没生成出来，再试一次？'); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `我们的${Y}年度报告.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    toast('长图已保存 —— 发到微信里给她看吧 📤');
  }, 'image/png');
}

/* ---------- 日历视图（v1.6.2） ---------- */
let calY = null, calM = null;

/* ---------- 📅 这一周（v1.7.5） ---------- */
let weekOffset = 0;

function weekMonday(offset) {
  const d = new Date(todayStr() + 'T00:00:00');
  const dow = (d.getDay() + 6) % 7;              // 0 = 周一
  d.setDate(d.getDate() - dow + (offset || 0) * 7);
  return d;
}

function renderWeek() {
  const mon = weekMonday(weekOffset);
  const sun = new Date(mon); sun.setDate(sun.getDate() + 6);
  const s = todayStr(mon), e = todayStr(sun);
  const label = weekOffset === 0 ? '这一周' : weekOffset === -1 ? '上一周' : `${fmtDate(s)} 那周`;
  const rangeEl = document.getElementById('wkRange');
  if (rangeEl) rangeEl.innerHTML = `<b>${esc(label)}</b><span>${fmtDate(s)} → ${fmtDate(e)}</span>`;

  const daily = (Store.get('cc_daily', []) || []).filter(r => r.date >= s && r.date <= e);
  const photos = daily.filter(r => r.img || r.vid).length;
  const moods = Store.get('cc_moods', {}) || {};
  const moodDays = Object.keys(moods).filter(k => k >= s && k <= e);
  const letters = (Store.get('cc_letters', []) || []).filter(l => (l.created || '') >= s && (l.created || '') <= e).length;
  const notes = (Store.get('cc_notes', []) || []).filter(n => (n.created || '') >= s && (n.created || '') <= e).length;

  const cardsEl = document.getElementById('wkCards');
  if (cardsEl) cardsEl.innerHTML = [
    [daily.length, '条日常'], [photos, '张照片/视频'], [moodDays.length, '天心情'], [letters + notes, '封情书/悄悄话'],
  ].map(c => `<div class="st-card"><div class="st-num">${c[0]}</div><div class="st-lb">${c[1]}</div></div>`).join('');

  const mbox = document.getElementById('wkMoods');
  const WD = ['一', '二', '三', '四', '五', '六', '日'];
  if (mbox) mbox.innerHTML = WD.map((w, i) => {
    const d = new Date(mon); d.setDate(d.getDate() + i);
    const ds = todayStr(d);
    return `<div class="wk-mood${ds === todayStr() ? ' today' : ''}">
      <span class="wk-wd">周${w}</span><b>${moods[ds] || '·'}</b><span class="wk-d">${+ds.slice(8)}</span></div>`;
  }).join('');

  const listEl = document.getElementById('wkList');
  if (listEl) {
    if (!daily.length) {
      listEl.innerHTML = `<div class="empty" style="padding:14px 0"><p>这周还没写东西 —— 去「日常」记一条吧 ✍️</p><button class="empty-cta" id="wkGoDaily">＋ 去写一条日常</button></div>`;
      const gc = document.getElementById('wkGoDaily');
      if (gc) gc.onclick = () => { location.hash = '#daily'; };
    } else {
      listEl.innerHTML = daily.slice().sort((a, b) => a.date.localeCompare(b.date)).map(r => `
        <div class="wk-item">
          <span class="wk-date">${r.date.slice(5)}</span>
          <span class="wk-emoji">${esc(r.emoji || '✨')}</span>
          <span class="wk-t">${esc(r.title || '')}</span>
          ${r.author ? `<span class="wk-au">${esc(authorLabel(r.author))}</span>` : ''}
        </div>`).join('');
    }
  }

  const sumEl = document.getElementById('wkSum');
  if (sumEl) {
    const win = Math.floor((new Date(s) - new Date(startDate())) / 86400000 / 7) + 1;
    sumEl.textContent = daily.length
      ? `这是我们在一起的第 ${Math.max(1, win)} 周 · 写了 ${daily.length} 条日常${photos ? '、' + photos + ' 张照片' : ''}${moodDays.length ? '、' + moodDays.length + ' 天记了心情' : ''}${daily.length >= 5 ? ' · 这周好充实呀 ♡' : ' · 慢慢写，一直写 ♡'}`
      : `${label}还没有记录，慢一点也没关系 ♡`;
  }
}

/* ---------- 🎮 记忆翻牌（v1.7.6） ---------- */
let mgState = null;

function renderGame() {
  const grid = document.getElementById('mgGrid');
  if (!grid) return;
  const daily = (Store.get('cc_daily', []) || []);
  let picks = daily.filter(r => r.img || r.vid).slice(0, 6);
  daily.filter(r => !(r.img || r.vid)).forEach(r => { if (picks.length < 6) picks.push(r); });
  const FB = [['🍜', '火锅'], ['🎡', '游乐园'], ['🎬', '看电影'], ['🌸', '散步'], ['🧋', '奶茶'], ['🎂', '生日']];
  while (picks.length < 6) {
    const f = FB[picks.length] || ['✨', '回忆'];
    picks.push({ emoji: f[0], title: f[1] });
  }

  const cards = [];
  picks.slice(0, 6).forEach((r, i) => {
    const front = r.img
      ? `<img class="mg-img" src="${escAttr(r.img)}" alt="" loading="lazy" decoding="async">`
      : `<span class="mg-emo">${esc(r.emoji || '✨')}</span>`;
    const label = r.img ? '' : `<span class="mg-lb">${esc(String(r.title || '').slice(0, 8))}</span>`;
    cards.push({ k: i, html: front + label });
    cards.push({ k: i, html: front + label });
  });
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }

  mgState = { first: null, lock: false, moves: 0, matched: 0, t0: 0, timer: null };
  grid.innerHTML = cards.map((c, idx) => `
    <button class="mg-card" data-k="${c.k}" data-idx="${idx}" aria-label="卡片 ${idx + 1}">
      <span class="mg-in mg-back">?</span>
      <span class="mg-in mg-front" hidden>${c.html}</span>
    </button>`).join('');
  grid.classList.remove('win');
  grid.querySelectorAll('.mg-card').forEach(btn => btn.onclick = () => mgFlip(btn));

  document.getElementById('mgMoves').textContent = '0';
  document.getElementById('mgTime').textContent = '0:00';
  const best = Store.get('cc_game_best');
  document.getElementById('mgBest').textContent = best && best.moves ? `${best.moves} 步` : '—';
  document.getElementById('mgTip').textContent = '点两张一样的卡片就配对成功';
}

function mgFlip(btn) {
  const st = mgState;
  if (!st || st.lock || btn.classList.contains('open') || btn.classList.contains('done')) return;
  if (!st.t0) { st.t0 = Date.now(); st.timer = setInterval(mgTick, 250); }
  btn.classList.add('open');
  btn.querySelector('.mg-back').hidden = true;
  btn.querySelector('.mg-front').hidden = false;
  if (!st.first) { st.first = btn; return; }
  const a = st.first, b = btn;
  st.first = null;
  st.moves++;
  document.getElementById('mgMoves').textContent = st.moves;
  if (a.dataset.k === b.dataset.k) {
    a.classList.add('done'); b.classList.add('done');
    const gd = document.getElementById('mgGrid'); if (gd) gd.classList.add('win');
    st.matched++;
    if (st.matched === 6) mgWin();
  } else {
    st.lock = true;
    setTimeout(() => {
      [a, b].forEach(c => {
        c.classList.remove('open');
        c.querySelector('.mg-back').hidden = false;
        c.querySelector('.mg-front').hidden = true;
      });
      st.lock = false;
    }, 650);
  }
}

function mgTick() {
  const st = mgState;
  if (!st || !st.t0) return;
  const s = Math.floor((Date.now() - st.t0) / 1000);
  const el = document.getElementById('mgTime');
  if (el) el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function mgWin() {
  const st = mgState;
  if (!st) return;
  clearInterval(st.timer);
  const s = Math.floor((Date.now() - st.t0) / 1000);
  const best = Store.get('cc_game_best');
  const isBest = !best || !best.moves || st.moves < best.moves;
  if (isBest) {
    Store.set('cc_game_best', { moves: st.moves, time: s });
    document.getElementById('mgBest').textContent = `${st.moves} 步`;
  }
  document.getElementById('mgTip').textContent =
    `🎉 全部配对成功！用了 ${st.moves} 步、${s} 秒${isBest ? '（新纪录 ✨）' : ''}`;
  if (typeof celebrate === 'function') celebrate();
  toast('🎉 配对完成！');
}

/* ---------- 🤔 默契猜词（v1.7.7） ---------- */
const GG_QS = [
  ['更想吃火锅还是烤肉？', '火锅', '烤肉'],
  ['周末更想出门还是宅家？', '出门', '宅家'],
  ['闹别扭了更想被哄还是想静静？', '被哄', '静静'],
  ['更喜欢小猫还是小狗？', '小猫', '小狗'],
  ['更想去海边还是爬山？', '海边', '爬山'],
  ['更常熬夜还是更常早起？', '熬夜', '早起'],
  ['更爱甜口还是咸口？', '甜口', '咸口'],
  ['更喜欢看电影还是追剧？', '电影', '追剧'],
  ['礼物想要实用的还是惊喜的？', '实用', '惊喜'],
  ['更想一起做饭还是点外卖？', '做饭', '外卖'],
  ['被夸可爱还是被夸厉害？', '可爱', '厉害'],
  ['更想去成都还是大理？', '成都', '大理'],
  ['更喜欢下雨天还是大晴天？', '下雨天', '大晴天'],
  ['更想吃面还是吃饭？', '面', '吃饭'],
  ['更容易被可爱打动还是被帅气打动？', '可爱', '帅气'],
  ['更喜欢在家里吃还是出去吃？', '家里', '出去'],
  ['睡醒第一件事看手机还是继续赖床？', '看手机', '继续赖床'],
  ['更想养一只还是养一对？', '一只', '一对'],
  ['难过的时候想被抱着还是想说话？', '被抱着', '想说话'],
  ['更喜欢吃辣还是不吃辣？', '吃辣', '不吃辣'],
];
let gameTab = 'mg';
let ggState = null;

function ggList() { return Store.get('cc_guess', []) || []; }

function renderGameTabs(which) {
  gameTab = which;
  const mg = document.getElementById('mgPanel'), gg = document.getElementById('ggPanel');
  if (mg) mg.hidden = which !== 'mg';
  if (gg) gg.hidden = which !== 'gg';
  const tm = document.getElementById('tabMg'), tg = document.getElementById('tabGg');
  if (tm) tm.classList.toggle('active', which === 'mg');
  if (tg) tg.classList.toggle('active', which === 'gg');
  if (which === 'gg') renderGuessHome();
  else if (!document.getElementById('mgGrid').children.length) renderGame();
}

function renderGuessHome() {
  ggState = null;
  const body = document.getElementById('ggBody');
  const tip = document.getElementById('ggTip');
  if (!body) return;
  const list = ggList().slice().reverse();
  const mine = meCode() ? meName() : '';
  if (tip) tip.textContent = '出 5 道题，两个人各选一次，看看有多懂对方';
  body.innerHTML = list.length ? `
    <div class="card gg-card">
      <h3 class="gg-q">已经出过的题</h3>
      ${list.slice(0, 8).map(x => `<div class="gg-his">
        <span class="gg-his-who">${esc(x.who || '我们')}</span>
        <span class="gg-his-d">${esc(x.created || '')}</span>
        <span class="gg-his-n">5 题</span>
      </div>`).join('')}
    </div>` : '';
}

function ggPick5() {
  const idx = GG_QS.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, 5);
}

function ggStartOwn() {
  ggState = { mode: 'own', qids: ggPick5(), answers: [], cur: 0 };
  ggDraw();
}

function ggGuessStart() {
  const list = ggList();
  const other = meCode() ? list.filter(x => x.who !== meName()) : list;
  if (!other.length) { toast('TA 还没出过题，让 TA 先点「✍️ 我来出题」'); return; }
  const rec = other[other.length - 1];
  ggState = { mode: 'guess', rec, qids: rec.qids.slice(), answers: [], cur: 0 };
  ggDraw();
}

function ggDraw() {
  const st = ggState;
  if (!st) return;
  const i = st.cur;
  const q = GG_QS[st.qids[i]];
  const body = document.getElementById('ggBody');
  body.innerHTML = `
    <div class="card gg-card">
      <div class="gg-prog">第 ${i + 1} / 5 题${st.mode === 'guess' ? ` · 猜 ${esc(st.rec.who)} 的答案` : ''}</div>
      <h3 class="gg-q">${esc(q[0])}</h3>
      <div class="gg-opts">
        <button class="gg-opt" data-a="0"><b>A</b> ${esc(q[1])}</button>
        <button class="gg-opt" data-a="1"><b>B</b> ${esc(q[2])}</button>
      </div>
      <button class="gg-cancel" id="ggCancel">先不玩了</button>
    </div>`;
  body.querySelectorAll('.gg-opt').forEach(b => b.onclick = () => ggAnswer(+b.dataset.a));
  const c = document.getElementById('ggCancel');
  if (c) c.onclick = () => renderGuessHome();
}

function ggAnswer(a) {
  const st = ggState;
  if (!st) return;
  st.answers.push(a);
  st.cur++;
  if (st.cur < 5) return ggDraw();
  if (st.mode === 'own') return ggSaveOwn();
  return ggShowResult();
}

function ggSaveOwn() {
  const st = ggState;
  const who = meCode() ? meName() : '我们';
  const list = ggList();
  list.push({ id: uid(), who, qids: st.qids, answers: st.answers, created: todayStr() });
  Store.set('cc_guess', list);
  Sync.push('cc_guess', list);
  ggState = null;
  document.getElementById('ggBody').innerHTML = `
    <div class="card gg-card gg-done">
      <div class="gg-big">✍️</div>
      <h3 class="gg-q">出好啦！</h3>
      <p class="gg-tip">现在轮到 ${esc(otherName())} 了 —— 让 TA 点「🤔 我猜 TA 的」，看看有多懂你</p>
    </div>`;
  toast('5 道题已经出好啦 ♡');
}

function ggShowResult() {
  const st = ggState;
  const rec = st.rec;
  const score = st.answers.filter((a, i) => a === rec.answers[i]).length;
  const pct = score * 20;
  const msg = pct >= 80 ? '太懂了！几乎是一个人 ♡'
    : pct >= 60 ? '相当有默契呀 ☺'
      : pct >= 40 ? '还行，还有进步空间 ˃̣̣̥᷄⌓˂̣̣̥᷅'
        : '……回去好好聊聊 🙂';
  document.getElementById('ggBody').innerHTML = `
    <div class="card gg-card gg-done">
      <div class="gg-score">${pct}<span>分</span></div>
      <p class="gg-tip">${score} / 5 题猜对 · 这是 ${esc(rec.who || '')} 的题 · ${msg}</p>
      <div class="gg-review">${rec.qids.map((qi, i) => {
        const q = GG_QS[qi];
        const mine = st.answers[i], theirs = rec.answers[i];
        const ok = mine === theirs;
        return `<div class="gg-row ${ok ? 'ok' : 'no'}">
          <span class="gg-row-q">${esc(q[0])}</span>
          <span class="gg-row-a">${ok ? `都选 ${esc(q[1 + theirs])} ✓` : `你 ${esc(q[1 + mine])} · TA ${esc(q[1 + theirs])} ✗`}</span>
        </div>`;
      }).join('')}</div>
      <button class="btn btn-ghost" id="ggBack">再玩一次</button>
    </div>`;
  const b = document.getElementById('ggBack');
  if (b) b.onclick = () => renderGuessHome();
  ggState = null;
}

/* ---------- 🗺 我们的足迹地图（v1.7.8） ---------- */
const CC_GEO = {
  '武汉': [30.5928, 114.3055, '武汉'], '江汉路': [30.5852, 114.2967, '武汉'], '东湖': [30.5470, 114.3690, '武汉'],
  '光谷': [30.5065, 114.4040, '武汉'], '欢乐谷': [30.5000, 114.4140, '武汉'], '江滩': [30.5980, 114.2960, '武汉'],
  '黄鹤楼': [30.5446, 114.3003, '武汉'], '户部巷': [30.5496, 114.3009, '武汉'],
  '成都': [30.5728, 104.0668, '成都'], '春熙路': [30.6570, 104.0810, '成都'], '宽窄巷子': [30.6690, 104.0540, '成都'],
  '重庆': [29.5630, 106.5516, '重庆'], '洪崖洞': [29.5634, 106.5810, '重庆'], '解放碑': [29.5570, 106.5770, '重庆'],
  '大理': [25.6065, 100.2676, '大理'], '洱海': [25.7900, 100.1800, '大理'], '古城': [25.6930, 100.1610, '大理'],
  '丽江': [26.8721, 100.2299], '昆明': [25.0389, 102.7183], '西双版纳': [22.0017, 100.7978],
  '北京': [39.9042, 116.4074], '上海': [31.2304, 121.4737], '广州': [23.1291, 113.2644],
  '深圳': [22.5431, 114.0579], '杭州': [30.2741, 120.1551, '杭州'], '西湖': [30.2470, 120.1490, '杭州'],
  '西安': [34.3416, 108.9398], '南京': [32.0603, 118.7969], '长沙': [28.2282, 112.9388],
  '厦门': [24.4798, 118.0894], '青岛': [36.0671, 120.3826], '三亚': [18.2528, 109.5119],
  '苏州': [31.2989, 120.5853], '天津': [39.0842, 117.2009], '郑州': [34.7466, 113.6254],
  '哈尔滨': [45.8038, 126.5349], '沈阳': [41.8057, 123.4315], '大连': [38.9140, 121.6147],
  '济南': [36.6512, 117.1201], '合肥': [31.8206, 117.2272], '福州': [26.0745, 119.2965],
  '贵阳': [26.6477, 106.6302], '南宁': [22.8170, 108.3665], '海口': [20.0444, 110.3414],
  '香港': [22.3193, 114.1694], '澳门': [22.1987, 113.5439], '台北': [25.0330, 121.5654],
  '奈良': [34.6851, 135.8048], '京都': [35.0116, 135.7681], '东京': [35.6762, 139.6503],
  '大阪': [34.6937, 135.5023], '首尔': [37.5665, 126.9780], '曼谷': [13.7563, 100.5018],
  '新加坡': [1.3521, 103.8198], '巴黎': [48.8566, 2.3522], '伦敦': [51.5074, -0.1278],
};

let ccMap = null, leafletPromise = null, mapYear = 'all';

function loadLeaflet() {
  if (window.L) return Promise.resolve(true);
  if (leafletPromise) return leafletPromise;
  leafletPromise = new Promise(res => {
    try {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(css);
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
      s.onload = () => res(!!window.L);
      s.onerror = () => res(false);
      document.head.appendChild(s);
    } catch (e) { res(false); }
    setTimeout(() => res(!!window.L), 9000);
  });
  return leafletPromise;
}

function geoOf(place) {
  if (!place) return null;
  let best = null;
  Object.keys(CC_GEO).forEach(k => {
    if (place.indexOf(k) >= 0 && (!best || k.length > best.length)) best = k;
  });
  if (!best) return null;
  const [lat, lng, city] = CC_GEO[best];
  let h = 0;
  for (let i = 0; i < place.length; i++) h = (h * 31 + place.charCodeAt(i)) & 0xffff;
  const j1 = ((h % 1000) / 1000 - 0.5) * 0.02;
  const j2 = (((h >> 5) % 1000) / 1000 - 0.5) * 0.02;
  return { key: best, city: city || best, lat: lat + j1, lng: lng + j2 };
}

function renderMap() {
  const all = Store.get('cc_daily', []) || [];

  /* 年份筛选（v1.7.9） */
  const years = [...new Set(all.filter(r => String(r.place || '').trim())
    .map(r => (r.date || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  if (mapYear !== 'all' && !years.includes(mapYear)) mapYear = 'all';
  const ybox = document.getElementById('mapYears');
  if (ybox) {
    ybox.innerHTML = `<button class="chip ${mapYear === 'all' ? 'active' : ''}" data-y="all">全部</button>` +
      years.map(y => `<button class="chip ${mapYear === y ? 'active' : ''}" data-y="${y}">${y} 年</button>`).join('');
    ybox.querySelectorAll('.chip').forEach(c => c.onclick = () => { mapYear = c.dataset.y; renderMap(); });
  }

  const daily = mapYear === 'all' ? all : all.filter(r => (r.date || '').startsWith(mapYear));
  const spots = {};
  daily.forEach(r => {
    const p = String(r.place || '').trim();
    if (!p) return;
    if (!spots[p]) spots[p] = { name: p, count: 0, first: r.date, last: r.date, emoji: r.emoji || '📍' };
    spots[p].count++;
    if (r.date < spots[p].first) spots[p].first = r.date;
    if (r.date > spots[p].last) spots[p].last = r.date;
  });
  const list = Object.values(spots).sort((a, b) => b.count - a.count);
  const withGeo = list.filter(s => geoOf(s.name));
  const cities = [...new Set(withGeo.map(s => geoOf(s.name).city))];

  /* 🏙 城市排行（v1.7.9） */
  const cityMap = {};
  withGeo.forEach(s => {
    const k = geoOf(s.name).city;
    if (!cityMap[k]) cityMap[k] = { city: k, count: 0, spots: 0 };
    cityMap[k].count += s.count;
    cityMap[k].spots++;
  });
  const citiesRank = Object.values(cityMap).sort((a, b) => b.count - a.count);
  const cbox = document.getElementById('mapCities');
  if (cbox) {
    cbox.innerHTML = citiesRank.length ? citiesRank.map((c, i) => `
      <div class="map-city">
        <span class="map-city-i">${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '·'}</span>
        <span class="map-city-n">${esc(c.city)}</span>
        <span class="map-city-b"><i style="width:${Math.max(6, Math.round(c.count / citiesRank[0].count * 100))}%"></i></span>
        <span class="map-city-c">${c.count} 次 · ${c.spots} 个地方</span>
      </div>`).join('')
      : `<div class="empty" style="padding:10px 0"><p>还没有能定位的城市 —— 地点写成「武汉·江汉路」这种就有啦</p></div>`;
  }

  const cardsEl = document.getElementById('mapCards');
  if (cardsEl) cardsEl.innerHTML = [
    [list.length, '个地方'], [cities.length, '个城市'], [daily.filter(r => r.place).length, '条记录带地点'],
    [list.length ? list.length : 0, '个足迹'],
  ].slice(0, 3).map(c => `<div class="st-card"><div class="st-num">${c[0]}</div><div class="st-lb">${c[1]}</div></div>`).join('');

  const listEl = document.getElementById('mapList');
  if (listEl) {
    listEl.innerHTML = list.length
      ? list.map(s => {
        const ok = !!geoOf(s.name);
        return `<div class="map-row">
          <span class="map-row-e">${esc(s.emoji)}</span>
          <span class="map-row-n">${esc(s.name)}</span>
          <span class="map-row-c">${s.count} 次</span>
          <span class="map-row-d">${esc(s.last || '')}</span>
          ${ok ? '' : '<span class="map-row-x">未定位</span>'}
        </div>`;
      }).join('')
      : `<div class="empty" style="padding:12px 0"><p>还没有地点 —— 写日常时填一下「📍 地点」就会出现啦</p></div>`;
  }

  const sumEl = document.getElementById('mapSum');
  if (sumEl) {
    const yr = todayStr().slice(0, 4);
    const yrCities = [...new Set(all.filter(r => (r.date || '').startsWith(yr) && geoOf(String(r.place || '').trim())).map(r => geoOf(String(r.place || '').trim()).city))].length;
    sumEl.textContent = list.length
      ? `我们去过 ${list.length} 个地方，走过 ${cities.length || '—'} 个城市 · 今年走过 ${yrCities} 个城市 · 地图上每一个点，都是一天 ♡`
      : '';
  }

  const box = document.getElementById('mapBox');
  if (!box) return;
  if (!list.length) {
    box.innerHTML = `<div class="empty" style="padding:26px 0"><p>地图上还空着 —— 去写一条带「📍 地点」的日常吧</p><button class="empty-cta" id="mapGoDaily">＋ 去写一条日常</button></div>`;
    const mgd = document.getElementById('mapGoDaily');
    if (mgd) mgd.onclick = () => { location.hash = '#daily'; };
    ccMap = null;
    return;
  }
  if (!withGeo.length) {
    box.innerHTML = `<div class="empty" style="padding:26px 0"><p>这些地方我还不认识 —— 试着写成「武汉·江汉路」「成都」这种带城市的名字</p></div>`;
    ccMap = null;
    return;
  }
  /* v1.8.6：地图实例复用 —— 不重复 create/remove，只换图钉 */
  const reuse = ccMap && ccMap.getContainer() === box;
  if (!reuse) box.innerHTML = '<div class="map-loading">地图加载中…</div>';
  loadLeaflet().then(ok => {
    if (!ok) { box.innerHTML = '<div class="empty" style="padding:26px 0"><p>地图库没加载出来（可能没网）—— 下面是地点清单</p></div>'; ccMap = null; return; }
    const L = window.L;
    try {
      if (!ccMap || ccMap.getContainer() !== box) {
        box.innerHTML = '';
        ccMap = L.map(box, { scrollWheelZoom: false });
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 18, attribution: '© OpenStreetMap contributors',
        }).addTo(ccMap);
        ccMap.__pins = L.layerGroup().addTo(ccMap);
      }
      if (!ccMap.__pins) ccMap.__pins = L.layerGroup().addTo(ccMap);
      ccMap.__pins.clearLayers();
      withGeo.forEach(s => {
        const g = geoOf(s.name);
        const ic = L.divIcon({
          className: 'cc-pin',
          html: `<span>${esc(s.emoji)}</span><b>${s.count}</b>`,
          iconSize: [36, 36], iconAnchor: [18, 34],
        });
        L.marker([g.lat, g.lng], { icon: ic }).addTo(ccMap.__pins)
          .bindPopup(`<b>${esc(s.name)}</b><br>去了 ${s.count} 次 · ${esc(s.last)}`);
      });
      if (withGeo.length === 1) {
        const g = geoOf(withGeo[0].name);
        ccMap.setView([g.lat, g.lng], 12);
      } else {
        ccMap.fitBounds(withGeo.map(s => { const g = geoOf(s.name); return [g.lat, g.lng]; }), { padding: [30, 30] });
      }
      setTimeout(() => { try { ccMap.invalidateSize(); } catch (e) {} }, 250);
    } catch (e) { console.warn('[map]', e); }
  });
}

/* ---------- 🌐 对外展示页（v1.7.10） ---------- */
function openShareBuilder() {
  const daily = (Store.get('cc_daily', []) || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  if (!daily.length) { toast('先写几条日常再来生成吧 ✍️'); return; }
  const rows = daily.slice(0, 20).map((r, i) => `
    <label class="sh-row">
      <input type="checkbox" class="sh-ck" value="${escAttr(r.id)}" ${i < 6 ? 'checked' : ''}>
      <span class="sh-e">${esc(r.emoji || '✨')}</span>
      <span class="sh-t">${esc(r.title || '（无标题）')}</span>
      <span class="sh-d">${esc(r.date || '')}</span>
    </label>`).join('');
  openModal('🌍 做一页给朋友看', `
    <p class="hm-tip">挑几条给朋友看 —— 只导出你勾的这几条，
      不会带悄悄话 / 情书 / 语音 / 心愿 / 地点，也没有暗号。</p>
    <div class="sh-list">${rows}</div>
  `, () => {
    const ids = [...document.querySelectorAll('.sh-ck:checked')].map(x => x.value);
    if (!ids.length) { toast('至少选一条呀'); return false; }
    makeSharePage(ids);
    return true;
  });
}

async function makeSharePage(ids) {
  const daily = Store.get('cc_daily', []) || [];
  const picks = ids.map(id => daily.find(r => r.id === id)).filter(Boolean);
  if (!picks.length) return;
  toast('正在给朋友做那一页…');
  /* 图片内联成 base64，这样离线也能看 */
  const imgs = {};
  for (const r of picks) {
    if (!r.img) continue;
    if (r.img.startsWith('data:')) { imgs[r.id] = r.img; continue; }
    try {
      const b = await (await fetch(r.img)).blob();
      imgs[r.id] = await new Promise(res => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result);
        fr.onerror = () => res('');
        fr.readAsDataURL(b);
      });
    } catch (e) { /* 拿不到就算了，不放图 */ }
  }
  const html = sharePageHTML(picks, imgs);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `我们的故事-${todayStr()}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast('做好啦 —— 发给朋友就能打开 📄');
}

function sharePageHTML(picks, imgs) {
  const cards = picks.map(r => `
    <article class="c">
      ${imgs[r.id] ? `<img src="${escAttr(imgs[r.id])}" alt="">` : ''}
      <div class="cb">
        <div class="h"><span class="e">${esc(r.emoji || '✨')}</span><b>${esc(r.title || '')}</b><span class="d">${esc(r.date || '')}</span></div>
        ${r.text ? `<p>${esc(r.text)}</p>` : ''}
      </div>
    </article>`).join('');
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(CC.BOY.name)} 和 ${esc(CC.GIRL.name)} 的小家</title>
<style>
*{box-sizing:border-box}
body{margin:0;padding:26px 16px 40px;background:#FFF9F0;color:#5D4037;
  font-family:"PingFang SC","Microsoft YaHei",system-ui,sans-serif;
  background-image:radial-gradient(rgba(255,176,146,.28) 1.4px,transparent 1.4px);background-size:26px 26px}
header{text-align:center;margin-bottom:24px}
h1{font-size:30px;margin:0 0 8px}
header p{margin:0;color:#8D6E63;font-size:14px}
main{max-width:720px;margin:0 auto;display:grid;gap:16px}
.c{background:#FFFDF7;border:2px solid #5D4037;border-radius:16px;overflow:hidden;
  box-shadow:3px 3px 0 rgba(93,64,55,.14)}
.c img{width:100%;display:block;max-height:420px;object-fit:cover}
.cb{padding:14px 16px}
.h{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.h b{font-size:17px}
.h .d{margin-left:auto;font-size:12px;color:#8D6E63}
.h .e{font-size:19px}
.cb p{margin:8px 0 0;font-size:14px;line-height:1.8;color:#6D4C41}
footer{max-width:720px;margin:26px auto 0;text-align:center;font-size:12.5px;color:#8D6E63}
</style></head>
<body>
<header>
  <h1>${esc(CC.BOY.name)} ♡ ${esc(CC.GIRL.name)}</h1>
  <p>我们在一起的第 ${loveDays()} 天 · 从 ${fmtDate(startDate())} 开始</p>
</header>
<main>${cards}</main>
<footer>${picks.length} 个瞬间 · ccandxtyhome.info</footer>
</body></html>`;
}

function renderCalendar() {
  if (calY === null) {
    const n = new Date();
    calY = n.getFullYear(); calM = n.getMonth();
  }
  const daily = Store.get('cc_daily', []) || [];
  const moods = Store.get('cc_moods', {}) || {};
  const anniv = (typeof annivList === 'function' ? annivList() : []) || [];
  const byDate = {};
  daily.forEach(r => { if (r.date) (byDate[r.date] = byDate[r.date] || []).push(r); });

  document.getElementById('calTitle').textContent = `${calY} 年 ${calM + 1} 月`;

  const firstDow = (new Date(calY, calM, 1).getDay() + 6) % 7;   // 周一为第一列
  const daysInMonth = new Date(calY, calM + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push('<div class="cal-cell cal-empty"></div>');
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${calY}-${String(calM + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const recs = byDate[ds] || [];
    const mood = moods[ds] || '';
    const hasAnniv = anniv.some(a => (a.date || '').slice(5) === ds.slice(5));
    cells.push(`<button class="cal-cell${ds === todayStr() ? ' is-today' : ''}${recs.length ? ' has-rec' : ''}" data-date="${ds}">
      <span class="cal-d">${d}</span>
      <span class="cal-i">${esc(mood || (recs.length ? (recs[0].emoji || '●') : ''))}</span>
      ${hasAnniv ? '<span class="cal-h">💗</span>' : ''}
    </button>`);
  }
  const grid = document.getElementById('calGrid');
  grid.innerHTML = cells.join('');
  grid.querySelectorAll('.cal-cell[data-date]').forEach(b => b.onclick = () => showCalDay(b.dataset.date));

  const monthKey = `${calY}-${String(calM + 1).padStart(2, '0')}`;
  showCalDay(todayStr().startsWith(monthKey) ? todayStr() : '');
}

function showCalDay(ds) {
  const box = document.getElementById('calDay');
  if (!box) return;
  if (!ds) { box.innerHTML = '<p class="cal-empty-tip">点上面任意一天，看看那天发生了什么 ✨</p>'; return; }
  const recs = (Store.get('cc_daily', []) || []).filter(r => r.date === ds);
  const mood = (Store.get('cc_moods', {}) || {})[ds] || '';
  box.innerHTML = `
    <div class="cal-day-head">
      <span class="cal-day-date">${fmtDate(ds)}${ds === todayStr() ? ' · 今天' : ''}</span>
      ${mood ? `<span class="cal-day-mood">${mood}</span>` : ''}
    </div>
    ${recs.length ? recs.map(r => `
      <div class="cal-rec">
        <div class="cal-rec-t">${esc(r.emoji || '✨')} ${esc(r.title || '')}</div>
        ${r.text ? `<div class="cal-rec-x">${esc(r.text).slice(0, 80)}</div>` : ''}
        ${r.place ? `<div class="cal-rec-p">📍 ${esc(r.place)}</div>` : ''}
      </div>`).join('')
      : '<p class="cal-empty-tip">这天还没有记录 —— <a href="#daily">去写一条 →</a></p>'}`;
}

/* ---------- 年度报告（v1.6.1） ---------- */
function renderYear() {
  const Y = String(new Date().getFullYear());
  const dailyAll = Store.get('cc_daily', []) || [];
  const daily = dailyAll.filter(r => (r.date || '').startsWith(Y));
  const wishesAll = Store.get('cc_wishes', []) || [];
  const letters = (Store.get('cc_letters', []) || []).filter(l => (l.created || '').startsWith(Y));
  const notes = (Store.get('cc_notes', []) || []).filter(n => (n.created || '').startsWith(Y));
  const voices = (Store.get('cc_voice', []) || []).filter(v => (v.created || '').startsWith(Y));
  const photos = daily.filter(r => r.img || r.vid).length;

  const sd = startDate();
  const from = sd.slice(0, 4) === Y ? new Date(sd + 'T00:00:00') : new Date(Y + '-01-01T00:00:00');
  const to = new Date(todayStr() + 'T00:00:00');
  const daysThisYear = Math.max(1, Math.round((to - from) / 86400000) + 1);

  document.getElementById('yrBig').textContent = Y;
  document.getElementById('yrLine').textContent = `这一年，我们一起走过 ${daysThisYear} 天`;
  document.getElementById('yrSub').textContent = `从 ${fmtDate(sd)} 开始 · 今天是第 ${loveDays()} 天`;

  const cells = [
    [daily.length, '条日常'],
    [photos, '张照片 / 视频'],
    [letters.length, '封情书'],
    [notes.length, '条悄悄话'],
    [voices.length, '条语音'],
    [`${wishesAll.filter(w => w.done).length}/${wishesAll.length}`, '心愿完成'],
  ];
  document.getElementById('yrGrid').innerHTML = cells.map(([n, l]) =>
    `<div class="yr-cell"><div class="yr-n">${n}</div><div class="yr-l">${l}</div></div>`).join('');

  // 12 个月柱状图
  const cnt = {};
  daily.forEach(r => { const m = (r.date || '').slice(5, 7); if (m) cnt[m] = (cnt[m] || 0) + 1; });
  const max = Math.max(1, ...Object.values(cnt));
  const bars = [];
  for (let i = 1; i <= 12; i++) {
    const m = String(i).padStart(2, '0');
    const c = cnt[m] || 0;
    const h = Math.round(c / max * 88) + (c ? 10 : 3);
    bars.push(`<div class="st-bar" title="${Y}-${m} · ${c} 条"><b>${c || ''}</b><i style="height:${h}px"></i><span>${i}月</span></div>`);
  }
  document.getElementById('yrBars').innerHTML = bars.join('');

  // 年度之最
  const facts = [];
  const byDay = {};
  daily.forEach(r => { if (r.date) byDay[r.date] = (byDay[r.date] || 0) + 1; });
  const bestDay = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0];
  if (bestDay) facts.push(['🏅 记录最多的一天', `${fmtDate(bestDay[0])} · ${bestDay[1]} 条`]);
  const longest = daily.slice().sort((a, b) => (b.text || '').length - (a.text || '').length)[0];
  if (longest && (longest.text || '').length > 20) facts.push(['📝 写得最长的一条', `${longest.title} · ${longest.text.length} 字`]);
  const em = {};
  daily.forEach(r => { if (r.emoji) em[r.emoji] = (em[r.emoji] || 0) + 1; });
  const topEm = Object.entries(em).sort((a, b) => b[1] - a[1])[0];
  if (topEm) facts.push(['🏆 年度 emoji', `${topEm[0]} × ${topEm[1]} 次`]);
  const pl = {};
  daily.forEach(r => { if (r.place) pl[r.place] = (pl[r.place] || 0) + 1; });
  const topPl = Object.entries(pl).sort((a, b) => b[1] - a[1])[0];
  if (topPl) facts.push(['📍 最常去的地方', `${topPl[0]} × ${topPl[1]}`]);
  const longLetter = letters.slice().sort((a, b) => (b.text || '').length - (a.text || '').length)[0];
  if (longLetter) facts.push(['💌 最长的一封情书', `${longLetter.title} · ${(longLetter.text || '').length} 字`]);
  const moods = Store.get('cc_moods', {}) || {};
  const mc = {};
  Object.keys(moods).forEach(k => { if (k.startsWith(Y)) mc[moods[k]] = (mc[moods[k]] || 0) + 1; });
  const topMood = Object.entries(mc).sort((a, b) => b[1] - a[1])[0];
  if (topMood) facts.push(['😊 年度心情', `${topMood[0]} × ${topMood[1]} 天`]);
  document.getElementById('yrFacts').innerHTML = facts.length
    ? facts.map(([k, v]) => `<div class="yr-fact"><span>${k}</span><b>${esc(v)}</b></div>`).join('')
    : `<p class="st-empty">今年还没有数据呢 —— 明年继续写吧 ✏️</p>`;

  // 年度照片：今年最后一张带图的
  const ph = daily.filter(r => r.img).sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  const panel = document.getElementById('yrPhotoPanel');
  if (ph) {
    panel.hidden = false;
    document.getElementById('yrPhoto').innerHTML =
      `<div class="yr-photo"><img src="${escAttr(ph.img)}" alt="" loading="lazy" decoding="async"></div>
       <div class="yr-photo-cap">${esc(ph.emoji || '✨')} ${esc(ph.title)} · ${fmtDate(ph.date)}</div>`;
  } else {
    panel.hidden = true;
  }

  document.getElementById('yrFoot').textContent = `${Y} 就要结束啦 —— 明年也要一起吃好吃的 ♡`;
}

/* ---------- 我们的回忆小电影（v1.6.0） ---------- */
const MovieMusic = (() => {
  let ctx = null, master = null, loop = null, step = 0;
  const SEQ = [523.25, 659.25, 783.99, 659.25, 587.33, 783.99, 880, 783.99];
  const BASS = [130.81, 130.81, 110, 98];

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.45;
      master.connect(ctx.destination);
      return true;
    } catch (e) { return false; }
  }
  function tone(freq, t, dur, type, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.06);
  }
  function start() {
    if (!ensure()) return false;
    try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) {}
    if (loop) return true;
    step = 0;
    const beat = 430;
    const play = () => {
      if (!ctx) return;
      const t = ctx.currentTime;
      const n = SEQ[step % SEQ.length];
      tone(n, t, 1.5, 'sine', 0.09);
      tone(n * 2, t, 0.6, 'triangle', 0.025);
      if (step % 4 === 0) tone(BASS[(step / 4) % BASS.length], t, 1.7, 'sine', 0.06);
      step++;
    };
    play();
    loop = setInterval(play, beat);
    return true;
  }
  function stop() { if (loop) { clearInterval(loop); loop = null; } }
  function isPlaying() { return !!loop; }
  function toggle() { if (loop) { stop(); return false; } return start(); }
  return { start, stop, toggle, isPlaying };
})();

const Movie = (() => {
  const PER = 3600;
  let slides = [], idx = 0, playing = false, timer = null;

  const bigSlide = (t, s, hearts) => `<div class="mv-slide">
      ${hearts ? `<div class="mv-hearts">${hearts}</div>` : ''}
      <div class="mv-big">${esc(t)}</div>
      ${s ? `<div class="mv-small">${esc(s)}</div>` : ''}
    </div>`;

  const photoSlide = r => `<div class="mv-slide">
      <img class="mv-photo" src="${escAttr(r.img)}" alt="">
      <div class="mv-cap">
        <div class="mv-cap-t">${esc(r.emoji || '✨')} ${esc(r.title || '')}</div>
        <div class="mv-cap-d">${fmtDate(r.date)}${r.place ? ' · 📍 ' + esc(r.place) : ''}</div>
        ${r.text ? `<div class="mv-cap-x">${esc(r.text).slice(0, 88)}</div>` : ''}
      </div>
    </div>`;

  function build() {
    const sd = startDate();
    const items = [];
    (Store.get('cc_daily', []) || []).forEach(r => {
      if (r.img) items.push({ date: r.date || '', html: photoSlide(r) });
    });
    [[100, '百日'], [365, '一周年'], [520, '520 天'], [777, '777 天'], [1000, '1000 天'], [1314, '1314 天']]
      .forEach(([n, label]) => {
        const d = new Date(sd + 'T00:00:00');
        d.setDate(d.getDate() + n - 1);
        const ds = todayStr(d);
        if (ds <= todayStr()) items.push({ date: ds, html: bigSlide(`第 ${n} 天`, `在一起 ${label} · ${fmtDate(ds)}`) });
      });
    items.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    slides = [
      bigSlide('我们的小电影', `${CC.BOY.name} ♡ ${CC.GIRL.name} · 从 ${fmtDate(sd)} 开始`, '♡ ♡ ♡'),
      ...items.map(x => x.html),
      bigSlide('未完待续…', '后面还有很多很多天，我们慢慢一起写 ♡'),
    ];
  }

  function show() {
    const st = document.getElementById('mvStage');
    if (!st || !slides.length) return;
    st.innerHTML = slides[idx];
    document.getElementById('mvCount').textContent = `${idx + 1} / ${slides.length}`;
    const p = document.getElementById('mvProg');
    if (p) {
      p.style.transition = 'none';
      p.style.transform = 'scaleX(0)';
      void p.offsetWidth;
      p.style.transition = `width ${PER / 1000}s linear`;
      p.style.transform = 'scaleX(1)';
    }
  }
  function next() { idx = (idx + 1) % slides.length; show(); }
  function prev() { idx = (idx - 1 + slides.length) % slides.length; show(); }
  function schedule() {
    clearTimeout(timer);
    if (playing) timer = setTimeout(() => { next(); schedule(); }, PER);
  }
  function setPlaying(v) {
    playing = !!v;
    const b = document.getElementById('mvPlay');
    if (b) b.textContent = playing ? '⏸' : '▶';
    schedule();
    if (playing) { const p = document.getElementById('mvProg'); if (p) { p.style.transition = `transform ${PER / 1000}s linear`; p.style.transform = 'scaleX(1)'; } }
  }

  function open() {
    build();
    if (slides.length < 3) { toast('还没有带照片的记录呢 —— 先去日常里加几张吧 🎬'); return; }
    idx = 0;
    document.getElementById('movie').hidden = false;
    document.body.style.overflow = 'hidden';
    show();
    setPlaying(true);
    MovieMusic.start();
  }
  function close() {
    document.getElementById('movie').hidden = true;
    document.body.style.overflow = '';
    clearTimeout(timer);
    playing = false;
    MovieMusic.stop();
    const m = document.getElementById('mvMusic');
    if (m) m.style.opacity = '.45';
  }
  return { open, close, next, prev, setPlaying, isOpen: () => !document.getElementById('movie').hidden, isPlaying: () => playing };
})();

/* ---------- 导出真正的视频（v1.7.0） ----------
   canvas 逐帧画 → captureStream(30) + MediaRecorder → .webm 下载
   还带 WebAudio 合成的背景音乐（混进视频里） */
const MovieExport = (() => {
  const W = 720, H = 1280, SLIDE = 3.2, FADE = 0.45;
  let raf = null, rec = null, chunks = [], audioCtx = null, stopTune = null, running = false, curBlob = null, curMime = '';

  /* 把「回忆小电影」的数据抽出来（不是 HTML，是画布要用的结构） */
  function slidesData() {
    const sd = startDate();
    const items = [];
    (Store.get('cc_daily', []) || []).forEach(r => {
      if (r.img) items.push({ type: 'photo', img: r.img, emoji: r.emoji || '✨', title: r.title || '', date: r.date || '', place: r.place || '', text: r.text || '' });
    });
    [[100, '百日'], [365, '一周年'], [520, '520 天'], [777, '777 天'], [1000, '1000 天'], [1314, '1314 天']]
      .forEach(([n, label]) => {
        const d = new Date(sd + 'T00:00:00');
        d.setDate(d.getDate() + n - 1);
        const ds = todayStr(d);
        if (ds <= todayStr()) items.push({ type: 'mile', big: `第 ${n} 天`, small: `在一起 ${label} · ${fmtDate(ds)}`, date: ds });
      });
    items.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    return [{ type: 'title' }, ...items, { type: 'end' }];
  }

  const imgCache = new Map();
  function preload(slides) {
    return Promise.all(slides.filter(s => s.type === 'photo').map(s => new Promise(res => {
      if (imgCache.has(s.img)) return res();
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => { imgCache.set(s.img, im); res(); };
      im.onerror = () => { imgCache.set(s.img, null); res(); };
      im.src = s.img;
    })));
  }

  function bg(g) {
    const grd = g.createRadialGradient(W / 2, H * 0.42, 60, W / 2, H * 0.5, H * 0.75);
    grd.addColorStop(0, '#1a1310');
    grd.addColorStop(1, '#070605');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
  }

  function wrap(g, text, x, y, maxW, lh, maxLines) {
    const words = String(text || '').replace(/\s+/g, ' ').split('');
    let line = '', lines = 0;
    for (let i = 0; i < words.length; i++) {
      const t = line + words[i];
      if (g.measureText(t).width > maxW && line) {
        g.fillText(line, x, y + lines * lh);
        line = words[i];
        lines++;
        if (lines >= maxLines) return;
      } else line = t;
    }
    if (lines < maxLines) g.fillText(line, x, y + lines * lh);
  }

  function drawCover(g, im, zoom) {
    if (!im) return;
    const s = Math.max(W / im.width, H / im.height) * zoom;
    const dw = im.width * s, dh = im.height * s;
    g.drawImage(im, (W - dw) / 2, (H - dh) / 2 - 60, dw, dh);
  }

  /* 画某一张（t = 这一张内部的秒数） */
  function drawSlide(g, s, t, dur) {
    const fadeIn = Math.min(1, t / FADE);
    const fadeOut = Math.min(1, (dur - t) / FADE);
    const a = Math.max(0, Math.min(fadeIn, fadeOut));
    g.save();
    g.globalAlpha = a;

    if (s.type === 'title') {
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.font = '64px "ZCOOL KuaiLe","PingFang SC",sans-serif';
      g.fillText('我们的小电影', W / 2, H / 2 - 40);
      g.font = '28px "ZCOOL KuaiLe","PingFang SC",sans-serif';
      g.fillStyle = 'rgba(255,255,255,.75)';
      g.fillText(`${CC.BOY.name} ♡ ${CC.GIRL.name}`, W / 2, H / 2 + 20);
      g.font = '22px "ZCOOL KuaiLe","PingFang SC",sans-serif';
      g.fillStyle = 'rgba(255,255,255,.5)';
      g.fillText(`从 ${fmtDate(startDate())} 开始`, W / 2, H / 2 + 62);
      g.font = '40px sans-serif';
      g.fillText('♡ ♡ ♡', W / 2, H / 2 - 140);
    } else if (s.type === 'photo') {
      const zoom = 1.02 + 0.07 * Math.min(1, t / dur);
      drawCover(g, imgCache.get(s.img), zoom);
      g.textAlign = 'center';
      g.fillStyle = 'rgba(0,0,0,.45)';
      g.fillRect(0, H - 330, W, 330);
      g.fillStyle = '#fff';
      g.font = '36px "ZCOOL KuaiLe","PingFang SC",sans-serif';
      g.fillText(`${s.emoji} ${s.title}`.slice(0, 24), W / 2, H - 265);
      g.font = '22px "ZCOOL KuaiLe","PingFang SC",sans-serif';
      g.fillStyle = 'rgba(255,255,255,.7)';
      g.fillText(`${fmtDate(s.date)}${s.place ? ' · ' + s.place : ''}`, W / 2, H - 222);
      if (s.text) {
        g.font = '22px "ZCOOL KuaiLe","PingFang SC",sans-serif';
        g.fillStyle = 'rgba(255,255,255,.86)';
        wrap(g, s.text.slice(0, 80), W / 2, H - 170, W - 110, 34, 3);
      }
    } else if (s.type === 'mile') {
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.font = '76px "ZCOOL KuaiLe","PingFang SC",sans-serif';
      g.fillText(s.big, W / 2, H / 2 - 10);
      g.font = '26px "ZCOOL KuaiLe","PingFang SC",sans-serif';
      g.fillStyle = 'rgba(255,255,255,.7)';
      g.fillText(s.small, W / 2, H / 2 + 50);
    } else if (s.type === 'end') {
      g.textAlign = 'center';
      g.fillStyle = '#fff';
      g.font = '56px "ZCOOL KuaiLe","PingFang SC",sans-serif';
      g.fillText('未完待续…', W / 2, H / 2 - 20);
      g.font = '24px "ZCOOL KuaiLe","PingFang SC",sans-serif';
      g.fillStyle = 'rgba(255,255,255,.65)';
      g.fillText('后面还有很多很多天，我们慢慢一起写 ♡', W / 2, H / 2 + 44);
      g.font = '20px "ZCOOL KuaiLe","PingFang SC",sans-serif';
      g.fillStyle = 'rgba(255,255,255,.4)';
      g.fillText('ccandxtyhome.info', W / 2, H - 70);
    }
    g.restore();
  }

  function makeCanvas() {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    return c;
  }

  function drawAt(c, slides, time) {
    const g = c.getContext('2d');
    bg(g);
    const idx = Math.min(slides.length - 1, Math.floor(time / SLIDE));
    drawSlide(g, slides[idx], time - idx * SLIDE, SLIDE);
    return idx;
  }

  /* 背景音乐：现场合成的音乐盒（同时进扬声器和视频） */
  function startTune() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      const master = audioCtx.createGain();
      master.gain.value = 0.4;
      master.connect(audioCtx.destination);
      const dest = audioCtx.createMediaStreamDestination();
      master.connect(dest);
      const SEQ = [523.25, 659.25, 783.99, 659.25, 587.33, 783.99, 880, 783.99];
      let step = 0;
      const play = () => {
        if (!audioCtx) return;
        const t = audioCtx.currentTime;
        const f = SEQ[step % SEQ.length];
        const o = audioCtx.createOscillator(), gg = audioCtx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        gg.gain.setValueAtTime(0, t);
        gg.gain.linearRampToValueAtTime(0.09, t + 0.03);
        gg.gain.exponentialRampToValueAtTime(0.0008, t + 1.4);
        o.connect(gg); gg.connect(master);
        o.start(t); o.stop(t + 1.5);
        step++;
      };
      play();
      const id = setInterval(play, 430);
      stopTune = () => { clearInterval(id); stopTune = null; };
      return dest.stream;
    } catch (e) { return null; }
  }

  function pickMime() {
    // v1.7.2：安卓 Chrome 能录 mp4 就优先 mp4（相册/微信都最稳），不行再退回 webm
    const cands = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
    ];
    for (const m of cands) if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m;
    return '';
  }

  function setBar(p, txt) {
    const bar = document.getElementById('mvexBar');
    const stat = document.getElementById('mvexStat');
    if (bar) bar.style.transform = 'scaleX(' + Math.max(0, Math.min(1, p)) + ')';   /* v2.1.1：scaleX 代替 width */
    if (stat) stat.textContent = (txt || Math.round(p * 100) + '%');
  }

  async function open() {
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
      toast('这个浏览器不支持导出视频，换 Chrome / Edge 试试 ˙ᜊ˙');
      return;
    }
    const slides = slidesData();
    if (slides.length < 3) { toast('先加几条带照片的日常，再来导出视频吧 🎥'); return; }

    document.getElementById('mvex').hidden = false;
    document.getElementById('mvexDl').hidden = true;
    document.getElementById('mvexPrev').hidden = true;
    document.getElementById('mvexTitle').textContent = '🎥 正在生成视频…';
    setBar(0, '准备中…');
    running = true;

    await preload(slides);
    const c = makeCanvas();
    const stream = c.captureStream(30);

    const tuneStream = startTune();
    if (tuneStream) tuneStream.getAudioTracks().forEach(tr => stream.addTrack(tr));

    let mime = pickMime();
    curMime = mime || 'video/webm';
    try {
      rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 2500000 } : undefined);
    } catch (e) {
      toast('这个浏览器不能录制 canvas 视频 ˙ᜊ˙');
      cleanup();
      return;
    }
    chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => finish(new Blob(chunks, { type: curMime || 'video/webm' }));

    const total = slides.length * SLIDE + 0.4;
    const t0 = performance.now();
    rec.start(120);

    const frame = () => {
      if (!running) return;
      const t = (performance.now() - t0) / 1000;
      drawAt(c, slides, Math.min(t, slides.length * SLIDE - 0.01));
      setBar(Math.min(1, t / total), `${Math.round(Math.min(1, t / total) * 100)}% · 第 ${Math.min(slides.length, Math.floor(t / SLIDE) + 1)}/${slides.length} 张`);
      if (t < total) raf = requestAnimationFrame(frame);
      else {
        try { rec.stop(); } catch (e) {}
        if (stopTune) stopTune();
      }
    };
    raf = requestAnimationFrame(frame);
  }

  function finish(blob) {
    cleanup();
    curBlob = blob;
    const url = URL.createObjectURL(blob);
    const dl = document.getElementById('mvexDl');
    dl.href = url;
    dl.hidden = false;
    const isMp4 = curMime.includes('mp4');
    dl.download = `我们的回忆-${todayStr()}.${isMp4 ? 'mp4' : 'webm'}`;
    const pv = document.getElementById('mvexPrev');
    pv.src = url;
    pv.hidden = false;
    document.getElementById('mvexTitle').textContent = '🎉 视频生成好啦！';
    document.getElementById('mvexTip').textContent = `大小 ${(blob.size / 1048576).toFixed(1)} MB · ${isMp4 ? 'mp4' : 'webm'} · 安卓相册可直接播放，发微信也没问题`;
    setBar(1, '100%');
  }

  function cleanup() {
    running = false;
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    if (stopTune) stopTune();
    if (audioCtx) { try { audioCtx.close(); } catch (e) {} audioCtx = null; }
    try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) {}
    rec = null;
  }

  function close() {
    cleanup();
    document.getElementById('mvex').hidden = true;
  }

  /* 给测试 / 预览用：把某一秒的画面画出来返回 canvas */
  function debugFrame(time) {
    const c = makeCanvas();
    const slides = slidesData();
    return preload(slides).then(() => { drawAt(c, slides, time); return c; });
  }

  return { open, close, debugFrame, isRunning: () => running };
})();

/* 测试用：把某一秒的画面画出来 */
function movieExportFrame(t) { return MovieExport.debugFrame(t); }

/* ---------- 主题皮肤（v1.5.7） ---------- */
const SKINS = [
  { id: 'cream',  name: '奶油',  sub: '默认 · 暖暖的奶油色', c1: '#FFF9F0', c2: '#FF8A65' },
  { id: 'sakura', name: '樱花',  sub: '粉粉的春天',         c1: '#FFF4F8', c2: '#FF7BA9' },
  { id: 'forest', name: '森林',  sub: '清清淡淡的绿',       c1: '#F4FAF2', c2: '#5BA86F' },
  { id: 'ocean',  name: '海洋',  sub: '安静的海边',         c1: '#F2F8FD', c2: '#4E9FD1' },
];

function applySkin(id) {
  const ok = SKINS.some(s => s.id === id) ? id : 'cream';
  document.documentElement.setAttribute('data-skin', ok);
  try { localStorage.setItem('cc_skin', ok); } catch (e) {}
}

function openSkinPicker() {
  const cur = document.documentElement.getAttribute('data-skin') || 'cream';
  openModal('🎨 换一套皮肤', `
    <div class="skin-grid">
      ${SKINS.map(s => `
        <button class="skin-card ${cur === s.id ? 'on' : ''}" data-skin="${s.id}">
          <span class="skin-dot" style="background:${s.c2}"></span>
          <span class="skin-name">${s.name}</span>
          <span class="skin-sub">${s.sub}</span>
        </button>`).join('')}
    </div>
    <p class="skin-tip">皮肤只管浅色模式的配色；夜间模式还是 🌙 那个开关。</p>
  `, () => true);
  document.querySelectorAll('.skin-card').forEach(b => b.onclick = () => {
    applySkin(b.dataset.skin);
    document.querySelectorAll('.skin-card').forEach(x => x.classList.toggle('on', x === b));
    toast(`换成「${(SKINS.find(s => s.id === b.dataset.skin) || {}).name}」啦 ♡`);
  });
}

/* ---------- 我们的数据（v1.5.6） ---------- */
let stTab = 'a';

function renderStatsTabs() {
  const a = document.getElementById('stPaneA'), b = document.getElementById('stPaneB');
  if (!a || !b) return;
  a.hidden = stTab !== 'a';
  b.hidden = stTab !== 'b';
  const ta = document.getElementById('stTabA'), tb = document.getElementById('stTabB');
  if (ta) ta.classList.toggle('active', stTab === 'a');
  if (tb) tb.classList.toggle('active', stTab === 'b');
}

function renderStats() {
  const daily = Store.get('cc_daily', []) || [];
  const wishes = Store.get('cc_wishes', []) || [];
  const moods = Store.get('cc_moods', {}) || {};
  const photos = daily.filter(r => r.img || r.vid).length;

  const cards = [
    { n: loveDays(), lb: '在一起的天数' },
    { n: daily.length, lb: '条日常' },
    { n: photos, lb: '张照片 / 视频' },
    { n: `${wishes.filter(w => w.done).length}/${wishes.length}`, lb: '心愿完成' },
  ];
  document.getElementById('stCards').innerHTML = cards.map(c =>
    `<div class="st-card"><div class="st-num">${c.n}</div><div class="st-lb">${c.lb}</div></div>`).join('');

  // 🤝 谁写的（v1.7.4）
  const whoPanel = document.getElementById('stWhoPanel');
  const whoBox = document.getElementById('stWho');
  if (whoPanel && whoBox) {
    if (!meCode()) {
      whoPanel.hidden = true;
    } else {
      whoPanel.hidden = false;
      const mine = daily.filter(r => r.author === meName()).length;
      const theirs = daily.filter(r => r.author === otherName()).length;
      const both = daily.filter(r => !r.author || r.author === '我们').length;
      whoBox.innerHTML = `
        <div class="st-who-item"><b>${mine}</b><span>我（${esc(meName())}）写的</span></div>
        <div class="st-who-item"><b>${theirs}</b><span>TA（${esc(otherName())}）写的</span></div>
        <div class="st-who-item"><b>${both}</b><span>一起写的</span></div>`;
    }
  }

  // 最近 6 个月的记录数
  const now = new Date();
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const cnt = {};
  daily.forEach(r => { const k = (r.date || '').slice(0, 7); if (k) cnt[k] = (cnt[k] || 0) + 1; });
  const max = Math.max(1, ...months.map(m => cnt[m] || 0));
  document.getElementById('stBars').innerHTML = months.map(m => {
    const c = cnt[m] || 0;
    const h = Math.round(c / max * 92) + (c ? 10 : 3);
    return `<div class="st-bar" title="${m} · ${c} 条"><b>${c || ''}</b><i style="height:${h}px"></i><span>${+m.slice(5)}月</span></div>`;
  }).join('');

  // 最近 30 天的心情
  const cells = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const ds = todayStr(d);
    cells.push(`<div class="st-mood${moods[ds] ? ' has' : ''}" title="${escAttr(ds)}">${esc(moods[ds] || '·')}</div>`);
  }
  document.getElementById('stMoods').innerHTML = cells.join('');

  // 最常用的 emoji
  const em = {};
  daily.forEach(r => { if (r.emoji) em[r.emoji] = (em[r.emoji] || 0) + 1; });
  const topEm = Object.entries(em).sort((a, b) => b[1] - a[1]).slice(0, 5);
  document.getElementById('stTop').innerHTML = topEm.length
    ? topEm.map(([e, c]) => `<div class="st-topitem"><span>${e}</span><b>${c}</b></div>`).join('')
    : `<p class="st-empty">还没有日常记录呢 —— 去写第一条吧 ✏️</p>`;

  // 去过的地方
  const pl = {};
  daily.forEach(r => { if (r.place) pl[r.place] = (pl[r.place] || 0) + 1; });
  const topPl = Object.entries(pl).sort((a, b) => b[1] - a[1]).slice(0, 10);
  document.getElementById('stPlaces').innerHTML = topPl.length
    ? topPl.map(([p, c]) => `<span class="st-place">📍 ${esc(p)}${c > 1 ? ` ×${c}` : ''}</span>`).join('')
    : `<p class="st-empty">还没记过地点 —— 写日常的时候填一下「📍 地点」就有啦</p>`;

  /* 💾 本地存储占用（v1.8.1 维护版） */
  const sinfo = document.getElementById('storeInfo');
  if (sinfo) {
    let bytes = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        bytes += (localStorage.getItem(k) || '').length + k.length;
      }
    } catch (e) {}
    const mb = bytes / 1048576;
    const bd = Store.get('cc_backup_done');
    let ago = '还没备份过';
    if (typeof bd === 'number' && bd > 1e12) {
      const d = Math.floor((Date.now() - bd) / 86400000);
      ago = d <= 0 ? '今天' : d === 1 ? '昨天' : `${d} 天前`;
    } else if (bd) ago = '很久以前';
    const ip = inlinePhotoStats();
    sinfo.textContent = `这台设备本地存了 ${mb.toFixed(2)} MB（浏览器上限约 5 MB）· 数据版本 v${schemaVer()} · 上次备份：${ago} · ` +
      (ip.n ? `内嵌大图 ${ip.n} 张占 ${(ip.bytes / 1048576).toFixed(2)} MB —— 点下面「🧹 给照片瘦身」能省下来 · ` : '') +
      (mb > 3.5 ? '⚠️ 快满了：先「📦 导出 zip」备份一份，把大照片删掉或只留云端'
        : '定期「📦 导出 zip」备份一下更安心');
  }

}

/* ---------- 🧹 照片瘦身（v1.8.5） ---------- */
function inlinePhotoStats() {
  const list = Store.get('cc_daily', []) || [];
  let n = 0, bytes = 0;
  list.forEach(r => {
    if (typeof r.img === 'string' && r.img.startsWith('data:')) { n++; bytes += r.img.length; }
  });
  const cover = Store.get('cc_cover');
  if (typeof cover === 'string' && cover.startsWith('data:')) { n++; bytes += cover.length; }
  return { n, bytes };
}

/* v2.0.3：优先 createImageBitmap + OffscreenCanvas（不卡主线程）；不行再走老 canvas 路 */
async function recompressDataURL(dataUrl, maxSide, quality) {
  try {
    if (!window.__offFastBroken && typeof createImageBitmap === 'function' && typeof OffscreenCanvas === 'function') {
      const blob = await (await fetch(dataUrl)).blob();
      const bmp = await createImageBitmap(blob);
      let w = bmp.width, h = bmp.height;
      if (Math.max(w, h) > maxSide) {
        const r = maxSide / Math.max(w, h);
        w = Math.round(w * r); h = Math.round(h * r);
      }
      const oc = new OffscreenCanvas(w, h);
      oc.getContext('2d').drawImage(bmp, 0, 0, w, h);
      if (bmp.close) bmp.close();
      const out = await oc.convertToBlob({ type: 'image/jpeg', quality });
      return await blobToDataURL(out);
    }
  } catch (e) { window.__offFastBroken = true; }
  return new Promise(res => {
    const img = new Image();
    img.onload = () => {
      try {
        let w = img.width, h = img.height;
        if (Math.max(w, h) > maxSide) {
          const r = maxSide / Math.max(w, h);
          w = Math.round(w * r); h = Math.round(h * r);
        }
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        res(c.toDataURL('image/jpeg', quality));
      } catch (e) { res(dataUrl); }
    };
    img.onerror = () => res(dataUrl);
    img.src = dataUrl;
  });
}

async function slimPhotos() {
  const st0 = inlinePhotoStats();
  if (!st0.n) { toast('没有内嵌的大图了，已经很苗条 ♡'); return; }
  const canCloud = Sync.enabled() && Sync.dataKey();
  toast('正在瘦身…（先传云端，传不上就压缩）');
  const list = Store.get('cc_daily', []) || [];
  const todo = list.filter(r => typeof r.img === 'string' && r.img.startsWith('data:'));
  let moved = 0, squeezed = 0, done = 0;
  for (const r of todo) {
    done++;
    if (todo.length > 1) toast(`正在瘦身 ${done} / ${todo.length}…`);
    let url = null;
    if (canCloud) { try { url = await Sync.uploadPhoto(r.img); } catch (e) { url = null; } }
    if (url) { r.img = url; moved++; }
    else {
      const small = await recompressDataURL(r.img, 900, 0.72);
      if (small && small.length < r.img.length) { r.img = small; squeezed++; }
    }
    await new Promise(res => setTimeout(res, 0));   /* v2.0.3：每张之间让出主线程，页面不冻结 */
  }
  Store.set('cc_daily', list);
  Sync.push('cc_daily', list);

  const cover = Store.get('cc_cover');
  if (typeof cover === 'string' && cover.startsWith('data:')) {
    let url = null;
    if (canCloud) { try { url = await Sync.uploadPhoto(cover); } catch (e) { url = null; } }
    if (url) Store.set('cc_cover', url);
    else {
      const small = await recompressDataURL(cover, 800, 0.7);
      if (small && small.length < cover.length) Store.set('cc_cover', small);
    }
    Sync.push('cc_cover', Store.get('cc_cover'));
  }

  const st1 = inlinePhotoStats();
  const saved = Math.max(0, st0.bytes - st1.bytes);
  renderStats();
  toast(`瘦身完成：${moved} 张搬去云端 · ${squeezed} 张压缩 · 省下 ${(saved / 1048576).toFixed(2)} MB ♡`);
}

/* ---------- 全局搜索（v1.5.5） ---------- */
const SEARCH_KINDS = [
  { key: 'cc_daily',    label: '日常',     emoji: '📔', page: 'daily',
    title: r => r.title, body: r => [r.text, r.place, (r.tags || []).join(' ')].filter(Boolean).join(' · '), date: r => r.date },
  { key: 'cc_wishes',   label: '心愿',     emoji: '🌠', page: 'wishes',
    title: r => r.title, body: r => r.note || '', date: r => r.created },
  { key: 'cc_capsules', label: '时光胶囊', emoji: '⏳', page: 'capsules',
    title: r => r.title, body: r => r.text || '', date: r => r.created },
  { key: 'cc_notes',    label: '悄悄话',   emoji: '💌', page: 'notes',
    title: r => `${r.from || ''} → ${r.to || ''}`, body: r => r.text || '', date: r => r.created },
  { key: 'cc_letters',  label: '情书',     emoji: '💌', page: 'letter',
    title: r => r.title, body: r => r.text || '', date: r => r.created },
  { key: 'cc_anniv',    label: '纪念日',   emoji: '🎂', page: 'anniversary',
    title: r => r.name, body: () => '', date: r => r.date },
  /* v1.8.4：搜索也覆盖 今天想对你说 / 猜词 / 语音 */
  { key: 'cc_say',      label: '今天想对你说', emoji: '💌', page: 'home',
    title: r => `${codeName(r.who) || '我们'}：${r.text || ''}`, body: () => '', date: r => r.date },
  { key: 'cc_guess',    label: '默契猜词', emoji: '🤔', page: 'game',
    title: r => `${r.who || '我们'} 出的 5 道题`, date: r => r.created,
    body: r => (r.qids || []).map((qi, i) => {
      const q = (typeof GG_QS !== 'undefined' && GG_QS[qi]) ? GG_QS[qi] : null;
      return q ? `${q[0]}${q[1 + ((r.answers || [])[i] || 0)]}` : '';
    }).join(' ') },
  { key: 'cc_voice',    label: '语音留言', emoji: '🎙', page: 'notes',
    title: r => `${r.who || '我们'} 的语音`, body: r => (r.dur ? r.dur + '″' : ''), date: r => r.created },
];

function snippetOf(text, kw) {
  const t = (text || '').replace(/\s+/g, ' ');
  const i = t.toLowerCase().indexOf(kw);
  if (i < 0) return t.slice(0, 52);
  return (i > 12 ? '…' : '') + t.slice(Math.max(0, i - 12), i + 42) + '…';
}

/* v1.9.1：⌘K 面板的「快速前往」分组（17 个页面全可达） */
const NAV_GROUPS = [
  {
    name: '记录', items: [
      { page: 'daily', emoji: '📔', name: '日常记录', desc: '写一条今天' },
      { page: 'wishes', emoji: '🌠', name: '心愿清单', desc: '一起实现的愿望' },
      { page: 'capsules', emoji: '⏳', name: '时光胶囊', desc: '写给未来' },
      { page: 'notes', emoji: '💌', name: '悄悄话 · 语音', desc: '贴在冰箱上的小纸条' },
      { page: 'letter', emoji: '💌', name: '情书', desc: '一封封慢慢写' },
    ]
  },
  {
    name: '回忆', items: [
      { page: 'memories', emoji: '🖼', name: '回忆相册', desc: '照片墙 · 视频' },
      { page: 'story', emoji: '🎞', name: '我们的故事', desc: '按时间线看全部' },
      { page: 'anniversary', emoji: '🎂', name: '纪念日', desc: '倒计时 · 提醒' },
      { page: 'calendar', emoji: '📅', name: '日历', desc: '全年一览' },
      { page: 'year', emoji: '🎞', name: '年度报告', desc: '这一年 + 分享长图' },
      { page: 'week', emoji: '📅', name: '这一周', desc: '周报' },
    ]
  },
  {
    name: '玩 · 工具', items: [
      { page: 'home', emoji: '🏠', name: '首页', desc: '天数 · 今日一句 · 小团子' },
      { page: 'quiz', emoji: '❓', name: '问答', desc: '默契小考 · 每日一题' },
      { page: 'game', emoji: '🎮', name: '小游戏', desc: '记忆翻牌 · 默契猜词' },
      { page: 'map', emoji: '🗺', name: '足迹地图', desc: '我们去过的地方' },
      { page: 'stats', emoji: '📈', name: '数据', desc: '看板 · zip · 展示页' },
      { page: 'festival', emoji: '🎄', name: '节日', desc: '节日庆祝页' },
    ]
  },
];

function runSearch(q) {
  const res = document.getElementById('searchRes');
  const kw = (q || '').trim().toLowerCase();
  if (!kw) {
    res.innerHTML = NAV_GROUPS.map(g => `
      <div class="search-group">
        <div class="search-gt">${g.name}</div>
        <div class="nav-grid">
          ${g.items.map(it => `<button class="search-item nav-item" data-page="${it.page}">
            <span class="ni-e">${esc(it.emoji)}</span>
            <span class="ni-t">${it.name}</span>
            <span class="ni-d">${it.desc}</span>
          </button>`).join('')}
        </div>
      </div>`).join('') +
      `<div class="search-hint">↑↓ 选择 · Enter 打开 · Esc 关闭 · 直接打字就搜全部记录</div>`;
    res.querySelectorAll('.search-item').forEach(b => b.onclick = () => {
      closeSearch();
      location.hash = '#' + b.dataset.page;
    });
    return;
  }
  let total = 0;
  const html = [];
  SEARCH_KINDS.forEach(k => {
    const list = Store.get(k.key, []) || [];
    const hits = list.filter(r => ((k.title(r) || '') + ' ' + (k.body(r) || '')).toLowerCase().includes(kw));
    if (!hits.length) return;
    total += hits.length;
    html.push(`<div class="search-group">
      <div class="search-gt">${esc(k.emoji)} ${esc(k.label)} · ${hits.length} 条</div>
      ${hits.slice(0, 8).map(r => `
        <button class="search-item" data-page="${k.page}">
          <span class="si-title">${esc(k.title(r) || '无题')}</span>
          <span class="si-body">${esc(snippetOf(k.body(r), kw))}</span>
          <span class="si-date">${esc(k.date(r) || '')}</span>
        </button>`).join('')}
    </div>`);
  });
  res.innerHTML = total ? html.join('')
    : `<div class="search-hint">没找到「${esc(q)}」相关的内容 ˙ᜊ˙</div>`;
  res.querySelectorAll('.search-item').forEach(b => b.onclick = () => {
    closeSearch();
    location.hash = '#' + b.dataset.page;
  });
}

function openSearch() {
  const ov = document.getElementById('searchOv');
  ov.hidden = false;
  const inp = document.getElementById('searchInput');
  inp.value = '';
  runSearch('');
  setTimeout(() => inp.focus(), 30);
}

function closeSearch() {
  document.getElementById('searchOv').hidden = true;
}

/* ---------- 情书朗读 TTS（v1.6.8） ---------- */
function updateSpeakBtn(on) {
  const b = document.getElementById('lvSpeak');
  if (b) b.textContent = on ? '⏹ 停止朗读' : '🔊 朗读';
}

function speakLetter() {
  if (!('speechSynthesis' in window)) { toast('这个浏览器不支持朗读 ˙ᜊ˙'); return; }
  const ss = window.speechSynthesis;
  if (ss.speaking) { ss.cancel(); updateSpeakBtn(false); return; }
  if (!letterCur || !letterCur.text) { toast('这封信还没有正文呀'); return; }
  const text = `${letterCur.title ? letterCur.title + '。' : ''}${letterCur.text}`;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  u.rate = 0.95;
  u.pitch = 1.05;
  u.onend = () => updateSpeakBtn(false);
  u.onerror = () => updateSpeakBtn(false);
  ss.cancel();
  ss.speak(u);
  updateSpeakBtn(true);
}

function stopSpeak() {
  try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) {}
  updateSpeakBtn(false);
}

/* ---------- 情书（v1.5.2） ---------- */
let letterCur = null;

function renderLetters() {
  const list = Store.get('cc_letters', []) || [];
  const box = document.getElementById('letterList');
  if (!box) return;
  const cnt = document.getElementById('letterCount');
  if (cnt) cnt.textContent = list.length ? `共 ${list.length} 封情书 · 写给彼此的话` : '';
  document.getElementById('letterEmpty').hidden = list.length > 0;
  let idx = 0;
  box.innerHTML = list.slice().sort((a, b) => (b.created || '').localeCompare(a.created || '')).map(l => `
    <div class="letter-item reveal" style="--i:${idx++ % 8}" onclick="openLetterView('${escAttr(l.id)}')">
      <div class="letter-cap">致 ${esc(l.to || 'TA')}</div>
      <div class="letter-title">${esc(l.title || '无题')}</div>
      <div class="letter-ex">${esc((l.text || '').replace(/\n/g, ' ')).slice(0, 80)}</div>
      <div class="letter-date">${esc(l.from || '')} · ${fmtDate(l.created)}</div>
    </div>`).join('');
  markSeen('letters');
}

function openLetterView(id) {
  const l = (Store.get('cc_letters', []) || []).find(x => x.id === id);
  if (!l) return;
  letterCur = l;
  document.getElementById('lvTo').textContent = `致 ${l.to || 'TA'}：`;
  document.getElementById('lvTitle').textContent = l.title || '无题';
  document.getElementById('lvText').textContent = l.text || '';
  document.getElementById('lvSign').textContent = `${l.from || '我'}  ·  ${fmtDate(l.created)}`;
  document.getElementById('letterView').hidden = false;
  const paper = document.getElementById('lvPaper');
  paper.style.animation = 'none';
  void paper.offsetWidth;          // 重启动画
  paper.style.animation = '';
}

function closeLetterView() {
  document.getElementById('letterView').hidden = true;
  if (typeof stopSpeak === 'function') stopSpeak();
  letterCur = null;
}

function delLetter() {
  if (!letterCur) return;
  if (!confirm('删掉这封情书吗？')) return;
  const dead = letterCur;
  const arr = (Store.get('cc_letters', []) || []).filter(x => x.id !== dead.id);
  Store.set('cc_letters', arr);
  addGone('cc_letters', dead.id);
  Sync.push('cc_letters', arr);
  closeLetterView();
  renderLetters();
  toast('删掉啦');
}

function openLetterModal(id = null) {
  const l = id ? (Store.get('cc_letters', []) || []).find(x => x.id === id) : null;
  const people = [CC.BOY.name, CC.GIRL.name];
  modalState.letterTo = l ? l.to : (meCode() ? otherName() : CC.GIRL.name);
  modalState.letterFrom = l ? l.from : (meCode() ? meName() : CC.BOY.name);

  openModal(l ? '编辑情书' : '写一封情书 💌', `
    <div class="f-field"><label class="f-label">写给谁</label>
      <div class="f-emoji-row" id="f_lt_to">
        ${people.map(p => `<button class="f-chip ${modalState.letterTo === p ? 'on' : ''}" data-p="${p}">${p}</button>`).join('')}
      </div></div>
    <div class="f-field"><label class="f-label">标题</label>
      <input class="f-input" id="f_lt_title" maxlength="30" placeholder="比如：写给一年后的你" value="${l ? escAttr(l.title) : ''}"></div>
    <div class="f-field"><label class="f-label">正文</label>
      <textarea class="f-textarea" id="f_lt_text" maxlength="3000" style="min-height:170px"
        placeholder="想说的话，慢慢写…">${l ? esc(l.text || '') : ''}</textarea></div>
    <div class="f-field"><label class="f-label">署名</label>
      <div class="f-emoji-row" id="f_lt_from">
        ${people.map(p => `<button class="f-chip ${modalState.letterFrom === p ? 'on' : ''}" data-p="${p}">${p}</button>`).join('')}
      </div></div>
  `, () => {
    const title = (document.getElementById('f_lt_title').value || '').trim();
    const text = (document.getElementById('f_lt_text').value || '').trim();
    if (!title) { toast('给这封信起个标题吧 ˙ᗜ˙'); return false; }
    if (!text) { toast('写点内容呀，TA 会看到的 ♡'); return false; }
    const rec = { id: l ? l.id : uid(), title, text, to: modalState.letterTo, from: modalState.letterFrom, created: l ? l.created : todayStr() };
    const arr = Store.get('cc_letters', []) || [];
    const i = arr.findIndex(x => x.id === rec.id);
    if (i >= 0) arr[i] = rec; else arr.unshift(rec);
    if (!safeStoreSet('cc_letters', arr)) return false;
    Sync.push('cc_letters', arr);
    renderLetters();
    toast(l ? '改好啦 ♡' : '情书已寄出 💌');
    return true;
  });

  const bind = (sel, key) => document.querySelectorAll(sel + ' .f-chip').forEach(b => b.onclick = () => {
    document.querySelectorAll(sel + ' .f-chip').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    modalState[key] = b.dataset.p;
  });
  bind('#f_lt_to', 'letterTo');
  bind('#f_lt_from', 'letterFrom');
}

/* ---------- 开屏动画（v1.5.1 · v2.1.0：可点击跳过 + 减少动效时直接不演） ---------- */
function showSplash() {
  const el = document.getElementById('splash');
  if (!el) return;
  if (sessionStorage.getItem('cc_splash_done') === '1') return;
  sessionStorage.setItem('cc_splash_done', '1');
  /* 减少动效：闪屏对前庭/认知敏感用户最伤 → 直接跳过 */
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const line = document.getElementById('splashLine');
  if (line) line.textContent = `从 ${fmtDate(startDate())} 开始`;
  el.hidden = false;
  const close = () => {
    clearTimeout(t);
    el.classList.add('out');
    setTimeout(() => { el.hidden = true; el.classList.remove('out'); }, 520);
  };
  const t = setTimeout(close, 1250);
  el.addEventListener('click', close, { once: true });   /* v2.1.0：点一下就进 */
}

/* ---------- 首页：我们的封面（v1.5.1） ---------- */
function renderCover() {
  const cover = Store.get('cc_cover');
  const box = document.getElementById('homeCover');
  const empty = document.getElementById('coverEmptyBtn');
  if (!box || !empty) return;
  if (cover) {
    box.hidden = false; empty.hidden = true;
    const img = document.getElementById('homeCoverImg');
    if (img.getAttribute('src') !== cover) img.src = cover;
    document.getElementById('homeCoverCap').textContent = Store.get('cc_cover_cap') || '我们的小家';
  } else {
    box.hidden = true; empty.hidden = false;
  }
}

function pickCover() {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = async () => {
    const f = inp.files[0];
    if (!f) return;
    toast('处理封面中…');
    try {
      let img = await compressImage(f, 1600, 0.85);
      if (Sync.enabled()) { const url = await Sync.uploadPhoto(img); if (url) img = url; }
      Store.set('cc_cover', img);
      Sync.push('cc_cover', img);
      renderHome();
      toast('封面换好啦 ♡');
    } catch (e) { toast('这张照片读不出来，换一张试试'); }
  };
  inp.click();
}

function removeCover() {
  if (!Store.get('cc_cover')) return;
  if (!confirm('去掉首页封面吗？')) return;
  Store.set('cc_cover', '');
  Sync.push('cc_cover', '');
  renderHome();
  toast('封面已移除');
}

/* ---------- 键盘：Esc 关弹窗 / n 写记录 / 「/」搜日常（v1.5.0） ---------- */
document.addEventListener('keydown', e => {
  const tg = e.target || {};
  const tag = String(tg.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || tg.isContentEditable;

  if (e.key === 'Tab') trapModalFocus(e);            // v1.5.9：焦点锁在弹窗里

  // v1.5.5：Ctrl/⌘ + K 打开全局搜索
  if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') { e.preventDefault(); openSearch(); return; }

  if (e.key === 'Escape') {
    const mev = document.getElementById('mvex');
    if (mev && !mev.hidden) { MovieExport.close(); return; }
    const so = document.getElementById('searchOv');
    if (so && !so.hidden) { closeSearch(); return; }
    const mo = document.getElementById('movie');
    if (mo && !mo.hidden) { Movie.close(); return; }          // v1.6.0：Esc 退出小电影
    const lv = document.getElementById('letterView');
    if (lv && !lv.hidden) { closeLetterView(); return; }
    const mask = document.getElementById('modalMask');
    if (mask && !mask.hidden) { closeModal(); return; }
  }
  // v1.6.0：小电影里的左右方向键
  const mo2 = document.getElementById('movie');
  if (mo2 && !mo2.hidden) {
    if (e.key === 'ArrowLeft') { Movie.prev(); return; }
    if (e.key === 'ArrowRight') { Movie.next(); return; }
    if (e.key === ' ') { e.preventDefault(); Movie.setPlaying(!Movie.isPlaying()); return; }
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;

  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openDailyModal(); }
  if (e.key === '/') {
    e.preventDefault();
    if (location.hash !== '#daily') location.hash = '#daily';
    setTimeout(() => { const s = document.getElementById('dailySearch'); if (s) s.focus(); }, 80);
  }
});

/* ---------- Service Worker：离线 + 可装到桌面（v1.3.0，仅 https 生效） ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

/* ---------- 夜间模式（v1.3.4） ---------- */
function applyTheme(t) {
  const dark = t === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  const btn = document.getElementById('themeToggle');
  if (btn) btn.textContent = dark ? '☀️' : '🌙';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#111529' : '#FAF7F2');
}

(function initTheme() {
  let t = null;
  try { t = localStorage.getItem('cc_theme'); } catch {}
  if (!t) {
    t = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }
  applyTheme(t);
  document.addEventListener('DOMContentLoaded', () => {
    const btn = document.getElementById('themeToggle');
    if (!btn) return;
    btn.onclick = () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('cc_theme', next); } catch {}
      applyTheme(next);
      if (typeof toast === 'function') {
        toast(next === 'dark' ? '夜里也要好好看星星 🌙' : '回到奶油色啦 ☀️');
      }
    };
  });
})();

/* ---------- 体验打磨：滚动进度条 / 回到顶部 / 空状态 CTA（v1.6.11） ---------- */
document.addEventListener('DOMContentLoaded', () => {
  const prog = document.getElementById('scrollProg');
  const toTop = document.getElementById('toTop');
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const h = document.documentElement.scrollHeight - window.innerHeight;
      const p = h > 0 ? Math.min(100, Math.max(0, window.scrollY / h * 100)) : 0;
      if (prog) prog.style.transform = 'scaleX(' + (p / 100) + ')';   /* v2.1.1：scaleX 代替 width（滚动时不再每帧重排） */
      if (toTop) toTop.classList.toggle('on', window.scrollY > 480);
    });
  }, { passive: true });
  if (toTop) toTop.onclick = () => window.scrollTo({ top: 0, behavior: (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'auto' : 'smooth' });

  // 空状态里的「＋ 去写一条」按钮
  document.addEventListener('click', e => {
    const b = e.target.closest('.empty-cta[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'cap') openCapsuleModal();
    else if (act === 'note') openNoteModal();
    else if (act === 'letter') openLetterModal();
  });
});

/* ---------- 全局搜索的绑定（v1.5.5） ---------- */
document.addEventListener('DOMContentLoaded', () => {
  const sb = document.getElementById('searchBtn');
  if (sb) sb.onclick = () => openSearch();
  const sc = document.getElementById('searchClose');
  if (sc) sc.onclick = () => closeSearch();
  const si = document.getElementById('searchInput');
  if (si) si.addEventListener('input', () => {
    clearTimeout(window.__sTimer);
    window.__sTimer = setTimeout(() => runSearch(si.value), 120);
  });
  const ov = document.getElementById('searchOv');
  if (ov) {
    ov.addEventListener('click', e => { if (e.target === ov) closeSearch(); });
    /* v1.9.1：↑↓ 在结果 / 快速前往之间走，Enter 打开，直接打字就回到输入框 */
    ov.addEventListener('keydown', e => {
      const items = [...document.querySelectorAll('#searchRes .search-item')];
      if (!items.length) return;
      const i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1 + items.length) % items.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
      else if (e.key === 'Enter' && i >= 0) { e.preventDefault(); items[i].click(); }
      else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && document.activeElement !== si && si) {
        si.focus();
      }
    });
  }
  runSearch('');
  // v1.5.7：皮肤
  try { applySkin(localStorage.getItem('cc_skin') || 'cream'); } catch (e) {}
  const sk = document.getElementById('skinBtn');
  if (sk) sk.onclick = () => openSkinPicker();
  // v1.5.8：小团子按钮
  const pf = document.getElementById('petFeed');
  if (pf) pf.onclick = () => petAct('feed');
  const pp = document.getElementById('petPat');
  if (pp) pp.onclick = () => petAct('pat');
  const pl = document.getElementById('petPlay');
  if (pl) pl.onclick = () => petAct('play');
  // v1.6.0：小电影
  const bm = document.getElementById('btnMovie');
  if (bm) bm.onclick = () => Movie.open();
  const mc = document.getElementById('mvClose');
  if (mc) mc.onclick = () => Movie.close();
  const mpv = document.getElementById('mvPrev');
  if (mpv) mpv.onclick = () => Movie.prev();
  const mnx = document.getElementById('mvNext');
  if (mnx) mnx.onclick = () => Movie.next();
  const mpl = document.getElementById('mvPlay');
  if (mpl) mpl.onclick = () => { Movie.setPlaying(!Movie.isPlaying()); };
  const mve = document.getElementById('mvExport');
  if (mve) mve.onclick = () => MovieExport.open();
  const mvc = document.getElementById('mvexCancel');
  if (mvc) mvc.onclick = () => MovieExport.close();
  const mmu = document.getElementById('mvMusic');
  if (mmu) mmu.onclick = () => {
    const on = MovieMusic.toggle();
    mmu.style.opacity = on ? '1' : '.45';
    toast(on ? '背景音乐开啦 🎵' : '背景音乐关啦');
  };
});
