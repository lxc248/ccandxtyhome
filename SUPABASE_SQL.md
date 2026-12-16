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
