-- supabase-only: Storage buckets. Skipped by the local PGlite database.
--
-- Both buckets are private. Objects are written and signed by the server with
-- the service-role key; no storage.objects policies are created, so the public
-- API roles cannot list, read or write anything here.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('media', 'media', false, 104857600, array['image/png', 'image/jpeg', 'image/webp', 'video/mp4']),
  ('quarantine', 'quarantine', false, 104857600, array['image/png', 'image/jpeg', 'image/webp', 'video/mp4'])
on conflict (id) do nothing;
