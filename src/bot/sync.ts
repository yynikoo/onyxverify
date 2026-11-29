import { Api } from "grammy";
import { env } from "../lib/env";
import { BOT_COMMANDS, webhookSecret } from "./bot";

export interface SyncResult {
  username?: string;
  webhookUrl?: string;
  changed: string[];
}

/**
 * Make Telegram's bot config match this deployment: the webhook, the command list
 * and the "Site" menu button (which opens the site inside Telegram as a Mini App).
 * Only calls the write methods when something differs, so it is safe to run on every cold start.
 */
export async function syncBotConfig(opts: { webhook: boolean; force?: boolean }): Promise<SyncResult> {
  const api = new Api(env.telegramBotToken);
  const siteUrl = env.siteUrl;
  const changed: string[] = [];
  const me = await api.getMe();

  let webhookUrl: string | undefined;
  if (opts.webhook) {
    webhookUrl = `${siteUrl}/api/telegram/webhook`;
    const info = await api.getWebhookInfo();
    if (opts.force || info.url !== webhookUrl) {
      await api.setWebhook(webhookUrl, {
        secret_token: webhookSecret(),
        allowed_updates: ["message", "callback_query"],
      });
      changed.push("webhook");
    }
  }

  const menu = await api.getChatMenuButton();
  if (opts.force || menu.type !== "web_app" || menu.web_app.url !== siteUrl || menu.text !== "Site") {
    await api.setChatMenuButton({
      menu_button: { type: "web_app", text: "Site", web_app: { url: siteUrl } },
    });
    changed.push("menu button");
  }

  const commands = await api.getMyCommands();
  const same =
    commands.length === BOT_COMMANDS.length &&
    BOT_COMMANDS.every((c, i) => commands[i]?.command === c.command && commands[i]?.description === c.description);
  if (opts.force || !same) {
    await api.setMyCommands(BOT_COMMANDS);
    changed.push("commands");
  }

  return { username: me.username, webhookUrl, changed };
}
