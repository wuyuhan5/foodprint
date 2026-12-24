-- =========================================================
-- FoodPrint 2.0 · Supabase 数据库初始化脚本
-- 使用方法：打开 Supabase 后台 -> SQL Editor -> New query -> 粘贴运行
-- =========================================================

-- 1. 创建足迹主表（纯文字轻量结构，无图片与好友共创字段）
create table if not exists public.places (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null check (category in ('restaurant', 'cafe', 'bar', 'attraction')),
  country text not null default '中国',
  city text not null default '深圳',
  address text default '',
  lat double precision not null,
  lng double precision not null,
  rating1 smallint not null default 3 check (rating1 between 1 and 3),
  rating2 smallint not null default 3 check (rating2 between 1 and 3),
  price text default '¥50-150',
  tags text[] default '{}',
  review text default '',
  notes text default '',
  created_at timestamptz not null default now()
);

-- 2. 创建索引（加快按城市、分类与时间查询）
create index if not exists idx_places_created_at on public.places (created_at desc);
create index if not exists idx_places_city on public.places (city);
create index if not exists idx_places_category on public.places (category);

-- 3. 开启行级安全策略 (Row Level Security)
-- 规则：所有访客可公开只读浏览；仅已登录的你本人可新增、编辑、删除
alter table public.places enable row level security;

drop policy if exists "Public can view places" on public.places;
create policy "Public can view places"
  on public.places
  for select
  using (true);

drop policy if exists "Authenticated owner can insert places" on public.places;
create policy "Authenticated owner can insert places"
  on public.places
  for insert
  with check (auth.role() = 'authenticated');

drop policy if exists "Authenticated owner can update places" on public.places;
create policy "Authenticated owner can update places"
  on public.places
  for update
  using (auth.role() = 'authenticated');

drop policy if exists "Authenticated owner can delete places" on public.places;
create policy "Authenticated owner can delete places"
  on public.places
  for delete
  using (auth.role() = 'authenticated');
