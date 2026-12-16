/* ============================================================
   festival.js · 节日庆祝（v1.4.1）
   · 圣诞树：canvas 2D 伪 3D 粒子树（旋转 + 闪烁 + 落雪 + 点击烟花）
   · 其它节日：烟花 / 飘心 / 星光 三种动画
   · 纯 canvas 2D，无任何外部依赖
   ============================================================ */

const Festival = (() => {
  /* ---------- 节日判定 ---------- */
  function upcoming() {
    return CC_FESTIVALS
      .map(f => ({ ...f, remain: daysUntil(f.date) }))
      .filter(f => f.remain !== null)
      .sort((a, b) => a.remain - b.remain);
  }
  function nearest() { return upcoming()[0] || null; }
  function active() {
    const f = nearest();
    return (f && f.remain <= (f.span || 7)) ? f : null;
  }

  /* ---------- 画布状态 ---------- */
  let cv = null, ctx = null, W = 0, H = 0, dpr = 1;
  let raf = null, running = false, mode = 'tree', reduceMotion = false;
  let tree = [], snow = [], bursts = [], floaters = [], stars = [];
  let lastT = 0;

  function initCanvas() {
    cv = document.getElementById('festCanvas');
    if (!cv) return false;
    ctx = cv.getContext('2d');
    resize();
    return true;
  }

  function resize() {
    if (!cv) return;
    const box = cv.getBoundingClientRect();
    W = Math.max(280, Math.round(box.width));
    H = Math.max(260, Math.round(box.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    build();
  }

  /* ---------- 初始化粒子 ---------- */
  function build() {
    tree = []; snow = []; stars = []; floaters = [];

    /* 圣诞树：填充的圆锥（前面看就是个树形剪影） */
    const h = H * 0.82, R = Math.min(W, H) * 0.30;
    const n = Math.min(2200, Math.round(W * 2.1));
    for (let i = 0; i < n; i++) {
      const t = Math.pow(i / n, 0.9);            // 0 底 → 1 顶
      const y = h * (0.42 - t * 0.92);
      const rMax = R * (1 - t);
      const r = rMax * (0.35 + 0.65 * Math.sqrt(Math.random()));  // 从里到外
      const a = Math.random() * Math.PI * 2;                       // 整个圆周
      tree.push({
        x: Math.cos(a) * r, y, z: Math.sin(a) * r,
        t, tw: Math.random() * 6.28,
        star: Math.random() < 0.10,
        deco: Math.random() < 0.035,             // 小彩灯
        col: ['#FF6B6B', '#FFD93D', '#FF9FC0', '#7BE3FF', '#FFB86B'][Math.floor(Math.random() * 5)],
      });
    }

    /* 雪 */
    const sn = Math.round(W / 12);
    for (let i = 0; i < sn; i++) {
      snow.push({
        x: Math.random() * W, y: Math.random() * H,
        r: 0.9 + Math.random() * 1.8,
        sp: 0.25 + Math.random() * 0.7,
        dr: (Math.random() - 0.5) * 0.35,
        ph: Math.random() * 6.28,
      });
    }

    /* 背景星光 */
    for (let i = 0; i < 70; i++) {
      stars.push({ x: Math.random() * W, y: Math.random() * H * 0.9, r: Math.random() * 1.3 + .4, ph: Math.random() * 6.28 });
    }
  }

  /* ---------- 特效 ---------- */
  function addBurst(x, y, n = 42) {
    const parts = [];
    const hue = Math.random() * 360;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.25;
      const sp = 1.2 + Math.random() * 2.6;
      parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, hue: hue + Math.random() * 60 });
    }
    bursts.push({ parts, t: 0 });
  }

  function addFloater() {
    const emo = ['💗', '💖', '✨', '🌸'][Math.floor(Math.random() * 4)];
    floaters.push({
      x: Math.random() * W, y: H + 20, sp: 0.35 + Math.random() * 0.8,
      sz: 14 + Math.random() * 18, emo, ph: Math.random() * 6.28,
    });
  }

  /* ---------- 主循环 ---------- */
  function frame(ts) {
    if (!running) return;
    const dt = Math.min(48, ts - (lastT || ts)); lastT = ts;
    const time = ts / 1000;

    ctx.clearRect(0, 0, W, H);

    /* 背景 */
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#150F2B');
    bg.addColorStop(1, '#0A0714');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    /* 星光 */
    ctx.globalAlpha = 1;
    stars.forEach(s => {
      const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 1.6 + s.ph));
      ctx.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')';
      ctx.fillRect(s.x, s.y, s.r, s.r);
    });

    /* ---- 圣诞树 ---- */
    if (mode === 'tree') {
      const cx = W / 2, cy = H * 0.56, f = H * 1.15;
      const rot = time * 0.35;
      const cosA = Math.cos(rot), sinA = Math.sin(rot);
      for (let i = 0; i < tree.length; i++) {
        const p = tree[i];
        const xr = p.x * cosA - p.z * sinA;
        const zr = p.x * sinA + p.z * cosA;
        const persp = f / (f + zr);
        const sx = cx + xr * persp;
        const sy = cy + p.y * persp;
        const tw = 0.5 + 0.5 * Math.sin(time * 2.4 + p.tw);
        const a = Math.min(1, (0.25 + 0.75 * tw) * (0.45 + 0.55 * persp));
        const size = (p.star ? 2.1 : 1.5) * persp;

        if (p.deco) {
          ctx.globalAlpha = a;
          ctx.fillStyle = p.col;
          const s2 = size * 1.8;
          ctx.fillRect(sx - s2 / 2, sy - s2 / 2, s2, s2);
          ctx.globalAlpha = 1;
        } else if (p.star) {
          ctx.fillStyle = 'rgba(255,246,205,' + a.toFixed(3) + ')';
          ctx.fillRect(sx - size / 2, sy - size / 2, size, size);
        } else {
          const hue = 150 - p.t * 95;                        // 绿 → 金
          ctx.fillStyle = `hsla(${hue | 0},85%,${(58 + p.t * 6) | 0}%,${a.toFixed(3)})`;
          ctx.fillRect(sx - size / 2, sy - size / 2, size, size);
        }
      }

      /* 树顶星星 */
      const topY = cy + (H * 0.82) * (0.42 - 0.92) * 1.0;
      const glow = ctx.createRadialGradient(cx, topY, 0, cx, topY, 46);
      glow.addColorStop(0, 'rgba(255,238,170,.95)');
      glow.addColorStop(.45, 'rgba(255,210,110,.35)');
      glow.addColorStop(1, 'rgba(255,210,110,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(cx, topY, 46, 0, 6.283); ctx.fill();

      /* 雪 */
      snow.forEach(s => {
        s.y += s.sp * dt * 0.06;
        s.ph += dt * 0.002;
        s.x += Math.sin(s.ph) * 0.5 + s.dr;
        if (s.y > H + 4) { s.y = -4; s.x = Math.random() * W; }
        ctx.fillStyle = 'rgba(255,255,255,.8)';
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.283); ctx.fill();
      });
    }

    /* ---- 烟花模式：自动放 ---- */
    if (mode === 'fireworks' && Math.random() < dt / 700) {
      addBurst(W * (0.15 + Math.random() * 0.7), H * (0.12 + Math.random() * 0.45));
    }
    /* ---- 飘心模式 ---- */
    if (mode === 'hearts' && Math.random() < dt / 320) addFloater();
    /* ---- 星光模式 ---- */
    if (mode === 'sparkles' && Math.random() < dt / 260) {
      addBurst(W * (0.2 + Math.random() * 0.6), H * (0.15 + Math.random() * 0.5), 14);
    }

    /* 烟花粒子 */
    for (let b = bursts.length - 1; b >= 0; b--) {
      const bu = bursts[b];
      bu.t += dt;
      let alive = 0;
      bu.parts.forEach(p => {
        if (p.life <= 0) return;
        p.x += p.vx * dt * 0.06;
        p.y += p.vy * dt * 0.06;
        p.vy += dt * 0.0016;                     // 重力
        p.vx *= 0.992; p.vy *= 0.992;
        p.life -= dt * 0.0011;
        if (p.life > 0) {
          alive++;
          ctx.fillStyle = `hsla(${p.hue | 0},100%,70%,${(p.life * 0.95).toFixed(3)})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, 1.7, 0, 6.283); ctx.fill();
        }
      });
      if (!alive) bursts.splice(b, 1);
    }

    /* 飘心 */
    for (let i = floaters.length - 1; i >= 0; i--) {
      const p = floaters[i];
      p.y -= p.sp * dt * 0.06;
      p.ph += dt * 0.003;
      p.x += Math.sin(p.ph) * 0.7;
      ctx.font = p.sz + 'px "PingFang SC",sans-serif';
      ctx.globalAlpha = Math.min(1, p.y / (H * 0.5));
      ctx.fillText(p.emo, p.x, p.y);
      ctx.globalAlpha = 1;
      if (p.y < -30) floaters.splice(i, 1);
    }

    if (reduceMotion) { running = false; return; }   // 系统「减少动效」→ 只画一帧静态图
    raf = requestAnimationFrame(frame);
  }

  /* ---------- 对外 ---------- */
  function start(m) {
    if (!cv) { if (!initCanvas()) return; }
    else resize();                        // 每次进页面按当前尺寸重新量
    mode = m || 'tree';
    bursts = []; floaters = [];
    reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (!running) {
      running = true; lastT = 0;
      raf = requestAnimationFrame(frame);
    }
  }
  function stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = null;
  }

  /* 点击画面 → 撒烟花 */
  function bindClick() {
    if (!cv || cv.dataset.bound) return;
    cv.dataset.bound = '1';
    cv.addEventListener('pointerdown', e => {
      const r = cv.getBoundingClientRect();
      addBurst(e.clientX - r.left, e.clientY - r.top, 36);
    });
    window.addEventListener('resize', () => { if (cv && cv.offsetParent !== null) resize(); });
  }

  return { upcoming, nearest, active, start, stop, bindClick, get canvas() { return cv; } };
})();
