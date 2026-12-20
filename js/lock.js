/* ============================================================
   lock.js · 暗号门（云端校验 · v1.2.0）
   · 暗号：不写在代码里（只有你们俩知道，由云端 RLS 校验）
   · 验证方式：直接问 Supabase —— 请求头 x-cc-key = 暗号
     数据库 RLS 只放行「带对暗号」的请求 → 对=能查到 __check 行，错=返回空
   · 通过后暗号存本机 localStorage.cc_data_key（下次本机直接比对，不用联网）
   · 连续输错 5 次 → 锁 10 分钟
   · 没有「忘记暗号 / 重置」入口（谁都不能把暗号改回默认）
   ============================================================ */

const Lock = (() => {
  const els = {};

  /* ---- 失败限流：5 次错 → 锁 10 分钟 ---- */
  const FAIL_KEY = 'cc_lock_fails';
  const LOCK_MS = 10 * 60 * 1000;
  const MAX_FAIL = 5;

  function fails() { return Store.get(FAIL_KEY, { n: 0, until: 0 }) || { n: 0, until: 0 }; }
  function lockLeftMin() {
    const f = fails();
    return (f.until && Date.now() < f.until) ? Math.ceil((f.until - Date.now()) / 60000) : 0;
  }
  function addFail() {
    const f = fails();
    const n = (f.n || 0) + 1;
    if (n >= MAX_FAIL) Store.set(FAIL_KEY, { n: 0, until: Date.now() + LOCK_MS });
    else Store.set(FAIL_KEY, { n, until: 0 });
  }
  function clearFail() { Store.set(FAIL_KEY, { n: 0, until: 0 }); }

  /* v2.0.6：锁定期间把输入框/按钮真的禁用掉（以前还能一直按）+ 到点自动恢复 */
  let lockTimer = null;
  function setLockedUI(leftMin) {
    if (!els.input) return;
    if (leftMin > 0) {
      els.input.disabled = true;
      els.btn.disabled = true;
      clearTimeout(lockTimer);
      lockTimer = setTimeout(() => {
        els.input.disabled = false;
        els.btn.disabled = false;
        els.hint.textContent = '可以再试啦 ♡';
        try { els.input.focus(); } catch (e) {}
      }, leftMin * 60000);
    } else {
      els.input.disabled = false;
      els.btn.disabled = false;
    }
  }

  /* ---- v2.0.1：本机暗号指纹（SHA-256）—— 断网 / Supabase 不通时也能进 ---- */
  const HASH_KEY = 'cc_key_hash';
  async function keyHash(s) {
    try {
      if (!(self.crypto && crypto.subtle)) return '';
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('cc-home|' + s));
      return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (e) { return ''; }
  }
  async function rememberKey(val) {
    const h = await keyHash(val);
    if (h) { try { Store.set(HASH_KEY, h); } catch (e) {} }
  }
  async function hashMatches(val) {
    const h = Store.get(HASH_KEY);
    if (!h) return false;
    return (await keyHash(val)) === h;
  }

  function init(onUnlock) {
    els.screen = document.getElementById('lock-screen');
    els.card   = document.getElementById('lockCard');
    els.input  = document.getElementById('lock-input');
    els.btn    = document.getElementById('lock-btn');
    els.hint   = document.getElementById('lock-hint');

    // 本会话已解锁 且 本机存着暗号 → 直接进
    if (sessionStorage.getItem('cc_unlocked') === '1' && Store.get('cc_data_key')) {
      open(onUnlock);
      return;
    }
    sessionStorage.removeItem('cc_unlocked');

    els.input.addEventListener('keydown', e => { if (e.key === 'Enter') tryUnlock(onUnlock); });
    els.btn.addEventListener('click', () => tryUnlock(onUnlock));
    els.input.focus();
    const _left = lockLeftMin();                    // v2.0.6：上次锁还没到期 → 直接禁用
    if (_left) { els.hint.textContent = `试错太多次啦，${_left} 分钟后再试 ⏳`; setLockedUI(_left); }
  }

  async function tryUnlock(onUnlock) {
    const val = els.input.value.trim();
    if (!val) { shake(); return; }

    const left = lockLeftMin();
    if (left) { shake(`试错太多次啦，${left} 分钟后再试 ⏳`); setLockedUI(left); return; }

    const saved = Store.get('cc_data_key');
    let ok;

    if (saved && val === saved) {
      ok = true;                                    // 本机已存过这个暗号 → 直接过
    } else if (Sync.enabled()) {
      ok = await Sync.checkKey(val);                // 直接问云端：暗号对不对
      if (ok === null) {
        /* v2.0.1：连不上云端 → 用本机指纹兜底（不用被锁在门外） */
        if (await hashMatches(val)) ok = true;
        else { shake('连不上云端，检查一下网络再试'); return; }
      }
    } else if (await hashMatches(val)) {
      ok = true;                                    // v2.0.1：没配云端但有本机指纹
    } else {
      shake('云端没配置，暂时进不去 ˙ᗜ˙');
      return;
    }

    if (ok) {
      Store.set('cc_data_key', val);
      rememberKey(val);
      sessionStorage.setItem('cc_unlocked', '1');
      clearFail();
      toast('欢迎回家 ♡');
      open(onUnlock);
    } else {
      addFail();
      const l = lockLeftMin();
      shake(l ? `暗号不对…试错太多，${l} 分钟后再试` : '暗号不对哦，再想想 ˃̣̣̥᷄⌓˂̣̣̥᷅');
      if (l) { setLockedUI(l); return; }             // v2.0.6：锁了就把输入禁用掉
      els.input.select();
    }
  }

  function shake(msg) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) {
      /* v2.1.0：减少动效 → 不摇晃，提示文字已足够（audit：连续输错连续 ±12px 摇晃） */
      if (msg) els.hint.textContent = msg;
      return;
    }
    if (msg) els.hint.textContent = msg;
    els.card.classList.remove('shake');
    void els.card.offsetWidth;           // 重置动画
    els.card.classList.add('shake');
  }

  function open(onUnlock) {
    els.screen.style.display = 'none';
    const app = document.getElementById('app');
    app.hidden = false;
    onUnlock && onUnlock();
  }

  return { init };
})();
