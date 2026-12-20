# CC & 小汤圆 · 情侣记录站 · 设计规范 v1

> 全站唯一设计依据。所有页面必须遵守。风格：奶油 · 手绘 · 可爱 · 明亮，贴合 20 岁女生的审美。

---

## 1. 配色系统（奶油暖色）

| Token | 色值 | 用途 |
|---|---|---|
| `--cream-bg` | `#FFF9F0` | 页面底色（奶油） |
| `--card-bg` | `#FFFFFF` | 卡片底 |
| `--card-cream` | `#FFF3E0` | 次级卡片/贴纸底 |
| `--primary` | `#FF8A65` | 主色：蜜桃橙（按钮/强调/选中） |
| `--primary-deep` | `#FF7043` | 主色深（hover/按下） |
| `--pink` | `#FFB5C2` | 粉（爱心/贴纸/女生元素） |
| `--pink-deep` | `#FF8FAB` | 粉深 |
| `--butter` | `#FFE082` | 奶油黄（高亮/星星） |
| `--mint` | `#B2DFDB` | 薄荷（男生元素/成功） |
| `--ink` | `#5D4037` | 主文字（暖棕，不用纯黑） |
| `--ink-soft` | `#8D6E63` | 次文字 |
| `--line` | `#FFD9B8` | 描边/分割线 |

描边风格：所有卡片用 `2px solid var(--ink)` 手绘感描边 + `border-radius: 18px` + 硬阴影 `4px 4px 0 rgba(93,64,55,.15)`。

## 2. 字体

- 中文：`"ZCOOL KuaiLe"`（站酷快乐体，圆润可爱）via Google Fonts + 备用 `"Yuju KYU"`；正文回退 `"PingFang SC","Microsoft YaHei"`
- 数字大字（天数/倒计时）：`"Baloo 2"`（圆滚滚）via Google Fonts
- 手写英文点缀：`"Caveat"`

```html
<link href="https://fonts.googleapis.com/css2?family=ZCOOL+KuaiLe&family=Baloo+2:wght@500;700;800&family=Caveat:wght@600&display=swap" rel="stylesheet">
```

## 3. 布局与组件

- **顶栏**：左 logo（小房子+两颗心 SVG），中间导航（首页/日常/纪念日/心愿/回忆），右侧「♥ 382天」实时小徽章；移动端折叠成汉堡
- **卡片**：白底 + 手绘描边 + 硬阴影 + 左上角小贴纸（胶带/回形针/爱心 SVG）
- **按钮**：胶囊形，主色填充，按下位移 2px（阴影消失=按压感）
- **贴纸**：SVG 手绘元素散落装饰（爱心、星星、云朵、彩虹、樱桃、小熊、信封），每页 2–4 枚，绝不重叠内容
- **动效**：滚动 `IntersectionObserver` 淡入上移；爱心 hover 心跳 `scale(1.1)`；天数翻牌式跳动；一切过渡 `cubic-bezier(.34,1.56,.64,1)`（Q弹）
- **空状态**：可爱插画（手绘小信封/空盒子）+「还没有记录哦，快去写下第一条吧 ˙ᗜ˙」

## 4. 页面清单与职责

| 页面 | 路由 | 内容 |
|---|---|---|
| 暗号门 | `#lock` | 首次进入全屏锁：奶油底+两颗心+「输入我们的暗号」；**由 Supabase RLS 校验**（请求头 `x-cc-key`），本机记住后会话内免输；连错 5 次锁 10 分钟；错误摇晃动画 |
| 首页 | `/` 或 `#home` | 双头像相扣 + 「我们已经相爱 N 天」大字（自动计算 2026-08-19 起）+ 开始日期小字 + 即将到来的纪念日卡（进度条）+ 4 个快捷入口 + 2 张语录图卡 +「继续创造属于我们的故事 →」 |
| 日常记录 | `#daily` | 顶部统计（本月记录/总记录/相恋天数）+ 年月筛选 + 时间线（左侧日期竖排、点+线）+ 卡片（emoji、标题、📍地点、正文、配图、「相恋第 N 天」自动算）+「+ 添加记录」浮按钮 |
| 纪念日 | `#anniversary` | 大倒计时卡（一周年 2027-08-19）+ 生日卡（男 3-24 / 女 11-08）+ 自动里程碑（100 天/520 天/1314 天）+ 每卡配手绘蜡烛/蛋糕/礼物贴纸 |
| 心愿清单 | `#wishes` | 三格统计（全部/待实现/已完成）+ 筛选 chip + 卡片（标题、备注、勾选完成、编辑、删除）+ 预置第一条「去重庆玩一次 🌶️🌶️🌶️」 |
| 回忆相册 | `#memories` | 照片墙（瀑布流/圆角卡）+ 点击灯箱（左右翻、ESC 关）+ 按事件分组 tab；初始为空状态插画 |

## 5. 数据层

- 本地优先：`localStorage` 存 `cc_daily[]`、`cc_wishes[]`、`cc_photos[]`；`cc_pwd_hash`
- 在线同步（Supabase，可选配置）：`data/config.js` 中 `SUPABASE_URL/ANON_KEY` 留空则纯本地；填上即自动建表同步（`cc_daily`、`cc_wishes`、`cc_photos`，字段与本地一致 + `updated_at`）
- 图片：添加时前端压缩（canvas，最长边 1600px，质量 0.85，jpeg），以 base64 存入记录
- 暗号：不在代码里，存在云端（RLS 只放行带对 `x-cc-key` 的请求）；本机只记 `localStorage.cc_data_key`（v1.2.0 起无「默认暗号 / 重置」入口）

## 6. 技术约束

- 纯静态：HTML/CSS/JS，零构建、零依赖框架（仅 Google Fonts + Supabase CDN v2 可选）
- 单页锚点路由（`index.html` 内 hash 路由），保证 GitHub Pages 开箱即用
- 移动端优先适配（375px 起测），触控目标 ≥44px
- 所有 SVG 头像/贴纸内联，不依赖外链图片
- 中文注释齐全；代码分文件：`index.html` / `css/style.css` / `js/app.js` / `js/data.js` / `js/sync.js` / `js/lock.js`

## 动效规范（v1.9.0）

| 令牌 | 值 | 用在哪 |
|---|---|---|
| `--dur-1` | .12s | 立即反馈：按压、hover 微调 |
| `--dur-2` | .2s | 常规：按钮、chip、卡片 hover |
| `--dur-3` | .28s | 层级：浮层、页面切换 |
| `--dur-4` | .5s | 大动效：进度条、庆祝 |
| `--ease-out` | cubic-bezier(.22,.9,.3,1) | 进入 / 位移 |
| `--bounce` | cubic-bezier(.34,1.56,.64,1) | 弹性（按钮、卡片）|
| `--ease-in-out` | cubic-bezier(.5,0,.5,1) | 循环 / 淡入淡出 |

- 页面切换：`route()` 记 `data-dir=l|r` → 右翻从右滑入 16px，左翻从左侧滑入（`pageInL/R` + `--dur-3 --ease-out`）
- `prefers-reduced-motion: reduce` → 全局把 animation / transition 压到 0.001ms、scroll 变瞬时
- 所有 transition 一律写 var，不再写死秒数
## 对比度（v1.9.5 · WCAG AA）

- 正文次要色 `--ink-soft` 全部调深（默认 #7A5B52 / sakura #7C5468 / forest #446B4F / ocean #42637A），
  vs `--cream-bg` ≥ 5.4、vs `--card-cream` ≥ 5.4
- 新增 `--primary-text`（#B24E2F / #B53B67 / #35784A / #2971A0；深色用 #FFB79E）
  —— 原来橙色系（#FF7043）当文字只有 2.6:1，现在 53 处文字色统一走它，最低 4.61
- `node tools/check.mjs` 第 10 项会自动算这 5 个主题的对比度，低于 4.5 直接报错
## 「橙色表面上的文字」令牌（v1.9.9）

- `--on-primary`：放在 `var(--primary)` 底色上的文字色 —— 浅色 `#3B241C`（对比 6.2）、深色 `#241A16`（对比 8.8）
- 原来这些地方写的是 `color:#fff`：白字在 `#FF8A65` 上只有 **2.74**，深色 `#FF9C77` 只有 **2.04**
- 用到的地方：`.btn-primary .fab .nav-link.active .chip.active .tl-author .story-chip .quiz-who
  .game-tab.active .me-card.on .mem-bar-btn:not(.mem-bar-cancel) .hm-chip.on .mem-item.sel::after .skip-link`
- 深色块 `html[data-theme="dark"] .chip{…}` 会盖掉 `.chip.active` 的橙底 → 末尾显式补回
## 阴影 / 圆角 / 动效令牌（v2.1.1 补齐）

| 令牌 | 值 | 用在哪 |
|---|---|---|
| `--shadow` | 4px 4px 0 rgba(93,64,55,.15) | 卡片默认 |
| `--shadow-sm` | 2px 2px 0 rgba(93,64,55,.12) | 小件（chip / 按钮）|
| `--shadow-hover` | 6px 6px 0 rgba(93,64,55,.15) | **hover 抬起统一这一档**（原来 6px 7px / 6px 6px 混用）|
| `--r-sm` / `--r-md` / `--r-lg` | 12 / 16 / 18 px | 圆角三档（小元素 / 中卡 / 大容器）|

- 全站 hover 不再用 `--bounce`（弹性只留给「入场/成功」）；hover 用 `--ease-out`
- 进度条一律 `transform:scaleX()`（width 动画每帧重排 → 现在纯合成）
- `transition:all` 已全部点名属性（transform / background-color / border-color / color / box-shadow / opacity）
- 主题切换有 `html,body{transition:background-color .28s}`（减少动效时全局规则压成瞬时）
- floaty 只留一档 3.6s（靠 delay 错相）；页脚心跳不再常驻；`mgWin` 并入 `heartbeat`（成功时刻签名动效）