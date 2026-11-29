-- Channel verification badges bought with Stars balance, plus admin tools.

-- Channels the bot has been added to. Owner = the channel's creator.
create table if not exists public.tg_channels (
  chat_id            bigint primary key,
  username           text,            -- lowercase, without @
  title              text not null,
  owner_telegram_id  bigint,
  bot_status         text,            -- administrator / member / left / kicked
  tier               text check (tier in ('bronze', 'silver', 'gold', 'ruby', 'diamond', 'official')),
  tier_updated_at    timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create unique index if not exists tg_channels_username_idx on public.tg_channels (username) where username is not null;
create index if not exists tg_channels_owner_idx on public.tg_channels (owner_telegram_id);

-- History shown on /channel/<name>: purchases and admin grants/removals.
create table if not exists public.channel_purchases (
  id                 bigserial primary key,
  chat_id            bigint not null references public.tg_channels (chat_id) on delete cascade,
  buyer_telegram_id  bigint,
  tier               text,
  price_stars        integer not null default 0,
  source             text not null check (source in ('purchase', 'admin_grant', 'admin_revoke')),
  created_at         timestamptz not null default now()
);

create index if not exists channel_purchases_chat_idx on public.channel_purchases (chat_id, created_at desc);

-- Audit log of admin balance changes.
create table if not exists public.balance_adjustments (
  id                 bigserial primary key,
  telegram_id        bigint not null,
  delta              bigint not null,
  admin_telegram_id  bigint not null,
  created_at         timestamptz not null default now()
);

-- Buy a badge for a channel the buyer owns, paying from their Stars balance. Atomic.
-- Only upgrades are allowed. Returns the buyer's new balance.
create or replace function public.buy_channel_tier(
  p_buyer bigint, p_chat_id bigint, p_tier text, p_price integer
) returns bigint
language plpgsql
as $$
declare
  tiers constant text[] := array['bronze', 'silver', 'gold', 'ruby', 'diamond', 'official'];
  v_channel public.tg_channels%rowtype;
  v_balance bigint;
begin
  if array_position(tiers, p_tier) is null or p_price <= 0 then
    raise exception 'BAD_TIER';
  end if;

  select * into v_channel from public.tg_channels where chat_id = p_chat_id for update;
  if not found then raise exception 'CHANNEL_NOT_FOUND'; end if;
  if v_channel.owner_telegram_id is distinct from p_buyer then raise exception 'NOT_OWNER'; end if;
  if v_channel.tier is not null
     and array_position(tiers, p_tier) <= array_position(tiers, v_channel.tier) then
    raise exception 'NOT_AN_UPGRADE';
  end if;

  update public.telegram_users
    set balance_stars = balance_stars - p_price
    where telegram_id = p_buyer and balance_stars >= p_price
    returning balance_stars into v_balance;
  if not found then raise exception 'INSUFFICIENT_BALANCE'; end if;

  update public.tg_channels
    set tier = p_tier, tier_updated_at = now(), updated_at = now()
    where chat_id = p_chat_id;

  insert into public.channel_purchases (chat_id, buyer_telegram_id, tier, price_stars, source)
    values (p_chat_id, p_buyer, p_tier, p_price, 'purchase');

  return v_balance;
end;
$$;

-- Admin: add (positive) or remove (negative) Stars. Never goes below 0. Returns the new balance.
create or replace function public.admin_adjust_balance(
  p_user bigint, p_delta bigint, p_admin bigint
) returns bigint
language plpgsql
as $$
declare
  v_old bigint;
  v_new bigint;
begin
  select balance_stars into v_old from public.telegram_users where telegram_id = p_user for update;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  v_new := greatest(0, v_old + p_delta);

  update public.telegram_users set balance_stars = v_new where telegram_id = p_user;
  insert into public.balance_adjustments (telegram_id, delta, admin_telegram_id)
    values (p_user, v_new - v_old, p_admin);
  return v_new;
end;
$$;

-- Admin: give a badge (p_tier) or remove it (p_tier = null).
create or replace function public.admin_set_channel_tier(
  p_chat_id bigint, p_tier text, p_admin bigint
) returns void
language plpgsql
as $$
begin
  if p_tier is not null and p_tier not in ('bronze', 'silver', 'gold', 'ruby', 'diamond', 'official') then
    raise exception 'BAD_TIER';
  end if;

  update public.tg_channels
    set tier = p_tier, tier_updated_at = now(), updated_at = now()
    where chat_id = p_chat_id;
  if not found then raise exception 'CHANNEL_NOT_FOUND'; end if;

  insert into public.channel_purchases (chat_id, buyer_telegram_id, tier, price_stars, source)
    values (p_chat_id, p_admin, p_tier, 0, case when p_tier is null then 'admin_revoke' else 'admin_grant' end);
end;
$$;

alter table public.tg_channels enable row level security;
alter table public.channel_purchases enable row level security;
alter table public.balance_adjustments enable row level security;

grant usage on schema public to service_role;
grant select, insert, update, delete on table public.tg_channels to service_role;
grant select, insert, update, delete on table public.channel_purchases to service_role;
grant select, insert, update, delete on table public.balance_adjustments to service_role;
grant usage, select on sequence public.channel_purchases_id_seq to service_role;
grant usage, select on sequence public.balance_adjustments_id_seq to service_role;

revoke execute on function public.buy_channel_tier(bigint, bigint, text, integer) from public, anon, authenticated;
revoke execute on function public.admin_adjust_balance(bigint, bigint, bigint) from public, anon, authenticated;
revoke execute on function public.admin_set_channel_tier(bigint, text, bigint) from public, anon, authenticated;
grant execute on function public.buy_channel_tier(bigint, bigint, text, integer) to service_role;
grant execute on function public.admin_adjust_balance(bigint, bigint, bigint) to service_role;
grant execute on function public.admin_set_channel_tier(bigint, text, bigint) to service_role;

notify pgrst, 'reload schema';
