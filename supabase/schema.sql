-- managie.ma — Supabase schema
-- Run this file in the Supabase SQL Editor, then run supabase/seed.sql.

create table if not exists public.products (
  id text primary key,
  name text not null,
  sku text not null default '',
  category text not null default '',
  stock integer not null default 0,
  min_stock integer not null default 0,
  price numeric(10, 2) not null default 0,
  supplier text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.movements (
  id text primary key,
  product text not null,
  type text not null check (type in ('Entrée', 'Sortie')),
  qty integer not null,
  at text not null default '',
  "by" text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.sales (
  id text primary key,
  ref text not null,
  client text not null,
  items integer not null default 0,
  total numeric(10, 2) not null default 0,
  at text not null default '',
  status text not null default 'En attente',
  created_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id text primary key,
  ref text not null,
  client text not null,
  total numeric(10, 2) not null default 0,
  due text not null default '',
  status text not null default 'En attente',
  created_at timestamptz not null default now()
);

create table if not exists public.clients (
  id text primary key,
  name text not null,
  city text not null default '',
  phone text not null default '',
  orders integer not null default 0,
  total numeric(10, 2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.suppliers (
  id text primary key,
  name text not null,
  city text not null default '',
  phone text not null default '',
  products integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.top_sales (
  name text primary key,
  qty integer not null default 0
);

create table if not exists public.app_settings (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Row level security.
-- The demo uses the anon key without sign-in, so these policies allow the
-- public anon role to read and write. Before production, connect Supabase Auth
-- and replace the anon policies with owner-based ones.
alter table public.products enable row level security;
alter table public.movements enable row level security;
alter table public.sales enable row level security;
alter table public.invoices enable row level security;
alter table public.clients enable row level security;
alter table public.suppliers enable row level security;
alter table public.top_sales enable row level security;
alter table public.app_settings enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array[
    'products', 'movements', 'sales', 'invoices',
    'clients', 'suppliers', 'top_sales', 'app_settings'
  ]
  loop
    execute format('drop policy if exists "demo anon read" on public.%I', t);
    execute format('drop policy if exists "demo anon write" on public.%I', t);
    execute format('create policy "demo anon read" on public.%I for select to anon using (true)', t);
    execute format('create policy "demo anon write" on public.%I for all to anon using (true) with check (true)', t);
  end loop;
end $$;

-- Storage bucket for shop files (product photos, logos, invoices PDF).
insert into storage.buckets (id, name, public)
values ('managie', 'managie', true)
on conflict (id) do nothing;

drop policy if exists "managie public read" on storage.objects;
drop policy if exists "managie anon write" on storage.objects;
create policy "managie public read" on storage.objects
  for select using (bucket_id = 'managie');
create policy "managie anon write" on storage.objects
  for insert to anon with check (bucket_id = 'managie');
