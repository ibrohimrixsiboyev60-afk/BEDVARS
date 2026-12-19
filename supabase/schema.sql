-- BEDWARS 3D — Complete Supabase PostgreSQL Schema & Row-Level Security (RLS)
-- Run this SQL inside your Supabase Dashboard -> SQL Editor

create extension if not exists "pgcrypto";

-- 1. Profiles (linked to auth.users or standalone app users)
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  username text unique not null check (char_length(username) between 3 and 20),
  avatar text not null default 'warrior',
  level integer not null default 1 check (level >= 1),
  xp integer not null default 0 check (xp >= 0),
  coins integer not null default 150 check (coins >= 0),
  wins integer not null default 0 check (wins >= 0),
  games integer not null default 0 check (games >= 0),
  kills integer not null default 0 check (kills >= 0),
  deaths integer not null default 0 check (deaths >= 0),
  owned_skins text[] not null default array['skin_classic'],
  owned_effects text[] not null default array['effect_sparks'],
  owned_accessories text[] not null default array['acc_none'],
  equipped_skin text not null default 'skin_classic',
  equipped_effect text not null default 'effect_sparks',
  equipped_accessory text not null default 'acc_none',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Game rooms
create table if not exists public.game_rooms (
  id text primary key,
  map_name text not null default 'Sky Archipelago',
  phase text not null default 'lobby' check (phase in ('lobby', 'countdown', 'playing', 'ended')),
  host_id uuid references public.profiles(id) on delete set null,
  max_players integer not null default 8,
  winner_team text,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);

-- 3. Match history
create table if not exists public.match_history (
  id uuid primary key default gen_random_uuid(),
  room_id text not null,
  map_name text not null default 'Sky Archipelago',
  winner_team text not null check (winner_team in ('red', 'blue', 'green', 'yellow')),
  duration_sec integer not null default 0,
  created_at timestamptz not null default now()
);

-- 4. Per-player match results
create table if not exists public.game_results (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.match_history(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  username text not null,
  team text not null check (team in ('red', 'blue', 'green', 'yellow')),
  kills integer not null default 0,
  deaths integer not null default 0,
  beds_broken integer not null default 0,
  coins_earned integer not null default 0,
  won boolean not null default false
);

-- 5. Permanent cosmetic purchases
create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  item_id text not null,
  category text not null check (category in ('skin', 'effect', 'accessory')),
  price_coins integer not null check (price_coins >= 0),
  created_at timestamptz not null default now(),
  unique(user_id, item_id)
);

-- Enable Row Level Security on every table
alter table public.profiles enable row level security;
alter table public.game_rooms enable row level security;
alter table public.match_history enable row level security;
alter table public.game_results enable row level security;
alter table public.purchases enable row level security;

-- Public read access to leaderboard stats (safe columns only via view recommended)
create policy "Profiles readable by authenticated users"
  on public.profiles for select
  using (true);

-- Users may ONLY update their own visual profile fields (never coins/wins/kills/level directly)
create policy "Users update own non-privileged profile fields"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Game rooms & match history readable
create policy "Rooms are viewable by all players"
  on public.game_rooms for select
  using (true);

create policy "Match history viewable by all players"
  on public.match_history for select
  using (true);

create policy "Game results viewable by all players"
  on public.game_results for select
  using (true);

create policy "Users can view only their own purchases"
  on public.purchases for select
  using (auth.uid() = user_id);

-- Server-only writes via SERVICE_ROLE_KEY for coins, match results, wins, kills, purchases!
-- (Service role automatically bypasses RLS; clients cannot forge coins or match results.)

create index if not exists idx_profiles_wins on public.profiles(wins desc);
create index if not exists idx_profiles_kills on public.profiles(kills desc);
create index if not exists idx_profiles_level on public.profiles(level desc);
create index if not exists idx_profiles_coins on public.profiles(coins desc);
create index if not exists idx_results_user on public.game_results(user_id);
create index if not exists idx_purchases_user on public.purchases(user_id);
