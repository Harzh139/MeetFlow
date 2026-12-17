-- Migration 005: The Legends' Lounge — Choose Your Corner & Daily Entrance Preferences
alter table public.user_settings
  add column if not exists legends_corner text not null default 'all_three',
  add column if not exists daily_entrance_enabled boolean not null default true;
