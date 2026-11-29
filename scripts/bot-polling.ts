/**
 * Run the bot with long polling (local development, or a VPS / Docker host
 * instead of the webhook). Long polling and a webhook cannot be active at once,
 * so this removes any registered webhook first.
 *
 *   npm run bot:polling
 */
import "./load-env";
import { createBot } from "../src/bot/bot";

async function main() {
  const bot = createBot();
  await bot.api.deleteWebhook();
  const stop = () => bot.stop();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  await bot.start({
    onStart: (me) => console.log(`[bot] @${me.username} is running with long polling`),
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
