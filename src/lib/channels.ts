import { Api } from "grammy";
import type { Chat, User } from "grammy/types";
import { env } from "./env";
import { supabaseAdmin } from "./supabase-admin";
import { isPlanMonths, isTierId, planPrice, type TierId } from "./tiers";
import { upsertTelegramUser } from "./users";

export interface OwnedChannel {
  chat_id: number;
  username: string | null;
  title: string;
  owner_telegram_id: number | null;
  bot_status: string | null;
  tier: TierId | null;
  tier_updated_at: string | null;
  /** When the badge subscription ends; null = permanent (admin-given) or no badge. */
  tier_expires_at: string | null;
  created_at: string;
  ads_enabled: boolean;
  can_post: boolean;
}

export interface ChannelHistoryItem {
  id: number;
  tier: TierId | null;
  price_stars: number;
  source: "purchase" | "admin_grant" | "admin_revoke" | "expired";
  months: number | null;
  expires_at: string | null;
  created_at: string;
}

export class ChannelError extends Error {}

const ERROR_MESSAGES: Record<string, string> = {
  CHANNEL_NOT_FOUND: "Channel not found. Add the bot to the channel first.",
  NOT_OWNER: "Only the channel's owner can buy a badge for it.",
  NOT_AN_UPGRADE: "This channel has a higher badge right now. Pick the same badge to renew it, or a higher one.",
  PERMANENT_BADGE: "This channel has a permanent badge from OnyxVerify, so there's nothing to buy.",
  INSUFFICIENT_BALANCE: "Not enough Stars. Top up your balance first.",
  BAD_TIER: "Unknown badge.",
  BAD_AMOUNT: "Invalid amount.",
  USER_NOT_FOUND: "User not found.",
  SUBSCRIPTION_NOT_FOUND: "No active subscription with this ID (it may have ended).",
};

/** Turn a "CODE" raised in SQL into a friendly message. */
export function friendlyDbError(message: string): string {
  const code = Object.keys(ERROR_MESSAGES).find((c) => message.includes(c));
  return code ? ERROR_MESSAGES[code] : message;
}

function normalizeUsername(username: string | null | undefined): string | null {
  const clean = username?.replace(/^@/, "").trim().toLowerCase();
  return clean ? clean : null;
}

/** Public page for a channel: /channel/<username>, or /channel/<chat id> for private channels. */
export function channelPath(channel: Pick<OwnedChannel, "username" | "chat_id">): string {
  return `/channel/${channel.username ?? channel.chat_id}`;
}

export function channelPageUrl(channel: Pick<OwnedChannel, "username" | "chat_id">): string {
  return `${env.siteUrl}${channelPath(channel)}`;
}

/** Find the channel's creator; null if Telegram won't tell us (e.g. the bot isn't an admin). */
async function findCreator(api: Api, chatId: number): Promise<User | null> {
  try {
    const admins = await api.getChatAdministrators(chatId);
    return admins.find((a) => a.status === "creator")?.user ?? null;
  } catch {
    return null;
  }
}

/**
 * Save a channel the bot was added to (or whose status changed), with its creator as owner.
 * Called from the bot's my_chat_member handler.
 */
export async function registerChannel(
  chat: Chat.ChannelChat,
  botStatus: string,
  canPost?: boolean,
): Promise<OwnedChannel> {
  const api = new Api(env.telegramBotToken);
  const creator = botStatus === "administrator" ? await findCreator(api, chat.id) : null;
  if (creator && !creator.is_bot) {
    await upsertTelegramUser({
      id: creator.id,
      username: creator.username,
      first_name: creator.first_name,
      last_name: creator.last_name,
      language_code: creator.language_code,
    });
  }

  const row: Record<string, unknown> = {
    chat_id: chat.id,
    username: normalizeUsername(chat.username),
    title: chat.title,
    bot_status: botStatus,
    updated_at: new Date().toISOString(),
  };
  if (creator) row.owner_telegram_id = creator.id;
  if (canPost !== undefined) row.can_post = canPost;
  // Removed from the channel: it drops out of the owner's list and the ads pool.
  if (botStatus === "left" || botStatus === "kicked") row.can_post = false;

  const { data, error } = await supabaseAdmin()
    .from("tg_channels")
    .upsert(row, { onConflict: "chat_id" })
    .select()
    .single();
  if (error) throw new Error(`Failed to save channel: ${error.message}`);
  return data as OwnedChannel;
}

export interface ExpiredBadge {
  expired_chat_id: number;
  expired_owner_id: number | null;
  expired_title: string;
  expired_tier: TierId;
}

/**
 * Remove badges whose subscription ended (logged in the history). Called before reading channels
 * so the site is right even between the daily reminder runs. Returns what just expired.
 */
export async function expireBadges(): Promise<ExpiredBadge[]> {
  const { data, error } = await supabaseAdmin().rpc("expire_channel_tiers");
  if (error) {
    console.error("[channels] expire failed", error.message);
    return [];
  }
  const expired = (data as ExpiredBadge[]) ?? [];
  // Tell the owners (whichever request noticed the expiry first). Lazy import avoids a cycle.
  if (expired.length > 0) {
    const { notifyExpired } = await import("./subscriptions");
    await notifyExpired(expired).catch((err) => console.error("[channels] expiry notice failed", err));
  }
  return expired;
}

export async function listOwnedChannels(ownerId: number): Promise<OwnedChannel[]> {
  await expireBadges();
  const { data, error } = await supabaseAdmin()
    .from("tg_channels")
    .select("*")
    .eq("owner_telegram_id", ownerId)
    .eq("bot_status", "administrator") // channels the bot was removed from (or deleted) disappear
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Failed to load channels: ${error.message}`);
  return (data as OwnedChannel[]) ?? [];
}

/** Look up by username (case-insensitive, optional @) or numeric chat id. */
export async function getChannelBySlug(slug: string): Promise<OwnedChannel | null> {
  await expireBadges();
  const clean = decodeURIComponent(slug).trim();
  const query = supabaseAdmin().from("tg_channels").select("*");
  const { data, error } = /^-?\d+$/.test(clean)
    ? await query.eq("chat_id", Number(clean)).maybeSingle()
    : await query.eq("username", normalizeUsername(clean) ?? "").maybeSingle();
  if (error) throw new Error(`Failed to load channel: ${error.message}`);
  return (data as OwnedChannel | null) ?? null;
}

export async function getChannelHistory(chatId: number): Promise<ChannelHistoryItem[]> {
  const { data, error } = await supabaseAdmin()
    .from("channel_purchases")
    .select("id, tier, price_stars, source, months, expires_at, created_at")
    .eq("chat_id", chatId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(`Failed to load channel history: ${error.message}`);
  return (data as ChannelHistoryItem[]) ?? [];
}

/** Owner buys a badge from their Stars balance. Returns the new balance. */
export async function buyChannelTier(
  buyerId: number,
  chatId: number,
  tierId: string,
  months: unknown,
): Promise<{ balance: number; subscriptionId: string }> {
  if (!isTierId(tierId) || !isPlanMonths(months)) throw new ChannelError(ERROR_MESSAGES.BAD_TIER);
  const { data, error } = await supabaseAdmin().rpc("buy_channel_tier", {
    p_buyer: buyerId,
    p_chat_id: chatId,
    p_tier: tierId,
    p_months: months,
    p_price: planPrice(tierId, months), // price always computed on the server
  });
  if (error) throw new ChannelError(friendlyDbError(error.message));
  const result = data as { balance: number; id: string };
  return { balance: Number(result.balance), subscriptionId: result.id };
}

/**
 * Admin lookup: a known channel from the database, or a public channel fetched from Telegram
 * (saved so it can get a badge and a page even if the bot isn't in it).
 */
export async function findOrFetchChannel(input: string): Promise<OwnedChannel | null> {
  const existing = await getChannelBySlug(input);
  if (existing) return existing;

  const username = normalizeUsername(input);
  if (!username || /^-?\d+$/.test(username)) return null;
  const api = new Api(env.telegramBotToken);
  let chat;
  try {
    chat = await api.getChat(`@${username}`);
  } catch {
    return null;
  }
  if (chat.type !== "channel") return null;
  return registerChannel(
    { id: chat.id, type: "channel", title: chat.title ?? username, username: chat.username },
    "not_member",
  );
}

export async function adminSetChannelTier(chatId: number, tier: TierId | null, adminId: number): Promise<void> {
  const { error } = await supabaseAdmin().rpc("admin_set_channel_tier", {
    p_chat_id: chatId,
    p_tier: tier,
    p_admin: adminId,
  });
  if (error) throw new ChannelError(friendlyDbError(error.message));
}

/* ---------- Subscription IDs ---------- */

export interface BadgeSubscription {
  id: string;
  chat_id: number;
  owner_telegram_id: number | null;
  tier: TierId;
  months: number;
  price_stars: number;
  starts_at: string;
  expires_at: string;
  created_at: string;
}

/** Active (not yet ended) subscription periods for a channel, earliest first. */
export async function listChannelSubscriptions(chatId: number): Promise<BadgeSubscription[]> {
  const { data, error } = await supabaseAdmin()
    .from("badge_subscriptions")
    .select("*")
    .eq("chat_id", chatId)
    .gt("expires_at", new Date().toISOString())
    .order("starts_at", { ascending: true });
  if (error) throw new Error("Failed to load subscriptions: " + error.message);
  return (data as BadgeSubscription[]) ?? [];
}

export async function listOwnerSubscriptions(ownerId: number): Promise<BadgeSubscription[]> {
  const { data, error } = await supabaseAdmin()
    .from("badge_subscriptions")
    .select("*")
    .eq("owner_telegram_id", ownerId)
    .gt("expires_at", new Date().toISOString())
    .order("starts_at", { ascending: true });
  if (error) throw new Error("Failed to load subscriptions: " + error.message);
  return (data as BadgeSubscription[]) ?? [];
}

export async function getSubscription(id: string): Promise<BadgeSubscription | null> {
  const clean = id.trim().toUpperCase();
  const { data, error } = await supabaseAdmin().from("badge_subscriptions").select("*").eq("id", clean).maybeSingle();
  if (error) throw new Error("Failed to load subscription: " + error.message);
  return (data as BadgeSubscription | null) ?? null;
}

export async function adminCancelSubscription(id: string, adminId: number): Promise<void> {
  const { error } = await supabaseAdmin().rpc("admin_cancel_subscription", {
    p_id: id.trim().toUpperCase(),
    p_admin: adminId,
  });
  if (error) throw new ChannelError(friendlyDbError(error.message));
}

/** Ends every bought badge and deletes all subscription IDs. Returns how many channels lost a badge. */
export async function adminResetSubscriptions(adminId: number): Promise<number> {
  const { data, error } = await supabaseAdmin().rpc("admin_reset_subscriptions", { p_admin: adminId });
  if (error) throw new ChannelError(friendlyDbError(error.message));
  return Number(data ?? 0);
}
