-- 1) Badges bought before subscriptions existed have no end date, so they looked permanent.
--    Turn them into 1-month subscriptions starting now (with an ID). Admin-given badges stay permanent.
-- 2) Permanent (admin-given) badges can now be upgraded to a higher badge; same/lower stays blocked.

with legacy as (
  select c.chat_id, c.owner_telegram_id, c.tier,
         (select p.price_stars from public.channel_purchases p
            where p.chat_id = c.chat_id order by p.created_at desc limit 1) as price
    from public.tg_channels c
   where c.tier is not null
     and c.tier_expires_at is null
     and (select p.source from public.channel_purchases p
            where p.chat_id = c.chat_id order by p.created_at desc limit 1) = 'purchase'
     and not exists (select 1 from public.badge_subscriptions s where s.chat_id = c.chat_id)
),
subs as (
  insert into public.badge_subscriptions (id, chat_id, owner_telegram_id, tier, months, price_stars, starts_at, expires_at)
    select public.new_subscription_id(), l.chat_id, l.owner_telegram_id, l.tier, 1, coalesce(l.price, 0),
           now(), now() + interval '1 month'
      from legacy l
    returning chat_id, expires_at
)
update public.tg_channels c
   set tier_expires_at = s.expires_at, tier_reminded_at = null, updated_at = now()
  from subs s
 where c.chat_id = s.chat_id;

-- Buy / renew / upgrade. Returns {"balance": <new balance>, "id": "<subscription id>"}.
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
  v_permanent boolean;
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
  v_permanent := v_active and v_channel.tier_expires_at is null;

  -- Permanent badge: only a higher badge can be bought. Subscription: same (renew) or higher.
  if v_permanent and array_position(tiers, p_tier) <= array_position(tiers, v_channel.tier) then
    raise exception 'PERMANENT_BADGE';
  end if;
  if v_active and array_position(tiers, p_tier) < array_position(tiers, v_channel.tier) then
    raise exception 'NOT_AN_UPGRADE';
  end if;

  update public.telegram_users
    set balance_stars = balance_stars - p_price
    where telegram_id = p_buyer and balance_stars >= p_price
    returning balance_stars into v_balance;
  if not found then raise exception 'INSUFFICIENT_BALANCE'; end if;

  if v_active and not v_permanent and v_channel.tier = p_tier then
    v_start := v_channel.tier_expires_at;            -- renewal: queue after the current period
  else
    v_start := now();                                -- new badge or upgrade: starts now
    delete from public.badge_subscriptions where chat_id = p_chat_id;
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

revoke execute on function public.buy_channel_tier(bigint, bigint, text, integer, integer) from public, anon, authenticated;
grant execute on function public.buy_channel_tier(bigint, bigint, text, integer, integer) to service_role;

notify pgrst, 'reload schema';
