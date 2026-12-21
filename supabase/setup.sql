-- Living Wallpapers: account tables.
-- Paste all of this into Supabase > SQL Editor > New query, then press Run. Running it twice is safe.

-- One row per user: their credit balance and plan.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  credits integer not null default 3 check (credits >= 0),   -- 3 free credits for new accounts
  plan text,                                                   -- 'creator' while the monthly plan is active
  stripe_customer_id text unique,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile" on public.profiles for select using ((select auth.uid()) = id);
-- No insert/update/delete policies on purpose: only the website's server can change credits.

-- Every credit top-up, so a payment can never be counted twice.
create table if not exists public.credit_events (
  id text primary key,                 -- the Stripe event id
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount integer not null,
  created_at timestamptz not null default now()
);
alter table public.credit_events enable row level security;

-- Make a profile automatically whenever someone signs up.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email) on conflict (id) do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Take credits only if the user has enough. Returns the new balance, or null if not enough.
create or replace function public.spend_credits(uid uuid, amount integer) returns integer
language sql security definer set search_path = '' as $$
  update public.profiles set credits = credits - amount
  where id = uid and amount > 0 and credits >= amount
  returning credits;
$$;

-- Add credits once per event id (payments, refunds). Returns the new balance, or null if already counted.
create or replace function public.add_credits(uid uuid, amount integer, event_id text) returns integer
language plpgsql security definer set search_path = '' as $$
declare bal integer;
begin
  insert into public.credit_events (id, user_id, amount) values (event_id, uid, amount) on conflict (id) do nothing;
  if not found then return null; end if;
  update public.profiles set credits = credits + amount where id = uid returning credits into bal;
  return bal;
end; $$;

-- Only the server (secret key) may call the credit functions.
revoke execute on function public.spend_credits(uuid, integer) from public, anon, authenticated;
revoke execute on function public.add_credits(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.spend_credits(uuid, integer) to service_role;
grant execute on function public.add_credits(uuid, integer, text) to service_role;
