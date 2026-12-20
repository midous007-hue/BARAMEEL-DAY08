-- Cashier first-order numbering and one physical 50-form notebook per active shift.
-- Each form contains one original and one copy. The entered number is the first order
-- number printed in that notebook; subsequent issued orders increment it atomically.
begin;
alter table public.orders add column if not exists printed_order_no bigint;

-- Preserve the old papered order and correct its displayed printed number.
update public.orders o
set printed_order_no=n.serial::bigint+o.paper_no-1
from public.notebooks n
where o.notebook_serial=n.serial and n.serial ~ '^[1-9][0-9]{0,17}$'
 and o.paper_no between 1 and 50 and o.printed_order_no is null;

create unique index if not exists orders_printed_order_no_unique
on public.orders(printed_order_no) where printed_order_no is not null;

CREATE OR REPLACE FUNCTION public.cashier_start_shift(p_cashier_id uuid, p_opening_float numeric, p_notebook_serials text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_shift_id uuid;v_serial text;v_start_no numeric;v_next_paper integer;v_staff public.cashier_staff%rowtype;
begin
 if p_opening_float is null or p_opening_float<0 then raise exception using errcode='P0001',message='OPENING_FLOAT_INVALID';end if;
 select * into v_staff from public.cashier_staff where id=p_cashier_id and is_active=true;
 if not found then raise exception using errcode='P0001',message='CASHIER_DISABLED';end if;
 if coalesce(array_length(p_notebook_serials,1),0)<>1 then raise exception using errcode='P0001',message='ONE_NOTEBOOK_START_NUMBER_REQUIRED';end if;
 v_serial:=trim(coalesce(p_notebook_serials[1],''));
 if v_serial !~ '^[1-9][0-9]{0,17}$' then raise exception using errcode='P0001',message='NOTEBOOK_START_NUMBER_INVALID';end if;
 v_start_no:=v_serial::numeric;
 if v_start_no>9223372036854775758 then raise exception using errcode='P0001',message='NOTEBOOK_START_NUMBER_INVALID';end if;
 if exists(select 1 from public.shifts where cashier_id=p_cashier_id and ended_at is null) then raise exception using errcode='P0001',message='SHIFT_ALREADY_ACTIVE';end if;
 perform pg_advisory_xact_lock(918273,50);
 if exists(select 1 from public.notebooks n where n.serial ~ '^[1-9][0-9]{0,17}$' and n.serial<>v_serial and n.serial::numeric<=v_start_no+49 and n.serial::numeric+49>=v_start_no) then
  raise exception using errcode='P0001',message='NOTEBOOK_ORDER_RANGE_OVERLAP';
 end if;
 select next_paper_no into v_next_paper from public.notebooks where serial=v_serial for update;
 if found then
  if v_next_paper>50 then raise exception using errcode='P0001',message='NOTEBOOK_FULL';end if;
  update public.notebooks set assigned_to=p_cashier_id where serial=v_serial;
 else insert into public.notebooks(serial,assigned_to,next_paper_no) values(v_serial,p_cashier_id,1);
 end if;
 insert into public.shifts(cashier_id,opening_float) values(p_cashier_id,p_opening_float) returning id into v_shift_id;
 insert into public.cashier_shift_notebooks(shift_id,notebook_serial,is_current) values(v_shift_id,v_serial,true)
 on conflict(shift_id,notebook_serial) do update set released_at=null,is_current=true,assigned_at=now();
 return jsonb_build_object('ok',true,'shift_id',v_shift_id,'started_at',now(),'opening_float',p_opening_float,'current_notebook',v_serial,'first_order_no',v_serial,'forms_per_notebook',50);
end;$function$
;
CREATE OR REPLACE FUNCTION public.cashier_add_notebook(p_cashier_id uuid, p_shift_id uuid, p_notebook_serial text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_serial text:=trim(coalesce(p_notebook_serial,''));v_start_no numeric;v_next_paper integer;v_current text;
begin
 if v_serial !~ '^[1-9][0-9]{0,17}$' then raise exception using errcode='P0001',message='NOTEBOOK_START_NUMBER_INVALID';end if;
 v_start_no:=v_serial::numeric;
 if v_start_no>9223372036854775758 then raise exception using errcode='P0001',message='NOTEBOOK_START_NUMBER_INVALID';end if;
 if not exists(select 1 from public.shifts where id=p_shift_id and cashier_id=p_cashier_id and ended_at is null) then raise exception using errcode='P0001',message='SHIFT_NOT_ACTIVE';end if;
 perform pg_advisory_xact_lock(918273,50);
 select notebook_serial into v_current from public.cashier_shift_notebooks where shift_id=p_shift_id and released_at is null and is_current=true for update;
 if v_current=v_serial then return jsonb_build_object('ok',true,'serial',v_serial,'unchanged',true);end if;
 if exists(select 1 from public.cashier_shift_notebooks sn join public.shifts s on s.id=sn.shift_id where sn.notebook_serial=v_serial and sn.released_at is null and s.ended_at is null and sn.shift_id<>p_shift_id) then
  raise exception using errcode='P0001',message='NOTEBOOK_ALREADY_IN_USE';
 end if;
 if exists(select 1 from public.notebooks n where n.serial ~ '^[1-9][0-9]{0,17}$' and n.serial<>v_serial and n.serial::numeric<=v_start_no+49 and n.serial::numeric+49>=v_start_no) then
  raise exception using errcode='P0001',message='NOTEBOOK_ORDER_RANGE_OVERLAP';
 end if;
 select next_paper_no into v_next_paper from public.notebooks where serial=v_serial for update;
 if found then
  if v_next_paper>50 then raise exception using errcode='P0001',message='NOTEBOOK_FULL';end if;
  update public.notebooks set assigned_to=p_cashier_id where serial=v_serial;
 else insert into public.notebooks(serial,assigned_to,next_paper_no) values(v_serial,p_cashier_id,1);
 end if;
 update public.cashier_shift_notebooks set is_current=false,released_at=now() where shift_id=p_shift_id and released_at is null;
 insert into public.cashier_shift_notebooks(shift_id,notebook_serial,is_current) values(p_shift_id,v_serial,true)
 on conflict(shift_id,notebook_serial) do update set released_at=null,is_current=true,assigned_at=now();
 return jsonb_build_object('ok',true,'serial',v_serial,'first_order_no',v_serial,'replaced_notebook',v_current,'forms_per_notebook',50);
end;$function$
;
CREATE OR REPLACE FUNCTION public.cashier_create_cd_order(p_cashier_id uuid, p_shift_id uuid, p_notebook_serial text, p_items jsonb, p_paid_egp numeric, p_discount_egp numeric DEFAULT 0, p_redeem_player_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 v_order_id uuid; v_printed_order_no bigint; v_start_order_no bigint; v_paper_no integer; v_qty integer:=0;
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
   where shift_id=p_shift_id and notebook_serial=p_notebook_serial and released_at is null and is_current=true) then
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
  v_redeem_marks:=least(v_wallet,floor(v_due_before*v_rate*0.15));
  v_redeem_egp:=round(v_redeem_marks/v_rate,2);
 end if;
 v_due:=greatest(0,v_due_before-v_redeem_egp);
 if p_paid_egp<v_due then
  raise exception using errcode='P0001',message='PAYMENT_BELOW_DUE';
 end if;
 v_change:=round(p_paid_egp-v_due,2);

 select n.next_paper_no,n.serial::bigint into v_paper_no,v_start_order_no
 from public.notebooks n join public.cashier_shift_notebooks sn on sn.notebook_serial=n.serial
 where sn.shift_id=p_shift_id and sn.notebook_serial=p_notebook_serial and sn.released_at is null and sn.is_current=true
 for update of n,sn;
 if v_paper_no is null then raise exception using errcode='P0001',message='NOTEBOOK_NOT_ASSIGNED'; end if;
 if v_paper_no>50 then raise exception using errcode='P0001',message='NOTEBOOK_FULL'; end if;
 v_printed_order_no:=v_start_order_no+v_paper_no-1;

 insert into public.orders(shift_id,cashier_id,method,source,customer_id,items_qty,total_egp,total_marks,
   discount_egp,marks_redeemed,redeem_egp,paid_egp,change_egp,status,notebook_serial,paper_no,printed_order_no,paid_at)
 values(p_shift_id,p_cashier_id,'cd','cashier',p_redeem_player_id,v_qty,v_total_egp,v_total_marks,
   v_discount,v_redeem_marks,v_redeem_egp,p_paid_egp,v_change,'paid',p_notebook_serial,v_paper_no,v_printed_order_no,now())
 returning id into v_order_id;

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

 return jsonb_build_object('ok',true,'order_id',v_order_id,'order_no',v_printed_order_no,'printed_order_no',v_printed_order_no,'paper_no',v_paper_no,
  'notebook_serial',p_notebook_serial,'items_qty',v_qty,'total_egp',v_total_egp,'total_marks',v_total_marks,
  'discount_egp',v_discount,'marks_redeemed',v_redeem_marks,'redeem_egp',v_redeem_egp,
  'paid_egp',p_paid_egp,'change_egp',v_change,'due_egp',v_due,'status','paid');
end;
$function$
;
CREATE OR REPLACE FUNCTION public.cashier_finalize_qr_order(p_cashier_id uuid, p_shift_id uuid, p_notebook_serial text, p_order_id uuid, p_paid_egp numeric, p_discount_egp numeric DEFAULT 0, p_redeem_player_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 v_order public.orders%rowtype;v_player public.players%rowtype;v_paper_no integer;v_start_order_no bigint;v_printed_order_no bigint;
 v_rate numeric(14,4);v_wallet numeric(12,2):=0;v_marks numeric(12,2):=0;v_redeem_egp numeric(12,2):=0;
 v_discount numeric(12,2):=coalesce(p_discount_egp,0);v_due_before numeric(12,2);v_due numeric(12,2);v_change numeric(12,2);
begin
 if p_paid_egp is null or p_paid_egp<0 or v_discount<0 then raise exception using errcode='P0001',message='PAYMENT_INVALID';end if;
 if not exists(select 1 from public.shifts where id=p_shift_id and cashier_id=p_cashier_id and ended_at is null) then raise exception using errcode='P0001',message='SHIFT_NOT_ACTIVE';end if;
 if not exists(select 1 from public.cashier_shift_notebooks where shift_id=p_shift_id and notebook_serial=p_notebook_serial and released_at is null and is_current=true) then raise exception using errcode='P0001',message='NOTEBOOK_NOT_ASSIGNED';end if;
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
  v_marks:=least(v_wallet,floor(v_due_before*v_rate*0.15));
  v_redeem_egp:=round(v_marks/v_rate,2);
 end if;
 v_due:=greatest(0,v_due_before-v_redeem_egp);
 if p_paid_egp<v_due then raise exception using errcode='P0001',message='PAYMENT_BELOW_DUE';end if;
 v_change:=round(p_paid_egp-v_due,2);
 select n.next_paper_no,n.serial::bigint into v_paper_no,v_start_order_no
 from public.notebooks n join public.cashier_shift_notebooks sn on sn.notebook_serial=n.serial
 where sn.shift_id=p_shift_id and sn.notebook_serial=p_notebook_serial and sn.released_at is null and sn.is_current=true
 for update of n,sn;
 if v_paper_no is null then raise exception using errcode='P0001',message='NOTEBOOK_NOT_ASSIGNED';end if;
 if v_paper_no>50 then raise exception using errcode='P0001',message='NOTEBOOK_FULL';end if;
 v_printed_order_no:=v_start_order_no+v_paper_no-1;
 update public.orders set cashier_id=p_cashier_id,shift_id=p_shift_id,notebook_serial=p_notebook_serial,paper_no=v_paper_no,printed_order_no=v_printed_order_no,
  discount_egp=v_discount,marks_redeemed=v_marks,redeem_egp=v_redeem_egp,paid_egp=p_paid_egp,change_egp=v_change,status='paid',paid_at=now()
 where id=p_order_id;
 update public.notebooks set next_paper_no=next_paper_no+1,last_used_at=now() where serial=p_notebook_serial;
 if v_marks>0 then
  update public.players set marks=marks-v_marks,updated_at=now() where id=p_redeem_player_id;
  insert into public.marks_transactions(customer_id,order_id,cashier_id,delta,reason)
  values(p_redeem_player_id,p_order_id,p_cashier_id,-v_marks,'QR_ORDER_REDEMPTION');
 end if;
 return jsonb_build_object('ok',true,'order_id',p_order_id,'order_no',v_printed_order_no,'printed_order_no',v_printed_order_no,'paper_no',v_paper_no,
  'notebook_serial',p_notebook_serial,'items_qty',v_order.items_qty,'total_egp',v_order.total_egp,'total_marks',v_order.total_marks,
  'discount_egp',v_discount,'marks_redeemed',v_marks,'redeem_egp',v_redeem_egp,'paid_egp',p_paid_egp,
  'change_egp',v_change,'due_egp',v_due,'status','paid');
end;
$function$
;

revoke all on function public.cashier_start_shift(uuid,numeric,text[]) from public,anon,authenticated;
grant execute on function public.cashier_start_shift(uuid,numeric,text[]) to service_role;
revoke all on function public.cashier_add_notebook(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.cashier_add_notebook(uuid,uuid,text) to service_role;
revoke all on function public.cashier_create_cd_order(uuid,uuid,text,jsonb,numeric,numeric,uuid) from public,anon,authenticated;
grant execute on function public.cashier_create_cd_order(uuid,uuid,text,jsonb,numeric,numeric,uuid) to service_role;
revoke all on function public.cashier_finalize_qr_order(uuid,uuid,text,uuid,numeric,numeric,uuid) from public,anon,authenticated;
grant execute on function public.cashier_finalize_qr_order(uuid,uuid,text,uuid,numeric,numeric,uuid) to service_role;

-- Keep the previous 1205 notebook linked to the shift as history, but mark it released.
update public.cashier_shift_notebooks set released_at=now(),is_current=false
where shift_id='d51b37eb-4847-40ed-bb7b-70325d430e53'
 and notebook_serial='1205' and released_at is null and is_current=false;
commit;
