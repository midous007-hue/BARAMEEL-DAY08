create or replace function public.cashier_cancel_cd_order(
 p_cashier_id uuid,p_shift_id uuid,p_items jsonb
) returns jsonb
language plpgsql security definer
set search_path=public,pg_temp
as $$
declare
 v_order_id uuid;v_order_no bigint;v_qty integer:=0;v_egp numeric(12,2):=0;v_marks numeric(12,2):=0;v_item record;
begin
 if not exists(select 1 from public.shifts where id=p_shift_id and cashier_id=p_cashier_id and ended_at is null) then
  raise exception using errcode='P0001',message='SHIFT_NOT_ACTIVE';
 end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then
  raise exception using errcode='P0001',message='ORDER_ITEMS_REQUIRED';
 end if;
 for v_item in
  select x.code,x.qty,i.name,i.price_egp,i.marks,i.active
  from jsonb_to_recordset(p_items) as x(code text,qty integer)
  left join public.items i on i.code=x.code
 loop
  if v_item.qty is null or v_item.qty<1 or v_item.qty>99 or v_item.name is null or not v_item.active then
   raise exception using errcode='P0001',message='ITEM_INVALID';
  end if;
  v_qty:=v_qty+v_item.qty;v_egp:=v_egp+(v_item.price_egp*v_item.qty);v_marks:=v_marks+(v_item.marks*v_item.qty);
 end loop;
 insert into public.orders(shift_id,cashier_id,method,source,items_qty,total_egp,total_marks,status,paid_egp,change_egp)
 values(p_shift_id,p_cashier_id,'cd','cashier',v_qty,v_egp,v_marks,'void',0,0)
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
 return jsonb_build_object('ok',true,'order_id',v_order_id,'order_no',v_order_no,'status','void','items_qty',v_qty);
end;
$$;
revoke all on function public.cashier_cancel_cd_order(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cashier_cancel_cd_order(uuid,uuid,jsonb) to service_role;