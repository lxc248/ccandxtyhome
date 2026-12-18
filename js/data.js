/* ============================================================
   data.js · 数据层 + 工具函数
   ============================================================ */

/* ---------- 站点常量 ---------- */
const CC = {
  START_DATE: '2026-08-19',              // 在一起的日子
  BOY:  { name: 'CC',     birthday: '03-24', avatar: 'img/avatar-cc.svg'  },
  GIRL: { name: '小汤圆', birthday: '11-08', avatar: 'img/avatar-xty.svg' },
  // 暗号不写在代码里（v1.2.0）：由云端 RLS 校验，只有你们俩知道
};

/* 约会灵感池：首页「今天一起做什么」抽签用（v1.3.3） */
const CC_IDEAS = [
  ['🌅', '一起去看一次日落，谁都不许看手机'],
  ['🍜', '去街上找一家没吃过的小店'],
  ['🎬', '窝在家里看一部老电影'],
  ['🧺', '去超市买一堆零食，回家慢慢吃'],
  ['🚲', '找个公园骑车乱逛'],
  ['📷', '带上相机随便走走，随手拍 20 张'],
  ['🎤', '去 KTV 吼两首歌'],
  ['🥘', '一起做一顿饭（谁洗碗抛硬币）'],
  ['🧋', '一人一杯奶茶，慢慢走慢慢喝'],
  ['🌊', '去江边吹风，坐到天黑'],
  ['🎡', '去游乐场坐一次过山车'],
  ['🖼', '去看一个展，看不懂也没关系'],
  ['🛍', '逛商场，只许说「我不买」'],
  ['🐱', '去猫咖撸一下午猫'],
  ['🎲', '玩一局桌游，输的请喝水'],
  ['🎳', '去打一次保龄球'],
  ['⛰', '爬个小山，看一次日出'],
  ['🍰', '一起做一个蛋糕（可以失败）'],
  ['🧩', '拼一幅拼图，拼到一半也行'],
  ['📖', '去书店，各给对方挑一本书'],
  ['🚗', '开车/坐车兜风，随便开到哪'],
  ['🕹', '打一下午游戏，谁输谁剥橘子'],
  ['🍢', '夜市撸串，吃到撑'],
  ['🎵', '一起听一张完整的专辑'],
  ['✈️', '查一下机票，许愿下一个目的地'],
  ['🎁', '互相送一件 20 块以内的小礼物'],
  ['📝', '写一封信，放进我们的时光胶囊'],
  ['🌌', '找个地方看星星'],
  ['🏖', '去海边踩水，把裤脚弄湿'],
  ['🀄', '教对方一个自己会的小本事'],
  ['🌤', '找个下午，什么都不做，就靠在一起发呆'],
  ['🍳', '一起做一份早餐，谁先起来谁掌勺'],
  ['🚶', '走一段很长的路，聊很多有的没的'],
  ['🎬', '自己拍一段 30 秒的小短片'],
  ['🎨', '一人画一张对方，丑没关系'],
  ['🪄', '互相说三个喜欢对方的地方'],
  ['🌱', '一起养一盆植物，比赛谁养得活'],
  ['🏆', '玩一局小游戏，输的包一周的早饭'],
  ['🚲', '去一条没走过的路，看看能走到哪'],
  ['📸', '把今天的合照打印出来贴上墙'],
];

/* 成就徽章（v1.3.6）：s = 统计快照 */
const CC_BADGES = [
  { id: 'first-daily', emoji: '📝', name: '第一笔',       desc: '写下第一条日常',      test: s => s.daily >= 1 },
  { id: 'daily-10',    emoji: '📚', name: '记录小能手',   desc: '写下 10 条日常',      test: s => s.daily >= 10 },
  { id: 'first-photo', emoji: '📷', name: '第一张照片',   desc: '上传第一张照片',      test: s => s.photos >= 1 },
  { id: 'wish-1',      emoji: '🌠', name: '愿望成真',     desc: '完成第一个心愿',      test: s => s.wishDone >= 1 },
  { id: 'capsule-1',   emoji: '⏳', name: '寄给未来',     desc: '写下第一封时光胶囊',   test: s => s.capsules >= 1 },
  { id: 'note-1',      emoji: '💌', name: '悄悄话',       desc: '写下第一句悄悄话',     test: s => s.notes >= 1 },
  { id: 'mood-1',      emoji: '🌤', name: '心情打卡',     desc: '第一次心情打卡',       test: s => s.moodDays >= 1 },
  { id: 'anniv-custom',emoji: '🎢', name: '我们的纪念日', desc: '添加 1 个自定义纪念日', test: s => s.anniv >= 1 },
  { id: 'days-100',    emoji: '💯', name: '百日',         desc: '在一起 100 天',        test: s => s.days >= 100 },
  { id: 'days-520',    emoji: '💗', name: '520 天',       desc: '在一起 520 天',        test: s => s.days >= 520 },
  { id: 'days-1000',   emoji: '🏅', name: '一千天',       desc: '在一起 1000 天',       test: s => s.days >= 1000 },
  { id: 'backup',      emoji: '📦', name: '有备无患',     desc: '导出过一次备份',       test: s => !!s.backupDone },
];

/* 默契小考题目（v1.4.0）—— 20 题，两个人各答一份再对答案 */
const CC_QA = [
  '第一次见到对方时，你的第一印象是什么？',
  '我们第一次约会去了哪儿？',
  '你觉得我最可爱的一个小习惯是什么？',
  '我最喜欢吃什么？',
  '我们第一次一起看的电影 / 剧是什么？',
  '你第一次觉得「就是这个人了」是什么时候？',
  '我最怕什么？',
  '我们在一起之后，最难忘的一次出去玩是哪次？',
  '我最喜欢听你说的一句话是什么？',
  '如果只能带我去吃一样东西，你会选什么？',
  '我最讨厌什么？',
  '我们第一次吵架是因为什么？',
  '你觉得我们最像的地方是哪里？',
  '我们之间最搞笑的一件事是什么？',
  '我生气的时候最像什么小动物？',
  '我最近最常念叨的一件事是什么？',
  '你觉得我们以后的家会是什么样子？',
  '你最喜欢我的哪一张照片？',
  '如果明天可以一起做任何事，你最想做什么？',
  '现在最想对我说的那句话是什么？',
  '我们第一次给对方发的消息是什么？',
  '我最喜欢的一个表情包是什么样的？',
  '我们一起看过的电影里，你最喜欢哪一部？',
  '我睡觉前一定会做的一件事是什么？',
  '我们俩谁更容易迟到？',
  '我最想去的地方是哪里？',
  '你最喜欢和我一起做的家务是什么？',
  '如果给我们的相册起名，你会叫它什么？',
  '我最近一次夸你是因为什么？',
  '你觉得我们在一起最大的改变是什么？',
];

/* 每日一题（v1.6.3）—— 每天一道，两个人都答，看看对方的答案 */
const CC_DQ = [
  '我们第一次见面时，你对我的第一印象是什么？',
  '你最喜欢我身上的哪三个小习惯？',
  '我们在一起后，你最开心的一天是哪天？',
  '如果只能带一样东西去荒岛，你会带什么？（除了我）',
  '你最想和我一起去哪个城市？',
  '我做什么事的时候最可爱？',
  '我们吵架时，你最希望我怎么哄你？',
  '你觉得我们最像的一对情侣行为是什么？',
  '你最喜欢吃我们一起吃的哪道菜？',
  '你最近一次偷偷在心里夸我，是因为什么？',
  '如果给我们的故事起个书名，会叫什么？',
  '你手机里最喜欢的一张我们的合照是哪张？为什么？',
  '你希望我们 5 年后在过什么样的日子？',
  '你最想和我一起完成的一件事是什么？',
  '我们第一次约会，你紧张吗？紧张什么？',
  '你最喜欢我叫你的哪个称呼？',
  '我做的哪件小事让你突然觉得「就是这个人了」？',
  '如果能回到我们在一起的某一天，你想回到哪天？',
  '你最想收到的礼物是什么（说实话）？',
  '你觉得我们俩谁更黏人？',
  '我们之间你最喜欢的仪式感是什么？',
  '你最近一次因为我想笑是什么时候？',
  '如果一起养一只宠物，你想养什么？起什么名字？',
  '你觉得我们最大的共同点是什么？',
  '我有什么特别的技能 / 绝活，让你觉得很佩服？',
  '你最喜欢和我一起做的「无聊小事」是什么？',
  '一年后、三年后、十年后，你最想对我们说什么？',
  '我们第一次牵手是什么感觉，还记得吗？',
  '你觉得我们最合适的「约会套餐」是什么？',
  '如果只能留一张照片代表我们，你选哪张？',
  '今天最想对我说的一句甜话是什么？',
  '你觉得我们在一起之后，谁变得更好玩了？',
  '如果我变成一个小动物，你觉得我会是什么？',
  '最近有没有一件小事，让你觉得「有你真好」？',
  '你觉得我们俩谁更容易饿？',
  '你最想我把哪个小毛病改掉？（温柔一点说）',
  '我们第一次一起看海 / 看雪 / 看星星是什么时候？',
  '你觉得我最不擅长什么？',
  '如果能给我们的相处定一个规则，你会定什么？',
  '你有过哪一刻特别想我？',
  '我们俩谁做饭更好吃？（说真话）',
  '你觉得我们最像哪部电影 / 剧里的情侣？',
  '你觉得我最喜欢的歌词是哪一句？',
  '我们在一起 100 天那天你在想什么？',
  '除了合照，你最喜欢我哪张单人的照片？',
  '如果我们现在去旅行，你最先想到的地方是哪里？',
  '你觉得我们吵架后最快和好的方式是什么？',
  '你最想和我一起学的是一件什么新东西？',
  '你觉得我今天看起来怎么样？（要夸）',
  '明天想不想一起做点什么？说一个具体的吧。',
];

/* 节日表（v1.4.1）—— 每个节日都有自己的庆祝页（effect 决定动画） */
const CC_FESTIVALS = [
  { id: 'xmas',      name: '圣诞节', emoji: '🎄', date: '12-25', span: 14, effect: 'tree',      msg: 'Merry Christmas ♡' },
  { id: 'newyear',   name: '元旦',   emoji: '🎆', date: '01-01', span: 8,  effect: 'fireworks', msg: '新年快乐 ♡' },
  { id: 'valentine', name: '情人节', emoji: '💝', date: '02-14', span: 8,  effect: 'hearts',    msg: '情人节快乐 ♡' },
  { id: '520',       name: '520',    emoji: '💗', date: '05-20', span: 8,  effect: 'hearts',    msg: '520 快乐 ♡' },
  { id: 'children',  name: '儿童节', emoji: '🍭', date: '06-01', span: 5,  effect: 'sparkles',  msg: '儿童节快乐 ♡' },
  { id: 'halloween', name: '万圣节', emoji: '🎃', date: '10-31', span: 5,  effect: 'sparkles',  msg: '不给糖就捣蛋 ♡' },
];

/* 语录池：首页每次随机换一条 */
const CC_QUOTES = [
  ['和你一起看过的风景，都是我见过最美的画面。', '写给我们的小日常'],
  ['慢慢来，反正有一整个未来等着我们。', '小汤圆 & CC'],
  ['世界奇奇怪怪，还好有你可可爱爱。', '来自每一天'],
  ['今天的快乐由你承包，明天的也是。', 'CC 说的'],
  ['想把每一个平凡的日子，都过成我们的纪念日。', '小汤圆说的'],
  ['你是我翘首以盼的惊喜，也是我细水长流的日常。', '我们俩'],
  ['你笑的时候，我这边就一直是晴天。', 'CC 说的'],
  ['我们要一起，把日子过成想吃的样子。', '小汤圆说的'],
  ['你是我万万千千里的那一个。', '我们俩'],
  ['想一起吃很多顿饭，看很多次日落。', '来自每一天'],
  ['不用每天都很特别，只要每天都有你。', '写给我们的小日常'],
  ['我们慢慢来，慢慢来就很好。', '小汤圆说的'],
  ['谢谢你，把我所有的普通日子变成值得记住的日子。', 'CC 说的'],
  ['今天的风很好，如果和你一起就更好了。', '来自每一天'],
  ['以后的路还很长，还好是和你一起走。', '我们俩'],
  ['你不在的时候，我把想说的话都存起来了，等你回来讲。', '小汤圆说的'],
  ['原来最好的运气，是在人群里刚好遇见你。', 'CC 说的'],
  ['只要我们在一起，普通的一天也值得被记下来。', '写给我们的小日常'],
];

/* ---------- localStorage 封装（v1.5.0：加内存缓存，避免每次 get 都 JSON.parse） ---------- */
const Store = {
  _c: {},                                  // 内存缓存：key -> 值
  invalidate() { this._c = {}; },          // 别的标签页改了 → 清掉缓存
  get(key, def = null) {
    if (key in this._c) return this._c[key];
    try {
      const v = localStorage.getItem(key);
      const val = v ? JSON.parse(v) : def;
      this._c[key] = val;
      return val;
    } catch { return def; }
  },
  set(key, val) {
    this._c[key] = val;
    localStorage.setItem(key, JSON.stringify(val));
  },
  del(key) { delete this._c[key]; localStorage.removeItem(key); },
};

/* 初始数据 */
function seedData() {
  if (!Store.get('cc_wishes')) {
    Store.set('cc_wishes', [{
      id: uid(), title: '一起去重庆玩一次 🌶️🌶️🌶️', note: '吃九宫格火锅、看洪崖洞夜景、坐长江索道，穿情侣衫在解放碑拍照！',
      done: false, created: todayStr(),
    }]);
  }
  if (!Store.get('cc_daily'))  Store.set('cc_daily', []);
}

/* ---------- 小工具 ---------- */
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function todayStr(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
/* 在一起的日子（可在首页点 ✎ 修改，存 localStorage；默认用常量） */
function startDate() {
  const s = Store.get('cc_start_date');
  return (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)) ? s : CC.START_DATE;
}
/* 相恋天数（开始日 = 第 1 天） */
function loveDays(dateStr = null) {
  const start = new Date(startDate() + 'T00:00:00');
  const now = dateStr ? new Date(dateStr + 'T00:00:00') : new Date(todayStr() + 'T00:00:00');
  return Math.floor((now - start) / 86400000) + 1;
}
/* 一周年日期（start + 1 年） */
function firstAnnivDate() {
  const d = new Date(startDate() + 'T00:00:00');
  d.setFullYear(d.getFullYear() + 1);
  return todayStr(d);
}
/* 日期格式化：2026-03-15 -> 2026年3月15日 */
function fmtDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return `${y}年${m}月${d}日`;
}
/* 距离 target(MM-DD 或 YYYY-MM-DD) 最近一次未来的天数与日期 */
function daysUntil(target, from = new Date()) {
  let y = from.getFullYear();
  const isFull = target.includes('-') && target.split('-').length === 3;
  let t;
  if (isFull) {
    t = new Date(target + 'T00:00:00');
    if (t < new Date(todayStr(from) + 'T00:00:00')) t = null; // 已过
    return t ? Math.round((t - new Date(todayStr(from) + 'T00:00:00')) / 86400000) : null;
  }
  t = new Date(`${y}-${target}T00:00:00`);
  if (t < new Date(todayStr(from) + 'T00:00:00')) t = new Date(`${y + 1}-${target}T00:00:00`);
  return Math.round((t - new Date(todayStr(from) + 'T00:00:00')) / 86400000);
}

/* 纪念日清单（自动算） */
function annivList() {
  const sd = startDate();
  const list = [];
  // 一周年
  list.push({ name: '我们的一周年', emoji: '🎉', date: firstAnnivDate(),
    note: '从盛夏到盛夏，整整一年啦', kind: 'anniv' });
  // 生日
  list.push({ name: `CC 的生日`, emoji: '🐻', date: nextBDay(CC.BOY.birthday),
    note: '要给他准备神秘礼物', kind: 'birthday' });
  list.push({ name: `小汤圆的生日`, emoji: '🍡', date: nextBDay(CC.GIRL.birthday),
    note: '蛋糕要草莓味的', kind: 'birthday' });
  // 里程碑（第 365 天与一周年同日，跳过避免重复卡片）
  [[100,'百日'],[520,'520天'],[777,'777天'],[1000,'1000天'],[1314,'1314天'],[2000,'2000天']]
    .forEach(([n, label]) => {
      const d = new Date(sd + 'T00:00:00');
      d.setDate(d.getDate() + n - 1);           // 第100天 = 开始日+99
      if (d >= new Date(todayStr() + 'T00:00:00'))
        list.push({ name: `在一起 ${label}`, emoji: n === 1314 ? '💍' : '🌟',
          date: todayStr(d), note: `第 ${n} 天的小庆典`, kind: 'milestone' });
    });
  // 自定义纪念日（每年重复）—— v1.3.1
  (Store.get('cc_anniv', []) || []).forEach(c => {
    if (!c || !c.date) return;
    list.push({
      name: c.name || '我们的纪念日',
      emoji: c.emoji || '💞',
      date: nextYearlyDate(c.date),
      note: c.note || '',
      kind: 'custom',
      cid: c.id,
      orig: c.date,
    });
  });
  return list;
}

/* 自定义纪念日：下一次的日期（每年重复） */
function nextYearlyDate(dateStr) {
  const md = dateStr.slice(5);
  const today = new Date(todayStr() + 'T00:00:00');
  let y = today.getFullYear();
  let d = new Date(`${y}-${md}T00:00:00`);
  if (d < today) { y += 1; d = new Date(`${y}-${md}T00:00:00`); }
  return todayStr(d);
}
/* 生日 -> 下一个公历完整日期 */
function nextBDay(mmdd) {
  const now = new Date();
  let y = now.getFullYear();
  const thisYear = new Date(`${y}-${mmdd}T00:00:00`);
  if (thisYear < new Date(todayStr() + 'T00:00:00')) y += 1;
  return `${y}-${mmdd}`;
}

/* 即将到来的纪念日（首页大卡） */
function nextAnniv() {
  const list = annivList().map(a => ({
    ...a,
    remain: daysUntil(a.date),
  })).filter(a => a.remain !== null).sort((a, b) => a.remain - b.remain);
  return list[0] || null;
}

/* 进度条：上一次同款纪念日 -> 下一次（生日=365天周期，周年=开始日至今） */
function annivProgress(item) {
  const next = new Date(item.date + 'T00:00:00');
  let prev;
  if (item.kind === 'birthday' || item.name.includes('生日')) {
    prev = new Date(next); prev.setFullYear(prev.getFullYear() - 1);
  } else if (item.kind === 'anniv') {
    prev = new Date(startDate() + 'T00:00:00');
  } else {
    return null; // 里程碑不做进度条
  }
  const total = (next - prev) / 86400000;
  const passed = (new Date(todayStr() + 'T00:00:00') - prev) / 86400000;
  return Math.max(2, Math.min(100, Math.round(passed / total * 100)));
}

/* ---------- 图片压缩（前端 canvas，最长边 1280 / q .85，节省 localStorage） ---------- */
/* v2.0.3：能用 createImageBitmap + OffscreenCanvas 就先走它（解码/编码不堵主线程，
   3MB 大图不再卡 1-2 秒）；不支持的老浏览器回退到 FileReader + canvas 老路 */
function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = e => resolve(e.target.result);
    fr.onerror = reject;
    fr.readAsDataURL(blob);
  });
}

async function compressImage(file, maxSide = 1280, quality = 0.85) {
  if (!window.__offFastBroken && typeof createImageBitmap === 'function' && typeof OffscreenCanvas === 'function') {
    try {
      const fast = (async () => {
        const bmp = await createImageBitmap(file);
        let { width: w, height: h } = bmp;
        if (Math.max(w, h) > maxSide) {
          const r = maxSide / Math.max(w, h);
          w = Math.round(w * r); h = Math.round(h * r);
        }
        const oc = new OffscreenCanvas(w, h);
        oc.getContext('2d').drawImage(bmp, 0, 0, w, h);
        if (bmp.close) bmp.close();
        const blob = await oc.convertToBlob({ type: 'image/jpeg', quality });
        return await blobToDataURL(blob);
      })();
      /* 4 秒还不出来就走老路（避免某些浏览器 convertToBlob 卡住） */
      const out = await Promise.race([
        fast,
        new Promise((_, rej) => setTimeout(() => rej(new Error('offthread timeout')), 4000)),
      ]);
      if (out) return out;
    } catch (e) { window.__offFastBroken = true; }   /* 这台设备不行 → 本会话后面都走老路 */
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        let { width: w, height: h } = img;
        if (Math.max(w, h) > maxSide) {
          const r = maxSide / Math.max(w, h);
          w = Math.round(w * r); h = Math.round(h * r);
        }
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
