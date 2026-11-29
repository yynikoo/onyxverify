-- Ads are paid directly with Telegram Stars (an invoice), not from the in-app balance.

alter table public.star_payments
  add column if not exists purpose text not null default 'topup',
  add column if not exists ad_draft jsonb;

do $$ begin
  alter table public.star_payments add constraint star_payments_purpose_check check (purpose in ('topup', 'ad'));
exception when duplicate_object then null; end $$;

alter table public.ad_campaigns
  add column if not exists paid_with text not null default 'balance',
  add column if not exists star_payment_id uuid references public.star_payments (id);

create unique index if not exists ad_campaigns_star_payment_idx
  on public.ad_campaigns (star_payment_id) where star_payment_id is not null;

-- Top-up crediting must never credit an ad payment to the balance.
create or replace function public.credit_star_payment(
  p_payload text,
  p_charge_id text,
  p_telegram_id bigint,
  p_amount integer
) returns boolean
language plpgsql
as $$
declare
  v_payment public.star_payments%rowtype;
begin
  select * into v_payment from public.star_payments
    where invoice_payload = p_payload
    for update;

  if not found then
    raise exception 'Unknown invoice payload %', p_payload;
  end if;
  if v_payment.purpose <> 'topup' or v_payment.status <> 'pending' then
    return false;
  end if;
  if v_payment.telegram_id <> p_telegram_id or v_payment.amount <> p_amount then
    raise exception 'Payment % does not match its invoice', p_payload;
  end if;

  update public.star_payments
    set status = 'paid', telegram_payment_charge_id = p_charge_id, paid_at = now()
    where id = v_payment.id;

  update public.telegram_users
    set balance_stars = balance_stars + p_amount
    where telegram_id = p_telegram_id;

  return true;
end;
$$;

-- Mark an ad invoice paid and create its campaign. Idempotent: a payment already processed
-- returns its existing campaign id (or null if it never produced one).
create or replace function public.pay_ad_with_stars(
  p_payload text, p_charge_id text, p_telegram_id bigint, p_amount integer, p_price integer
) returns bigint
language plpgsql
as $$
declare
  v_payment public.star_payments%rowtype;
  v_count integer;
  v_id bigint;
begin
  select * into v_payment from public.star_payments where invoice_payload = p_payload for update;
  if not found then raise exception 'Unknown invoice payload %', p_payload; end if;
  if v_payment.purpose <> 'ad' then raise exception 'Payment % is not an ad payment', p_payload; end if;

  if v_payment.status <> 'pending' then
    select id into v_id from public.ad_campaigns where star_payment_id = v_payment.id;
    return v_id;
  end if;
  if v_payment.telegram_id <> p_telegram_id or v_payment.amount <> p_amount then
    raise exception 'Payment % does not match its invoice', p_payload;
  end if;

  v_count := (v_payment.ad_draft ->> 'count')::integer;
  update public.star_payments
    set status = 'paid', telegram_payment_charge_id = p_charge_id, paid_at = now()
    where id = v_payment.id;

  insert into public.ad_campaigns
    (advertiser_telegram_id, source_chat_id, source_message_id, preview, channels_requested,
     price_per_channel, total_cost, paid_with, star_payment_id)
    values (
      p_telegram_id,
      (v_payment.ad_draft ->> 'sourceChatId')::bigint,
      (v_payment.ad_draft ->> 'sourceMessageId')::bigint,
      v_payment.ad_draft ->> 'preview',
      v_count, p_price, p_amount, 'stars', v_payment.id
    )
    returning id into v_id;
  return v_id;
end;
$$;

-- Finish a campaign. p_to_balance = false when the Stars were already refunded through Telegram.
create or replace function public.finish_ad_campaign(p_campaign bigint, p_to_balance boolean default true)
returns integer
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
  if v_refund > 0 and p_to_balance then
    update public.telegram_users set balance_stars = balance_stars + v_refund
      where telegram_id = v_campaign.advertiser_telegram_id;
  end if;
  return v_refund;
end;
$$;

drop function if exists public.finish_ad_campaign(bigint);

revoke execute on function public.pay_ad_with_stars(text, text, bigint, integer, integer) from public, anon, authenticated;
revoke execute on function public.finish_ad_campaign(bigint, boolean) from public, anon, authenticated;
grant execute on function public.pay_ad_with_stars(text, text, bigint, integer, integer) to service_role;
grant execute on function public.finish_ad_campaign(bigint, boolean) to service_role;
grant execute on function public.credit_star_payment(text, text, bigint, integer) to service_role;

notify pgrst, 'reload schema';
