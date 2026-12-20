-- Applied Supabase migration 20261220130006_cashier_v4_operations_and_catalogue.
begin;
create table if not exists public.items (
 code text primary key,name text not null,name_ar text,family text,family_name text,
 price_egp numeric(12,2) not null check(price_egp>=0),marks numeric(12,2) not null check(marks>=0),
 active boolean not null default true,sort_order integer not null default 0,updated_at timestamptz not null default now()
);
create index if not exists items_active_sort_idx on public.items(active,sort_order);
create table if not exists public.settings(key text primary key,value numeric(14,4) not null,updated_at timestamptz not null default now());
insert into public.settings(key,value) values('marks_per_egp',10),('pending_order_minutes',15) on conflict(key) do nothing;
create table if not exists public.shifts (
 id uuid primary key default gen_random_uuid(),cashier_id uuid not null references public.cashier_staff(id) on delete restrict,
 started_at timestamptz not null default now(),ended_at timestamptz,opening_float numeric(12,2) not null default 0 check(opening_float>=0),
 cash_count jsonb not null default '{}'::jsonb,cash_counted_egp numeric(12,2),ended_by uuid references public.cashier_staff(id),notes text
);
create unique index if not exists cashier_one_open_shift_per_staff on public.shifts(cashier_id) where ended_at is null;
create index if not exists cashier_shifts_started_idx on public.shifts(started_at desc);
create table if not exists public.notebooks (
 serial text primary key,assigned_to uuid references public.cashier_staff(id) on delete set null,
 next_paper_no integer not null default 1 check(next_paper_no>0),created_at timestamptz not null default now(),last_used_at timestamptz
);
create table if not exists public.cashier_shift_notebooks (
 id uuid primary key default gen_random_uuid(),shift_id uuid not null references public.shifts(id) on delete cascade,
 notebook_serial text not null references public.notebooks(serial) on delete restrict,is_current boolean not null default false,
 assigned_at timestamptz not null default now(),released_at timestamptz,unique(shift_id,notebook_serial)
);
create unique index if not exists cashier_notebook_one_active_shift on public.cashier_shift_notebooks(notebook_serial) where released_at is null;
create unique index if not exists cashier_shift_one_current_notebook on public.cashier_shift_notebooks(shift_id) where is_current and released_at is null;
create table if not exists public.orders (
 id uuid primary key default gen_random_uuid(),order_no bigint generated always as identity unique,paper_no integer,
 notebook_serial text references public.notebooks(serial),shift_id uuid references public.shifts(id),cashier_id uuid references public.cashier_staff(id),
 method text not null check(method in('cd','qr')),source text not null check(source in('cashier','customer_app')),
 customer_id uuid references public.players(id),items_qty integer not null default 0 check(items_qty>=0),
 total_egp numeric(12,2) not null default 0,total_marks numeric(12,2) not null default 0,
 discount_egp numeric(12,2) not null default 0,marks_redeemed numeric(12,2) not null default 0,redeem_egp numeric(12,2) not null default 0,
 paid_egp numeric(12,2),change_egp numeric(12,2),status text not null default 'pending' check(status in('pending','paid','void','expired')),
 qr_expires_at timestamptz,idempotency_key text unique,created_at timestamptz not null default now(),paid_at timestamptz,
 check(discount_egp>=0 and marks_redeemed>=0 and redeem_egp>=0)
);
create index if not exists cashier_orders_shift_idx on public.orders(shift_id,created_at desc);
create index if not exists cashier_orders_status_expiry_idx on public.orders(status,qr_expires_at);
create index if not exists cashier_orders_customer_idx on public.orders(customer_id,created_at desc);
create table if not exists public.order_items (
 order_id uuid not null references public.orders(id) on delete cascade,item_code text not null references public.items(code) on delete restrict,
 qty integer not null check(qty>0),unit_egp numeric(12,2) not null,unit_marks numeric(12,2) not null,
 line_egp numeric(12,2) not null,line_marks numeric(12,2) not null,primary key(order_id,item_code)
);
create index if not exists cashier_order_items_code_idx on public.order_items(item_code);
create table if not exists public.cashier_withdrawals (
 id uuid primary key default gen_random_uuid(),shift_id uuid not null references public.shifts(id) on delete cascade,
 cashier_id uuid not null references public.cashier_staff(id) on delete restrict,reason text not null,
 amount_egp numeric(12,2) not null check(amount_egp>0),created_at timestamptz not null default now()
);
create index if not exists cashier_withdrawals_shift_idx on public.cashier_withdrawals(shift_id,created_at);
create table if not exists public.marks_transactions (
 id uuid primary key default gen_random_uuid(),customer_id uuid not null references public.players(id) on delete restrict,
 order_id uuid not null references public.orders(id) on delete restrict,cashier_id uuid references public.cashier_staff(id) on delete set null,
 delta numeric(12,2) not null,reason text not null,created_at timestamptz not null default now()
);
create index if not exists cashier_marks_transactions_player_idx on public.marks_transactions(customer_id,created_at desc);
create index if not exists cashier_marks_transactions_order_idx on public.marks_transactions(order_id);
create table if not exists public.cashier_owner_bootstrap (
 id integer primary key check(id=1),token_hash text not null,expires_at timestamptz not null,claimed_at timestamptz
);
do $$
declare t text;
begin
 foreach t in array array['items','settings','shifts','notebooks','cashier_shift_notebooks','orders','order_items','cashier_withdrawals','marks_transactions','cashier_owner_bootstrap'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on table public.%I from anon,authenticated',t);
  execute format('grant all on table public.%I to service_role',t);
 end loop;
end $$;
grant usage,select on all sequences in schema public to service_role;
CREATE OR REPLACE FUNCTION public.cashier_add_notebook(p_cashier_id uuid, p_shift_id uuid, p_notebook_serial text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_serial text:=trim(coalesce(p_notebook_serial,'')); v_id uuid;
begin
  if v_serial='' then raise exception using errcode='P0001',message='NOTEBOOK_REQUIRED'; end if;
  if not exists(select 1 from public.shifts where id=p_shift_id and cashier_id=p_cashier_id and ended_at is null) then
    raise exception using errcode='P0001',message='SHIFT_NOT_ACTIVE';
  end if;
  if exists(select 1 from public.cashier_shift_notebooks sn join public.shifts s on s.id=sn.shift_id
    where sn.notebook_serial=v_serial and sn.released_at is null and s.ended_at is null) then
    raise exception using errcode='P0001',message='NOTEBOOK_ALREADY_IN_USE';
  end if;
  insert into public.notebooks(serial,assigned_to) values(v_serial,p_cashier_id)
  on conflict(serial) do update set assigned_to=excluded.assigned_to;
  update public.cashier_shift_notebooks set is_current=false
    where shift_id=p_shift_id and released_at is null;
  insert into public.cashier_shift_notebooks(shift_id,notebook_serial,is_current)
  values(p_shift_id,v_serial,true)
  on conflict(shift_id,notebook_serial) do update set released_at=null,is_current=true;
  return jsonb_build_object('ok',true,'serial',v_serial);
end;
$function$


CREATE OR REPLACE FUNCTION public.cashier_add_withdrawal(p_cashier_id uuid, p_shift_id uuid, p_reason text, p_amount_egp numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_id uuid;
begin
 if length(trim(coalesce(p_reason,'')))<2 or p_amount_egp is null or p_amount_egp<=0 then
  raise exception using errcode='P0001',message='WITHDRAWAL_INVALID';
 end if;
 if not exists(select 1 from public.shifts where id=p_shift_id and cashier_id=p_cashier_id and ended_at is null) then
  raise exception using errcode='P0001',message='SHIFT_NOT_ACTIVE';
 end if;
 insert into public.cashier_withdrawals(shift_id,cashier_id,reason,amount_egp)
 values(p_shift_id,p_cashier_id,trim(p_reason),p_amount_egp) returning id into v_id;
 return jsonb_build_object('ok',true,'withdrawal_id',v_id);
end;
$function$


CREATE OR REPLACE FUNCTION public.cashier_claim_first_owner(p_auth_user_id uuid, p_token_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_boot public.cashier_owner_bootstrap%rowtype;
begin
 if exists(select 1 from public.cashier_owners where is_active=true) then
  raise exception using errcode='P0001',message='OWNER_ALREADY_CONFIGURED';
 end if;
 select * into v_boot from public.cashier_owner_bootstrap where id=1 for update;
 if not found or v_boot.claimed_at is not null or v_boot.expires_at<=now() or v_boot.token_hash<>p_token_hash then
  raise exception using errcode='P0001',message='OWNER_BOOTSTRAP_INVALID';
 end if;
 update public.cashier_owner_bootstrap set claimed_at=now() where id=1;
 insert into public.cashier_owners(auth_user_id,is_active) values(p_auth_user_id,true)
 on conflict(auth_user_id) do update set is_active=true;
 return jsonb_build_object('ok',true,'owner_user_id',p_auth_user_id);
end;
$function$


CREATE OR REPLACE FUNCTION public.cashier_create_cd_order(p_cashier_id uuid, p_shift_id uuid, p_notebook_serial text, p_items jsonb, p_paid_egp numeric, p_discount_egp numeric DEFAULT 0, p_redeem_player_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 v_order_id uuid; v_order_no bigint; v_paper_no integer; v_qty integer:=0;
 v_total_egp numeric(12,2):=0; v_total_marks numeric(12,2):=0;
 v_discount numeric(12,2):=coalesce(p_discount_egp,0);
 v_rate numeric(14,4); v_due_before numeric(12,2); v_due numeric(12,2);
 v_change numeric(12,2); v_wallet numeric(12,2):=0; v_redeem_marks numeric(12,2):=0;
 v_redeem_egp numeric(12,2):=0; v_player public.players%rowtype;
 v_item record;
begin
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then
  raise exception using errcode='P0001',message='ORDER_ITEMS_REQUIRED';
 end if;
 if p_paid_egp is null or p_paid_egp<0 or v_discount<0 then
  raise exception using errcode='P0001',message='PAYMENT_INVALID';
 end if;
 if not exists(select 1 from public.shifts where id=p_shift_id and cashier_id=p_cashier_id and ended_at is null) then
  raise exception using errcode='P0001',message='SHIFT_NOT_ACTIVE';
 end if;
 if not exists(select 1 from public.cashier_shift_notebooks
   where shift_id=p_shift_id and notebook_serial=p_notebook_serial and released_at is null) then
  raise exception using errcode='P0001',message='NOTEBOOK_NOT_ASSIGNED';
 end if;

 for v_item in
  select x.code,x.qty,i.name,i.price_egp,i.marks,i.active
  from jsonb_to_recordset(p_items) as x(code text,qty integer)
  left join public.items i on i.code=x.code
 loop
  if v_item.qty is null or v_item.qty<1 or v_item.qty>99 or v_item.name is null or not v_item.active then
   raise exception using errcode='P0001',message='ITEM_INVALID';
  end if;
  v_qty:=v_qty+v_item.qty;
  v_total_egp:=v_total_egp+(v_item.price_egp*v_item.qty);
  v_total_marks:=v_total_marks+(v_item.marks*v_item.qty);
 end loop;
 if v_qty<1 then raise exception using errcode='P0001',message='ORDER_ITEMS_REQUIRED'; end if;
 v_discount:=least(v_discount,v_total_egp);
 v_due_before:=greatest(0,v_total_egp-v_discount);
 select value into v_rate from public.settings where key='marks_per_egp';
 if coalesce(v_rate,0)<=0 then raise exception using errcode='P0001',message='MARKS_RATE_NOT_CONFIGURED'; end if;

 if p_redeem_player_id is not null then
  select * into v_player from public.players where id=p_redeem_player_id for update;
  if not found then raise exception using errcode='P0001',message='CUSTOMER_NOT_FOUND'; end if;
  v_wallet:=greatest(0,coalesce(v_player.marks,0));
  v_redeem_marks:=least(v_wallet,floor(v_due_before*v_rate));
  v_redeem_egp:=round(v_redeem_marks/v_rate,2);
 end if;
 v_due:=greatest(0,v_due_before-v_redeem_egp);
 if p_paid_egp<v_due then
  raise exception using errcode='P0001',message='PAYMENT_BELOW_DUE';
 end if;
 v_change:=round(p_paid_egp-v_due,2);

 select n.next_paper_no into v_paper_no
 from public.notebooks n
 join public.cashier_shift_notebooks sn on sn.notebook_serial=n.serial
 where sn.shift_id=p_shift_id and sn.notebook_serial=p_notebook_serial and sn.released_at is null
 for update of n,sn;
 if v_paper_no is null then raise exception using errcode='P0001',message='NOTEBOOK_NOT_ASSIGNED'; end if;

 insert into public.orders(shift_id,cashier_id,method,source,customer_id,items_qty,total_egp,total_marks,
   discount_egp,marks_redeemed,redeem_egp,paid_egp,change_egp,status,notebook_serial,paper_no,paid_at)
 values(p_shift_id,p_cashier_id,'cd','cashier',p_redeem_player_id,v_qty,v_total_egp,v_total_marks,
   v_discount,v_redeem_marks,v_redeem_egp,p_paid_egp,v_change,'paid',p_notebook_serial,v_paper_no,now())
 returning id,order_no into v_order_id,v_order_no;

 for v_item in
  select x.code,x.qty,i.price_egp,i.marks
  from jsonb_to_recordset(p_items) as x(code text,qty integer)
  join public.items i on i.code=x.code and i.active
 loop
  insert into public.order_items(order_id,item_code,qty,unit_egp,unit_marks,line_egp,line_marks)
  values(v_order_id,v_item.code,v_item.qty,v_item.price_egp,v_item.marks,
   round(v_item.price_egp*v_item.qty,2),round(v_item.marks*v_item.qty,2));
 end loop;

 update public.notebooks set next_paper_no=next_paper_no+1,last_used_at=now() where serial=p_notebook_serial;
 if v_redeem_marks>0 then
  update public.players set marks=marks-v_redeem_marks,updated_at=now() where id=p_redeem_player_id;
  insert into public.marks_transactions(customer_id,order_id,cashier_id,delta,reason)
  values(p_redeem_player_id,v_order_id,p_cashier_id,-v_redeem_marks,'CASHIER_ORDER_REDEMPTION');
 end if;

 return jsonb_build_object('ok',true,'order_id',v_order_id,'order_no',v_order_no,'paper_no',v_paper_no,
  'notebook_serial',p_notebook_serial,'items_qty',v_qty,'total_egp',v_total_egp,'total_marks',v_total_marks,
  'discount_egp',v_discount,'marks_redeemed',v_redeem_marks,'redeem_egp',v_redeem_egp,
  'paid_egp',p_paid_egp,'change_egp',v_change,'due_egp',v_due,'status','paid');
end;
$function$


CREATE OR REPLACE FUNCTION public.cashier_customer_create_pending_order(p_customer_id uuid, p_items jsonb, p_idempotency_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 v_order_id uuid;v_order_no bigint;v_qty integer:=0;v_total_egp numeric(12,2):=0;v_total_marks numeric(12,2):=0;
 v_minutes integer:=15;v_item record;v_existing public.orders%rowtype;
begin
 if p_idempotency_key is not null then
  select * into v_existing from public.orders where idempotency_key=p_idempotency_key limit 1;
  if found then return jsonb_build_object('ok',true,'idempotent',true,'order_id',v_existing.id,'order_no',v_existing.order_no,'status',v_existing.status); end if;
 end if;
 if not exists(select 1 from public.players where id=p_customer_id) then
  raise exception using errcode='P0001',message='CUSTOMER_NOT_FOUND';
 end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then
  raise exception using errcode='P0001',message='ORDER_ITEMS_REQUIRED';
 end if;
 update public.orders set status='void'
  where customer_id=p_customer_id and status='pending' and method='qr';
 select coalesce(value,15)::integer into v_minutes from public.settings where key='pending_order_minutes';
 for v_item in
  select x.code,x.qty,i.name,i.price_egp,i.marks,i.active
  from jsonb_to_recordset(p_items) as x(code text,qty integer)
  left join public.items i on i.code=x.code
 loop
  if v_item.qty is null or v_item.qty<1 or v_item.qty>99 or v_item.name is null or not v_item.active then
   raise exception using errcode='P0001',message='ITEM_INVALID';
  end if;
  v_qty:=v_qty+v_item.qty;
  v_total_egp:=v_total_egp+(v_item.price_egp*v_item.qty);
  v_total_marks:=v_total_marks+(v_item.marks*v_item.qty);
 end loop;
 insert into public.orders(method,source,customer_id,items_qty,total_egp,total_marks,status,qr_expires_at,idempotency_key)
 values('qr','customer_app',p_customer_id,v_qty,v_total_egp,v_total_marks,'pending',now()+make_interval(mins=>v_minutes),p_idempotency_key)
 returning id,order_no into v_order_id,v_order_no;
 for v_item in select x.code,x.qty,i.price_egp,i.marks from jsonb_to_recordset(p_items) as x(code text,qty integer) join public.items i on i.code=x.code and i.active
 loop
  insert into public.order_items(order_id,item_code,qty,unit_egp,unit_marks,line_egp,line_marks)
  values(v_order_id,v_item.code,v_item.qty,v_item.price_egp,v_item.marks,round(v_item.price_egp*v_item.qty,2),round(v_item.marks*v_item.qty,2));
 end loop;
 return jsonb_build_object('ok',true,'order_id',v_order_id,'order_no',v_order_no,'status','pending',
   'qr_payload',v_order_id::text,'expires_at',now()+make_interval(mins=>v_minutes),
   'items_qty',v_qty,'total_egp',v_total_egp,'total_marks',v_total_marks);
end;
$function$


CREATE OR REPLACE FUNCTION public.cashier_end_shift(p_cashier_id uuid, p_shift_id uuid, p_cash_count jsonb, p_cash_counted_egp numeric, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_shift public.shifts%rowtype;
begin
 select * into v_shift from public.shifts where id=p_shift_id and cashier_id=p_cashier_id for update;
 if not found or v_shift.ended_at is not null then raise exception using errcode='P0001',message='SHIFT_NOT_ACTIVE';end if;
 if p_cash_counted_egp is null or p_cash_counted_egp<0 then raise exception using errcode='P0001',message='CASH_COUNT_INVALID';end if;
 update public.shifts set ended_at=now(),cash_count=coalesce(p_cash_count,'{}'::jsonb),
  cash_counted_egp=p_cash_counted_egp,ended_by=p_cashier_id,notes=left(coalesce(p_notes,''),500)
 where id=p_shift_id;
 update public.cashier_shift_notebooks set released_at=now(),is_current=false
 where shift_id=p_shift_id and released_at is null;
 return jsonb_build_object('ok',true,'shift_id',p_shift_id,'ended_at',now());
end;
$function$


CREATE OR REPLACE FUNCTION public.cashier_finalize_qr_order(p_cashier_id uuid, p_shift_id uuid, p_notebook_serial text, p_order_id uuid, p_paid_egp numeric, p_discount_egp numeric DEFAULT 0, p_redeem_player_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 v_order public.orders%rowtype;v_player public.players%rowtype;v_paper_no integer;
 v_rate numeric(14,4);v_wallet numeric(12,2):=0;v_marks numeric(12,2):=0;v_redeem_egp numeric(12,2):=0;
 v_discount numeric(12,2):=coalesce(p_discount_egp,0);v_due_before numeric(12,2);v_due numeric(12,2);v_change numeric(12,2);
begin
 if p_paid_egp is null or p_paid_egp<0 or v_discount<0 then raise exception using errcode='P0001',message='PAYMENT_INVALID';end if;
 if not exists(select 1 from public.shifts where id=p_shift_id and cashier_id=p_cashier_id and ended_at is null) then raise exception using errcode='P0001',message='SHIFT_NOT_ACTIVE';end if;
 if not exists(select 1 from public.cashier_shift_notebooks where shift_id=p_shift_id and notebook_serial=p_notebook_serial and released_at is null) then raise exception using errcode='P0001',message='NOTEBOOK_NOT_ASSIGNED';end if;
 select * into v_order from public.orders where id=p_order_id and method='qr' for update;
 if not found then raise exception using errcode='P0001',message='ORDER_NOT_FOUND';end if;
 if v_order.status<>'pending' then raise exception using errcode='P0001',message='ORDER_NOT_PENDING';end if;
 if v_order.qr_expires_at is not null and v_order.qr_expires_at<=now() then
  update public.orders set status='expired' where id=p_order_id;
  return jsonb_build_object('ok',false,'code','ORDER_EXPIRED');
 end if;
 v_discount:=least(v_discount,v_order.total_egp);
 v_due_before:=greatest(0,v_order.total_egp-v_discount);
 select value into v_rate from public.settings where key='marks_per_egp';
 if coalesce(v_rate,0)<=0 then raise exception using errcode='P0001',message='MARKS_RATE_NOT_CONFIGURED';end if;
 if p_redeem_player_id is not null then
  if p_redeem_player_id<>v_order.customer_id then raise exception using errcode='P0001',message='CUSTOMER_QR_MISMATCH';end if;
  select * into v_player from public.players where id=p_redeem_player_id for update;
  if not found then raise exception using errcode='P0001',message='CUSTOMER_NOT_FOUND';end if;
  v_wallet:=greatest(0,coalesce(v_player.marks,0));
  v_marks:=least(v_wallet,floor(v_due_before*v_rate));
  v_redeem_egp:=round(v_marks/v_rate,2);
 end if;
 v_due:=greatest(0,v_due_before-v_redeem_egp);
 if p_paid_egp<v_due then raise exception using errcode='P0001',message='PAYMENT_BELOW_DUE';end if;
 v_change:=round(p_paid_egp-v_due,2);
 select n.next_paper_no into v_paper_no
 from public.notebooks n join public.cashier_shift_notebooks sn on sn.notebook_serial=n.serial
 where sn.shift_id=p_shift_id and sn.notebook_serial=p_notebook_serial and sn.released_at is null
 for update of n,sn;
 if v_paper_no is null then raise exception using errcode='P0001',message='NOTEBOOK_NOT_ASSIGNED';end if;
 update public.orders set cashier_id=p_cashier_id,shift_id=p_shift_id,notebook_serial=p_notebook_serial,paper_no=v_paper_no,
  discount_egp=v_discount,marks_redeemed=v_marks,redeem_egp=v_redeem_egp,paid_egp=p_paid_egp,change_egp=v_change,status='paid',paid_at=now()
 where id=p_order_id;
 update public.notebooks set next_paper_no=next_paper_no+1,last_used_at=now() where serial=p_notebook_serial;
 if v_marks>0 then
  update public.players set marks=marks-v_marks,updated_at=now() where id=p_redeem_player_id;
  insert into public.marks_transactions(customer_id,order_id,cashier_id,delta,reason)
  values(p_redeem_player_id,p_order_id,p_cashier_id,-v_marks,'QR_ORDER_REDEMPTION');
 end if;
 return jsonb_build_object('ok',true,'order_id',p_order_id,'order_no',v_order.order_no,'paper_no',v_paper_no,
  'notebook_serial',p_notebook_serial,'items_qty',v_order.items_qty,'total_egp',v_order.total_egp,'total_marks',v_order.total_marks,
  'discount_egp',v_discount,'marks_redeemed',v_marks,'redeem_egp',v_redeem_egp,'paid_egp',p_paid_egp,
  'change_egp',v_change,'due_egp',v_due,'status','paid');
end;
$function$


CREATE OR REPLACE FUNCTION public.cashier_set_current_notebook(p_cashier_id uuid, p_shift_id uuid, p_notebook_serial text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
 if not exists(select 1 from public.shifts where id=p_shift_id and cashier_id=p_cashier_id and ended_at is null) then
  raise exception using errcode='P0001',message='SHIFT_NOT_ACTIVE';
 end if;
 update public.cashier_shift_notebooks set is_current=(notebook_serial=p_notebook_serial)
 where shift_id=p_shift_id and released_at is null;
 if not exists(select 1 from public.cashier_shift_notebooks where shift_id=p_shift_id and notebook_serial=p_notebook_serial and released_at is null) then
  raise exception using errcode='P0001',message='NOTEBOOK_NOT_ASSIGNED';
 end if;
 return jsonb_build_object('ok',true,'serial',p_notebook_serial);
end;
$function$


CREATE OR REPLACE FUNCTION public.cashier_start_shift(p_cashier_id uuid, p_opening_float numeric, p_notebook_serials text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_shift_id uuid;
  v_serial text;
  v_staff public.cashier_staff%rowtype;
  v_current text;
  v_count integer := 0;
begin
  if p_opening_float is null or p_opening_float < 0 then
    raise exception using errcode='P0001',message='OPENING_FLOAT_INVALID';
  end if;
  select * into v_staff from public.cashier_staff where id=p_cashier_id and is_active=true;
  if not found then raise exception using errcode='P0001',message='CASHIER_DISABLED'; end if;
  if coalesce(array_length(p_notebook_serials,1),0)<1 then
    raise exception using errcode='P0001',message='NOTEBOOK_REQUIRED';
  end if;
  if exists(select 1 from public.shifts where cashier_id=p_cashier_id and ended_at is null) then
    raise exception using errcode='P0001',message='SHIFT_ALREADY_ACTIVE';
  end if;

  insert into public.shifts(cashier_id,opening_float)
  values(p_cashier_id,p_opening_float) returning id into v_shift_id;

  foreach v_serial in array p_notebook_serials loop
    v_serial:=trim(coalesce(v_serial,''));
    if v_serial='' then continue; end if;
    if exists(
      select 1 from public.cashier_shift_notebooks sn
      join public.shifts s on s.id=sn.shift_id
      where sn.notebook_serial=v_serial and sn.released_at is null and s.ended_at is null
    ) then
      raise exception using errcode='P0001',message='NOTEBOOK_ALREADY_IN_USE';
    end if;
    insert into public.notebooks(serial,assigned_to)
    values(v_serial,p_cashier_id)
    on conflict(serial) do update set assigned_to=excluded.assigned_to;
    v_count:=v_count+1;
    if v_count=1 then v_current:=v_serial; end if;
    insert into public.cashier_shift_notebooks(shift_id,notebook_serial,is_current)
    values(v_shift_id,v_serial,v_count=1)
    on conflict(shift_id,notebook_serial) do update
      set released_at=null,is_current=(excluded.is_current);
  end loop;
  if v_count=0 then raise exception using errcode='P0001',message='NOTEBOOK_REQUIRED'; end if;
  return jsonb_build_object('ok',true,'shift_id',v_shift_id,'started_at',now(),
    'opening_float',p_opening_float,'current_notebook',v_current);
end;
$function$


revoke all on function public.cashier_add_notebook(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.cashier_add_notebook(uuid,uuid,text) to service_role;
revoke all on function public.cashier_add_withdrawal(uuid,uuid,text,numeric) from public,anon,authenticated;
grant execute on function public.cashier_add_withdrawal(uuid,uuid,text,numeric) to service_role;
revoke all on function public.cashier_claim_first_owner(uuid,text) from public,anon,authenticated;
grant execute on function public.cashier_claim_first_owner(uuid,text) to service_role;
revoke all on function public.cashier_create_cd_order(uuid,uuid,text,jsonb,numeric,numeric,uuid) from public,anon,authenticated;
grant execute on function public.cashier_create_cd_order(uuid,uuid,text,jsonb,numeric,numeric,uuid) to service_role;
revoke all on function public.cashier_customer_create_pending_order(uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.cashier_customer_create_pending_order(uuid,jsonb,text) to service_role;
revoke all on function public.cashier_end_shift(uuid,uuid,jsonb,numeric,text) from public,anon,authenticated;
grant execute on function public.cashier_end_shift(uuid,uuid,jsonb,numeric,text) to service_role;
revoke all on function public.cashier_finalize_qr_order(uuid,uuid,text,uuid,numeric,numeric,uuid) from public,anon,authenticated;
grant execute on function public.cashier_finalize_qr_order(uuid,uuid,text,uuid,numeric,numeric,uuid) to service_role;
revoke all on function public.cashier_set_current_notebook(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.cashier_set_current_notebook(uuid,uuid,text) to service_role;
revoke all on function public.cashier_start_shift(uuid,numeric,text[]) from public,anon,authenticated;
grant execute on function public.cashier_start_shift(uuid,numeric,text[]) to service_role;

insert into public.items(code,name,name_ar,family,family_name,price_egp,marks,active,sort_order) values
('C01','CORVETTE CRUNCH','كورڤيت كرانش','C','CORN DOGS',45,450,true,1),
('F01','FLYING DUTCHMAN','فلاينج داتشمان','F','FRIED STUFFED BURGERS',75,750,true,2),
('F02','POWERBOMB','باوربومب','F','FRIED STUFFED BURGERS',75,750,true,3),
('F03','TECTONIC','تيكتونيك','F','FRIED STUFFED BURGERS',75,750,true,4),
('G01','MAGMA','ماجما','G','MAGMA',45,450,true,5),
('G02','MAGMA PLUS','ماجما بلس','G','MAGMA PLUS',65,650,true,6),
('K01','KIKO','كيكو','K','KIKO & CARGO',35,350,true,7),
('K02','CARGO BEEF','كارجو بيف','K','KIKO & CARGO',55,550,true,8),
('K03','CARGO CRISPY','كارجو كريسبي','K','KIKO & CARGO',55,550,true,9),
('M01','GHOURI','غوري','M','DESSERT',45,450,true,10),
('R01','PISTON BEEF','بيف دونر راب','R','WRAPS',65,650,true,11),
('R02','NITRO CHICK','تشيكن شاورما راب','R','WRAPS',65,650,true,12),
('R03','CRUNCH SHIFT','كريسبي تشيكن راب','R','WRAPS',65,650,true,13),
('R04','TORPEDO WRAP','توربيدو راب','R','WRAPS',35,350,true,14),
('R05','RICHTER','ريختر','R','WRAPS SPECIAL',65,650,true,15),
('S01','NEVADO','شوكولاتة نَت سوفت سيرف كون','S','SOFT SERVE',25,250,true,16),
('V01','NANO VOLT','نانو فولت','V','FRIES',20,200,true,17),
('V02','SUPER VOLT','سوبر فولت','V','FRIES',35,350,true,18),
('V03','MEGA VOLT','ميجا فولت','V','FRIES',55,550,true,19),
('V04','LOADED','لودد','V','FRIES',55,550,true,20),
('V05','PHANTOM','فانتوم','V','FRIES',55,550,true,21),
('V06','SIGNAL','سيجنال','V','FRIES',55,550,true,22),
('T01','TAMTAM','تام تام – فطير توست',null,null,75,750,true,23),
('D01','VOLUME','مشروبات','D','DRINKS',20,200,true,24)
on conflict(code) do update set name=excluded.name,name_ar=excluded.name_ar,family=excluded.family,family_name=excluded.family_name,
price_egp=excluded.price_egp,marks=excluded.marks,active=true,sort_order=excluded.sort_order,updated_at=now();
commit;
