-- "Add ads channel": remember that the user is about to add the bot to a channel for ads,
-- so the bot can switch ads on for it automatically (Telegram doesn't say which button was used).
alter table public.telegram_users
  add column if not exists ads_intent_at timestamptz;

notify pgrst, 'reload schema';
