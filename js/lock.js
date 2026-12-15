/* ============================================================
   lock.js · 密码门（SHA-256 加密比对 + 会话记忆）
   · 暗号哈希存 localStorage.cc_pwd_hash；默认 1314
   · 长按锁页两颗心 1.2s -> 进入改密模式
   ============================================================ */

const Lock = (() => {
  const els = {};

  async function sha256(text) {
    if (!window.crypto || !crypto.subtle) {
      throw new Error('crypto-unavailable');   // file:// 打开时触发
    }
    const buf = await crypto.subtle.digest('SHA-256',
      new TextEncoder().encode('cc-love-salt::' + text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  function savedHash() { return Store.get('cc_pwd_hash'); }

  async function setPwd(plain) { Store.set('cc_pwd_hash', await sha256(plain)); }

  async function init(onUnlock) {
    els.screen = document.getElementById('lock-screen');
    els.card   = document.getElementById('lockCard');
    els.input  = document.getElementById('lock-input');
    els.btn    = document.getElementById('lock-btn');
    els.hint   = document.getElementById('lock-hint');

    // 已在本会话解锁过 -> 直接进
    if (sessionStorage.getItem('cc_unlocked') === '1') { open(onUnlock); return; }

    // 回车提交
    els.input.addEventListener('keydown', e => { if (e.key === 'Enter') tryUnlock(onUnlock); });
    els.btn.addEventListener('click', () => tryUnlock(onUnlock));

    // 长按爱心 -> 改密模式
    let pressTimer;
    const heart = els.card.querySelector('.lock-hsvg');
    heart.addEventListener('pointerdown', () => {
      pressTimer = setTimeout(() => changePwdMode(), 1200);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev =>
      heart.addEventListener(ev, () => clearTimeout(pressTimer)));

    els.input.focus();
  }

  let mode = 'verify'; // verify | change

  function changePwdMode() {
    mode = 'change-verify';   // 先验旧暗号，再允许改
    els.input.value = '';
    els.input.placeholder = '输入当前暗号';
    els.hint.textContent = '改密模式：请先输入当前暗号';
    els.btn.textContent = '验证当前暗号 ✓';
    els.input.focus();
  }

  /* 统一取哈希：https 下用 SHA-256；http 下降级为简易哈希（保证正式域名 http 也能登录） */
  async function tryHash(text) {
    if (window.crypto && crypto.subtle) {
      try { return await sha256(text); } catch {}
    }
    // 简易 FNV-1a 降级哈希（http 环境下的兼容方案）
    let h = 0x811c9dc5;
    const s = 'cc-love-salt::' + text;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h * 0x01000193) >>> 0;
    }
    return 'fnv:' + h.toString(16);
  }

  async function tryUnlock(onUnlock) {
    const val = els.input.value.trim();
    if (!val) { shake(); return; }

    const h = await tryHash(val);
    if (h === 'unavailable') { shake('加密功能不可用，请刷新页面重试'); return; }

    if (mode === 'change-verify') {
      // 第一步：先验证当前暗号
      if (h !== savedHash()) { shake('当前暗号不对哦，改不了密码 ˃̣̣̥᷄⌓˂̣̣̥᷅'); els.input.select(); return; }
      mode = 'change';
      els.input.value = '';
      els.input.placeholder = '输入新暗号，然后按按钮';
      els.hint.textContent = '当前暗号正确 ✓ 现在输入新暗号（两人都要记住哦）';
      els.btn.textContent = '设置新暗号 ✎';
      els.input.focus();
      return;
    }

    if (mode === 'change') {
      if (val.length < 3) { shake('新暗号太短啦，至少 3 位'); return; }
      await setPwd(val);
      sessionStorage.setItem('cc_unlocked', '1');
      toast('新暗号设置成功 ♡');
      open(onUnlock);
      return;
    }

    if (h === savedHash()) {
      sessionStorage.setItem('cc_unlocked', '1');
      toast('欢迎回家 ♡');
      open(onUnlock);
    } else {
      shake('暗号不对哦，再想想 ˃̣̣̥᷄⌓˂̣̣̥᷅');
      els.input.select();
    }
  }

  function shake(msg) {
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

  return { init, setPwd };
})();
