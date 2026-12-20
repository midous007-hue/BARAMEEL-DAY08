-- Audit and skip one damaged paper form in the active 50-form notebook.
begin;
create table if not exists public.cashier_skipped_forms (
 id uuid primary key default gen_random_uuid(),shift_id uuid not null references public.shifts(id),
 cashier_id uuid not null references public.cashier_staff(id),notebook_serial text not null references public.notebooks(serial),
 paper_no integer not null check(paper_no between 1 and 50),printed_order_no bigint not null,
 reason text not null default 'DAMAGED_FORM',created_at timestamptz not null default now(),
 constraint cashier_skipped_forms_book_paper_unique unique(notebook_serial,paper_no),
 constraint cashier_skipped_forms_printed_no_unique unique(printed_order_no)
);
alter table public.cashier_skipped_forms enable row level security;
revoke all on public.cashier_skipped_forms from public,anon,authenticated;
grant select,insert on public.cashier_skipped_forms to service_role;
create or replace function public.cashier_skip_notebook_form(p_cashier_id uuid,p_shift_id uuid,p_notebook_serial text,p_reason text default 'DAMAGED_FORM')
returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
declare v_serial text:=trim(coalesce(p_notebook_serial,''));v_paper_no integer;v_start_order_no bigint;v_printed_order_no bigint;
 v_reason text:=coalesce(nullif(trim(p_reason),''),'DAMAGED_FORM');
begin
 if not exists(select 1 from public.shifts where id=p_shift_id and cashier_id=p_cashier_id and ended_at is null) then raise exception using errcode='P0001',message='SHIFT_NOT_ACTIVE';end if;
 select n.next_paper_no,n.serial::bigint into v_paper_no,v_start_order_no
 from public.notebooks n join public.cashier_shift_notebooks sn on sn.notebook_serial=n.serial
 where sn.shift_id=p_shift_id and sn.notebook_serial=v_serial and sn.released_at is null and sn.is_current=true for update of n,sn;
 if v_paper_no is null then raise exception using errcode='P0001',message='NOTEBOOK_NOT_ASSIGNED';end if;
 if v_paper_no>50 then raise exception using errcode='P0001',message='NOTEBOOK_FULL';end if;
 v_printed_order_no:=v_start_order_no+v_paper_no-1;
 insert into public.cashier_skipped_forms(shift_id,cashier_id,notebook_serial,paper_no,printed_order_no,reason) values(p_shift_id,p_cashier_id,v_serial,v_paper_no,v_printed_order_no,v_reason);
 update public.notebooks set next_paper_no=next_paper_no+1,last_used_at=now() where serial=v_serial;
 return jsonb_build_object('ok',true,'skipped_paper_no',v_paper_no,'skipped_order_no',v_printed_order_no,'notebook_serial',v_serial,'next_paper_no',v_paper_no+1,'next_order_no',case when v_paper_no<50 then v_start_order_no+v_paper_no else null end,'forms_remaining',greatest(0,50-v_paper_no));
end;$function$;
revoke all on function public.cashier_skip_notebook_form(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.cashier_skip_notebook_form(uuid,uuid,text,text) to service_role;
commit;