-- supabase-only: defence in depth on top of RLS-with-no-policies.
-- The app never uses Supabase's Data API, so the public API roles get no table
-- privileges at all, now or for tables created later.

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
