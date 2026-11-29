-- Ads: channel owners opt their channels in; advertisers pay Stars per channel; owners earn per post.

alter table public.tg_channels
  add column if not exists ads_enabled boolean not null default false,
  add column if not exists can_post boolean not null default false,
  add column if not exists last_ad_at timestamptz;

-- Multi-step bot conversations (the bot runs serverless, so state lives here).
create table if not exists public.bot_sessions (
  telegram_id  bigint primary key,
  state        text not null,
  data         jsonb not null default '{}'::jsonb,
  updated_at   timestamptz not null default now()
);

create table if not exists public.ad_campaigns (
  id                      bigserial primary key,
  advertiser_telegram_id  bigint not null,
  source_chat_id          bigint not null,   -- the advertiser's chat with the bot
  source_message_id       bigint not null,   -- the ad message, copied to channels
  preview                 text,
  channels_requested      integer not null check (channels_requested > 0),
  channels_delivered      integer not null default 0,
  price_per_channel       integer not null check (price_per_channel > 0),
  total_cost              integer not null,
  refunded                integer not null default 0,
  status                  text not null default 'delivering' check (status in ('delivering', 'done')),
  created_at              timestamptz not null default now(),
  finished_at             timestamptz
);

create index if not exists ad_campaigns_advertiser_idx on public.ad_campaigns (advertiser_telegram_id, created_at desc);

create table if not exists public.ad_deliveries (
  id                  bigserial primary key,
  campaign_id         bigint not null references public.ad_campaigns (id) on delete cascade,
  chat_id             bigint not null,
  channel_message_id  bigint,
  owner_telegram_id   bigint,
  owner_reward        integer not null default 0,
  created_at          timestamptz not null default now(),
  unique (campaign_id, chat_id)
);

create index if not exists ad_deliveries_owner_idx on public.ad_deliveries (owner_telegram_id);

-- Pay for a campaign from the advertiser's balance. Returns the campaign id.
create or replace function public.create_ad_campaign(
  p_advertiser bigint, p_source_chat bigint, p_source_message bigint,
  p_preview text, p_count integer, p_price integer
) returns bigint
language plpgsql
as $$
declare
  v_cost integer := p_count * p_price;
  v_id bigint;
begin
  if p_count <= 0 or p_price <= 0 then raise exception 'BAD_AMOUNT'; end if;

  update public.telegram_users
    set balance_stars = balance_stars - v_cost
    where telegram_id = p_advertiser and balance_stars >= v_cost;
  if not found then raise exception 'INSUFFICIENT_BALANCE'; end if;

  insert into public.ad_campaigns
    (advertiser_telegram_id, source_chat_id, source_message_id, preview, channels_requested, price_per_channel, total_cost)
    values (p_advertiser, p_source_chat, p_source_message, p_preview, p_count, p_price, v_cost)
    returning id into v_id;
  return v_id;
end;
$$;

-- Record one posted ad and pay the channel owner. Returns false if already recorded or full.
create or replace function public.record_ad_delivery(
  p_campaign bigint, p_chat bigint, p_message bigint, p_owner bigint, p_reward integer
) returns boolean
language plpgsql
as $$
declare
  v_campaign public.ad_campaigns%rowtype;
begin
  select * into v_campaign from public.ad_campaigns where id = p_campaign for update;
  if not found or v_campaign.status <> 'delivering'
     or v_campaign.channels_delivered >= v_campaign.channels_requested then
    return false;
  end if;

  insert into public.ad_deliveries (campaign_id, chat_id, channel_message_id, owner_telegram_id, owner_reward)
    values (p_campaign, p_chat, p_message, p_owner, case when p_owner is null then 0 else p_reward end)
    on conflict (campaign_id, chat_id) do nothing;
  if not found then return false; end if;

  update public.ad_campaigns set channels_delivered = channels_delivered + 1 where id = p_campaign;
  update public.tg_channels set last_ad_at = now() where chat_id = p_chat;
  if p_owner is not null and p_reward > 0 then
    update public.telegram_users set balance_stars = balance_stars + p_reward where telegram_id = p_owner;
  end if;
  return true;
end;
$$;

-- Close a campaign and refund channels that couldn't be posted to. Returns the refund. Idempotent.
create or replace function public.finish_ad_campaign(p_campaign bigint) returns integer
language plpgsql
as $$
declare
  v_campaign public.ad_campaigns%rowtype;
  v_refund integer;
begin
  select * into v_campaign from public.ad_campaigns where id = p_campaign for update;
  if not found or v_campaign.status = 'done' then return 0; end if;

  v_refund := (v_campaign.channels_requested - v_campaign.channels_delivered) * v_campaign.price_per_channel;
  update public.ad_campaigns
    set status = 'done', refunded = v_refund, finished_at = now()
    where id = p_campaign;
  if v_refund > 0 then
    update public.telegram_users set balance_stars = balance_stars + v_refund
      where telegram_id = v_campaign.advertiser_telegram_id;
  end if;
  return v_refund;
end;
$$;

alter table public.bot_sessions enable row level security;
alter table public.ad_campaigns enable row level security;
alter table public.ad_deliveries enable row level security;

grant usage on schema public to service_role;
grant select, insert, update, delete on table public.bot_sessions to service_role;
grant select, insert, update, delete on table public.ad_campaigns to service_role;
grant select, insert, update, delete on table public.ad_deliveries to service_role;
grant usage, select on sequence public.ad_campaigns_id_seq to service_role;
grant usage, select on sequence public.ad_deliveries_id_seq to service_role;

revoke execute on function public.create_ad_campaign(bigint, bigint, bigint, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.record_ad_delivery(bigint, bigint, bigint, bigint, integer) from public, anon, authenticated;
revoke execute on function public.finish_ad_campaign(bigint) from public, anon, authenticated;
grant execute on function public.create_ad_campaign(bigint, bigint, bigint, text, integer, integer) to service_role;
grant execute on function public.record_ad_delivery(bigint, bigint, bigint, bigint, integer) to service_role;
grant execute on function public.finish_ad_campaign(bigint) to service_role;

notify pgrst, 'reload schema';
