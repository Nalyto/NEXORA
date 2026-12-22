-- NEXORA Pre-Order module (additive migration)
-- Orders are separate from instant online orders so existing POS/order workflows remain intact.
create extension if not exists pgcrypto;

create table if not exists public.pre_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  branch_id uuid not null references public.branches(id) on delete restrict,
  order_number text not null,
  customer_name text not null,
  customer_phone text not null,
  customer_note text,
  fulfillment_type text not null default 'pickup' check (fulfillment_type in ('pickup','delivery')),
  requested_ready_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','confirmed','in_production','ready','completed','cancelled')),
  payment_method text not null default 'cash' check (payment_method in ('cash','qris','transfer')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid','dp_paid','paid','refunded')),
  subtotal numeric(14,2) not null check (subtotal >= 0),
  discount numeric(14,2) not null default 0 check (discount >= 0),
  total numeric(14,2) not null check (total >= 0),
  down_payment numeric(14,2) not null default 0 check (down_payment >= 0),
  amount_paid numeric(14,2) not null default 0 check (amount_paid >= 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(company_id, order_number),
  check (discount <= subtotal),
  check (down_payment <= total),
  check (amount_paid <= total)
);

create table if not exists public.pre_order_items (
  id uuid primary key default gen_random_uuid(),
  pre_order_id uuid not null references public.pre_orders(id) on delete cascade,
  source_product_id text,
  product_name text not null,
  unit_price numeric(14,2) not null check (unit_price >= 0),
  quantity numeric(14,3) not null check (quantity > 0),
  line_total numeric(14,2) not null check (line_total >= 0),
  created_at timestamptz not null default now()
);

create index if not exists pre_orders_company_branch_date_idx
  on public.pre_orders(company_id, branch_id, requested_ready_at);
create index if not exists pre_orders_company_status_created_idx
  on public.pre_orders(company_id, status, created_at desc);
create index if not exists pre_order_items_parent_idx on public.pre_order_items(pre_order_id);

alter table public.pre_orders enable row level security;
alter table public.pre_order_items enable row level security;

comment on table public.pre_orders is 'NEXORA customer pre-orders, scheduled fulfillment and deposit tracking.';
comment on table public.pre_order_items is 'Immutable product and price snapshots for NEXORA pre-orders.';
