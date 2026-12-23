-- Private storage for provider identity, signed agreement, and profile-photo uploads.
-- Run this in the Supabase SQL editor before enabling provider document uploads.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'provider-verification',
  'provider-verification',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

drop policy if exists "Providers upload their own verification files" on storage.objects;
create policy "Providers upload their own verification files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'provider-verification'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Providers read their own verification files" on storage.objects;
create policy "Providers read their own verification files"
on storage.objects for select to authenticated
using (
  bucket_id = 'provider-verification'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Providers delete their own verification files" on storage.objects;
create policy "Providers delete their own verification files"
on storage.objects for delete to authenticated
using (
  bucket_id = 'provider-verification'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
