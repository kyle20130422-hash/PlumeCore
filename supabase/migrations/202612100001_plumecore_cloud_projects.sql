-- PlumeCore cloud project sync. Run in Supabase SQL Editor.
create table if not exists public.plumecore_projects (
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id text not null,
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  engine_version text not null default '11.5.0',
  project_data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, project_id)
);

alter table public.plumecore_projects enable row level security;
revoke all on table public.plumecore_projects from anon;
grant select, insert, update, delete on table public.plumecore_projects to authenticated;

drop policy if exists "Users can read their own PlumeCore projects" on public.plumecore_projects;
create policy "Users can read their own PlumeCore projects"
  on public.plumecore_projects for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own PlumeCore projects" on public.plumecore_projects;
create policy "Users can create their own PlumeCore projects"
  on public.plumecore_projects for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own PlumeCore projects" on public.plumecore_projects;
create policy "Users can update their own PlumeCore projects"
  on public.plumecore_projects for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own PlumeCore projects" on public.plumecore_projects;
create policy "Users can delete their own PlumeCore projects"
  on public.plumecore_projects for delete to authenticated
  using ((select auth.uid()) = user_id);

create index if not exists plumecore_projects_updated_at_idx
  on public.plumecore_projects (user_id, updated_at desc);
