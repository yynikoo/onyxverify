import { Api, InlineKeyboard } from "grammy";
import type { ExpiredBadge } from "./channels";
import { env } from "./env";
import { supabaseAdmin } from "./supabase-admin";
import { getTier } from "./tiers";

const REMIND_BEFORE_DAYS = 3;

const renewButton = (chatId: number, label = "Renew") =>
  new InlineKeyboard().webApp(label, `${env.siteUrl}/shop/${chatId}`);

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** Tell owners their badge subscription ended. Best effort: owners who never started the bot are skipped. */
export async function notifyExpired(expired: ExpiredBadge[]): Promise<void> {
  if (expired.length === 0) return;
  const api = new Api(env.telegramBotToken);
  await Promise.allSettled(
    expired
      .filter((e) => e.expired_owner_id)
      .map((e) =>
        api.sendMessage(
          e.expired_owner_id!,
          `⌛ The ${getTier(e.expired_tier)?.name ?? ""} verification for "${e.expired_title}" has ended. Renew it to get the badge back.`,
          { reply_markup: renewButton(e.expired_chat_id) },
        ),
      ),
  );
}

/** Remind owners a few days before their badge subscription ends (once per subscription period). */
export async function sendRenewalReminders(): Promise<number> {
  const db = supabaseAdmin();
  const soon = new Date(Date.now() + REMIND_BEFORE_DAYS * 86_400_000).toISOString();
  const { data, error } = await db
    .from("tg_channels")
    .select("chat_id, owner_telegram_id, title, tier, tier_expires_at")
    .not("tier", "is", null)
    .not("tier_expires_at", "is", null)
    .is("tier_reminded_at", null)
    .gt("tier_expires_at", new Date().toISOString())
    .lte("tier_expires_at", soon);
  if (error) throw new Error(`Failed to load expiring badges: ${error.message}`);

  const api = new Api(env.telegramBotToken);
  let sent = 0;
  for (const ch of (data ?? []) as {
    chat_id: number;
    owner_telegram_id: number | null;
    title: string;
    tier: string;
    tier_expires_at: string;
  }[]) {
    if (ch.owner_telegram_id) {
      try {
        await api.sendMessage(
          ch.owner_telegram_id,
          `🔔 The ${getTier(ch.tier)?.name ?? ""} verification for "${ch.title}" ends on ${fmtDate(ch.tier_expires_at)}. Renew to keep the badge.`,
          { reply_markup: renewButton(ch.chat_id) },
        );
        sent++;
      } catch {
        // Owner hasn't started the bot (or blocked it): nothing else to do.
      }
    }
    await db.from("tg_channels").update({ tier_reminded_at: new Date().toISOString() }).eq("chat_id", ch.chat_id);
  }
  return sent;
}
