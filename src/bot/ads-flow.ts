import { InlineKeyboard, type Bot, type Context } from "grammy";
import type { Message } from "grammy/types";
import {
  AD_PRICE_PER_CHANNEL,
  countAvailableAdChannels,
  createAdPayment,
  deliverAdCampaign,
  payAdWithStars,
} from "../lib/ads";
import { clearSession, getSession, setSession } from "../lib/bot-sessions";
import { env } from "../lib/env";
import { STARS_CURRENCY } from "../lib/payments";
import { runInBackground } from "./background";

/**
 * "Buy ads" conversation, paid with real Telegram Stars:
 *   /ad (or the site's Buy ads button) → send the ad message → pick 1..max channels →
 *   the bot sends a Stars invoice → paying it posts the ad.
 * State is stored in bot_sessions because the bot runs serverless.
 */

interface AdDraft {
  messageId?: number;
  preview?: string;
  count?: number;
}

const STATE_MESSAGE = "ad_message";
const STATE_COUNT = "ad_count";
const STATE_INVOICE = "ad_invoice";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function previewOf(msg: Message): string | null {
  if (msg.text) return msg.text;
  if (msg.photo || msg.video || msg.animation || msg.document) return msg.caption ? msg.caption : "[media]";
  return null; // stickers, polls, service messages etc. aren't accepted as ads
}

function countKeyboard(max: number): InlineKeyboard {
  const options = [...new Set([1, 5, 10, 25, max].filter((n) => n >= 1 && n <= max))].sort((a, b) => a - b);
  const kb = new InlineKeyboard();
  options.forEach((n, i) => {
    kb.text(n === max && options.length > 1 ? `${n} (max)` : String(n), `ad:count:${n}`);
    if (i % 3 === 2) kb.row();
  });
  return kb.row().text("Cancel", "ad:cancel");
}

export async function startAdFlow(ctx: Context): Promise<void> {
  if (!ctx.from) return;
  const max = await countAvailableAdChannels(ctx.from.id);
  if (max === 0) {
    await clearSession(ctx.from.id);
    await ctx.reply("No channels are accepting ads right now. Please try again later.");
    return;
  }
  await setSession(ctx.from.id, STATE_MESSAGE, {});
  await ctx.reply(
    `📣 Buy ads\n\nPrice: ${AD_PRICE_PER_CHANNEL} Telegram Stars per channel\nAvailable channels: ${max}\n\n` +
      "Send me your ad message now (text, or a photo/video with a caption). It will be posted exactly as you send it.\n\nSend /cancel to stop.",
  );
}

async function askCount(ctx: Context, draft: AdDraft): Promise<void> {
  const max = await countAvailableAdChannels(ctx.from!.id);
  if (max === 0) {
    await clearSession(ctx.from!.id);
    await ctx.reply("No channels are accepting ads right now. Please try again later.");
    return;
  }
  await setSession(ctx.from!.id, STATE_COUNT, draft);
  await ctx.reply(`How many channels should show your ad? Send a number from 1 to ${max}.`, {
    reply_markup: countKeyboard(max),
  });
}

/** Write out the price and send the Telegram Stars invoice for it. */
async function sendAdInvoice(ctx: Context, draft: AdDraft): Promise<void> {
  const userId = ctx.from!.id;
  const count = draft.count!;
  const { payload, amount } = await createAdPayment(userId, {
    sourceChatId: ctx.chat!.id,
    sourceMessageId: draft.messageId!,
    preview: draft.preview ?? "",
    count,
  });
  await setSession(userId, STATE_INVOICE, draft);

  await ctx.reply(
    `Your ad: ${plural(count, "channel")} × ${AD_PRICE_PER_CHANNEL} Stars = ${amount} Stars.\n` +
      "Pay with Telegram Stars below and your ad will be posted right away.",
    { reply_markup: new InlineKeyboard().text("Change number", "ad:recount").text("Cancel", "ad:cancel") },
  );
  await ctx.replyWithInvoice(
    `Ad in ${plural(count, "channel")}`,
    `Your ad posted in ${plural(count, "channel")} (${AD_PRICE_PER_CHANNEL} Stars each).`,
    payload,
    STARS_CURRENCY,
    [{ label: `Ad × ${count}`, amount }],
  );
}

/**
 * Telegram is about to charge for an ad: only allow it if enough channels are still available.
 * Returns an error message to show the user, or null if it's fine.
 */
export async function checkAdCheckout(userId: number, count: number): Promise<string | null> {
  const max = await countAvailableAdChannels(userId);
  if (count > max) {
    return max === 0
      ? "No channels are accepting ads right now."
      : `Only ${plural(max, "channel")} available now. Send /ad to start again.`;
  }
  return null;
}

/** Telegram charged the Stars for an ad: create the campaign and post it. */
export async function handleAdPayment(
  ctx: Context,
  payment: { invoice_payload: string; telegram_payment_charge_id: string; total_amount: number },
): Promise<void> {
  const userId = ctx.from!.id;
  const campaignId = await payAdWithStars({
    payload: payment.invoice_payload,
    chargeId: payment.telegram_payment_charge_id,
    telegramId: userId,
    amount: payment.total_amount,
  });
  await clearSession(userId).catch(() => {});
  if (campaignId === null) return;

  await ctx.reply(`✅ Paid ${payment.total_amount} Stars. Posting your ad…`);
  const chatId = ctx.chat!.id;
  const api = ctx.api;
  runInBackground(async () => {
    const result = await deliverAdCampaign(campaignId);
    let refundNote = "";
    if (result.refundedViaTelegram) refundNote = `\nYour ${result.refunded} Stars were refunded to your Telegram account.`;
    else if (result.refunded > 0)
      refundNote = `\n${result.refunded} Stars for channels that couldn't take it were added to your OnyxVerify balance.`;
    await api.sendMessage(chatId, `📣 Your ad was posted in ${plural(result.delivered, "channel")}.${refundNote}`, {
      reply_markup: new InlineKeyboard().webApp("Site", `${env.siteUrl}#ads`),
    });
  });
}

export function registerAdFlow(bot: Bot): void {
  bot.command(["ad", "ads"], (ctx) => startAdFlow(ctx));

  bot.command("cancel", async (ctx) => {
    if (!ctx.from) return;
    await clearSession(ctx.from.id);
    await ctx.reply("Cancelled.");
  });

  bot.callbackQuery(/^ad:(.+)$/, async (ctx) => {
    const userId = ctx.from.id;
    const action = ctx.match[1];
    const session = await getSession<AdDraft>(userId);

    if (action === "cancel") {
      await clearSession(userId);
      await ctx.answerCallbackQuery("Cancelled");
      await ctx.editMessageText("Cancelled.").catch(() => {});
      return;
    }

    if (!session || !session.state.startsWith("ad_") || !session.data.messageId) {
      await ctx.answerCallbackQuery({ text: "This ad draft expired. Send /ad to start again.", show_alert: true });
      return;
    }

    if (action === "recount") {
      await ctx.answerCallbackQuery();
      await askCount(ctx, { messageId: session.data.messageId, preview: session.data.preview });
      return;
    }

    if (action.startsWith("count:")) {
      const count = Number(action.slice("count:".length));
      const max = await countAvailableAdChannels(userId);
      if (!Number.isInteger(count) || count < 1 || count > max) {
        await ctx.answerCallbackQuery({ text: `Choose 1–${max}`, show_alert: true });
        return;
      }
      await ctx.answerCallbackQuery();
      await sendAdInvoice(ctx, { ...session.data, count });
      return;
    }

    await ctx.answerCallbackQuery();
  });

  // Answers during the conversation: the ad itself, then the number of channels.
  bot.on("message", async (ctx, next) => {
    if (ctx.chat.type !== "private" || !ctx.from) return next();
    const session = await getSession<AdDraft>(ctx.from.id);
    if (!session || !session.state.startsWith("ad_")) return next();

    if (session.state === STATE_MESSAGE) {
      const preview = previewOf(ctx.message);
      if (!preview) {
        await ctx.reply("Please send text, or a photo/video with a caption. Send /cancel to stop.");
        return;
      }
      await askCount(ctx, { messageId: ctx.message.message_id, preview });
      return;
    }

    if (session.state === STATE_COUNT || session.state === STATE_INVOICE) {
      const max = await countAvailableAdChannels(ctx.from.id);
      const count = Number((ctx.message.text ?? "").trim());
      if (!Number.isInteger(count) || count < 1 || count > max) {
        await ctx.reply(`Send a number from 1 to ${max}.`, { reply_markup: countKeyboard(max) });
        return;
      }
      await sendAdInvoice(ctx, { ...session.data, count });
      return;
    }

    return next();
  });
}
