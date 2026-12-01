-- Every badge purchase/renewal gets an ID that lives while its period is active.
-- When the period ends (or is cancelled / reset / replaced by an upgrade) the row is deleted.

create table if not exists public.badge_subscriptions (
  id                 text primary key,              -- e.g. OV-3F9A1C2B
  chat_id            bigint not null references public.tg_channels (chat_id) on delete cascade,
  owner_telegram_id  bigint,
  tier               text not null,
  months             integer not null,
  price_stars        integer not null,
  starts_at          timestamptz not null,
  expires_at         timestamptz not null,
  created_at         timestamptz not null default now()
);

create index if not exists badge_subscriptions_chat_idx on public.badge_subscriptions (chat_id, expires_at);
create index if not exists badge_subscriptions_owner_idx on public.badge_subscriptions (owner_telegram_id);

alter table public.channel_purchases add column if not exists subscription_id text;

create or replace function public.new_subscription_id() returns text
language plpgsql
as $$
declare
  v_id text;
begin
  loop
    v_id := 'OV-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
    exit when not exists (select 1 from public.badge_subscriptions where id = v_id);
  end loop;
  return v_id;
end;
$$;

-- Buy / renew / upgrade. Returns {"balance": <new balance>, "id": "<subscription id>"}.
drop function if exists public.buy_channel_tier(bigint, bigint, text, integer, integer);
create or replace function public.buy_channel_tier(
  p_buyer bigint, p_chat_id bigint, p_tier text, p_months integer, p_price integer
) returns jsonb
language plpgsql
as $$
declare
  tiers constant text[] := array['bronze', 'silver', 'gold', 'ruby', 'diamond', 'official'];
  v_channel public.tg_channels%rowtype;
  v_balance bigint;
  v_active boolean;
  v_start timestamptz;
  v_expires timestamptz;
  v_id text;
begin
  if array_position(tiers, p_tier) is null or p_price <= 0 or p_months not in (1, 3, 6, 12) then
    raise exception 'BAD_TIER';
  end if;

  select * into v_channel from public.tg_channels where chat_id = p_chat_id for update;
  if not found then raise exception 'CHANNEL_NOT_FOUND'; end if;
  if v_channel.owner_telegram_id is distinct from p_buyer then raise exception 'NOT_OWNER'; end if;

  v_active := v_channel.tier is not null
    and (v_channel.tier_expires_at is null or v_channel.tier_expires_at > now());
  if v_active and v_channel.tier_expires_at is null then raise exception 'PERMANENT_BADGE'; end if;
  if v_active and array_position(tiers, p_tier) < array_position(tiers, v_channel.tier) then
    raise exception 'NOT_AN_UPGRADE';
  end if;

  update public.telegram_users
    set balance_stars = balance_stars - p_price
    where telegram_id = p_buyer and balance_stars >= p_price
    returning balance_stars into v_balance;
  if not found then raise exception 'INSUFFICIENT_BALANCE'; end if;

  if v_active and v_channel.tier = p_tier then
    v_start := v_channel.tier_expires_at;            -- renewal: queue after the current period
  else
    v_start := now();                                -- new badge or upgrade: starts now
    delete from public.badge_subscriptions where chat_id = p_chat_id; -- upgrade replaces old periods
  end if;
  v_expires := v_start + make_interval(months => p_months);
  v_id := public.new_subscription_id();

  insert into public.badge_subscriptions (id, chat_id, owner_telegram_id, tier, months, price_stars, starts_at, expires_at)
    values (v_id, p_chat_id, p_buyer, p_tier, p_months, p_price, v_start, v_expires);

  update public.tg_channels
    set tier = p_tier, tier_updated_at = now(), tier_expires_at = v_expires,
        tier_reminded_at = null, updated_at = now()
    where chat_id = p_chat_id;

  insert into public.channel_purchases (chat_id, buyer_telegram_id, tier, price_stars, source, months, expires_at, subscription_id)
    values (p_chat_id, p_buyer, p_tier, p_price, 'purchase', p_months, v_expires, v_id);

  return jsonb_build_object('balance', v_balance, 'id', v_id);
end;
$$;

-- Ended periods are deleted; channels whose last period ended lose the badge (logged + returned).
create or replace function public.expire_channel_tiers()
returns table (expired_chat_id bigint, expired_owner_id bigint, expired_title text, expired_tier text)
language plpgsql
as $$
begin
  delete from public.badge_subscriptions s where s.expires_at <= now();

  return query
  with due as (
    select c.chat_id, c.owner_telegram_id, c.title, c.tier
      from public.tg_channels c
      where c.tier is not null and c.tier_expires_at is not null and c.tier_expires_at <= now()
      for update
  ),
  cleared as (
    update public.tg_channels c
      set tier = null, tier_updated_at = now(), updated_at = now()
      from due
      where c.chat_id = due.chat_id
      returning due.chat_id, due.owner_telegram_id, due.title, due.tier
  ),
  logged as (
    insert into public.channel_purchases (chat_id, tier, price_stars, source)
      select cl.chat_id, cl.tier, 0, 'expired' from cleared cl
      returning 1
  )
  select cl.chat_id, cl.owner_telegram_id, cl.title, cl.tier from cleared cl;
end;
$$;

-- Admin badge changes override subscriptions.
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
    set tier = p_tier, tier_updated_at = now(), tier_expires_at = null, tier_reminded_at = null, updated_at = now()
    where chat_id = p_chat_id;
  if not found then raise exception 'CHANNEL_NOT_FOUND'; end if;
  delete from public.badge_subscriptions where chat_id = p_chat_id;

  insert into public.channel_purchases (chat_id, buyer_telegram_id, tier, price_stars, source)
    values (p_chat_id, p_admin, p_tier, 0, case when p_tier is null then 'admin_revoke' else 'admin_grant' end);
end;
$$;

-- Admin: cancel one subscription period by ID. The channel keeps any other active periods.
create or replace function public.admin_cancel_subscription(p_id text, p_admin bigint) returns void
language plpgsql
as $$
declare
  v_sub public.badge_subscriptions%rowtype;
  v_last timestamptz;
begin
  delete from public.badge_subscriptions where id = p_id returning * into v_sub;
  if not found then raise exception 'SUBSCRIPTION_NOT_FOUND'; end if;

  select max(expires_at) into v_last from public.badge_subscriptions where chat_id = v_sub.chat_id;
  if v_last is null then
    update public.tg_channels
      set tier = null, tier_expires_at = null, tier_updated_at = now(), updated_at = now()
      where chat_id = v_sub.chat_id and tier_expires_at is not null;
    insert into public.channel_purchases (chat_id, buyer_telegram_id, tier, price_stars, source, subscription_id)
      values (v_sub.chat_id, p_admin, null, 0, 'admin_revoke', p_id);
  else
    update public.tg_channels set tier_expires_at = v_last, updated_at = now() where chat_id = v_sub.chat_id;
  end if;
end;
$$;

-- Admin: end every bought badge and delete all subscription IDs. Admin-given (permanent) badges stay.
create or replace function public.admin_reset_subscriptions(p_admin bigint) returns integer
language plpgsql
as $$
declare
  v_count integer;
begin
  with reset as (
    update public.tg_channels
      set tier = null, tier_expires_at = null, tier_reminded_at = null, tier_updated_at = now(), updated_at = now()
      where tier is not null and tier_expires_at is not null
      returning chat_id
  ),
  logged as (
    insert into public.channel_purchases (chat_id, buyer_telegram_id, tier, price_stars, source)
      select chat_id, p_admin, null, 0, 'admin_revoke' from reset
      returning 1
  )
  select count(*) into v_count from reset;
  delete from public.badge_subscriptions where true;
  return v_count;
end;
$$;

alter table public.badge_subscriptions enable row level security;
grant select, insert, update, delete on table public.badge_subscriptions to service_role;

revoke execute on function public.new_subscription_id() from public, anon, authenticated;
revoke execute on function public.buy_channel_tier(bigint, bigint, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.admin_cancel_subscription(text, bigint) from public, anon, authenticated;
revoke execute on function public.admin_reset_subscriptions(bigint) from public, anon, authenticated;
grant execute on function public.new_subscription_id() to service_role;
grant execute on function public.buy_channel_tier(bigint, bigint, text, integer, integer) to service_role;
grant execute on function public.admin_cancel_subscription(text, bigint) to service_role;
grant execute on function public.admin_reset_subscriptions(bigint) to service_role;

notify pgrst, 'reload schema';
