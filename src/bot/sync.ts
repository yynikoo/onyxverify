import { Api } from "grammy";
import { env } from "../lib/env";
import { ALLOWED_UPDATES, BOT_COMMANDS, webhookSecret } from "./bot";

export interface SyncResult {
  username?: string;
  siteUrl: string;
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
  const webhookUrl = opts.webhook ? `${siteUrl}/api/telegram/webhook` : undefined;
  const changed: string[] = [];

  const [me, info, menu, commands] = await Promise.all([
    api.getMe(),
    api.getWebhookInfo(),
    api.getChatMenuButton(),
    api.getMyCommands(),
  ]);

  const writes: Promise<unknown>[] = [];

  const currentUpdates = new Set(info.allowed_updates ?? []);
  const updatesMatch =
    currentUpdates.size === ALLOWED_UPDATES.length && ALLOWED_UPDATES.every((u) => currentUpdates.has(u));
  if (webhookUrl && (opts.force || info.url !== webhookUrl || !updatesMatch)) {
    writes.push(
      api.setWebhook(webhookUrl, {
        secret_token: webhookSecret(),
        allowed_updates: [...ALLOWED_UPDATES],
      }),
    );
    changed.push("webhook");
  }

  // Telegram may store the URL with a trailing slash, so compare without it.
  const sameUrl = (a: string) => a.replace(/\/+$/, "") === siteUrl.replace(/\/+$/, "");
  if (opts.force || menu.type !== "web_app" || !sameUrl(menu.web_app.url) || menu.text !== "Site") {
    writes.push(
      api.setChatMenuButton({ menu_button: { type: "web_app", text: "Site", web_app: { url: siteUrl } } }),
    );
    changed.push("menu button");
  }

  const sameCommands =
    commands.length === BOT_COMMANDS.length &&
    BOT_COMMANDS.every((c, i) => commands[i]?.command === c.command && commands[i]?.description === c.description);
  if (opts.force || !sameCommands) {
    writes.push(api.setMyCommands(BOT_COMMANDS));
    changed.push("commands");
  }

  await Promise.all(writes);
  return { username: me.username, siteUrl, webhookUrl, changed };
}
