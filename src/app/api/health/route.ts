import { NextResponse } from "next/server";
import { Api } from "grammy";
import { syncBotConfig } from "@/bot/sync";
import { env, supabaseUrlNeedsFixing } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ENV_VARS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "TELEGRAM_BOT_TOKEN",
  "NEXT_PUBLIC_TELEGRAM_BOT_USERNAME",
  "SESSION_SECRET",
  "NEXT_PUBLIC_SITE_URL",
] as const;

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** A web page instead of JSON means the Supabase URL points at a website, not the API. */
function cleanDbError(text: string): string {
  if (/<!doctype html|<html/i.test(text)) {
    return "Got a web page instead of the database API: NEXT_PUBLIC_SUPABASE_URL is wrong (use https://<ref>.supabase.co).";
  }
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}

/** Check each piece the Stars top-up flow needs (migration 0002 and its grants). */
async function checkPayments(): Promise<Record<string, unknown>> {
  const db = supabaseAdmin();
  const result: Record<string, unknown> = {};

  const balance = await db.from("telegram_users").select("balance_stars").limit(1);
  result.balanceColumn = balance.error ? { error: cleanDbError(balance.error.message) } : "ok";

  const table = await db.from("star_payments").select("status");
  if (table.error) {
    result.paymentsTable = { error: cleanDbError(table.error.message) };
  } else {
    const rows = (table.data ?? []) as { status: string }[];
    result.paymentsTable = "ok";
    result.pending = rows.filter((r) => r.status === "pending").length;
    result.paid = rows.filter((r) => r.status === "paid").length;
  }

  // Calling the credit function with a payload that can't exist should fail with "Unknown invoice payload".
  const rpc = await db.rpc("credit_star_payment", {
    p_payload: "health-check-nonexistent",
    p_charge_id: "health-check",
    p_telegram_id: 0,
    p_amount: 1,
  });
  result.creditFunction = rpc.error?.message.includes("Unknown invoice payload")
    ? "ok"
    : { error: cleanDbError(rpc.error?.message ?? "unexpected success") };

  const channels = await db.from("tg_channels").select("chat_id").limit(1);
  result.channelsTable = channels.error ? { error: cleanDbError(channels.error.message) } : "ok";
  const adminFn = await db.rpc("admin_adjust_balance", { p_user: 0, p_delta: 0, p_admin: 0 });
  result.adminFunctions = adminFn.error?.message.includes("USER_NOT_FOUND")
    ? "ok"
    : { error: cleanDbError(adminFn.error?.message ?? "unexpected success") };

  const adsCols = await db.from("tg_channels").select("ads_enabled, can_post").limit(1);
  const starsAds = await db.from("star_payments").select("purpose, ad_draft").limit(1);
  const starsAdsFn = await db.rpc("pay_ad_with_stars", {
    p_payload: "health-check-nonexistent", p_charge_id: "x", p_telegram_id: 0, p_amount: 1, p_price: 2,
  });
  result.adsPaidWithStars = starsAds.error
    ? { error: cleanDbError(starsAds.error.message) }
    : starsAdsFn.error?.message.includes("Unknown invoice payload")
      ? "ok"
      : { error: cleanDbError(starsAdsFn.error?.message ?? "unexpected success") };
  const subsCol = await db.from("tg_channels").select("tier_expires_at, tier_reminded_at").limit(1);
  const subsTable = await db.from("badge_subscriptions").select("id").limit(1);
  const subsError = subsCol.error ?? subsTable.error;
  result.badgeSubscriptions = subsError ? { error: cleanDbError(subsError.message) } : "ok";
  const intentCol = await db.from("telegram_users").select("ads_intent_at").limit(1);
  result.adsChannelIntent = intentCol.error ? { error: cleanDbError(intentCol.error.message) } : "ok";
  const adsTable = await db.from("ad_campaigns").select("id").limit(1);
  const sessions = await db.from("bot_sessions").select("telegram_id").limit(1);
  const adsError = adsCols.error ?? adsTable.error ?? sessions.error;
  result.ads = adsError ? { error: cleanDbError(adsError.message) } : "ok";

  try {
    const { transactions } = await new Api(env.telegramBotToken).getStarTransactions({ limit: 100 });
    result.telegramStarTransactions = transactions.length;
  } catch (err) {
    result.telegramStarTransactions = { error: message(err) };
  }

  return result;
}

/** Totals only (no names or IDs): helps see whether ads were posted and owners paid. */
async function adStats(): Promise<Record<string, unknown>> {
  try {
    const db = supabaseAdmin();
    const [campaigns, deliveries, channels] = await Promise.all([
      db.from("ad_campaigns").select("status, channels_requested, channels_delivered, refunded, paid_with"),
      db.from("ad_deliveries").select("owner_telegram_id, owner_reward"),
      db.from("tg_channels").select("owner_telegram_id, bot_status, can_post, ads_enabled"),
    ]);
    const err = campaigns.error ?? deliveries.error ?? channels.error;
    if (err) return { error: cleanDbError(err.message) };
    const c = (campaigns.data ?? []) as { status: string; channels_requested: number; channels_delivered: number; refunded: number; paid_with: string }[];
    const d = (deliveries.data ?? []) as { owner_telegram_id: number | null; owner_reward: number }[];
    const ch = (channels.data ?? []) as { owner_telegram_id: number | null; bot_status: string | null; can_post: boolean; ads_enabled: boolean }[];
    return {
      campaigns: c.length,
      stillPosting: c.filter((x) => x.status === "delivering").length,
      channelsRequested: c.reduce((s, x) => s + x.channels_requested, 0),
      channelsPosted: c.reduce((s, x) => s + x.channels_delivered, 0),
      starsRefunded: c.reduce((s, x) => s + x.refunded, 0),
      deliveries: d.length,
      deliveriesWithoutOwner: d.filter((x) => x.owner_telegram_id === null).length,
      starsPaidToOwners: d.reduce((s, x) => s + x.owner_reward, 0),
      channels: {
        total: ch.length,
        botIsAdmin: ch.filter((x) => x.bot_status === "administrator").length,
        canPost: ch.filter((x) => x.can_post).length,
        adsOn: ch.filter((x) => x.ads_enabled).length,
        eligibleForAds: ch.filter((x) => x.ads_enabled && x.can_post && x.bot_status === "administrator").length,
        ownerUnknown: ch.filter((x) => x.owner_telegram_id === null).length,
      },
    };
  } catch (err) {
    return { error: cleanDbError(message(err)) };
  }
}

/**
 * GET /api/health: setup diagnostics. Reports only whether each variable is set
 * (never its value), and re-syncs the bot webhook/menu button if they drifted.
 */
export async function GET() {
  const report: Record<string, unknown> = {
    vercelEnv: process.env.VERCEL_ENV ?? null,
    envSet: Object.fromEntries(ENV_VARS.map((name) => [name, Boolean(process.env[name])])),
  };

  try {
    report.siteUrl = env.siteUrl;
  } catch (err) {
    report.siteUrl = { error: message(err) };
  }

  try {
    const sync = await syncBotConfig({ webhook: true });
    const info = await new Api(env.telegramBotToken).getWebhookInfo();
    const expectedUsername = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.replace(/^@/, "");
    report.bot = {
      username: sync.username,
      usernameMatchesEnv: sync.username?.toLowerCase() === expectedUsername?.toLowerCase(),
      updatedNow: sync.changed,
      webhookUrl: info.url,
      pendingUpdates: info.pending_update_count,
      lastError: info.last_error_message ?? null,
      lastErrorAt: info.last_error_date ? new Date(info.last_error_date * 1000).toISOString() : null,
    };
  } catch (err) {
    report.bot = { error: message(err) };
  }

  report.supabaseUrl = supabaseUrlNeedsFixing()
    ? { warning: "NEXT_PUBLIC_SUPABASE_URL is not the project API URL; auto-corrected. Set it to https://<ref>.supabase.co", using: env.supabaseUrl }
    : "ok";

  try {
    const { count, error } = await supabaseAdmin()
      .from("telegram_users")
      .select("telegram_id", { count: "exact" })
      .limit(1);
    report.database = error
      ? { error: cleanDbError(error.message) }
      : count === null
        ? { error: "Unexpected reply from Supabase (no row count). Check NEXT_PUBLIC_SUPABASE_URL." }
        : { ok: true, users: count };
  } catch (err) {
    report.database = { error: cleanDbError(message(err)) };
  }

  report.payments = await checkPayments();
  report.adStats = await adStats();

  return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
}
