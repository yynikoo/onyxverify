/**
 * Runs once when a server instance starts. On Vercel production deployments it points
 * the bot's webhook and "Site" menu button at this deployment, so no manual
 * `npm run bot:setup` is needed. Preview deployments are skipped so they can't take
 * over the production bot.
 *
 * The sync is awaited (with a timeout): Vercel may freeze a function as soon as it has
 * responded, so un-awaited work can silently never finish.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.VERCEL_ENV !== "production") return;
  if (!process.env.TELEGRAM_BOT_TOKEN) {
    console.warn("[bot] TELEGRAM_BOT_TOKEN is not set; skipping bot setup");
    return;
  }

  const { syncBotConfig } = await import("./bot/sync");
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("timed out after 8s")), 8000),
  );
  try {
    const r = await Promise.race([syncBotConfig({ webhook: true }), timeout]);
    console.log(
      `[bot] @${r.username} ready: ${r.changed.length ? `updated ${r.changed.join(", ")}` : "already up to date"} → ${r.webhookUrl}`,
    );
  } catch (err) {
    console.error("[bot] automatic setup failed", err);
  }
}
