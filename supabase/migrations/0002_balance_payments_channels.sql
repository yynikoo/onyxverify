-- Star balance, Star payments and the channel list for the Mini App.

alter table public.telegram_users
  add column if not exists balance_stars bigint not null default 0 check (balance_stars >= 0);

-- One row per invoice. Created as 'pending' when the user taps Top up,
-- set to 'paid' by the bot when Telegram confirms the payment.
create table if not exists public.star_payments (
  id                          uuid primary key default gen_random_uuid(),
  telegram_id                 bigint not null references public.telegram_users (telegram_id) on delete cascade,
  amount                      integer not null check (amount > 0),
  status                      text not null default 'pending' check (status in ('pending', 'paid', 'refunded')),
  invoice_payload             text not null unique,
  telegram_payment_charge_id  text unique,
  created_at                  timestamptz not null default now(),
  paid_at                     timestamptz
);

create index if not exists star_payments_user_idx on public.star_payments (telegram_id, created_at desc);

-- Mark a payment paid and credit the balance in one transaction.
-- Idempotent: a charge already applied returns false and changes nothing.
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
  if v_payment.status <> 'pending' then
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

-- Channels shown in the Channels tab. Manage rows in the Supabase Table Editor.
create table if not exists public.channels (
  id           bigserial primary key,
  title        text not null,
  username     text,
  url          text,
  description  text,
  sort_order   integer not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);

alter table public.star_payments enable row level security;
alter table public.channels enable row level security;

grant usage on schema public to service_role;
grant select, insert, update, delete on table public.star_payments to service_role;
grant select, insert, update, delete on table public.channels to service_role;
grant usage, select on sequence public.channels_id_seq to service_role;
revoke execute on function public.credit_star_payment(text, text, bigint, integer) from public, anon, authenticated;
grant execute on function public.credit_star_payment(text, text, bigint, integer) to service_role;

notify pgrst, 'reload schema';
