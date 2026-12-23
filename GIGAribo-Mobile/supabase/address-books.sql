-- Run once in the Supabase SQL editor before deploying for cross-device storage.
-- Until installed, the app explicitly labels addresses as saved on this device.
create table if not exists public.address_books (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  addresses jsonb not null default '[]'::jsonb check (jsonb_typeof(addresses) = 'array')
);
alter table public.address_books enable row level security;
revoke all on public.address_books from anon, public, authenticated;
grant select,insert,update on public.address_books to authenticated;
drop policy if exists own_addresses on public.address_books;
create policy own_addresses on public.address_books for all to authenticated
using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
