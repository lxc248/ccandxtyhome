/* ============================================================
   lock.js · 密码门
   · https: SHA-256 加盐哈希；http: 自动降级 FNV-1a（同一个暗号两种环境都能过）
   · 首次进站自动写入默认暗号 1314（v1.0.4 修复：以前默认暗号从没被写进去，
     所以"1314"永远对不上 —— 这就是"暗号不对"的原因）
   · 长按锁页两颗心 1.2s → 改密（先验旧暗号）
   ============================================================ */

const Lock = (() => {
  const els = {};
  const SALT = 'cc-love-salt::';

  /* ---- 两种哈希 ---- */
  async function sha256(text) {
    if (!window.crypto || !crypto.subtle) return null;   // http / file:// 下不可用
    try {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SALT + text));
      return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
    } catch { return null; }
  }
  function fnv1a(text) {
    let h = 0x811c9dc5;
    const s = SALT + text;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h * 0x01000193) >>> 0;
    }
    return 'fnv:' + h.toString(16);
  }
  /* 写入用：优先 SHA-256，不行就 FNV */
  async function tryHash(text) {
    const s = await sha256(text);
    return s || fnv1a(text);
  }
  /* 校验用：把两种哈希都算出来，只要有一个对上就算过 */
  async function candidates(text) {
    const out = [fnv1a(text)];
    const s = await sha256(text);
    if (s) out.push(s);
    return out;
  }

  function savedHash() { return Store.get('cc_pwd_hash'); }
  async function setPwd(plain) { Store.set('cc_pwd_hash', await tryHash(plain)); }

  async function verify(val) {
    const saved = savedHash();
    if (!saved) return false;
    const hs = await candidates(val);
    return hs.includes(saved);
  }

  /* ---- 初始化 ---- */
  async function init(onUnlock) {
    els.screen = document.getElementById('lock-screen');
    els.card   = document.getElementById('lockCard');
    els.input  = document.getElementById('lock-input');
    els.btn    = document.getElementById('lock-btn');
    els.hint   = document.getElementById('lock-hint');

    // ★ 关键：还没设过暗号 → 先把默认暗号 1314 的哈希写进去（以前漏了这步）
    if (!savedHash()) await setPwd(CC.DEFAULT_PWD);

    // 已在本会话解锁过 -> 直接进
    if (sessionStorage.getItem('cc_unlocked') === '1') { open(onUnlock); return; }

    // 回车提交
    els.input.addEventListener('keydown', e => { if (e.key === 'Enter') tryUnlock(onUnlock); });
    els.btn.addEventListener('click', () => tryUnlock(onUnlock));

    // 忘记暗号 → 一键重置回 1314
    const resetBtn = document.getElementById('lockResetBtn');
    if (resetBtn) resetBtn.onclick = async () => {
      if (!confirm('确定把暗号重置成默认的 1314 吗？')) return;
      await setPwd(CC.DEFAULT_PWD);
      els.input.value = '';
      els.hint.textContent = '已重置 ✓ 暗号是 1314，开门吧';
      els.input.focus();
      if (typeof toast === 'function') toast('暗号已重置为 1314');
    };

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

  let mode = 'verify'; // verify | change-verify | change

  function changePwdMode() {
    mode = 'change-verify';   // 先验旧暗号，再允许改
    els.input.value = '';
    els.input.placeholder = '输入当前暗号';
    els.hint.textContent = '改密模式：请先输入当前暗号';
    els.btn.textContent = '验证当前暗号 ✓';
    els.input.focus();
  }

  async function tryUnlock(onUnlock) {
    const val = els.input.value.trim();
    if (!val) { shake(); return; }
    const ok = await verify(val);

    if (mode === 'change-verify') {
      if (!ok) { shake('当前暗号不对哦，改不了密码 ˃̣̣̥᷄⌓˂̣̣̥᷅'); els.input.select(); return; }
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

    if (ok) {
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
