-- Telegram users for OnyxVerify.
create table if not exists public.telegram_users (
  telegram_id    bigint primary key,
  username       text,
  first_name     text,
  last_name      text,
  photo_url      text,
  language_code  text,
  is_verified    boolean not null default false,
  verified_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  last_login_at  timestamptz
);

create index if not exists telegram_users_username_idx
  on public.telegram_users (lower(username));

create or replace function public.telegram_users_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists telegram_users_touch_updated_at on public.telegram_users;
create trigger telegram_users_touch_updated_at
  before update on public.telegram_users
  for each row execute function public.telegram_users_touch_updated_at();

-- Row Level Security on, with no policies: the anon key cannot read or write.
-- The site and bot access this table only from the server with the service role key.
alter table public.telegram_users enable row level security;

-- Newer Supabase projects don't auto-grant table privileges, so grant the server role explicitly.
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.telegram_users to service_role;

-- Tell the Supabase API to pick up the new table immediately.
notify pgrst, 'reload schema';
