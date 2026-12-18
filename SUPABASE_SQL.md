# Supabase 一次性设置（贴一次就够）

> ⚠️ 先做一件事：把下面 SQL 里所有的 `<PASSCODE>` 换成**你们自己的暗号**（6 位数字）。
> 这个文件是公开的，所以暗号绝不能写进来。

> 打开：https://supabase.com/dashboard/project/gpgfzfujmwkohuzjypdv/sql/new
> 把下面整段（替换完 `<PASSCODE>` 后）粘进去 → 点 **Run** → 看到 "Success. No rows returned" 就好

```sql
-- ============================================================
-- ① cc_data：只放行「带对暗号（x-cc-key）」的请求
-- ============================================================
drop policy if exists cc_data_anon_all on public.cc_data;

create policy cc_data_key_all on public.cc_data
  for all
  using      ( (current_setting('request.headers', true)::json ->> 'x-cc-key') = '<PASSCODE>' )
  with check ( (current_setting('request.headers', true)::json ->> 'x-cc-key') = '<PASSCODE>' );

-- 登录校验用的标志行（存在 = 暗号正确）
insert into public.cc_data(key, value)
values ('__check', '{"ok":true}'::jsonb)
on conflict (key) do nothing;

-- ============================================================
-- ② 照片桶 cc-photos（私有，同样只认暗号）—— 留给"照片搬云端"用
-- ============================================================
insert into storage.buckets (id, name, public)
values ('cc-photos', 'cc-photos', false)
on conflict (id) do nothing;

drop policy if exists cc_photos_read  on storage.objects;
drop policy if exists cc_photos_write on storage.objects;
drop policy if exists cc_photos_del   on storage.objects;

create policy cc_photos_read on storage.objects
  for select
  using ( bucket_id = 'cc-photos'
          and (current_setting('request.headers', true)::json ->> 'x-cc-key') = '<PASSCODE>' );

create policy cc_photos_write on storage.objects
  for insert
  with check ( bucket_id = 'cc-photos'
          and (current_setting('request.headers', true)::json ->> 'x-cc-key') = '<PASSCODE>' );

create policy cc_photos_del on storage.objects
  for delete
  using ( bucket_id = 'cc-photos'
          and (current_setting('request.headers', true)::json ->> 'x-cc-key') = '<PASSCODE>' );
```

## 怎么验证成功了

```bash
# 不带暗号 → 应该是空数组 []
curl "https://gpgfzfujmwkohuzjypdv.supabase.co/rest/v1/cc_data?select=key" \
  -H "apikey: sb_publishable_..." 

# 带暗号 → 才能看到 __check / cc_daily / cc_wishes
curl "https://gpgfzfujmwkohuzjypdv.supabase.co/rest/v1/cc_data?select=key" \
  -H "apikey: sb_publishable_..." -H "x-cc-key: <PASSCODE>"
```

## 改暗号怎么办

暗号写在两个地方（都是这段 SQL 里的 `<PASSCODE>`）：

1. `cc_data_key_all` 策略里的 `= '<PASSCODE>'`
2. `storage.objects` 三个策略里的 `= '<PASSCODE>'`

改法：把 SQL 里的 `<PASSCODE>` 换成新暗号，把 `drop policy if exists ...` 那几行一起跑一遍即可。
（网页端不用改：暗号是用户输入 → 存浏览器 localStorage）

---

# 可选加固（v2.0.3 审计建议）

> 现状：暗号是 6 位数字，RLS 只做字符串相等比较 → 理论上有人可以拿 publishable key 直接对着
> `rest/v1/cc_data?select=key&key=eq.__check` **无限次猜**（页面上那个「5 次锁 10 分钟」只在本机，拦不住脚本）。
> 下面两件事能把这条路堵死，二选一或都做都行。

## A. 换成 20 位随机暗号（最省事，推荐）

1. 生成一个：`openssl rand -base64 15`（或随便一串 20 位大小写字母+数字）
2. 打开 https://supabase.com/dashboard/project/gpgfzfujmwkohuzjypdv/sql/new
3. 把上面「一次性设置」那段 SQL 里的 `<PASSCODE>` 换成新暗号，**再 Run 一遍**（会 drop 掉旧策略重建）
4. 你和 TA 的手机各自清掉旧的：设置 → 站点数据 → 清除（或换隐私模式打开），重新输新暗号一次
   > 也可以不清——但旧暗号已经失效，下次解锁会让你重新输入

## B. 加 bcrypt 慢校验（保留 6 位暗号也能抗爆破）

服务器的每次比较都做一个 bcrypt 哈希（几百毫秒），暴力枚举直接被拖死。
把 `cc_data` / `cc-photos` 策略里那句

```sql
(current_setting('request.headers', true)::json ->> 'x-cc-key') = '<PASSCODE>'
```

换成：

```sql
-- 先在 SQL 编辑器里生成 bcrypt 哈希（把 118324 换成你们自己的暗号！）
create extension if not exists pgcrypto;
select crypt('<PASSCODE>', gen_salt('bf', 10));   -- 把输出那串 $2a$10$... 记下来

-- 然后策略里改成：
crypt(current_setting('request.headers', true)::json ->> 'x-cc-key', '<上面那串 bcrypt>') = '<上面那串 bcrypt>'
```

> 注意：每次未命中都会算一次 bcrypt，慢但只有你们两个人用，无感。