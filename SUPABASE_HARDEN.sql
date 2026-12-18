-- ============================================================
-- Supabase 加固 · bcrypt 慢校验（v2.0.4 · 保留原暗号）
--
-- 干什么：把 RLS 里的「字符串相等比较」换成 bcrypt 比对。
--   以前：猜错 1 次几乎 0 成本 → 6 位数字 100 万种，脚本一晚上能穷举完
--   以后：每猜 1 次服务器都要算一次 bcrypt（约 50–150ms）→ 穷举被拖死
--
-- 怎么用：
--   1. 把下面所有 <PASSCODE> 换成你们现在的暗号（只在这一行，跑完就删掉不要保存）
--   2. 打开 https://supabase.com/dashboard/project/gpgfzfujmwkohuzjypdv/sql/new
--   3. 整段粘贴 → 点 Run → 看到 "Success" 就好
--   4. 网页端不用改、暗号也不用改
--   5. 顺手把这段 SQL 从编辑器里删掉（别留在文章历史里）
-- ============================================================

-- pgcrypto 一般在 extensions schema；两处都放上，后面就不写前缀了
set search_path = public, extensions;
create extension if not exists pgcrypto with schema extensions;

-- ① 暗号哈希放一张 anon 完全读不到的小表
create table if not exists public.cc_secret (
  k text primary key,
  h text not null
);
alter table public.cc_secret enable row level security;     -- 没有任何 policy → anon 读不到
revoke all on public.cc_secret from anon, authenticated;

-- 生成 bcrypt 哈希（cost 10；嫌慢可改 8，抗爆破效果仍够）
insert into public.cc_secret(k, h)
values ('cc_key', crypt('<PASSCODE>', gen_salt('bf', 10)))
on conflict (k) do update set h = excluded.h;

-- ② 校验函数：security definer（内部能读 cc_secret，外部连表都读不到）
create or replace function public.cc_check_key(txt text)
returns boolean
language sql
stable
security definer
set search_path = public, extensions
as $$
  select case
    when txt is null or txt = '' then false
    else exists (
      select 1 from public.cc_secret s
      where s.k = 'cc_key' and crypt(txt, s.h) = s.h
    )
  end;
$$;
grant execute on function public.cc_check_key(text) to anon, authenticated;

-- ③ cc_data 策略：改成 bcrypt 比对
drop policy if exists cc_data_key_all on public.cc_data;
create policy cc_data_key_all on public.cc_data
  for all
  using      ( public.cc_check_key(current_setting('request.headers', true)::json ->> 'x-cc-key') )
  with check ( public.cc_check_key(current_setting('request.headers', true)::json ->> 'x-cc-key') );

-- ④ 照片桶（storage.objects）三个策略：同样改
drop policy if exists cc_photos_read  on storage.objects;
drop policy if exists cc_photos_write on storage.objects;
drop policy if exists cc_photos_del   on storage.objects;

create policy cc_photos_read on storage.objects
  for select
  using ( bucket_id = 'cc-photos'
          and public.cc_check_key(current_setting('request.headers', true)::json ->> 'x-cc-key') );

create policy cc_photos_write on storage.objects
  for insert
  with check ( bucket_id = 'cc-photos'
          and public.cc_check_key(current_setting('request.headers', true)::json ->> 'x-cc-key') );

create policy cc_photos_del on storage.objects
  for delete
  using ( bucket_id = 'cc-photos'
          and public.cc_check_key(current_setting('request.headers', true)::json ->> 'x-cc-key') );

-- ============================================================
-- 以后要改暗号：只跑这三行（把 xxxxxx 换成新暗号）
--   set search_path = public, extensions;
--   insert into public.cc_secret(k, h)
--   values ('cc_key', crypt('xxxxxx', gen_salt('bf', 10)))
--   on conflict (k) do update set h = excluded.h;
-- ============================================================

-- ============================================================
-- 怎么验证改好了（在你电脑上跑）
--   1) 不带暗号 → 应该是 []
--      curl "https://gpgfzfujmwkohuzjypdv.supabase.co/rest/v1/cc_data?select=key" \
--           -H "apikey: sb_publishable_..."
--   2) 带对暗号 → 能看到 __check / cc_daily …
--      curl "...?select=key" -H "apikey: sb_publishable_..." -H "x-cc-key: <暗号>"
--   3) 带错暗号 → [] 并且**耗时明显变长**（bcrypt 生效的直接证据）
--      curl -o /dev/null -w "%{time_total}s\n" "...?select=key" \
--           -H "apikey: sb_publishable_..." -H "x-cc-key: 999999"
-- ============================================================
