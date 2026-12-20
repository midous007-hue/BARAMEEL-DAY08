-- BARAMEEL Cashier authentication and Owner permissions.
-- Kept isolated from all BARAMEEL WORLD player/reward tables.

create table if not exists public.cashier_owners (
  auth_user_id uuid primary key references auth.users(id) on delete restrict,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.cashier_staff (
  id uuid primary key default gen_random_uuid(),
  cashier_code text not null unique,
  display_name text not null,
  pin_hash text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cashier_code_normalized check (cashier_code = lower(trim(cashier_code))),
  constraint cashier_code_length check (char_length(cashier_code) between 2 and 40),
  constraint cashier_name_length check (char_length(trim(display_name)) between 1 and 80)
);

create table if not exists public.cashier_sessions (
  id uuid primary key default gen_random_uuid(),
  cashier_id uuid not null references public.cashier_staff(id) on delete restrict,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);
create index if not exists cashier_sessions_cashier_active_idx
  on public.cashier_sessions(cashier_id, expires_at) where revoked_at is null;

create table if not exists public.cashier_login_attempts (
  id bigint generated always as identity primary key,
  attempt_key text not null,
  succeeded boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists cashier_login_attempts_recent_idx
  on public.cashier_login_attempts(attempt_key, created_at desc);

create table if not exists public.cashier_audit_events (
  id bigint generated always as identity primary key,
  performed_by uuid references auth.users(id) on delete set null,
  cashier_id uuid references public.cashier_staff(id) on delete set null,
  event_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists cashier_audit_events_created_idx
  on public.cashier_audit_events(created_at desc);

alter table public.cashier_owners enable row level security;
alter table public.cashier_staff enable row level security;
alter table public.cashier_sessions enable row level security;
alter table public.cashier_login_attempts enable row level security;
alter table public.cashier_audit_events enable row level security;

revoke all on table public.cashier_owners, public.cashier_staff, public.cashier_sessions,
  public.cashier_login_attempts, public.cashier_audit_events from anon, authenticated;
grant all on table public.cashier_owners, public.cashier_staff, public.cashier_sessions,
  public.cashier_login_attempts, public.cashier_audit_events to service_role;
grant usage, select on all sequences in schema public to service_role;

create or replace function public.cashier_authenticate(
  p_cashier_code text,
  p_pin text,
  p_fingerprint text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_code text := lower(trim(coalesce(p_cashier_code,'')));
  v_pin text := trim(coalesce(p_pin,''));
  v_attempt_key text;
  v_failures integer;
  v_staff public.cashier_staff%rowtype;
begin
  if v_code = '' or v_pin = '' or length(v_code) > 40 or length(v_pin) > 12 then
    return jsonb_build_object('ok',false,'code','INVALID_CREDENTIALS');
  end if;
  v_attempt_key := encode(extensions.digest(v_code || ':' || coalesce(p_fingerprint,''), 'sha256'),'hex');
  perform pg_advisory_xact_lock(hashtextextended(v_attempt_key, 0));
  select count(*)::integer into v_failures
  from public.cashier_login_attempts
  where attempt_key = v_attempt_key and succeeded = false
    and created_at > now() - interval '15 minutes';
  if v_failures >= 5 then
    return jsonb_build_object('ok',false,'code','RATE_LIMITED');
  end if;

  select * into v_staff from public.cashier_staff where cashier_code = v_code limit 1;
  if not found or not v_staff.is_active
     or extensions.crypt(v_pin, v_staff.pin_hash) <> v_staff.pin_hash then
    insert into public.cashier_login_attempts(attempt_key,succeeded) values(v_attempt_key,false);
    return jsonb_build_object('ok',false,'code','INVALID_CREDENTIALS');
  end if;

  insert into public.cashier_login_attempts(attempt_key,succeeded) values(v_attempt_key,true);
  return jsonb_build_object('ok',true,'cashier',jsonb_build_object('id',v_staff.id,'code',v_staff.cashier_code,'name',v_staff.display_name));
end;
$$;

create or replace function public.cashier_lookup_session(p_token_hash text)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_session public.cashier_sessions%rowtype;
  v_staff public.cashier_staff%rowtype;
begin
  select s.* into v_session from public.cashier_sessions s
  where s.token_hash=p_token_hash and s.revoked_at is null and s.expires_at>now()
  limit 1 for update;
  if not found then return jsonb_build_object('ok',false,'code','SESSION_INVALID'); end if;

  select * into v_staff from public.cashier_staff where id=v_session.cashier_id and is_active=true;
  if not found then
    update public.cashier_sessions set revoked_at=now() where id=v_session.id;
    return jsonb_build_object('ok',false,'code','CASHIER_DISABLED');
  end if;
  update public.cashier_sessions set last_seen_at=now() where id=v_session.id;
  return jsonb_build_object('ok',true,
    'cashier',jsonb_build_object('id',v_staff.id,'code',v_staff.cashier_code,'name',v_staff.display_name),
    'expires_at',v_session.expires_at);
end;
$$;

create or replace function public.cashier_revoke_session(p_token_hash text)
returns boolean language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  update public.cashier_sessions set revoked_at=coalesce(revoked_at,now())
  where token_hash=p_token_hash and revoked_at is null;
  return true;
end;
$$;

create or replace function public.cashier_owner_save(
  p_cashier_id uuid,
  p_cashier_code text,
  p_display_name text,
  p_pin text default null
) returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_code text := lower(trim(coalesce(p_cashier_code,'')));
  v_name text := trim(coalesce(p_display_name,''));
  v_id uuid;
begin
  if v_code !~ '^[a-z0-9][a-z0-9_-]{1,39}$' then
    raise exception using errcode='P0001', message='CASHIER_CODE_INVALID';
  end if;
  if length(v_name)<1 or length(v_name)>80 then
    raise exception using errcode='P0001', message='CASHIER_NAME_INVALID';
  end if;

  if p_cashier_id is null then
    if coalesce(p_pin,'') !~ '^[0-9]{4,12}$' then
      raise exception using errcode='P0001', message='CASHIER_PIN_INVALID';
    end if;
    insert into public.cashier_staff(cashier_code,display_name,pin_hash)
    values(v_code,v_name,extensions.crypt(p_pin,extensions.gen_salt('bf',12))) returning id into v_id;
  else
    if p_pin is not null and p_pin !~ '^[0-9]{4,12}$' then
      raise exception using errcode='P0001', message='CASHIER_PIN_INVALID';
    end if;
    update public.cashier_staff
    set cashier_code=v_code,display_name=v_name,
      pin_hash=case when p_pin is null or p_pin='' then pin_hash
        else extensions.crypt(p_pin,extensions.gen_salt('bf',12)) end,
      updated_at=now()
    where id=p_cashier_id returning id into v_id;
    if v_id is null then raise exception using errcode='P0001', message='CASHIER_NOT_FOUND'; end if;
  end if;
  return jsonb_build_object('ok',true,'cashier_id',v_id);
end;
$$;

revoke all on function public.cashier_authenticate(text,text,text) from public, anon, authenticated;
revoke all on function public.cashier_lookup_session(text) from public, anon, authenticated;
revoke all on function public.cashier_revoke_session(text) from public, anon, authenticated;
revoke all on function public.cashier_owner_save(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.cashier_authenticate(text,text,text) to service_role;
grant execute on function public.cashier_lookup_session(text) to service_role;
grant execute on function public.cashier_revoke_session(text) to service_role;
grant execute on function public.cashier_owner_save(uuid,text,text,text) to service_role;

insert into public.cashier_staff(cashier_code,display_name,pin_hash,is_active)
values
  ('amr','amr',extensions.crypt('1111',extensions.gen_salt('bf',12)),true),
  ('tasnim','tasnim',extensions.crypt('2222',extensions.gen_salt('bf',12)),true)
on conflict (cashier_code) do update
set display_name=excluded.display_name,is_active=true,updated_at=now();
