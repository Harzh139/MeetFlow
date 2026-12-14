-- Migration 004: Champions' Arena Experience Modes & AI Manager Personalities
alter table public.user_settings
  add column if not exists arena_mode text not null default 'champions_arena',
  add column if not exists ai_personality text not null default 'the_manager';
