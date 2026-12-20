-- Performance indexes for the cashier audit trail.
create index if not exists cashier_audit_events_performed_by_idx
  on public.cashier_audit_events(performed_by);
create index if not exists cashier_audit_events_cashier_id_idx
  on public.cashier_audit_events(cashier_id);
