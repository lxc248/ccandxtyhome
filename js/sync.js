/* ============================================================
   sync.js · Supabase 在线同步（v1.2.0）
   · 在 js/config.js 里填 SUPABASE_URL / SUPABASE_ANON_KEY 即开启云端同步
   · 安全：每个请求都带 x-cc-key 请求头（= 你们的暗号）
     数据库 RLS 只放行「带对暗号」的请求 → 没有暗号，谁读都是空
   · 逻辑：本地写 → 立即推远端（upsert 全量）；载入时拉远端覆盖本地
   · 表结构：cc_data (key text primary key, value jsonb, updated_at timestamptz)
   ============================================================ */

const Sync = (() => {
  let db = null, ready = null;

  function enabled() {
    return typeof CONFIG !== 'undefined' && CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY;
  }
  /* 本机记住的暗号（解锁成功后写入） */
  function dataKey() { return Store.get('cc_data_key') || ''; }

  /* 按需动态加载 Supabase SDK（未配置时不加载，CDN 失败也不阻塞本地功能）
     v2.0.3：锁定版本 + SRI 校验（CDN 被污染也加载不进来） */
  const SDK_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js';
  const SDK_SRI = 'sha384-FwcSWLQVADltHPNUvAcFYVAWQOxfo21+ooyn1d4/w2k41CctUzs4Fn9o3nO11RE7';
  function loadSDK() {
    return new Promise(resolve => {
      if (window.supabase) return resolve(true);
      const s = document.createElement('script');
      s.src = SDK_URL;
      s.integrity = SDK_SRI;         // ★ 内容对不上就拒绝执行
      s.crossOrigin = 'anonymous';
      s.onload = s.onerror = () => resolve(typeof window.supabase !== 'undefined');
      document.head.appendChild(s);
    });
  }

  function init() {
    if (!enabled()) { ready = Promise.resolve(false); return ready; }
    ready = loadSDK().then(ok => {
      if (!ok) { console.warn('[sync] SDK 加载失败，退回本地模式'); return false; }
      try {
        db = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { 'x-cc-key': dataKey() } },   // ★ 暗号：每个请求都带
        });
        return true;
      } catch (e) {
        console.warn('[sync] 初始化失败，退回本地模式', e);
        return false;
      }
    });
    return ready;
  }

  /* 用暗号直连云端验证：true = 暗号对 / false = 不对 / null = 网络问题 */
  async function checkKey(key) {
    if (!enabled()) return null;
    try {
      const url = CONFIG.SUPABASE_URL.replace(/\/+$/, '') +
        '/rest/v1/cc_data?select=key&key=eq.__check&limit=1';
      const r = await fetch(url, {
        headers: {
          apikey: CONFIG.SUPABASE_ANON_KEY,
          Authorization: 'Bearer ' + CONFIG.SUPABASE_ANON_KEY,
          'x-cc-key': key,
        },
      });
      if (!r.ok) return null;
      const rows = await r.json();
      return Array.isArray(rows) && rows.length > 0;
    } catch (e) { return null; }
  }

  /* ---------- 照片上传到 Supabase Storage（v1.3.9） ----------
     桶：cc-photos（私有 + 只认暗号，见 SUPABASE_SQL.md）
     · 成功 → 返回带签名的图片 URL（存进记录里，localStorage 只留短链接）
     · 失败（桶还没建 / 没权限）→ 返回 null，调用方退回 base64 内嵌（老逻辑） */
  let storageOK = null;   // null 未知 / true 可用 / false 不可用

  async function uploadPhoto(dataUrl) {
    const ok = await ready;
    if (!ok || storageOK === false) return null;
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const up = await db.storage.from('cc-photos').upload(path, blob, { contentType: blob.type });
      if (up.error) { storageOK = false; console.warn('[sync] 照片上传失败（桶未建？）→ 退回内嵌', up.error.message); return null; }
      storageOK = true;
      const sg = await db.storage.from('cc-photos').createSignedUrl(path, 60 * 60 * 24 * 365 * 5); // 5 年
      if (sg.error || !sg.data) return null;
      return sg.data.signedUrl;
    } catch (e) {
      storageOK = false;
      console.warn('[sync] 照片上传异常 → 退回内嵌', e && e.message);
      return null;
    }
  }

  /* 上传任意 Blob（视频用，v1.5.4）：同样进 cc-photos 桶，返回签名 URL */
  async function uploadFile(blob) {
    const ok = await ready;
    if (!ok || storageOK === false) return null;
    try {
      const ext = (blob.type.split('/')[1] || 'bin').replace('jpeg', 'jpg');
      const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const up = await db.storage.from('cc-photos').upload(path, blob, { contentType: blob.type });
      if (up.error) { storageOK = false; console.warn('[sync] 文件上传失败（桶未建？）', up.error.message); return null; }
      storageOK = true;
      const sg = await db.storage.from('cc-photos').createSignedUrl(path, 60 * 60 * 24 * 365 * 5);
      if (sg.error || !sg.data) return null;
      return sg.data.signedUrl;
    } catch (e) {
      storageOK = false;
      console.warn('[sync] 文件上传异常', e && e.message);
      return null;
    }
  }

  /* 推送：把一个 key 的数据 upsert 到 cc_data */
  async function push(key, value) {
    const ok = await ready;
    if (!ok) return;
    try {
      /* v2.0.0：数组类推送前给"改过的"记录盖上更新时间（元素级 LWW 的依据） */
      if (ARRAY_KEYS.includes(key) && Array.isArray(value)) stampChanged(key, value);
      await db.from('cc_data')
        .upsert({ key, value, updated_at: new Date().toISOString() },
                { onConflict: 'key' });
      Store.set('cc_sync_ts_' + key, Date.now());   // 记录本地推送时间，pull 时比较用
    } catch (e) { console.warn('[sync] push 失败（本地数据不受影响）', e); }
  }

  /* 数组类数据：按 id 合并（避免两台设备互相覆盖） */
  const ARRAY_KEYS = ['cc_daily', 'cc_wishes', 'cc_capsules', 'cc_notes', 'cc_anniv', 'cc_letters', 'cc_guess', 'cc_say'];

  /* ---------- v2.0.0：元素级 LWW（更不会被对方覆盖） ---------- */
  /* 每条记录的时间：优先 updatedAt，其次老数据里的 ts */
  function recTime(x) { return Number((x && (x.updatedAt || x.ts)) || 0) || 0; }

  /* 推送前：和"上次推过的快照"比，谁的内容变了就给谁盖上 updatedAt
     （快照只存本机 localStorage，不额外占云端；换设备/清缓存后只是退化成"最后推的赢"） */
  function stampChanged(key, list) {
    try {
      const raw = localStorage.getItem('cc_pushsnap_' + key);
      const snap = raw ? JSON.parse(raw) : [];
      const m = new Map();
      (Array.isArray(snap) ? snap : []).forEach(x => { if (x && x.id) m.set(x.id, JSON.stringify(x)); });
      const now = Date.now();
      list.forEach(x => {
        if (!x || !x.id) return;
        if (m.get(x.id) !== JSON.stringify(x)) x.updatedAt = now;
      });
      localStorage.setItem('cc_pushsnap_' + key, JSON.stringify(list));
    } catch (e) { /* 快照失败不影响推送 */ }
    return list;
  }

  /* 已删清单（删过的 id）合并：{ key: [id, ...] } 取并集 */
  function mergeGone(a, b) {
    const out = {};
    [a, b].forEach(t => {
      if (!t || typeof t !== 'object') return;
      Object.keys(t).forEach(k => {
        const list = Array.isArray(t[k]) ? t[k] : [];
        out[k] = Array.from(new Set([...(out[k] || []), ...list])).slice(-300);   // 上限 300，防无限增长
      });
    });
    return out;
  }

  /* 对象型数据合并：远端优先，但本地独有的键保留（v1.4.5） */
  function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
  function deepMerge(a, b) {
    if (!isObj(a) || !isObj(b)) return (b === undefined ? a : b);
    const out = { ...a };
    Object.keys(b).forEach(k => {
      out[k] = (isObj(out[k]) && isObj(b[k])) ? deepMerge(out[k], b[k]) : b[k];
    });
    return out;
  }

  /* 拉取：启动时同步所有 key
     · 数组类 → 按 id 求并集（本地缺的补上、删过的去掉），有差异就回写云端
     · 对象型 → 深合并（远端优先，本地独有的键保留）有差异就回写云端
     · 其它   → 远端较新才覆盖本地 */
  async function pullAll(keys) {
    const ok = await ready;
    if (!ok) return;
    try {
      const { data, error } = await db.from('cc_data').select('key, value, updated_at').in('key', keys);
      if (error) throw error;
      const rows = {};
      (data || []).forEach(r => { rows[r.key] = r; });

      // 已删清单两端取并集
      const gone = mergeGone(Store.get('cc_gone', {}) || {}, (rows['cc_gone'] && rows['cc_gone'].value) || {});
      if (Object.keys(gone).length) Store.set('cc_gone', gone);

      for (const key of keys) {
        if (key === 'cc_gone') continue;
        const row = rows[key];
        if (!row) continue;

        const local = Store.get(key);
        const localTime = local ? (Store.get('cc_sync_ts_' + key) || 0) : 0;
        const remoteTime = row.updated_at ? Date.parse(row.updated_at) : 0;

        if (ARRAY_KEYS.includes(key) && Array.isArray(row.value)) {
          /* v2.0.0：元素级 LWW
             · 只在一端有的 → 直接要
             · 两端都有且内容一样 → 不动
             · 两端都有但内容不同 → 比 updatedAt（没时间戳就看"谁最后推过"）
             · 删过的（cc_gone）→ 不要
             · 合并结果 ≠ 远端 → 回写云端（修掉 old sameIds 只比 id 不比内容的漏推 bug） */
          const remoteArr = row.value;
          const localArr = Array.isArray(local) ? local : [];
          const rmap = new Map(), lmap = new Map();
          remoteArr.forEach(x => { if (x && x.id) rmap.set(x.id, x); });
          localArr.forEach(x => { if (x && x.id) lmap.set(x.id, x); });
          const dead = new Set(gone[key] || []);
          const localWins = localTime > remoteTime;
          const order = [];
          rmap.forEach((_, id) => order.push(id));
          lmap.forEach((_, id) => { if (!rmap.has(id)) order.push(id); });

          const merged = [];
          order.forEach(id => {
            if (dead.has(id)) return;
            const r = rmap.get(id), l = lmap.get(id);
            if (!r) { merged.push(l); return; }
            if (!l) { merged.push(r); return; }
            const same = JSON.stringify(r) === JSON.stringify(l);
            if (same) { merged.push(r); return; }
            const rt = recTime(r), lt = recTime(l);
            if (rt && lt && rt !== lt) { merged.push(rt > lt ? r : l); return; }
            merged.push(localWins ? l : r);
          });

          Store.set(key, merged);
          if (JSON.stringify(merged) !== JSON.stringify(remoteArr)) push(key, merged);
        } else if (isObj(row.value)) {
          const merged = deepMerge(local, row.value);
          const changed = JSON.stringify(merged) !== JSON.stringify(row.value);
          if (changed) { Store.set(key, merged); push(key, merged); }
          else if (remoteTime > localTime) Store.set(key, row.value);
        } else if (remoteTime > localTime) {
          Store.set(key, row.value);
        }
      }
    } catch (e) { console.warn('[sync] pull 失败（使用本地数据）', e); }
  }

  return { init, push, pullAll, enabled, checkKey, dataKey, uploadPhoto, uploadFile };
})();
