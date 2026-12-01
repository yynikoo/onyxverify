import { randomUUID } from "node:crypto";
import { Api, GrammyError, InlineKeyboard } from "grammy";
import { friendlyDbError } from "./channels";
import { env } from "./env";
import { supabaseAdmin } from "./supabase-admin";

/** What an advertiser pays per channel, and what the channel owner earns per post. */
export const AD_PRICE_PER_CHANNEL = 2;
export const AD_OWNER_REWARD = 1;

export interface AdCampaign {
  id: number;
  preview: string | null;
  channels_requested: number;
  channels_delivered: number;
  total_cost: number;
  refunded: number;
  status: "delivering" | "done";
  created_at: string;
}

interface EligibleChannel {
  chat_id: number;
  owner_telegram_id: number | null;
  title: string;
}

/** Channels that accept ads right now: opted in, bot is an admin that can post. */
function eligibleQuery(excludeOwnerId: number) {
  return supabaseAdmin()
    .from("tg_channels")
    .select("chat_id, owner_telegram_id, title", { count: "exact" })
    .eq("ads_enabled", true)
    .eq("can_post", true)
    .eq("bot_status", "administrator")
    .or(`owner_telegram_id.is.null,owner_telegram_id.neq.${excludeOwnerId}`);
}

/** How many channels an advertiser can buy right now (their own channels don't count). */
export async function countAvailableAdChannels(advertiserId: number): Promise<number> {
  const { count, error } = await eligibleQuery(advertiserId).limit(1);
  if (error) throw new Error(`Failed to count ad channels: ${error.message}`);
  return count ?? 0;
}

/** Channels that waited longest since their last ad come first. */
async function pickAdChannels(advertiserId: number, limit: number): Promise<EligibleChannel[]> {
  const { data, error } = await eligibleQuery(advertiserId)
    .order("last_ad_at", { ascending: true, nullsFirst: true })
    .limit(limit);
  if (error) throw new Error(`Failed to pick ad channels: ${error.message}`);
  return (data as EligibleChannel[]) ?? [];
}

export interface AdDraftPayload {
  sourceChatId: number;
  sourceMessageId: number;
  preview: string;
  count: number;
}

/**
 * Record a pending Stars payment for an ad (purpose "ad"). Returns the invoice payload and the
 * price; the bot then sends the Telegram Stars invoice for it.
 */
export async function createAdPayment(advertiserId: number, draft: AdDraftPayload): Promise<{ payload: string; amount: number }> {
  const amount = draft.count * AD_PRICE_PER_CHANNEL;
  const payload = randomUUID();
  const { error } = await supabaseAdmin()
    .from("star_payments")
    .insert({
      telegram_id: advertiserId,
      amount,
      invoice_payload: payload,
      purpose: "ad",
      ad_draft: { ...draft, preview: draft.preview.slice(0, 200) },
    });
  if (error) throw new Error(`Failed to create ad payment: ${error.message}`);
  return { payload, amount };
}

/** Telegram confirmed an ad payment: create its campaign (idempotent). Returns the campaign id. */
export async function payAdWithStars(args: {
  payload: string;
  chargeId: string;
  telegramId: number;
  amount: number;
}): Promise<number | null> {
  const { data, error } = await supabaseAdmin().rpc("pay_ad_with_stars", {
    p_payload: args.payload,
    p_charge_id: args.chargeId,
    p_telegram_id: args.telegramId,
    p_amount: args.amount,
    p_price: AD_PRICE_PER_CHANNEL,
  });
  if (error) throw new Error(`Failed to record ad payment: ${error.message}`);
  return data === null ? null : Number(data);
}

/** Pay for a campaign from the balance (kept for admin/legacy use). Throws a friendly error (e.g. not enough Stars). */
export async function createAdCampaign(args: {
  advertiserId: number;
  sourceChatId: number;
  sourceMessageId: number;
  preview: string;
  count: number;
}): Promise<number> {
  const { data, error } = await supabaseAdmin().rpc("create_ad_campaign", {
    p_advertiser: args.advertiserId,
    p_source_chat: args.sourceChatId,
    p_source_message: args.sourceMessageId,
    p_preview: args.preview.slice(0, 200),
    p_count: args.count,
    p_price: AD_PRICE_PER_CHANNEL,
  });
  if (error) throw new Error(friendlyDbError(error.message));
  return Number(data);
}

/** Telegram errors meaning the bot can no longer post in that channel. */
function lostAccess(err: unknown): boolean {
  if (!(err instanceof GrammyError)) return false;
  return (
    err.error_code === 403 ||
    /chat not found|not enough rights|need administrator rights|CHAT_WRITE_FORBIDDEN|CHANNEL_PRIVATE|bot was kicked/i.test(
      err.description,
    )
  );
}

async function markChannelGone(chatId: number): Promise<void> {
  await supabaseAdmin()
    .from("tg_channels")
    .update({ bot_status: "left", can_post: false, updated_at: new Date().toISOString() })
    .eq("chat_id", chatId);
}

/**
 * Post a paid campaign: copy the advertiser's message into eligible channels, paying each
 * owner, skipping channels the bot lost access to, then refund whatever couldn't be placed.
 */
export async function deliverAdCampaign(
  campaignId: number,
): Promise<{ delivered: number; refunded: number; refundedViaTelegram: boolean }> {
  const db = supabaseAdmin();
  const { data: campaign, error } = await db.from("ad_campaigns").select("*").eq("id", campaignId).single();
  if (error || !campaign) throw new Error(`Campaign ${campaignId} not found`);

  const api = new Api(env.telegramBotToken);
  let delivered = campaign.channels_delivered as number;
  const needed = campaign.channels_requested as number;
  // Ask for spare candidates so failures can be replaced.
  const candidates = await pickAdChannels(campaign.advertiser_telegram_id, needed * 2 + 5);
  // Channel titles each owner earned in during this ad, for one summary message per owner.
  const earned = new Map<number, string[]>();

  for (const channel of candidates) {
    if (delivered >= needed) break;
    try {
      const sent = await api.copyMessage(channel.chat_id, campaign.source_chat_id, campaign.source_message_id);
      const { data: ok, error: recErr } = await db.rpc("record_ad_delivery", {
        p_campaign: campaignId,
        p_chat: channel.chat_id,
        p_message: sent.message_id,
        p_owner: channel.owner_telegram_id,
        p_reward: AD_OWNER_REWARD,
      });
      if (recErr) console.error("[ads] failed to record delivery", campaignId, channel.chat_id, recErr);
      if (ok === true) {
        delivered++;
        if (channel.owner_telegram_id) {
          const list = earned.get(channel.owner_telegram_id) ?? [];
          list.push(channel.title);
          earned.set(channel.owner_telegram_id, list);
        }
      }
    } catch (err) {
      if (lostAccess(err)) await markChannelGone(channel.chat_id);
      console.warn("[ads] could not post to", channel.chat_id, err instanceof Error ? err.message : err);
    }
    await new Promise((r) => setTimeout(r, 60)); // stay well under Telegram's rate limits
  }

  // Tell each channel owner what they earned (one message per owner for this ad).
  await Promise.allSettled(
    [...earned].map(([ownerId, titles]) => {
      const stars = titles.length * AD_OWNER_REWARD;
      const where = titles.length === 1 ? `"${titles[0]}"` : `${titles.length} of your channels`;
      return api.sendMessage(
        ownerId,
        `📣 An ad was posted in ${where}. +${stars} Star${stars === 1 ? "" : "s"} added to your OnyxVerify balance.`,
        { reply_markup: new InlineKeyboard().webApp("Open", `${env.siteUrl}#ads`) },
      );
    }),
  );

  // Paid with Stars and nothing could be posted: refund the Stars through Telegram.
  // (Telegram only refunds whole payments, so a partial shortfall goes to the balance instead.)
  let refundedViaTelegram = false;
  if (delivered === 0 && campaign.paid_with === "stars" && campaign.star_payment_id) {
    const { data: payment } = await db
      .from("star_payments")
      .select("telegram_payment_charge_id")
      .eq("id", campaign.star_payment_id)
      .maybeSingle();
    if (payment?.telegram_payment_charge_id) {
      try {
        await api.refundStarPayment(campaign.advertiser_telegram_id, payment.telegram_payment_charge_id);
        await db.from("star_payments").update({ status: "refunded" }).eq("id", campaign.star_payment_id);
        refundedViaTelegram = true;
      } catch (err) {
        console.error("[ads] Stars refund failed, refunding to balance instead", campaignId, err);
      }
    }
  }

  const { data: refund, error: finErr } = await db.rpc("finish_ad_campaign", {
    p_campaign: campaignId,
    p_to_balance: !refundedViaTelegram,
  });
  if (finErr) throw new Error(`Failed to finish campaign: ${finErr.message}`);
  return { delivered, refunded: Number(refund ?? 0), refundedViaTelegram };
}

export async function listCampaigns(advertiserId: number, limit = 10): Promise<AdCampaign[]> {
  const { data, error } = await supabaseAdmin()
    .from("ad_campaigns")
    .select("id, preview, channels_requested, channels_delivered, total_cost, refunded, status, created_at")
    .eq("advertiser_telegram_id", advertiserId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Failed to load ads: ${error.message}`);
  return (data as AdCampaign[]) ?? [];
}

/** Total Stars an owner has earned from ads, and ads posted per channel. */
export async function getAdEarnings(ownerId: number): Promise<{ total: number; perChannel: Record<number, number> }> {
  const { data, error } = await supabaseAdmin()
    .from("ad_deliveries")
    .select("chat_id, owner_reward")
    .eq("owner_telegram_id", ownerId);
  if (error) throw new Error(`Failed to load ad earnings: ${error.message}`);
  const perChannel: Record<number, number> = {};
  let total = 0;
  for (const row of (data as { chat_id: number; owner_reward: number }[]) ?? []) {
    total += row.owner_reward;
    perChannel[row.chat_id] = (perChannel[row.chat_id] ?? 0) + 1;
  }
  return { total, perChannel };
}

const ADS_INTENT_MS = 30 * 60 * 1000;

/** The user tapped "Add ads channel": the next channel they add the bot to gets ads switched on. */
export async function markAdsIntent(userId: number): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("telegram_users")
    .update({ ads_intent_at: new Date().toISOString() })
    .eq("telegram_id", userId);
  if (error) throw new Error(error.message);
}

/** True (and cleared) if the user started "Add ads channel" in the last 30 minutes. */
export async function consumeAdsIntent(userId: number): Promise<boolean> {
  const db = supabaseAdmin();
  const { data, error } = await db.from("telegram_users").select("ads_intent_at").eq("telegram_id", userId).maybeSingle();
  if (error || !data?.ads_intent_at) return false;
  if (Date.now() - new Date(data.ads_intent_at).getTime() > ADS_INTENT_MS) return false;
  await db.from("telegram_users").update({ ads_intent_at: null }).eq("telegram_id", userId);
  return true;
}

export async function hasAdsIntent(userId: number): Promise<boolean> {
  const { data } = await supabaseAdmin().from("telegram_users").select("ads_intent_at").eq("telegram_id", userId).maybeSingle();
  return !!data?.ads_intent_at && Date.now() - new Date(data.ads_intent_at).getTime() <= ADS_INTENT_MS;
}

export async function enableAdsForChannel(chatId: number): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("tg_channels")
    .update({ ads_enabled: true, updated_at: new Date().toISOString() })
    .eq("chat_id", chatId);
  if (error) throw new Error(error.message);
}

/** Owner turns ads on/off for their channel. Turning on needs the bot's "Post messages" right. */
export async function setAdsEnabled(ownerId: number, chatId: number, enabled: boolean): Promise<void> {
  const db = supabaseAdmin();
  const { data: channel, error } = await db
    .from("tg_channels")
    .select("owner_telegram_id, can_post, bot_status")
    .eq("chat_id", chatId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!channel || channel.owner_telegram_id !== ownerId) throw new Error("Only the channel's owner can change this.");
  if (enabled && (channel.bot_status !== "administrator" || !channel.can_post)) {
    throw new Error('Give the bot the "Post messages" admin right in this channel first.');
  }
  const { error: updErr } = await db
    .from("tg_channels")
    .update({ ads_enabled: enabled, updated_at: new Date().toISOString() })
    .eq("chat_id", chatId);
  if (updErr) throw new Error(updErr.message);
}
