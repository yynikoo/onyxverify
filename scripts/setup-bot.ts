/**
 * One-time bot configuration against the Telegram Bot API:
 *  - registers the command list
 *  - sets the chat menu button to a "Site" Mini App button
 *  - registers the webhook at <NEXT_PUBLIC_SITE_URL>/api/telegram/webhook
 *
 *   npm run bot:setup              # webhook mode (site hosts the bot)
 *   npm run bot:setup -- --polling # skip the webhook; use `npm run bot:polling`
 */
import "./load-env";
import { Api } from "grammy";
import { BOT_COMMANDS, webhookSecret } from "../src/bot/bot";
import { env } from "../src/lib/env";

async function main() {
  const polling = process.argv.includes("--polling");
  const api = new Api(env.telegramBotToken);
  const me = await api.getMe();
  console.log(`Configuring @${me.username}`);

  await api.setMyCommands(BOT_COMMANDS);
  console.log("✓ commands set");

  await api.setChatMenuButton({
    menu_button: { type: "web_app", text: "Site", web_app: { url: env.siteUrl } },
  });
  console.log(`✓ menu button "Site" → ${env.siteUrl}`);

  if (polling) {
    await api.deleteWebhook();
    console.log("✓ webhook removed (run `npm run bot:polling`)");
  } else {
    const url = `${env.siteUrl}/api/telegram/webhook`;
    await api.setWebhook(url, {
      secret_token: webhookSecret(),
      allowed_updates: ["message", "callback_query"],
      drop_pending_updates: false,
    });
    console.log(`✓ webhook → ${url}`);
  }

  if (me.username?.toLowerCase() !== env.telegramBotUsername.toLowerCase()) {
    console.warn(
      `! NEXT_PUBLIC_TELEGRAM_BOT_USERNAME (${env.telegramBotUsername}) does not match the token's bot (@${me.username})`,
    );
  }
  console.log(`\nReminder: in @BotFather, run /setdomain for @${me.username} with ${new URL(env.siteUrl).host}`);
  console.log("so the Telegram Login Widget works on the site.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
