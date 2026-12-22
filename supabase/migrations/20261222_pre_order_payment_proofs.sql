-- NEXORA Pre-Order payment proof support
alter table public.pre_orders
  add column if not exists payment_proof_path text,
  add column if not exists payment_proof_status text
    check (payment_proof_status in ('pending_review','approved','rejected'));

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('pre-order-proofs','pre-order-proofs',false,5242880,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set
  public=false,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;
