import { NextResponse } from "next/server";
import { Api } from "grammy";
import { syncBotConfig } from "@/bot/sync";
import { env } from "@/lib/env";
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

  try {
    const { count, error } = await supabaseAdmin()
      .from("telegram_users")
      .select("telegram_id", { count: "exact", head: true });
    report.database = error ? { error: error.message } : { ok: true, users: count };
  } catch (err) {
    report.database = { error: message(err) };
  }

  return NextResponse.json(report, { headers: { "Cache-Control": "no-store" } });
}
