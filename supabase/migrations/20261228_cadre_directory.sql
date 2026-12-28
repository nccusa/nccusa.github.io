-- 幹部名冊（2026-12-28，帳號改造第 2 步）
-- 目的：幹部是誰、哪一屆、部門、職位、狀態，從報帳的 rb_profiles 獨立出來，放在幹部入口管理。
-- 這一步只新增兩張表和幾支函式，不改任何現有的表、函式和權限；現有系統照舊讀 rb_profiles。
-- 誰能管：rb_profiles 使用中且部門是「會長」「副會長」的人，或名冊裡被會長指定為名冊管理員的人。
-- 所有讀寫都走 security definer 函式；表本身不開給 anon / authenticated。

create table if not exists public.cadre_directory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,   -- 已開通的登入帳號；還沒開通是 null
  email text not null unique,
  full_name text not null,
  term integer not null default 27,                                    -- 第幾屆
  department text not null,
  position text not null,
  login_kind text not null default 'school' check (login_kind in ('school', 'email')),   -- 學校 Google／一般信箱
  status text not null default 'active' check (status in ('active', 'handover', 'disabled')), -- 使用中／交接中／停用
  external boolean not null default false,                             -- 校外人士
  external_reason text,
  expires_on date,                                                     -- 校外帳號到期日
  is_director_admin boolean not null default false,                    -- 名冊管理員（只有會長能指定，第 5 步）
  note text,
  created_by uuid, created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  disabled_at timestamptz, disabled_reason text,
  constraint cadre_email_lower check (email = lower(email)),
  constraint cadre_external_reason check (not external or coalesce(external_reason, '') <> '')
);
comment on table public.cadre_directory is '幹部名冊。2026-12-28 起的身分來源；各系統的權限表（rb_profiles.role、gs.staff）還是各自管。';

create table if not exists public.cadre_directory_log (
  id bigserial primary key,
  directory_id uuid references public.cadre_directory(id) on delete set null,
  action text not null,            -- create / update / status / import
  before jsonb,
  after jsonb,
  actor uuid,                      -- 誰改的（auth.users.id）；匯入時 null
  actor_name text,
  at timestamptz not null default now()
);

alter table public.cadre_directory enable row level security;
alter table public.cadre_directory_log enable row level security;
revoke all on public.cadre_directory, public.cadre_directory_log from anon, authenticated;
revoke all on sequence public.cadre_directory_log_id_seq from anon, authenticated;

-- 現在誰能管名冊
create or replace function public.cadre_can_manage()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.rb_profiles r
    where r.id = auth.uid() and r.status = 'active' and r.department in ('會長', '副會長')
  ) or exists (
    select 1 from public.cadre_directory d
    where d.user_id = auth.uid() and d.status = 'active' and d.is_director_admin
  )
$$;

create or replace function public.cadre_actor_name()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select r.full_name from public.rb_profiles r where r.id = auth.uid()),
                  (select d.full_name from public.cadre_directory d where d.user_id = auth.uid()), '')
$$;

-- 名冊一列變成 json（含這個人在三個系統現在的身分，只讀）
create or replace function public.cadre_row_json(d public.cadre_directory)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(d) || jsonb_build_object(
    'rb_role',    (select r.role   from public.rb_profiles r where r.id = d.user_id),
    'rb_status',  (select r.status from public.rb_profiles r where r.id = d.user_id),
    'gs_role',    (select s.role   from gs.staff s where s.user_id = d.user_id),
    'site_edit',  d.user_id is not null and exists (select 1 from public.rb_profiles r where r.id = d.user_id and r.status = 'active' and coalesce(r.department, '') <> '學生議會'),
    'site_publish', d.user_id is not null and exists (select 1 from public.rb_profiles r where r.id = d.user_id and r.status = 'active' and r.department in ('會長', '副會長'))
  )
$$;

create or replace function public.cadre_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.cadre_can_manage() then raise exception '只有會長、副會長和名冊管理員能看名冊'; end if;
  return jsonb_build_object(
    'me', auth.uid(),
    'rows', coalesce((select jsonb_agg(public.cadre_row_json(d) order by d.status, d.term desc, d.department, d.full_name) from public.cadre_directory d), '[]'::jsonb)
  );
end $$;

-- 新增或修改一筆。p 可以有：id（修改時）、email、full_name、term、department、position、login_kind、external、external_reason、expires_on、note
create or replace function public.cadre_upsert(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_old public.cadre_directory;
  v_new public.cadre_directory;
  v_email text := lower(btrim(coalesce(p ->> 'email', '')));
  v_name text := btrim(coalesce(p ->> 'full_name', ''));
  v_dept text := btrim(coalesce(p ->> 'department', ''));
  v_pos text := btrim(coalesce(p ->> 'position', ''));
  v_kind text := coalesce(nullif(p ->> 'login_kind', ''), 'school');
  v_ext boolean := coalesce((p ->> 'external')::boolean, false);
  v_term integer := coalesce((p ->> 'term')::integer, 27);
begin
  if not public.cadre_can_manage() then raise exception '只有會長、副會長和名冊管理員能改名冊'; end if;
  if v_email !~ '^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$' then raise exception '信箱格式不對'; end if;
  if char_length(v_name) not between 1 and 30 or v_name ~ '[<>]' then raise exception '姓名要 1 到 30 字，不能有 < 或 >'; end if;
  if v_dept = '' or v_pos = '' then raise exception '部門和職位都要填'; end if;
  if v_kind not in ('school', 'email') then raise exception '登入方式只能是學校 Google 或一般信箱'; end if;
  if v_kind = 'school' and v_email !~ '@g\.nccu\.edu\.tw$' then raise exception '學校 Google 要用 學號@g.nccu.edu.tw 的信箱；校外或其他信箱請選「一般信箱」'; end if;
  if v_ext and coalesce(btrim(p ->> 'external_reason'), '') = '' then raise exception '校外人士要寫理由'; end if;
  if v_term not between 1 and 99 then raise exception '屆數不對'; end if;

  if v_id is null then
    insert into public.cadre_directory (email, full_name, term, department, position, login_kind, external, external_reason, expires_on, note, created_by, updated_by,
      user_id)
    values (v_email, v_name, v_term, v_dept, v_pos, v_kind, v_ext, nullif(btrim(p ->> 'external_reason'), ''), nullif(p ->> 'expires_on', '')::date, nullif(btrim(p ->> 'note'), ''), auth.uid(), auth.uid(),
      (select r.id from public.rb_profiles r where lower(r.email) = v_email))   -- 已經有報帳帳號的直接接上
    returning * into v_new;
    insert into public.cadre_directory_log (directory_id, action, before, after, actor, actor_name)
    values (v_new.id, 'create', null, to_jsonb(v_new), auth.uid(), public.cadre_actor_name());
  else
    select * into v_old from public.cadre_directory where id = v_id;
    if v_old.id is null then raise exception '找不到這筆名冊'; end if;
    update public.cadre_directory set
      email = v_email, full_name = v_name, term = v_term, department = v_dept, position = v_pos, login_kind = v_kind,
      external = v_ext, external_reason = nullif(btrim(p ->> 'external_reason'), ''), expires_on = nullif(p ->> 'expires_on', '')::date,
      note = nullif(btrim(p ->> 'note'), ''), updated_by = auth.uid(), updated_at = now()
    where id = v_id returning * into v_new;
    insert into public.cadre_directory_log (directory_id, action, before, after, actor, actor_name)
    values (v_id, 'update', to_jsonb(v_old), to_jsonb(v_new), auth.uid(), public.cadre_actor_name());
  end if;
  return public.cadre_row_json(v_new);
exception when unique_violation then
  raise exception '這個信箱已經在名冊裡';
end $$;

-- 改狀態：active（使用中）、handover（交接中）、disabled（停用）。
-- 第 2 步只改名冊，不鎖登入帳號；鎖帳號和各系統連動是第 5 步。
create or replace function public.cadre_set_status(p_id uuid, p_status text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_old public.cadre_directory; v_new public.cadre_directory;
begin
  if not public.cadre_can_manage() then raise exception '只有會長、副會長和名冊管理員能改名冊'; end if;
  if p_status not in ('active', 'handover', 'disabled') then raise exception '狀態不對'; end if;
  select * into v_old from public.cadre_directory where id = p_id;
  if v_old.id is null then raise exception '找不到這筆名冊'; end if;
  if v_old.user_id = auth.uid() and p_status <> 'active' then raise exception '不能停用自己'; end if;
  if p_status = 'disabled' and coalesce(btrim(p_reason), '') = '' then raise exception '停用要寫原因'; end if;
  update public.cadre_directory set
    status = p_status,
    disabled_at = case when p_status = 'disabled' then now() else null end,
    disabled_reason = case when p_status = 'disabled' then btrim(p_reason) else null end,
    updated_by = auth.uid(), updated_at = now()
  where id = p_id returning * into v_new;
  insert into public.cadre_directory_log (directory_id, action, before, after, actor, actor_name)
  values (p_id, 'status', to_jsonb(v_old), to_jsonb(v_new), auth.uid(), public.cadre_actor_name());
  return public.cadre_row_json(v_new);
end $$;

create or replace function public.cadre_log(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.cadre_can_manage() then raise exception '只有會長、副會長和名冊管理員能看名冊'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'action', l.action, 'before', l.before, 'after', l.after, 'actor_name', l.actor_name, 'at', l.at) order by l.at desc)
    from public.cadre_directory_log l where l.directory_id = p_id), '[]'::jsonb);
end $$;

revoke execute on function public.cadre_can_manage(), public.cadre_actor_name(), public.cadre_row_json(public.cadre_directory),
  public.cadre_list(), public.cadre_upsert(jsonb), public.cadre_set_status(uuid, text, text), public.cadre_log(uuid) from public, anon;
grant execute on function public.cadre_can_manage(), public.cadre_list(), public.cadre_upsert(jsonb), public.cadre_set_status(uuid, text, text), public.cadre_log(uuid) to authenticated;
revoke execute on function public.cadre_actor_name(), public.cadre_row_json(public.cadre_directory) from authenticated;

-- 初始名單：把報帳名冊裡 18 位使用中的幹部匯進來（只讀 rb_profiles，不改它）
insert into public.cadre_directory (user_id, email, full_name, term, department, position, login_kind, status, created_at, updated_at)
select r.id, lower(r.email), r.full_name, 27, r.department, r.position,
  case when lower(r.email) ~ '@g\.nccu\.edu\.tw$' then 'school' else 'email' end,
  'active', coalesce(r.approved_at, r.created_at, now()), now()
from public.rb_profiles r
where r.status = 'active'
on conflict (email) do nothing;

insert into public.cadre_directory_log (directory_id, action, after, actor, actor_name)
select d.id, 'import', to_jsonb(d), null, '從報帳名冊匯入（2026-12-28）'
from public.cadre_directory d
where not exists (select 1 from public.cadre_directory_log l where l.directory_id = d.id);

-- 16:50 補：批量加入（會長要求）。一個人一個交易點，某一行失敗不影響其他行，結果逐行回報。
create or replace function public.cadre_bulk_upsert(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item jsonb; i integer := 0; r jsonb;
  results jsonb := '[]'::jsonb; n_ok integer := 0; n_err integer := 0;
begin
  if not public.cadre_can_manage() then raise exception '只有會長、副會長和名冊管理員能改名冊'; end if;
  if jsonb_typeof(p) <> 'array' then raise exception '格式不對'; end if;
  if jsonb_array_length(p) > 200 then raise exception '一次最多 200 人'; end if;
  for item in select * from jsonb_array_elements(p) loop
    i := i + 1;
    begin
      r := public.cadre_upsert(item);
      results := results || jsonb_build_object('i', i, 'ok', true, 'row', r);
      n_ok := n_ok + 1;
    exception when others then
      results := results || jsonb_build_object('i', i, 'ok', false, 'error', sqlerrm);
      n_err := n_err + 1;
    end;
  end loop;
  return jsonb_build_object('ok', n_ok, 'failed', n_err, 'results', results);
end $$;
revoke execute on function public.cadre_bulk_upsert(jsonb) from public, anon;
grant execute on function public.cadre_bulk_upsert(jsonb) to authenticated;
