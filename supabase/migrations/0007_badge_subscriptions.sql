-- Verification badges become subscriptions: bought for 1, 3, 6 or 12 months.
-- Admin-given badges have no expiry (tier_expires_at is null).

alter table public.tg_channels
  add column if not exists tier_expires_at timestamptz,
  add column if not exists tier_reminded_at timestamptz;

alter table public.channel_purchases
  add column if not exists months integer,
  add column if not exists expires_at timestamptz;

alter table public.channel_purchases drop constraint if exists channel_purchases_source_check;
alter table public.channel_purchases
  add constraint channel_purchases_source_check
  check (source in ('purchase', 'admin_grant', 'admin_revoke', 'expired'));

-- Buy (or renew / upgrade) a badge subscription from the balance. Atomic.
--   same badge, still active  -> time is added to the current expiry (renewal)
--   higher badge (or expired) -> new plan starts now
--   lower badge while active  -> refused
-- Returns the buyer's new balance.
drop function if exists public.buy_channel_tier(bigint, bigint, text, integer);
-- Also drop the newer 5-argument version (0008 returns jsonb) so this file can be re-run safely.
drop function if exists public.buy_channel_tier(bigint, bigint, text, integer, integer);
create or replace function public.buy_channel_tier(
  p_buyer bigint, p_chat_id bigint, p_tier text, p_months integer, p_price integer
) returns bigint
language plpgsql
as $$
declare
  tiers constant text[] := array['bronze', 'silver', 'gold', 'ruby', 'diamond', 'official'];
  v_channel public.tg_channels%rowtype;
  v_balance bigint;
  v_active boolean;
  v_start timestamptz;
  v_expires timestamptz;
begin
  if array_position(tiers, p_tier) is null or p_price <= 0 or p_months not in (1, 3, 6, 12) then
    raise exception 'BAD_TIER';
  end if;

  select * into v_channel from public.tg_channels where chat_id = p_chat_id for update;
  if not found then raise exception 'CHANNEL_NOT_FOUND'; end if;
  if v_channel.owner_telegram_id is distinct from p_buyer then raise exception 'NOT_OWNER'; end if;

  v_active := v_channel.tier is not null
    and (v_channel.tier_expires_at is null or v_channel.tier_expires_at > now());

  if v_active and v_channel.tier_expires_at is null then
    raise exception 'PERMANENT_BADGE'; -- admin-given badge: nothing to buy
  end if;
  if v_active and array_position(tiers, p_tier) < array_position(tiers, v_channel.tier) then
    raise exception 'NOT_AN_UPGRADE';
  end if;

  update public.telegram_users
    set balance_stars = balance_stars - p_price
    where telegram_id = p_buyer and balance_stars >= p_price
    returning balance_stars into v_balance;
  if not found then raise exception 'INSUFFICIENT_BALANCE'; end if;

  v_start := case when v_active and v_channel.tier = p_tier then v_channel.tier_expires_at else now() end;
  v_expires := v_start + make_interval(months => p_months);

  update public.tg_channels
    set tier = p_tier, tier_updated_at = now(), tier_expires_at = v_expires,
        tier_reminded_at = null, updated_at = now()
    where chat_id = p_chat_id;

  insert into public.channel_purchases (chat_id, buyer_telegram_id, tier, price_stars, source, months, expires_at)
    values (p_chat_id, p_buyer, p_tier, p_price, 'purchase', p_months, v_expires);

  return v_balance;
end;
$$;

-- Admin grants are permanent (no expiry).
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

  insert into public.channel_purchases (chat_id, buyer_telegram_id, tier, price_stars, source)
    values (p_chat_id, p_admin, p_tier, 0, case when p_tier is null then 'admin_revoke' else 'admin_grant' end);
end;
$$;

-- Remove badges whose subscription ran out, log it in the history, and return what expired
-- (with the old badge) so the bot can tell the owners.
create or replace function public.expire_channel_tiers()
returns table (expired_chat_id bigint, expired_owner_id bigint, expired_title text, expired_tier text)
language plpgsql
as $$
begin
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

revoke execute on function public.buy_channel_tier(bigint, bigint, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.expire_channel_tiers() from public, anon, authenticated;
grant execute on function public.buy_channel_tier(bigint, bigint, text, integer, integer) to service_role;
grant execute on function public.expire_channel_tiers() to service_role;

notify pgrst, 'reload schema';
