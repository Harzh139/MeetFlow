-- MeetFlow Full Production Schema Migration (001)
-- Compatible with Supabase PostgreSQL 15+
-- Non-destructive: preserves existing meetings and tasks tables/rows.

create extension if not exists pgcrypto;

-- 1. meetings
create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  meeting_date date not null,
  participants jsonb not null default '[]'::jsonb,
  user_identity text not null,
  transcript text not null,
  analysis jsonb not null,
  model_used text not null,
  is_mock boolean not null default false,
  external_meeting_id text,
  source_provider text not null default 'manual' check (source_provider in ('manual', 'wispr_flow')),
  processing_status text not null default 'processed' check (processing_status in ('pending_transcript', 'processing', 'processed', 'failed')),
  meeting_ended_at timestamptz,
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.meetings add column if not exists external_meeting_id text;
alter table public.meetings add column if not exists source_provider text not null default 'manual';
alter table public.meetings add column if not exists processing_status text not null default 'processed';
alter table public.meetings add column if not exists meeting_ended_at timestamptz;
alter table public.meetings add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.meetings add column if not exists updated_at timestamptz not null default now();

create unique index if not exists idx_meetings_external_provider_unique
  on public.meetings(source_provider, external_meeting_id)
  where external_meeting_id is not null;
create index if not exists idx_meetings_date on public.meetings(meeting_date desc);
create index if not exists idx_meetings_processing_status on public.meetings(processing_status);

-- 2. meeting_transcripts (normalized transcript storage & pagination metadata)
create table if not exists public.meeting_transcripts (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null unique references public.meetings(id) on delete cascade,
  raw_transcript text not null,
  word_count integer not null default 0,
  pages_fetched integer not null default 1,
  source_provider text not null default 'manual',
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_meeting_transcripts_meeting_id on public.meeting_transcripts(meeting_id);

-- 3. meeting_summaries (structured executive summaries, objectives, blockers, follow-ups)
create table if not exists public.meeting_summaries (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null unique references public.meetings(id) on delete cascade,
  executive_summary text not null,
  meeting_objective text not null default '',
  follow_up_report text not null default '',
  discussion_points jsonb not null default '[]'::jsonb,
  blockers jsonb not null default '[]'::jsonb,
  follow_ups jsonb not null default '[]'::jsonb,
  unresolved_questions jsonb not null default '[]'::jsonb,
  model_used text not null,
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_meeting_summaries_meeting_id on public.meeting_summaries(meeting_id);

-- 4. meeting_decisions (searchable decision log)
create table if not exists public.meeting_decisions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  decision text not null,
  rationale text not null default '',
  status text not null default 'finalized' check (status in ('finalized', 'pending_approval')),
  owner_if_mentioned text,
  supporting_context text not null,
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_meeting_decisions_meeting_id on public.meeting_decisions(meeting_id);
create index if not exists idx_meeting_decisions_status on public.meeting_decisions(status);

-- 5. tasks
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  assigned_person text,
  assignment_type text not null default 'explicit' check (assignment_type in ('explicit', 'strongly_inferred', 'suggested', 'unclear', 'unassigned')),
  involved_people jsonb not null default '[]'::jsonb,
  category text not null check (category in ('mine', 'other', 'suggested')),
  assignment_confidence text not null check (assignment_confidence in ('high', 'medium', 'low')),
  priority text not null check (priority in ('urgent', 'high', 'medium', 'low')),
  explicit_deadline date,
  explicit_deadline_raw text,
  scheduled_date date not null,
  source_meeting_id uuid references public.meetings(id) on delete set null,
  source_meeting text not null,
  supporting_context text not null,
  notes text not null default '',
  disable_rollover boolean not null default false,
  fixed_date boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed', 'deferred')),
  carry_forward_count integer not null default 0,
  rollover_history jsonb not null default '[]'::jsonb,
  confirmed boolean not null default true,
  fingerprint text not null,
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

alter table public.tasks add column if not exists notes text not null default '';
alter table public.tasks add column if not exists disable_rollover boolean not null default false;
alter table public.tasks add column if not exists fixed_date boolean not null default false;
alter table public.tasks add column if not exists user_id uuid references auth.users(id) on delete cascade;

-- Refresh assignment_type check constraint safely for existing deployments
alter table public.tasks drop constraint if exists tasks_assignment_type_check;
alter table public.tasks
  add constraint tasks_assignment_type_check
  check (assignment_type in ('explicit', 'strongly_inferred', 'suggested', 'unclear', 'unassigned'));

create index if not exists idx_tasks_status on public.tasks(status);
create index if not exists idx_tasks_scheduled_date on public.tasks(scheduled_date);
create index if not exists idx_tasks_explicit_deadline on public.tasks(explicit_deadline);
create index if not exists idx_tasks_fingerprint on public.tasks(fingerprint);
create index if not exists idx_tasks_source_meeting_id on public.tasks(source_meeting_id);

-- 6. commitments
create table if not exists public.commitments (
  id uuid primary key default gen_random_uuid(),
  commitment text not null,
  owner text not null,
  source_meeting_id uuid references public.meetings(id) on delete set null,
  source_meeting text not null,
  meeting_date date not null,
  expected_deadline date,
  expected_deadline_raw text,
  status text not null default 'open' check (status in ('open', 'completed', 'at_risk', 'dismissed')),
  related_task_id uuid references public.tasks(id) on delete set null,
  supporting_context text not null,
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_commitments_status on public.commitments(status);
create index if not exists idx_commitments_deadline on public.commitments(expected_deadline);
create index if not exists idx_commitments_meeting_id on public.commitments(source_meeting_id);

-- 7. task_history (audit trail of creations, edits, rollovers, completions)
create table if not exists public.task_history (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  event_type text not null check (event_type in ('created', 'updated', 'rolled_over', 'completed', 'reopened', 'confirmed')),
  from_scheduled_date date,
  to_scheduled_date date,
  details text not null default '',
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_task_history_task_id on public.task_history(task_id);
create index if not exists idx_task_history_created_at on public.task_history(created_at desc);

-- 8. sync_history
create table if not exists public.sync_history (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('wispr_flow', 'wispr_flow_demo')),
  status text not null check (status in ('success', 'partial', 'failed')),
  started_at timestamptz not null,
  completed_at timestamptz not null,
  meetings_checked integer not null default 0,
  meetings_processed integer not null default 0,
  meetings_pending_transcript integer not null default 0,
  meetings_skipped_duplicate integer not null default 0,
  tasks_created integer not null default 0,
  commitments_created integer not null default 0,
  error_message text,
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_sync_history_started_at on public.sync_history(started_at desc);

-- 9. user_settings
create table if not exists public.user_settings (
  id text primary key default 'default',
  user_id uuid unique references auth.users(id) on delete cascade,
  user_identity text not null default 'Harsh',
  timezone text not null default 'Asia/Kolkata',
  daily_rollover_time text not null default '09:00',
  auto_rollover_enabled boolean not null default true,
  sync_enabled boolean not null default false,
  sync_interval_minutes integer not null default 15,
  primary_model text not null default 'gemini-3.8-flash',
  fallback_model text not null default 'gemini-3.7-flash',
  notifications jsonb not null default '{"overdueAlerts":true,"commitmentReminders":true,"syncNotifications":true,"rolloverSummary":true}'::jsonb,
  updated_at timestamptz not null default now()
);

-- 10. oauth_connections (encrypted server-side OAuth tokens for Wispr Flow)
create table if not exists public.oauth_connections (
  provider text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  tokens_encrypted jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row Level Security (RLS)
-- Service role bypasses RLS; when Supabase Auth is enabled, authenticated users
-- can only access their own rows (or single-tenant rows where user_id is null).
-- ---------------------------------------------------------------------------
alter table public.meetings enable row level security;
alter table public.meeting_transcripts enable row level security;
alter table public.meeting_summaries enable row level security;
alter table public.meeting_decisions enable row level security;
alter table public.tasks enable row level security;
alter table public.commitments enable row level security;
alter table public.task_history enable row level security;
alter table public.sync_history enable row level security;
alter table public.user_settings enable row level security;
alter table public.oauth_connections enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'meetings',
    'meeting_transcripts',
    'meeting_summaries',
    'meeting_decisions',
    'tasks',
    'commitments',
    'task_history',
    'sync_history',
    'user_settings'
  ] loop
    execute format('drop policy if exists %I_user_access on public.%I', tbl, tbl);
    execute format(
      'create policy %I_user_access on public.%I for all using (auth.uid() = user_id or user_id is null) with check (auth.uid() = user_id or user_id is null)',
      tbl,
      tbl
    );
  end loop;
end $$;
