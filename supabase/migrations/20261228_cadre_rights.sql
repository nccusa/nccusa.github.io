-- 幹部名冊 第 5 步（2026-12-28 20:35，曹敦閔 20:31 同意，含自動寫預購人員表 gs.staff；領巾訂單和預購頁一律不碰）
-- 1. cadre_apply_rights：照名冊狀態套用各系統的角色
--    - 使用中且部門是會長／副會長 → 報帳 rb_profiles.role = admin、預購 gs.staff = admin
--    - 交接中 → 報帳管理角色降成 member；預購人員表移除（最後一位 admin 不移）
--    - 停用 → 預購人員表移除（最後一位 admin 不移）；登入帳號的鎖由 cadre-api 用 Auth 管理 API 做
-- 2. rb_profiles 狀態改變時同步名冊（財務部在報帳系統停用／啟用，名冊跟著變）
-- 3. cadre_set_director_admin：只有會長能指定名冊管理員
-- 4. cadre_list 多回 can_appoint；cadre_upsert 結尾套用角色

create or replace function public.cadre_apply_rights(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.cadre_directory;
  r public.rb_profiles;
  s_role text;
  changes jsonb := '[]'::jsonb;
  n_admin integer;
begin
  select * into d from public.cadre_directory where id = p_id;
  if d.id is null or d.user_id is null then return changes; end if;
  select * into r from public.rb_profiles where id = d.user_id;
  select role into s_role from gs.staff where user_id = d.user_id;

  if d.status = 'active' and d.department in ('會長', '副會長') then
    if r.id is not null and r.status = 'active' and r.role <> 'admin' then
      update public.rb_profiles set role = 'admin' where id = d.user_id;
      changes := changes || jsonb_build_object('system', '報帳', 'from', r.role, 'to', 'admin');
    end if;
    if s_role is distinct from 'admin' then
      insert into gs.staff (user_id, role, display_name) values (d.user_id, 'admin', d.full_name)
      on conflict (user_id) do update set role = 'admin';
      changes := changes || jsonb_build_object('system', '預購', 'from', coalesce(s_role, '（無）'), 'to', 'admin');
    end if;
  elsif d.status in ('handover', 'disabled') then
    if d.status = 'handover' and r.id is not null and r.status = 'active' and r.role <> 'member' then
      update public.rb_profiles set role = 'member' where id = d.user_id;
      changes := changes || jsonb_build_object('system', '報帳', 'from', r.role, 'to', 'member');
    end if;
    if s_role is not null then
      select count(*) into n_admin from gs.staff where role = 'admin';
      if s_role = 'admin' and n_admin <= 1 then
        changes := changes || jsonb_build_object('system', '預購', 'from', s_role, 'to', s_role, 'note', '是最後一位預購系統管理員，沒有移除');
      else
        delete from gs.staff where user_id = d.user_id;
        changes := changes || jsonb_build_object('system', '預購', 'from', s_role, 'to', '（無）');
      end if;
    end if;
  end if;

  if jsonb_array_length(changes) > 0 then
    insert into public.cadre_directory_log (directory_id, action, before, after, actor, actor_name)
    values (d.id, 'rights', null, jsonb_build_object('changes', changes), auth.uid(), coalesce(nullif(public.cadre_actor_name(), ''), '系統'));
  end if;
  return changes;
end $$;
revoke execute on function public.cadre_apply_rights(uuid) from public, anon, authenticated;

-- 報帳系統那邊停用／啟用，名冊跟著變
create or replace function public.cadre_sync_from_rb()
returns trigger language plpgsql security definer set search_path = '' as $$
declare d public.cadre_directory;
begin
  if new.status is not distinct from old.status then return new; end if;
  select * into d from public.cadre_directory where user_id = new.id;
  if d.id is null then return new; end if;
  if new.status = 'disabled' and d.status <> 'disabled' then
    update public.cadre_directory set status = 'disabled', disabled_at = now(), disabled_reason = coalesce(new.disabled_reason, '報帳系統停用'), updated_at = now() where id = d.id;
    insert into public.cadre_directory_log (directory_id, action, before, after, actor, actor_name)
    values (d.id, 'sync_rb', jsonb_build_object('status', d.status), jsonb_build_object('status', 'disabled', 'reason', coalesce(new.disabled_reason, '報帳系統停用')), auth.uid(), '報帳系統同步');
  elsif old.status = 'disabled' and new.status = 'active' and d.status = 'disabled' then
    update public.cadre_directory set status = 'active', disabled_at = null, disabled_reason = null, updated_at = now() where id = d.id;
    insert into public.cadre_directory_log (directory_id, action, before, after, actor, actor_name)
    values (d.id, 'sync_rb', jsonb_build_object('status', 'disabled'), jsonb_build_object('status', 'active'), auth.uid(), '報帳系統同步');
  end if;
  return new;
end $$;
drop trigger if exists cadre_sync_from_rb on public.rb_profiles;
create trigger cadre_sync_from_rb after update of status on public.rb_profiles for each row execute function public.cadre_sync_from_rb();

-- 只有會長能指定名冊管理員
create or replace function public.cadre_can_appoint()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rb_profiles r where r.id = auth.uid() and r.status = 'active' and r.department = '會長')
$$;
revoke execute on function public.cadre_can_appoint() from public, anon;
grant execute on function public.cadre_can_appoint() to authenticated;

create or replace function public.cadre_set_director_admin(p_id uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_old public.cadre_directory; v_new public.cadre_directory;
begin
  if not public.cadre_can_appoint() then raise exception '只有會長能指定名冊管理員'; end if;
  select * into v_old from public.cadre_directory where id = p_id;
  if v_old.id is null then raise exception '找不到這筆名冊'; end if;
  if p_on and v_old.status <> 'active' then raise exception '只有使用中的人能當名冊管理員'; end if;
  update public.cadre_directory set is_director_admin = p_on, updated_by = auth.uid(), updated_at = now() where id = p_id returning * into v_new;
  insert into public.cadre_directory_log (directory_id, action, before, after, actor, actor_name)
  values (p_id, 'director_admin', jsonb_build_object('is_director_admin', v_old.is_director_admin), jsonb_build_object('is_director_admin', p_on), auth.uid(), public.cadre_actor_name());
  return public.cadre_row_json(v_new);
end $$;
revoke execute on function public.cadre_set_director_admin(uuid, boolean) from public, anon;
grant execute on function public.cadre_set_director_admin(uuid, boolean) to authenticated;

-- 名冊列表多回「能不能指定管理員」
create or replace function public.cadre_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.cadre_can_manage() then raise exception '只有會長、副會長和名冊管理員能看名冊'; end if;
  return jsonb_build_object(
    'me', auth.uid(),
    'can_appoint', public.cadre_can_appoint(),
    'rows', coalesce((select jsonb_agg(public.cadre_row_json(d) order by d.status, d.term desc, d.department, d.full_name) from public.cadre_directory d), '[]'::jsonb)
  );
end $$;

-- 新增／修改後套用角色（部門改成會長／副會長就自動給管理員）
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
    insert into public.cadre_directory (email, full_name, term, department, position, login_kind, external, external_reason, expires_on, note, created_by, updated_by, user_id)
    values (v_email, v_name, v_term, v_dept, v_pos, v_kind, v_ext, nullif(btrim(p ->> 'external_reason'), ''), nullif(p ->> 'expires_on', '')::date, nullif(btrim(p ->> 'note'), ''), auth.uid(), auth.uid(),
      (select r.id from public.rb_profiles r where lower(r.email) = v_email))
    returning * into v_new;
    insert into public.cadre_directory_log (directory_id, action, before, after, actor, actor_name)
    values (v_new.id, 'create', null, to_jsonb(v_new), auth.uid(), public.cadre_actor_name());
  else
    select * into v_old from public.cadre_directory where id = v_id;
    if v_old.id is null then raise exception '找不到這筆名冊'; end if;
    if v_old.user_id is not null and v_old.email <> v_email then raise exception '已經開通的人不能改信箱；要換信箱請先停用，再用新信箱加一筆'; end if;
    update public.cadre_directory set
      email = v_email, full_name = v_name, term = v_term, department = v_dept, position = v_pos, login_kind = v_kind,
      external = v_ext, external_reason = nullif(btrim(p ->> 'external_reason'), ''), expires_on = nullif(p ->> 'expires_on', '')::date,
      note = nullif(btrim(p ->> 'note'), ''), updated_by = auth.uid(), updated_at = now()
    where id = v_id returning * into v_new;
    insert into public.cadre_directory_log (directory_id, action, before, after, actor, actor_name)
    values (v_id, 'update', to_jsonb(v_old), to_jsonb(v_new), auth.uid(), public.cadre_actor_name());
    -- 部門、職位、姓名跟著寫回報帳名冊（名冊是來源）
    if v_new.user_id is not null and (v_old.department <> v_new.department or v_old.position <> v_new.position or v_old.full_name <> v_new.full_name) then
      update public.rb_profiles set department = v_new.department, position = v_new.position, full_name = v_new.full_name, can_special = (v_new.position = '部長')
      where id = v_new.user_id and status <> 'disabled';
    end if;
  end if;
  perform public.cadre_apply_rights(v_new.id);
  select * into v_new from public.cadre_directory where id = v_new.id;
  return public.cadre_row_json(v_new);
exception when unique_violation then
  raise exception '這個信箱已經在名冊裡';
end $$;
revoke execute on function public.cadre_sync_from_rb() from public, anon, authenticated;

-- 給後端程式（service_role）用的兩支：套用角色、讀一列
create or replace function public.cadre_row_json_by_id(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.cadre_row_json(d) from public.cadre_directory d where d.id = p_id
$$;
revoke execute on function public.cadre_row_json_by_id(uuid) from public, anon, authenticated;
grant execute on function public.cadre_row_json_by_id(uuid), public.cadre_apply_rights(uuid) to service_role;

-- 第 6 步（21:05）：報帳系統改部門、職位、姓名、狀態，都同步到名冊（值一樣就不動、不留紀錄）
create or replace function public.cadre_sync_from_rb()
returns trigger language plpgsql security definer set search_path = '' as $$
declare d public.cadre_directory;
begin
  select * into d from public.cadre_directory where user_id = new.id;
  if d.id is null then return new; end if;
  if new.status is distinct from old.status then
    if new.status = 'disabled' and d.status <> 'disabled' then
      update public.cadre_directory set status = 'disabled', disabled_at = now(), disabled_reason = coalesce(new.disabled_reason, '報帳系統停用'), updated_at = now() where id = d.id;
      insert into public.cadre_directory_log (directory_id, action, before, after, actor, actor_name)
      values (d.id, 'sync_rb', jsonb_build_object('status', d.status), jsonb_build_object('status', 'disabled', 'reason', coalesce(new.disabled_reason, '報帳系統停用')), auth.uid(), '報帳系統同步');
    elsif old.status = 'disabled' and new.status = 'active' and d.status = 'disabled' then
      update public.cadre_directory set status = 'active', disabled_at = null, disabled_reason = null, updated_at = now() where id = d.id;
      insert into public.cadre_directory_log (directory_id, action, before, after, actor, actor_name)
      values (d.id, 'sync_rb', jsonb_build_object('status', 'disabled'), jsonb_build_object('status', 'active'), auth.uid(), '報帳系統同步');
    end if;
  end if;
  if (new.department, new.position, new.full_name) is distinct from (d.department, d.position, d.full_name) then
    update public.cadre_directory set department = new.department, position = new.position, full_name = new.full_name, updated_at = now() where id = d.id;
    insert into public.cadre_directory_log (directory_id, action, before, after, actor, actor_name)
    values (d.id, 'sync_rb', jsonb_build_object('department', d.department, 'position', d.position, 'full_name', d.full_name),
            jsonb_build_object('department', new.department, 'position', new.position, 'full_name', new.full_name), auth.uid(), '報帳系統同步');
  end if;
  return new;
end $$;
drop trigger if exists cadre_sync_from_rb on public.rb_profiles;
create trigger cadre_sync_from_rb after update of status, department, position, full_name on public.rb_profiles for each row execute function public.cadre_sync_from_rb();
revoke execute on function public.cadre_sync_from_rb() from public, anon, authenticated;
