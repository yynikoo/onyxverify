/**
 * Runs once when a server instance starts. On Vercel production deployments it points
 * the bot's webhook and "Site" menu button at this deployment, so no manual
 * `npm run bot:setup` is needed. Preview deployments are skipped so they can't take
 * over the production bot.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.VERCEL_ENV !== "production") return;
  if (!process.env.TELEGRAM_BOT_TOKEN) {
    console.warn("[bot] TELEGRAM_BOT_TOKEN is not set; skipping bot setup");
    return;
  }

  const { syncBotConfig } = await import("./bot/sync");
  syncBotConfig({ webhook: true })
    .then((r) => {
      if (r.changed.length) console.log(`[bot] @${r.username}: updated ${r.changed.join(", ")} → ${r.webhookUrl}`);
    })
    .catch((err) => console.error("[bot] automatic setup failed", err));
}
