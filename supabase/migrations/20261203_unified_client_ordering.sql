-- NEXORA unified client ordering: goods + services
-- Additive only; preserves existing online ordering records and payment flow.
alter table public.online_stores
  add column if not exists order_mode text not null default 'mixed'
  check (order_mode in ('goods','services','mixed'));

alter table public.online_store_products
  add column if not exists item_type text not null default 'Produk'
  check (item_type in ('Produk','Layanan'));

alter table public.online_orders
  add column if not exists service_date date,
  add column if not exists service_time time,
  add column if not exists client_brief text;

create index if not exists online_orders_service_schedule_idx
  on public.online_orders(company_id, service_date, service_time)
  where service_date is not null;

comment on column public.online_stores.order_mode is
  'goods, services, or mixed; controls the unified public client-ordering experience.';
comment on column public.online_store_products.item_type is
  'Snapshot type from the company catalog: Produk or Layanan.';
comment on column public.online_orders.service_date is
  'Client requested service date. This is a requested schedule, not confirmed availability.';
comment on column public.online_orders.service_time is
  'Client requested service time. This is a requested schedule, not confirmed availability.';
comment on column public.online_orders.client_brief is
  'Client brief or service scope submitted through the public ordering page.';

-- Service requests remain pending quotation; only product orders use checkout payment states.
alter table public.online_orders drop constraint if exists online_orders_payment_status_check;
alter table public.online_orders add constraint online_orders_payment_status_check
  check (payment_status in ('awaiting_quote','awaiting_payment','awaiting_cash','awaiting_verification','proof_submitted','approved','rejected'));
alter table public.online_orders drop constraint if exists online_orders_order_status_check;
alter table public.online_orders add constraint online_orders_order_status_check
  check (order_status in ('awaiting_quote','awaiting_payment','awaiting_cash','awaiting_verification','queued','processing','ready','shipped','completed','cancelled'));
