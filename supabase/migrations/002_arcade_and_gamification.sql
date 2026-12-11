-- MeetFlow Upgrade Migration (002): Arcade Time Accounting, High Scores & Appearance Preferences
-- Compatible with Supabase PostgreSQL 15+
-- Non-destructive: preserves all existing tables and rows.

-- 1. Extend user_settings with appearance & optional gamification preferences
alter table public.user_settings add column if not exists theme text not null default 'dark';
alter table public.user_settings add column if not exists accent_color text not null default 'violet';
alter table public.user_settings add column if not exists gamification_enabled boolean not null default true;

-- 2. arcade_sessions (server-authoritative rolling-window gameplay tracking)
create table if not exists public.arcade_sessions (
  id uuid primary key default gen_random_uuid(),
  game_id text not null check (game_id in ('snake', '2048', 'tictactoe', 'minesweeper', 'reaction')),
  tab_id text not null,
  started_at timestamptz not null default now(),
  last_heartbeat_at timestamptz not null default now(),
  ended_at timestamptz,
  end_reason text check (end_reason in ('paused', 'closed', 'limit_reached', 'replaced_by_tab', 'stale_timeout')),
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_arcade_sessions_started_at on public.arcade_sessions(started_at desc);
create index if not exists idx_arcade_sessions_ended_at on public.arcade_sessions(ended_at);
create index if not exists idx_arcade_sessions_active on public.arcade_sessions(ended_at) where ended_at is null;

-- 3. arcade_scores (personal bests & game stats)
create table if not exists public.arcade_scores (
  game_id text primary key check (game_id in ('snake', '2048', 'tictactoe', 'minesweeper', 'reaction')),
  best_score integer not null default 0,
  stats jsonb not null default '{}'::jsonb,
  user_id uuid references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now()
);

-- Enable RLS matching existing single/multi-tenant pattern
alter table public.arcade_sessions enable row level security;
alter table public.arcade_scores enable row level security;

drop policy if exists arcade_sessions_user_access on public.arcade_sessions;
create policy arcade_sessions_user_access
  on public.arcade_sessions
  for all
  using (auth.uid() = user_id or user_id is null)
  with check (auth.uid() = user_id or user_id is null);

drop policy if exists arcade_scores_user_access on public.arcade_scores;
create policy arcade_scores_user_access
  on public.arcade_scores
  for all
  using (auth.uid() = user_id or user_id is null)
  with check (auth.uid() = user_id or user_id is null);
