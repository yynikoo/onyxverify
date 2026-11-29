/**
 * Manual bot configuration. On Vercel production this runs automatically
 * (src/instrumentation.ts); use this script for other hosts or to force an update.
 *
 *   npm run bot:setup              # webhook mode (site hosts the bot)
 *   npm run bot:setup -- --polling # no webhook; run `npm run bot:polling`
 */
import "./load-env";
import { Api } from "grammy";
import { syncBotConfig } from "../src/bot/sync";
import { env } from "../src/lib/env";

async function main() {
  const polling = process.argv.includes("--polling");
  const result = await syncBotConfig({ webhook: !polling, force: true });
  console.log(`✓ @${result.username}: ${result.changed.join(", ")}`);
  if (result.webhookUrl) console.log(`  webhook → ${result.webhookUrl}`);

  if (polling) {
    await new Api(env.telegramBotToken).deleteWebhook();
    console.log("✓ webhook removed (run `npm run bot:polling`)");
  }

  if (result.username?.toLowerCase() !== env.telegramBotUsername.toLowerCase()) {
    console.warn(
      `! NEXT_PUBLIC_TELEGRAM_BOT_USERNAME (${env.telegramBotUsername}) does not match the token's bot (@${result.username})`,
    );
  }
  console.log(`\nReminder: in @BotFather, /setdomain for @${result.username} → ${new URL(env.siteUrl).host}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
