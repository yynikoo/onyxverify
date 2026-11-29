import { createHmac } from "node:crypto";
import { Bot, InlineKeyboard, type Context } from "grammy";
import { env } from "../lib/env";
import { getUserByTelegramId, upsertTelegramUser } from "../lib/users";

export const BOT_COMMANDS = [
  { command: "start", description: "Start OnyxVerify" },
  { command: "site", description: "Open the OnyxVerify website" },
  { command: "status", description: "Show your verification status" },
];

/**
 * "Site" button. In private chats it is a Mini App (web_app) button, so the site
 * receives signed initData and logs the user in automatically. Telegram only allows
 * web_app inline buttons in private chats, so groups get a plain URL button.
 */
export function siteKeyboard(ctx: Context): InlineKeyboard {
  const url = env.siteUrl;
  return ctx.chat?.type === "private"
    ? new InlineKeyboard().webApp("Site", url)
    : new InlineKeyboard().url("Site", url);
}

/** Secret Telegram sends in X-Telegram-Bot-Api-Secret-Token with every webhook update. */
export function webhookSecret(): string {
  const explicit = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (explicit) return explicit;
  return createHmac("sha256", env.sessionSecret).update("telegram-webhook").digest("hex");
}

async function rememberUser(ctx: Context): Promise<void> {
  if (!ctx.from || ctx.from.is_bot) return;
  try {
    await upsertTelegramUser({
      id: ctx.from.id,
      username: ctx.from.username,
      first_name: ctx.from.first_name,
      last_name: ctx.from.last_name,
      language_code: ctx.from.language_code,
    });
  } catch (err) {
    // A database problem must not stop the bot from answering.
    console.error("[bot] failed to save user", err);
  }
}

export function createBot(): Bot {
  const bot = new Bot(env.telegramBotToken);

  bot.command("start", async (ctx) => {
    await rememberUser(ctx);
    const name = ctx.from?.first_name ?? "there";
    await ctx.reply(
      `Hi ${name}! This is OnyxVerify.\n\nTap "Site" to open the website, where you can see your Telegram profile and verification status.`,
      { reply_markup: siteKeyboard(ctx) },
    );
  });

  bot.command("site", async (ctx) => {
    await ctx.reply("Open the OnyxVerify website:", { reply_markup: siteKeyboard(ctx) });
  });

  bot.command("status", async (ctx) => {
    if (!ctx.from) return;
    await rememberUser(ctx);
    let verified = false;
    try {
      verified = (await getUserByTelegramId(ctx.from.id))?.is_verified ?? false;
    } catch (err) {
      console.error("[bot] failed to load status", err);
      await ctx.reply("Sorry, I couldn't check your status right now. Please try again later.");
      return;
    }
    await ctx.reply(verified ? "✅ You are verified." : "⏳ You are not verified yet.", {
      reply_markup: siteKeyboard(ctx),
    });
  });

  bot.catch((err) => {
    console.error("[bot] unhandled error", err.error);
  });

  return bot;
}
