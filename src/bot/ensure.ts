import { syncBotConfig } from "./sync";

let lastAttempt = 0;
let synced = false;
const RETRY_MS = 5 * 60 * 1000;

/**
 * Keep the bot's webhook / menu button / commands pointed at this production deployment.
 * Runs at most once per server instance (retrying failures every 5 minutes) and is meant to be
 * called from next/server `after()`, so it never delays a page or a login.
 * Preview deployments are skipped so they can't take over the production bot.
 */
export async function ensureBotSynced(): Promise<void> {
  if (synced || process.env.VERCEL_ENV !== "production" || !process.env.TELEGRAM_BOT_TOKEN) return;
  if (Date.now() - lastAttempt < RETRY_MS) return;
  lastAttempt = Date.now();
  try {
    const r = await syncBotConfig({ webhook: true });
    synced = true;
    if (r.changed.length) console.log(`[bot] @${r.username}: updated ${r.changed.join(", ")} → ${r.webhookUrl}`);
  } catch (err) {
    console.error("[bot] automatic setup failed", err);
  }
}
