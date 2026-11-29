import { createHmac } from "node:crypto";
import { Bot, InlineKeyboard, type Context } from "grammy";
import { env } from "../lib/env";
import { consumeAdsIntent, enableAdsForChannel, hasAdsIntent } from "../lib/ads";
import { registerChannel } from "../lib/channels";
import { creditPayment, getPaymentByPayload, STARS_CURRENCY } from "../lib/payments";
import { getUserByTelegramId, upsertTelegramUser } from "../lib/users";
import { checkAdCheckout, handleAdPayment, registerAdFlow, startAdFlow } from "./ads-flow";

export const BOT_COMMANDS = [
  { command: "start", description: "Start OnyxVerify" },
  { command: "site", description: "Open the OnyxVerify website" },
  { command: "ad", description: "Buy an ad in channels" },
  { command: "status", description: "Show your verification status" },
  { command: "balance", description: "Show your Stars balance" },
  { command: "paysupport", description: "Help with payments" },
];

/** Updates the webhook must receive; pre_checkout_query is required for Stars payments. */
export const ALLOWED_UPDATES = ["message", "callback_query", "pre_checkout_query", "my_chat_member"] as const;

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
    if (ctx.match === "ad") {
      // Deep link from the site's "Buy ads" button: t.me/<bot>?start=ad
      await startAdFlow(ctx);
      return;
    }
    const name = ctx.from?.first_name ?? "there";
    await ctx.reply(
      `Hi ${name}! This is OnyxVerify.\n\nAdd me to your channel as an admin, then tap "Site" to get a verification badge for it.`,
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

  bot.command("balance", async (ctx) => {
    if (!ctx.from) return;
    await rememberUser(ctx);
    try {
      const balance = (await getUserByTelegramId(ctx.from.id))?.balance_stars ?? 0;
      await ctx.reply(`Your balance: ${balance} Stars`, { reply_markup: siteKeyboard(ctx) });
    } catch (err) {
      console.error("[bot] failed to load balance", err);
      await ctx.reply("Sorry, I couldn't load your balance right now. Please try again later.");
    }
  });

  // Telegram requires bots that sell digital goods for Stars to answer /paysupport.
  bot.command("paysupport", async (ctx) => {
    await ctx.reply(
      "Payment problem? Reply here with what happened (amount and date) and we'll look into it. " +
        "Stars top-ups go to your OnyxVerify balance and can be refunded on request.",
    );
  });

  // Telegram asks the bot to approve every payment before charging the user (must answer within 10 s).
  bot.on("pre_checkout_query", async (ctx) => {
    const query = ctx.preCheckoutQuery;
    try {
      const payment = await getPaymentByPayload(query.invoice_payload);
      const valid =
        payment !== null &&
        payment.status === "pending" &&
        payment.telegram_id === query.from.id &&
        payment.amount === query.total_amount &&
        query.currency === STARS_CURRENCY;
      if (valid && payment.purpose === "ad") {
        // Don't take Stars for more channels than can show the ad right now.
        const problem = await checkAdCheckout(query.from.id, payment.ad_draft?.count ?? 0);
        if (problem) await ctx.answerPreCheckoutQuery(false, { error_message: problem });
        else await ctx.answerPreCheckoutQuery(true);
      } else if (valid) {
        await ctx.answerPreCheckoutQuery(true);
      } else {
        await ctx.answerPreCheckoutQuery(false, {
          error_message: "This invoice is no longer valid. Please start a new top-up from the site.",
        });
      }
    } catch (err) {
      console.error("[bot] pre-checkout failed", err);
      await ctx.answerPreCheckoutQuery(false, { error_message: "Payments are temporarily unavailable." });
    }
  });

  // Telegram confirms the charge: credit the balance (idempotent on the payload).
  bot.on("message:successful_payment", async (ctx) => {
    const payment = ctx.message.successful_payment;
    if (payment.currency !== STARS_CURRENCY || !ctx.from) return;
    try {
      const record = await getPaymentByPayload(payment.invoice_payload);
      if (record?.purpose === "ad") {
        await handleAdPayment(ctx, payment);
        return;
      }
      const credited = await creditPayment({
        payload: payment.invoice_payload,
        chargeId: payment.telegram_payment_charge_id,
        telegramId: ctx.from.id,
        amount: payment.total_amount,
      });
      const balance = (await getUserByTelegramId(ctx.from.id))?.balance_stars ?? 0;
      await ctx.reply(
        credited
          ? `✅ Added ${payment.total_amount} Stars to your balance. New balance: ${balance} Stars`
          : `This payment was already added. Balance: ${balance} Stars`,
        { reply_markup: siteKeyboard(ctx) },
      );
    } catch (err) {
      // Telegram already charged the user, so log loudly; the charge id allows a manual fix or refund.
      console.error("[bot] FAILED TO CREDIT PAID STARS", payment.telegram_payment_charge_id, err);
      await ctx.reply("Payment received, but something went wrong on our side. Please contact /paysupport.");
    }
  });

  // The bot was added to / removed from a channel: save it under the channel's creator.
  bot.on("my_chat_member", async (ctx) => {
    const chat = ctx.myChatMember.chat;
    if (chat.type !== "channel") return;
    const member = ctx.myChatMember.new_chat_member;
    const status = member.status;
    const canPost = member.status === "administrator" ? member.can_post_messages === true : false;
    const wasAdmin = ctx.myChatMember.old_chat_member.status === "administrator";
    try {
      const channel = await registerChannel(chat, status, canPost);
      const ownerId = channel.owner_telegram_id;
      if (status !== "administrator" || !ownerId) return;
      const tell = (text: string, tab: string) =>
        ctx.api
          .sendMessage(ownerId, text, { reply_markup: new InlineKeyboard().webApp("Site", `${env.siteUrl}#${tab}`) })
          .catch(() => {}); // owner may not have started the bot

      // Added with "Add ads channel" (within the last 30 min): switch ads on.
      if (await hasAdsIntent(ownerId)) {
        if (canPost) {
          await consumeAdsIntent(ownerId);
          await enableAdsForChannel(chat.id);
          await tell(`📣 "${channel.title}" now shows ads. You earn 1 Star for every ad posted there.`, "ads");
        } else if (!wasAdmin) {
          // Keep the intent: ads switch on as soon as the right is granted.
          await tell(
            `"${channel.title}" was added, but the bot can't post there yet. Give it the "Post messages" admin right to start showing ads.`,
            "ads",
          );
        }
        return;
      }

      // Message the owner only when the bot is first added, not on every rights change.
      if (!wasAdmin) {
        await tell(`✅ "${channel.title}" was added to OnyxVerify.\nOpen the site → Buy to get a verification badge.`, "buy");
      }
    } catch (err) {
      console.error("[bot] failed to register channel", chat.id, err);
    }
  });

  // After the payment and channel handlers, so its message handler doesn't intercept them.
  registerAdFlow(bot);

  bot.catch((err) => {
    console.error("[bot] unhandled error", err.error);
  });

  return bot;
}
