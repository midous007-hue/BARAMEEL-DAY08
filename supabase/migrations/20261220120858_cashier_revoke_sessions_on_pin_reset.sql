-- Replacing a cashier PIN also revokes that cashier's active sessions.
create or replace function public.cashier_owner_save(
  p_cashier_id uuid,
  p_cashier_code text,
  p_display_name text,
  p_pin text default null
) returns jsonb
language plpgsql
security definer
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

    if p_pin is not null and p_pin <> '' then
      update public.cashier_sessions
      set revoked_at=coalesce(revoked_at,now())
      where cashier_id=v_id and revoked_at is null;
    end if;
  end if;
  return jsonb_build_object('ok',true,'cashier_id',v_id);
end;
$$;
revoke all on function public.cashier_owner_save(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.cashier_owner_save(uuid,text,text,text) to service_role;
