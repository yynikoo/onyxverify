# OnyxVerify

Companion website for the OnyxVerify Telegram bot. Users sign in with Telegram and see their
Telegram profile and verification status. The bot replies with a **Site** button that opens the site.

## Architecture

```
Telegram ──► /api/telegram/webhook ──► grammY bot (src/bot/bot.ts) ──┐
                                                                     ├─► Supabase: public.telegram_users
Browser / Mini App ──► /api/auth/telegram (verify signature) ────────┘
        ▲                       │
        └── signed HTTP-only session cookie (SESSION_SECRET)
```

- **Next.js (App Router)** serves the site and API routes. One deployment (e.g. Vercel) hosts both the
  site and the bot via webhook. To run the bot on a VPS/Docker instead, use `npm run bot:polling`.
- **Login**
  - In a regular browser: Telegram Login Widget → server checks the hash with `SHA256(TELEGRAM_BOT_TOKEN)`.
  - Inside Telegram (Mini App, opened from the bot's **Site** button): `Telegram.WebApp.initData` is sent
    automatically → server checks it with `HMAC_SHA256("WebAppData", TELEGRAM_BOT_TOKEN)`.
  - Logins older than 24 h are rejected. On success the user is upserted into Supabase and an HS256 JWT
    is set as the `onyx_session` HTTP-only cookie (30 days).
- **Supabase** is accessed only on the server with the service role key. RLS is enabled with no policies,
  so the public anon key can't read the table.
- **Verification status** is `telegram_users.is_verified` / `verified_at`. Logging in never changes it; set it
  from your verification flow or the Supabase dashboard.

## Bot commands

| Command   | Behaviour                                                            |
| --------- | -------------------------------------------------------------------- |
| `/start`  | Saves the user, replies with an inline **Site** button               |
| `/site`   | Replies with the **Site** button                                     |
| `/status` | Shows verified / not verified, with the **Site** button              |

In private chats **Site** is a Mini App button (auto-login). In groups it's a plain URL button, because
Telegram only allows Mini App inline buttons in private chats. `npm run bot:setup` also sets the chat
menu button to **Site**.

## Setup

1. `npm install`
2. `cp .env.example .env.local` and fill in every value (see comments in the file).
3. Create the table: `npm run db:migrate` (uses `DATABASE_URL`), or paste
   `supabase/migrations/0001_telegram_users.sql` into the Supabase SQL editor.
4. In **@BotFather**: `/setdomain` → your site's domain (required for the Login Widget).
5. Deploy the site with the same environment variables. `NEXT_PUBLIC_SITE_URL` must be the public `https://` URL.
6. Configure the bot:
   - **Vercel production:** automatic. After serving a page, the site points the webhook, commands and the
     "Site" menu button at its production domain (`src/bot/ensure.ts`, once per server instance). Preview deployments are skipped.
   - **Other hosts:** `npm run bot:setup`, or `npm run bot:setup -- --polling` and then `npm run bot:polling`.
7. Optional, so tapping the bot opens the site straight away: in @BotFather → your bot → **Bot Settings →
   Configure Mini App → Enable Mini App**, and enter the same URL. The bot's profile then shows an **Open**
   button, and `https://t.me/<bot>?startapp` opens the site directly in Telegram.

## Local development

```bash
npm run dev           # site at http://localhost:3000
npm run bot:polling   # bot via long polling (removes any webhook)
npm test              # signature verification tests
npm run typecheck
```

The Login Widget only works on the domain set with `/setdomain`. To test login locally, expose the dev
server through an https tunnel and use that domain.

## Security notes

- All secrets come from environment variables. `.env` and `.env.local` are git-ignored.
- `SUPABASE_SERVICE_ROLE_KEY`, `TELEGRAM_BOT_TOKEN`, `SESSION_SECRET` and `DATABASE_URL` are server-only.
  Never prefix them with `NEXT_PUBLIC_`.
- The webhook rejects requests without the `X-Telegram-Bot-Api-Secret-Token` header set by `bot:setup`.
