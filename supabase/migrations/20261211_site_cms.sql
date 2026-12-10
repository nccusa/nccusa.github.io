-- 官網後台（nccusa.tw/admin/site/）用的資料表和函式
-- 專案：nccu-graduation-scarf（和報帳系統、領巾後台、幹部入口共用登入）
-- 只新增 site_ 開頭的東西，不改任何既有的表和函式。
--
-- 權限：
--   編輯（存草稿、看修改紀錄）：報帳系統裡 status = 'active' 的帳號，學生議會除外
--   發布：會長、副會長（rb_profiles.department 是「會長」或「副會長」）
--   已發布的內容（site_published）：任何人都能讀，因為它本來就是公開網站的內容；GitHub 發布時用它
-- 兩張表都開 RLS、不給任何 policy：只能透過下面的函式讀寫。

create table if not exists public.site_docs (
  key text primary key check (key in ('site','hero','intro','toc','rights','press','impact','photos','partner','about','closing','library')),
  draft jsonb not null,
  published jsonb,
  draft_updated_at timestamptz not null default now(),
  draft_updated_by uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  published_by uuid references auth.users(id) on delete set null
);
comment on table public.site_docs is '官網每一個區塊的內容：draft 是草稿，published 是網站上正在用的版本';

create table if not exists public.site_revisions (
  id bigint generated always as identity primary key,
  key text not null,
  content jsonb not null,
  action text not null check (action in ('save','publish','restore')),
  note text,
  at timestamptz not null default now(),
  by uuid references auth.users(id) on delete set null,
  by_name text
);
create index if not exists site_revisions_key_at on public.site_revisions (key, at desc);
comment on table public.site_revisions is '官網內容的修改紀錄：每次存草稿、發布都留一筆，每個區塊保留最近 200 筆';

alter table public.site_docs enable row level security;
alter table public.site_revisions enable row level security;
revoke all on public.site_docs, public.site_revisions from anon, authenticated;

-- ---------- 權限判斷 ----------
create or replace function public.site_can_edit() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rb_profiles r
    where r.id = auth.uid() and r.status = 'active' and coalesce(r.department, '') <> '學生議會')
$$;

create or replace function public.site_can_publish() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rb_profiles r
    where r.id = auth.uid() and r.status = 'active' and r.department in ('會長', '副會長'))
$$;

create or replace function public.site_my_name() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select r.full_name from public.rb_profiles r where r.id = auth.uid()), '')
$$;

-- ---------- 後台用 ----------
create or replace function public.site_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', public.site_my_name(),
    'department', (select r.department from public.rb_profiles r where r.id = auth.uid()),
    'can_edit', public.site_can_edit(),
    'can_publish', public.site_can_publish())
$$;

create or replace function public.site_load() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.site_can_edit() then raise exception '這個帳號不能編輯官網' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'key', d.key, 'draft', d.draft, 'published', d.published,
      'draft_updated_at', d.draft_updated_at,
      'draft_by_name', (select r.full_name from public.rb_profiles r where r.id = d.draft_updated_by),
      'published_at', d.published_at,
      'published_by_name', (select r.full_name from public.rb_profiles r where r.id = d.published_by)) order by d.key)
    from public.site_docs d), '[]'::jsonb);
end $$;

-- 存草稿。p_base 是開始編輯時看到的 draft_updated_at；別人先存了就拒絕（避免互相蓋掉）
create or replace function public.site_save(p_key text, p_draft jsonb, p_base timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.site_docs; me text := public.site_my_name();
begin
  if not public.site_can_edit() then raise exception '這個帳號不能編輯官網' using errcode = '42501'; end if;
  if p_draft is null or jsonb_typeof(p_draft) <> 'object' then raise exception '內容格式不對' using errcode = '22023'; end if;
  if octet_length(p_draft::text) > 600000 then raise exception '內容太大（超過 600 KB）' using errcode = '22023'; end if;
  select * into d from public.site_docs where key = p_key for update;
  if not found then raise exception '沒有這個區塊：%', p_key using errcode = '22023'; end if;
  if p_base is not null and d.draft_updated_at is distinct from p_base then
    raise exception 'conflict' using errcode = 'P0001', hint = '有人在你之後也改了這一段，而且先存了';
  end if;
  update public.site_docs set draft = p_draft, draft_updated_at = now(), draft_updated_by = auth.uid() where key = p_key
    returning * into d;
  insert into public.site_revisions (key, content, action, by, by_name) values (p_key, p_draft, 'save', auth.uid(), me);
  delete from public.site_revisions where key = p_key and id not in
    (select id from public.site_revisions where key = p_key order by at desc limit 200);
  return jsonb_build_object('draft_updated_at', d.draft_updated_at, 'draft_by_name', me);
end $$;

-- 發布：把所有和網站上不一樣的草稿變成正式版本。真正更新網站由 Edge Function site-publish 通知 GitHub
create or replace function public.site_publish(p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me text := public.site_my_name(); k text; keys text[] := '{}';
begin
  if not public.site_can_publish() then raise exception '發布要由會長或副會長按' using errcode = '42501'; end if;
  if coalesce(btrim(p_note), '') = '' then raise exception '請寫這次改了什麼' using errcode = '22023'; end if;
  if exists (select 1 from public.site_docs where draft is distinct from published) then
    update public.site_docs set draft = jsonb_set(draft, '{updated}', to_jsonb(to_char(now() at time zone 'Asia/Taipei', 'YYYY-MM-DD')))
      where key = 'site';
  end if;
  for k in select key from public.site_docs where draft is distinct from published order by key for update loop
    update public.site_docs set published = draft, published_at = now(), published_by = auth.uid() where key = k;
    insert into public.site_revisions (key, content, action, note, by, by_name)
      select key, draft, 'publish', left(p_note, 300), auth.uid(), me from public.site_docs where key = k;
    keys := keys || k;
  end loop;
  return jsonb_build_object('published_at', now(), 'keys', to_jsonb(keys));
end $$;

create or replace function public.site_history(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.site_can_edit() then raise exception '這個帳號不能編輯官網' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'at', at, 'by_name', by_name, 'action', action, 'note', note) order by at desc)
    from (select * from public.site_revisions where key = p_key order by at desc limit 60) r), '[]'::jsonb);
end $$;

create or replace function public.site_revision(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.site_can_edit() then raise exception '這個帳號不能編輯官網' using errcode = '42501'; end if;
  return (select content from public.site_revisions where id = p_id);
end $$;

-- ---------- 公開：GitHub 發布時讀這個 ----------
create or replace function public.site_published() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(key, published), '{}'::jsonb) from public.site_docs where published is not null
$$;

revoke execute on function public.site_can_edit(), public.site_can_publish(), public.site_my_name(), public.site_me(), public.site_load(),
  public.site_save(text, jsonb, timestamptz), public.site_publish(text), public.site_history(text), public.site_revision(bigint),
  public.site_published() from public, anon;
grant execute on function public.site_me(), public.site_load(), public.site_save(text, jsonb, timestamptz), public.site_publish(text),
  public.site_history(text), public.site_revision(bigint), public.site_published() to authenticated;
grant execute on function public.site_published() to anon;

-- 權限判斷的小函式只給其他 site_ 函式內部用，不開給登入的人直接呼叫
revoke execute on function public.site_can_edit(), public.site_can_publish(), public.site_my_name() from authenticated;
