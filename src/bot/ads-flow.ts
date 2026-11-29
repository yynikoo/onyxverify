import { InlineKeyboard, type Bot, type Context } from "grammy";
import type { Message } from "grammy/types";
import {
  AD_PRICE_PER_CHANNEL,
  countAvailableAdChannels,
  createAdCampaign,
  deliverAdCampaign,
} from "../lib/ads";
import { clearSession, getSession, setSession } from "../lib/bot-sessions";
import { env } from "../lib/env";
import { createTopUpInvoice } from "../lib/payments";
import { getUserByTelegramId } from "../lib/users";
import { runInBackground } from "./background";

/**
 * "Buy ads" conversation:
 *   /ad (or the site's Buy ads button) → send the ad message → pick 1..max channels → pay → posted.
 * State is stored in bot_sessions because the bot runs serverless.
 */

interface AdDraft {
  messageId?: number;
  preview?: string;
  count?: number;
}

const STATE_MESSAGE = "ad_message";
const STATE_COUNT = "ad_count";
const STATE_CONFIRM = "ad_confirm";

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
    `📣 Buy ads\n\nPrice: ${AD_PRICE_PER_CHANNEL} Stars per channel\nAvailable channels: ${max}\n\n` +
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

async function showConfirm(ctx: Context, draft: AdDraft): Promise<void> {
  const userId = ctx.from!.id;
  const count = draft.count!;
  const cost = count * AD_PRICE_PER_CHANNEL;
  const balance = (await getUserByTelegramId(userId))?.balance_stars ?? 0;
  await setSession(userId, STATE_CONFIRM, draft);

  const kb = new InlineKeyboard();
  if (balance >= cost) kb.text(`Pay ${cost} Stars`, "ad:pay");
  else kb.text(`Top up ${cost - balance} Stars`, "ad:topup");
  kb.row().text("Change number", "ad:recount").text("Cancel", "ad:cancel");

  await ctx.reply(
    `Your ad: ${count} channel${count === 1 ? "" : "s"} × ${AD_PRICE_PER_CHANNEL} Stars = ${cost} Stars\n` +
      `Your balance: ${balance} Stars` +
      (balance < cost ? `\n\nYou need ${cost - balance} more Stars.` : ""),
    { reply_markup: kb },
  );
}

/** After a Stars top-up lands, pick the ad purchase back up where the user left it. */
export async function resumeAdFlowAfterPayment(ctx: Context): Promise<void> {
  if (!ctx.from) return;
  const session = await getSession<AdDraft>(ctx.from.id);
  if (session?.state === STATE_CONFIRM && session.data.count) await showConfirm(ctx, session.data);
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

    if (!session || !session.state.startsWith("ad_")) {
      await ctx.answerCallbackQuery({ text: "This ad draft expired. Send /ad to start again.", show_alert: true });
      return;
    }

    if (action.startsWith("count:") || action === "recount") {
      if (action === "recount") {
        await ctx.answerCallbackQuery();
        await askCount(ctx, { messageId: session.data.messageId, preview: session.data.preview });
        return;
      }
      const count = Number(action.slice("count:".length));
      const max = await countAvailableAdChannels(userId);
      if (!Number.isInteger(count) || count < 1 || count > max) {
        await ctx.answerCallbackQuery({ text: `Choose 1–${max}`, show_alert: true });
        return;
      }
      await ctx.answerCallbackQuery();
      await showConfirm(ctx, { ...session.data, count });
      return;
    }

    if (action === "topup" && session.state === STATE_CONFIRM && session.data.count) {
      const cost = session.data.count * AD_PRICE_PER_CHANNEL;
      const balance = (await getUserByTelegramId(userId))?.balance_stars ?? 0;
      const shortfall = Math.max(1, cost - balance);
      const link = await createTopUpInvoice(userId, shortfall);
      await ctx.answerCallbackQuery();
      await ctx.reply(`Top up ${shortfall} Stars. Your ad purchase continues right after payment.`, {
        reply_markup: new InlineKeyboard().url(`Pay ${shortfall} Stars`, link),
      });
      return;
    }

    if (action === "pay" && session.state === STATE_CONFIRM && session.data.count && session.data.messageId) {
      const { count, messageId, preview } = session.data;
      const max = await countAvailableAdChannels(userId);
      if (count > max) {
        await ctx.answerCallbackQuery();
        await ctx.reply(`Only ${max} channel${max === 1 ? " is" : "s are"} available now.`);
        await askCount(ctx, { messageId, preview });
        return;
      }
      let campaignId: number;
      try {
        campaignId = await createAdCampaign({
          advertiserId: userId,
          sourceChatId: ctx.chat!.id,
          sourceMessageId: messageId,
          preview: preview ?? "",
          count,
        });
      } catch (err) {
        await ctx.answerCallbackQuery({ text: (err as Error).message, show_alert: true });
        return;
      }
      await clearSession(userId);
      await ctx.answerCallbackQuery("Paid");
      await ctx.editMessageText(`✅ Paid ${count * AD_PRICE_PER_CHANNEL} Stars. Posting your ad to ${count} channel${count === 1 ? "" : "s"}…`).catch(() => {});

      const chatId = ctx.chat!.id;
      const api = ctx.api;
      runInBackground(async () => {
        const result = await deliverAdCampaign(campaignId);
        await api.sendMessage(
          chatId,
          `📣 Your ad was posted in ${result.delivered} channel${result.delivered === 1 ? "" : "s"}.` +
            (result.refunded > 0 ? `\n${result.refunded} Stars were refunded for channels that couldn't take it.` : ""),
          { reply_markup: new InlineKeyboard().webApp("Site", `${env.siteUrl}#ads`) },
        );
      });
      return;
    }

    await ctx.answerCallbackQuery();
  });

  // Text answers during the conversation: the ad itself, then the number of channels.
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

    if (session.state === STATE_COUNT || session.state === STATE_CONFIRM) {
      const max = await countAvailableAdChannels(ctx.from.id);
      const count = Number((ctx.message.text ?? "").trim());
      if (!Number.isInteger(count) || count < 1 || count > max) {
        await ctx.reply(`Send a number from 1 to ${max}.`, { reply_markup: countKeyboard(max) });
        return;
      }
      await showConfirm(ctx, { ...session.data, count });
      return;
    }

    return next();
  });
}
