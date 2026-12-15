/* ============================================================
   sync.js · Supabase 在线同步（可选）
   · 在 data/config.js 里填 SUPABASE_URL / ANON_KEY 即开启云端同步
   · 不填 = 纯本地，页面照常工作
   · 逻辑：本地写 -> 立即推远端（upsert 全量）；载入时拉远端覆盖本地
   · 表结构（自动确保，首次 push 时由用户在 Supabase 建表，见 README）：
       cc_data (key text primary key, value jsonb, updated_at timestamptz)
   ============================================================ */

const Sync = (() => {
  let db = null, ready = null;

  function enabled() {
    return typeof CONFIG !== 'undefined' && CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY;
  }

  /* 按需动态加载 Supabase SDK（未配置时不加载，CDN 失败也不阻塞本地功能） */
  function loadSDK() {
    return new Promise(resolve => {
      if (window.supabase) return resolve(true);
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
      s.onload = s.onerror = () => resolve(typeof window.supabase !== 'undefined');
      document.head.appendChild(s);
    });
  }

  function init() {
    if (!enabled()) { ready = Promise.resolve(false); return ready; }
    ready = loadSDK().then(ok => {
      if (!ok) { console.warn('[sync] SDK 加载失败，退回本地模式'); return false; }
      try {
        db = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
        return true;
      } catch (e) {
        console.warn('[sync] 初始化失败，退回本地模式', e);
        return false;
      }
    });
    return ready;
  }

  /* 推送：把一个 key 的数据 upsert 到 cc_data */
  async function push(key, value) {
    const ok = await ready;
    if (!ok) return;
    try {
      await db.from('cc_data')
        .upsert({ key, value, updated_at: new Date().toISOString() },
                { onConflict: 'key' });
      Store.set('cc_sync_ts_' + key, Date.now());   // 记录本地推送时间，pull 时比较用
    } catch (e) { console.warn('[sync] push 失败（本地数据不受影响）', e); }
  }

  /* 拉取：启动时同步所有 key（远端较新才覆盖本地） */
  async function pullAll(keys) {
    const ok = await ready;
    if (!ok) return;
    try {
      const { data, error } = await db.from('cc_data').select('key, value, updated_at').in('key', keys);
      if (error) throw error;
      (data || []).forEach(row => {
        const local = Store.get(row.key);
        const localTime = local ? (Store.get('cc_sync_ts_' + row.key) || 0) : 0;
        const remoteTime = row.updated_at ? Date.parse(row.updated_at) : 0;
        if (remoteTime > localTime) Store.set(row.key, row.value);
      });
    } catch (e) { console.warn('[sync] pull 失败（使用本地数据）', e); }
  }

  return { init, push, pullAll, enabled };
})();
