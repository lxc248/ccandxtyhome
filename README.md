# CC & 小汤圆 · 我们的小家 💗

> 奶油手绘风的情侣记录小站：日常、纪念日、心愿、回忆、时光胶囊、悄悄话。
> 在一起的日子：**2026 年 8 月 19 日** · 当前版本：**v1.6.10**（更新记录见 [CHANGELOG.md](CHANGELOG.md) · 路线图见 [ROADMAP.md](ROADMAP.md)）
>
> 🔒 HTTPS 已开启 · 📲 可添加到手机主屏幕（manifest + service worker）
> 数据互通：已接入 Supabase（`js/config.js`）· 🔒 云端数据用暗号（`x-cc-key` 请求头 + RLS）保护
>
> 暗号：不写在代码里（只有你们俩知道；连输 5 次错会锁 10 分钟）
>
> 默认暗号：**1314**（长按锁页的两颗心 1.2 秒可改密，改密需先输入当前暗号）

## 快速开始（本地预览）

```bash
cd cc-love-site
python -m http.server 8000
# 浏览器打开 http://localhost:8000
```

> ⚠️ 不要双击 index.html 直接打开（file:// 下加密功能不可用）
> 默认暗号：`1314`（长按锁页的两颗心 1.2 秒可改密，改密需先验证当前暗号）

## 功能

| 页面 | 内容 |
|---|---|
| 🔒 密码门 | SHA-256 加密暗号，会话内记住解锁状态 |
| 🏠 首页 | 相爱天数（自动计算）· 下一个纪念日倒计时 + 进度条 · 每日随机语录 |
| 📔 日常 | 时间线记录：日期 / 心情 emoji / 标题 / 地点 / 正文 / 照片（自动压缩到 1280px）· 年月筛选 |
| 🎂 纪念日 | 一周年 / 生日（CC 3.24 · 小汤圆 11.08）/ 100天·520天·777天·1000天·1314天·2000天 里程碑 |
| 🌠 心愿 | 三格统计 + 筛选 + 勾选完成（预置：去重庆玩一次）|
| 📸 回忆 | 照片墙 + 灯箱（←→ 翻页 / ESC 关闭）|

## 数据与同步

- **本地模式**（默认）：数据存 localStorage，零配置直接用
- **云端同步**（可选）：
  1. 注册 [Supabase](https://supabase.com)（免费）
  2. 建表 `cc_data`：`key (text, PK)` · `value (jsonb)` · `updated_at (timestamptz)`
  3. 把项目的 URL 和 anon key 填进 `js/config.js`
  4. 两台手机会自动双向同步（远端较新才覆盖本地）

## 部署（GitHub Pages）

```bash
git init && git add -A && git commit -m "init"
# 建 GitHub 仓库 ccandxtyhome 后：
git remote add origin https://github.com/lxc248/ccandxtyhome.git
git push -u origin main
# 仓库 Settings → Pages → main 分支 → 发布
```

然后在 Northwest 的域名 DNS 里加（指向 GitHub Pages）：

```
A     @    185.199.108.153
A     @    185.199.109.153
A     @    185.199.110.153
A     @    185.199.111.153
CNAME www  lxc248.github.io
```

## 文件结构

```
cc-love-site/
├── index.html        # 单页骨架（密码门 + 5 页）
├── css/style.css      # 全站样式（奶油手绘风）
├── js/
│   ├── data.js        # 常量 / 工具 / 日期计算 / 图片压缩
│   ├── config.js      # Supabase 配置（留空 = 纯本地）
│   ├── sync.js        # 云端同步（可选）
│   ├── lock.js        # 密码门
│   └── app.js         # 路由 / 渲染 / 弹窗 / 灯箱
├── img/               # 手绘 SVG 头像（CC 小熊 & 小汤圆团子）
└── DESIGN.md          # 设计规范
```

## 安全说明

密码是客户端 SHA-256 加盐哈希的"软锁"：防路人，不防懂技术的人翻源码。私人照片请知悉这一点（介意的话给 GitHub 仓库设 Private + 换付费托管，或照片只存线上不进 git）。
