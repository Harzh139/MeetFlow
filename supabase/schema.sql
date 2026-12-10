-- MeetFlow Supabase Schema (Optional persistent storage backend)
-- Run this SQL in your Supabase project SQL editor if you enable NEXT_PUBLIC_SUPABASE_URL.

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
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  assigned_person text,
  category text not null check (category in ('mine', 'other', 'suggested')),
  assignment_confidence text not null check (assignment_confidence in ('high', 'medium', 'low')),
  priority text not null check (priority in ('urgent', 'high', 'medium', 'low')),
  explicit_deadline date,
  explicit_deadline_raw text,
  scheduled_date date not null,
  source_meeting_id uuid references public.meetings(id) on delete set null,
  source_meeting text not null,
  supporting_context text not null,
  status text not null check (status in ('pending', 'in_progress', 'completed', 'deferred')) default 'pending',
  carry_forward_count integer not null default 0,
  rollover_history jsonb not null default '[]'::jsonb,
  confirmed boolean not null default true,
  fingerprint text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_tasks_status on public.tasks(status);
create index if not exists idx_tasks_scheduled_date on public.tasks(scheduled_date);
create index if not exists idx_tasks_explicit_deadline on public.tasks(explicit_deadline);
create index if not exists idx_tasks_fingerprint on public.tasks(fingerprint);
create index if not exists idx_meetings_date on public.meetings(meeting_date desc);
