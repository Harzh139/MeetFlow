-- MeetFlow AI Companion Migration (003): Shared Conversation Memory
-- Non-destructive: preserves all existing MeetFlow tables and rows.

create table if not exists public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  spoken_text text,
  source text not null default 'web' check (source in ('web', 'desktop')),
  mode text not null default 'text' check (mode in ('text', 'voice')),
  tools_used jsonb not null default '[]'::jsonb,
  pending_action jsonb,
  action_status text check (action_status in ('pending', 'confirmed', 'denied')),
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists idx_assistant_messages_created_at
  on public.assistant_messages(created_at desc);

alter table public.assistant_messages enable row level security;

drop policy if exists assistant_messages_user_access on public.assistant_messages;
create policy assistant_messages_user_access
  on public.assistant_messages
  for all
  using (auth.uid() = user_id or user_id is null)
  with check (auth.uid() = user_id or user_id is null);
