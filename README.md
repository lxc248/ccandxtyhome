# CC & 小汤圆 · 我们的小家 💗

> 奶油手绘风的情侣记录小站：日常、纪念日、心愿、回忆、时光胶囊、悄悄话、情书、小游戏、足迹地图、数据打包…
> 在一起的日子：**2026 年 8 月 19 日** · 当前版本：**v2.0.4**（更新记录见 [CHANGELOG.md](CHANGELOG.md) · 路线图见 [ROADMAP.md](ROADMAP.md)）
>
> 🔒 HTTPS 已开启 · 📲 可添加到手机主屏幕（manifest + service worker）
> 数据互通：已接入 Supabase（`js/config.js`）· 云端数据用暗号（`x-cc-key` 请求头 + RLS 行级策略）保护
>
> 暗号：**不写在代码里**（只有你们俩知道；连输 5 次错会锁 10 分钟；没有「忘记暗号 / 重置」入口）

## 快速开始（本地预览）

```bash
cd cc-love-site
python -m http.server 8000
# 浏览器打开 http://localhost:8000
```

> ⚠️ 不要双击 `index.html` 直接打开（`file://` 下云同步 / 剪贴板等 API 受限）
> 本地预览时如果 `js/config.js` 留空 → 自动进入「纯本地模式」（不连云、只有本机数据）

## 页面一览（17 个）

| 页面 | 内容 |
|---|---|
| 🔒 暗号门 | 云端校验（请求头 `x-cc-key` + RLS）；通过后本机记住，会话内免输 |
| 🏠 首页 | 相爱天数 + 秒表 · 问候语 · 下一个纪念日 · 今日一句 · 今天想对你说 · 小团子宠物 · 首页模块开关 |
| 📔 日常 | 时间线（日期/emoji/标题/地点/正文/照片/视频/标签）· 年月+标签筛选 · 搜索 · ❤️ 点赞 · 心情日历 |
| 🎂 纪念日 | 一周年 / 两个生日 / 里程碑（100·520·777·1000·1314·2000 天）/ 自定义 · 🔔 提醒 + 📆 .ics |
| 🌠 心愿 | 三格统计 · 筛选 · 🎁 认领 · 勾选完成 |
| 🖼 回忆相册 | 照片墙（按月分组 / 视频 / 灯箱 / 设封面 / 存原图 / 多选删除） |
| ⏳ 胶囊 | 时光胶囊（到日子才能拆）|
| 💌 悄悄话 | 悄悄话 + 🎙 语音留言（波形、点击 seek）+ 已读回执 |
| ❓ 问答 | 默契小考 + 💭 每日一题 |
| 🎬 小电影（浮层） | 回忆小电影（Canvas 逐帧 + MediaRecorder 导出 mp4/webm）|
| 💌 情书 | 情书列表 + 阅读浮层（🔊 TTS 朗读）|
| 📈 数据 | 两个 tab：概览（统计看板 / 谁写的 / 月度柱状 / 30 天心情 / 常做的事 / 去过的地方）· 工具备份（📦 zip · 💾 本地存储 · 🌍 给朋友看的一页）|
| 🗺 足迹 | Leaflet + OSM 地图（地点→图钉）· 城市排行 · 年份筛选 |
| 🎞 年度报告 | 年度统计 + 📤 分享长图 |
| 📅 日历 | 全年版（记录 + 心情 + 纪念日）|
| 📅 周报 | 这一周：条数 / 照片 / 七天心情 / 本周记录 |
| 🎮 小游戏 | 🃏 记忆翻牌 · 🤔 默契猜词 |
| 🎄 节日 | 节日庆祝页（圣诞 / 情人节 / 生日…）· 节日愿望 |
| 🎞 我们的故事 | 全部记录按时间线排成一条长故事 |

其他：全局搜索（Ctrl/⌘+K）· 4 套主题皮肤 + 深色模式 · 未读红点 · 备份 JSON · 一键装到手机桌面。

## 数据与同步

- 数据存 `localStorage`，同时同步到 Supabase 表 `cc_data(key text PK, value jsonb, updated_at timestamptz)`
- 数组类数据（日常/心愿/胶囊/悄悄话/纪念日/情书/猜词/今天想对你说）**按 id 合并**，删除写已删清单 `cc_gone`
- 照片走 Storage（`cc-photos` 桶，私密）；小图内嵌 base64
- RLS 策略只放行请求头 `x-cc-key = 暗号` 的请求（SQL 见 [SUPABASE_SQL.md · SUPABASE_HARDEN.sql](SUPABASE_SQL.md · SUPABASE_HARDEN.sql)，暗号已用占位符）
- 离线也能用；联网后自动同步（`visibilitychange` 回来会拉一次）
- **数据 schema 版本**：本机 `cc_schema` 记当前版本（现在 v3），`app.js` 里 `MIGRATIONS` 按 `to` 升序登记每一步迁移（如 v2: `cc_tomb→cc_gone`、v3: 日常字段整形），启动时 `runMigrations()` 自动补齐

## 部署（GitHub Pages）

```bash
git add -A && git commit -m "…"
git push origin main          # 仓库：lxc248/ccandxtyhome
# Settings → Pages → main 分支 → 发布；自定义域名 ccandxtyhome.info（CNAME 文件）
```

DNS：

```
A     @    185.199.108.153 / 109 / 110 / 111
CNAME www  lxc248.github.io
```

## 文件结构

```
cc-love-site/
├── index.html          # 单页骨架（暗号门 + 17 个 page section + 各种浮层）
├── css/style.css       # 全站样式（奶油手绘风 / 4 套皮肤 / 深色模式 / 响应式）
├── js/
│   ├── data.js         # 常量 / 工具 / 日期计算 / 图片压缩 / 题库
│   ├── config.js       # Supabase 配置（留空 = 纯本地）
│   ├── sync.js         # 云同步（拉取/推送/合并/已删清单/上传图片）
│   ├── lock.js         # 暗号门（云端校验）
│   ├── festival.js     # 节日庆祝页
│   └── app.js          # 路由 / 渲染 / 弹窗 / 灯箱 / 小游戏 / 地图 / 导出
├── sw.js               # Service Worker（network-first）
├── manifest.webmanifest
├── img/                # 头像 / 图标 / favicon
├── fonts/              # 自托管字体子集（zcool / baloo2 / caveat，共 195KB）
├── tools/check.mjs     # 工程护栏：一条命令自检 9 项
├── package.json        # npm run check / npm run serve
└── DESIGN.md · ROADMAP.md · CHANGELOG.md · SUPABASE_SQL.md · SUPABASE_HARDEN.sql
```

## 安全说明

- 暗号**不在代码里**，由 Supabase RLS 校验：不带 / 带错 `x-cc-key` 一律返回空
- 数据只有拿着暗号的人能读；别人拿到 repo 也只有空壳框架
- 对外分享用「🌍 给朋友看的一页」生成独立 HTML 快照（只含你挑的那几条，不含私密内容）

## 日常维护清单

| 频率 | 做什么 |
|---|---|
| 每次更新 | 改 `index.html` 的 `?v=x.y.z` + 页脚版本 → `README` 版本 → `sw.js` 的 `CACHE` → `CHANGELOG` 顶部 |
| 每周 | 数据页「📦 导出 zip」存一份到手机（双保险）|
| 每月 | Supabase 里看一眼 `cc_data`（应有 18 行左右）· 确认 RLS 还拦得住（无 header 应返回 `[]`）|
| 出问题时 | 数据页「📦 从 zip 恢复」；或控制台里看 `localStorage`；换设备就重新输一次暗号（`cc_data_key` 会被重写）|

## 工程护栏（一条命令自检）

```bash
node tools/check.mjs        # 或 npm run check
```

会检查 15 件事（零依赖，1 秒跑完）：

```
1 版本一致性      页脚 / ?v= / sw.js CACHE / README / CHANGELOG 五处必须一样
2 重复 id         index.html 里的 id 不许重复
3 id 引用          app.js 里 getElementById 的每个 id 都能找到（含模板里生成的）
4 SVG 图标        <use href="#i-…"> 都在 sprite 里
5 路由            data-page / ⌘K 快捷前往的 page 都在 valid 路由表里
6 sw.js 清单      CORE 里的文件都在磁盘上
7 临时文件        根目录不许有 _ 开头的文件
8 JS 语法         node --check 6 个 js 文件
9 无障碍/深色     prefers-reduced-motion · aria-label · 硬编码浅色
10 颜色对比度      5 个主题的 ink-soft / primary-text 必须 ≥ 4.5（WCAG AA）
11 schema 版本     SCHEMA_VERSION 必须等于迁移清单里最大的 to
12 内容量          语录 / 每日一题 / 小考 / 一起做点什么 / 徽章 / 猜词 下限
13 性能预算        app.js · style.css · index.html · data.js 体积 + 无阻塞脚本
14 未转义插值      模板里的 emoji / 属性插值必须走 esc() / escAttr()
15 字体自托管      @font-face 指向本地文件 + 不再依赖 Google Fonts
```

