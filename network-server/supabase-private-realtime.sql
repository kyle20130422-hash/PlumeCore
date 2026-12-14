-- PlumeCore Supabase Realtime private-channel baseline policies
-- Run this script in Supabase Dashboard -> SQL Editor.
-- realtime.messages already has RLS enabled; do not ALTER TABLE or create objects in schema realtime.
--
-- This starter policy permits authenticated users to access plume:game:* topics
-- when they know the room code. It is NOT a per-room membership list.
-- For strict room-specific authorization, replace the topic-prefix checks with
-- an EXISTS check against your own public.rooms / public.room_members tables.

drop policy if exists "PlumeCore private room read" on realtime.messages;
create policy "PlumeCore private room read"
on realtime.messages
for select
to authenticated
using (
  (select realtime.topic()) like 'plume:game:%'
  and realtime.messages.extension in ('broadcast', 'presence')
);

drop policy if exists "PlumeCore private room write" on realtime.messages;
create policy "PlumeCore private room write"
on realtime.messages
for insert
to authenticated
with check (
  (select realtime.topic()) like 'plume:game:%'
  and realtime.messages.extension in ('broadcast', 'presence')
);
